import { describe, expect, it } from 'vitest';
import {
  ALL_DIFFICULTY_IDS,
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTY_DEFS,
  ENEMY_DEFS,
  M0_WAVES,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  getDifficultyDef,
  isValidDifficultyId,
  type DifficultyId,
  type MapId,
  type SimReplay,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  makeSeedList,
  performDraft,
  performRewardPick,
  type UltPolicy,
} from '../../src/headless';

function runWavesWithPolicy(
  seed: number,
  difficulty: DifficultyId,
  ultPolicy: UltPolicy,
  maxWaves: number,
  mapId?: MapId,
): RunelineSim {
  const sim = new RunelineSim(seed, {
    waveSet: 'm1_full',
    difficulty,
    ...(mapId ? { mapId } : {}),
    enableDraft: true,
    enableRewards: true,
  });
  const arch = BUILD_ARCHETYPES.star_chain;
  performDraft(sim, arch);

  for (let w = 0; w < maxWaves; w++) {
    const snap = sim.getSnapshot();
    if (snap.phase === 'victory' || snap.phase === 'defeat') break;
    if (snap.phase === 'reward') performRewardPick(sim, arch);
    if (sim.getSnapshot().phase === 'prep') {
      arrangeBoardPlacement(sim, arch, 'optimal');
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 140 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, ultPolicy);
      }
    }
  }
  return sim;
}

