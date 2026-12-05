import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  WEEKLY_MUTATOR_DEFS,
  computeProjectedHeroRange,
  getTerrainBonus,
  type EndlessPactId,
  type HeroId,
  type RewardChoice,
  type RunelineSimOptions,
  type WeeklyMutatorId,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  scoreRewardChoice,
} from '../../src/headless';
import {
  MetaProgressStore,
  PACT_CODEX_META,
  encodeReplayShareCode,
  getCodexProgressSummary,
  getPactCodexEntries,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import {
  decodeCustomChallengeCode,
  encodeCustomChallengeCode,
} from '../../src/meta/customChallenge';
import {
  computeRewardImpact,
  pickRecommendedRewardIndex,
} from '../../src/ui/rewardPreview';

const THREE_STAR_ENDLESS_SQUAD: readonly HeroId[] = [
  'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge',
  'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan',
  'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu',
  'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren',
  'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng',
  'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu',
  'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui',
  'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan', 'xuanpan',
];

function reachWave36PactOffer(
  targetPact: EndlessPactId,
  extraOpts: Partial<RunelineSimOptions> = {},
  seed = 94101,
): { sim: RunelineSim; choiceIndex: number } {
  for (let seedOffset = 0; seedOffset < 4; seedOffset++) {
    const sim = new RunelineSim(seed + seedOffset, {
      waveSet: 'm1_full',
      startWave: 30,
      enableDraft: false,
      enableRewards: true,
      starterHeroes: THREE_STAR_ENDLESS_SQUAD,
      bonusTagCounts: { 锋: 2, 霜: 4, 焰: 4, 盾: 4, 星: 4 },
      starterRunes: [
        'rune_scroll_reroll',
        'rune_wave_charge',
        'rune_spring_surge',
        'rune_perfect_echo',
        'rune_pierce_stone',
        'rune_highland_crown',
      ],
      ...extraOpts,
    });
    arrangeBoardPlacement(sim, BUILD_ARCHETYPES.frost_shatter, 'optimal');

    // Clear Wave 30 -> enter_endless -> clear Waves 31..35 -> Wave 35 Boss Pact 3-choose-1
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let t = 0; t < TICK_RATE * 140 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      decideAndCastUlt(sim, 'smart_ult');
    }
    expect(sim.getSnapshot().phase).toBe('victory');
    expect(sim.issueCommand({ type: 'enter_endless' })).toBe(true);

    for (let w = 31; w <= 35; w++) {
      if (sim.getSnapshot().phase === 'reward') {
        sim.issueCommand({ type: 'skip_reward' });
      }
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
    }
    expect(sim.getSnapshot().phase).toBe('reward');
    expect(sim.getSnapshot().rewardChoices.every((c) => c.kind === 'pact')).toBe(true);

    let idx = sim.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
    for (let r = 0; r < 6 && idx < 0 && sim.getSnapshot().rerolls > 0; r++) {
      expect(sim.issueCommand({ type: 'reroll_reward' })).toBe(true);
      idx = sim.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
    }
    if (idx >= 0) {
      return { sim, choiceIndex: idx };
    }
  }
  throw new Error(`Failed to roll Endless Pact ${targetPact} at Wave 35 across 4 seeds`);
}

function advanceEndlessBossWavesAndPick(
  sim: RunelineSim,
  targetPact: EndlessPactId,
  fromWave: number,
  toBossWave: number,
): boolean {
  for (let w = fromWave; w <= toBossWave; w++) {
    if (sim.getSnapshot().phase === 'reward') {
      sim.issueCommand({ type: 'skip_reward' });
    }
    if (!sim.issueCommand({ type: 'start_wave' })) return false;
    for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      decideAndCastUlt(sim, 'smart_ult');
    }
  }
  if (sim.getSnapshot().phase !== 'reward') return false;
  let idx = sim.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
  for (let r = 0; r < 6 && idx < 0 && sim.getSnapshot().rerolls > 0; r++) {
    if (!sim.issueCommand({ type: 'reroll_reward' })) break;
    idx = sim.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
  }
  if (idx < 0) return false;
  return sim.issueCommand({ type: 'pick_reward', choiceIndex: idx });
}

