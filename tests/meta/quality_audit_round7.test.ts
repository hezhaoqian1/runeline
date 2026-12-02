import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  RunelineSim,
  TICK_RATE,
  getWeeklyChallengeConfig,
} from '../../src/sim';
import { ProceduralAudio } from '../../src/audio/sfx';
import { ProceduralBgm } from '../../src/audio/bgm';
import {
  ACTIVE_RUN_STORAGE_KEY,
  ActiveRunSaveStore,
  type ActiveRunStorageLike,
} from '../../src/meta/activeRunSave';
import {
  META_STORAGE_KEY,
  MetaProgressStore,
  getDailyChallengeConfig,
  validateDailyReplayConfig,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';
import { WaveTimelineCollector, analyzeReplayTimeline } from '../../src/meta/replayTimeline';

class MemoryStorage implements ActiveRunStorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

class MockCtx {
  state: AudioContextState = 'running';
  currentTime: number;
  destination = {};
  oscillators = 0;
  resumeCalls = 0;
  private listeners = new Set<() => void>();

  constructor(initialTime = 0, initialState: AudioContextState = 'running') {
    this.currentTime = initialTime;
    this.state = initialState;
  }

  addEventListener(_ev: string, fn: () => void) {
    this.listeners.add(fn);
  }
  removeEventListener(_ev: string, fn: () => void) {
    this.listeners.delete(fn);
  }
  createOscillator() {
    this.oscillators += 1;
    return {
      type: 'sine',
      onended: null as (() => void) | null,
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    };
  }
  createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      Q: { setValueAtTime() {} },
      connect() {},
      disconnect() {},
    };
  }
  createGain() {
    return {
      gain: {
        value: 0,
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
        setTargetAtTime() {},
        cancelScheduledValues() {},
      },
      connect() {},
      disconnect() {},
    };
  }
  resume() {
    this.resumeCalls += 1;
    this.state = 'running';
    for (const fn of this.listeners) fn();
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}

