import { describe, expect, it } from 'vitest';
import {
  ALL_PUZZLE_IDS,
  HERO_DEFS,
  MAP_DEFS,
  PUZZLE_TRIAL_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  getPuzzleDef,
  isValidPuzzleId,
  type PuzzleTrialId,
  type SimReplay,
} from '../../src/sim';
import {
  MetaProgressStore,
  decodeReplayShareCode,
  decodeReplayShareInput,
  encodeReplayShareCode,
  parseAndVerifyReplayJson,
  serializeReplayBundle,
} from '../../src/meta/storage';
import { SettingsStore } from '../../src/meta/settings';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { buildPrepWaveIntel } from '../../src/ui/tacticalFeedback';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    clear: () => map.clear(),
  };
}

function runPassivePuzzle(puzzleId: PuzzleTrialId) {
  const def = getPuzzleDef(puzzleId)!;
  const sim = new RunelineSim(def.seed, { puzzleId });
  for (let guard = 0; guard < 10; guard++) {
    const phase = sim.getPhase();
    if (phase === 'victory' || phase === 'defeat') break;
    if (phase === 'prep') {
      sim.issueCommand({ type: 'start_wave' });
    }
    for (let t = 0; t < TICK_RATE * 120; t++) {
      sim.step(1);
      if (sim.getPhase() !== 'wave') break;
    }
  }
  return sim.getSnapshot();
}

interface PuzzleSolutionPolicy {
  readonly prepSwaps?: readonly [number, number][];
  readonly decideUltSlot?: (sim: RunelineSim) => number | null;
}

