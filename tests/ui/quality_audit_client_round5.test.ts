import { describe, expect, it } from 'vitest';
import { ALL_HERO_IDS, ALL_RUNE_IDS, RunelineSim } from '../../src/sim';
import {
  MetaProgressStore,
  STARTER_UNLOCKED_HEROES,
  STARTER_UNLOCKED_RUNES,
} from '../../src/meta/storage';
import { formatPrepSwapHint } from '../../src/ui/tacticalFeedback';
import { ProceduralBgm } from '../../src/audio/bgm';
import { ProceduralAudio } from '../../src/audio/sfx';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    removeItem(key: string): void {
      map.delete(key);
    },
  };
}

interface MockOsc {
  type: OscillatorType;
  startedAt: number | null;
  stoppedAt: number | null;
  disconnected: boolean;
  onended: (() => void) | null;
  frequency: { setValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void };
  connect: (dest: unknown) => void;
  disconnect: () => void;
  start: (t?: number) => void;
  stop: (t?: number) => void;
}

interface MockGain {
  connectedToDest: boolean;
  disconnected: boolean;
  valueSet: number[];
  targetSet: number[];
  gain: {
    value: number;
    cancelScheduledValues: (t: number) => void;
    setValueAtTime: (v: number, t: number) => void;
    setTargetAtTime: (v: number, t: number, tc: number) => void;
    linearRampToValueAtTime: (v: number, t: number) => void;
    exponentialRampToValueAtTime: (v: number, t: number) => void;
  };
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

function createMockAudioContext(initialTime = 10) {
  const destination = { isDest: true };
  const oscs: MockOsc[] = [];
  const gains: MockGain[] = [];
  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: initialTime,
    destination,
    resume: () => Promise.resolve(),
    close: () => Promise.resolve(),
    createOscillator(): MockOsc {
      const osc: MockOsc = {
        type: 'sine',
        startedAt: null,
        stoppedAt: null,
        disconnected: false,
        onended: null,
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect() {
          this.disconnected = true;
        },
        start(t = 0) {
          this.startedAt = t;
        },
        stop(t = 0) {
          this.stoppedAt = t;
        },
      };
      oscs.push(osc);
      return osc;
    },
    createGain(): MockGain {
      const g: MockGain = {
        connectedToDest: false,
        disconnected: false,
        valueSet: [],
        targetSet: [],
        gain: {
          value: 1,
          cancelScheduledValues: () => {},
          setValueAtTime(v: number) {
            g.valueSet.push(v);
            this.value = v;
          },
          setTargetAtTime(v: number) {
            g.targetSet.push(v);
            this.value = v;
          },
          linearRampToValueAtTime(v: number) {
            g.valueSet.push(v);
            this.value = v;
          },
          exponentialRampToValueAtTime: () => {},
        },
        connect(dest: unknown) {
          if (dest === destination) this.connectedToDest = true;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      gains.push(g);
      return g;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        Q: { setValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
      };
    },
  };
  return { ctx: ctx as unknown as AudioContext, oscs, gains };
}

describe('Round-5 four-dimension quality audit regressions (client UI, range & audio)', () => {
  it('P2-1: formatPrepSwapHint accounts for mut_choke_mastery doubled highland range with zero false drop', () => {
    const sim = new RunelineSim(99030, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_choke_mastery'],
    });
    const snap = sim.getSnapshot();
    // Jinge sits on slot 0 (highland, 352.5px -> 353px); hovering slot 3 (also highland) must NOT show -59px drop!
    const hint = formatPrepSwapHint(snap, 0, null, 3);
    expect(hint).not.toBeNull();
    expect(hint!).toContain('353px');
    expect(hint!).not.toContain('-59');
    expect(hint!).not.toContain('294');
  });

  it('P2-4a: ProceduralBgm.playTestPhrase plays audibly even while BGM is paused', () => {
    const { ctx, gains, oscs } = createMockAudioContext(5);
    const bgm = new ProceduralBgm(() => ctx);
    bgm.setVolume(0.6);
    bgm.syncState({ mood: 'prep', paused: true, ducked: false, bossTelegraph: false });
    const gainsBefore = gains.length;

    bgm.playTestPhrase();

    // Must allocate an independent audible gain connected to destination with gain > 0
    const newDestGains = gains.slice(gainsBefore).filter((g) => g.connectedToDest);
    expect(newDestGains.length).toBeGreaterThanOrEqual(1);
    expect(newDestGains[0]!.gain.value).toBeGreaterThan(0.05);
    // Firing onended on the last test oscillator cleanly disconnects the temporary test gain
    const lastOsc = oscs[oscs.length - 1]!;
    expect(typeof lastOsc.onended).toBe('function');
    lastOsc.onended?.();
    expect(newDestGains[0]!.disconnected).toBe(true);
    bgm.destroy();
  });

  it('P2-4b: ProceduralBgm mood switch fades active drones and does not schedule new-scale notes backward over already-scheduled notes', () => {
    const { ctx, oscs } = createMockAudioContext(10);
    const bgm = new ProceduralBgm(() => ctx);
    bgm.syncState({ mood: 'wave', paused: false, ducked: false, bossTelegraph: false });
    const waveEndIdx = oscs.length;
    expect(waveEndIdx).toBeGreaterThan(0);
    // Wave step 0 starts at 10.08 and nextStepTime advances to 10.08 + 0.263s = 10.343s;
    // switching to 'boss' must NOT rewind nextStepTime backward over already-scheduled notes!
    const waveMaxStart = Math.max(...oscs.map((o) => o.startedAt ?? 0));
    const waveStepDur = 60 / 114 / 2;
    const waveDrone = oscs[waveEndIdx - 1]!;
    const droneOrigStop = waveDrone.stoppedAt ?? 0;

    // Advance audio clock into lookahead window so boss schedules its next non-overlapping step
    (ctx as unknown as { currentTime: number }).currentTime = 10.12;
    bgm.syncState({ mood: 'boss', paused: false, ducked: false, bossTelegraph: false });
    // Previous-scale long drone was faded/stopped early
    expect(waveDrone.stoppedAt ?? Infinity).toBeLessThan(droneOrigStop);
    const bossOscs = oscs.slice(waveEndIdx);
    expect(bossOscs.length).toBeGreaterThan(0);
    const bossMinStart = Math.min(...bossOscs.map((o) => o.startedAt ?? Infinity));
    expect(bossMinStart).toBeGreaterThanOrEqual(waveMaxStart + waveStepDur - 0.01);
    bgm.destroy();
  });

  it('P2-4c: ProceduralAudio disconnects transient oscillators and gains via onended cleanup', () => {
    const { ctx, oscs, gains } = createMockAudioContext(1);
    const origWin = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      AudioContext: function MockAC() {
        return ctx;
      },
    };
    try {
      const sfx = new ProceduralAudio();
      sfx.setVolume(0.7);
      sfx.playSwap(); // exercises tone()
      sfx.playEvents([{ type: 'wave_cleared', tick: 1, wave: 1, baseHp: 20 }]); // exercises playArpeggio()
      expect(oscs.length).toBeGreaterThanOrEqual(4);
      for (const osc of oscs) {
        expect(typeof osc.onended).toBe('function');
        osc.onended?.();
        expect(osc.disconnected).toBe(true);
      }
      for (const g of gains) {
        expect(g.disconnected).toBe(true);
      }
      sfx.destroy();
    } finally {
      if (origWin === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWin;
      }
    }
  });

  it('P1-6: MetaProgressStore invalidates unlocked count cache across mutations and respects scanEnemies=false while recording event discoveries', () => {
    const store = new MetaProgressStore(createMemoryStorage());
    const initHeroCount = store.getUnlockedHeroCount();
    const initRuneCount = store.getUnlockedRuneCount();
    expect(initHeroCount).toBe(STARTER_UNLOCKED_HEROES.length);
    expect(initRuneCount).toBe(STARTER_UNLOCKED_RUNES.length);

    // Starter 60 shards unlocks xingren (cost 60) -> hero count increments immediately
    const heroUnlock = store.unlockHeroWithShards('xingren');
    expect(heroUnlock.ok).toBe(true);
    expect(store.getUnlockedHeroCount()).toBe(initHeroCount + 1);
    expect(store.getUnlockedRuneCount()).toBe(initRuneCount);

    // Toggle unlockAllOverride -> jumps to full roster/runes, then reverts cleanly
    store.setUnlockAllOverride(true);
    expect(store.getUnlockedHeroCount()).toBe(ALL_HERO_IDS.length);
    expect(store.getUnlockedRuneCount()).toBe(ALL_RUNE_IDS.length);
    store.setUnlockAllOverride(false);
    expect(store.getUnlockedHeroCount()).toBe(initHeroCount + 1);
    expect(store.getUnlockedRuneCount()).toBe(initRuneCount);

    // Reset progress restores starter counts, then test rune shard-unlock invalidation too
    store.resetProgress();
    expect(store.getUnlockedHeroCount()).toBe(STARTER_UNLOCKED_HEROES.length);
    expect(store.getUnlockedRuneCount()).toBe(STARTER_UNLOCKED_RUNES.length);
    const runeUnlock = store.unlockRuneWithShards('rune_highland_crown');
    expect(runeUnlock.ok).toBe(true);
    expect(store.getUnlockedRuneCount()).toBe(STARTER_UNLOCKED_RUNES.length + 1);
    store.resetProgress();
    expect(store.getUnlockedRuneCount()).toBe(STARTER_UNLOCKED_RUNES.length);

    // Build a wave snapshot containing a live enemy; first seed starter heroes so baseStateChanged
    // only depends on enemy / event discovery.
    const sim = new RunelineSim(99031, { waveSet: 'm1_full', enableDraft: false });
    sim.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < 60; i++) sim.step();
    const waveSnap = sim.getSnapshot();
    expect(waveSnap.enemies.length).toBeGreaterThan(0);
    const liveEnemyType = waveSnap.enemies[0]!.type;

    // Seed hero discovery only (scanEnemies: false must NOT scan snapshot.enemies)
    const firstPass = store.recordLiveDiscovery(waveSnap, [], { scanEnemies: false });
    expect(firstPass.newlyDiscoveredEnemies).toEqual([]);
    expect(store.getData().discoveredEnemies).not.toContain(liveEnemyType);

    // Event-based discovery + boss_interrupted MUST still be recorded even with scanEnemies: false
    const eventPass = store.recordLiveDiscovery(
      waveSnap,
      [
        {
          type: 'boss_interrupted',
          tick: waveSnap.tick,
          enemyId: 999,
          enemyType: 'boss_w5_rocklord',
          heroId: 'jinge',
          x: 640,
          y: 360,
          skillName: '崩山震',
        },
      ],
      { scanEnemies: false },
    );
    expect(eventPass.changed).toBe(true);
    expect(eventPass.newlyDiscoveredEnemies).toContain('boss_w5_rocklord');
    expect(store.getData().totalBossInterrupts).toBe(1);
    expect(store.getData().discoveredEnemies).not.toContain(liveEnemyType);

    // Periodic pass (scanEnemies: true) discovers live enemies on the field
    const periodicPass = store.recordLiveDiscovery(waveSnap, [], { scanEnemies: true });
    expect(periodicPass.changed).toBe(true);
    expect(periodicPass.newlyDiscoveredEnemies).toContain(liveEnemyType);
    expect(store.getData().discoveredEnemies).toContain(liveEnemyType);
  });
});