describe('Block 2A: 3 New Endless Pacts + 2 New Weekly Mutators + Full Codex/UI/Wire Integration', () => {
  it('verifies registry ordering (5->8+ pacts, 6->8+ mutators preserving legacy indices)', () => {
    expect(ALL_ENDLESS_PACT_IDS.length).toBeGreaterThanOrEqual(8);
    expect(ALL_ENDLESS_PACT_IDS.slice(0, 8)).toEqual([
      'pact_star_ascend',
      'pact_tag_imprint',
      'pact_overdrive_ult',
      'pact_gate_fortify',
      'pact_spirit_reforge',
      'pact_ember_frenzy',
      'pact_frost_shatter',
      'pact_terrain_resonance',
    ]);
    expect(ALL_WEEKLY_MUTATOR_IDS.length).toBeGreaterThanOrEqual(8);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(0, 8)).toEqual([
      'mut_turbo_energy',
      'mut_glass_cannon',
      'mut_choke_mastery',
      'mut_overclock_boss',
      'mut_rich_reroll',
      'mut_horde_surge',
      'mut_resonance_surge',
      'mut_iron_vanguard',
    ]);
    for (const id of ALL_ENDLESS_PACT_IDS) {
      expect(ENDLESS_PACT_DEFS[id].name.length).toBeGreaterThan(1);
      expect(ENDLESS_PACT_DEFS[id].headline.length).toBeGreaterThan(6);
      expect(ENDLESS_PACT_DEFS[id].subline.length).toBeGreaterThan(6);
    }
    for (const id of ALL_WEEKLY_MUTATOR_IDS) {
      expect(WEEKLY_MUTATOR_DEFS[id].shortTag.length).toBeGreaterThan(4);
      expect(WEEKLY_MUTATOR_DEFS[id].desc.length).toBeGreaterThan(8);
      expect(WEEKLY_MUTATOR_DEFS[id].counterHint.length).toBeGreaterThan(8);
    }
  });

  it('enforces pact_ember_frenzy (-3 maxBaseHp min-5 clamp, +14% crit, +35% burn/vuln duration) with bit-exact replay', () => {
    // Compare picking pact_ember_frenzy vs skip_reward on identical Wave 36 start
    const picked = reachWave36PactOffer('pact_ember_frenzy');
    const control = reachWave36PactOffer('pact_ember_frenzy');
    const beforeMax = picked.sim.getSnapshot().maxBaseHp;
    expect(beforeMax).toBe(20);

    expect(picked.sim.issueCommand({ type: 'pick_reward', choiceIndex: picked.choiceIndex })).toBe(true);
    expect(control.sim.issueCommand({ type: 'skip_reward' })).toBe(true);

    const afterPick = picked.sim.getSnapshot();
    expect(afterPick.maxBaseHp).toBe(17);
    expect(afterPick.baseHp).toBeLessThanOrEqual(17);
    expect(afterPick.endlessPacts).toContain('pact_ember_frenzy');

    expect(picked.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(control.sim.issueCommand({ type: 'start_wave' })).toBe(true);

    // Measure burn duration, vuln duration (from linyan/moyu ults), and crit count over 15s of W36
    let maxBurnPick = 0;
    let maxBurnCtrl = 0;
    let maxVulnPick = 0;
    let maxVulnCtrl = 0;
    let critsPick = 0;
    let critsCtrl = 0;
    for (let t = 0; t < TICK_RATE * 15; t++) {
      picked.sim.step(1);
      control.sim.step(1);
      if (t % 6 === 0) {
        decideAndCastUlt(picked.sim, 'smart_ult');
        decideAndCastUlt(control.sim, 'smart_ult');
      }
      for (const e of picked.sim.drainEvents()) {
        if (e.type === 'damage' && e.isCrit) critsPick += 1;
      }
      for (const e of control.sim.drainEvents()) {
        if (e.type === 'damage' && e.isCrit) critsCtrl += 1;
      }
      for (const en of picked.sim.getSnapshot().enemies) {
        if (en.burnTimer > maxBurnPick) maxBurnPick = en.burnTimer;
        if (en.vulnTimer > maxVulnPick) maxVulnPick = en.vulnTimer;
      }
      for (const en of control.sim.getSnapshot().enemies) {
        if (en.burnTimer > maxBurnCtrl) maxBurnCtrl = en.burnTimer;
        if (en.vulnTimer > maxVulnCtrl) maxVulnCtrl = en.vulnTimer;
      }
    }
    expect(maxBurnCtrl).toBeGreaterThan(0);
    expect(maxBurnPick).toBeCloseTo(maxBurnCtrl * 1.35, 1);
    expect(maxVulnCtrl).toBeGreaterThan(0);
    expect(maxVulnPick).toBeGreaterThan(maxVulnCtrl * 1.25);
    expect(critsPick).toBeGreaterThan(critsCtrl);

    // Verify min-5 maxBaseHp clamp using mut_glass_cannon (starts at 10 -> 7 -> 5 on 2 stacks)
    const glassPick = reachWave36PactOffer(
      'pact_ember_frenzy',
      {
        weeklyMutators: ['mut_glass_cannon', 'mut_choke_mastery'],
        starterRunes: [
          'rune_scroll_reroll',
          'rune_blood_pact',
          'rune_wave_charge',
          'rune_spring_surge',
          'rune_perfect_echo',
          'rune_pierce_stone',
          'rune_highland_crown',
          'rune_ult_power',
          'rune_keen_blade',
        ],
      },
      94101,
    );
    expect(glassPick.sim.getSnapshot().maxBaseHp).toBe(10);
    expect(glassPick.sim.issueCommand({ type: 'pick_reward', choiceIndex: glassPick.choiceIndex })).toBe(true);
    expect(glassPick.sim.getSnapshot().maxBaseHp).toBe(7);
    expect(glassPick.sim.getSnapshot().baseHp).toBeLessThanOrEqual(7);
    const pickedSecond = advanceEndlessBossWavesAndPick(glassPick.sim, 'pact_ember_frenzy', 36, 40);
    expect(pickedSecond).toBe(true);
    expect(glassPick.sim.getSnapshot().maxBaseHp).toBe(5);
    expect(glassPick.sim.getSnapshot().baseHp).toBeLessThanOrEqual(5);

    const hash = picked.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(picked.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  }, 20_000);

  it('enforces pact_frost_shatter (+25% dmg vs controlled/armor-broken, +35% boss interrupt refund, +10 endless armor) with bit-exact replay', () => {
    const picked = reachWave36PactOffer('pact_frost_shatter', {
      weeklyMutators: [],
      bonusTagCounts: { 锋: 1, 霜: 2, 焰: 4, 盾: 4, 星: 4 }, // keep 锋<4 & 霜<6 so jinge basic hit has zero armor-ignore/flat-bonus confounding
    });
    const control = reachWave36PactOffer('pact_frost_shatter', {
      weeklyMutators: [],
      bonusTagCounts: { 锋: 1, 霜: 2, 焰: 4, 盾: 4, 星: 4 },
    });
    expect(picked.sim.issueCommand({ type: 'pick_reward', choiceIndex: picked.choiceIndex })).toBe(true);
    expect(control.sim.issueCommand({ type: 'skip_reward' })).toBe(true);

    expect(picked.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(control.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    picked.sim.step(TICK_RATE * 2);
    control.sim.step(TICK_RATE * 2);

    const pEnemy = picked.sim.getSnapshot().enemies[0]!;
    const cEnemy = control.sim.getSnapshot().enemies[0]!;
    expect(pEnemy.armor).toBe(cEnemy.armor + 10);

    // Measure controlled/armor-broken +25% raw damage boost directly on Wave 36 (armor-normalized to factor out +10 armor trade-off)
    const measureControlledRawHit = (sim: RunelineSim): number => {
      const linyan = sim.getSnapshot().heroes.find((h) => h.id === 'linyan');
      if (linyan && linyan.energy >= linyan.maxEnergy) {
        sim.issueCommand({ type: 'cast_ult', slotIndex: linyan.slotIndex });
        sim.drainEvents();
      }
      const samples: number[] = [];
      for (let t = 0; t < TICK_RATE * 10 && sim.getSnapshot().phase === 'wave' && samples.length < 5; t++) {
        const pre = sim.getSnapshot();
        const controlledMap = new Map(
          pre.enemies
            .filter(
              (e) =>
                e.hp > e.maxHp * 0.5 &&
                e.dangerRatio < 0.7 &&
                e.armorBreakTimer === 0 &&
                (e.slowTimer > 0 || e.freezeTimer > 0),
            )
            .map((e) => [e.id, e]),
        );
        sim.step(1);
        const post = sim.getSnapshot();
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'xingren') {
            if (ev.isCrit || !controlledMap.has(ev.enemyId)) continue;
            const target = controlledMap.get(ev.enemyId)!;
            const postTarget = post.enemies.find((e) => e.id === ev.enemyId);
            // Skip ticks where armor-break/shred/burn/vuln mutated mid-tick before xingren's projectile landed
            if (
              !postTarget ||
              postTarget.effectiveArmor !== target.effectiveArmor ||
              postTarget.armorBreakTimer !== target.armorBreakTimer ||
              (postTarget.burnTimer > 0) !== (target.burnTimer > 0) ||
              postTarget.vulnRatio !== target.vulnRatio
            ) {
              continue;
            }
            const totalPen = Math.min(
              1,
              pre.synergyBonuses.armorPenetration + pre.runeBonuses.armorPenetration,
            );
            const effArmor = target.effectiveArmor * (1 - totalPen);
            const dynVuln =
              target.vulnRatio + (target.freezeTimer > 0 ? pre.synergyBonuses.frozenExtraVuln : 0);
            const burningBonus = target.burnTimer > 0 ? pre.synergyBonuses.vsBurningDamageMult : 1.0;
            const armoredBonus =
              ENEMY_DEFS[target.type].armor > 0 ? pre.runeBonuses.vsArmoredDamageMult : 1.0;
            samples.push(
              ((ev.amount / ((1 + dynVuln) * burningBonus * armoredBonus)) * (100 + effArmor)) / 100,
            );
          }
        }
      }
      // Minimum across 3 non-crit hits cleanly isolates a standard basic attack (never 3rd-arrow or 锋(4) 4th-hit)
      return samples.length > 0 ? Math.min(...samples) : 0;
    };
    const pickControlledRaw = measureControlledRawHit(picked.sim);
    const ctrlControlledRaw = measureControlledRawHit(control.sim);
    expect(pickControlledRaw).toBeGreaterThan(0);
    expect(ctrlControlledRaw).toBeGreaterThan(0);
    expect(pickControlledRaw / ctrlControlledRaw).toBeCloseTo(1.25, 2);

    // Advance to Wave 40 Boss to verify +35% boss interrupt energy refund directly!
    for (let w = 36; w <= 39; w++) {
      for (let t = 0; t < TICK_RATE * 160 && picked.sim.getSnapshot().phase === 'wave'; t += 6) {
        picked.sim.step(6);
        picked.sim.drainEvents();
        decideAndCastUlt(picked.sim, 'smart_ult');
      }
      if (picked.sim.getSnapshot().phase === 'reward') picked.sim.issueCommand({ type: 'skip_reward' });
      expect(picked.sim.issueCommand({ type: 'start_wave' })).toBe(true);

      for (let t = 0; t < TICK_RATE * 160 && control.sim.getSnapshot().phase === 'wave'; t += 6) {
        control.sim.step(6);
        control.sim.drainEvents();
        decideAndCastUlt(control.sim, 'smart_ult');
      }
      if (control.sim.getSnapshot().phase === 'reward') control.sim.issueCommand({ type: 'skip_reward' });
      expect(control.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    }

    // Now on Wave 40 Boss: spend one hero's ult ONCE at wave start so it recharges near 100 energy (low overcharge)
    // right when Boss telegraphs, exposing the full +35% pact_frost_shatter interrupt refund!
    const measureBossInterruptAndControlledHit = (
      sim: RunelineSim,
    ): { interruptRefund: number; previewRefund: number; postEnergy: number } => {
      let interruptRefund = 0;
      let previewRefund = 0;
      let postEnergy = 0;
      let drainedOnce = false;
      for (let t = 0; t < TICK_RATE * 45 && sim.getSnapshot().phase === 'wave'; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        const xuanpan = snap.heroes.find((h) => h.id === 'xuanpan');
        if (!drainedOnce && xuanpan && xuanpan.energy >= xuanpan.maxEnergy) {
          if (sim.issueCommand({ type: 'cast_ult', slotIndex: xuanpan.slotIndex })) {
            sim.drainEvents();
            const moyu = sim.getSnapshot().heroes.find((h) => h.id === 'moyu');
            if (moyu && moyu.energy >= moyu.maxEnergy) {
              sim.issueCommand({ type: 'cast_ult', slotIndex: moyu.slotIndex });
              sim.drainEvents();
            }
            drainedOnce = true;
          }
        }
        // Prevent jinge from camping above +6 overcharge before Boss telegraphs, so a fresh ~100-energy interrupter exposes the full +35% refund
        if (boss && boss.bossTelegraphTimer === 0) {
          const overchargedLead = snap.heroes.find(
            (h) => h.id === 'jinge' && h.energy >= h.maxEnergy + 6,
          );
          if (overchargedLead) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: overchargedLead.slotIndex });
            sim.drainEvents();
            continue;
          }
        }
        if (boss && boss.bossTelegraphTimer > 0 && interruptRefund === 0) {
          // Exclude chizhu (delayed) and xingren/chiwei (innate refund) so base interrupt refund is cleanly 20 vs 55!
          const candidates = snap.heroes
            .filter(
              (h) =>
                h.energy >= h.maxEnergy &&
                h.id !== 'chizhu' &&
                h.id !== 'xingren' &&
                h.id !== 'chiwei' &&
                sim.previewUlt(h.slotIndex)?.willInterruptBoss === true,
            )
            .sort((a, b) => a.energy - b.energy);
          const ready =
            candidates.find((h) => h.energy <= h.maxEnergy + 9) ??
            (boss.bossTelegraphTimer <= 0.2 ? candidates[0] : undefined);
          if (ready) {
            const p = sim.previewUlt(ready.slotIndex);
            if (p && p.willInterruptBoss) {
              previewRefund = p.refundEnergy;
              expect(sim.issueCommand({ type: 'cast_ult', slotIndex: ready.slotIndex })).toBe(true);
              const castEvs = sim.drainEvents();
              const imp = castEvs.find((e) => e.type === 'ult_impact' && e.heroId === ready.id);
              if (imp && imp.type === 'ult_impact') {
                interruptRefund = imp.energyRefund;
                postEnergy = sim.getSnapshot().slots[ready.slotIndex]!.energy;
              }
            }
          }
        }
        if (interruptRefund > 0) break;
      }
      return { interruptRefund, previewRefund, postEnergy };
    };

    const pickRes = measureBossInterruptAndControlledHit(picked.sim);
    const ctrlRes = measureBossInterruptAndControlledHit(control.sim);
    expect(pickRes.interruptRefund).toBeGreaterThanOrEqual(ctrlRes.interruptRefund + 25);
    expect(pickRes.previewRefund).toBeCloseTo(pickRes.interruptRefund, 1);
    expect(pickRes.postEnergy).toBeLessThanOrEqual(75);

    const hash = picked.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(picked.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  }, 25_000);

  it('enforces pact_terrain_resonance (+15% atkSpeed, +50% terrain bonus stacking with mut_choke_mastery, +10% endless HP) with bit-exact replay', () => {
    // Pure terrain bonus helper math verification (normal, +1 stack, +mut_choke_mastery, +both)
    expect(getTerrainBonus('highland', [], 0.5).rangeMult).toBeCloseTo(1.375, 5);
    expect(getTerrainBonus('choke', [], 0.5).aoeDamageMult).toBeCloseTo(1.375, 5);
    expect(getTerrainBonus('spring', [], 0.5).energyRateMult).toBeCloseTo(1.45, 5);
    expect(getTerrainBonus('highland', ['mut_choke_mastery'], 0.5).rangeMult).toBeCloseTo(1.625, 5);
    expect(getTerrainBonus('choke', ['mut_choke_mastery'], 0.5).aoeDamageMult).toBeCloseTo(1.625, 5);
    expect(getTerrainBonus('spring', ['mut_choke_mastery'], 0.5).energyRateMult).toBeCloseTo(1.75, 5);
    expect(
      computeProjectedHeroRange('jinge', 'highland', undefined, ['mut_choke_mastery'], 0.5),
    ).toBeCloseTo(HERO_DEFS.jinge.range * 1.625, 3);

    const picked = reachWave36PactOffer('pact_terrain_resonance');
    const control = reachWave36PactOffer('pact_terrain_resonance');

    const beforeHighland = picked.sim.getSnapshot().heroes.find((h) => h.terrain === 'highland')!;
    expect(beforeHighland).toBeDefined();
    expect(picked.sim.issueCommand({ type: 'pick_reward', choiceIndex: picked.choiceIndex })).toBe(true);
    expect(control.sim.issueCommand({ type: 'skip_reward' })).toBe(true);

    // Deployed highland hero range expands immediately upon picking pact_terrain_resonance
    const afterHighland = picked.sim.getSnapshot().heroes.find((h) => h.slotIndex === beforeHighland.slotIndex)!;
    expect(afterHighland.effectiveRange).toBeGreaterThan(beforeHighland.effectiveRange + 20);

    expect(picked.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(control.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    picked.sim.step(TICK_RATE * 2);
    control.sim.step(TICK_RATE * 2);

    // Endless enemy maxHp increases by +10%
    const pEnemy = picked.sim.getSnapshot().enemies[0]!;
    const cEnemy = control.sim.getSnapshot().enemies[0]!;
    expect(pEnemy.maxHp).toBeCloseTo(Math.round(cEnemy.maxHp * 1.1), -1);

    // Measure spring energy gain and attack speed (+15%) over 4s
    const springSlot = picked.sim.getSnapshot().heroes.find((h) => h.terrain === 'spring')!.slotIndex;
    const pEnergyStart = picked.sim.getSnapshot().slots[springSlot]!.energy;
    const cEnergyStart = control.sim.getSnapshot().slots[springSlot]!.energy;
    let pAttacks = 0;
    let cAttacks = 0;
    for (let t = 0; t < TICK_RATE * 4; t++) {
      picked.sim.step(1);
      control.sim.step(1);
      for (const e of picked.sim.drainEvents()) {
        if (e.type === 'attack') pAttacks += 1;
      }
      for (const e of control.sim.drainEvents()) {
        if (e.type === 'attack') cAttacks += 1;
      }
    }
    const pEnergyEnd = picked.sim.getSnapshot().slots[springSlot]!.energy;
    const cEnergyEnd = control.sim.getSnapshot().slots[springSlot]!.energy;
    expect(pAttacks).toBeGreaterThan(cAttacks);
    expect(pEnergyEnd - pEnergyStart).toBeGreaterThan(cEnergyEnd - cEnergyStart);

    const hash = picked.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(picked.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  }, 20_000);

  it('enforces mut_resonance_surge (perfect/combo +30%, early -20% including chizhu fuse) with bit-exact replay', () => {
    // 1) Zero regression when omitted vs empty array
    const baseZero = new RunelineSim(88101, { waveSet: 'm1_full', enableDraft: false });
    const emptyZero = new RunelineSim(88101, {
      waveSet: 'm1_full',
      enableDraft: false,
      weeklyMutators: [],
    });
    expect(baseZero.getStateHash()).toBe(emptyZero.getStateHash());

    // 2) Early chizhu 0.25s delayed detonation (-20% damage): clear Wave 1 so chizhu enters Wave 2 ready for an early cast
    const mkEarlyPair = (muts: readonly WeeklyMutatorId[]) => {
      const s = new RunelineSim(88201, {
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'chizhu'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: muts,
      });
      s.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 60 && s.getSnapshot().phase === 'wave'; t++) {
        s.step(1);
        s.drainEvents();
      }
      expect(s.getSnapshot().phase).toBe('prep');
      expect(s.issueCommand({ type: 'start_wave' })).toBe(true);
      return s;
    };
    const earlyCtrl = mkEarlyPair([]);
    const earlySurge = mkEarlyPair(['mut_resonance_surge']);

    const measureChizhuEarly = (sim: RunelineSim): { previewMult: number; impactDmg: number } => {
      let previewMult = 0;
      let impactDmg = 0;
      for (let t = 0; t < TICK_RATE * 10; t++) {
        sim.step(1);
        sim.drainEvents();
        const ch = sim.getSnapshot().slots[1]!;
        if (ch.energy >= ch.maxEnergy && previewMult === 0) {
          const p = sim.previewUlt(1);
          if (p && p.grade === 'early') {
            previewMult = p.damageMult;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
            for (let k = 0; k < 20; k++) {
              sim.step(1);
              for (const ev of sim.drainEvents()) {
                if (ev.type === 'damage' && ev.source === 'ult' && ev.heroId === 'chizhu') {
                  impactDmg += ev.amount;
                }
              }
            }
            break;
          }
        }
      }
      return { previewMult, impactDmg };
    };
    const chCtrl = measureChizhuEarly(earlyCtrl);
    const chSurge = measureChizhuEarly(earlySurge);
    expect(chCtrl.previewMult).toBeCloseTo(0.45, 3);
    expect(chSurge.previewMult).toBeCloseTo(0.45 * 0.8, 3);
    expect(chSurge.impactDmg).toBeCloseTo(chCtrl.impactDmg * 0.8, 0);

    // 3) Perfect ult (+30%) & combo 'good' ult (+30%)
    const mkPerfectPair = (muts: readonly WeeklyMutatorId[]) =>
      new RunelineSim(88205, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'linyan', 'xingren'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: muts,
      });
    const perfCtrl = mkPerfectPair([]);
    const perfSurge = mkPerfectPair(['mut_resonance_surge']);
    perfCtrl.issueCommand({ type: 'start_wave' });
    perfSurge.issueCommand({ type: 'start_wave' });

    const measurePerfectXingren = (sim: RunelineSim): { previewMult: number; dmg: number } => {
      for (let t = 0; t < TICK_RATE * 30; t++) {
        sim.step(1);
        sim.drainEvents();
        const xing = sim.getSnapshot().slots[2]!;
        if (xing.energy >= xing.maxEnergy) {
          const p = sim.previewUlt(2);
          if (p && p.grade === 'perfect') {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
            let dmg = 0;
            for (const ev of sim.drainEvents()) {
              if (ev.type === 'damage' && ev.source === 'ult' && ev.heroId === 'xingren') {
                dmg += ev.amount;
              }
            }
            return { previewMult: p.damageMult, dmg };
          }
        }
      }
      return { previewMult: 0, dmg: 0 };
    };
    const pCtrl = measurePerfectXingren(perfCtrl);
    const pSurge = measurePerfectXingren(perfSurge);
    expect(pCtrl.previewMult).toBeGreaterThanOrEqual(1.5);
    expect(pSurge.previewMult).toBeCloseTo(pCtrl.previewMult * 1.3, 3);
    expect(pSurge.dmg).toBeCloseTo(pCtrl.dmg * 1.3, 0);

    // 4) Combo 'good' ult & Normal 2.2s normalComboPayoffCooldown gating:
    //    On Wave 5 lone Boss (2★ jinge clears escorts), linyan plants ultSetupTimer on the Boss ->
    //    shuangxing (isControlUlt, hitCount=1) is strictly grade='good' with comboCount=1 -> +30% (1.3x)!
    //    Then xingren (non-control burst) cashes in Boss combo 'perfect', setting normalComboPayoffCooldown=2.2s ->
    //    shuangxing preview immediately drops to comboCount=0 & 1.0x (no silent +30% bypass)!
    const mkGoodCombo = (muts: readonly WeeklyMutatorId[]) => {
      const s = new RunelineSim(88211, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'jinge', 'jinge', 'linyan', 'shuangxing', 'xingren'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
        weeklyMutators: muts,
      });
      s.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
      s.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
      s.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 7 });
      s.issueCommand({ type: 'start_wave' });
      return s;
    };
    const gcCtrl = mkGoodCombo([]);
    const gcSurge = mkGoodCombo(['mut_resonance_surge']);
    let checkedGoodCombo = false;
    let checkedCooldownNoBonus = false;
    for (let t = 0; t < TICK_RATE * 55; t++) {
      gcCtrl.step(1);
      gcSurge.step(1);
      gcCtrl.drainEvents();
      gcSurge.drainEvents();
      const snap = gcCtrl.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const ly = snap.slots[5]!;
      const sx = snap.slots[6]!;
      const xr = snap.slots[7]!;
      if (
        boss &&
        snap.enemies.length === 1 &&
        !snap.anyBossTelegraph &&
        boss.dangerRatio >= 0.42 &&
        ly.energy >= ly.maxEnergy &&
        sx.energy >= sx.maxEnergy &&
        xr.energy >= xr.maxEnergy
      ) {
        expect(gcCtrl.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        expect(gcSurge.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);

        const sxCtrl = gcCtrl.previewUlt(6)!;
        const sxSurge = gcSurge.previewUlt(6)!;
        expect(sxCtrl.grade).toBe('good');
        expect(sxSurge.grade).toBe('good');
        expect(sxCtrl.comboCount).toBe(1);
        expect(sxSurge.comboCount).toBe(1);
        expect(sxCtrl.damageMult).toBeCloseTo(1.0, 3);
        expect(sxSurge.damageMult).toBeCloseTo(1.3, 3);
        checkedGoodCombo = true;

        // Now xingren cashes in Boss combo 'perfect' -> sets Normal 2.2s normalComboPayoffCooldown!
        const xrSurgePre = gcSurge.previewUlt(7)!;
        expect(xrSurgePre.grade).toBe('perfect');
        expect(gcSurge.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);

        // Immediately re-preview shuangxing on the still-alive lone Boss: visibleComboCount === 0 -> NO +30% bypass!
        const sxAfterCd = gcSurge.previewUlt(6)!;
        expect(sxAfterCd.grade).toBe('good');
        expect(sxAfterCd.comboCount).toBe(0);
        expect(sxAfterCd.damageMult).toBeCloseTo(1.0, 3);
        checkedCooldownNoBonus = true;
        break;
      }
    }
    expect(checkedGoodCombo).toBe(true);
    expect(checkedCooldownNoBonus).toBe(true);

    const hash = perfSurge.getStateHash();
    const ver = RunelineSim.verifyReplay(perfSurge.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('enforces mut_iron_vanguard (+3 opening shield, 2x waveStart/maxGateShield, +25% non-summon enemy shield, glass_cannon interaction) with bit-exact replay', () => {
    // 1) Opening +3 gateShield preserved into Wave 1 even without 盾 synergy
    const soloIron = new RunelineSim(88301, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu'],
      weeklyMutators: ['mut_iron_vanguard'],
    });
    expect(soloIron.getSnapshot().gateShield).toBe(3);
    expect(soloIron.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(soloIron.getSnapshot().gateShield).toBe(3);

    // 2) Doubles waveStartShield & maxGateShield with 盾(4) (waveStart 3->6, cap 6->12)
    const shieldBase = new RunelineSim(88302, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'xuanpan', 'bingzhang', 'luodun'],
    });
    const shieldIron = new RunelineSim(88302, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'xuanpan', 'bingzhang', 'luodun'],
      weeklyMutators: ['mut_iron_vanguard'],
    });
    const shieldBoth = new RunelineSim(88302, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'xuanpan', 'bingzhang', 'luodun'],
      weeklyMutators: ['mut_glass_cannon', 'mut_iron_vanguard'],
    });

    expect(shieldIron.getSnapshot().gateShield).toBe(3);
    expect(shieldBoth.getSnapshot().gateShield).toBe(3);
    shieldBase.issueCommand({ type: 'start_wave' });
    shieldIron.issueCommand({ type: 'start_wave' });
    shieldBoth.issueCommand({ type: 'start_wave' });
    // 盾(4) waveStartShield=3: base=3, iron=6, iron+glass=floor((3*2)/2)=3
    expect(shieldBase.getSnapshot().gateShield).toBe(3);
    expect(shieldIron.getSnapshot().gateShield).toBe(6);
    expect(shieldBoth.getSnapshot().gateShield).toBe(3);

    // Non-summon enemies spawn with +25% maxHp shield
    shieldBase.step(TICK_RATE * 2);
    shieldIron.step(TICK_RATE * 2);
    const runnerBase = shieldBase.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const runnerIron = shieldIron.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    expect(runnerBase.maxShield).toBe(0);
    expect(runnerIron.maxShield).toBe(Math.round(runnerIron.maxHp * 0.25));

    // Summons MUST NOT get the +25% iron_vanguard shield (Wave 10 Boss summons ink_runner with isSummon=true)
    const w10Iron = new RunelineSim(88309, {
      waveSet: 'm1_full',
      startWave: 10,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_iron_vanguard'],
    });
    w10Iron.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    w10Iron.issueCommand({ type: 'start_wave' });
    let checkedSummonNoShield = false;
    for (let t = 0; t < TICK_RATE * 30 && !checkedSummonNoShield; t++) {
      w10Iron.step(1);
      const evs = w10Iron.drainEvents();
      if (evs.some((e) => e.type === 'boss_skill' && e.enemyType === 'boss_w10_mistqueen')) {
        const summons = w10Iron.getSnapshot().enemies.filter((e) => e.type === 'ink_runner');
        expect(summons.length).toBeGreaterThanOrEqual(4);
        expect(summons[0]!.maxShield).toBe(0);
        checkedSummonNoShield = true;
      }
    }
    expect(checkedSummonNoShield).toBe(true);

    const hash = shieldIron.getStateHash();
    const ver = RunelineSim.verifyReplay(shieldIron.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('round-trips indices 6 & 7 mutators bit-exact through 3-part RLC- custom codes and RL2- v3 replay codes', () => {
    // 1) Legacy 2-part RLC- code for indices 0..5 remains 2-part
    const legacyCfg = {
      seed: 123456,
      mapId: 'qingya_trail' as const,
      difficulty: 'normal' as const,
      mutators: ['mut_turbo_energy', 'mut_horde_surge'] as readonly WeeklyMutatorId[],
    };
    const legacyCode = encodeCustomChallengeCode(legacyCfg);
    expect(legacyCode.split('-')).toHaveLength(3); // RLC-<flags>-<seed> (2 payload parts)
    const decLegacy = decodeCustomChallengeCode(legacyCode);
    expect(decLegacy.ok).toBe(true);
    if (decLegacy.ok) expect(decLegacy.config).toEqual(legacyCfg);

    // 2) New mutators (indices 6 & 7) emit 3-part extended RLC- code and round-trip bit-exact
    const extCfg = {
      seed: 9876543,
      mapId: 'ink_spiral' as const,
      difficulty: 'ink_tribulation' as const,
      mutators: ['mut_resonance_surge', 'mut_iron_vanguard'] as readonly WeeklyMutatorId[],
    };
    const extCode = encodeCustomChallengeCode(extCfg);
    expect(extCode.split('-')).toHaveLength(4); // RLC-<meta>-<mut>-<seed> (3 payload parts)
    const decExt = decodeCustomChallengeCode(extCode);
    expect(decExt.ok).toBe(true);
    if (decExt.ok) expect(decExt.config).toEqual(extCfg);

    // 3) RL2- v3 replay share code round-trips bit-exact with both new mutators
    const sim = new RunelineSim(extCfg.seed, {
      waveSet: 'm1_full',
      mapId: extCfg.mapId,
      difficulty: extCfg.difficulty,
      weeklyMutators: extCfg.mutators,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'xuanpan', 'chizhu'],
    });
    sim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 8; t += 6) {
      sim.step(6);
      sim.drainEvents();
      decideAndCastUlt(sim, 'smart_ult');
    }
    const hash = sim.getStateHash();
    const shareCode = encodeReplayShareCode(sim.exportReplay(), hash);
    expect(shareCode.startsWith('RL2-')).toBe(true);
    const verified = parseAndVerifyReplayJson(shareCode);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.stateHash).toBe(hash);
  });

  it('wires all 8 pacts cleanly through Codex, RewardPreview, and Headless Bot scoring', () => {
    const store = new MetaProgressStore(null);
    const summary = getCodexProgressSummary(store.getData());
    expect(summary.pacts.total).toBe(ALL_ENDLESS_PACT_IDS.length);
    expect(summary.totalItems).toBe(
      summary.heroes.total + summary.runes.total + summary.enemies.total + summary.pacts.total,
    );

    const pactEntries = getPactCodexEntries(store.getData());
    expect(pactEntries).toHaveLength(ALL_ENDLESS_PACT_IDS.length);
    for (const id of ALL_ENDLESS_PACT_IDS) {
      expect(PACT_CODEX_META[id].unlockHint.length).toBeGreaterThan(4);
      expect(PACT_CODEX_META[id].bestFor.length).toBeGreaterThan(8);
    }

    // Build a realistic snapshot to test computeRewardImpact, pickRecommendedRewardIndex, and scoreRewardChoice
    const sim = new RunelineSim(55101, {
      waveSet: 'm1_full',
      startWave: 30,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'chizhu', 'xingren', 'xuanpan', 'luodun'],
    });
    const snap = sim.getSnapshot();
    const newPactChoices: RewardChoice[] = (
      ['pact_ember_frenzy', 'pact_frost_shatter', 'pact_terrain_resonance'] as const
    ).map((pactId, index) => ({
      index,
      kind: 'pact',
      pactId,
      title: ENDLESS_PACT_DEFS[pactId].name,
      badge: '无尽奇策',
      color: ENDLESS_PACT_DEFS[pactId].color,
      headline: ENDLESS_PACT_DEFS[pactId].headline,
      subline: ENDLESS_PACT_DEFS[pactId].subline,
      willStarUp: null,
      synergyDeltas: [],
    }));

    for (const choice of newPactChoices) {
      const impact = computeRewardImpact(choice, snap);
      expect(impact.text.length).toBeGreaterThan(8);
      for (const arch of Object.values(BUILD_ARCHETYPES)) {
        const sc = scoreRewardChoice(choice, arch, snap);
        expect(Number.isFinite(sc)).toBe(true);
        expect(sc).toBeGreaterThan(0);
      }
    }

    // Verify pickRecommendedRewardIndex returns valid index or null (and warns on low maxBaseHp for ember_frenzy)
    const recIdx = pickRecommendedRewardIndex(newPactChoices, snap);
    expect(recIdx === null || (recIdx >= 0 && recIdx < newPactChoices.length)).toBe(true);
    const lowHpSnap = { ...snap, baseHp: 6, maxBaseHp: 8 };
    expect(computeRewardImpact(newPactChoices[0]!, lowHpSnap).tone).toBe('warn');

    // Sanity check rune registry preserves legacy 40+ runes
    expect(Object.keys(RUNE_DEFS).length).toBeGreaterThanOrEqual(40);
  });
});
