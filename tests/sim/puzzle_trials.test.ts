import { describe, expect, it } from 'vitest';
import {
  ALL_PUZZLE_IDS,
  HERO_DEFS,
  MAP_DEFS,
  PUZZLE_TRIAL_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  getHeroTerrainFit,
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

  // #13 双渡镜映: 2 swaps ([0, 1], [3, 6]) light up BOTH Mirror Links (0↔7 影, 1↔6 星) with 4/4 ideal terrain!
  pz_13_mirror_crossing_link: {
    prepSwaps: [
      [0, 1],
      [3, 6],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Step 1: Open with frost freeze+vuln (shuangxing #6 / linyan #7) when >=3 enemies group on the bridge
      for (const slot of [6, 7]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (p && (p.grade === 'perfect' || (p.grade === 'good' && p.hitCount >= 3) || p.maxDangerRatio >= 0.72)) {
          return slot;
        }
      }
      // Step 2: Chain chizhu (#1) / yingfeng (#0) on combo-marked targets or perfect cluster -> 2x bridge shield shatter + +6 mirror twin energy
      for (const slot of [1, 0]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (p && (p.grade === 'perfect' || p.comboCount >= 1 || p.maxDangerRatio >= 0.72)) {
          return slot;
        }
      }
      return null;
    },
  },

  // #14 三才镇岳: 3 swaps ([1, 0], [2, 1], [4, 2]) put jinge (#0 highland), chiwei (#1 choke), xuanpan (#2 spring), qingsuo (#5 spring) -> activates 三才镇岳阵!
  pz_14_tri_balance_bastion: {
    prepSwaps: [
      [1, 0],
      [2, 1],
      [4, 2],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Cancel charging horn_charger with xuanpan (#2) or jinge (#0) knockback on non-early hit
      const hasChargingHorn = snap.enemies.some(
        (e) => e.type === 'horn_charger' && e.hasteTimer > 0 && e.freezeTimer <= 0,
      );
      if (hasChargingHorn) {
        for (const slot of [2, 0]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p && !p.ultConflict && p.grade !== 'early' && p.hitCount >= 2) return slot;
        }
      }
      // Prioritize qingsuo (#5) / xuanpan (#2) perfect ults to keep gateShield active for 三才镇岳阵 +8%/+16% team dmg, then chiwei (#1) / jinge (#0)
      for (const slot of [5, 2, 1, 0]) {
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

  // #15 孤峰裂甲: 4 swaps ([3, 2], [4, 5], [1, 0], [6, 4]) send yingfeng/hanfeng/yanzhui onto Star Summit highlands (#2/#5/#0) & moyu to choke (#4)
  pz_15_highland_pierce_siege: {
    prepSwaps: [
      [3, 2],
      [4, 5],
      [1, 0],
      [6, 4],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Lead with moyu (#4) armor break + vuln, then highland carries yanzhui (#0) / hanfeng (#5) / yingfeng (#2) on perfect/combo
      for (const slot of [4, 5, 0, 2]) {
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

  // #16 双渡双王: 3 swaps ([0, 1], [0, 3], [3, 4]) light up ALL 3 Mirror Links (0↔7 星, 1↔6 焰盾, 4↔3 霜) under leyline_mirror_tide + Bridge Rapids + Twin-Boss!
  pz_16_mirror_twin_boss_finale: {
    prepSwaps: [
      [0, 1],
      [0, 3],
      [3, 4],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Top priority: interrupt EITHER boss during 0.78s Abyss red telegraph
      if (snap.anyBossTelegraph) {
        for (const slot of [7, 3, 1, 0, 4, 6]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      // Keep at least 1 ult ready while any boss is alive to catch staggered dual red telegraphs
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;

      // Setup debuffs (yexing #7 / bingzhang #3) -> combo-exempt payoff (luodun #1 / xueya #4 / xingren #0 / chigang #6)
      for (const slot of [7, 3, 1, 4, 0, 6]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.86) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.78) {
          return slot;
        }
      }
      return null;
    },
  },

  // #17 璇枢回潮: 4 swaps ([2, 0], [7, 2], [1, 3], [5, 4]) place linyan/bingzhang on Map 2 springs (leyline_spring_echo), xuanshu on choke #2, xueya on highland #3
  pz_17_xuanshu_spring_echo: {
    prepSwaps: [
      [2, 0],
      [7, 2],
      [1, 3],
      [5, 4],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup freeze first (linyan #0 / bingzhang #4), then payoff (xuanshu #2 / xueya #3)
      for (const slot of [0, 4, 2, 3]) {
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

  // #18 墨涡震波: 4 swaps ([0, 2], [1, 5], [4, 3], [6, 7]) pack chizhu/xuanshu/chiwei onto Map 4 inner double-lane chokes + yexing on spring #5 under mut_aftershock_pulse
  pz_18_vortex_aftershock: {
    prepSwaps: [
      [0, 2],
      [1, 5],
      [4, 3],
      [6, 7],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Lead with yexing (#5) vuln setup, then xuanshu (#3) / chiwei (#7) / chizhu (#2) >=3-hit perfect ults for 30% true-dmg 1.5x shatter aftershock!
      for (const slot of [5, 3, 7, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if ((p.grade === 'perfect' && p.hitCount >= 3) || p.comboCount >= 2 || p.maxDangerRatio >= 0.78) {
          return slot;
        }
      }
      return null;
    },
  },

  // #19 玄盾激锋: 3 swaps ([1, 0], [2, 1], [4, 2]) activate Map 1 三才镇岳阵 (cap 8->10) + mut_bastion_fervor (+28% AS / +32% Crit at 8 shields)
  pz_19_bastion_fervor_hold: {
    prepSwaps: [
      [1, 0],
      [2, 1],
      [4, 2],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      const hasChargingHorn = snap.enemies.some(
        (e) => e.type === 'horn_charger' && e.hasteTimer > 0 && e.freezeTimer <= 0,
      );
      if (hasChargingHorn) {
        for (const slot of [1, 0]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p && !p.ultConflict && p.grade !== 'early' && p.hitCount >= 2) return slot;
        }
      }
      // Setup qingsuo (#5) vuln+shield, luodun (#1) burn, chigang (#2) +2 shield on burning, jinge (#0) payoff
      for (const slot of [5, 1, 2, 0]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.72) {
          return slot;
        }
      }
      return null;
    },
  },

  // #20 镜枢绝震: 4 swaps ([5, 0], [1, 5], [2, 1], [3, 2]) place all 6 heroes on exact ideal terrain + activate all 3 Mirror Links under dual Block 14 mutators + Abyss Sovereign Boss!
  pz_20_xuanshu_abyss_finale: {
    prepSwaps: [
      [5, 0],
      [1, 5],
      [2, 1],
      [3, 2],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [6, 7, 1, 0, 5, 2]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup linyan (#6) / qingsuo (#7), burn luodun (#5) -> chigang (#2) +2 shield, payoff xuanshu (#1) / jinge (#0)
      for (const slot of [6, 7, 1, 5, 2, 0]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.86) continue;
        if ((p.grade === 'perfect' && p.hitCount >= 3) || p.comboCount >= 2 || p.maxDangerRatio >= 0.76) {
          return slot;
        }
      }
      return null;
    },
  },

  // #21 断势回澜: 4 swaps ([3, 0], [4, 2], [6, 5], [7, 6]) place jinge/moxiao/xingren on highland + linyan on spring;
  // interrupt BOTH Twin Bosses (mistqueen + healer_king) to trigger rune_interrupt_surge +15 team energy & 3s vuln!
  pz_21_interrupt_surge_twin: {
    prepSwaps: [
      [3, 0],
      [4, 2],
      [6, 5],
      [7, 6],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [6, 0, 2, 5]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup with linyan (#6) / jinge (#0), then cash in moxiao (#2) / xingren (#5) on combo/perfect windows
      for (const slot of [6, 0, 2, 5]) {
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

  // #22 双契映灵: 4 swaps ([2, 0], [4, 7], [1, 4], [5, 3]) activate 2 Mirror Links ([0, 7] 霜 & [3, 4] 影) + 4/4 ideal terrains + 3x 4-tier synergies!
  pz_22_mirror_harmony_tri: {
    prepSwaps: [
      [2, 0],
      [4, 7],
      [1, 4],
      [5, 3],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup yexing (#3) / linyan (#7), then payoff moxiao (#4) / hanfeng (#0) without slamming into resonance conflict
      for (const slot of [3, 7, 4, 0]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p || p.ultConflict) continue;
        if (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.74) {
          return slot;
        }
      }
      return null;
    },
  },

  // #23 裂甲追星: 4 swaps ([1, 0], [4, 3], [6, 1], [7, 2]) activate leyline_tri_balance + 3 single-target crit carries shredding mut_iron_vanguard shields & Rocklord!
  pz_23_pierce_afterburn_shatter: {
    prepSwaps: [
      [1, 0],
      [4, 3],
      [6, 1],
      [7, 2],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [2, 1, 0, 3]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup linyan (#2) / jinge (#0), knockback luodun (#1), combo payoff yingfeng (#3)
      for (const slot of [2, 0, 3, 1]) {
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

  // #24 余韵绝潮: 3 swaps ([3, 0], [2, 5], [1, 5]) light up all 3 Mirror Links ([0, 1, 2, 5, 6, 7]) + 6/6 ideal terrains;
  // leverage rune_echo_reservoir + rune_overcharge_amp under Abyss Seal & interrupt boss_w25_ember_titan!
  pz_24_echo_reservoir_crescendo: {
    prepSwaps: [
      [3, 0],
      [2, 5],
      [1, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [2, 7, 5, 0, 6, 1]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup linyan (#2) / qingsuo (#7), then trigger rune_echo_reservoir via xuanshu (#5) / chizhu (#1) / xingren (#0) / chigang (#6)
      for (const slot of [2, 7, 5, 1, 0, 6]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.86) continue;
        if ((p.grade === 'perfect' && (p.hitCount >= 4 || p.comboCount > 0)) || p.maxDangerRatio >= 0.76) {
          return slot;
        }
      }
      return null;
    },
  },

  // #25 百八蓄势: 4 swaps ([1, 0], [3, 4], [6, 2], [5, 3]) align yexing/linyan on springs + chizhu choke + xingren highland;
  // hold into 180 overcharge cap under mut_overcharge_tide + rune_overcharge_amp (+14%/10) for massive Perfect Ults!
  pz_25_overcharge_tide_spring: {
    prepSwaps: [
      [1, 0],
      [3, 4],
      [6, 2],
      [5, 3],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup linyan (#4) / yexing (#0), payoff xingren (#3) / chizhu (#2) once overcharged or at high danger
      for (const slot of [4, 0, 3, 2]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(slot);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.85) continue;
        if (
          (h.energy >= 115 && p.grade === 'perfect') ||
          (p.maxDangerRatio >= 0.75 && p.grade !== 'early')
        ) {
          return slot;
        }
      }
      return null;
    },
  },

  // #26 跨岸救阵: 4 swaps ([1, 0], [2, 7], [3, 4], [5, 3]) rescue jinge & linyan from choke mismatch AND light up [0, 7] 锋 + [3, 4] 影 Mirror Links so xingren on spring #8 inherits highland ideal resonance!
  pz_26_mirror_ideal_rescue: {
    prepSwaps: [
      [1, 0],
      [2, 7],
      [3, 4],
      [5, 3],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup linyan (#3) / jinge (#0), payoff moxiao (#4) / xingren (#7)
      for (const slot of [3, 0, 4, 7]) {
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

  // #27 双渡过载: 4 swaps ([1, 0], [5, 7], [2, 1], [4, 6]) activate [0, 7] 霜 + [1, 6] 星 Mirror Links on Map #5;
  // double-interrupt Rocklord & Frostgale to fuel 165 overcharge ults via rune_interrupt_surge + leyline_mirror_tide!
  pz_27_mirror_overcharge_twin: {
    prepSwaps: [
      [1, 0],
      [5, 7],
      [2, 1],
      [4, 6],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [7, 6, 0, 1]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup linyan (#7) / qingsuo (#6), payoff xueya (#0) / chizhu (#1)
      for (const slot of [7, 6, 0, 1]) {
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

  // #28 镜渊双律: 3 swaps ([3, 0], [2, 5], [1, 5]) rescue linyan & activate all 3 Mirror Links ([0, 1, 2, 5, 6, 7]) + 6/6 ideal terrains under Abyss Seal dual Block 20 mutators!
  pz_28_mirror_dual_resonance_finale: {
    prepSwaps: [
      [3, 0],
      [2, 5],
      [1, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [2, 7, 5, 0, 6, 1]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Setup linyan (#2) / qingsuo (#7), payoff xuanshu (#5) / chizhu (#1) / jinge (#0) / chigang (#6)
      for (const slot of [2, 7, 5, 1, 0, 6]) {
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

  // #29 蚀爆双渡: 4 swaps ([0, 1], [4, 6], [5, 2], [3, 5]) align all 4 heroes onto ideal Twin-Bridge slots ([1, 2, 5, 6])
  // with 2 Mirror Links (2↔7 星 + 3↔6 霜) and trigger cascading mut_chain_detonation true-damage shatter!
  pz_29_mirror_chain_detonation: {
    prepSwaps: [
      [0, 1],
      [4, 6],
      [5, 2],
      [3, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      // Setup linyan (#2) / qingsuo (#6), payoff shuangzhu (#5) / chizhu (#1)
      for (const slot of [2, 6, 5, 1]) {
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

  // #30 破壳封山: 3 swaps ([3, 0], [2, 5], [1, 5]) light up all 3 Mirror Links ([0, 1, 2, 5, 6, 7]) + 6/6 ideal terrains;
  // burn cracks the >=70% shell under Abyss Seal dual Block 25 vermilion mutators and executes boss_w30_ink_sovereign!
  pz_30_mirror_execution_grand_finale: {
    prepSwaps: [
      [3, 0],
      [2, 5],
      [1, 5],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const slot of [2, 7, 6, 5, 1, 0]) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(slot);
          if (p?.willInterruptBoss) return slot;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      for (const slot of [2, 7, 6, 5, 1, 0]) {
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

  // #31 连阵交锋: 4 swaps ([3, 2], [4, 5], [0, 6], [1, 4]) move all 4 heroes onto 4/4 ideal Star Summit ridge slots,
  // chaining alternating-hero 4.5s perfect crossfire relays (+22%/+10/3s +12% AS) and interrupting boss_w15_frostgale!
  pz_31_crossfire_tempo_relay: {
    prepSwaps: [
      [3, 2],
      [4, 5],
      [0, 6],
      [1, 4],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        let fallback: number | null = null;
        for (const h of snap.heroes) {
          if (h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(h.slotIndex);
          if (p?.willInterruptBoss) {
            if (p.crossfireRelay) return h.slotIndex;
            if (fallback === null) fallback = h.slotIndex;
          }
        }
        if (fallback !== null) return fallback;
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      // Cash in armed 4.5s crossfire relay with a different hero's clean perfect ult first!
      for (const h of snap.heroes) {
        if (h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p || p.ultConflict || p.grade !== 'perfect') continue;
        if (p.crossfireRelay) return h.slotIndex;
      }
      // Arm a fresh 4.5s relay window with a clean perfect ult (never break window with non-perfect!)
      for (const id of ['qingsuo', 'jinge', 'xingren', 'chizhu'] as const) {
        const h = snap.heroes.find((x) => x.id === id);
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p || p.ultConflict) continue;
        if (p.grade === 'perfect') return h.slotIndex;
      }
      return null;
    },
  },

  // #32 临关伏斩: 4 swaps ([0, 5], [1, 7], [2, 4], [3, 6]) pull the Abyss Seal squad into 5/5 ideal back-half ambush slots;
  // chizhu burn DoT bypasses <42% outer reduction while ults hold strictly for >=60% inner 1.50x shatter & Ember Titan interrupts!
  pz_32_gate_crescendo_ambush: {
    prepSwaps: [
      [0, 5],
      [1, 7],
      [2, 4],
      [3, 6],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const id of ['qingsuo', 'xuanpan', 'jinge', 'luodun', 'chizhu'] as const) {
          const h = snap.heroes.find((x) => x.id === id);
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(h.slotIndex);
          if (p?.willInterruptBoss) return h.slotIndex;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
      if (bossAlive && readyCount <= 1) return null;
      for (const id of ['qingsuo', 'xuanpan', 'jinge', 'luodun', 'chizhu'] as const) {
        const h = snap.heroes.find((x) => x.id === id);
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.86) continue;
        if (p.maxDangerRatio >= 0.62 && (p.grade === 'perfect' || p.comboCount >= 2)) {
          return h.slotIndex;
        }
        if (p.maxDangerRatio >= 0.82 && p.grade !== 'early') return h.slotIndex;
      }
      return null;
    },
  },

  // #33 幽泉碎盾: 4 swaps ([0, 3], [0, 2], [1, 4], [5, 7]) move 0/5 ideal (2 neutral -12%) -> 5/5 ideal Frost-Blade
  // squad on Youjian Ravine under v14 leyline_spring_echo (+30% controlled/setup direct-hit shatter) + mut_aftershock_pulse.
  pz_33_v14_spring_shatter: {
    prepSwaps: [
      [0, 3],
      [0, 2],
      [1, 4],
      [5, 7],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const id of ['linyan', 'shuangxing', 'xuanshu', 'hanfeng', 'xingren'] as const) {
          const h = snap.heroes.find((x) => x.id === id);
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(h.slotIndex);
          if (p?.willInterruptBoss) return h.slotIndex;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const ready = snap.heroes.filter((h) => h.energy >= h.maxEnergy);
      if (bossAlive && ready.length <= 1) return null;
      for (const id of ['linyan', 'shuangxing', 'xuanshu', 'hanfeng', 'xingren'] as const) {
        const h = snap.heroes.find((x) => x.id === id);
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p || p.ultConflict) continue;
        const effHits = p.effectiveHitCount ?? p.hitCount;
        if (p.grade === 'perfect' && (effHits >= 3 || p.maxDangerRatio >= 0.65 || bossAlive)) {
          return h.slotIndex;
        }
        if (p.grade !== 'early' && p.maxDangerRatio >= 0.8) return h.slotIndex;
      }
      return null;
    },
  },

  // #34 双王留断: 4 swaps ([2, 4], [5, 1], [3, 5], [7, 6]) move 0/5 ideal (2 neutral -20%) -> 5/5 ideal Star Summit
  // Abyss Seal Twin-Boss squad; preserves 1 ready interrupt ult to cancel both Healer King & Ember Titan telegraphs.
  pz_34_abyss_twin_interrupt: {
    prepSwaps: [
      [2, 4],
      [5, 1],
      [3, 5],
      [7, 6],
    ],
    decideUltSlot: (sim) => {
      const snap = sim.getSnapshot();
      if (snap.anyBossTelegraph) {
        for (const id of ['qingsuo', 'linyan', 'jinge', 'xingren', 'chizhu'] as const) {
          const h = snap.heroes.find((x) => x.id === id);
          if (!h || h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(h.slotIndex);
          if (p?.willInterruptBoss) return h.slotIndex;
        }
      }
      const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
      const ready = snap.heroes.filter((h) => h.energy >= h.maxEnergy);
      if (bossAlive && ready.length <= 1) return null;
      for (const id of ['xingren', 'chizhu'] as const) {
        const h = snap.heroes.find((x) => x.id === id);
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p || p.ultConflict) continue;
        if (snap.ultResonanceTimer > 0 && p.grade === 'perfect') return h.slotIndex;
      }
      for (const id of ['qingsuo', 'linyan', 'jinge', 'xingren', 'chizhu'] as const) {
        const h = snap.heroes.find((x) => x.id === id);
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(h.slotIndex);
        if (!p) continue;
        if (p.ultConflict && p.maxDangerRatio < 0.88) continue;
        if (p.grade === 'perfect') return h.slotIndex;
        if (p.grade !== 'early' && p.maxDangerRatio >= 0.82) return h.slotIndex;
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
  const interruptedBossTypes = new Set<string>();
  let maxGateShield = 0;
  let synergyDamageEvents = 0;
  let crossfireRelays = 0;
  let crossfireAsBuffRefreshes = 0;
  let maxCrossfireAsBuffTimer = 0;
  let prevCrossfireAsBuffTimer = 0;
  let innerAmbushUlts = 0;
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
          const preview = sim.previewUlt(slot);
          if (sim.issueCommand({ type: 'cast_ult', slotIndex: slot })) {
            if (preview?.crossfireRelay) crossfireRelays += 1;
            if (preview && preview.maxDangerRatio >= 0.6) innerAmbushUlts += 1;
          }
        }
      }
      sim.step(1);
      const stepSnap = sim.getSnapshot();
      const stepShield = stepSnap.gateShield;
      if (stepShield > maxGateShield) maxGateShield = stepShield;
      const stepAsBuff = stepSnap.mutCrossfireAsBuffTimer ?? 0;
      if (stepAsBuff > maxCrossfireAsBuffTimer) maxCrossfireAsBuffTimer = stepAsBuff;
      if (stepAsBuff > prevCrossfireAsBuffTimer + 0.01) {
        crossfireAsBuffRefreshes += 1;
      }
      prevCrossfireAsBuffTimer = stepAsBuff;
      const evs = sim.drainEvents();
      for (const ev of evs) {
        if (ev.type === 'boss_interrupted') {
          bossInterrupts += 1;
          interruptedBossTypes.add(ev.enemyType);
        }
        if (ev.type === 'damage' && ev.source === 'synergy') {
          synergyDamageEvents += 1;
        }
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
    interruptedBossTypes,
    maxGateShield,
    synergyDamageEvents,
    crossfireRelays,
    crossfireAsBuffRefreshes,
    maxCrossfireAsBuffTimer,
    innerAmbushUlts,
  };
}

describe('M13-3a / Block 6 / Block 12 / Block 15 / Block 19 / Block 22 / Block 26 / Block 29 / Block 39: Curated Tactical Puzzle Trials (残局演武 · 34关)', () => {
  it('defines 34 valid, well-structured trials covering all 5 maps, all 6 bosses, and 1520 total ink shards', () => {
    expect(ALL_PUZZLE_IDS).toHaveLength(34);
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

    expect(seenMaps.size).toBe(5);
    expect(seenDiffs.size).toBe(3);
    expect(totalShards).toBe(1520);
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
        puzzleId === 'pz_12_dual_spirits_finale' ||
        puzzleId === 'pz_16_mirror_twin_boss_finale' ||
        puzzleId === 'pz_20_xuanshu_abyss_finale' ||
        puzzleId === 'pz_21_interrupt_surge_twin' ||
        puzzleId === 'pz_23_pierce_afterburn_shatter' ||
        puzzleId === 'pz_24_echo_reservoir_crescendo' ||
        puzzleId === 'pz_27_mirror_overcharge_twin' ||
        puzzleId === 'pz_28_mirror_dual_resonance_finale' ||
        puzzleId === 'pz_30_mirror_execution_grand_finale' ||
        puzzleId === 'pz_31_crossfire_tempo_relay' ||
        puzzleId === 'pz_32_gate_crescendo_ambush' ||
        puzzleId === 'pz_33_v14_spring_shatter' ||
        puzzleId === 'pz_34_abyss_twin_interrupt'
      ) {
        expect(solved.bossInterrupts).toBeGreaterThanOrEqual(
          puzzleId === 'pz_16_mirror_twin_boss_finale' ||
            puzzleId === 'pz_21_interrupt_surge_twin' ||
            puzzleId === 'pz_27_mirror_overcharge_twin' ||
            puzzleId === 'pz_31_crossfire_tempo_relay' ||
            puzzleId === 'pz_32_gate_crescendo_ambush' ||
            puzzleId === 'pz_33_v14_spring_shatter' ||
            puzzleId === 'pz_34_abyss_twin_interrupt'
            ? 2
            : 1,
        );
        if (puzzleId === 'pz_16_mirror_twin_boss_finale' || puzzleId === 'pz_27_mirror_overcharge_twin') {
          expect(solved.interruptedBossTypes.has('boss_w5_rocklord')).toBe(true);
          expect(solved.interruptedBossTypes.has('boss_w15_frostgale')).toBe(true);
        }
        if (
          puzzleId === 'pz_20_xuanshu_abyss_finale' ||
          puzzleId === 'pz_28_mirror_dual_resonance_finale' ||
          puzzleId === 'pz_30_mirror_execution_grand_finale'
        ) {
          expect(solved.interruptedBossTypes.has('boss_w30_ink_sovereign')).toBe(true);
        }
        if (puzzleId === 'pz_21_interrupt_surge_twin') {
          expect(solved.interruptedBossTypes.has('boss_w10_mistqueen')).toBe(true);
          expect(solved.interruptedBossTypes.has('boss_w20_healer_king')).toBe(true);
        }
        if (puzzleId === 'pz_23_pierce_afterburn_shatter') {
          expect(solved.interruptedBossTypes.has('boss_w5_rocklord')).toBe(true);
        }
        if (puzzleId === 'pz_24_echo_reservoir_crescendo' || puzzleId === 'pz_32_gate_crescendo_ambush') {
          expect(solved.interruptedBossTypes.has('boss_w25_ember_titan')).toBe(true);
        }
        if (puzzleId === 'pz_31_crossfire_tempo_relay' || puzzleId === 'pz_33_v14_spring_shatter') {
          expect(solved.interruptedBossTypes.has('boss_w15_frostgale')).toBe(true);
        }
        if (puzzleId === 'pz_34_abyss_twin_interrupt') {
          expect(solved.interruptedBossTypes.has('boss_w20_healer_king')).toBe(true);
          expect(solved.interruptedBossTypes.has('boss_w25_ember_titan')).toBe(true);
        }
      }
      if (puzzleId === 'pz_31_crossfire_tempo_relay') {
        expect(solved.crossfireRelays).toBeGreaterThanOrEqual(8);
        expect(solved.crossfireAsBuffRefreshes).toBeGreaterThanOrEqual(8);
        expect(solved.maxCrossfireAsBuffTimer).toBeGreaterThan(2.5);
      }
      if (puzzleId === 'pz_32_gate_crescendo_ambush') {
        expect(solved.innerAmbushUlts).toBeGreaterThanOrEqual(10);
      }
      if (puzzleId === 'pz_14_tri_balance_bastion') {
        // Proves leyline_tri_balance (+2 gateShield cap above normal cap 6) was genuinely active in combat!
        expect(solved.maxGateShield).toBeGreaterThan(6);
      }
      if (
        puzzleId === 'pz_18_vortex_aftershock' ||
        puzzleId === 'pz_20_xuanshu_abyss_finale' ||
        puzzleId === 'pz_29_mirror_chain_detonation' ||
        puzzleId === 'pz_30_mirror_execution_grand_finale' ||
        puzzleId === 'pz_33_v14_spring_shatter'
      ) {
        // Proves mut_aftershock_pulse / mut_chain_detonation true-damage synergy blasts genuinely fired during tactical play
        expect(solved.synergyDamageEvents).toBeGreaterThan(0);
      }
      if (puzzleId === 'pz_19_bastion_fervor_hold' || puzzleId === 'pz_20_xuanshu_abyss_finale') {
        // Proves mut_bastion_fervor full 8-stack cap was reached during tactical play
        expect(solved.maxGateShield).toBeGreaterThanOrEqual(8);
      }
      if (
        puzzleId === 'pz_17_xuanshu_spring_echo' ||
        puzzleId === 'pz_18_vortex_aftershock' ||
        puzzleId === 'pz_19_bastion_fervor_hold' ||
        puzzleId === 'pz_20_xuanshu_abyss_finale' ||
        puzzleId === 'pz_21_interrupt_surge_twin' ||
        puzzleId === 'pz_22_mirror_harmony_tri' ||
        puzzleId === 'pz_23_pierce_afterburn_shatter' ||
        puzzleId === 'pz_24_echo_reservoir_crescendo' ||
        puzzleId === 'pz_25_overcharge_tide_spring' ||
        puzzleId === 'pz_26_mirror_ideal_rescue' ||
        puzzleId === 'pz_27_mirror_overcharge_twin' ||
        puzzleId === 'pz_28_mirror_dual_resonance_finale' ||
        puzzleId === 'pz_29_mirror_chain_detonation' ||
        puzzleId === 'pz_30_mirror_execution_grand_finale' ||
        puzzleId === 'pz_31_crossfire_tempo_relay' ||
        puzzleId === 'pz_32_gate_crescendo_ambush' ||
        puzzleId === 'pz_33_v14_spring_shatter' ||
        puzzleId === 'pz_34_abyss_twin_interrupt'
      ) {
        expect(solved.snapshot.baseHp).toBe(def.baseHp);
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

  it('Block 6 (#9-#12), Block 12 (#13-#16), Block 15 (#17-#20), Block 19 (#21-#24), Block 22 (#25-#28), Block 26 (#29-#30), Block 29 (#31-#32) & Block 39 (#33-#34): enforces real positioning & ult-timing choices across all curated trials', () => {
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

    // Block 12 (#13-#16): ALL FOUR enforce positioning + manual ult timing (no-ult, no-swap spam, no-swap tactical, AND swapped blind-spam all lose!)
    const runNoSwapTactical = (puzzleId: PuzzleTrialId) => {
      const def = getPuzzleDef(puzzleId)!;
      const sim = new RunelineSim(def.seed, { puzzleId });
      for (let guard = 0; guard < 10; guard++) {
        const phase = sim.getPhase();
        if (phase === 'victory' || phase === 'defeat') break;
        if (phase === 'prep') sim.issueCommand({ type: 'start_wave' });
        for (let t = 0; t < TICK_RATE * 150 && sim.getPhase() === 'wave'; t++) {
          if (t % 6 === 0) {
            const snap = sim.getSnapshot();
            const bossAlive = snap.activeBoss !== null && snap.activeBoss !== undefined;
            const readyCount = snap.heroes.filter((h) => h.energy >= h.maxEnergy).length;
            if (snap.anyBossTelegraph) {
              for (const h of snap.heroes) {
                if (h.energy >= h.maxEnergy && sim.previewUlt(h.slotIndex)?.willInterruptBoss) {
                  sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
                  break;
                }
              }
            } else if (!(bossAlive && readyCount <= 1)) {
              for (const h of snap.heroes) {
                if (h.energy < h.maxEnergy) continue;
                const p = sim.previewUlt(h.slotIndex);
                if (
                  p &&
                  !p.ultConflict &&
                  (p.grade === 'perfect' || p.comboCount >= 2 || p.maxDangerRatio >= 0.76)
                ) {
                  sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
                  break;
                }
              }
            }
          }
          sim.step(1);
        }
      }
      return sim.getSnapshot().phase;
    };

    const block12To39Ids: readonly PuzzleTrialId[] = [
      'pz_13_mirror_crossing_link',
      'pz_14_tri_balance_bastion',
      'pz_15_highland_pierce_siege',
      'pz_16_mirror_twin_boss_finale',
      'pz_17_xuanshu_spring_echo',
      'pz_18_vortex_aftershock',
      'pz_19_bastion_fervor_hold',
      'pz_20_xuanshu_abyss_finale',
      'pz_21_interrupt_surge_twin',
      'pz_22_mirror_harmony_tri',
      'pz_23_pierce_afterburn_shatter',
      'pz_24_echo_reservoir_crescendo',
      'pz_25_overcharge_tide_spring',
      'pz_26_mirror_ideal_rescue',
      'pz_27_mirror_overcharge_twin',
      'pz_28_mirror_dual_resonance_finale',
      'pz_29_mirror_chain_detonation',
      'pz_30_mirror_execution_grand_finale',
      'pz_31_crossfire_tempo_relay',
      'pz_32_gate_crescendo_ambush',
      'pz_33_v14_spring_shatter',
      'pz_34_abyss_twin_interrupt',
    ];
    for (const id of block12To39Ids) {
      expect(runPolicyMode(id, true, false), `${id} swapped no-ult should fail`).toBe('defeat');
      expect(runPolicyMode(id, false, true), `${id} no-swap spam should fail`).toBe('defeat');
      expect(runNoSwapTactical(id), `${id} no-swap tactical should fail`).toBe('defeat');
      expect(runPolicyMode(id, true, true), `${id} swapped spam should fail`).toBe('defeat');
    }
  }, 45_000);

  it('Block 12 (#13-#16): verifies Map 5 Mirror Link, Bridge Rapids, Ascension Map Leyline opt-in & Twin-Boss flags while keeping #1-#12 zero-drift', () => {
    // 1) Legacy puzzles #1-#12 keep map leyline disabled (zero drift)
    const pz06 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_06_resonance_exempt.seed, {
      puzzleId: 'pz_06_resonance_exempt',
    });
    expect(pz06.getSnapshot().activeMapLeyline).toBeUndefined();
    expect(pz06.getSnapshot().isTwinBossWave).toBeUndefined();

    // 2) #13 双渡镜映: 0 mirror links initially -> 4 linked slots after 2 swaps; Bridge Rapids shield badge active in prep intel & runtime bridge shield applies to base-0-shield gale_moth!
    const pz13 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_13_mirror_crossing_link.seed, {
      puzzleId: 'pz_13_mirror_crossing_link',
    });
    expect(pz13.getSnapshot().mirrorLinkedSlots).toEqual([]);
    expect(pz13.getSnapshot().activeMapLeyline).toBeUndefined();
    expect(buildPrepWaveIntel(pz13.getSnapshot())?.traits.some((t) => t.key === 'shield')).toBe(true);
    pz13.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    pz13.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 6 });
    expect(pz13.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 6, 7]);
    pz13.issueCommand({ type: 'start_wave' });
    let sawBridgeShieldedMoth = false;
    for (let t = 0; t < TICK_RATE * 20 && pz13.getPhase() === 'wave'; t++) {
      pz13.step(1);
      const mothWithBridgeShield = pz13
        .getSnapshot()
        .enemies.find((e) => e.type === 'gale_moth' && e.dangerRatio >= 0.2 && e.shield > 0);
      if (mothWithBridgeShield) {
        sawBridgeShieldedMoth = true;
        break;
      }
    }
    expect(sawBridgeShieldedMoth).toBe(true);

    // 3) #14 三才镇岳: leyline_tri_balance active in snapshot; triBalanceLeylineActive flips false -> true after 3 prep swaps
    const pz14 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_14_tri_balance_bastion.seed, {
      puzzleId: 'pz_14_tri_balance_bastion',
    });
    expect(pz14.getSnapshot().activeMapLeyline?.id).toBe('leyline_tri_balance');
    expect(pz14.getSnapshot().triBalanceLeylineActive).toBe(false);
    pz14.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pz14.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 1 });
    pz14.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 2 });
    expect(pz14.getSnapshot().triBalanceLeylineActive).toBe(true);

    // 4) #15 孤峰裂甲: leyline_highland_pierce active in snapshot AND grants +4 enemy armor vs legacy star_summit/ink_tribulation puzzle pz_11!
    const pz15 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_15_highland_pierce_siege.seed, {
      puzzleId: 'pz_15_highland_pierce_siege',
    });
    expect(pz15.getSnapshot().activeMapLeyline?.id).toBe('leyline_highland_pierce');
    const pz11 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_11_moxiao_crescendo.seed, {
      puzzleId: 'pz_11_moxiao_crescendo',
    });
    expect(pz11.getSnapshot().activeMapLeyline).toBeUndefined();
    pz15.issueCommand({ type: 'start_wave' });
    pz11.issueCommand({ type: 'start_wave' });
    pz15.step(TICK_RATE * 3);
    pz11.step(TICK_RATE * 3);
    const brute15 = pz15.getSnapshot().enemies.find((e) => e.type === 'stone_brute');
    const brute11 = pz11.getSnapshot().enemies.find((e) => e.type === 'stone_brute');
    expect(brute15).toBeDefined();
    expect(brute11).toBeDefined();
    expect(brute15!.armor - brute11!.armor).toBe(4);

    // 5) #16 双渡双王: leyline_mirror_tide + isTwinBossWave + 0 -> 6 mirror-linked slots after 3 swaps + mirrorBridgeShield intel even without ward_turtle
    const pz16 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_16_mirror_twin_boss_finale.seed, {
      puzzleId: 'pz_16_mirror_twin_boss_finale',
    });
    expect(pz16.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz16.getSnapshot().isTwinBossWave).toBe(true);
    // Verify non-BridgeRapids puzzle (pz_01, no shield enemies) does NOT get mirrorBridgeShield even on mirror_crossing,
    // while #16 Twin-Boss prep intel exposes both bosses' skills in readinessHint!
    const pz01 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_01_highland_antiair.seed, {
      puzzleId: 'pz_01_highland_antiair',
    });
    expect(
      buildPrepWaveIntel({ ...pz01.getSnapshot(), mapId: 'mirror_crossing' })?.traits.some(
        (t) => t.key === 'shield',
      ),
    ).toBe(false);
    expect(buildPrepWaveIntel(pz16.getSnapshot())?.readinessHint).toContain('双王压境');
    expect(pz16.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 4 });
    expect(pz16.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 3, 4, 6, 7]);
  });

  it('Block 15 (#17-#20): verifies Map 2 & Map 4 Leylines, Hero #21 xuanshu, Block 14 puzzle mutators & full 5-map leyline coverage', () => {
    // All 5 maps now have at least one enableMapLeyline puzzle showcase!
    const leylineMaps = new Set(
      ALL_PUZZLE_IDS.map((id) => PUZZLE_TRIAL_DEFS[id])
        .filter((d) => d.enableMapLeyline)
        .map((d) => d.mapId),
    );
    expect(leylineMaps.size).toBe(5);

    // #17 璇枢回潮: Map 2 leyline_spring_echo + Hero #21 xuanshu
    const pz17 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_17_xuanshu_spring_echo.seed, {
      puzzleId: 'pz_17_xuanshu_spring_echo',
    });
    expect(pz17.getSnapshot().activeMapLeyline?.id).toBe('leyline_spring_echo');
    expect(pz17.getSnapshot().heroes.some((h) => h.id === 'xuanshu')).toBe(true);

    // #18 墨涡震波: Map 4 leyline_spiral_vortex + mut_aftershock_pulse
    const pz18 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_18_vortex_aftershock.seed, {
      puzzleId: 'pz_18_vortex_aftershock',
    });
    expect(pz18.getSnapshot().activeMapLeyline?.id).toBe('leyline_spiral_vortex');
    expect(pz18.getSnapshot().weeklyMutators).toEqual(['mut_aftershock_pulse']);

    // #19 玄盾激锋: Map 1 leyline_tri_balance + mut_bastion_fervor; triBalanceLeylineActive flips false -> true after 3 swaps
    const pz19 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_19_bastion_fervor_hold.seed, {
      puzzleId: 'pz_19_bastion_fervor_hold',
    });
    expect(pz19.getSnapshot().activeMapLeyline?.id).toBe('leyline_tri_balance');
    expect(pz19.getSnapshot().weeklyMutators).toEqual(['mut_bastion_fervor']);
    expect(pz19.getSnapshot().triBalanceLeylineActive).toBe(false);
    pz19.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pz19.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 1 });
    pz19.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 2 });
    expect(pz19.getSnapshot().triBalanceLeylineActive).toBe(true);

    // #20 镜枢绝震: Map 5 leyline_mirror_tide + Bridge Rapids + BOTH Block 14 mutators; 0 -> 6 Mirror Links after 4 swaps
    const pz20 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_20_xuanshu_abyss_finale.seed, {
      puzzleId: 'pz_20_xuanshu_abyss_finale',
    });
    expect(pz20.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz20.getSnapshot().weeklyMutators).toEqual([
      'mut_aftershock_pulse',
      'mut_bastion_fervor',
    ]);
    expect(pz20.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz20.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 0 });
    pz20.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    pz20.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 1 });
    pz20.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 2 });
    expect(pz20.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 2, 5, 6, 7]);
  });

  it('Block 19 (#21-#24): showcases all 4 Block 18 capstone runes, all 6 game bosses across 24 trials, and preserves legacy 20/20 compatibility', () => {
    // All 4 Block 18 runes are directly featured in #21-#24
    const block19Runes = new Set(
      [
        'pz_21_interrupt_surge_twin',
        'pz_22_mirror_harmony_tri',
        'pz_23_pierce_afterburn_shatter',
        'pz_24_echo_reservoir_crescendo',
      ].flatMap((id) => PUZZLE_TRIAL_DEFS[id as PuzzleTrialId].starterRunes),
    );
    expect(block19Runes.has('rune_interrupt_surge')).toBe(true);
    expect(block19Runes.has('rune_mirror_harmony')).toBe(true);
    expect(block19Runes.has('rune_pierce_afterburn')).toBe(true);
    expect(block19Runes.has('rune_echo_reservoir')).toBe(true);

    // All 6 campaign bosses now appear across the 24 curated puzzle trials!
    const featuredBosses = new Set(
      ALL_PUZZLE_IDS.flatMap((id) =>
        PUZZLE_TRIAL_DEFS[id].waves.flatMap((w) =>
          w.groups.map((g) => g.enemyId).filter((eid) => eid.startsWith('boss_')),
        ),
      ),
    );
    expect(featuredBosses.size).toBe(6);

    // #21 断势回澜: Twin-Boss flag + leyline_highland_pierce + rune_interrupt_surge
    const pz21 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_21_interrupt_surge_twin.seed, {
      puzzleId: 'pz_21_interrupt_surge_twin',
    });
    expect(pz21.getSnapshot().activeMapLeyline?.id).toBe('leyline_highland_pierce');
    expect(pz21.getSnapshot().isTwinBossWave).toBe(true);
    expect(pz21.getSnapshot().runes).toContain('rune_interrupt_surge');

    // #22 双契映灵: 3 active 4-tier synergies (霜4/锋4/影4) maxing rune_mirror_harmony, 0 -> 4 mirror links after 4 swaps
    const pz22 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_22_mirror_harmony_tri.seed, {
      puzzleId: 'pz_22_mirror_harmony_tri',
    });
    expect(pz22.getSnapshot().synergies.filter((s) => s.activeTier >= 4)).toHaveLength(3);
    expect(pz22.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz22.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 0 });
    pz22.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 7 });
    pz22.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 4 });
    pz22.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 3 });
    expect(pz22.getSnapshot().mirrorLinkedSlots).toEqual([0, 3, 4, 7]);

    // #23 裂甲追星: leyline_tri_balance flips false -> true after 4 swaps + mut_iron_vanguard + rune_pierce_afterburn
    const pz23 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_23_pierce_afterburn_shatter.seed, {
      puzzleId: 'pz_23_pierce_afterburn_shatter',
    });
    expect(pz23.getSnapshot().activeMapLeyline?.id).toBe('leyline_tri_balance');
    expect(pz23.getSnapshot().weeklyMutators).toEqual(['mut_iron_vanguard']);
    expect(pz23.getSnapshot().triBalanceLeylineActive).toBe(false);
    pz23.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pz23.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 3 });
    pz23.issueCommand({ type: 'swap_slot', fromSlot: 6, toSlot: 1 });
    pz23.issueCommand({ type: 'swap_slot', fromSlot: 7, toSlot: 2 });
    expect(pz23.getSnapshot().triBalanceLeylineActive).toBe(true);

    // #24 余韵绝潮: Abyss Seal Map 5 finale, +15 overcharge cap (155), 0 -> 6 Mirror Links after 3 swaps
    const pz24 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_24_echo_reservoir_crescendo.seed, {
      puzzleId: 'pz_24_echo_reservoir_crescendo',
    });
    expect(pz24.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz24.getSnapshot().heroes[0]!.maxOvercharge).toBe(155);
    expect(pz24.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz24.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 0 });
    pz24.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    pz24.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    expect(pz24.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 2, 5, 6, 7]);
  });

  it('Block 22 (#25-#28): showcases Block 20 mutators (mut_overcharge_tide & mut_ideal_resonance), Map #5 cross-bank rescue & 180-overcharge Abyss finale', () => {
    // #25 百八蓄势: mut_overcharge_tide + rune_echo_reservoir -> exact 180 maxOvercharge + Map 2 leyline_spring_echo
    const pz25 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_25_overcharge_tide_spring.seed, {
      puzzleId: 'pz_25_overcharge_tide_spring',
    });
    expect(pz25.getSnapshot().activeMapLeyline?.id).toBe('leyline_spring_echo');
    expect(pz25.getSnapshot().weeklyMutators).toEqual(['mut_overcharge_tide']);
    expect(pz25.getSnapshot().heroes[0]!.maxOvercharge).toBe(180);

    // #26 跨岸救阵: Map 5 mut_ideal_resonance + 0 -> 4 Mirror Links ([0, 3, 4, 7]) after 4 swaps
    const pz26 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_26_mirror_ideal_rescue.seed, {
      puzzleId: 'pz_26_mirror_ideal_rescue',
    });
    expect(pz26.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz26.getSnapshot().weeklyMutators).toEqual(['mut_ideal_resonance']);
    expect(pz26.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz26.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pz26.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    pz26.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 4 });
    pz26.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 3 });
    expect(pz26.getSnapshot().mirrorLinkedSlots).toEqual([0, 3, 4, 7]);

    // #27 双渡过载: Map 5 Twin-Boss + mut_overcharge_tide (165 cap) + 0 -> 4 Mirror Links ([0, 1, 6, 7])
    const pz27 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_27_mirror_overcharge_twin.seed, {
      puzzleId: 'pz_27_mirror_overcharge_twin',
    });
    expect(pz27.getSnapshot().isTwinBossWave).toBe(true);
    expect(pz27.getSnapshot().heroes[0]!.maxOvercharge).toBe(165);
    expect(pz27.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz27.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pz27.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 7 });
    pz27.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 1 });
    pz27.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 6 });
    expect(pz27.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 6, 7]);

    // #28 镜渊双律: Abyss Seal Map 5 dual Block 20 mutators + 180 cap + 0 -> 6 Mirror Links ([0, 1, 2, 5, 6, 7]) in 3 swaps
    const pz28 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_28_mirror_dual_resonance_finale.seed, {
      puzzleId: 'pz_28_mirror_dual_resonance_finale',
    });
    expect(pz28.getSnapshot().weeklyMutators).toEqual([
      'mut_overcharge_tide',
      'mut_ideal_resonance',
    ]);
    expect(pz28.getSnapshot().heroes[0]!.maxOvercharge).toBe(180);
    expect(pz28.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz28.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 0 });
    pz28.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    pz28.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    expect(pz28.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 2, 5, 6, 7]);
  });

  it('Block 26 (#29-#30): completes the 30-trial milestone on Map #5 showcasing Block 25 vermilion mutators (mut_chain_detonation & mut_execution_window)', () => {
    // #29 蚀爆双渡: Map 5 mut_chain_detonation + 0 -> 4 inner Twin-Bridge Mirror Links ([1, 2, 5, 6]) after 4 swaps
    const pz29 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_29_mirror_chain_detonation.seed, {
      puzzleId: 'pz_29_mirror_chain_detonation',
    });
    expect(pz29.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz29.getSnapshot().weeklyMutators).toEqual(['mut_chain_detonation']);
    expect(pz29.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz29.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    pz29.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 6 });
    pz29.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 2 });
    pz29.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 5 });
    expect(pz29.getSnapshot().mirrorLinkedSlots).toEqual([1, 2, 5, 6]);

    // #30 破壳封山: 30-trial Abyss Seal grand finale with both Block 25 vermilion mutators + 0 -> 6 Mirror Links in 3 swaps
    const pz30 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_30_mirror_execution_grand_finale.seed, {
      puzzleId: 'pz_30_mirror_execution_grand_finale',
    });
    expect(pz30.getSnapshot().activeMapLeyline?.id).toBe('leyline_mirror_tide');
    expect(pz30.getSnapshot().weeklyMutators).toEqual([
      'mut_chain_detonation',
      'mut_execution_window',
    ]);
    expect(pz30.getSnapshot().mirrorLinkedSlots).toEqual([]);
    pz30.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 0 });
    pz30.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    pz30.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    expect(pz30.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 2, 5, 6, 7]);
  });

  it('Block 29 (#31-#32): showcases Block 28 mutators (mut_crossfire_tempo & mut_gate_crescendo) with 0->full ideal terrain rescues', () => {
    // #31 连阵交锋: Star Summit leyline_highland_pierce + mut_crossfire_tempo, 0 -> 4 ideal & 2 -> 0 neutral slots in 4 swaps
    const pz31 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_31_crossfire_tempo_relay.seed, {
      puzzleId: 'pz_31_crossfire_tempo_relay',
    });
    expect(pz31.getSnapshot().activeMapLeyline?.id).toBe('leyline_highland_pierce');
    expect(pz31.getSnapshot().weeklyMutators).toEqual(['mut_crossfire_tempo']);
    expect(
      pz31.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(0);
    expect(
      pz31.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(2);
    for (const [a, b] of PUZZLE_SOLUTIONS.pz_31_crossfire_tempo_relay.prepSwaps!) {
      expect(pz31.issueCommand({ type: 'swap_slot', fromSlot: a, toSlot: b })).toBe(true);
    }
    expect(
      pz31.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(4);
    expect(
      pz31.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(0);

    // #32 临关伏斩: Youjian Ravine Abyss Seal leyline_spring_echo + mut_gate_crescendo, 0 -> 5 ideal & 1 -> 0 neutral back-half ambush slots in 4 swaps
    const pz32 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_32_gate_crescendo_ambush.seed, {
      puzzleId: 'pz_32_gate_crescendo_ambush',
    });
    expect(pz32.getSnapshot().activeMapLeyline?.id).toBe('leyline_spring_echo');
    expect(pz32.getSnapshot().weeklyMutators).toEqual(['mut_gate_crescendo']);
    expect(
      pz32.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(0);
    expect(
      pz32.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(1);
    for (const [a, b] of PUZZLE_SOLUTIONS.pz_32_gate_crescendo_ambush.prepSwaps!) {
      expect(pz32.issueCommand({ type: 'swap_slot', fromSlot: a, toSlot: b })).toBe(true);
    }
    expect(
      pz32.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(5);
    expect(
      pz32.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(0);

    // #33 幽泉碎盾: Youjian Ravine Ink leyline_spring_echo (v14 +30% shatter) + mut_aftershock_pulse, 0 -> 5 ideal & 2 -> 0 neutral in 4 swaps
    const pz33 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_33_v14_spring_shatter.seed, {
      puzzleId: 'pz_33_v14_spring_shatter',
    });
    expect(pz33.getSnapshot().activeMapLeyline?.id).toBe('leyline_spring_echo');
    expect(pz33.getSnapshot().weeklyMutators).toEqual(['mut_aftershock_pulse']);
    expect(
      pz33.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(0);
    expect(
      pz33.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(2);
    for (const [a, b] of PUZZLE_SOLUTIONS.pz_33_v14_spring_shatter.prepSwaps!) {
      expect(pz33.issueCommand({ type: 'swap_slot', fromSlot: a, toSlot: b })).toBe(true);
    }
    expect(
      pz33.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(5);
    expect(
      pz33.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(0);

    // #34 双王留断: Star Summit Abyss Seal leyline_highland_pierce + Twin-Boss (Healer King + Ember Titan), 0 -> 5 ideal & 2 -> 0 neutral in 4 swaps
    const pz34 = new RunelineSim(PUZZLE_TRIAL_DEFS.pz_34_abyss_twin_interrupt.seed, {
      puzzleId: 'pz_34_abyss_twin_interrupt',
    });
    expect(pz34.getSnapshot().activeMapLeyline?.id).toBe('leyline_highland_pierce');
    expect(pz34.getSnapshot().isTwinBossWave).toBe(true);
    expect(pz34.getSnapshot().weeklyMutators).toEqual([]);
    expect(
      pz34.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(0);
    expect(
      pz34.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(2);
    for (const [a, b] of PUZZLE_SOLUTIONS.pz_34_abyss_twin_interrupt.prepSwaps!) {
      expect(pz34.issueCommand({ type: 'swap_slot', fromSlot: a, toSlot: b })).toBe(true);
    }
    expect(
      pz34.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal').length,
    ).toBe(5);
    expect(
      pz34.getSnapshot().heroes.filter((h) => getHeroTerrainFit(h.id, h.terrain).fit === 'neutral').length,
    ).toBe(0);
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

    // Block 12 backward-compatibility: legacy 12/12 backup with unlocked ach_puzzle_master preserves unlock without revocation,
    // while a 12/30 save without ach_puzzle_master does NOT prematurely unlock it before clearing #13-#30.
    const legacy12Ids = ALL_PUZZLE_IDS.slice(0, 12);
    const unlocked12Meta = {
      ...meta.getData(),
      completedPuzzles: [...legacy12Ids],
      puzzleRecords: {},
      unlockedAchievements: ['ach_puzzle_master'] as const,
    };
    const unlocked12Json = exportSaveBackupJson(
      unlocked12Meta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_005,
    );
    expect(validateAndParseSaveBackup(unlocked12Json).ok).toBe(true);
    const storageLegacy12 = createMemoryStorage();
    const metaLegacy12 = new MetaProgressStore(storageLegacy12);
    const settingsLegacy12 = new SettingsStore(storageLegacy12);
    expect(importSaveBackupAtomic(unlocked12Json, metaLegacy12, settingsLegacy12).ok).toBe(true);
    expect(metaLegacy12.getData().completedPuzzles).toEqual(legacy12Ids);
    expect(metaLegacy12.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered12Meta = {
      ...meta.getData(),
      completedPuzzles: [...legacy12Ids],
      puzzleRecords: {},
      unlockedAchievements: [] as const,
    };
    const unmastered12Json = exportSaveBackupJson(
      unmastered12Meta as unknown as ReturnType<MetaProgressStore['getData']>,
      settings.get(),
      1_760_000_000_006,
    );
    const storageUnmastered12 = createMemoryStorage();
    const metaUnmastered12 = new MetaProgressStore(storageUnmastered12);
    const settingsUnmastered12 = new SettingsStore(storageUnmastered12);
    expect(importSaveBackupAtomic(unmastered12Json, metaUnmastered12, settingsUnmastered12).ok).toBe(
      true,
    );
    // Re-clearing pz_01 on a 12/30 save must NOT prematurely unlock ach_puzzle_master (needs 30/30)
    const reClear12 = metaUnmastered12.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear12.ok).toBe(true);
    expect(reClear12.newlyUnlockedAchievements ?? []).toHaveLength(0);
    expect(metaUnmastered12.getData().unlockedAchievements).not.toContain('ach_puzzle_master');

    // Block 15 backward-compatibility: legacy 16/16 backup with unlocked ach_puzzle_master preserves unlock without revocation,
    // while a 16/30 save without ach_puzzle_master does NOT prematurely unlock it before clearing #17-#30.
    const legacy16Ids = ALL_PUZZLE_IDS.slice(0, 16);
    const unlocked16Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy16Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_007,
    );
    const storageLegacy16 = createMemoryStorage();
    const metaLegacy16 = new MetaProgressStore(storageLegacy16);
    const settingsLegacy16 = new SettingsStore(storageLegacy16);
    expect(importSaveBackupAtomic(unlocked16Json, metaLegacy16, settingsLegacy16).ok).toBe(true);
    expect(metaLegacy16.getData().completedPuzzles).toEqual(legacy16Ids);
    expect(metaLegacy16.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered16Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy16Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_008,
    );
    const storageUnmastered16 = createMemoryStorage();
    const metaUnmastered16 = new MetaProgressStore(storageUnmastered16);
    const settingsUnmastered16 = new SettingsStore(storageUnmastered16);
    expect(importSaveBackupAtomic(unmastered16Json, metaUnmastered16, settingsUnmastered16).ok).toBe(
      true,
    );
    const reClear16 = metaUnmastered16.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear16.ok).toBe(true);
    expect(reClear16.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered16.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered16.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);

    // Block 19 backward-compatibility: legacy 20/20 backup with unlocked ach_puzzle_master preserves unlock,
    // while a 20/30 save without ach_puzzle_master does NOT prematurely unlock it before clearing #21-#30.
    const legacy20Ids = ALL_PUZZLE_IDS.slice(0, 20);
    const unlocked20Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy20Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_009,
    );
    const storageLegacy20 = createMemoryStorage();
    const metaLegacy20 = new MetaProgressStore(storageLegacy20);
    const settingsLegacy20 = new SettingsStore(storageLegacy20);
    expect(importSaveBackupAtomic(unlocked20Json, metaLegacy20, settingsLegacy20).ok).toBe(true);
    expect(metaLegacy20.getData().completedPuzzles).toEqual(legacy20Ids);
    expect(metaLegacy20.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered20Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy20Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_010,
    );
    const storageUnmastered20 = createMemoryStorage();
    const metaUnmastered20 = new MetaProgressStore(storageUnmastered20);
    const settingsUnmastered20 = new SettingsStore(storageUnmastered20);
    expect(importSaveBackupAtomic(unmastered20Json, metaUnmastered20, settingsUnmastered20).ok).toBe(
      true,
    );
    const reClear20 = metaUnmastered20.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear20.ok).toBe(true);
    expect(reClear20.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered20.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered20.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);

    // Block 22 backward-compatibility: legacy 24/24 backup with unlocked ach_puzzle_master preserves unlock,
    // while a 24/30 save without ach_puzzle_master does NOT prematurely unlock it before clearing #25-#30.
    const legacy24Ids = ALL_PUZZLE_IDS.slice(0, 24);
    const unlocked24Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy24Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_011,
    );
    const storageLegacy24 = createMemoryStorage();
    const metaLegacy24 = new MetaProgressStore(storageLegacy24);
    const settingsLegacy24 = new SettingsStore(storageLegacy24);
    expect(importSaveBackupAtomic(unlocked24Json, metaLegacy24, settingsLegacy24).ok).toBe(true);
    expect(metaLegacy24.getData().completedPuzzles).toEqual(legacy24Ids);
    expect(metaLegacy24.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered24Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy24Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_012,
    );
    const storageUnmastered24 = createMemoryStorage();
    const metaUnmastered24 = new MetaProgressStore(storageUnmastered24);
    const settingsUnmastered24 = new SettingsStore(storageUnmastered24);
    expect(importSaveBackupAtomic(unmastered24Json, metaUnmastered24, settingsUnmastered24).ok).toBe(
      true,
    );
    const reClear24 = metaUnmastered24.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear24.ok).toBe(true);
    expect(reClear24.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered24.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered24.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);

    // Block 26 backward-compatibility: legacy 28/28 backup with unlocked ach_puzzle_master preserves unlock,
    // while a 28/30 save without ach_puzzle_master does NOT prematurely unlock it before clearing #29-#30.
    const legacy28Ids = ALL_PUZZLE_IDS.slice(0, 28);
    const unlocked28Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy28Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_013,
    );
    const storageLegacy28 = createMemoryStorage();
    const metaLegacy28 = new MetaProgressStore(storageLegacy28);
    const settingsLegacy28 = new SettingsStore(storageLegacy28);
    expect(importSaveBackupAtomic(unlocked28Json, metaLegacy28, settingsLegacy28).ok).toBe(true);
    expect(metaLegacy28.getData().completedPuzzles).toEqual(legacy28Ids);
    expect(metaLegacy28.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered28Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy28Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_014,
    );
    const storageUnmastered28 = createMemoryStorage();
    const metaUnmastered28 = new MetaProgressStore(storageUnmastered28);
    const settingsUnmastered28 = new SettingsStore(storageUnmastered28);
    expect(importSaveBackupAtomic(unmastered28Json, metaUnmastered28, settingsUnmastered28).ok).toBe(
      true,
    );
    const reClear28 = metaUnmastered28.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear28.ok).toBe(true);
    expect(reClear28.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered28.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered28.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);

    // Block 29 backward-compatibility: legacy 30/30 backup with unlocked ach_puzzle_master preserves unlock,
    // while a 30/32 save without ach_puzzle_master does NOT prematurely unlock it before clearing #31-#32.
    const legacy30Ids = ALL_PUZZLE_IDS.slice(0, 30);
    const unlocked30Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy30Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_015,
    );
    const storageLegacy30 = createMemoryStorage();
    const metaLegacy30 = new MetaProgressStore(storageLegacy30);
    const settingsLegacy30 = new SettingsStore(storageLegacy30);
    expect(importSaveBackupAtomic(unlocked30Json, metaLegacy30, settingsLegacy30).ok).toBe(true);
    expect(metaLegacy30.getData().completedPuzzles).toEqual(legacy30Ids);
    expect(metaLegacy30.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered30Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy30Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_016,
    );
    const storageUnmastered30 = createMemoryStorage();
    const metaUnmastered30 = new MetaProgressStore(storageUnmastered30);
    const settingsUnmastered30 = new SettingsStore(storageUnmastered30);
    expect(importSaveBackupAtomic(unmastered30Json, metaUnmastered30, settingsUnmastered30).ok).toBe(
      true,
    );
    const reClear30 = metaUnmastered30.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear30.ok).toBe(true);
    expect(reClear30.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered30.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered30.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);

    // Block 39 backward-compatibility: legacy 32/32 backup with unlocked ach_puzzle_master preserves unlock,
    // while a 32/34 save without ach_puzzle_master does NOT prematurely unlock it before clearing #33-#34.
    const legacy32Ids = ALL_PUZZLE_IDS.slice(0, 32);
    const unlocked32Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy32Ids],
        puzzleRecords: {},
        unlockedAchievements: ['ach_puzzle_master'] as const,
      },
      settings.get(),
      1_760_000_000_017,
    );
    const storageLegacy32 = createMemoryStorage();
    const metaLegacy32 = new MetaProgressStore(storageLegacy32);
    const settingsLegacy32 = new SettingsStore(storageLegacy32);
    expect(importSaveBackupAtomic(unlocked32Json, metaLegacy32, settingsLegacy32).ok).toBe(true);
    expect(metaLegacy32.getData().completedPuzzles).toEqual(legacy32Ids);
    expect(metaLegacy32.getData().unlockedAchievements).toContain('ach_puzzle_master');

    const unmastered32Json = exportSaveBackupJson(
      {
        ...meta.getData(),
        completedPuzzles: [...legacy32Ids],
        puzzleRecords: {},
        unlockedAchievements: [] as const,
      },
      settings.get(),
      1_760_000_000_018,
    );
    const storageUnmastered32 = createMemoryStorage();
    const metaUnmastered32 = new MetaProgressStore(storageUnmastered32);
    const settingsUnmastered32 = new SettingsStore(storageUnmastered32);
    expect(importSaveBackupAtomic(unmastered32Json, metaUnmastered32, settingsUnmastered32).ok).toBe(
      true,
    );
    const reClear32 = metaUnmastered32.recordPuzzleClear(def.id, solved.replay, solved.stateHash);
    expect(reClear32.ok).toBe(true);
    expect(reClear32.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(metaUnmastered32.getData().unlockedAchievements).not.toContain('ach_puzzle_master');
    expect(
      metaUnmastered32.recordPuzzleClear(def.id, solved.replay, solved.stateHash)
        .newlyUnlockedAchievements ?? [],
    ).toHaveLength(0);
  });
});
