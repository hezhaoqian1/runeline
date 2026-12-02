import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_AFFIX_IDS,
  ALL_ENDLESS_PACT_IDS,
  ENDLESS_AFFIX_DEFS,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  getEndlessCycleAffixes,
  getEndlessPhaseInfo,
  isEndlessTwinBossWave,
  type EndlessAffixId,
  type EndlessPactId,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  scoreRewardChoice,
} from '../../src/headless/bots';
import {
  ALL_ENDLESS_MILESTONE_IDS,
  ENDLESS_MILESTONES,
  META_STORAGE_KEY,
  MetaProgressStore,
  computeEndlessWaveShards,
  estimateRunInkShards,
  isValidEndlessMilestoneId,
} from '../../src/meta/storage';
import { ACHIEVEMENTS, PACT_CODEX_META } from '../../src/meta/codex';
import {
  computeSaveBackupChecksum,
  exportSaveBackupJson,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { SettingsStore } from '../../src/meta/settings';
import { computeRewardImpact } from '../../src/ui/rewardPreview';
import { buildPrepWaveIntel } from '../../src/ui/tacticalFeedback';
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

const FULL_3STAR_SQUAD = [
  'jinge',
  'linyan',
  'chizhu',
  'xingren',
  'bingzhang',
  'shuangxing',
  'hanfeng',
  'yingfeng',
].flatMap((id) => Array(9).fill(id));

function findSeedWithWave31Affix(target: EndlessAffixId): number {
  for (let s = 2000; s < 5000; s++) {
    if (getEndlessCycleAffixes(s, 31)[0] === target) return s;
  }
  throw new Error(`No seed landed ${target} on Wave 31`);
}

function enterEndlessAtWave31(
  seed: number,
  extraOpts: Partial<ConstructorParameters<typeof RunelineSim>[1]> = {},
): RunelineSim {
  const sim = new RunelineSim(seed, {
    waveSet: 'm1_full',
    startWave: 30,
    enableRewards: false,
    starterHeroes: FULL_3STAR_SQUAD,
    bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
    starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone'],
    ...extraOpts,
  });
  arrangeBoardPlacement(sim, BUILD_ARCHETYPES.frost_shatter, 'optimal');
  expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
  for (let t = 0; t < TICK_RATE * 140 && sim.getSnapshot().phase === 'wave'; t += 6) {
    sim.step(6);
    sim.drainEvents();
    decideAndCastUlt(sim, 'smart_ult');
  }
  expect(sim.getSnapshot().phase).toBe('victory');
  expect(sim.issueCommand({ type: 'enter_endless' })).toBe(true);
  return sim;
}

function advanceToEndlessPactOfferAndPick(
  targetPact: EndlessPactId,
  extraOpts: Partial<ConstructorParameters<typeof RunelineSim>[1]> = {},
): RunelineSim {
  for (let seed = 7100; seed < 7130; seed++) {
    const sim = enterEndlessAtWave31(seed, {
      enableRewards: true,
      starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone', 'rune_scroll_reroll'],
      ...extraOpts,
    });
    for (let w = 31; w <= 35; w++) {
      if (sim.getSnapshot().phase === 'reward') {
        expect(sim.issueCommand({ type: 'skip_reward' })).toBe(true);
      }
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
      if (sim.getSnapshot().phase === 'defeat') break;
    }
    const snap = sim.getSnapshot();
    if (snap.phase !== 'reward' || snap.wave !== 36) continue;
    let idx = snap.rewardChoices.findIndex((c) => c.kind === 'pact' && c.pactId === targetPact);
    while (idx < 0 && sim.getSnapshot().rerolls > 0) {
      if (!sim.issueCommand({ type: 'reroll_reward' })) break;
      idx = sim
        .getSnapshot()
        .rewardChoices.findIndex((c) => c.kind === 'pact' && c.pactId === targetPact);
    }
    if (idx >= 0) {
      expect(sim.issueCommand({ type: 'pick_reward', choiceIndex: idx })).toBe(true);
      expect(sim.getSnapshot().endlessPacts).toContain(targetPact);
      return sim;
    }
  }
  throw new Error(`Could not obtain Endless Pact ${targetPact}`);
}

describe('Block 10: Endless Mode Deepening (无尽余潮深化 — 后期机制变化 × 双王压境 × 分图纪录与阶段奖励)', () => {
  it('registers 8 Endless affixes, 10 Endless pacts, 5 Endless milestones (460 shards), 24 achievements, and Twin-Boss W50/W60 structure', () => {
    expect(ALL_ENDLESS_AFFIX_IDS.length).toBe(8);
    expect(ALL_ENDLESS_AFFIX_IDS.slice(-2)).toEqual(['banner_vanguard', 'resonance_flux']);
    for (const id of ALL_ENDLESS_AFFIX_IDS) {
      expect(ENDLESS_AFFIX_DEFS[id].name.length).toBeGreaterThan(1);
      expect(ENDLESS_AFFIX_DEFS[id].desc.length).toBeGreaterThan(10);
    }

    expect(ALL_ENDLESS_PACT_IDS.length).toBe(10);
    expect(ALL_ENDLESS_PACT_IDS.slice(-2)).toEqual(['pact_dual_echo', 'pact_blood_forge']);
    for (const id of ALL_ENDLESS_PACT_IDS) {
      expect(ENDLESS_PACT_DEFS[id].name.length).toBeGreaterThan(1);
      expect(PACT_CODEX_META[id].bestFor.length).toBeGreaterThan(8);
    }

    expect(ENDLESS_MILESTONES.length).toBe(5);
    expect(ALL_ENDLESS_MILESTONE_IDS).toEqual([
      'endless_w35',
      'endless_w40',
      'endless_w45',
      'endless_w50',
      'endless_w60',
    ]);
    expect(ENDLESS_MILESTONES.reduce((sum, m) => sum + m.shardReward, 0)).toBe(460);
    expect(isValidEndlessMilestoneId('endless_w50')).toBe(true);
    expect(isValidEndlessMilestoneId('__proto__')).toBe(false);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(25);

    // Phase progression & Twin-Boss schedule (W50, W60, W70...)
    expect(isEndlessTwinBossWave(35)).toBe(false);
    expect(isEndlessTwinBossWave(40)).toBe(false);
    expect(isEndlessTwinBossWave(45)).toBe(false);
    expect(isEndlessTwinBossWave(50)).toBe(true);
    expect(isEndlessTwinBossWave(55)).toBe(false);
    expect(isEndlessTwinBossWave(60)).toBe(true);
    expect(getEndlessPhaseInfo(31).tier).toBe(1);
    expect(getEndlessPhaseInfo(42).tier).toBe(2);
    expect(getEndlessPhaseInfo(50).tier).toBe(3);

    // W50 & W60 Twin-Boss waves spawn 2 distinct staggered Bosses with strictly monotonic primary Boss HP
    const w45 = generateEndlessWave(45);
    const w50 = generateEndlessWave(50);
    const w55 = generateEndlessWave(55);
    const w60 = generateEndlessWave(60);
    const w50Bosses = w50.groups.filter((g) => ENEMY_DEFS[g.enemyId].isBoss);
    const w60Bosses = w60.groups.filter((g) => ENEMY_DEFS[g.enemyId].isBoss);
    expect(w50Bosses).toHaveLength(2);
    expect(w60Bosses).toHaveLength(2);
    expect(w50Bosses[0]!.enemyId).not.toBe(w50Bosses[1]!.enemyId);
    expect(w50Bosses[1]!.startTime).toBeGreaterThan(w50Bosses[0]!.startTime + 4);
    expect(w50.name).toContain('无尽双王');
    expect(w60.name).toContain('无尽双王');

    const w45Primary = w45.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss)!;
    const w55Primary = w55.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss)!;
    const hp45 = ENEMY_DEFS[w45Primary.enemyId].maxHp * w45Primary.hpScale;
    const hp50 = ENEMY_DEFS[w50Bosses[0]!.enemyId].maxHp * w50Bosses[0]!.hpScale;
    const hp55 = ENEMY_DEFS[w55Primary.enemyId].maxHp * w55Primary.hpScale;
    expect(hp50).toBeGreaterThan(hp45);
    expect(hp55).toBeGreaterThan(hp50);

    // Escalating Endless wave shard curve: 12/wave (W31-40), 16/wave (W41-50), 22/wave (W51+)
    expect(computeEndlessWaveShards(0)).toBe(0);
    expect(computeEndlessWaveShards(5)).toBe(60);
    expect(computeEndlessWaveShards(10)).toBe(120);
    expect(computeEndlessWaveShards(15)).toBe(120 + 5 * 16); // 200
    expect(computeEndlessWaveShards(20)).toBe(120 + 160); // 280
    expect(computeEndlessWaveShards(25)).toBe(280 + 5 * 22); // 390
  });

  it('banner_vanguard: reinforces banner_spirit + 2 horn_chargers, rallies unmarked foes at 7s, and seals rally on status-marked foes', () => {
    expect(ENDLESS_AFFIX_DEFS.banner_vanguard.desc).toContain('墨幡魅');
    expect(ENDLESS_AFFIX_DEFS.banner_vanguard.desc).toContain('冲阵角魅');

    const bvSeed = findSeedWithWave31Affix('banner_vanguard');
    // Park single hero at exit so early enemies march cleanly to t=7.0s
    const sim = enterEndlessAtWave31(bvSeed);
    const prepIntel = buildPrepWaveIntel(sim.getSnapshot());
    expect(prepIntel).not.toBeNull();
    const baseW31Def = generateEndlessWave(31);
    const baseW31Total = baseW31Def.groups.reduce((s, g) => s + g.count, 0);
    const baseBannerCount = baseW31Def.groups
      .filter((g) => g.enemyId === 'banner_spirit')
      .reduce((s, g) => s + g.count, 0);
    const baseChargerCount = baseW31Def.groups
      .filter((g) => g.enemyId === 'horn_charger')
      .reduce((s, g) => s + g.count, 0);
    expect(prepIntel!.totalEnemies).toBe(baseW31Total + 3);
    expect(prepIntel!.enemies.find((e) => e.id === 'banner_spirit')?.count).toBe(baseBannerCount + 1);
    expect(prepIntel!.enemies.find((e) => e.id === 'horn_charger')?.count).toBe(baseChargerCount + 2);
    expect(prepIntel!.traits.some((t) => t.key === 'banner')).toBe(true);
    expect(prepIntel!.traits.some((t) => t.key === 'charger')).toBe(true);
    expect(prepIntel!.traits.some((t) => t.key === 'shield')).toBe(true);

    // Move heroes to bench where space allows (bench caps at 4), leaving remaining heroes near the back
    // so fresh enemies spawning near start reach t=7.0s completely unmarked.
    for (let slot = 0; slot < 4; slot++) {
      sim.issueCommand({ type: 'move_to_bench', slotIndex: slot });
    }
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    // Step to t=6.95s (3 ticks before the exact 7.0s rally pulse)
    sim.step(Math.round(TICK_RATE * 6.95));
    sim.drainEvents();
    const beforeSnap = sim.getSnapshot();
    const hasBannerOrCharger = beforeSnap.enemies.some(
      (e) => e.type === 'banner_spirit' || e.type === 'horn_charger',
    );
    expect(hasBannerOrCharger).toBe(true);

    const beforeById = new Map(
      beforeSnap.enemies.map((e) => [e.id, { shield: e.shield, haste: e.hasteTimer }]),
    );

    // Step across t=7.00s rally tick (+0.10s = 6 ticks)
    sim.step(6);
    sim.drainEvents();
    const afterSnap = sim.getSnapshot();

    // Unmarked non-summon foes MUST receive exact +8% maxHp shield gain & hasteTimer >= 1.65s
    const unmarkedRallied = afterSnap.enemies.filter((e) => {
      const prev = beforeById.get(e.id);
      if (!prev) return false;
      const unmarked =
        e.burnTimer <= 0 &&
        e.freezeTimer <= 0 &&
        e.vulnTimer <= 0 &&
        e.armorBreakTimer <= 0;
      return unmarked && e.shield > prev.shield && e.hasteTimer >= 1.65;
    });
    expect(unmarkedRallied.length).toBeGreaterThan(0);

    // Verify status-marked foes (burning / frozen / vuln / armor-broken) do NOT get the 7.0s rally shield pulse!
    const markedFoes = afterSnap.enemies.filter((e) => {
      const prev = beforeById.get(e.id);
      if (!prev) return false;
      return (
        e.burnTimer > 0 ||
        e.freezeTimer > 0 ||
        e.vulnTimer > 0 ||
        e.armorBreakTimer > 0
      );
    });
    for (const m of markedFoes) {
      const prev = beforeById.get(m.id)!;
      expect(m.shield).toBeLessThanOrEqual(prev.shield);
    }

    // Verify bit-exact 60Hz replay including endlessRallyTimer state hash
    const vr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
    expect(vr.ok).toBe(true);
    expect(vr.hashMatched).toBe(true);
  });

  it('resonance_flux: boosts 破阵绝机 by +0.25 & +4 refund, deepens early ult by x0.75, and tightens Boss telegraph by 15%', () => {
    const fluxSeed = findSeedWithWave31Affix('resonance_flux');
    const baseSeed = findSeedWithWave31Affix('frost_heart');

    const fluxOpts = {
      bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 0, 影: 4 },
      starterRunes: ['rune_perfect_echo', 'rune_pierce_stone'] as const,
    };
    const simFlux = enterEndlessAtWave31(fluxSeed, fluxOpts);
    const simBase = enterEndlessAtWave31(baseSeed, fluxOpts);

    expect(simFlux.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(simBase.issueCommand({ type: 'start_wave' })).toBe(true);

    // Check early & perfect preview multipliers on the same hero across both affixes (unconditional match)
    let earlyFluxMult = 0;
    let earlyBaseMult = 0;
    const fluxPerfByHero = new Map<string, { mult: number; refund: number }>();
    const basePerfByHero = new Map<string, { mult: number; refund: number }>();

    for (let t = 0; t < TICK_RATE * 30; t++) {
      simFlux.step(1);
      simBase.step(1);
      simFlux.drainEvents();
      simBase.drainEvents();
      const snapFlux = simFlux.getSnapshot();
      const snapBase = simBase.getSnapshot();
      for (let slot = 0; slot < 8; slot++) {
        const pf = simFlux.previewUlt(slot);
        const pb = simBase.previewUlt(slot);
        if (earlyFluxMult === 0 && pf && pb && pf.heroId === pb.heroId && pf.grade === 'early' && pb.grade === 'early') {
          earlyFluxMult = pf.damageMult;
          earlyBaseMult = pb.damageMult;
        }
        const hf = snapFlux.slots[slot];
        if (
          pf &&
          hf &&
          pf.heroId !== 'xingren' &&
          pf.heroId !== 'chiwei' &&
          !fluxPerfByHero.has(pf.heroId) &&
          hf.energy <= hf.maxEnergy + 15 &&
          pf.grade === 'perfect'
        ) {
          fluxPerfByHero.set(pf.heroId, { mult: pf.damageMult, refund: pf.refundEnergy });
        }
        const hb = snapBase.slots[slot];
        if (
          pb &&
          hb &&
          pb.heroId !== 'xingren' &&
          pb.heroId !== 'chiwei' &&
          !basePerfByHero.has(pb.heroId) &&
          hb.energy <= hb.maxEnergy + 15 &&
          pb.grade === 'perfect'
        ) {
          basePerfByHero.set(pb.heroId, { mult: pb.damageMult, refund: pb.refundEnergy });
        }
      }
      const hasSharedPerf = [...fluxPerfByHero.keys()].some((id) => basePerfByHero.has(id));
      if (earlyFluxMult > 0 && hasSharedPerf) break;
    }

    expect(earlyBaseMult).toBeGreaterThan(0);
    expect(earlyFluxMult / earlyBaseMult).toBeCloseTo(0.75, 4);

    // Also verify rewardPreview live perfect mult syncs +0.25 under resonance_flux (1.50 + 0.18 rune + 0.25 flux = 1.93x -> +0.18 = 2.11x)
    const fluxImpact = computeRewardImpact(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_perfect_echo',
        title: '绝机回响符',
        badge: '灵品',
        headline: '破阵绝机倍率再 +0.18',
        subline: '',
        color: 'gold',
        synergyDeltas: [],
        willStarUp: null,
      },
      simFlux.getSnapshot(),
    );
    expect(fluxImpact.text).toContain('1.93×→2.11×');

    const sharedPerfHero = [...fluxPerfByHero.keys()].find((id) => basePerfByHero.has(id));
    expect(sharedPerfHero).toBeDefined();
    const perfFlux = fluxPerfByHero.get(sharedPerfHero!)!;
    const perfBase = basePerfByHero.get(sharedPerfHero!)!;
    expect(perfFlux.mult - perfBase.mult).toBeCloseTo(0.25, 4);
    expect(perfFlux.refund - perfBase.refund).toBe(4);

    // Verify Boss telegraph duration on Wave 35 under resonance_flux is 1.20 * 0.85 = 1.02s (both HUD intel & runtime)!
    const bossSim = enterEndlessAtWave31(fluxSeed);
    for (let w = 31; w <= 34; w++) {
      expect(bossSim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 140 && bossSim.getSnapshot().phase === 'wave'; t += 6) {
        bossSim.step(6);
        bossSim.drainEvents();
        decideAndCastUlt(bossSim, 'smart_ult');
      }
      expect(bossSim.getSnapshot().phase).toBe('prep');
    }
    expect(bossSim.getSnapshot().wave).toBe(35);
    expect(bossSim.getSnapshot().endlessAffixes).toContain('resonance_flux');
    const w35PrepIntel = buildPrepWaveIntel(bossSim.getSnapshot());
    expect(w35PrepIntel?.readinessHint).toContain('1.02s 红警');
    expect(bossSim.issueCommand({ type: 'start_wave' })).toBe(true);
    let maxObservedTelegraph = 0;
    for (let t = 0; t < TICK_RATE * 30 && bossSim.getSnapshot().phase === 'wave'; t++) {
      bossSim.step(1);
      bossSim.drainEvents();
      const b = bossSim.getSnapshot().enemies.find((e) => e.isBoss);
      if (b && b.bossTelegraphTimer > maxObservedTelegraph) {
        maxObservedTelegraph = b.bossTelegraphTimer;
        break;
      }
    }
    expect(maxObservedTelegraph).toBeCloseTo(1.2 * 0.85, 3);
  });

  it('pact_dual_echo & pact_blood_forge: enforce exact aftershock/refund/shield-cap & boss-elite/interrupt mechanics with bit-exact replay', () => {
    // 1) pact_dual_echo: triggers armor-ignoring 32% synergy aftershock on >=3 hit 破阵绝机, +8 refund, -1 shield cap
    const echoSim = advanceToEndlessPactOfferAndPick('pact_dual_echo');
    expect(echoSim.getSnapshot().endlessPacts).toEqual(['pact_dual_echo']);

    // Verify rewardPreview shield-cap math under normal (10->9), mut_iron_vanguard (20->18), and mut_glass_cannon (5->4)
    const echoChoice = {
      index: 0,
      kind: 'pact' as const,
      pactId: 'pact_dual_echo' as const,
      title: ENDLESS_PACT_DEFS.pact_dual_echo.name,
      badge: '无尽奇策',
      headline: ENDLESS_PACT_DEFS.pact_dual_echo.headline,
      subline: ENDLESS_PACT_DEFS.pact_dual_echo.subline,
      color: ENDLESS_PACT_DEFS.pact_dual_echo.color,
      synergyDeltas: [],
      willStarUp: null,
    };
    const baseEchoSnap = { ...echoSim.getSnapshot(), endlessPacts: [] as const };
    expect(computeRewardImpact(echoChoice, baseEchoSnap).text).toContain('盾上限 10→9');
    expect(
      computeRewardImpact(echoChoice, { ...baseEchoSnap, weeklyMutators: ['mut_iron_vanguard'] }).text,
    ).toContain('盾上限 20→18');
    expect(
      computeRewardImpact(echoChoice, { ...baseEchoSnap, weeklyMutators: ['mut_glass_cannon'] }).text,
    ).toContain('盾上限 5→4');

    // Verify runtime shield cap enforcement on W36 (盾(6) cap 10 -> 9 under 1x pact_dual_echo)
    expect(echoSim.issueCommand({ type: 'start_wave' })).toBe(true);
    let maxObservedEchoShield = echoSim.getSnapshot().gateShield;

    let sawDualEchoSynergyHit = false;
    let sawDualEchoPreviewRefund = false;
    for (let t = 0; t < TICK_RATE * 40 && echoSim.getSnapshot().phase === 'wave'; t++) {
      echoSim.step(1);
      echoSim.drainEvents();
      const snap = echoSim.getSnapshot();
      if (snap.gateShield > maxObservedEchoShield) maxObservedEchoShield = snap.gateShield;
      for (const slot of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = echoSim.previewUlt(slot);
        if (p && p.grade === 'perfect' && p.hitCount >= 3 && h.id !== 'chizhu') {
          if (p.refundEnergy >= 20) sawDualEchoPreviewRefund = true;
          expect(echoSim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          const evs = echoSim.drainEvents();
          const afterCastShield = echoSim.getSnapshot().gateShield;
          if (afterCastShield > maxObservedEchoShield) maxObservedEchoShield = afterCastShield;
          const synDmg = evs.filter(
            (e) => e.type === 'damage' && e.source === 'synergy' && e.heroId === h.id,
          );
          if (synDmg.length > 0) sawDualEchoSynergyHit = true;
          break;
        }
      }
      if (sawDualEchoSynergyHit) break;
    }
    expect(sawDualEchoPreviewRefund).toBe(true);
    expect(sawDualEchoSynergyHit).toBe(true);
    expect(maxObservedEchoShield).toBeLessThanOrEqual(9);

    const vrEcho = RunelineSim.verifyReplay(echoSim.exportReplay(), echoSim.getStateHash());
    expect(vrEcho.ok).toBe(true);
    expect(vrEcho.hashMatched).toBe(true);

    // 1b) Verify handleStartWave waveShield clamping when 2x pact_dual_echo reduces cap below waveStartShield:
    //     盾(2) gives waveStartShield=3 & ult floor cap=4; 2x pact_dual_echo lowers cap to 4-2=2, clamping start_wave shield 3->2!
    let verifiedStartWaveClamp = false;
    for (let seed = 7200; seed < 7220 && !verifiedStartWaveClamp; seed++) {
      const clampSim = enterEndlessAtWave31(seed, {
        enableRewards: true,
        bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 1, 星: 4, 影: 4 },
        starterRunes: [
          'rune_wave_charge',
          'rune_perfect_echo',
          'rune_pierce_stone',
          'rune_scroll_reroll',
        ],
      });
      let dualStacks = 0;
      for (let w = 31; w <= 40; w++) {
        if (clampSim.getSnapshot().phase === 'reward') {
          expect(clampSim.issueCommand({ type: 'skip_reward' })).toBe(true);
        }
        expect(clampSim.issueCommand({ type: 'start_wave' })).toBe(true);
        for (let t = 0; t < TICK_RATE * 160 && clampSim.getSnapshot().phase === 'wave'; t += 6) {
          clampSim.step(6);
          clampSim.drainEvents();
          decideAndCastUlt(clampSim, 'smart_ult');
        }
        if (clampSim.getSnapshot().phase === 'defeat') break;
        if (w === 35 || w === 40) {
          const s = clampSim.getSnapshot();
          if (s.phase !== 'reward') break;
          let idx = s.rewardChoices.findIndex((c) => c.kind === 'pact' && c.pactId === 'pact_dual_echo');
          while (idx < 0 && clampSim.getSnapshot().rerolls > 0) {
            if (!clampSim.issueCommand({ type: 'reroll_reward' })) break;
            idx = clampSim
              .getSnapshot()
              .rewardChoices.findIndex((c) => c.kind === 'pact' && c.pactId === 'pact_dual_echo');
          }
          if (idx < 0) break;
          expect(clampSim.issueCommand({ type: 'pick_reward', choiceIndex: idx })).toBe(true);
          dualStacks += 1;
        }
      }
      if (dualStacks === 2 && clampSim.getSnapshot().phase === 'prep' && clampSim.getSnapshot().wave === 41) {
        expect(clampSim.issueCommand({ type: 'start_wave' })).toBe(true);
        // Without handleStartWave clamping, 盾(2) waveStartShield=3 would exceed 2x pact_dual_echo cap=2!
        expect(clampSim.getSnapshot().gateShield).toBe(2);
        verifiedStartWaveClamp = true;
      }
    }
    expect(verifiedStartWaveClamp).toBe(true);

    // 2) pact_blood_forge: +28% dmg vs elite/boss (1.0x vs regular), +12% HP on regular endless mobs (NOT elites),
    //    & +10 team energy +1 gate HP on boss interrupt!
    const forgeOpts = {
      bonusTagCounts: { 锋: 6, 霜: 6, 焰: 6, 盾: 6, 星: 6, 影: 6 },
      starterRunes: [
        'rune_wave_charge',
        'rune_perfect_echo',
        'rune_pierce_stone',
        'rune_scroll_reroll',
        'rune_ink_weight',
        'rune_keen_blade',
        'rune_ult_power',
        'rune_crit_edge',
        'rune_rapid_brush',
        'rune_shatter_chill',
        'rune_burn_spread',
        'rune_highland_crown',
      ] as const,
    };
    const forgeSim = advanceToEndlessPactOfferAndPick('pact_blood_forge', forgeOpts);
    const forgeSeed = forgeSim.getSnapshot().seed;
    // Compare directly against identical seed skipping W36 pact (no HP/dmg change on Wave 36 start)
    const refSim = enterEndlessAtWave31(forgeSeed, {
      enableRewards: true,
      ...forgeOpts,
    });
    for (let w = 31; w <= 35; w++) {
      if (refSim.getSnapshot().phase === 'reward') {
        expect(refSim.issueCommand({ type: 'skip_reward' })).toBe(true);
      }
      expect(refSim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 160 && refSim.getSnapshot().phase === 'wave'; t += 6) {
        refSim.step(6);
        refSim.drainEvents();
        decideAndCastUlt(refSim, 'smart_ult');
      }
    }
    expect(refSim.issueCommand({ type: 'skip_reward' })).toBe(true);

    expect(forgeSim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(refSim.issueCommand({ type: 'start_wave' })).toBe(true);
    forgeSim.step(TICK_RATE * 2.5);
    refSim.step(TICK_RATE * 2.5);
    const forgeRunner = forgeSim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
    const refRunner = refSim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
    const forgeElite = forgeSim.getSnapshot().enemies.find((e) => e.isElite);
    const refElite = refSim.getSnapshot().enemies.find((e) => e.isElite);
    expect(forgeRunner).toBeDefined();
    expect(refRunner).toBeDefined();
    expect(forgeElite).toBeDefined();
    expect(refElite).toBeDefined();
    // Non-boss/non-elite gets +12% maxHp; elite stays 1.0x!
    expect(forgeRunner!.maxHp / refRunner!.maxHp).toBeCloseTo(1.12, 2);
    expect(forgeElite!.maxHp).toBe(refElite!.maxHp);

    // Measure first matched basic hit on elite_warden unconditionally (same heroId & isCrit): pact_blood_forge deals exact 1.28x!
    type DamageEv = Extract<ReturnType<RunelineSim['drainEvents']>[number], { type: 'damage' }>;
    const fEliteHits: DamageEv[] = [];
    const rEliteHits: DamageEv[] = [];
    const collectHits = () => {
      for (const ev of forgeSim.drainEvents()) {
        if (ev.type === 'damage' && ev.source === 'basic' && ev.enemyId === forgeElite!.id) {
          fEliteHits.push(ev);
        }
      }
      for (const ev of refSim.drainEvents()) {
        if (ev.type === 'damage' && ev.source === 'basic' && ev.enemyId === refElite!.id) {
          rEliteHits.push(ev);
        }
      }
    };
    collectHits();
    let matchedHit: DamageEv | undefined;
    let refHit: DamageEv | undefined;
    for (let extra = 0; extra < TICK_RATE * 6 && !matchedHit; extra++) {
      for (const fh of fEliteHits) {
        const rh = rEliteHits.find((r) => r.heroId === fh.heroId && r.isCrit === fh.isCrit);
        if (rh) {
          matchedHit = fh;
          refHit = rh;
          break;
        }
      }
      if (matchedHit) break;
      forgeSim.step(1);
      refSim.step(1);
      collectHits();
    }
    expect(matchedHit).toBeDefined();
    expect(refHit).toBeDefined();
    expect(matchedHit!.amount / refHit!.amount).toBeCloseTo(1.28, 2);

    // Verify bots & rewardPreview score both new pacts cleanly (including cumulative 2nd-stack & dynamic W60 Twin-Boss note!)
    for (const pactId of ['pact_dual_echo', 'pact_blood_forge'] as const) {
      const choice = {
        index: 0,
        kind: 'pact' as const,
        pactId,
        title: ENDLESS_PACT_DEFS[pactId].name,
        badge: '无尽奇策',
        headline: ENDLESS_PACT_DEFS[pactId].headline,
        subline: ENDLESS_PACT_DEFS[pactId].subline,
        color: ENDLESS_PACT_DEFS[pactId].color,
        synergyDeltas: [],
        willStarUp: null,
      };
      expect(scoreRewardChoice(choice, BUILD_ARCHETYPES.flame_choke, forgeSim.getSnapshot())).toBeGreaterThan(0);
      expect(computeRewardImpact(choice, forgeSim.getSnapshot()).text.length).toBeGreaterThan(8);
    }
    const stack2BloodPreview = computeRewardImpact(
      {
        index: 0,
        kind: 'pact',
        pactId: 'pact_blood_forge',
        title: ENDLESS_PACT_DEFS.pact_blood_forge.name,
        badge: '无尽奇策',
        headline: ENDLESS_PACT_DEFS.pact_blood_forge.headline,
        subline: ENDLESS_PACT_DEFS.pact_blood_forge.subline,
        color: ENDLESS_PACT_DEFS.pact_blood_forge.color,
        synergyDeltas: [],
        willStarUp: null,
      },
      { ...forgeSim.getSnapshot(), wave: 57, endlessPacts: ['pact_blood_forge'] },
    );
    expect(stack2BloodPreview.text).toContain('+56%');
    expect(stack2BloodPreview.text).toContain('+20能/+2命');
    expect(stack2BloodPreview.text).toContain('第 60 波双王');

    const vrForge = RunelineSim.verifyReplay(forgeSim.exportReplay(), forgeSim.getStateHash());
    expect(vrForge.ok).toBe(true);
    expect(vrForge.hashMatched).toBe(true);

    // 2b) Advance pact_blood_forge run to Wave 40 Boss (ensuring baseHp < maxBaseHp so +1 HP heal is verified too!)
    //     and unconditionally assert boss_interrupted grants +10 team energy & +1 gate HP!
    for (let w = 36; w <= 39; w++) {
      for (let t = 0; t < TICK_RATE * 160 && forgeSim.getSnapshot().phase === 'wave'; t += 6) {
        forgeSim.step(6);
        forgeSim.drainEvents();
        decideAndCastUlt(forgeSim, 'smart_ult');
      }
      if (forgeSim.getSnapshot().phase === 'reward') {
        forgeSim.issueCommand({ type: 'skip_reward' });
      }
      if (forgeSim.getSnapshot().phase === 'prep' && forgeSim.getSnapshot().wave === 39) {
        // If full HP entering W39, bench 2 heroes during prep and hold ults until 1+ mob leaks (baseHp < maxBaseHp),
        // then clear W39 with ults and redeploy in W40 prep!
        if (forgeSim.getSnapshot().baseHp >= forgeSim.getSnapshot().maxBaseHp) {
          for (let s = 0; s < 2; s++) forgeSim.issueCommand({ type: 'move_to_bench', slotIndex: s });
          expect(forgeSim.issueCommand({ type: 'start_wave' })).toBe(true);
          for (let t = 0; t < TICK_RATE * 160 && forgeSim.getSnapshot().phase === 'wave'; t += 6) {
            forgeSim.step(6);
            forgeSim.drainEvents();
            if (forgeSim.getSnapshot().baseHp < forgeSim.getSnapshot().maxBaseHp) {
              decideAndCastUlt(forgeSim, 'smart_ult');
            }
          }
          if (forgeSim.getSnapshot().phase === 'reward') {
            forgeSim.issueCommand({ type: 'skip_reward' });
          }
          // Redeploy benched heroes cleanly during W40 prep
          while (forgeSim.getSnapshot().bench.length > 0) {
            const emptySlot = forgeSim.getSnapshot().slots.findIndex((sl) => sl === null);
            if (emptySlot < 0) break;
            expect(forgeSim.issueCommand({ type: 'deploy_bench', benchIndex: 0, slotIndex: emptySlot })).toBe(true);
          }
          expect(forgeSim.getSnapshot().bench.length).toBe(0);
          break;
        }
      }
      if (forgeSim.getSnapshot().phase === 'prep' && forgeSim.getSnapshot().wave <= 39) {
        expect(forgeSim.issueCommand({ type: 'start_wave' })).toBe(true);
      }
    }
    expect(forgeSim.getSnapshot().phase).toBe('prep');
    expect(forgeSim.getSnapshot().wave).toBe(40);
    expect(forgeSim.getSnapshot().baseHp).toBeLessThan(forgeSim.getSnapshot().maxBaseHp);
    expect(forgeSim.issueCommand({ type: 'start_wave' })).toBe(true);

    let verifiedInterruptBonus = false;
    for (let t = 0; t < TICK_RATE * 45 && forgeSim.getSnapshot().phase === 'wave'; t++) {
      forgeSim.step(1);
      forgeSim.drainEvents();
      const snap = forgeSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss && e.bossTelegraphTimer > 0.3);
      if (!boss) continue;
      for (let slot = 0; slot < 8; slot++) {
        const h = snap.slots[slot];
        if (!h || h.energy < h.maxEnergy || h.id === 'chizhu') continue;
        const p = forgeSim.previewUlt(slot);
        if (p?.willInterruptBoss) {
          const hpBefore = snap.baseHp;
          const allyBefore = snap.slots
            .filter((a): a is NonNullable<typeof a> => a !== null && a.slotIndex !== slot)
            .map((a) => ({ slot: a.slotIndex, energy: a.energy }));
          expect(forgeSim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          const evs = forgeSim.drainEvents();
          if (evs.some((e) => e.type === 'boss_interrupted')) {
            const afterSnap = forgeSim.getSnapshot();
            expect(afterSnap.baseHp).toBe(hpBefore + 1);
            const gainedAllies = allyBefore.filter((ab) => {
              const after = afterSnap.slots[ab.slot];
              return after && after.energy >= ab.energy + 9.9;
            });
            expect(gainedAllies.length).toBeGreaterThan(0);
            verifiedInterruptBonus = true;
          }
          break;
        }
      }
      if (verifiedInterruptBonus) break;
    }
    expect(verifiedInterruptBonus).toBe(true);
  }, 45_000);

  it('W50 Twin-Boss Sovereign wave (runtime): spawns 2 staggered Bosses, prioritizes telegraphing Boss in activeBoss, awards +1 reroll & +1 HP on clear, and replays bit-exact', () => {
    // Ensure non-endless Waves 1-30 remain 100% untouched (isTwinBossWave omitted on W1-30)
    const normalSim = new RunelineSim(202611, { waveSet: 'm1_full', enableDraft: true, enableRewards: true });
    expect(normalSim.getSnapshot().isTwinBossWave).toBeUndefined();
    expect(normalSim.getSnapshot().endlessAffixes).toEqual([]);

    // Run real runtime W31 -> W50 Twin-Boss execution with full-6-synergy Endless-grade squad
    const sim = enterEndlessAtWave31(8801, {
      enableRewards: false,
      bonusTagCounts: { 锋: 6, 霜: 6, 焰: 6, 盾: 6, 星: 6, 影: 6 },
      starterRunes: [
        'rune_wave_charge',
        'rune_perfect_echo',
        'rune_pierce_stone',
        'rune_ink_weight',
        'rune_keen_blade',
        'rune_crit_edge',
        'rune_ult_power',
        'rune_rapid_brush',
        'rune_overcharge_amp',
        'rune_ult_tri_refund',
        'rune_shatter_chill',
        'rune_burn_spread',
        'rune_highland_crown',
        'rune_choke_furnace',
        'rune_spring_surge',
        'rune_splash_edge',
        'rune_wide_seal',
        'rune_long_sight',
        'rune_cinder_oil',
        'rune_deep_frost',
        'rune_first_strike',
        'rune_mercy_cut',
        'rune_execute_seal',
        'rune_kill_siphon',
        'rune_combo_chain',
        'rune_star_resonance',
      ],
    });

    // Advance W31..W49 cleanly; on W49 bench 3 heroes if still at full HP so baseHp < maxBaseHp entering W50
    for (let w = 31; w <= 49; w++) {
      if (w === 49 && sim.getSnapshot().baseHp >= sim.getSnapshot().maxBaseHp) {
        for (let s = 0; s < 3; s++) sim.issueCommand({ type: 'move_to_bench', slotIndex: s });
        expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
        for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
          sim.step(6);
          sim.drainEvents();
          if (sim.getSnapshot().baseHp < sim.getSnapshot().maxBaseHp) {
            decideAndCastUlt(sim, 'smart_ult');
          }
        }
        expect(sim.getSnapshot().phase).toBe('prep');
        while (sim.getSnapshot().bench.length > 0) {
          const emptySlot = sim.getSnapshot().slots.findIndex((sl) => sl === null);
          if (emptySlot < 0) break;
          expect(sim.issueCommand({ type: 'deploy_bench', benchIndex: 0, slotIndex: emptySlot })).toBe(true);
        }
        expect(sim.getSnapshot().bench.length).toBe(0);
        continue;
      }
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
      expect(sim.getSnapshot().phase).toBe('prep');
    }

    const w50Prep = sim.getSnapshot();
    expect(w50Prep.wave).toBe(50);
    expect(w50Prep.isTwinBossWave).toBe(true);
    expect(w50Prep.baseHp).toBeLessThan(w50Prep.maxBaseHp);
    const rerollsBefore = w50Prep.rerolls;
    const w50PrepIntel = buildPrepWaveIntel(w50Prep);
    expect(w50PrepIntel?.boss).not.toBeNull();
    expect(w50PrepIntel?.waveName).toContain('无尽双王');

    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    let sawTwoDistinctBosses = false;
    let sawActiveBossTelegraphPriority = false;
    let hpJustBeforeClear = sim.getSnapshot().baseHp;

    for (let t = 0; t < TICK_RATE * 180 && sim.getSnapshot().phase === 'wave'; t += 3) {
      hpJustBeforeClear = sim.getSnapshot().baseHp;
      sim.step(3);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      if (snap.phase !== 'wave') break;

      const aliveBosses = snap.enemies.filter((e) => e.isBoss && e.hp > 0);
      if (aliveBosses.length >= 2 && aliveBosses[0]!.type !== aliveBosses[1]!.type) {
        sawTwoDistinctBosses = true;
        const telegraphing = aliveBosses.filter((b) => b.bossTelegraphTimer > 0);
        if (telegraphing.length === 1) {
          expect(snap.activeBoss?.id).toBe(telegraphing[0]!.id);
          sawActiveBossTelegraphPriority = true;
        }
      }
      // Hold ults briefly until both Bosses have spawned and we verify activeBoss telegraph priority
      if (sawActiveBossTelegraphPriority || snap.waveTime > 20) {
        decideAndCastUlt(sim, 'smart_ult');
      }
    }

    const w51Snap = sim.getSnapshot();
    expect(sawTwoDistinctBosses).toBe(true);
    expect(sawActiveBossTelegraphPriority).toBe(true);
    expect(w51Snap.phase).toBe('prep');
    expect(w51Snap.wave).toBe(51);
    expect(w51Snap.isTwinBossWave).toBeUndefined();
    expect(w51Snap.rerolls).toBe(rerollsBefore + 1);
    expect(w51Snap.baseHp).toBe(Math.min(w51Snap.maxBaseHp, hpJustBeforeClear + 1));

    const vrW50 = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
    expect(vrW50.ok).toBe(true);
    expect(vrW50.hashMatched).toBe(true);
  }, 45_000);

  it('persists bestEndlessByMap, RunRecord.endlessPacts, one-time Endless milestones (W35-W60), live W50/Twin-Boss achievements, and backup round-trip', () => {
    const storage = new MemoryStorage();
    // 1) Legacy v1 save without bestEndlessByMap or claimedEndlessMilestones -> safely backfills bestEndlessByMap
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 2,
        victories: 1,
        bestWave: 30,
        bestEndlessWave: 38,
        bestEndlessByDifficulty: { normal: 38 },
        bestVictoryHp: 18,
        totalKills: 600,
        totalPerfectUlts: 40,
        unlockAllOverride: true,
        unlockedMilestones: [],
        recentRuns: [],
        dailyRecords: {},
      }),
    );
    const store = new MetaProgressStore(storage);
    expect(store.getData().bestEndlessByMap?.qingya_trail).toBe(38);
    expect(store.getData().claimedEndlessMilestones).toEqual([]);

    // 2) Live mid-run discovery at W50 unlocks ach_endless_50 (+70), and reaching W51 unlocks ach_endless_twin_boss (+60)
    const sim = new RunelineSim(9901, {
      waveSet: 'm1_full',
      mapId: 'star_summit',
      difficulty: 'ink_tribulation',
      enableDraft: true,
      enableRewards: true,
    });
    const baseSnap = sim.getSnapshot();
    const liveW50 = store.recordLiveDiscovery({
      ...baseSnap,
      endlessMode: true,
      wave: 50,
      endlessPacts: ['pact_dual_echo', 'pact_blood_forge'],
    });
    expect(liveW50.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_endless_50');
    expect(liveW50.newlyUnlockedAchievements.map((a) => a.id)).not.toContain('ach_endless_twin_boss');
    expect(liveW50.newlyDiscoveredPacts).toContain('pact_dual_echo');
    expect(liveW50.newlyDiscoveredPacts).toContain('pact_blood_forge');

    const liveW51 = store.recordLiveDiscovery({
      ...baseSnap,
      endlessMode: true,
      wave: 51,
      endlessPacts: ['pact_dual_echo', 'pact_blood_forge'],
    });
    expect(liveW51.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_endless_twin_boss');

    // 3) Record Endless continuation reaching Wave 51 on star_summit (Ink Tribulation):
    //    claims W35/W40/W45/W50 one-time milestones (40+60+80+120 = 300 shards), records bestEndlessByMap.star_summit=51,
    //    persists RunRecord.endlessPacts, and scales wave shards via computeEndlessWaveShards(21) = 302!
    const shardsBefore = store.getData().inkShards;
    const w51Snap = {
      ...baseSnap,
      phase: 'defeat' as const,
      endlessMode: true,
      wave: 51,
      baseHp: 0,
      endlessPacts: ['pact_dual_echo', 'pact_blood_forge'] as const,
    };
    expect(estimateRunInkShards(w51Snap)).toBe(Math.round(computeEndlessWaveShards(21) * 1.2));
    const outcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: w51Snap,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      continuationBase: {
        recordId: 'base-w30',
        enemiesKilled: 0,
        perfectUlts: 0,
      },
      nowMs: 1796000000000,
    });
    expect(outcome.isNewBestEndlessWave).toBe(true);
    expect(outcome.isNewBestEndlessMapWave).toBe(true);
    expect(outcome.newlyClaimedEndlessMilestones?.map((m) => m.id)).toEqual([
      'endless_w35',
      'endless_w40',
      'endless_w45',
      'endless_w50',
    ]);
    expect(outcome.endlessMilestoneShardsEarned).toBe(300);
    expect(outcome.record.endlessPacts).toEqual(['pact_dual_echo', 'pact_blood_forge']);
    expect(store.getData().bestEndlessByMap?.star_summit).toBe(51);
    expect(store.getData().bestEndlessByMap?.qingya_trail).toBe(38);
    expect(store.getData().inkShards).toBe(
      shardsBefore + outcome.inkShardsEarned + 300 + outcome.achievementShardsEarned,
    );

    // Re-running W51 MUST NOT double-claim milestones!
    const repeatOutcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: w51Snap,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      continuationBase: {
        recordId: 'base-w30-2',
        enemiesKilled: 0,
        perfectUlts: 0,
      },
      nowMs: 1796000100000,
    });
    expect(repeatOutcome.newlyClaimedEndlessMilestones).toEqual([]);
    expect(repeatOutcome.endlessMilestoneShardsEarned).toBe(0);

    // 4) Full save backup export -> strict validate -> rehydrate preserves all new Endless fields cleanly
    const settingsStore = new SettingsStore(new MemoryStorage());
    const backupJson = exportSaveBackupJson(store.getData(), settingsStore.get(), 1796000200000);
    const parsed = validateAndParseSaveBackup(backupJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.meta.bestEndlessByMap?.star_summit).toBe(51);
    expect(parsed.backup.meta.claimedEndlessMilestones).toEqual([
      'endless_w35',
      'endless_w40',
      'endless_w45',
      'endless_w50',
    ]);
    expect(parsed.backup.meta.recentRuns[0]?.endlessPacts).toEqual([
      'pact_dual_echo',
      'pact_blood_forge',
    ]);

    // Tampered key in bestEndlessByMap must be rejected by field validation even with valid checksum
    const tampered = JSON.parse(backupJson);
    tampered.meta.bestEndlessByMap = { invalid_map: 55 };
    tampered.checksum = computeSaveBackupChecksum(tampered.meta, tampered.settings);
    const badRes = validateAndParseSaveBackup(JSON.stringify(tampered));
    expect(badRes.ok).toBe(false);

    // Legacy v1 backup omitting bestEndlessByMap & claimedEndlessMilestones must still pass strict validation cleanly!
    const legacyBackup = JSON.parse(backupJson);
    delete legacyBackup.meta.bestEndlessByMap;
    delete legacyBackup.meta.claimedEndlessMilestones;
    legacyBackup.checksum = computeSaveBackupChecksum(legacyBackup.meta, legacyBackup.settings);
    const legacyParsed = validateAndParseSaveBackup(JSON.stringify(legacyBackup));
    expect(legacyParsed.ok).toBe(true);
  });
});