const PUZZLE_SOLUTIONS: Readonly<Record<PuzzleTrialId, PuzzleSolutionPolicy>> = {
  // #1 高台截风: swap xingren (#7 -> #0 highland) & chizhu (#0 -> #1 choke), cast perfect/good ults on moth cluster
  pz_01_highland_antiair: {
    prepSwaps: [
      [0, 1],
      [7, 0],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      for (const h of snap.heroes) {
        if (h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p) continue;
        if (p.grade === 'perfect' || p.hitCount >= 4 || p.maxDangerRatio >= 0.72) {
          return h.slotIndex;
        }
      }
      return null;
    },
  },

  // #2 冰火绝机: wait for dense pack, cast linyan (#2) first to freeze+setup, then chain chizhu (#1) -> yanzhui (#5)
  pz_02_frost_flame_combo: {
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      const linyan = snap.slots[2];
      const chizhu = snap.slots[1];
      const yanzhui = snap.slots[5];
      if (linyan && linyan.energy >= linyan.maxEnergy) {
        const p = sim.previewUlt(2);
        if (p && (p.grade === 'perfect' || p.hitCount >= 5 || p.maxDangerRatio >= 0.65)) {
          return 2;
        }
      }
      if (chizhu && chizhu.energy >= chizhu.maxEnergy) {
        const p = sim.previewUlt(1);
        if (
          p &&
          (p.comboCount >= 2 ||
            (snap.ultResonanceTimer > 0 && p.hitCount >= 3) ||
            p.maxDangerRatio >= 0.72)
        ) {
          return 1;
        }
      }
      if (yanzhui && yanzhui.energy >= yanzhui.maxEnergy) {
        const p = sim.previewUlt(5);
        if (p && (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.7)) {
          return 5;
        }
      }
      return null;
    },
  },

  // #3 红警破招: always interrupt boss telegraph immediately; otherwise use perfect/combo ults on boss
  pz_03_boss_interrupt: {
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        // Prefer linyan -> jinge -> xuanpan -> chizhu for instant boss interrupt
        for (const slot of [2, 0, 5, 1]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      // Keep 1 ready ult in reserve while boss is alive and not telegraphing
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readySlots = snap.heroes
        .filter((h) => h.energy >= h.maxEnergy)
        .map((h) => h.slotIndex);
      if (bossAlive && readySlots.length <= 1) return null;
      for (const slot of [2, 1, 0, 5]) {
        if (!readySlots.includes(slot)) continue;
        const p = sim.previewUlt(slot);
        if (p && (p.grade === 'perfect' || p.comboCount >= 1 || p.maxDangerRatio >= 0.75)) {
          return slot;
        }
      }
      return null;
    },
  },

  // #4 焚阵破隐: move chizhu onto choke #1 for double-corridor splash, cast AoE ults when mist shades advance
  pz_04_aoe_stealth_reveal: {
    prepSwaps: [[0, 1]],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      const hasStealthedShade = snap.enemies.some((e) => e.isStealth && e.dangerRatio >= 0.12);
      for (const slot of [2, 1, 3, 4]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (
          p.grade === 'perfect' ||
          (hasStealthedShade && p.hitCount >= 3) ||
          p.maxDangerRatio >= 0.72
        ) {
          return slot;
        }
      }
      return null;
    },
  },

  // #5 墨涡双斩: swap xingren (#2 -> #6 highland), chiwei (#4 -> #2 choke), chizhu (#5 -> #7 choke), linyan (#3 -> #5 spring)
  pz_05_spiral_choke: {
    prepSwaps: [
      [2, 6],
      [4, 2],
      [5, 7],
      [3, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      for (const slot of [5, 7, 2, 6]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.74) {
          return slot;
        }
      }
      return null;
    },
  },

  // #6 深渊连韵: avoid ultConflict (3s resonance penalty); chain combo exemption (linyan/yexing -> chizhu), stagger others
  pz_06_resonance_exempt: {
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      for (const slot of [1, 3, 6, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.78) {
          return slot;
        }
      }
      return null;
    },
  },

  // #7 破阵碎盾: never cast early; wait for perfect (>=4 hits / combo) to get 2.0x shield shatter + tri-hit refund
  pz_07_shield_shatter: {
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      for (const slot of [6, 4, 2, 5]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.grade === 'perfect' || p.maxDangerRatio >= 0.78) {
          return slot;
        }
      }
      return null;
    },
  },

  // #8 冰封消爆: W1 freeze ember mites before burst; W2 interrupt flying boss telegraph & focus highland bursts
  pz_08_ember_freeze: {
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [5, 2, 6, 4, 7]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      // Always lead with freeze (linyan #5 / bingzhang #2) before burst ults
      for (const slot of [5, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (p && (p.grade === 'perfect' || p.hitCount >= 4 || p.maxDangerRatio >= 0.72)) {
          return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      for (const slot of [7, 6, 4]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (p && (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.75)) {
          return slot;
        }
      }
      return null;
    },
  },

  // #9 断冲伏击: swap chigang (#0->#2 spring), luodun (#3->#1 choke), bingzhang (#6->#5 spring);
  // break charging horn_chargers with bingzhang/luodun into 25% vuln, then sweep burning packs with chigang
  pz_09_charge_breaker: {
    prepSwaps: [
      [0, 2],
      [3, 1],
      [6, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      const hasChargingHorn = snap.enemies.some(
        (e) => e.type === 'horn_charger' && e.hasteTimer > 0 && e.freezeTimer <= 0,
      );
      // Immediately cancel active horn_charger sprint with bingzhang (#5) or luodun (#1)
      if (hasChargingHorn) {
        for (const slot of [5, 1]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p && p.grade !== 'early' && p.hitCount >= 2) return slot;
        }
      }
      // Open with bingzhang (#5) / luodun (#1) to build shield & burn, then sweep with chigang (#2)
      for (const slot of [5, 1, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.72) {
          return slot;
        }
      }
      return null;
    },
  },

  // #10 斩幡破盾: swap xueya (#1->#3 highland), xingren (#2->#7 highland), linyan (#3->#4 spring), qingsuo (#7->#0 spring)
  // Note: swaps execute sequentially — [3, 4] moves linyan to #4, [7, 0] moves qingsuo to #0, [1, 3] xueya to #3, [2, 7] xingren to #7
  pz_10_banner_snipe: {
    prepSwaps: [
      [3, 4],
      [7, 0],
      [1, 3],
      [2, 7],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Lead with linyan (#4) freeze to pause banner_spirit timer, or qingsuo (#0) setup, then xingren (#7) / xueya (#3) shatter
      for (const slot of [4, 0, 7, 3]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.74) {
          return slot;
        }
      }
      return null;
    },
  },

  // #11 墨箫绝响: swap yexing (#5->#6 spring), jinge (#4->#5 highland), moyu (#2->#3 choke, swaps moxiao to #2 highland!)
  pz_11_moxiao_crescendo: {
    prepSwaps: [
      [5, 6],
      [4, 5],
      [2, 3],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup debuffs first (yexing #6 / moyu #3 / jinge #5), then cash in moxiao (#2) on combo-marked targets
      const moxiao = snap.slots[2];
      if (moxiao && moxiao.energy >= moxiao.maxEnergy) {
        const p = sim.previewUlt(2);
        if (p && !p.ultConflict && (p.comboCount >= 2 || p.maxDangerRatio >= 0.78)) {
          return 2;
        }
      }
      for (const slot of [6, 3, 5, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.75) {
          return slot;
        }
      }
      return null;
    },
  },

  // #12 双魅合围: swap qingsuo (#6->#0 spring), moxiao (#1->#6 highland), chigang (#3->#5 spring), luodun (#4->#2 choke, swaps xueya to #4 highland!)
  pz_12_dual_spirits_finale: {
    prepSwaps: [
      [6, 0],
      [1, 6],
      [3, 5],
      [4, 2],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [0, 2, 6, 5, 4]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;

      // Break charging horn_charger with luodun (#2) knockback
      const hasChargingHorn = snap.enemies.some(
        (e) => e.type === 'horn_charger' && e.hasteTimer > 0 && e.freezeTimer <= 0,
      );
      if (hasChargingHorn) {
        const luodun = snap.slots[2];
        if (luodun && luodun.energy >= luodun.maxEnergy) {
          const p = sim.previewUlt(2);
          if (p && !p.ultConflict && p.grade !== 'early' && p.hitCount >= 2) return 2;
        }
      }

      // Setup with qingsuo (#0), then combo-exempt payoff with moxiao (#6) / chigang (#5) / xueya (#4) / luodun (#2)
      for (const slot of [0, 6, 5, 2, 4]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.86) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.76) {
          return slot;
        }
      }
      return null;
    },
  },
};