describe('Round-7 System Audit Regression Suite (M16-2A)', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  it('[P1-3 / P1-5 / P2-10] self-heals throwing or closed AudioContext and resets SFX/BGM clocks on context swap', () => {
    // 1. Throwing AudioContext constructor must never crash click handlers
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: class ThrowingCtx {
          constructor() {
            throw new Error('AudioContext limit exceeded');
          }
        },
      },
      configurable: true,
      writable: true,
    });
    const safeAudio = new ProceduralAudio();
    expect(() => safeAudio.unlock()).not.toThrow();
    expect(() => safeAudio.playSwap()).not.toThrow();
    expect(() => safeAudio.playTestCue()).not.toThrow();
    expect(safeAudio.getContext()).toBeNull();

    // 2. Closed AudioContext self-heals to a new context AND resets SFX throttle timestamps & BGM nextStepTime
    const ctx1 = new MockCtx(180.0, 'running');
    const ctx2 = new MockCtx(0.0, 'running');
    const queue = [ctx1, ctx2];
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: function MockCtor() {
          return queue.shift() ?? new MockCtx(0, 'running');
        },
      },
      configurable: true,
      writable: true,
    });

    const audio = new ProceduralAudio();
    const bgm = new ProceduralBgm(() => audio.getContext());
    audio.setExternalActive(true);
    audio.unlock();
    bgm.syncState({ mood: 'wave', paused: false, ducked: false, bossTelegraph: false });
    expect(ctx1.oscillators).toBeGreaterThan(0);

    audio.playEvents([
      {
        type: 'attack',
        tick: 10,
        heroId: 'jinge',
        slotIndex: 0,
        targetId: 1,
        x: 100,
        y: 100,
        targetX: 200,
        targetY: 100,
        color: 'gold',
      },
    ]);
    const osc1AfterAtk = ctx1.oscillators;

    // Simulate OS / Safari permanently closing ctx1 at t=180s
    ctx1.state = 'closed';
    audio.unlock();
    expect(audio.getContext()).toBe(ctx2 as unknown as AudioContext);

    // On ctx2 (t=0s), both SFX attack throttle AND BGM scheduler must fire immediately (not stall 180s!)
    audio.playEvents([
      {
        type: 'attack',
        tick: 20,
        heroId: 'jinge',
        slotIndex: 0,
        targetId: 2,
        x: 100,
        y: 100,
        targetX: 200,
        targetY: 100,
        color: 'gold',
      },
    ]);
    expect(ctx2.oscillators).toBeGreaterThan(0);
    const osc2BeforeBgm = ctx2.oscillators;
    bgm.syncState({ mood: 'boss', paused: false, ducked: false, bossTelegraph: false });
    expect(ctx2.oscillators).toBeGreaterThan(osc2BeforeBgm);
    expect(osc1AfterAtk).toBeGreaterThan(0);

    // 3. playSwap() on a suspended context triggers unlock()/resume() instead of leaving a dead suspended context
    const ctx3 = new MockCtx(0, 'suspended');
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: function MockCtor() {
          return ctx3;
        },
      },
      configurable: true,
      writable: true,
    });
    const freshAudio = new ProceduralAudio();
    freshAudio.playSwap();
    expect(ctx3.resumeCalls).toBe(1);
    expect(ctx3.state).toBe('running');

    bgm.destroy();
    audio.destroy();
    freshAudio.destroy();
    safeAudio.destroy();
  });

  it('[P1-1 / P2-2] preserves mid-run Daily/Weekly active saves across additive hero/rune expansions and fixes Pre-M5 victory migration', () => {
    const storage = new MemoryStorage();
    const activeStore = new ActiveRunSaveStore(storage);

    // 1. Daily run started on a prior catalog size (16 heroes, 40 runes) survives save/load/restore
    const dailyCfg = getDailyChallengeConfig('2026-12-02');
    const dailySim = new RunelineSim(dailyCfg.seed, {
      mapId: dailyCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ALL_HERO_IDS.slice(0, 16),
      unlockedRunes: ALL_RUNE_IDS.slice(0, 40),
    });
    for (const h of dailySim.getSnapshot().draft!.candidates.slice(0, 3)) {
      dailySim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    expect(validateDailyReplayConfig(dailyCfg.dateKey, dailySim.exportReplay()).ok).toBe(false);
    expect(
      validateDailyReplayConfig(dailyCfg.dateKey, dailySim.exportReplay(), { allowLegacyRuleset: true }).ok,
    ).toBe(true);

    const savedDaily = activeStore.save({
      mode: 'daily',
      dailyDate: dailyCfg.dateKey,
      snapshot: dailySim.getSnapshot(),
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
    });
    expect(savedDaily).not.toBeNull();
    const loadedDaily = activeStore.load();
    expect(loadedDaily).not.toBeNull();
    const restoredDaily = activeStore.restore(loadedDaily!);
    expect(restoredDaily.ok).toBe(true);

    // 2. Weekly run started on a prior additive rune pool (40 runes) survives active save AND live submission verification
    const weekKey = '2026-W49';
    const weeklyCfg = getWeeklyChallengeConfig(weekKey);
    const weeklySim = new RunelineSim(weeklyCfg.seed, {
      mapId: weeklyCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ALL_HERO_IDS.slice(0, 20),
      unlockedRunes: ALL_RUNE_IDS.slice(0, 40),
      weeklyMutators: weeklyCfg.mutators,
    });
    for (const h of weeklySim.getSnapshot().draft!.candidates.slice(0, 3)) {
      weeklySim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    weeklySim.issueCommand({ type: 'start_wave' });
    weeklySim.step(TICK_RATE * 2);
    const savedWeekly = activeStore.save({
      mode: 'weekly',
      weeklyKey: weekKey,
      snapshot: weeklySim.getSnapshot(),
      stateHash: weeklySim.getStateHash(),
      replay: weeklySim.exportReplay(),
    });
    expect(savedWeekly).not.toBeNull();
    expect(activeStore.load()).not.toBeNull();

    // Advance weekly run past wave 1 or defeat so live weekly verification accepts canonical prefix pool
    for (let i = 0; i < TICK_RATE * 80 && weeklySim.getSnapshot().phase === 'wave'; i++) {
      weeklySim.step(1);
    }
    const sub = verifyWeeklyRunSubmission(
      weekKey,
      weeklySim.exportReplay(),
      weeklySim.getStateHash(),
    );
    expect(sub.ok).toBe(true);

    // 3. Corrupted active-run storage payload is cleaned up on load() (no stuck orphan key)
    storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify({ version: 1, mode: 'daily', dailyDate: 'bad' }));
    expect(activeStore.load()).toBeNull();
    expect(storage.getItem(ACTIVE_RUN_STORAGE_KEY)).toBeNull();

    // 4. Pre-M5 legacy save with victories: 2 where the earlier standard victory aged out of recentRuns (only 1 daily victory remains)
    const validDailyRun = {
      id: 'daily-1',
      timestamp: 1700000000000,
      mode: 'daily' as const,
      dailyDate: '2026-12-01',
      seed: dailyCfg.seed,
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 16,
      enemiesKilled: 300,
      perfectUlts: 10,
      ultCasts: 20,
      stateHash: 'deadbeef',
      heroes: [{ id: 'jinge' as const, star: 2 as const }],
      runes: [],
      synergies: [],
      replay: dailySim.exportReplay(),
    };
    const metaStorage = new MemoryStorage();
    metaStorage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 15,
        victories: 2,
        bestWave: 30,
        bestVictoryHp: 16,
        totalKills: 900,
        totalPerfectUlts: 40,
        recentRuns: [validDailyRun],
      }),
    );
    const migratedMeta = new MetaProgressStore(metaStorage).getData();
    expect(migratedMeta.recentRuns).toHaveLength(1);
    expect(migratedMeta.clearedDifficulties).toContain('qingya_trail:normal');

    // Control check: victories: 1 with ONLY that 1 daily victory must NOT falsely backfill standard clear
    const dailyOnlyStorage = new MemoryStorage();
    dailyOnlyStorage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 1,
        victories: 1,
        bestWave: 30,
        bestVictoryHp: 16,
        totalKills: 300,
        totalPerfectUlts: 10,
        recentRuns: [validDailyRun],
      }),
    );
    const dailyOnlyMeta = new MetaProgressStore(dailyOnlyStorage).getData();
    expect(dailyOnlyMeta.recentRuns).toHaveLength(1);
    expect(dailyOnlyMeta.clearedDifficulties).toEqual([]);
  });

  it('[P2-3] counts chizhu delayed ult casts via ult_cast even when wave clears before the 0.25s impact lands', () => {
    // First discover the exact natural clear tick for wave 1 with jinge + chizhu
    const probeSim = new RunelineSim(20261202, {
      enableDraft: false,
      enableRewards: false,
      waveSet: 'm0',
      starterHeroes: ['jinge', 'chizhu', 'hanfeng'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    probeSim.issueCommand({ type: 'start_wave' });
    let clearTick = -1;
    for (let t = 0; t < TICK_RATE * 60; t++) {
      probeSim.step(1);
      if (probeSim.getSnapshot().phase !== 'wave') {
        clearTick = probeSim.getSnapshot().tick;
        break;
      }
    }
    expect(clearTick).toBeGreaterThan(20);

    // Replay and fire chizhu's ult 4 ticks before wave clear (0.067s < 0.25s telegraph delay)
    const sim = new RunelineSim(20261202, {
      enableDraft: false,
      enableRewards: false,
      waveSet: 'm0',
      starterHeroes: ['jinge', 'chizhu', 'hanfeng'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    const collector = new WaveTimelineCollector(sim.getSnapshot().baseHp, sim.exportReplay().options);
    sim.issueCommand({ type: 'start_wave' });
    collector.ingestEvents(sim.drainEvents());

    let castFired = false;
    for (let t = 1; t <= clearTick + 5; t++) {
      if (!castFired && t === clearTick - 4) {
        const cz = sim.getSnapshot().slots[1];
        if (cz && cz.energy >= cz.maxEnergy) {
          castFired = sim.issueCommand({ type: 'cast_ult', slotIndex: 1 });
          collector.ingestEvents(sim.drainEvents());
        }
      }
      sim.step(1);
      collector.ingestEvents(sim.drainEvents());
      if (sim.getSnapshot().phase !== 'wave') break;
    }

    expect(castFired).toBe(true);
    const snap = sim.getSnapshot();
    const liveSummary = collector.build(snap.tick, snap.baseHp, snap.phase);
    const offSummary = analyzeReplayTimeline(sim.exportReplay());
    expect(snap.stats.ultCasts).toBe(1);
    expect(liveSummary.waves[0]?.ultCasts).toBe(1);
    expect(offSummary.waves[0]?.ultCasts).toBe(1);
  });
});
