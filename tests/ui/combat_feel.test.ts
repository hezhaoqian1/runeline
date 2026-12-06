import { afterEach, describe, expect, it } from 'vitest';
import {
  BATTLE_SCENE_POOL_PREWARM,
  computeEnemyRimBudget,
  computeSealStampPosition,
  computeSealStampTransform,
  sealStampTextureKey,
  selectUltSealStamp,
} from '../../src/render/combatFeel';
import { ProceduralAudio, classifyUltImpactCue } from '../../src/audio/sfx';
import type { SimEvent } from '../../src/sim';

interface MockOscRecord {
  type: OscillatorType;
  startFreq: number | null;
  endFreq: number | null;
  startedAt: number | null;
  stoppedAt: number | null;
  disconnected: boolean;
  gainDisconnected: boolean;
  triggerEnded: () => void;
}

class MockAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  destination = {};
  oscillators: MockOscRecord[] = [];
  closed = false;

  createOscillator() {
    const rec: MockOscRecord = {
      type: 'sine',
      startFreq: null,
      endFreq: null,
      startedAt: null,
      stoppedAt: null,
      disconnected: false,
      gainDisconnected: false,
      triggerEnded: () => {},
    };
    this.oscillators.push(rec);
    const osc = {
      get type() {
        return rec.type;
      },
      set type(val: OscillatorType) {
        rec.type = val;
      },
      onended: null as (() => void) | null,
      frequency: {
        setValueAtTime: (val: number) => {
          rec.startFreq = val;
        },
        exponentialRampToValueAtTime: (val: number) => {
          rec.endFreq = val;
        },
      },
      connect: () => {},
      disconnect: () => {
        rec.disconnected = true;
      },
      start: (t: number) => {
        rec.startedAt = t;
      },
      stop: (t: number) => {
        rec.stoppedAt = t;
      },
    };
    rec.triggerEnded = () => {
      osc.onended?.();
    };
    return osc as unknown as OscillatorNode;
  }

  createGain() {
    const rec = this.oscillators[this.oscillators.length - 1];
    return {
      gain: {
        setValueAtTime: () => {},
        linearRampToValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
      disconnect: () => {
        if (rec) rec.gainDisconnected = true;
      },
    } as unknown as GainNode;
  }

  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closed = true;
    this.state = 'closed';
    return Promise.resolve();
  }
}