function solvePuzzle(puzzleId: PuzzleTrialId, prepWaitTicks = 0) {
  const def = getPuzzleDef(puzzleId)!;
  const policy = PUZZLE_SOLUTIONS[puzzleId];
  const sim = new RunelineSim(def.seed, { puzzleId });

  if (policy.prepSwaps) {
    for (const [fromSlot, toSlot] of policy.prepSwaps) {
      const ok = sim.issueCommand({ type: 'swap_slot', fromSlot, toSlot });
      expect(ok, `${puzzleId} swap ${fromSlot}->${toSlot}`).toBe(true);
    }
  }

  if (prepWaitTicks > 0) {
    sim.step(prepWaitTicks);
  }

  let bossInterrupts = 0;
  for (let guard = 0; guard < 10; guard++) {
    const phase = sim.getPhase();
    if (phase === 'victory' || phase === 'defeat') break;
    if (phase === 'prep') {
      sim.issueCommand({ type: 'start_wave' });
    }
    for (let t = 0; t < TICK_RATE * 150; t++) {
      if (t % 6 === 0 && policy.decideUltSlot) {
        const slot = policy.decideUltSlot(sim);
        if (slot !== null) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: slot });
        }
      }
      sim.step(1);
      const evs = sim.drainEvents();
      for (const ev of evs) {
        if (ev.type === 'boss_interrupted') bossInterrupts += 1;
      }
      if (sim.getPhase() !== 'wave') break;
    }
  }

  return {
    sim,
    snapshot: sim.getSnapshot(),
    replay: sim.exportReplay(),
    stateHash: sim.getStateHash(),
    bossInterrupts,
  };
}