describe('M5-1: Deterministic Ascension Difficulty Tiers (寻常 / 墨劫 / 绝境)', () => {
  it('validates DIFFICULTY_DEFS registry and guards against prototype keys and invalid inputs', () => {
    expect(DEFAULT_DIFFICULTY_ID).toBe('normal');
    expect(ALL_DIFFICULTY_IDS).toEqual(['normal', 'ink_tribulation', 'abyss_seal']);

    expect(DIFFICULTY_DEFS.normal).toMatchObject({
      id: 'normal',
      tier: 1,
      tierLabel: '1层·寻常',
      name: '寻常',
      unlockRequiresTier: null,
      unlockShortHint: '初始开放',
      enemyHpMult: 1.0,
      enemyArmorBonus: 0,
      bossTelegraphMult: 1.0,
      bossSkillGateShock: 0,
      ultResonanceWindowSec: 0,
      ultConflictDamageMult: 1.0,
      mismatchedTerrainDamageMult: 1.0,
      perfectUltBonusMult: 0,
      earlyUltDamageMult: 1.0,
      baseHp: 20,
    });
    expect(DIFFICULTY_DEFS.ink_tribulation).toMatchObject({
      id: 'ink_tribulation',
      tier: 2,
      tierLabel: '2层·墨劫',
      name: '墨劫',
      unlockRequiresTier: 'normal',
      unlockShortHint: '通1层解锁',
      affixes: ['shielded_vanguard', 'frost_resilience'],
      enemyHpMult: 1.08,
      enemyArmorBonus: 4,
      bossTelegraphMult: 0.8,
      bossSkillGateShock: 1,
      ultResonanceWindowSec: 2.0,
      ultConflictDamageMult: 0.6,
      mismatchedTerrainDamageMult: 0.88,
      perfectUltBonusMult: 0.1,
      earlyUltDamageMult: 0.78,
      baseHp: 17,
      vanguardShieldRatio: 0.18,
      ccResistFloor: 0.18,
      repeatFreezeWindowSec: 6.0,
    });
    expect(DIFFICULTY_DEFS.abyss_seal).toMatchObject({
      id: 'abyss_seal',
      tier: 3,
      tierLabel: '3层·绝境',
      name: '绝境',
      unlockRequiresTier: 'ink_tribulation',
      unlockShortHint: '通2层解锁',
      affixes: ['shielded_vanguard', 'frost_resilience', 'veiled_raiders', 'deathward_pulse'],
      enemyHpMult: 1.09,
      enemyArmorBonus: 5,
      bossTelegraphMult: 0.65,
      bossSkillGateShock: 2,
      ultResonanceWindowSec: 3.0,
      ultConflictDamageMult: 0.45,
      mismatchedTerrainDamageMult: 0.8,
      perfectUltBonusMult: 0.45,
      earlyUltDamageMult: 0.55,
      baseHp: 14,
      vanguardShieldRatio: 0.19,
      vanguardShieldCap: 0.52,
      ccResistFloor: 0.2,
      ccResistExtraForResistant: 0.05,
      repeatFreezeWindowSec: 6.0,
      veiledStealthSec: 1.8,
      bossSkillVeilSec: 2.5,
      deathwardShieldRatio: 0.05,
      deathwardRadius: 95,
      deathwardMaxTargets: 2,
    });

    // Tier monotonicity guard: abyss_seal stays strictly harsher than ink_tribulation on every pressure axis,
    // while rewarding skilled 破阵绝机 casts more generously.
    const ink = DIFFICULTY_DEFS.ink_tribulation;
    const abyss = DIFFICULTY_DEFS.abyss_seal;
    expect(abyss.enemyHpMult).toBeGreaterThan(ink.enemyHpMult);
    expect(abyss.enemyArmorBonus).toBeGreaterThan(ink.enemyArmorBonus);
    expect(abyss.baseHp).toBeLessThan(ink.baseHp);
    expect(abyss.bossTelegraphMult).toBeLessThan(ink.bossTelegraphMult);
    expect(abyss.bossSkillGateShock).toBeGreaterThan(ink.bossSkillGateShock);
    expect(abyss.ultResonanceWindowSec).toBeGreaterThan(ink.ultResonanceWindowSec);
    expect(abyss.ultConflictDamageMult).toBeLessThan(ink.ultConflictDamageMult);
    expect(abyss.earlyUltDamageMult).toBeLessThan(ink.earlyUltDamageMult);
    expect(abyss.mismatchedTerrainDamageMult).toBeLessThan(ink.mismatchedTerrainDamageMult);
    expect(abyss.vanguardShieldRatio).toBeGreaterThan(ink.vanguardShieldRatio);
    expect(abyss.vanguardShieldCap).toBeGreaterThan(ink.vanguardShieldCap);
    expect(abyss.ccResistFloor).toBeGreaterThan(ink.ccResistFloor);
    expect(abyss.veiledStealthSec).toBeGreaterThan(ink.veiledStealthSec);
    expect(abyss.deathwardShieldRatio).toBeGreaterThan(ink.deathwardShieldRatio);
    expect(abyss.perfectUltBonusMult).toBeGreaterThan(ink.perfectUltBonusMult);

    for (const id of ALL_DIFFICULTY_IDS) {
      expect(isValidDifficultyId(id)).toBe(true);
      expect(DIFFICULTY_DEFS[id].shortDesc.length).toBeGreaterThan(0);
      expect(getDifficultyDef(id)).toBe(DIFFICULTY_DEFS[id]);
    }

    // Prototype keys & bogus values must be rejected cleanly
    expect(isValidDifficultyId('toString')).toBe(false);
    expect(isValidDifficultyId('constructor')).toBe(false);
    expect(isValidDifficultyId('__proto__')).toBe(false);
    expect(isValidDifficultyId('hasOwnProperty')).toBe(false);
    expect(isValidDifficultyId('valueOf')).toBe(false);
    expect(isValidDifficultyId('nightmare')).toBe(false);
    expect(isValidDifficultyId('')).toBe(false);
    expect(isValidDifficultyId(undefined)).toBe(false);
    expect(isValidDifficultyId(null)).toBe(false);
    expect(isValidDifficultyId(123)).toBe(false);
    expect(isValidDifficultyId({})).toBe(false);

    // Fallback to normal when omitted or invalid
    expect(getDifficultyDef(undefined)).toBe(DIFFICULTY_DEFS.normal);
    expect(getDifficultyDef('toString' as unknown as DifficultyId)).toBe(DIFFICULTY_DEFS.normal);
  });

  it('preserves 100% bit-exact state hash backward compatibility for normal difficulty and validates replay difficulty', () => {
    const simOmitted = new RunelineSim(20261128, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
    });
    const simExplicitNormal = new RunelineSim(20261128, {
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: true,
      enableRewards: true,
    });
    const simInk = new RunelineSim(20261128, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      enableDraft: true,
      enableRewards: true,
    });
    const simAbyss = new RunelineSim(20261128, {
      waveSet: 'm1_full',
      difficulty: 'abyss_seal',
      enableDraft: true,
      enableRewards: true,
    });

    expect(simOmitted.getSnapshot().difficulty).toBe('normal');
    expect(simExplicitNormal.getSnapshot().difficulty).toBe('normal');
    expect(simInk.getSnapshot().difficulty).toBe('ink_tribulation');
    expect(simAbyss.getSnapshot().difficulty).toBe('abyss_seal');

    // Initial hashes: omitted === explicit normal, and all 3 tiers have distinct hashes
    expect(simOmitted.getStateHash()).toBe(simExplicitNormal.getStateHash());
    expect(simInk.getStateHash()).not.toBe(simOmitted.getStateHash());
    expect(simAbyss.getStateHash()).not.toBe(simOmitted.getStateHash());
    expect(simAbyss.getStateHash()).not.toBe(simInk.getStateHash());

    // exportReplay omits difficulty when omitted in constructor, includes it when explicitly passed
    const bareSim = new RunelineSim(9001);
    expect(bareSim.exportReplay().options).toBeUndefined();
    expect(simOmitted.exportReplay().options?.difficulty).toBeUndefined();
    expect(simExplicitNormal.exportReplay().options?.difficulty).toBe('normal');
    expect(simInk.exportReplay().options?.difficulty).toBe('ink_tribulation');

    // Invalid constructor difficulty falls back cleanly to normal and is stripped from exportReplay()
    const bogusCtorSim = new RunelineSim(9001, {
      difficulty: 'toString' as unknown as DifficultyId,
    });
    expect(bogusCtorSim.getSnapshot().difficulty).toBe('normal');
    expect(bogusCtorSim.getStateHash()).toBe(bareSim.getStateHash());
    expect(bogusCtorSim.exportReplay().options).toBeUndefined();
    expect(RunelineSim.verifyReplay(bogusCtorSim.exportReplay(), bogusCtorSim.getStateHash()).ok).toBe(true);

    // Advance omitted & explicit normal through real draft + Wave 1 combat and assert identical hashes throughout
    const arch = BUILD_ARCHETYPES.blade_highland;
    performDraft(simOmitted, arch);
    performDraft(simExplicitNormal, arch);
    expect(simOmitted.getStateHash()).toBe(simExplicitNormal.getStateHash());

    simOmitted.issueCommand({ type: 'start_wave' });
    simExplicitNormal.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 15; t += 6) {
      simOmitted.step(6);
      simExplicitNormal.step(6);
      decideAndCastUlt(simOmitted, 'smart_ult');
      decideAndCastUlt(simExplicitNormal, 'smart_ult');
    }
    expect(simOmitted.getStateHash()).toBe(simExplicitNormal.getStateHash());

    // verifyReplay rejects bogus, empty, null, numeric, or prototype-key difficulty values cleanly
    const baseReplay = simInk.exportReplay();
    for (const badDiff of ['toString', 'constructor', '__proto__', 'abyss_fake', '', null, 42]) {
      const badReplay = {
        ...baseReplay,
        options: {
          ...baseReplay.options,
          difficulty: badDiff as unknown as DifficultyId,
        },
      } as SimReplay;
      const res = RunelineSim.verifyReplay(badReplay);
      expect(res.ok).toBe(false);
      expect(res.isStandardRules).toBe(false);
      expect(res.error).toBeTruthy();
    }

    // verifyReplay detects cross-difficulty hash tampering
    const crossHash = RunelineSim.verifyReplay(simInk.exportReplay(), simAbyss.getStateHash());
    expect(crossHash.ok).toBe(false);
    expect(crossHash.hashMatched).toBe(false);

    // verifyReplay accepts all valid difficulty values under isStandardRules
    for (const sim of [simOmitted, simExplicitNormal, simInk, simAbyss]) {
      const res = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
      expect(res.ok).toBe(true);
      expect(res.hashMatched).toBe(true);
      expect(res.isStandardRules).toBe(true);
    }

    // Non-standard m0 run with valid difficulty verifies ok=true with isStandardRules=false
    const nonStdInk = new RunelineSim(9002, { difficulty: 'ink_tribulation' });
    const nonStdRes = RunelineSim.verifyReplay(nonStdInk.exportReplay(), nonStdInk.getStateHash());
    expect(nonStdRes.ok).toBe(true);
    expect(nonStdRes.hashMatched).toBe(true);
    expect(nonStdRes.isStandardRules).toBe(false);
  });

  it('scales enemy HP, armor bonus, gate baseHp/maxBaseHp, and boss telegraph duration per tier', () => {
    // 1) Base HP & maxBaseHp + heal cap check
    const sNorm = new RunelineSim(5101, { difficulty: 'normal', starterHeroes: ['jinge'] });
    const sInk = new RunelineSim(5101, { difficulty: 'ink_tribulation', starterHeroes: ['jinge'] });
    const sAbyss = new RunelineSim(5101, { difficulty: 'abyss_seal', starterHeroes: ['jinge'] });

    expect(sNorm.getSnapshot().baseHp).toBe(20);
    expect(sNorm.getSnapshot().maxBaseHp).toBe(20);
    expect(sInk.getSnapshot().baseHp).toBe(17);
    expect(sInk.getSnapshot().maxBaseHp).toBe(17);
    expect(sAbyss.getSnapshot().baseHp).toBe(14);
    expect(sAbyss.getSnapshot().maxBaseHp).toBe(14);

    // Healing rune (rune_jade_repair) must never exceed tier maxBaseHp (14) at full HP or after reward heal
    const healAbyss = new RunelineSim(5101, {
      difficulty: 'abyss_seal',
      starterHeroes: ['jinge'],
      starterRunes: ['rune_jade_repair'],
    });
    expect(healAbyss.getSnapshot().baseHp).toBe(14);
    expect(healAbyss.getSnapshot().maxBaseHp).toBe(14);

    const postLeakHealSim = new RunelineSim(5109, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['jinge'],
      unlockedRunes: ['rune_jade_repair'],
      enableRewards: true,
    });
    postLeakHealSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 100 && postLeakHealSim.getSnapshot().phase === 'wave'; t++) {
      postLeakHealSim.step(1);
    }
    const beforeHealSnap = postLeakHealSim.getSnapshot();
    expect(beforeHealSnap.phase).toBe('reward');
    expect(beforeHealSnap.baseHp).toBeLessThan(14);
    const repairIdx = beforeHealSnap.rewardChoices.findIndex((c) => c.runeId === 'rune_jade_repair');
    expect(repairIdx).toBeGreaterThanOrEqual(0);
    expect(postLeakHealSim.issueCommand({ type: 'pick_reward', choiceIndex: repairIdx })).toBe(true);
    const afterHealSnap = postLeakHealSim.getSnapshot();
    expect(afterHealSnap.baseHp).toBe(Math.min(14, beforeHealSnap.baseHp + 3));
    expect(afterHealSnap.maxBaseHp).toBe(14);

    // 2) Enemy HP & armor scaling on Wave 1 (ink_runner + stone_brute at hpScale = 1.0)
    const runnerDef = ENEMY_DEFS.ink_runner;
    const bruteDef = ENEMY_DEFS.stone_brute;
    expect(M0_WAVES[0]!.groups[0]!.enemyId).toBe('ink_runner');
    expect(M0_WAVES[0]!.groups[0]!.hpScale).toBe(1.0);

    for (const [sim, id] of [
      [sNorm, 'normal'],
      [sInk, 'ink_tribulation'],
      [sAbyss, 'abyss_seal'],
    ] as const) {
      const diff = DIFFICULTY_DEFS[id];
      sim.issueCommand({ type: 'start_wave' });
      sim.step(1);
      const firstRunner = sim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
      expect(firstRunner).toBeDefined();
      expect(firstRunner!.maxHp).toBe(Math.round(runnerDef.maxHp * 1.0 * diff.enemyHpMult));
      expect(firstRunner!.armor).toBe(runnerDef.armor + diff.enemyArmorBonus);
      expect(firstRunner!.effectiveArmor).toBe(runnerDef.armor + diff.enemyArmorBonus);

      // Step to t=7.6s when first stone_brute spawns
      sim.step(Math.round(TICK_RATE * 7.6));
      const brute = sim.getSnapshot().enemies.find((e) => e.type === 'stone_brute');
      expect(brute).toBeDefined();
      expect(brute!.maxHp).toBe(Math.round(bruteDef.maxHp * 1.0 * diff.enemyHpMult));
      expect(brute!.armor).toBe(bruteDef.armor + diff.enemyArmorBonus);
      expect(brute!.effectiveArmor).toBe(bruteDef.armor + diff.enemyArmorBonus);
    }

    // 3) Tighter boss red-telegraph interrupt window (1.20s / 0.96s / 0.78s), invariant enemy speed,
    //    and Boss Gate Shock (shatters 0/1/2 gateShield, or cracks 0/1/1 baseHp when unshielded)
    const measureBossTelegraphAndShock = (difficulty: DifficultyId, withShield: boolean) => {
      // Place a single low-DPS hero far on slot 7 so the boss completes its skill without being killed or interrupted
      const sim = new RunelineSim(5102, {
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['luodun'],
        starterRunes: withShield ? ['rune_emblem_shield'] : [],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });

      let initialTelegraph = 0;
      let telegraphTicks = 0;
      let shieldBeforeSkill = 0;
      let shieldAfterSkill = 0;
      let hpBeforeSkill = 0;
      let hpAfterSkill = 0;
      let eventShieldShock: number | undefined;
      let eventHpShock: number | undefined;
      let runnerProgAfter60 = 0;
      for (let t = 0; t < TICK_RATE * 30; t++) {
        const preSnap = sim.getSnapshot();
        sim.step(1);
        const snap = sim.getSnapshot();
        if (t === 59) {
          runnerProgAfter60 = snap.enemies.find((e) => e.type === 'ink_runner')?.progress ?? 0;
        }
        const evs = sim.drainEvents();
        const bossEv = evs.find((e) => e.type === 'boss_skill');
        if (bossEv && bossEv.type === 'boss_skill') {
          shieldBeforeSkill = preSnap.gateShield;
          shieldAfterSkill = snap.gateShield;
          hpBeforeSkill = preSnap.baseHp;
          hpAfterSkill = snap.baseHp;
          eventShieldShock = bossEv.gateShieldShock;
          eventHpShock = bossEv.gateHpShock;
          break;
        }
        const boss = snap.enemies.find((e) => e.isBoss);
        if (boss && boss.bossTelegraphTimer > 0) {
          if (initialTelegraph === 0) {
            initialTelegraph = boss.bossTelegraphTimer;
          }
          telegraphTicks += 1;
        }
      }
      return {
        initialTelegraph,
        telegraphTicks,
        shieldBeforeSkill,
        shieldAfterSkill,
        hpBeforeSkill,
        hpAfterSkill,
        eventShieldShock,
        eventHpShock,
        runnerProgAfter60,
      };
    };

    const telNormShield = measureBossTelegraphAndShock('normal', true);
    const telInkShield = measureBossTelegraphAndShock('ink_tribulation', true);
    const telAbyssShield = measureBossTelegraphAndShock('abyss_seal', true);

    expect(telNormShield.initialTelegraph).toBeCloseTo(1.2, 5);
    expect(telInkShield.initialTelegraph).toBeCloseTo(1.2 * 0.8, 5); // 0.96s
    expect(telAbyssShield.initialTelegraph).toBeCloseTo(1.2 * 0.65, 5); // 0.78s
    expect(telNormShield.telegraphTicks).toBeGreaterThan(telInkShield.telegraphTicks);
    expect(telInkShield.telegraphTicks).toBeGreaterThan(telAbyssShield.telegraphTicks);

    // Enemy march speed must stay invariant across tiers (no speed bloat that hands spam_ult free dangerRatio)
    expect(telInkShield.runnerProgAfter60).toBeCloseTo(telNormShield.runnerProgAfter60, 5);
    expect(telAbyssShield.runnerProgAfter60).toBeCloseTo(telNormShield.runnerProgAfter60, 5);

    // With gateShield from 盾(2) (luodun + rune_emblem_shield) + emblem (+2) = 5 shield:
    // uninterrupted boss skill shatters exact 0 / 1 / 2 shield without touching baseHp
    expect(telNormShield.shieldBeforeSkill).toBe(5);
    expect(telNormShield.shieldAfterSkill).toBe(5);
    expect(telNormShield.hpBeforeSkill - telNormShield.hpAfterSkill).toBe(0);
    expect(telNormShield.eventShieldShock).toBeUndefined();
    expect(telNormShield.eventHpShock).toBeUndefined();

    expect(telInkShield.shieldBeforeSkill).toBe(5);
    expect(telInkShield.shieldAfterSkill).toBe(4);
    expect(telInkShield.hpBeforeSkill - telInkShield.hpAfterSkill).toBe(0);
    expect(telInkShield.eventShieldShock).toBe(1);
    expect(telInkShield.eventHpShock).toBeUndefined();

    expect(telAbyssShield.shieldBeforeSkill).toBe(5);
    expect(telAbyssShield.shieldAfterSkill).toBe(3);
    expect(telAbyssShield.hpBeforeSkill - telAbyssShield.hpAfterSkill).toBe(0);
    expect(telAbyssShield.eventShieldShock).toBe(2);
    expect(telAbyssShield.eventHpShock).toBeUndefined();

    // Unshielded (gateShield === 0): uninterrupted boss skill cracks 0 / 1 / 1 baseHp
    const telNormBare = measureBossTelegraphAndShock('normal', false);
    const telInkBare = measureBossTelegraphAndShock('ink_tribulation', false);
    const telAbyssBare = measureBossTelegraphAndShock('abyss_seal', false);
    expect(telNormBare.hpBeforeSkill - telNormBare.hpAfterSkill).toBe(0);
    expect(telNormBare.eventHpShock).toBeUndefined();
    expect(telInkBare.hpBeforeSkill - telInkBare.hpAfterSkill).toBe(1);
    expect(telInkBare.eventHpShock).toBe(1);
    expect(telAbyssBare.hpBeforeSkill - telAbyssBare.hpAfterSkill).toBe(1);
    expect(telAbyssBare.eventHpShock).toBe(1);

    // 4) Armor break temporarily sets effectiveArmor=0, then restores def.armor + enemyArmorBonus on expiry
    const breakSim = new RunelineSim(5103, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_wave_charge'],
    });
    breakSim.issueCommand({ type: 'start_wave' });
    let brokeBoss = false;
    let restoredBossArmor = false;
    let trackedBossId = -1;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      breakSim.step(1);
      const snap = breakSim.getSnapshot();
      const jinge = snap.slots[0];
      const boss = snap.enemies.find((e) => e.isBoss);
      // Wait for boss red telegraph so jinge's ult prioritizes the boss cleanly
      if (!brokeBoss && boss && boss.bossTelegraphTimer > 0 && jinge && jinge.energy >= jinge.maxEnergy) {
        const expectedArmor = ENEMY_DEFS[boss.type].armor + DIFFICULTY_DEFS.ink_tribulation.enemyArmorBonus;
        expect(boss.armor).toBe(expectedArmor);
        expect(breakSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        const afterCast = breakSim.getSnapshot().enemies.find((e) => e.id === boss.id);
        expect(afterCast).toBeDefined();
        expect(afterCast!.armorBreakTimer).toBeGreaterThan(0);
        expect(afterCast!.effectiveArmor).toBe(0);
        trackedBossId = boss.id;
        brokeBoss = true;
      } else if (brokeBoss) {
        const tracked = snap.enemies.find((e) => e.id === trackedBossId);
        if (tracked && tracked.armorBreakTimer === 0) {
          const expectedArmor = ENEMY_DEFS[tracked.type].armor + DIFFICULTY_DEFS.ink_tribulation.enemyArmorBonus;
          expect(tracked.effectiveArmor).toBe(expectedArmor);
          restoredBossArmor = true;
          break;
        }
      }
    }
    expect(brokeBoss).toBe(true);
    expect(restoredBossArmor).toBe(true);
  });

  it('amplifies 破阵绝机 perfect ult bonus, deepens 过早散阵 early ult penalty, and preserves unarmored timing thresholds', () => {
    // 1) Regression guard: Ascension global enemyArmorBonus (+4/+7) must NOT relax leading-style
    //    timing thresholds on naturally unarmored ink_runner at dangerRatio ~0.50 (must stay 'early'!),
    //    while naturally armored mist_shade (def.armor > 0) still earns 'perfect' at dangerRatio ~0.50.
    for (const [diff, expectedEarlyMult, expectedPerfectMult] of [
      ['normal', 0.45, 1.5],
      ['ink_tribulation', 0.45 * 0.78, 1.6],
      ['abyss_seal', 0.45 * 0.55, 1.95],
    ] as const) {
      const unarmoredSim = new RunelineSim(5202, {
        difficulty: diff,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
      });
      unarmoredSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      unarmoredSim.issueCommand({ type: 'start_wave' });
      let checkedUnarmored = false;
      for (let t = 0; t < TICK_RATE * 30; t++) {
        unarmoredSim.step(1);
        const snap = unarmoredSim.getSnapshot();
        const leader = snap.enemies.reduce(
          (best, e) => (!best || e.dangerRatio > best.dangerRatio ? e : best),
          snap.enemies[0],
        );
        if (leader && leader.type === 'ink_runner' && leader.dangerRatio >= 0.495 && leader.dangerRatio <= 0.515) {
          expect(leader.armor).toBe(ENEMY_DEFS.ink_runner.armor + DIFFICULTY_DEFS[diff].enemyArmorBonus);
          const preview = unarmoredSim.previewUlt(7);
          expect(preview).not.toBeNull();
          expect(preview!.grade).toBe('early');
          expect(preview!.damageMult).toBeCloseTo(expectedEarlyMult, 6);
          expect(preview!.refundEnergy).toBe(0);
          checkedUnarmored = true;
          break;
        }
      }
      expect(checkedUnarmored).toBe(true);

      // Light-armor mist_shade (armor 8 < 40) must NOT qualify as heavy-armored free 破阵绝机 on leading-style ults
      const lightArmoredSim = new RunelineSim(5302, {
        difficulty: diff,
        waveSet: 'm1_full',
        startWave: 4,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
      });
      lightArmoredSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      lightArmoredSim.issueCommand({ type: 'start_wave' });
      let checkedLightArmored = false;
      for (let t = 0; t < TICK_RATE * 40; t++) {
        lightArmoredSim.step(1);
        const snap = lightArmoredSim.getSnapshot();
        const leader = snap.enemies.reduce(
          (best, e) => (!best || e.dangerRatio > best.dangerRatio ? e : best),
          snap.enemies[0],
        );
        if (leader && leader.type === 'mist_shade' && leader.dangerRatio >= 0.485 && leader.dangerRatio <= 0.515) {
          const preview = lightArmoredSim.previewUlt(7);
          expect(preview).not.toBeNull();
          expect(preview!.grade).toBe('early');
          expect(preview!.damageMult).toBeCloseTo(expectedEarlyMult, 6);
          checkedLightArmored = true;
          break;
        }
      }
      expect(checkedLightArmored).toBe(true);

      // Genuine heavy-armor stone_brute (armor 48 >= 40) still triggers 破阵绝机 at >=0.48 danger
      const armoredSim = new RunelineSim(5303, {
        difficulty: diff,
        waveSet: 'm0',
        startWave: 1,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
      });
      armoredSim.issueCommand({ type: 'start_wave' });
      let checkedArmored = false;
      for (let t = 0; t < TICK_RATE * 60; t++) {
        armoredSim.step(1);
        const snap = armoredSim.getSnapshot();
        const leader = snap.enemies.reduce(
          (best, e) => (!best || e.dangerRatio > best.dangerRatio ? e : best),
          snap.enemies[0],
        );
        if (leader && leader.type === 'stone_brute' && leader.dangerRatio >= 0.485 && leader.dangerRatio <= 0.55) {
          const preview = armoredSim.previewUlt(0);
          expect(preview).not.toBeNull();
          expect(preview!.grade).toBe('perfect');
          expect(preview!.damageMult).toBeCloseTo(expectedPerfectMult, 6);
          checkedArmored = true;
          break;
        }
      }
      expect(checkedArmored).toBe(true);
    }

    // 2) Instant ult (jinge, ignoreArmor=true) early & perfect dealt-damage ratio check
    const measureEarlyUlt = (difficulty: DifficultyId) => {
      const sim = new RunelineSim(8103, {
        difficulty,
        starterHeroes: ['jinge', 'chizhu', 'linyan'],
      });
      sim.issueCommand({ type: 'start_wave' });
      let previewMult = 0;
      let dealt = 0;
      for (let t = 0; t < TICK_RATE * 60; t++) {
        sim.step(1);
        sim.drainEvents();
        const jinge = sim.getSnapshot().slots[0];
        if (jinge && jinge.energy >= jinge.maxEnergy) {
          const preview = sim.previewUlt(0);
          if (preview && preview.grade === 'early') {
            previewMult = preview.damageMult;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
            const dmgEv = sim
              .drainEvents()
              .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
            expect(dmgEv && dmgEv.type === 'damage').toBe(true);
            dealt = dmgEv?.type === 'damage' ? dmgEv.amount : 0;
            break;
          }
        }
      }
      expect(previewMult).toBeGreaterThan(0);
      expect(dealt).toBeGreaterThan(0);
      return { previewMult, dealt };
    };

    const earlyNorm = measureEarlyUlt('normal');
    const earlyInk = measureEarlyUlt('ink_tribulation');
    const earlyAbyss = measureEarlyUlt('abyss_seal');

    expect(earlyNorm.previewMult).toBeCloseTo(0.45, 6);
    expect(earlyInk.previewMult).toBeCloseTo(0.45 * 0.78, 6);
    expect(earlyAbyss.previewMult).toBeCloseTo(0.45 * 0.55, 6);
    expect(earlyInk.dealt / earlyNorm.dealt).toBeCloseTo(0.78, 4);
    expect(earlyAbyss.dealt / earlyNorm.dealt).toBeCloseTo(0.55, 4);

    const measurePerfectUlt = (difficulty: DifficultyId, withPerfectEcho = false) => {
      const sim = new RunelineSim(5202, {
        difficulty,
        starterHeroes: ['jinge'],
        starterRunes: withPerfectEcho ? ['rune_wave_charge', 'rune_perfect_echo'] : ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const hero = snap.heroes[0]!;
        const leader = snap.enemies.reduce(
          (best, e) => (!best || e.dangerRatio > best.dangerRatio ? e : best),
          snap.enemies[0],
        );
        if (hero.energy >= hero.maxEnergy && leader && leader.dangerRatio >= 0.62) {
          break;
        }
      }
      const preview = sim.previewUlt(3);
      expect(preview).not.toBeNull();
      expect(preview!.grade).toBe('perfect');

      sim.drainEvents();
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
      const ultDmgs = sim
        .drainEvents()
        .filter((e): e is Extract<typeof e, { type: 'damage' }> => e.type === 'damage' && e.source === 'ult');
      expect(ultDmgs.length).toBeGreaterThan(0);
      return {
        previewMult: preview!.damageMult,
        firstDealt: ultDmgs[0]!.amount,
      };
    };

    const perfNorm = measurePerfectUlt('normal');
    const perfInk = measurePerfectUlt('ink_tribulation');
    const perfAbyss = measurePerfectUlt('abyss_seal');

    expect(perfNorm.previewMult).toBeCloseTo(1.5, 6);
    expect(perfInk.previewMult).toBeCloseTo(1.6, 6);
    expect(perfAbyss.previewMult).toBeCloseTo(1.95, 6);
    expect(perfInk.firstDealt / perfNorm.firstDealt).toBeCloseTo(1.6 / 1.5, 4);
    expect(perfAbyss.firstDealt / perfNorm.firstDealt).toBeCloseTo(1.95 / 1.5, 4);

    // Verify perfectUltBonusMult stacks additively with rune_perfect_echo
    const echoBonus = RUNE_DEFS.rune_perfect_echo.effects.perfectUltExtraMult ?? 0;
    const perfAbyssEcho = measurePerfectUlt('abyss_seal', true);
    expect(perfAbyssEcho.previewMult).toBeCloseTo(1.5 + echoBonus + 0.45, 6);

    // Premature early-ult self-refund suppression: 三曜回潮符 grants 0 refund on early casts across all difficulties
    const checkTriRefundOnEarly = (difficulty: DifficultyId) => {
      const sim = new RunelineSim(5308, {
        difficulty,
        starterHeroes: ['chizhu'],
        starterRunes: ['rune_ult_tri_refund', 'rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 20; t++) {
        sim.step(1);
        const p = sim.previewUlt(0);
        if (p && p.grade === 'early' && p.hitCount >= 3) {
          return p.refundEnergy;
        }
      }
      return -1;
    };
    // M13-2: premature 过早散阵 casts forfeit 三曜回潮符 refund across ALL difficulties (incl. Normal)
    expect(checkTriRefundOnEarly('normal')).toBe(0);
    expect(checkTriRefundOnEarly('ink_tribulation')).toBe(0);
    expect(checkTriRefundOnEarly('abyss_seal')).toBe(0);

    // 3) Delayed fire ult (chizhu detonateFireUlt) early & perfect dealt-damage ratio check
    const measureChizhuEarlyRaw = (difficulty: DifficultyId) => {
      const sim = new RunelineSim(5301, {
        difficulty,
        starterHeroes: ['chizhu'],
        starterRunes: ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        sim.drainEvents();
        const h = sim.getSnapshot().slots[0];
        if (h && h.energy >= h.maxEnergy && sim.previewUlt(0)?.grade === 'early') {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          for (let d = 0; d < TICK_RATE * 2; d++) {
            sim.step(1);
            const evs = sim.drainEvents();
            const dmgEv = evs.find((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'ult');
            const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
            if (imp && imp.type === 'ult_impact' && dmgEv && dmgEv.type === 'damage') {
              expect(imp.timingGrade).toBe('early');
              const armor = ENEMY_DEFS.ink_runner.armor + DIFFICULTY_DEFS[difficulty].enemyArmorBonus;
              return (dmgEv.amount * (100 + armor)) / 100;
            }
          }
          break;
        }
      }
      return 0;
    };

    const chizhuEarlyNorm = measureChizhuEarlyRaw('normal');
    const chizhuEarlyInk = measureChizhuEarlyRaw('ink_tribulation');
    const chizhuEarlyAbyss = measureChizhuEarlyRaw('abyss_seal');
    expect(chizhuEarlyNorm).toBeGreaterThan(0);
    expect(chizhuEarlyInk / chizhuEarlyNorm).toBeCloseTo(0.78, 4);
    expect(chizhuEarlyAbyss / chizhuEarlyNorm).toBeCloseTo(0.55, 4);

    const measureChizhuPerfectRaw = (difficulty: DifficultyId) => {
      const sim = new RunelineSim(5301, {
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['chizhu'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        const h = snap.slots[5];
        if (boss && boss.bossTelegraphTimer >= 0.65 && h && h.energy >= h.maxEnergy) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
          for (let d = 0; d < TICK_RATE * 2; d++) {
            sim.step(1);
            const evs = sim.drainEvents();
            const dmgEv = evs.find(
              (e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'ult' && e.enemyId === boss.id,
            );
            const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
            if (imp && imp.type === 'ult_impact' && dmgEv && dmgEv.type === 'damage') {
              expect(imp.timingGrade).toBe('perfect');
              const armor = ENEMY_DEFS[boss.type].armor + DIFFICULTY_DEFS[difficulty].enemyArmorBonus;
              return (dmgEv.amount * (100 + armor)) / 100;
            }
          }
          break;
        }
      }
      return 0;
    };

    const chizhuPerfNorm = measureChizhuPerfectRaw('normal');
    const chizhuPerfInk = measureChizhuPerfectRaw('ink_tribulation');
    const chizhuPerfAbyss = measureChizhuPerfectRaw('abyss_seal');
    expect(chizhuPerfNorm).toBeGreaterThan(0);
    expect(chizhuPerfInk / chizhuPerfNorm).toBeCloseTo(1.6 / 1.5, 4);
    expect(chizhuPerfAbyss / chizhuPerfNorm).toBeCloseTo(1.95 / 1.5, 4);
  });

  it('enforces 灵脉震荡 ult conflict (with combo & telegraph exemptions, non-self-conflict delayed fire) and 地形失位反噬', () => {
    // 1a) Ult Resonance Shock (灵脉震荡 / 灵脉冲突) on a non-early target + delayed fire conflict snapshot:
    //     Hero A (xingren, non-setup) sets ultResonanceTimer=3.0s.
    //     Hero B (chizhu with rune_ult_tri_refund) previewing a non-early, non-combo cluster sees
    //     ultConflict=true, label='灵脉冲突', exact 0.45x damageMult, 0 refund, and emits ult_impact.ultConflict=true.
    const conflictSim = new RunelineSim(5401, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['xingren', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_ult_tri_refund', 'rune_spring_surge'],
    });
    conflictSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    conflictSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    conflictSim.issueCommand({ type: 'start_wave' });
    let checkedConflict = false;
    let checkedDelayedConflictImpact = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      conflictSim.step(1);
      conflictSim.drainEvents();
      const snap = conflictSim.getSnapshot();
      const xingren = snap.slots[7];
      const chizhu = snap.slots[6];
      const beforePreview = chizhu && chizhu.energy >= chizhu.maxEnergy ? conflictSim.previewUlt(6) : null;
      if (
        xingren &&
        xingren.energy >= xingren.maxEnergy &&
        beforePreview &&
        beforePreview.grade !== 'early' &&
        beforePreview.hitCount >= 4
      ) {
        expect(snap.ultResonanceTimer).toBe(0);
        expect(beforePreview.ultConflict).toBeUndefined();

        expect(conflictSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const afterCast = conflictSim.getSnapshot();
        expect(afterCast.ultResonanceTimer).toBeCloseTo(3.0, 5);

        const duringPreview = conflictSim.previewUlt(6);
        expect(duringPreview).not.toBeNull();
        expect(duringPreview!.ultConflict).toBe(true);
        expect(duringPreview!.grade).toBe('early');
        expect(duringPreview!.label).toBe('灵脉冲突');
        expect(duringPreview!.damageMult).toBeCloseTo(0.45, 5);
        expect(duringPreview!.refundEnergy).toBe(0);
        checkedConflict = true;

        // Cast chizhu while resonance is active -> 0.25s delayed detonation must keep ultConflict=true!
        conflictSim.drainEvents();
        expect(conflictSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        for (let d = 0; d < TICK_RATE * 1; d++) {
          conflictSim.step(1);
          const imp = conflictSim
            .drainEvents()
            .find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            expect(imp.ultConflict).toBe(true);
            expect(imp.timingGrade).toBe('early');
            expect(imp.energyRefund).toBe(0);
            checkedDelayedConflictImpact = true;
            break;
          }
        }

        // After 3.0s (180 ticks) decay, ultResonanceTimer returns to 0 and conflict clears
        conflictSim.step(TICK_RATE * 3 + 1);
        expect(conflictSim.getSnapshot().ultResonanceTimer).toBe(0);
        const afterDecay = conflictSim.previewUlt(6);
        if (afterDecay) {
          expect(afterDecay.ultConflict).toBeUndefined();
        }
        break;
      }
    }
    expect(checkedConflict).toBe(true);
    expect(checkedDelayedConflictImpact).toBe(true);

    // 1b) Monotonicity guard: if the 2nd ult is ALREADY 'early' (0.45 * 0.55 = 0.2475x on abyss_seal),
    //     triggering 灵脉冲突 must NEVER boost its damageMult up to 0.45x!
    const earlyConflictSim = new RunelineSim(5405, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['xingren', 'chizhu'],
      starterRunes: ['rune_wave_charge'],
    });
    earlyConflictSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    earlyConflictSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    earlyConflictSim.issueCommand({ type: 'start_wave' });
    let checkedEarlyMonotonic = false;
    for (let t = 0; t < TICK_RATE * 20; t++) {
      earlyConflictSim.step(1);
      const snap = earlyConflictSim.getSnapshot();
      const xingren = snap.slots[7];
      const chizhu = snap.slots[6];
      const beforeEarly = chizhu && chizhu.energy >= chizhu.maxEnergy ? earlyConflictSim.previewUlt(6) : null;
      if (xingren && xingren.energy >= xingren.maxEnergy && beforeEarly && beforeEarly.grade === 'early') {
        expect(beforeEarly.damageMult).toBeCloseTo(0.45 * 0.55, 5);
        expect(earlyConflictSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const duringEarly = earlyConflictSim.previewUlt(6);
        expect(duringEarly).not.toBeNull();
        expect(duringEarly!.ultConflict).toBe(true);
        expect(duringEarly!.label).toBe('灵脉冲突');
        expect(duringEarly!.damageMult).toBeCloseTo(0.45 * 0.55, 5);
        checkedEarlyMonotonic = true;
        break;
      }
    }
    expect(checkedEarlyMonotonic).toBe(true);

    // 2) Combo exemption: linyan (setup freeze ult) sets ultResonanceTimer=3.0 AND ultSetupTimer>0 on >=2 enemies;
    //    chizhu chaining onto the frozen cluster is EXEMPT from 灵脉冲突 and earns 破阵绝机!
    const comboSim = new RunelineSim(5402, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['linyan', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    // Park both near the exit so they don't prematurely thin the approaching cluster before linyan freezes it
    comboSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    comboSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    comboSim.issueCommand({ type: 'start_wave' });
    let checkedComboExempt = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      comboSim.step(1);
      const snap = comboSim.getSnapshot();
      const linyan = snap.slots[7];
      const chizhu = snap.slots[6];
      const linPrev = linyan && linyan.energy >= linyan.maxEnergy ? comboSim.previewUlt(7) : null;
      if (
        linPrev &&
        linPrev.hitCount >= 4 &&
        linPrev.maxDangerRatio >= 0.35 &&
        chizhu &&
        chizhu.energy >= chizhu.maxEnergy
      ) {
        expect(comboSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        expect(comboSim.getSnapshot().ultResonanceTimer).toBeCloseTo(3.0, 5);
        const chainPreview = comboSim.previewUlt(6);
        expect(chainPreview).not.toBeNull();
        expect(chainPreview!.hitCount).toBeGreaterThanOrEqual(3);
        expect(chainPreview!.comboCount).toBeGreaterThanOrEqual(2);
        expect(chainPreview!.ultConflict).toBeUndefined();
        expect(chainPreview!.grade).toBe('perfect');
        checkedComboExempt = true;
        break;
      }
    }
    expect(checkedComboExempt).toBe(true);

    // 3a) Unmasked delayed fire non-self-conflict check (non-boss Wave 4, NO telegraph, NO combo):
    //     chizhu cast at ultResonanceTimer===0 sets timer=3.0 immediately, yet 0.25s later detonates
    //     while ultResonanceTimer>2.5 WITHOUT self-conflicting (zone.resonanceActive snapshotted false).
    const noSelfConflictSim = new RunelineSim(5406, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['chizhu'],
      starterRunes: ['rune_wave_charge'],
    });
    noSelfConflictSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    noSelfConflictSim.issueCommand({ type: 'start_wave' });
    let checkedDelayedNonSelfConflict = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      noSelfConflictSim.step(1);
      noSelfConflictSim.drainEvents();
      const snap = noSelfConflictSim.getSnapshot();
      const chizhu = snap.slots[7];
      const prev = chizhu && chizhu.energy >= chizhu.maxEnergy ? noSelfConflictSim.previewUlt(7) : null;
      if (prev && prev.grade !== 'early' && prev.hitCount >= 4) {
        expect(snap.ultResonanceTimer).toBe(0);
        expect(noSelfConflictSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        expect(noSelfConflictSim.getSnapshot().ultResonanceTimer).toBeCloseTo(3.0, 5);
        for (let d = 0; d < TICK_RATE * 1; d++) {
          noSelfConflictSim.step(1);
          const imp = noSelfConflictSim
            .drainEvents()
            .find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            expect(noSelfConflictSim.getSnapshot().ultResonanceTimer).toBeGreaterThan(2.5);
            expect(imp.ultConflict).toBeUndefined();
            expect(imp.timingGrade).not.toBe('early');
            checkedDelayedNonSelfConflict = true;
            break;
          }
        }
        break;
      }
    }
    expect(checkedDelayedNonSelfConflict).toBe(true);

    // 3b) Boss red-telegraph exemption: inside the 3.0s resonance window, interrupting a telegraphing boss
    //     must remain exempt from 灵脉冲突 and earn 破阵绝机.
    const telegraphExemptSim = new RunelineSim(5403, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    telegraphExemptSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    telegraphExemptSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    telegraphExemptSim.issueCommand({ type: 'start_wave' });
    let checkedTelegraphExempt = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      telegraphExemptSim.step(1);
      telegraphExemptSim.drainEvents();
      const snap = telegraphExemptSim.getSnapshot();
      const chizhu = snap.slots[5];
      const jinge = snap.slots[7];
      const boss = snap.enemies.find((e) => e.isBoss);
      if (
        boss &&
        boss.bossTelegraphTimer >= 0.65 &&
        chizhu &&
        chizhu.energy >= chizhu.maxEnergy &&
        jinge &&
        jinge.energy >= jinge.maxEnergy
      ) {
        expect(snap.ultResonanceTimer).toBe(0);
        expect(telegraphExemptSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        expect(telegraphExemptSim.getSnapshot().ultResonanceTimer).toBeCloseTo(3.0, 5);

        const bossIntPreview = telegraphExemptSim.previewUlt(7);
        expect(bossIntPreview).not.toBeNull();
        expect(bossIntPreview!.ultConflict).toBeUndefined();
        expect(bossIntPreview!.grade).toBe('perfect');
        checkedTelegraphExempt = true;
        break;
      }
    }
    expect(checkedTelegraphExempt).toBe(true);

    // 4) Mismatched Terrain Damage Penalty (地形失位反噬):
    //    Single-target jinge is 'ideal' on highland (slot 0 -> 1.00x across tiers)
    //    and 'neutral' on choke (slot 1 -> 0.88x on ink_tribulation, 0.80x on abyss_seal vs normal).
    const measureFirstBasicRaw = (difficulty: DifficultyId, moveToChoke: boolean) => {
      const sim = new RunelineSim(5404, {
        difficulty,
        waveSet: 'm0',
        starterHeroes: ['jinge'],
      });
      if (moveToChoke) {
        expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 })).toBe(true);
      }
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 20; t++) {
        sim.step(1);
        const dmgEv = sim
          .drainEvents()
          .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'basic');
        if (dmgEv && dmgEv.type === 'damage') {
          const armor = ENEMY_DEFS.ink_runner.armor + DIFFICULTY_DEFS[difficulty].enemyArmorBonus;
          return (dmgEv.amount * (100 + armor)) / 100;
        }
      }
      return 0;
    };

    const idealNorm = measureFirstBasicRaw('normal', false);
    const idealInk = measureFirstBasicRaw('ink_tribulation', false);
    const idealAbyss = measureFirstBasicRaw('abyss_seal', false);
    expect(idealNorm).toBeGreaterThan(0);
    expect(idealInk / idealNorm).toBeCloseTo(1.0, 4);
    expect(idealAbyss / idealNorm).toBeCloseTo(1.0, 4);

    const misNorm = measureFirstBasicRaw('normal', true);
    const misInk = measureFirstBasicRaw('ink_tribulation', true);
    const misAbyss = measureFirstBasicRaw('abyss_seal', true);
    expect(misNorm).toBeGreaterThan(0);
    expect(misInk / misNorm).toBeCloseTo(0.88, 4);
    expect(misAbyss / misNorm).toBeCloseTo(0.8, 4);
  });

  it(
    'plays multi-wave combat with bit-exact 60Hz verifyReplay across tiers/maps/endless and proves smart_ult outperforms spam_ult on ink_tribulation & abyss_seal',
    () => {
      // 1) Multi-wave m1_full combat (through Boss 1 镇崖石王) + 60Hz bit-exact verifyReplay
      //    on ink_tribulation, abyss_seal, and combined abyss_seal + youjian_ravine
      for (const [difficulty, mapId] of [
        ['ink_tribulation', undefined],
        ['abyss_seal', undefined],
        ['abyss_seal', 'youjian_ravine'],
      ] as const) {
        const sim = runWavesWithPolicy(8801, difficulty, 'smart_ult', 6, mapId);
        const snap = sim.getSnapshot();
        expect(snap.difficulty).toBe(difficulty);
        expect(snap.mapId).toBe(mapId ?? 'qingya_trail');
        expect(snap.maxBaseHp).toBe(DIFFICULTY_DEFS[difficulty].baseHp);
        expect(snap.wave).toBeGreaterThanOrEqual(5);

        const hash = sim.getStateHash();
        const replay = sim.exportReplay();
        expect(replay.options?.difficulty).toBe(difficulty);
        expect(replay.options?.mapId).toBe(mapId);
        const verified = RunelineSim.verifyReplay(replay, hash);
        expect(verified.ok).toBe(true);
        expect(verified.hashMatched).toBe(true);
        expect(verified.isStandardRules).toBe(true);
        expect(verified.wave).toBe(snap.wave);
        expect(verified.baseHp).toBe(snap.baseHp);
      }

      // 2) Combined abyss_seal + youjian_ravine + endlessMode (Wave 30 victory -> Wave 31) bit-exact replay round-trip
      const heroes3Star = [
        'jinge',
        'linyan',
        'chizhu',
        'xingren',
        'bingzhang',
        'shuangxing',
        'hanfeng',
        'yingfeng',
      ].flatMap((id) => Array(9).fill(id));
      const endlessSim = new RunelineSim(7777, {
        difficulty: 'abyss_seal',
        mapId: 'youjian_ravine',
        waveSet: 'm1_full',
        startWave: 30,
        starterHeroes: heroes3Star,
        bonusTagCounts: { 锋: 6, 霜: 6, 焰: 6, 盾: 6, 星: 6, 影: 6 },
        starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone', 'rune_jade_repair'],
      });
      arrangeBoardPlacement(endlessSim, BUILD_ARCHETYPES.frost_shatter, 'optimal');
      expect(endlessSim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 140 && endlessSim.getSnapshot().phase === 'wave'; t += 6) {
        endlessSim.step(6);
        endlessSim.drainEvents();
        decideAndCastUlt(endlessSim, 'smart_ult');
      }
      expect(endlessSim.getSnapshot().phase).toBe('victory');
      expect(endlessSim.issueCommand({ type: 'enter_endless' })).toBe(true);
      expect(endlessSim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 15 && endlessSim.getSnapshot().phase === 'wave'; t += 6) {
        endlessSim.step(6);
        endlessSim.drainEvents();
        decideAndCastUlt(endlessSim, 'smart_ult');
      }
      const w31Snap = endlessSim.getSnapshot();
      expect(w31Snap.endlessMode).toBe(true);
      expect(w31Snap.wave).toBe(31);
      expect(w31Snap.difficulty).toBe('abyss_seal');
      expect(w31Snap.mapId).toBe('youjian_ravine');
      const endlessVerified = RunelineSim.verifyReplay(endlessSim.exportReplay(), endlessSim.getStateHash());
      expect(endlessVerified.ok).toBe(true);
      expect(endlessVerified.hashMatched).toBe(true);
      expect(endlessVerified.endlessMode).toBe(true);

      // 3) Controlled multi-seed m1_full Waves 1-7 (through Boss 1 镇崖石王 + Wave 7) on ink_tribulation & abyss_seal:
      //    smart_ult decisively beats spam_ult and no_ult on clears, gate HP, leaks, ult grades, and boss interrupts
      const seeds = makeSeedList(202611, 5);
      for (const difficulty of ['ink_tribulation', 'abyss_seal'] as const) {
        const evalPolicy = (policy: UltPolicy) => {
          let clears = 0;
          let hpSum = 0;
          let leakSum = 0;
          let perfRateSum = 0;
          let earlyRateSum = 0;
          let bossInterrupts = 0;

          for (const seed of seeds) {
            const sim = new RunelineSim(seed, {
              waveSet: 'm1_full',
              difficulty,
              starterHeroes: ['jinge', 'chizhu', 'linyan'],
              enableDraft: false,
              enableRewards: false,
            });
            const waveGoal = difficulty === 'ink_tribulation' ? 9 : 7;
            for (let w = 0; w < waveGoal; w++) {
              if (sim.getSnapshot().phase !== 'prep') break;
              expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
              for (let t = 0; t < TICK_RATE * 140 && sim.getSnapshot().phase === 'wave'; t++) {
                sim.step(1);
                for (const ev of sim.drainEvents()) {
                  if (ev.type === 'boss_interrupted') bossInterrupts += 1;
                }
                decideAndCastUlt(sim, policy);
                for (const ev of sim.drainEvents()) {
                  if (ev.type === 'boss_interrupted') bossInterrupts += 1;
                }
              }
            }
            const end = sim.getSnapshot();
            if (end.phase !== 'defeat' && end.wave >= waveGoal + 1) clears += 1;
            hpSum += end.baseHp;
            leakSum += end.stats.enemiesLeaked;
            perfRateSum += end.stats.ultCasts > 0 ? end.stats.perfectUlts / end.stats.ultCasts : 0;
            earlyRateSum += end.stats.ultCasts > 0 ? end.stats.earlyUlts / end.stats.ultCasts : 0;
          }
          return { clears, hpSum, leakSum, perfRateSum, earlyRateSum, bossInterrupts };
        };

        const smart = evalPolicy('smart_ult');
        const spam = evalPolicy('spam_ult');
        const noUlt = evalPolicy('no_ult');

        expect(smart.clears).toBe(seeds.length);
        expect(spam.clears).toBeLessThan(smart.clears);
        expect(noUlt.clears).toBe(0);
        expect(smart.hpSum).toBeGreaterThan(spam.hpSum);
        expect(smart.leakSum).toBeLessThan(spam.leakSum);
        expect(smart.perfRateSum).toBeGreaterThan(spam.perfRateSum);
        expect(spam.earlyRateSum).toBeGreaterThan(smart.earlyRateSum);
        expect(smart.bossInterrupts).toBeGreaterThan(spam.bossInterrupts);
      }
    },
    25_000,
  );

  it('M8-1: enforces Shielded Vanguard, Frost Resilience (with repeat-freeze DR), Veiled Raiders + universal AoE reveal, and status-sealable Deathward Pulse', () => {
    // 1) Shielded Vanguard & Frost Resilience on Tier 2 / Tier 3 vs Tier 1
    const s1 = new RunelineSim(8101, { difficulty: 'normal', waveSet: 'm1_full', starterHeroes: ['jinge'] });
    const s2 = new RunelineSim(8101, { difficulty: 'ink_tribulation', waveSet: 'm1_full', starterHeroes: ['jinge'] });
    const s3 = new RunelineSim(8101, { difficulty: 'abyss_seal', waveSet: 'm1_full', starterHeroes: ['jinge'] });
    for (const sim of [s1, s2, s3]) {
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });
      sim.step(Math.round(TICK_RATE * 7.6));
    }
    const r1 = s1.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const r2 = s2.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const r3 = s3.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    expect(r1.ccResist).toBe(0);
    expect(r2.ccResist).toBeCloseTo(0.18, 4);
    expect(r3.ccResist).toBeCloseTo(0.2, 4);

    const b1 = s1.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    const b2 = s2.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    const b3 = s3.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    expect(b1.maxShield).toBe(0);
    expect(b2.maxShield).toBe(Math.round(b2.maxHp * 0.18));
    expect(b3.maxShield).toBe(Math.round(b3.maxHp * 0.19));
    expect(b3.hasDeathward).toBe(true);
    expect(b2.hasDeathward).toBe(false);

    // 2) Repeat-freeze diminishing returns within 6s on Tier 2 (second freeze duration is halved)
    const frSim = new RunelineSim(8102, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5, // High-HP Wave 5 brutes/boss survive both ults cleanly
      starterHeroes: ['linyan', 'bingzhang'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    frSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // spring
    frSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 }); // spring
    frSim.issueCommand({ type: 'start_wave' });
    // Charge ults until both ready and a high-HP stone_brute/boss is inside both ult clusters
    for (let t = 0; t < TICK_RATE * 30; t++) {
      frSim.step(1);
      frSim.drainEvents();
      const snap = frSim.getSnapshot();
      const s2h = snap.slots[2];
      const s5h = snap.slots[5];
      if (s2h && s5h && s2h.energy >= s2h.maxEnergy && s5h.energy >= s5h.maxEnergy && snap.enemies.some((e) => e.hp > 200)) {
        break;
      }
    }
    const firstCastOk = frSim.issueCommand({ type: 'cast_ult', slotIndex: 2 });
    expect(firstCastOk).toBe(true);
    const frozenAfter1 = frSim.getSnapshot().enemies.find((e) => e.freezeTimer > 0 && e.hp > 150);
    expect(frozenAfter1).toBeDefined();
    const targetId = frozenAfter1!.id;
    const firstDur = frozenAfter1!.freezeTimer;
    // Wait until freeze expires (< 2s, still well inside 6s repeat-freeze window)
    for (let t = 0; t < TICK_RATE * 2; t++) {
      frSim.step(1);
      frSim.drainEvents();
      const cur = frSim.getSnapshot().enemies.find((e) => e.id === targetId);
      if (!cur || cur.freezeTimer <= 0) break;
    }
    const secondCastOk = frSim.issueCommand({ type: 'cast_ult', slotIndex: 5 });
    expect(secondCastOk).toBe(true);
    const frozenAfter2 = frSim.getSnapshot().enemies.find((e) => e.id === targetId);
    expect(frozenAfter2).toBeDefined();
    expect(frozenAfter2!.freezeTimer).toBeGreaterThan(0);
    expect(frozenAfter2!.freezeTimer).toBeLessThan(firstDur * 0.65);

    // 3) Veiled Raiders (Abyss Tier 3) + Universal AoE Reveal by non-detector splash hero (chizhu)
    const veilSim = new RunelineSim(8103, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 15, // Wave 15 has ember_mite, elite_warden, and scroll_summoner alongside visible gale_moth
      starterHeroes: ['chizhu'], // non-detector splash hero
    });
    veilSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    veilSim.issueCommand({ type: 'start_wave' });
    let sawVeiledEnemy = false;
    let sawAoERevealedVeiled = false;
    for (let t = 0; t < TICK_RATE * 25; t++) {
      veilSim.step(1);
      veilSim.drainEvents();
      const enemies = veilSim.getSnapshot().enemies;
      for (const e of enemies) {
        if ((e.veiledTimer ?? 0) > 0 && e.isStealth) sawVeiledEnemy = true;
        if ((e.veiledTimer ?? 0) > 0 && !e.isStealth && e.revealedTimer > 0) sawAoERevealedVeiled = true;
      }
      if (sawVeiledEnemy && sawAoERevealedVeiled) break;
    }
    expect(sawVeiledEnemy).toBe(true);
    expect(sawAoERevealedVeiled).toBe(true);

    // 4) Deathward Pulse on Abyss Tier 3: unmarked kill pulses shield to allies; burn/vuln-marked kill seals Deathward!
    const unmarkedSim = new RunelineSim(8104, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['jinge', 'jinge', 'jinge', 'xingren', 'xingren', 'xingren'], // pure non-status basic killers
    });
    const markedSim = new RunelineSim(8104, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['chizhu', 'chizhu', 'chizhu', 'moyu', 'moyu', 'moyu'], // burn + vuln status markers
    });
    unmarkedSim.issueCommand({ type: 'start_wave' });
    markedSim.issueCommand({ type: 'start_wave' });
    let unmarkedPulses = 0;
    let markedPulses = 0;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      if (unmarkedSim.getSnapshot().phase === 'wave') {
        unmarkedSim.step(1);
        for (const ev of unmarkedSim.drainEvents()) {
          if (ev.type === 'deathward_pulse') unmarkedPulses += 1;
        }
      }
      if (markedSim.getSnapshot().phase === 'wave') {
        markedSim.step(1);
        for (const ev of markedSim.drainEvents()) {
          if (ev.type === 'deathward_pulse') markedPulses += 1;
        }
      }
    }
    expect(unmarkedPulses).toBeGreaterThan(0);
    expect(markedPulses).toBe(0);

    // 5) Shield shatter discipline on Tier 2 (破阵绝机 2.0× vs 灵脉冲突 1.0×) + Boss skill veiling on Tier 3
    const shatterConflict = new RunelineSim(8105, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['xingren', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    const shatterPerf = new RunelineSim(8105, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['linyan'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    shatterConflict.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    shatterConflict.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    shatterConflict.issueCommand({ type: 'start_wave' });
    shatterPerf.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    shatterPerf.issueCommand({ type: 'start_wave' });

    let conflictShatterRatio = 0;
    let perfShatterRatio = 0;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      shatterConflict.step(1);
      shatterConflict.drainEvents();
      const snap = shatterConflict.getSnapshot();
      const x = snap.slots[6];
      const j = snap.slots[7];
      const boss = snap.enemies.find((e) => e.isBoss && e.shield > 200);
      if (boss && !snap.anyBossTelegraph && x && x.energy >= x.maxEnergy && j && j.energy >= j.maxEnergy) {
        shatterConflict.issueCommand({ type: 'cast_ult', slotIndex: 6 }); // sets 2.0s ultResonanceTimer
        shatterConflict.drainEvents();
        const bossMid = shatterConflict.getSnapshot().enemies.find((e) => e.id === boss.id);
        const pv = shatterConflict.previewUlt(7);
        if (bossMid && bossMid.shield > 180 && pv && pv.ultConflict && Math.hypot(pv.x - bossMid.x, pv.y - bossMid.y) <= pv.radius) {
          const shBefore = bossMid.shield;
          shatterConflict.issueCommand({ type: 'cast_ult', slotIndex: 7 });
          const dmgEv = shatterConflict
            .drainEvents()
            .find((e): e is Extract<typeof e, { type: 'damage' }> => e.type === 'damage' && e.enemyId === boss.id && e.source === 'ult');
          const bossAfter = shatterConflict.getSnapshot().enemies.find((e) => e.id === boss.id)!;
          if (dmgEv && shBefore > bossAfter.shield) {
            conflictShatterRatio = (shBefore - bossAfter.shield) / dmgEv.amount;
          }
          break;
        }
      }
    }
    for (let t = 0; t < TICK_RATE * 35; t++) {
      shatterPerf.step(1);
      shatterPerf.drainEvents();
      const snap = shatterPerf.getSnapshot();
      const j = snap.slots[7];
      const boss = snap.enemies.find((e) => e.isBoss && e.shield > 300);
      const pv = j && j.energy >= j.maxEnergy ? shatterPerf.previewUlt(7) : null;
      if (boss && pv && pv.grade === 'perfect' && Math.hypot(pv.x - boss.x, pv.y - boss.y) <= pv.radius) {
        const shBefore = boss.shield;
        shatterPerf.issueCommand({ type: 'cast_ult', slotIndex: 7 });
        const dmgEv = shatterPerf
          .drainEvents()
          .find((e): e is Extract<typeof e, { type: 'damage' }> => e.type === 'damage' && e.enemyId === boss.id && e.source === 'ult');
        const bossAfter = shatterPerf.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        if (dmgEv && shBefore > bossAfter.shield) {
          perfShatterRatio = (shBefore - bossAfter.shield) / dmgEv.amount;
        }
        break;
      }
    }
    expect(conflictShatterRatio).toBeCloseTo(1.0, 2);
    expect(perfShatterRatio).toBeCloseTo(2.0, 2);

    // Boss uninterrupted skill on Tier 3 veils nearby non-boss allies
    const bossVeilSim = new RunelineSim(8106, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['luodun'],
    });
    bossVeilSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    bossVeilSim.issueCommand({ type: 'start_wave' });
    let sawBossSkillVeil = false;
    for (let t = 0; t < TICK_RATE * 25; t++) {
      bossVeilSim.step(1);
      const evs = bossVeilSim.drainEvents();
      if (evs.some((e) => e.type === 'boss_skill')) {
        const allies = bossVeilSim.getSnapshot().enemies.filter((e) => !e.isBoss && (e.veiledTimer ?? 0) > 0);
        if (allies.length > 0) sawBossSkillVeil = true;
        break;
      }
    }
    expect(sawBossSkillVeil).toBe(true);

    // 6) Bit-exact replay integrity with all M8-1 affixes active
    const vr = RunelineSim.verifyReplay(unmarkedSim.exportReplay(), unmarkedSim.getStateHash());
    expect(vr.ok).toBe(true);
    expect(vr.hashMatched).toBe(true);
  });
});