describe('M14-2: Combat feel helpers & procedural audio cues', () => {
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

  function createMockAudio(): { audio: ProceduralAudio; ctx: MockAudioContext } {
    const ctx = new MockAudioContext();
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: function MockCtor() {
          return ctx;
        },
      },
      configurable: true,
      writable: true,
    });
    const audio = new ProceduralAudio();
    audio.unlock();
    return { audio, ctx };
  }

  it('selects prebaked impact seal stamps accurately for perfect, conflict, and non-impact events', () => {
    expect(selectUltSealStamp('perfect', 4, false)).toBe('perfect');
    expect(selectUltSealStamp('perfect', 4, true)).toBe('conflict');
    expect(selectUltSealStamp('good', 3, true)).toBe('conflict');
    expect(selectUltSealStamp('good', 3, false)).toBeNull();
    expect(selectUltSealStamp('early', 2, false)).toBeNull();
    expect(selectUltSealStamp('perfect', 0, false)).toBeNull();

    expect(sealStampTextureKey('perfect')).toBe('vfx_seal_perfect');
    expect(sealStampTextureKey('interrupt')).toBe('vfx_seal_interrupt');
    expect(sealStampTextureKey('conflict')).toBe('vfx_seal_conflict');

    // Top-lane Boss interrupt clears Boss HP bar (y >= 142) and offsets right of floating text
    const topBossPos = computeSealStampPosition('interrupt', 260, 148);
    expect(topBossPos.x).toBe(344);
    expect(topBossPos.y).toBeGreaterThanOrEqual(142);

    // Near left edge, perfect seal flips right so it never clips offscreen
    const leftEdgePos = computeSealStampPosition('perfect', 140, 260);
    expect(leftEdgePos.x).toBe(224);
    expect(leftEdgePos.y).toBe(240);

    // Near right exit gate, Boss interrupt seal flips left and stays strictly clear of .hud-right (x >= 1058)
    const rightGatePos = computeSealStampPosition('interrupt', 990, 420);
    expect(rightGatePos.x).toBe(906);
    expect(rightGatePos.x).toBeLessThanOrEqual(1012);
  });

  it('computes chop-slam stamp curve smoothly (overshoot -> settle -> fade) and respects enemy rim budgets', () => {
    const start = computeSealStampTransform(0, 0.56);
    const landed = computeSealStampTransform(0.09, 0.56);
    const hold = computeSealStampTransform(0.28, 0.56);
    const end = computeSealStampTransform(0.56, 0.56);

    expect(start.scale).toBeCloseTo(1.62, 2);
    expect(landed.scale).toBeLessThan(1.0);
    expect(hold.alpha).toBe(1);
    expect(hold.scale).toBeGreaterThan(0.94);
    expect(end.alpha).toBe(0);
    expect(computeSealStampTransform(0.1, 0).alpha).toBe(0);

    expect(computeEnemyRimBudget('low', 10)).toBe(0);
    expect(computeEnemyRimBudget('medium', 40)).toBe(24);
    expect(computeEnemyRimBudget('medium', 200)).toBe(12);
    expect(computeEnemyRimBudget('high', 40)).toBe(96);
    expect(computeEnemyRimBudget('high', 120)).toBe(48);
    expect(computeEnemyRimBudget('high', 400)).toBe(48);

    // [v13 P2-3 / R8 P2-1] Upfront pool prewarm covers MAX_ACTIVE_ENEMIES (400) ground/flying hordes, bosses & projectiles
    expect(BATTLE_SCENE_POOL_PREWARM.groundEnemies).toBeGreaterThanOrEqual(400);
    expect(BATTLE_SCENE_POOL_PREWARM.flyingEnemies).toBeGreaterThanOrEqual(40);
    expect(BATTLE_SCENE_POOL_PREWARM.bossEnemies).toBeGreaterThanOrEqual(2);
    expect(BATTLE_SCENE_POOL_PREWARM.projectiles).toBeGreaterThanOrEqual(64);
  });

  it('routes distinct procedural SFX for perfect vs ultConflict vs boss_interrupted within <=4 voices and cleans up nodes', () => {
    expect(classifyUltImpactCue('perfect', false)).toBe('perfect');
    expect(classifyUltImpactCue('perfect', true)).toBe('conflict');
    expect(classifyUltImpactCue('early', false)).toBe('early');
    expect(classifyUltImpactCue('good', false)).toBe('good');

    const { audio, ctx } = createMockAudio();

    // 1) Perfect ult impact: 4 voices (1 sawtooth sub + 3 ascending chime notes)
    const perfectEv: SimEvent = {
      type: 'ult_impact',
      tick: 120,
      heroId: 'chizhu',
      x: 500,
      y: 360,
      radius: 130,
      hitCount: 5,
      color: 'vermilion',
      timingGrade: 'perfect',
      energyRefund: 18,
    };
    audio.playEvents([perfectEv]);
    expect(ctx.oscillators).toHaveLength(4);
    expect(ctx.oscillators[0]?.type).toBe('sawtooth');
    expect(ctx.oscillators[1]?.type).toBe('triangle');

    // Trigger voice cleanup and confirm both osc & gain disconnect cleanly
    for (const rec of ctx.oscillators) {
      rec.triggerEnded();
      expect(rec.disconnected).toBe(true);
      expect(rec.gainDisconnected).toBe(true);
    }

    // 2) Conflict ult impact: 2 distinct dissonant descending voices (not bright perfect chime)
    ctx.oscillators = [];
    audio.playEvents([{ ...perfectEv, ultConflict: true }]);
    expect(ctx.oscillators).toHaveLength(2);
    expect(ctx.oscillators[0]?.type).toBe('sine');
    expect(ctx.oscillators[1]?.type).toBe('triangle');
    expect((ctx.oscillators[1]?.endFreq ?? 0)).toBeLessThan(ctx.oscillators[1]?.startFreq ?? 0);

    // 3) Same-tick ult_impact + boss_interrupted stays <= 4 voices total (1 punch + 3 heroic fifth triad)
    ctx.oscillators = [];
    const interruptEv: SimEvent = {
      type: 'boss_interrupted',
      tick: 240,
      enemyId: 9,
      enemyType: 'boss_w5_rocklord',
      heroId: 'linyan',
      x: 620,
      y: 360,
      skillName: '山崩震岳',
    };
    audio.playEvents([perfectEv, interruptEv]);
    expect(ctx.oscillators).toHaveLength(4);
    expect(ctx.oscillators[0]?.type).toBe('sawtooth');
    expect(ctx.oscillators.slice(1).map((o) => o.startFreq)).toEqual([587.33, 880.0, 1174.66]);

    // 4) deathward_pulse throttles within 0.25s and plays again once window elapses
    ctx.oscillators = [];
    const wardEv: SimEvent = {
      type: 'deathward_pulse',
      tick: 300,
      enemyId: 21,
      x: 420,
      y: 360,
      radius: 120,
      shieldedCount: 3,
    };
    audio.playEvents([wardEv]);
    ctx.currentTime += 0.1;
    audio.playEvents([wardEv]);
    expect(ctx.oscillators).toHaveLength(1);
    ctx.currentTime += 0.3;
    audio.playEvents([wardEv]);
    expect(ctx.oscillators).toHaveLength(2);

    // 5) Muted audio produces zero voices
    ctx.oscillators = [];
    audio.setMuted(true);
    audio.playEvents([perfectEv, interruptEv]);
    expect(ctx.oscillators).toHaveLength(0);
    audio.destroy();
    expect(ctx.closed).toBe(true);
  });
});
