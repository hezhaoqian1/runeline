import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type RuneId,
  type SimSnapshot,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  MetaProgressStore,
  STARTER_UNLOCKED_RUNES,
  decodeReplayShareCode,
  encodeReplayShareCode,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getRuneCodexEntries,
  getRuneUnlockCost,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import { computeRewardImpact, getRewardCardMeta } from '../../src/ui/rewardPreview';
import type { StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const BLOCK4B_RUNES: readonly RuneId[] = [
  'rune_shield_bulwark',
  'rune_burn_catalyst',
  'rune_combo_tempo',
  'rune_craft_ledger',
];

function mkRuneChoice(id: RuneId) {
  return {
    index: 0,
    kind: 'rune' as const,
    runeId: id,
    title: RUNE_DEFS[id].name,
    badge: '新符文',
    color: RUNE_DEFS[id].color,
    headline: RUNE_DEFS[id].shortEffect,
    subline: RUNE_DEFS[id].desc,
    willStarUp: null,
    synergyDeltas: [],
  };
}

describe('Block 4B: 4 Build-Around Scaling & Synergy-Payoff Runes (44 -> 48) + ach_rune_master_all', () => {
  it('appends the 4 runes strictly at indices 44..47 with concise copy and board-aware UI previews', () => {
    expect(ALL_RUNE_IDS.length).toBeGreaterThanOrEqual(48);
    expect(ALL_RUNE_IDS.slice(44, 48)).toEqual(BLOCK4B_RUNES);

    for (const id of BLOCK4B_RUNES) {
      const def = RUNE_DEFS[id];
      expect(def.shortEffect.length).toBeGreaterThan(4);
      expect(def.shortEffect.length).toBeLessThanOrEqual(26);
    }

    expect(getRewardCardMeta(mkRuneChoice('rune_shield_bulwark')).roleLabel).toBe('战力增幅');
    expect(getRewardCardMeta(mkRuneChoice('rune_burn_catalyst')).roleLabel).toBe('战力增幅');
    expect(getRewardCardMeta(mkRuneChoice('rune_combo_tempo')).roleLabel).toBe('大招连携');
    expect(getRewardCardMeta(mkRuneChoice('rune_craft_ledger')).roleLabel).toBe('续航经济');

    // Empty-synergy squad (yingfeng: no shield, no burn, no setup ult)
    const simBare = new RunelineSim(145001, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['yingfeng'],
      starterRunes: ['rune_long_sight', 'rune_wave_charge', 'rune_rapid_brush'],
    });
    const snapBare = simBare.getSnapshot();
    expect(computeRewardImpact(mkRuneChoice('rune_shield_bulwark'), snapBare).tone).toBe('warn');
    expect(computeRewardImpact(mkRuneChoice('rune_burn_catalyst'), snapBare).tone).toBe('warn');
    expect(computeRewardImpact(mkRuneChoice('rune_combo_tempo'), snapBare).tone).toBe('neutral');
    const ledgerPill = computeRewardImpact(mkRuneChoice('rune_craft_ledger'), snapBare);
    expect(ledgerPill.tone).toBe('good');
    expect(ledgerPill.text).toContain('拾后持 4 符立刻全队 +6%伤');

    // Non-hero shield source (rune_gate_bastion before wave start, gateShield === 0 & 0 shield heroes)
    const simRuneShieldOnly = new RunelineSim(145003, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['yingfeng'],
      starterRunes: ['rune_gate_bastion'],
    });
    const runeShieldPill = computeRewardImpact(
      mkRuneChoice('rune_shield_bulwark'),
      simRuneShieldOnly.getSnapshot(),
    );
    expect(runeShieldPill.tone).toBe('good');
    expect(runeShieldPill.text).toContain('已具盾脉/护盾符文供盾');
    expect(runeShieldPill.text).not.toContain('0 名');

    // Full-synergy squad (chigang + jinge + linyan + gate shield active on wave start)
    const simFit = new RunelineSim(145002, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['chigang', 'jinge', 'linyan'],
      starterRunes: ['rune_gate_bastion'],
    });
    simFit.issueCommand({ type: 'start_wave' });
    const snapFit = simFit.getSnapshot();
    expect(snapFit.gateShield).toBeGreaterThan(0);
    const bulwarkPill = computeRewardImpact(mkRuneChoice('rune_shield_bulwark'), snapFit);
    expect(bulwarkPill.tone).toBe('good');
    expect(bulwarkPill.text).toContain('立刻 +10%伤');
    const burnPill = computeRewardImpact(mkRuneChoice('rune_burn_catalyst'), snapFit);
    expect(burnPill.tone).toBe('good');
    expect(burnPill.text).toContain('对灼烧直伤+9%');
    const tempoPill = computeRewardImpact(mkRuneChoice('rune_combo_tempo'), snapFit);
    expect(tempoPill.tone).toBe('good');
    expect(tempoPill.text).toContain('2 名');
  });

  it('applies rune_shield_bulwark exact 1.10x damage while gateShield > 0 (1.0x unshielded) and +2 maxGateShield', () => {
    const measureFirstHit = (starterRunes: RuneId[]) => {
      const sim = new RunelineSim(145101, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes,
      });
      sim.issueCommand({ type: 'start_wave' });
      const snapStart = sim.getSnapshot();
      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            if (!before || before.type !== 'stone_brute') continue;
            return { amount: ev.amount, snapStart, sim };
          }
        }
      }
      return null;
    };

    // Unshielded (gateShield === 0): exact 1.0x
    const noShieldBase = measureFirstHit([])!;
    const noShieldRune = measureFirstHit(['rune_shield_bulwark'])!;
    expect(noShieldRune.snapStart.gateShield).toBe(0);
    expect(noShieldRune.snapStart.runeBonuses.maxGateShield).toBe(2);
    expect(noShieldRune.amount / noShieldBase.amount).toBeCloseTo(1.0, 4);

    // Shielded via rune_gate_bastion (gateShield > 0): exact 1.10x
    const shieldedBase = measureFirstHit(['rune_gate_bastion'])!;
    const shieldedRune = measureFirstHit(['rune_gate_bastion', 'rune_shield_bulwark'])!;
    expect(shieldedBase.snapStart.gateShield).toBeGreaterThan(0);
    expect(shieldedRune.snapStart.runeBonuses.maxGateShield).toBe(
      shieldedBase.snapStart.runeBonuses.maxGateShield + 2,
    );
    expect(shieldedRune.amount / shieldedBase.amount).toBeCloseTo(1.1, 2);

    const hash = shieldedRune.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(shieldedRune.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('applies rune_burn_catalyst exact 1.09x direct hit vs burning targets (1.0x clean) without amplifying burn DoT', () => {
    const measureChizhuVsBoss = (withRune: boolean) => {
      const sim = new RunelineSim(145201, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu'],
        starterRunes: withRune ? ['rune_burn_catalyst'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let cleanBasic: number | null = null;
      let burningBasic: number | null = null;
      let burnTick: number | null = null;
      for (
        let t = 0;
        t < TICK_RATE * 30 && (cleanBasic === null || burningBasic === null || burnTick === null);
        t++
      ) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type !== 'damage') continue;
          const before = preById.get(ev.enemyId);
          if (!before || before.type !== 'boss_w5_rocklord') continue;
          if (ev.heroId === 'chizhu' && ev.source === 'basic') {
            if (before.burnTimer === 0 && cleanBasic === null) cleanBasic = ev.amount;
            else if (before.burnTimer > 0 && burningBasic === null) burningBasic = ev.amount;
          } else if (ev.source === 'burn' && burnTick === null && ev.amount > 0) {
            burnTick = ev.amount;
          }
        }
      }
      return { cleanBasic, burningBasic, burnTick };
    };

    const base = measureChizhuVsBoss(false);
    const withRune = measureChizhuVsBoss(true);
    expect(withRune.cleanBasic! / base.cleanBasic!).toBeCloseTo(1.0, 4);
    expect(withRune.burningBasic! / base.burningBasic!).toBeCloseTo(1.09, 2);
    expect(withRune.burnTick! / base.burnTick!).toBeCloseTo(1.0, 4);
  });

  it('applies rune_combo_tempo +6% energy gain, exact 1.16x during ultSetupTimer and on the consuming payoff ult without double-dipping', () => {
    // 1) Passive energy gain delta +6%
    const measureEnergyDelta = (withRune: boolean) => {
      const sim = new RunelineSim(145301, {
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: ['linyan'],
        starterRunes: withRune ? ['rune_combo_tempo'] : [],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // passive regen only, isolated from hit variance
      sim.issueCommand({ type: 'start_wave' });
      const startEnergy = sim.getSnapshot().slots[6]!.energy;
      sim.step(TICK_RATE * 5);
      return sim.getSnapshot().slots[6]!.energy - startEnergy;
    };
    expect(measureEnergyDelta(true) / measureEnergyDelta(false)).toBeCloseTo(1.06, 2);

    // 2) Setup -> basic hit (1.16x) -> payoff ult #1 consuming ultSetupTimer (1.16x) -> payoff ult #2 (1.0x, no double-dip!)
    const runComboSequence = (withRune: boolean) => {
      const sim = new RunelineSim(145302, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['linyan', 'yanzhui', 'xingren'],
        starterRunes: withRune
          ? ['rune_wave_charge', 'rune_spring_surge', 'rune_combo_tempo']
          : ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      // Park linyan (slot 6), yanzhui (slot 7), xingren (slot 5) in back slots so basic shots don't alter Boss HP before test tick
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
      sim.issueCommand({ type: 'start_wave' });

      // Step to a fixed tick where all 3 ults are full in BOTH runs and boss_w5_rocklord is inside previewUlt
      let setupDone = false;
      let payoff1Dmg: number | null = null;
      let payoff2Dmg: number | null = null;
      let basicCleanDmg: number | null = null;
      let basicSetupDmg: number | null = null;

      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        const hLinyan = snap.slots[6];
        const hYanzhui = snap.slots[7];
        const hXingren = snap.slots[5];
        if (!boss || !hLinyan || !hYanzhui || !hXingren) continue;
        // Wait for fixed tick >= 12s so energy differences never shift boss position/armor/shield
        if (t < TICK_RATE * 12) continue;
        if (
          hLinyan.energy < hLinyan.maxEnergy ||
          hYanzhui.energy < hYanzhui.maxEnergy ||
          hXingren.energy < hXingren.maxEnergy
        ) {
          continue;
        }
        // Wait until boss is close enough that all 3 ults target directly on the boss pack
        if (boss.dangerRatio < 0.35) continue;
        const pLin = sim.previewUlt(6);
        const pYan = sim.previewUlt(7);
        const pXing = sim.previewUlt(5);
        if (!pLin || !pYan || !pXing || pLin.grade === 'early') continue;
        if (
          Math.hypot(boss.x - pLin.x, boss.y - pLin.y) > pLin.radius * 0.7 ||
          Math.hypot(boss.x - pYan.x, boss.y - pYan.y) > pYan.radius * 0.7 ||
          Math.hypot(boss.x - pXing.x, boss.y - pXing.y) > pXing.radius * 0.7
        ) {
          continue;
        }

        // Cast linyan setup ult -> marks boss with ultSetupTimer > 0
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        sim.drainEvents();
        const afterSetup = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        expect(afterSetup.ultSetupTimer).toBeGreaterThan(0);
        setupDone = true;

        // Cast yanzhui payoff ult #1 -> consumes ultSetupTimer AND must still receive 1.16x!
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'yanzhui' && ev.source === 'ult' && ev.enemyId === boss.id) {
            payoff1Dmg = ev.amount;
          }
        }
        expect(payoff1Dmg).not.toBeNull();
        const afterPayoff1 = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        expect(afterPayoff1.ultSetupTimer).toBe(0);

        // Cast xingren payoff ult #2 immediately after mark was consumed -> must NOT double-dip (1.0x)!
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'xingren' && ev.source === 'ult' && ev.enemyId === boss.id) {
            payoff2Dmg = ev.amount;
          }
        }
        expect(payoff2Dmg).not.toBeNull();
        break;
      }

      // Separate clean vs ultSetupTimer > 0 basic hit check with jinge on slot 0 + linyan on slot 6
      const simBasic = new RunelineSim(145303, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'linyan'],
        starterRunes: withRune
          ? ['rune_wave_charge', 'rune_spring_surge', 'rune_combo_tempo']
          : ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      simBasic.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // front bend covers boss while linyan has non-early ult window
      simBasic.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
      simBasic.issueCommand({ type: 'start_wave' });
      let castSetupForBasic = false;
      for (let t = 0; t < TICK_RATE * 45 && (basicCleanDmg === null || basicSetupDmg === null); t++) {
        const pre = simBasic.getSnapshot();
        const bossPre = pre.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (!castSetupForBasic && basicCleanDmg !== null && bossPre) {
          const lin = pre.slots[6];
          const p = simBasic.previewUlt(6);
          if (lin && lin.energy >= lin.maxEnergy && p && p.grade !== 'early') {
            if (Math.hypot(bossPre.x - p.x, bossPre.y - p.y) <= p.radius) {
              simBasic.issueCommand({ type: 'cast_ult', slotIndex: 6 });
              simBasic.drainEvents();
              castSetupForBasic = true;
            }
          }
        }
        const preTick = simBasic.getSnapshot();
        const preById = new Map(preTick.enemies.map((e) => [e.id, e]));
        simBasic.step(1);
        for (const ev of simBasic.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const b = preById.get(ev.enemyId);
            if (!b || b.type !== 'boss_w5_rocklord') continue;
            const setupT = b.ultSetupTimer ?? 0;
            if (setupT === 0 && basicCleanDmg === null) basicCleanDmg = ev.amount;
            else if (setupT > 0 && basicSetupDmg === null) basicSetupDmg = ev.amount;
          }
        }
      }

      return { setupDone, payoff1Dmg, payoff2Dmg, basicCleanDmg, basicSetupDmg, sim };
    };

    const baseSeq = runComboSequence(false);
    const runeSeq = runComboSequence(true);
    expect(baseSeq.setupDone).toBe(true);
    expect(runeSeq.setupDone).toBe(true);
    expect(runeSeq.payoff1Dmg! / baseSeq.payoff1Dmg!).toBeCloseTo(1.16, 2);
    expect(runeSeq.payoff2Dmg! / baseSeq.payoff2Dmg!).toBeCloseTo(1.0, 2);
    expect(runeSeq.basicCleanDmg! / baseSeq.basicCleanDmg!).toBeCloseTo(1.0, 4);
    expect(runeSeq.basicSetupDmg! / baseSeq.basicSetupDmg!).toBeCloseTo(1.16, 2);

    const hash = runeSeq.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(runeSeq.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('applies rune_craft_ledger +1 reroll and exact +1.5%/rune scaling capped at +12% (cap at 8 runes, verified at 12)', () => {
    // 11 non-basic-damage runes so only rune_craft_ledger scales jinge's clean first basic hit
    const NON_BASIC_DMG_RUNES: readonly RuneId[] = [
      'rune_long_sight',
      'rune_wave_charge',
      'rune_gate_bastion',
      'rune_jade_repair',
      'rune_ult_shield',
      'rune_kill_siphon',
      'rune_spring_surge',
      'rune_overcharge_amp',
      'rune_ult_power',
      'rune_ult_tri_refund',
      'rune_perfect_echo',
    ];

    const measureLedger = (starterRunes: RuneId[]) => {
      const sim = new RunelineSim(145401, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes,
      });
      sim.issueCommand({ type: 'start_wave' });
      const snapStart = sim.getSnapshot();
      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            if (!before || before.type !== 'stone_brute') continue;
            return { amount: ev.amount, snapStart, sim };
          }
        }
      }
      return null;
    };

    const base = measureLedger([])!;
    const r1 = measureLedger(['rune_craft_ledger'])!;
    const r5 = measureLedger(['rune_craft_ledger', ...NON_BASIC_DMG_RUNES.slice(0, 4)])!;
    const r12 = measureLedger(['rune_craft_ledger', ...NON_BASIC_DMG_RUNES.slice(0, 11)])!;

    expect(r1.snapStart.rerolls).toBe(base.snapStart.rerolls + 1);
    expect(r1.snapStart.runeBonuses.runeCountDamageMult).toBeCloseTo(1.015, 4);
    expect(r5.snapStart.runeBonuses.runeCountDamageMult).toBeCloseTo(1.075, 4);
    expect(r12.snapStart.runeBonuses.runeCountDamageMult).toBeCloseTo(1.12, 4);

    expect(r1.amount / base.amount).toBeCloseTo(1.015, 2);
    expect(r5.amount / base.amount).toBeCloseTo(1.075, 2);
    expect(r12.amount / base.amount).toBeCloseTo(1.12, 2);

    const hash = r12.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(r12.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('wires unlocks (24 starter / 24 locked), Codex (48/94), ach_rune_master_all (39->40, +60 shards), and RL2-v3 48-rune wire round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(STARTER_UNLOCKED_RUNES).toHaveLength(24);
    for (const id of BLOCK4B_RUNES) {
      expect(STARTER_UNLOCKED_RUNES).not.toContain(id);
      expect(getRuneUnlockCost(id)).toBeGreaterThanOrEqual(65);
      const entry = getRuneCodexEntries(store.getData()).find((r) => r.id === id)!;
      expect(entry.unlocked).toBe(false);
      expect(entry.milestone).toBeDefined();
    }

    // Earn shards and unlock rune_shield_bulwark (65 shards) directly
    const simBase = new RunelineSim(145501, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const snapBase = simBase.getSnapshot();
    store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...snapBase, phase: 'defeat', wave: 2, totalWaves: 30, baseHp: 0 },
      stateHash: simBase.getStateHash(),
      replay: simBase.exportReplay(),
      nowMs: 1796200000000,
    });
    const buyRes = store.unlockRuneWithShards('rune_shield_bulwark');
    expect(buyRes.ok).toBe(true);
    expect(buyRes.cost).toBe(65);
    expect(store.getUnlockedRunes()).toContain('rune_shield_bulwark');

    // ach_rune_master_all: 39 runes -> NOT unlocked; 40th rune (including Block 4B) -> unlocks +60 shards!
    const snap39: SimSnapshot = { ...snapBase, runes: ALL_RUNE_IDS.slice(0, 39) };
    const disc39 = store.recordLiveDiscovery(snap39);
    expect(disc39.newlyUnlockedAchievements.some((a) => a.id === 'ach_rune_master_all')).toBe(false);
    const prog39 = getAchievementCodexEntries(store.getData()).find((a) => a.def.id === 'ach_rune_master_all')!;
    expect(prog39.unlocked).toBe(false);
    expect(prog39.progressText).toBe('已点亮 39 / 40 枚符文');

    const snap40: SimSnapshot = { ...snapBase, runes: [...ALL_RUNE_IDS.slice(0, 39), 'rune_craft_ledger'] };
    const disc40 = store.recordLiveDiscovery(snap40);
    expect(disc40.newlyUnlockedAchievements.some((a) => a.id === 'ach_rune_master_all')).toBe(true);
    expect(disc40.achievementShardsEarned).toBe(60);

    // Reload persistence + Codex summary (48 runes / 94 total / 22 achievements)
    const reloaded = new MetaProgressStore(storage);
    const summary = getCodexProgressSummary(reloaded.getData());
    expect(summary.runes.total).toBeGreaterThanOrEqual(48);
    expect(summary.runes.discovered).toBe(40);
    expect(summary.totalItems).toBe(
      ALL_HERO_IDS.length + ALL_RUNE_IDS.length + 18 + 10,
    );
    expect(summary.achievementsTotal).toBe(ACHIEVEMENTS.length);
    expect(reloaded.getData().unlockedAchievements).toContain('ach_rune_master_all');
    expect(reloaded.getData().discoveredRunes).toContain('rune_craft_ledger');
    expect(reloaded.getUnlockedRunes()).toContain('rune_shield_bulwark');

    // RL2-v3 48-rune 6-byte bitmap wire round-trip (covering indices 44..47!)
    const simWire = new RunelineSim(145502, {
      mapId: 'ink_spiral',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
    });
    simWire.issueCommand({ type: 'start_wave' });
    simWire.step(TICK_RATE * 2);
    const hash = simWire.getStateHash();
    const code = encodeReplayShareCode(simWire.exportReplay(), hash);
    expect(code.startsWith('RL2-')).toBe(true);
    const decoded = decodeReplayShareCode(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.bundle.replay.options?.unlockedRunes).toEqual(ALL_RUNE_IDS);
    }
    const verified = parseAndVerifyReplayJson(code, hash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });
});