describe('M13-3a / Block 6: Curated Tactical Puzzle Trials (残局演武 · 12关)', () => {
  it('defines 12 valid, well-structured trials covering all 4 maps and 400 total ink shards', () => {
    expect(ALL_PUZZLE_IDS).toHaveLength(12);
    const seenMaps = new Set<string>();
    const seenDiffs = new Set<string>();
    let totalShards = 0;

    ALL_PUZZLE_IDS.forEach((id, idx) => {
      expect(isValidPuzzleId(id)).toBe(true);
      const def = PUZZLE_TRIAL_DEFS[id];
      expect(def.id).toBe(id);
      expect(def.index).toBe(idx + 1);
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.objectiveText.length).toBeGreaterThan(0);
      expect(def.tacticalHint.length).toBeGreaterThan(0);
      expect(def.baseHp).toBeGreaterThan(0);
      expect(def.waves.length).toBeGreaterThanOrEqual(1);
      expect(def.rewardShards).toBeGreaterThan(0);
      totalShards += def.rewardShards;
      seenMaps.add(def.mapId);
      seenDiffs.add(def.difficulty);

      const mapSlots = MAP_DEFS[def.mapId].slots.length;
      const usedSlots = new Set<number>();
      for (const p of def.placements) {
        expect(p.slotIndex).toBeGreaterThanOrEqual(0);
        expect(p.slotIndex).toBeLessThan(mapSlots);
        expect(usedSlots.has(p.slotIndex)).toBe(false);
        usedSlots.add(p.slotIndex);
        expect(HERO_DEFS[p.heroId]).toBeDefined();
      }
      for (const r of def.starterRunes) {
        expect(RUNE_DEFS[r]).toBeDefined();
      }
    });

    expect(seenMaps.size).toBe(4);
    expect(seenDiffs.size).toBe(3);
    expect(totalShards).toBe(400);
    expect(isValidPuzzleId('bogus_id')).toBe(false);
    expect(isValidPuzzleId('toString')).toBe(false);
  });

  for (const puzzleId of ALL_PUZZLE_IDS) {
    it(`trial ${puzzleId}: fails passively, wins tactically, and round-trips bit-exact via RL2 share code`, () => {
      // 1) Prep-phase wave intel accurately resolves puzzle waves
      const def = getPuzzleDef(puzzleId)!;
      const initSim = new RunelineSim(def.seed, { puzzleId });
      const initSnap = initSim.getSnapshot();
      expect(initSnap.puzzleId).toBe(puzzleId);
      expect(initSnap.phase).toBe('prep');
      expect(initSnap.baseHp).toBe(def.baseHp);
      const intel = buildPrepWaveIntel(initSnap);
      expect(intel).not.toBeNull();
      expect(intel!.waveName).toBe(def.waves[0]!.name);
      expect(intel!.totalEnemies).toBeGreaterThan(0);

      // 2) Passive play (no swaps, no ults) MUST fail (proves puzzle is not an auto-win)
      const passiveSnap = runPassivePuzzle(puzzleId);
      expect(
        passiveSnap.phase,
        `${puzzleId} passive play should fail (remaining HP=${passiveSnap.baseHp})`,
      ).toBe('defeat');

      // 3) Deliberate tactical solution MUST win cleanly
      const solved = solvePuzzle(puzzleId);
      expect(
        solved.snapshot.phase,
        `${puzzleId} tactical solution should win (wave=${solved.snapshot.wave}, hp=${solved.snapshot.baseHp})`,
      ).toBe('victory');
      expect(solved.snapshot.baseHp).toBeGreaterThan(0);
      if (
        puzzleId === 'pz_03_boss_interrupt' ||
        puzzleId === 'pz_08_ember_freeze' ||
        puzzleId === 'pz_12_dual_spirits_finale'
      ) {
        expect(solved.bossInterrupts).toBeGreaterThanOrEqual(1);
      }

      // 4) Canonical replay export & RL2 compact share code round-trip
      expect(solved.replay.options).toEqual({ puzzleId });
      const code = encodeReplayShareCode(solved.replay, solved.stateHash);
      expect(code.startsWith('RL2-')).toBe(true);
      expect(code.length).toBeLessThan(160);

      const decoded = decodeReplayShareCode(code);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) {
        expect(decoded.bundle.stateHash).toBe(solved.stateHash);
        expect(decoded.bundle.replay.options).toEqual({ puzzleId });
      }

      const verified = parseAndVerifyReplayJson(code);
      expect(verified.ok).toBe(true);
      expect(verified.hashMatched).toBe(true);
      expect(verified.victory).toBe(true);
      expect(verified.isStandardRules).toBe(false);
    });
  }

  it('Block 6 (#9-#12): enforces real positioning & ult-timing choices (swapped no-ult & no-swap spam lose on all 4; swapped spam also loses on #11-#12)', () => {
    const runPolicyMode = (puzzleId: PuzzleTrialId, doSwap: boolean, castUlts: boolean) => {
      const def = getPuzzleDef(puzzleId)!;
      const sim = new RunelineSim(def.seed, { puzzleId });
      if (doSwap) {
        const policy = PUZZLE_SOLUTIONS[puzzleId];
        for (const [fromSlot, toSlot] of policy.prepSwaps ?? []) {
          sim.issueCommand({ type: 'swap_slot', fromSlot, toSlot });
        }
      }
      for (let guard = 0; guard < 10; guard++) {
        const phase = sim.getPhase();
        if (phase === 'victory' || phase === 'defeat') break;
        if (phase === 'prep') sim.issueCommand({ type: 'start_wave' });
        for (let t = 0; t < TICK_RATE * 150 && sim.getPhase() === 'wave'; t++) {
          if (castUlts && t % 6 === 0) {
            for (const h of sim.getSnapshot().heroes) {
              if (h.energy >= h.maxEnergy) {
                sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
              }
            }
          }
          sim.step(1);
        }
      }
      return sim.getSnapshot().phase;
    };

    const block6Ids: readonly PuzzleTrialId[] = [
      'pz_09_charge_breaker',
      'pz_10_banner_snipe',
      'pz_11_moxiao_crescendo',
      'pz_12_dual_spirits_finale',
    ];
    for (const id of block6Ids) {
      expect(runPolicyMode(id, true, false), `${id} swapped no-ult should fail`).toBe('defeat');
      expect(runPolicyMode(id, false, true), `${id} no-swap spam should fail`).toBe('defeat');
    }
    expect(runPolicyMode('pz_11_moxiao_crescendo', true, true), 'pz_11 swapped spam should fail').toBe('defeat');
    expect(runPolicyMode('pz_12_dual_spirits_finale', true, true), 'pz_12 swapped spam should fail').toBe('defeat');
  });

  it('blocks puzzle anti-cheat exploits (recruit_hero, enter_endless, hybrid override options)', () => {
    const def = getPuzzleDef('pz_01_highland_antiair')!;
    const sim = new RunelineSim(def.seed, { puzzleId: def.id });
    expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(false);
    expect(sim.getSnapshot().heroes.length).toBe(def.placements.length);

    // Tampered hybrid options (puzzleId + extra starterRunes/mapId) must be rejected everywhere
    const tamperedReplay: SimReplay = {
      seed: def.seed,
      totalTicks: 10,
      commands: [],
      options: {
        puzzleId: def.id,
        starterRunes: ['rune_ink_weight'],
      },
    };
    expect(RunelineSim.validateReplayPayload(tamperedReplay)).not.toBeNull();
    expect(() => encodeReplayShareCode(tamperedReplay, '12345678')).toThrow();
    const jsonCheck = decodeReplayShareInput(serializeReplayBundle(tamperedReplay, '12345678'));
    expect(jsonCheck.ok).toBe(false);

    // Invalid puzzleId rejected
    const invalidIdReplay = {
      seed: def.seed,
      totalTicks: 0,
      commands: [],
      options: { puzzleId: 'toString' as PuzzleTrialId },
    };
    expect(RunelineSim.validateReplayPayload(invalidIdReplay)).not.toBeNull();

    // enter_endless blocked even after victory
    const solved = solvePuzzle('pz_01_highland_antiair');
    expect(solved.sim.issueCommand({ type: 'enter_endless' })).toBe(false);
    expect(solved.sim.getSnapshot().endlessMode).toBe(false);
  });

  it('grants one-time ink shards in MetaProgressStore without polluting standard stats & round-trips backups', () => {
    const storage = createMemoryStorage();
    const meta = new MetaProgressStore(storage);
    const settings = new SettingsStore(storage);
    const before = meta.getData();
    const startShards = before.inkShards;

    const solvedSlow = solvePuzzle('pz_01_highland_antiair', 60);
    const solved = solvePuzzle('pz_01_highland_antiair');
    const def = getPuzzleDef('pz_01_highland_antiair')!;
    expect(solvedSlow.snapshot.phase).toBe('victory');
    expect(solved.snapshot.phase).toBe('victory');
    expect(solved.replay.totalTicks).toBeLessThan(solvedSlow.replay.totalTicks);

    // First clear (slower) awards one-time ink shards & stamps seal
    const first = meta.recordPuzzleClear(def.id, solvedSlow.replay, solvedSlow.stateHash);
    expect(first.ok).toBe(true);
    expect(first.firstClear).toBe(true);
    expect(first.isNewBest).toBe(true);
    expect(first.shardsEarned).toBe(def.rewardShards);
    expect(first.completedCount).toBe(1);
    expect(meta.isPuzzleCompleted(def.id)).toBe(true);
    expect(meta.getData().inkShards).toBe(startShards + def.rewardShards);
    expect(meta.getData().puzzleRecords[def.id]?.stateHash).toBe(solvedSlow.stateHash);

    // Zero pollution of standard progression/codex/achievements
    const after = meta.getData();
    expect(after.totalRuns).toBe(0);
    expect(after.victories).toBe(0);
    expect(after.bestWave).toBe(0);
    expect(after.recentRuns).toHaveLength(0);
    expect(after.discoveredHeroes).toHaveLength(0);
    expect(after.discoveredEnemies).toHaveLength(0);
    expect(after.unlockedAchievements).toHaveLength(0);

    // Repeat clear with strictly better score (shorter totalTicks) awards 0 shards, flags isNewBest, and replaces record
    const improved = meta.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(improved.ok).toBe(true);
    expect(improved.firstClear).toBe(false);
    expect(improved.isNewBest).toBe(true);
    expect(improved.shardsEarned).toBe(0);
    expect(meta.getData().inkShards).toBe(startShards + def.rewardShards);
    expect(meta.getData().puzzleRecords[def.id]?.stateHash).toBe(solved.stateHash);
    expect(meta.getData().puzzleRecords[def.id]?.totalTicks).toBe(solved.replay.totalTicks);

    // Identical repeat clear awards 0 shards and isNewBest = false
    const repeat = meta.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(repeat.ok).toBe(true);
    expect(repeat.firstClear).toBe(false);
    expect(repeat.isNewBest).toBe(false);
    expect(repeat.shardsEarned).toBe(0);
    expect(meta.getData().inkShards).toBe(startShards + def.rewardShards);

    // Reject defeat replay, wrong puzzleId, wrong hash
    const passiveSim = new RunelineSim(def.seed, { puzzleId: def.id });
    passiveSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 120 && passiveSim.getPhase() === 'wave'; t++) {
      passiveSim.step(1);
    }
    const failClear = meta.recordPuzzleClear(
      def.id,
      passiveSim.exportReplay(),
      passiveSim.getStateHash(),
    );
    expect(failClear.ok).toBe(false);

    const wrongId = meta.recordPuzzleClear(
      'pz_02_frost_flame_combo',
      solved.replay,
      solved.stateHash,
    );
    expect(wrongId.ok).toBe(false);

    const wrongHash = meta.recordPuzzleClear(def.id, solved.replay, 'deadbeef');
    expect(wrongHash.ok).toBe(false);

    // Full save backup export/import round-trip preserves completedPuzzles & puzzleRecords
    expect(first.isNewBest).toBe(true);
    expect(repeat.isNewBest).toBe(false);
    expect(meta.getData().puzzleRecords[def.id]?.stateHash).toBe(solved.stateHash);
    expect(meta.getData().puzzleRecords[def.id]?.baseHp).toBe(solved.snapshot.baseHp);

    const exportedJson = exportSaveBackupJson(meta.getData(), settings.get(), 1_760_000_000_000);
    const parsed = validateAndParseSaveBackup(exportedJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.backup.meta.completedPuzzles).toEqual(['pz_01_highland_antiair']);
      expect(parsed.backup.meta.puzzleRecords[def.id]?.stateHash).toBe(solved.stateHash);
    }

    const storage2 = createMemoryStorage();
    const meta2 = new MetaProgressStore(storage2);
    const settings2 = new SettingsStore(storage2);
    const imported = importSaveBackupAtomic(exportedJson, meta2, settings2);
    expect(imported.ok).toBe(true);
    expect(meta2.getData().completedPuzzles).toEqual(['pz_01_highland_antiair']);
    expect(meta2.getData().puzzleRecords[def.id]?.stateHash).toBe(solved.stateHash);

    // Backward-compatible import of pre-M13-3 v1 backup missing completedPuzzles & puzzleRecords
    const legacyMeta = { ...meta.getData() } as Record<string, unknown>;
    delete legacyMeta.completedPuzzles;
    delete legacyMeta.puzzleRecords;
    const legacyJson = exportSaveBackupJson(
      legacyMeta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_001,
    );
    const legacyParsed = validateAndParseSaveBackup(legacyJson);
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.backup.meta.completedPuzzles).toEqual([]);
      expect(legacyParsed.backup.meta.puzzleRecords).toEqual({});
    }

    // Inconsistent backup (puzzleRecords entry not in completedPuzzles) is rejected
    const mismatchMeta = { ...meta.getData(), completedPuzzles: [] };
    const mismatchJson = exportSaveBackupJson(
      mismatchMeta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_002,
    );
    expect(validateAndParseSaveBackup(mismatchJson).ok).toBe(false);

    // Inconsistent backup omitting completedPuzzles entirely while including non-empty puzzleRecords is also rejected
    const missingCompletedMeta = { ...meta.getData() } as Record<string, unknown>;
    delete missingCompletedMeta.completedPuzzles;
    const missingCompletedJson = exportSaveBackupJson(
      missingCompletedMeta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_004,
    );
    expect(validateAndParseSaveBackup(missingCompletedJson).ok).toBe(false);

    // Corrupted completedPuzzles in backup is rejected
    const badMeta = { ...meta.getData(), completedPuzzles: ['pz_99_fake'] };
    const badJson = exportSaveBackupJson(
      badMeta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_003,
    );
    const badParsed = validateAndParseSaveBackup(badJson);
    expect(badParsed.ok).toBe(false);
  });
});
