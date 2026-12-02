import { describe, expect, it } from 'vitest';
import {
  ALL_RUNE_IDS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  computeRuneBonuses,
  type RuneId,
} from '../../src/sim';
import {
  META_MILESTONES,
  MetaProgressStore,
  decodeReplayShareCode,
  encodeReplayShareCode,
  getCodexProgressSummary,
  getDailyChallengeConfig,
  getRuneUnlockCost,
  parseAndVerifyReplayJson,
  validateDailyReplayConfig,
} from '../../src/meta/storage';
import {
  computeRewardImpact,
  formatRewardCardDisplay,
} from '../../src/ui/rewardPreview';

const BLOCK18_RUNES: readonly RuneId[] = [
  'rune_interrupt_surge',
  'rune_mirror_harmony',
  'rune_pierce_afterburn',
  'rune_echo_reservoir',
];

describe('Block 18: 4 Capstone Build-Defining Runes (48 -> 52 runes, Codex 97 -> 101)', () => {
  it('appends indices 48..51 cleanly, wires milestones & shop costs, reaches 101 Codex items, and formats live previews', () => {
    expect(ALL_RUNE_IDS).toHaveLength(52);
    expect(ALL_RUNE_IDS.slice(48)).toEqual(BLOCK18_RUNES);

    const milestoneRunes = new Set(META_MILESTONES.flatMap((m) => m.rewardRunes));
    for (const id of BLOCK18_RUNES) {
      const def = RUNE_DEFS[id];
      expect(def).toBeDefined();
      expect(def.name.length).toBeGreaterThanOrEqual(4);
      expect(def.shortEffect.length).toBeGreaterThan(8);
      expect(def.desc.length).toBeGreaterThan(16);
      expect(milestoneRunes.has(id)).toBe(true);
      expect(getRuneUnlockCost(id)).toBeGreaterThanOrEqual(80);
    }

    const store = new MetaProgressStore(null);
    const summary = getCodexProgressSummary(store.getData());
    expect(summary.runes.total).toBe(52);
    expect(summary.totalItems).toBe(101);

    // Live impact & 2-second card display formatting across all 4 runes
    const sim = new RunelineSim(202618, {
      starterHeroes: ['jinge', 'xingren', 'hanfeng', 'moxiao'],
      bonusTagCounts: { 锋: 4, 影: 4 },
      waveSet: 'm1_full',
      startWave: 5,
    });
    const snap = sim.getSnapshot();
    for (const id of BLOCK18_RUNES) {
      const choice = {
        index: 0,
        kind: 'rune' as const,
        runeId: id,
        title: RUNE_DEFS[id].name,
        badge: RUNE_DEFS[id].rarity,
        color: RUNE_DEFS[id].color,
        headline: RUNE_DEFS[id].shortEffect,
        subline: RUNE_DEFS[id].desc,
        willStarUp: null,
        synergyDeltas: [],
      };
      const impact = computeRewardImpact(choice, snap);
      expect(impact.text.length).toBeGreaterThan(10);
      const display = formatRewardCardDisplay(choice, snap);
      expect(display.caveatLine.length).toBeGreaterThan(6);
    }

    // rune_mirror_harmony reflects 2 active 4-tier synergies (+12% dmg / +8% AS) -> fitTag 绝配阵容
    const harmonyChoice = {
      index: 0,
      kind: 'rune' as const,
      runeId: 'rune_mirror_harmony' as const,
      title: RUNE_DEFS.rune_mirror_harmony.name,
      badge: 'rare',
      color: 'gold' as const,
      headline: RUNE_DEFS.rune_mirror_harmony.shortEffect,
      subline: RUNE_DEFS.rune_mirror_harmony.desc,
      willStarUp: null,
      synergyDeltas: [],
    };
    const harmonyImpact = computeRewardImpact(harmonyChoice, snap);
    const harmonyDisplay = formatRewardCardDisplay(harmonyChoice, snap);
    expect(harmonyImpact.text).toContain('2 条高阶羁绊');
    expect(harmonyImpact.text).toContain('+12%伤');
    expect(harmonyImpact.text).toContain('+8%攻速');
    expect(harmonyDisplay.fitTag.label).toBe('✓ 绝配阵容');

    // rune_pierce_afterburn detects 4 single-target heroes on board
    const pierceChoice = {
      index: 0,
      kind: 'rune' as const,
      runeId: 'rune_pierce_afterburn' as const,
      title: RUNE_DEFS.rune_pierce_afterburn.name,
      badge: 'rare',
      color: 'vermilion' as const,
      headline: RUNE_DEFS.rune_pierce_afterburn.shortEffect,
      subline: RUNE_DEFS.rune_pierce_afterburn.desc,
      willStarUp: null,
      synergyDeltas: [],
    };
    const pierceImpact = computeRewardImpact(pierceChoice, snap);
    expect(pierceImpact.text).toContain('单体受益 4 名');

    // P1-2b: rune_pierce_afterburn fitTag distinguishes ⚠ 收益溢出 (at 95% crit cap) vs ⚠ 缺前置 (0 single-target heroes)
    const capCritSnap = {
      ...snap,
      runeBonuses: { ...snap.runeBonuses, critChance: 0.95 },
    };
    const pierceCapDisplay = formatRewardCardDisplay(pierceChoice, capCritSnap);
    expect(pierceCapDisplay.fitTag.label).toBe('⚠ 收益溢出');
    const splashOnlySim = new RunelineSim(2026180, {
      starterHeroes: ['chizhu'],
      waveSet: 'm1_full',
      startWave: 5,
    });
    const pierceMissingDisplay = formatRewardCardDisplay(pierceChoice, splashOnlySim.getSnapshot());
    expect(pierceMissingDisplay.fitTag.label).toBe('⚠ 缺前置');

    // P1-2a: rune_overcharge_amp accurately distinguishes rune_echo_reservoir vs rune_spring_surge linkage
    const overchargeAmpChoice = {
      index: 0,
      kind: 'rune' as const,
      runeId: 'rune_overcharge_amp' as const,
      title: RUNE_DEFS.rune_overcharge_amp.name,
      badge: 'epic',
      color: 'cyan' as const,
      headline: RUNE_DEFS.rune_overcharge_amp.shortEffect,
      subline: RUNE_DEFS.rune_overcharge_amp.desc,
      willStarUp: null,
      synergyDeltas: [],
    };
    const echoOnlySim = new RunelineSim(2026180, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_echo_reservoir'],
    });
    const echoOnlyImpact = computeRewardImpact(overchargeAmpChoice, echoOnlySim.getSnapshot());
    expect(echoOnlyImpact.text).toContain('已联动余韵蓄灵');
    expect(echoOnlyImpact.text).not.toContain('已联动泉眼涌流');
    const bothOverchargeSim = new RunelineSim(2026180, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_spring_surge', 'rune_echo_reservoir'],
    });
    const bothOverchargeImpact = computeRewardImpact(
      overchargeAmpChoice,
      bothOverchargeSim.getSnapshot(),
    );
    expect(bothOverchargeImpact.text).toContain('已联动泉眼涌流+余韵蓄灵');

    // P2-1: rune_mirror_harmony with >3 active high-tier synergies prints exact count + 3-stack cap note
    const fourHighSim = new RunelineSim(2026180, {
      starterHeroes: ['jinge', 'linyan'],
      bonusTagCounts: { 锋: 4, 影: 4, 霜: 4, 焰: 4 },
    });
    const fourHighImpact = computeRewardImpact(harmonyChoice, fourHighSim.getSnapshot());
    expect(fourHighImpact.text).toContain('4 条高阶羁绊（已达3层上限：');
    expect(fourHighImpact.text).toContain('+18%伤');
    expect(fourHighImpact.text).toContain('+12%攻速');

    const bonuses = computeRuneBonuses(BLOCK18_RUNES);
    expect(bonuses.bossInterruptTeamEnergy).toBe(15);
    expect(bonuses.bossInterruptVulnSec).toBe(3.0);
    expect(bonuses.vsBossEliteCritChance).toBeCloseTo(0.1, 6);
    expect(bonuses.highSynergyDmgBonus).toBeCloseTo(0.06, 6);
    expect(bonuses.highSynergyAtkSpdBonus).toBeCloseTo(0.04, 6);
    expect(bonuses.singleCritArmorPen).toBeCloseTo(0.2, 6);
    expect(bonuses.singleCritShieldBreakRatio).toBeCloseTo(0.18, 6);
    expect(bonuses.extraOvercharge).toBe(15);
    expect(bonuses.perfectUltEchoBuffSec).toBe(3.0);
  });

  it('rune_interrupt_surge: grants +15 team energy & 3.0s 25% vuln on Boss telegraph interrupt, +10% boss/elite crit, and replays bit-exact', () => {
    const runBossInterrupt = (withRune: boolean) => {
      const sim = new RunelineSim(2026181, {
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['jinge', 'chizhu', 'linyan'],
        starterRunes: withRune ? ['rune_interrupt_surge'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let drainedAlly = false;
      for (let t = 0; t < TICK_RATE * 60 && sim.getPhase() === 'wave'; t++) {
        const snap = sim.getSnapshot();
        // Spend ally slot 2 (linyan) once early so its energy is below maxEnergy (avoids 0.8x overcharge rate)
        if (!drainedAlly && snap.slots[2] && snap.slots[2].energy >= snap.slots[2].maxEnergy && snap.enemies.length > 0) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 2 });
          drainedAlly = true;
        }
        if (snap.anyBossTelegraph) {
          for (const slot of [0, 1]) {
            const h = snap.slots[slot];
            if (h && h.energy >= h.maxEnergy && sim.previewUlt(slot)?.willInterruptBoss) {
              const preAllyEnergy = snap.slots[2]!.energy;
              sim.drainEvents();
              sim.issueCommand({ type: 'cast_ult', slotIndex: slot });
              sim.step(1);
              const postSnap = sim.getSnapshot();
              const boss = postSnap.enemies.find((e) => e.isBoss);
              const evs = sim.drainEvents();
              return {
                sim,
                allyDelta: postSnap.slots[2]!.energy - preAllyEnergy,
                preAllyEnergy,
                bossVuln: boss?.vulnRatio ?? 0,
                bossUltSetupTimer: boss?.ultSetupTimer ?? 0,
                interrupted: evs.some((e) => e.type === 'boss_interrupted'),
              };
            }
          }
        }
        sim.step(1);
      }
      return null;
    };

    const base = runBossInterrupt(false);
    const surged = runBossInterrupt(true);
    expect(base).not.toBeNull();
    expect(surged).not.toBeNull();
    expect(base!.interrupted).toBe(true);
    expect(surged!.interrupted).toBe(true);
    // Below-cap ally receives exact +15 energy (or +12 if already in 0.8x overcharge); verify preAllyEnergy < 85 -> exact +15
    expect(surged!.preAllyEnergy).toBeLessThan(85);
    expect(surged!.allyDelta - base!.allyDelta).toBeCloseTo(15, 1);
    expect(surged!.bossVuln).toBeGreaterThanOrEqual(0.25);
    expect(surged!.bossUltSetupTimer).toBeGreaterThan(2.5);

    // +10% crit vs Boss/Elites (within 0.95 cap) without altering crit rate vs regular mobs
    const measureCritStats = (startWave: number, withRune: boolean) => {
      let bossHits = 0;
      let bossCrits = 0;
      let mobHits = 0;
      let mobCrits = 0;
      for (const seed of [2026189, 2026190, 2026191]) {
        const sim = new RunelineSim(seed, {
          waveSet: 'm1_full',
          startWave,
          weeklyMutators: startWave === 5 ? ['mut_iron_vanguard'] : [],
          starterHeroes: ['xingren', 'jinge'],
          starterRunes: withRune
            ? ['rune_crit_edge', 'rune_keen_blade', 'rune_interrupt_surge']
            : ['rune_crit_edge', 'rune_keen_blade'],
          bonusTagCounts: { 影: 4, 锋: 4 },
        });
        sim.issueCommand({ type: 'start_wave' });
        for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
          const snap = sim.getSnapshot();
          const bossOrEliteIds = new Set(
            snap.enemies.filter((e) => e.isBoss || e.isElite).map((e) => e.id),
          );
          sim.step(1);
          for (const ev of sim.drainEvents()) {
            if (ev.type === 'damage' && ev.source === 'basic') {
              if (bossOrEliteIds.has(ev.enemyId)) {
                bossHits += 1;
                if (ev.isCrit) bossCrits += 1;
              } else {
                mobHits += 1;
                if (ev.isCrit) mobCrits += 1;
              }
            }
          }
        }
      }
      return { bossHits, bossCrits, mobHits, mobCrits };
    };
    const w5BaseCrit = measureCritStats(5, false);
    const w5SurgedCrit = measureCritStats(5, true);
    expect(w5BaseCrit.bossHits).toBeGreaterThanOrEqual(25);
    expect(w5SurgedCrit.bossCrits / Math.max(1, w5SurgedCrit.bossHits)).toBeGreaterThan(
      w5BaseCrit.bossCrits / Math.max(1, w5BaseCrit.bossHits) + 0.04,
    );
    const w1BaseCrit = measureCritStats(1, false);
    const w1SurgedCrit = measureCritStats(1, true);
    expect(w1SurgedCrit.mobHits).toBe(w1BaseCrit.mobHits);
    expect(w1SurgedCrit.mobCrits).toBe(w1BaseCrit.mobCrits);

    // RL2-v3 bit-exact replay round-trip
    const replay = surged!.sim.exportReplay();
    const hash = surged!.sim.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    expect(decodeReplayShareCode(code).ok).toBe(true);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('rune_mirror_harmony: scales direct damage (+6%/tier) & attack speed (+4%/tier) across 4/6-tier synergies and caps strictly at 3 tiers', () => {
    const measureDamageAndAttacks = (
      withRune: boolean,
      bonusTagCounts: Partial<Record<'焰' | '霜' | '锋' | '盾' | '星' | '影', number>>,
    ) => {
      const sim = new RunelineSim(2026182, {
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['jinge'],
        starterRunes: withRune ? ['rune_mirror_harmony'] : [],
        bonusTagCounts,
      });
      sim.issueCommand({ type: 'start_wave' });
      let attacks = 0;
      let basicDmg = 0;
      for (let t = 0; t < TICK_RATE * 14 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'attack') attacks += 1;
          if (ev.type === 'damage' && ev.source === 'basic') basicDmg += ev.amount;
        }
      }
      return { attacks, basicDmg, firstHitDmg: basicDmg / Math.max(1, attacks) };
    };

    // With 0 high-tier synergies (only 2-tier), rune_mirror_harmony gives 0 bonus
    const baseZero = measureDamageAndAttacks(false, { 盾: 2 });
    const runeZero = measureDamageAndAttacks(true, { 盾: 2 });
    expect(runeZero.attacks).toBe(baseZero.attacks);
    expect(runeZero.basicDmg).toBeCloseTo(baseZero.basicDmg, 5);

    // With 2 high-tier synergies (盾4 + 星4), rune_mirror_harmony boosts both attack count & damage
    const baseTwo = measureDamageAndAttacks(false, { 盾: 4, 星: 4 });
    const runeTwo = measureDamageAndAttacks(true, { 盾: 4, 星: 4 });
    expect(runeTwo.attacks).toBeGreaterThan(baseTwo.attacks);
    expect(runeTwo.firstHitDmg / baseTwo.firstHitDmg).toBeGreaterThan(1.1);

    // Cap test: 3 high-tier synergies vs 4 high-tier synergies (adding 星4 -> 盾4+星4+焰4 vs +霜4) produce identical marginal rune multiplier (capped at 3)
    const threeTierBase = new RunelineSim(2026182, {
      waveSet: 'm1_full',
      startWave: 1,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_mirror_harmony'],
      bonusTagCounts: { 盾: 4, 星: 4, 焰: 4 },
    });
    const fourTierBase = new RunelineSim(2026182, {
      waveSet: 'm1_full',
      startWave: 1,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_mirror_harmony'],
      bonusTagCounts: { 盾: 4, 星: 4, 焰: 4, 霜: 4 },
    });
    // Both have 100% identical damage/AS on un-controlled non-burning enemies on first hit because 3-tier cap is reached
    threeTierBase.issueCommand({ type: 'start_wave' });
    fourTierBase.issueCommand({ type: 'start_wave' });
    let hit3 = 0;
    let hit4 = 0;
    for (let t = 0; t < TICK_RATE * 6; t++) {
      threeTierBase.step(1);
      fourTierBase.step(1);
      for (const ev of threeTierBase.drainEvents()) {
        if (ev.type === 'damage' && ev.source === 'basic' && hit3 === 0) hit3 = ev.amount;
      }
      for (const ev of fourTierBase.drainEvents()) {
        if (ev.type === 'damage' && ev.source === 'basic' && hit4 === 0) hit4 = ev.amount;
      }
      if (hit3 > 0 && hit4 > 0) break;
    }
    expect(hit3).toBeGreaterThan(0);
    expect(hit4).toBeCloseTo(hit3, 5);
  });

  it('rune_pierce_afterburn: boosts single-target crit shield break & armor pen without affecting splash heroes', () => {
    // Wave 5 (boss_w5_rocklord with heavy shield >= 200 & 55 armor): apples-to-apples comparison at 95% crit cap
    const runShieldBreakCheck = (heroId: 'jinge' | 'chizhu', withRune: boolean) => {
      const sim = new RunelineSim(2026183, {
        waveSet: 'm1_full',
        startWave: 5,
        weeklyMutators: ['mut_iron_vanguard'],
        starterHeroes: [heroId],
        starterRunes: withRune
          ? ['rune_crit_edge', 'rune_keen_blade', 'rune_pierce_afterburn']
          : ['rune_crit_edge', 'rune_keen_blade'],
        bonusTagCounts: { 影: 6, 锋: 6 },
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 30 && sim.getPhase() === 'wave'; t++) {
        const preShield = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e.shield]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.isCrit && (ev.source === 'basic' || ev.source === 'splash')) {
            const pre = preShield.get(ev.enemyId) ?? 0;
            if (pre >= 200) {
              const post = sim.getSnapshot().enemies.find((e) => e.id === ev.enemyId)?.shield ?? 0;
              return { shieldLost: pre - post, amount: ev.amount, preShield: pre };
            }
          }
        }
      }
      return null;
    };

    // Single-target jinge crits strip extra 18% current shield + 20% extra armor pen AND include shield-shatter in damage event amount!
    const jingeBase = runShieldBreakCheck('jinge', false);
    const jingeRune = runShieldBreakCheck('jinge', true);
    expect(jingeBase).not.toBeNull();
    expect(jingeRune).not.toBeNull();
    expect(jingeRune!.shieldLost).toBeGreaterThan(jingeBase!.shieldLost + 30);
    expect(jingeRune!.amount).toBeGreaterThan(jingeBase!.amount + 30);

    // Splash chizhu does NOT receive single-target shield break bonus
    const chizhuBase = runShieldBreakCheck('chizhu', false);
    const chizhuRune = runShieldBreakCheck('chizhu', true);
    expect(chizhuBase).not.toBeNull();
    expect(chizhuRune).not.toBeNull();
    expect(chizhuRune!.shieldLost).toBeCloseTo(chizhuBase!.shieldLost, 4);
  });

  it('rune_echo_reservoir: grants +15 overcharge, triggers 3.0s +16% AS / +20% energy buff on >=4-hit Perfect Ult (both instant & delayed chizhu), blocks early/conflict, and preserves zero-drift replays', () => {
    // 1) Overcharge cap increases by +15 immediately
    const baseCapSim = new RunelineSim(2026184, { starterHeroes: ['jinge'] });
    const echoCapSim = new RunelineSim(2026184, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_echo_reservoir'],
    });
    expect(echoCapSim.getSnapshot().heroes[0]!.maxOvercharge).toBe(
      baseCapSim.getSnapshot().heroes[0]!.maxOvercharge + 15,
    );

    // 2) Instant ult & delayed chizhu ult trigger 3.0s buff on >=4-hit perfect ult -> strictly more energy & faster attacks
    const measurePostPerfectUlt = (heroId: 'jinge' | 'chizhu', withRune: boolean) => {
      const sim = new RunelineSim(2026185, {
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: [heroId, 'linyan'],
        starterRunes: withRune ? ['rune_echo_reservoir', 'rune_wave_charge'] : ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 50 && sim.getPhase() === 'wave'; t++) {
        const snap = sim.getSnapshot();
        const caster = snap.slots[0];
        if (caster && caster.energy >= caster.maxEnergy) {
          const prev = sim.previewUlt(0);
          if (prev && prev.grade === 'perfect' && prev.hitCount >= 4) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
            // Wait 0.4s for chizhu telegraph detonation, then measure caster's own post-ult energy recovery & team attacks over 2.4s (well below maxOvercharge!)
            sim.step(Math.ceil(TICK_RATE * 0.4));
            const eStart = sim.getSnapshot().slots[0]!.energy;
            let attacks = 0;
            sim.drainEvents();
            for (let k = 0; k < Math.floor(TICK_RATE * 2.4); k++) {
              sim.step(1);
              for (const ev of sim.drainEvents()) {
                if (ev.type === 'attack') attacks += 1;
              }
            }
            const eEnd = sim.getSnapshot().slots[0]!.energy;
            return { sim, energyDelta: eEnd - eStart, attacks };
          }
        }
        sim.step(1);
      }
      return null;
    };

    const jingeBase = measurePostPerfectUlt('jinge', false);
    const jingeEcho = measurePostPerfectUlt('jinge', true);
    expect(jingeBase).not.toBeNull();
    expect(jingeEcho).not.toBeNull();
    expect(jingeEcho!.energyDelta).toBeGreaterThan(jingeBase!.energyDelta * 1.12);
    expect(jingeEcho!.attacks).toBeGreaterThanOrEqual(jingeBase!.attacks);

    const chizhuBase = measurePostPerfectUlt('chizhu', false);
    const chizhuEcho = measurePostPerfectUlt('chizhu', true);
    expect(chizhuBase).not.toBeNull();
    expect(chizhuEcho).not.toBeNull();
    expect(chizhuEcho!.energyDelta).toBeGreaterThan(chizhuBase!.energyDelta * 1.12);

    // 3) comboCount > 0 with hitCount < 4 also triggers echoReservoirTimer AND expires cleanly after 3.0s
    const measureLowHitComboAndExpiry = (withRune: boolean) => {
      const sim = new RunelineSim(2026187, {
        waveSet: 'm1_full',
        startWave: 5,
        weeklyMutators: ['mut_iron_vanguard', 'mut_turbo_energy'],
        starterHeroes: ['hanfeng', 'yingfeng'],
        starterRunes: withRune ? ['rune_echo_reservoir', 'rune_wave_charge'] : ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      let castSetupTick = -1;
      for (let t = 0; t < TICK_RATE * 60 && sim.getPhase() === 'wave'; t++) {
        const snap = sim.getSnapshot();
        if (
          (castSetupTick < 0 || t - castSetupTick > TICK_RATE * 4) &&
          snap.slots[0] &&
          snap.slots[1] &&
          snap.slots[0].energy >= snap.slots[0].maxEnergy &&
          snap.slots[1].energy >= snap.slots[1].maxEnergy
        ) {
          const p0 = sim.previewUlt(0);
          const p1Pre = sim.previewUlt(1);
          if (p0 && p0.grade !== 'early' && p1Pre && p1Pre.hitCount >= 1 && p1Pre.hitCount <= 3) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
            castSetupTick = t;
            sim.step(1);
            continue;
          }
        }
        if (castSetupTick >= 0 && snap.slots[1] && snap.slots[1].energy >= snap.slots[1].maxEnergy) {
          const p1 = sim.previewUlt(1);
          if (p1 && p1.grade === 'perfect' && p1.hitCount < 4 && p1.comboCount > 0) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 1 });
            sim.step(1);
            const e0 = sim.getSnapshot().slots[1]!.energy;
            sim.step(Math.floor(TICK_RATE * 2.2));
            const activeGain = sim.getSnapshot().slots[1]!.energy - e0;
            // Advance past 3.0s duration (total 3.2s elapsed since ult), then measure 1.8s post-expiry energy gain
            sim.step(TICK_RATE);
            const ePostStart = sim.getSnapshot().slots[1]!.energy;
            sim.step(Math.floor(TICK_RATE * 1.8));
            const postExpiryGain = sim.getSnapshot().slots[1]!.energy - ePostStart;
            return { hitCount: p1.hitCount, comboCount: p1.comboCount, activeGain, postExpiryGain };
          }
        }
        sim.step(1);
      }
      return null;
    };
    const comboBase = measureLowHitComboAndExpiry(false);
    const comboEcho = measureLowHitComboAndExpiry(true);
    expect(comboBase).not.toBeNull();
    expect(comboEcho).not.toBeNull();
    expect(comboEcho!.hitCount).toBeLessThan(4);
    expect(comboEcho!.comboCount).toBeGreaterThan(0);
    expect(comboEcho!.activeGain).toBeGreaterThan(comboBase!.activeGain * 1.12);
    // After 3.0s buff expires, energy gain rate converges back to baseline (within small attack-timing variance)
    expect(comboEcho!.postExpiryGain).toBeLessThan(comboBase!.postExpiryGain * 1.08);

    // Early ult (hitCount === 1) must NOT trigger rune_echo_reservoir 3s buff -> identical post-ult energy gain
    const measureEarlyUlt = (withRune: boolean) => {
      const sim = new RunelineSim(2026186, {
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['jinge'],
        starterRunes: withRune ? ['rune_echo_reservoir', 'rune_wave_charge'] : ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 30 && sim.getPhase() === 'wave'; t++) {
        const h = sim.getSnapshot().slots[0];
        if (h && h.energy >= h.maxEnergy) {
          const prev = sim.previewUlt(0);
          if (prev && prev.grade === 'early') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
            const eStart = sim.getSnapshot().slots[0]!.energy;
            sim.step(TICK_RATE * 2);
            return sim.getSnapshot().slots[0]!.energy - eStart;
          }
        }
        sim.step(1);
      }
      return null;
    };
    const earlyBase = measureEarlyUlt(false);
    const earlyEcho = measureEarlyUlt(true);
    expect(earlyBase).not.toBeNull();
    expect(earlyEcho).not.toBeNull();
    expect(earlyEcho!).toBeCloseTo(earlyBase!, 4);

    // Bit-exact replay including echoReservoirTimer active state hash
    const replay = chizhuEcho!.sim.exportReplay();
    const hash = chizhuEcho!.sim.getStateHash();
    expect(RunelineSim.verifyReplay(replay, hash).hashMatched).toBe(true);
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);

    // Legacy 48-rune daily replay prefix still validates cleanly under allowLegacyCatalogPool
    const dailyCfg = getDailyChallengeConfig('2026-12-03');
    const legacy48DailyCheck = validateDailyReplayConfig(
      '2026-12-03',
      {
        seed: dailyCfg.seed,
        totalTicks: 60,
        commands: [],
        options: {
          mapId: dailyCfg.mapId,
          waveSet: 'm1_full',
          enableDraft: true,
          enableRewards: true,
          unlockedRunes: ALL_RUNE_IDS.slice(0, 48),
        },
      },
      { allowLegacyCatalogPool: true },
    );
    expect(legacy48DailyCheck.ok).toBe(true);
  });
});
