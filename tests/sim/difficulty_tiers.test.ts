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
      name: '寻常',
      enemyHpMult: 1.0,
      enemyArmorBonus: 0,
      enemySpeedMult: 1.0,
      bossTelegraphMult: 1.0,
      bossSkillEnergyDrain: 0,
      perfectUltBonusMult: 0,
      earlyUltDamageMult: 1.0,
      baseHp: 20,
    });
    expect(DIFFICULTY_DEFS.ink_tribulation).toMatchObject({
      id: 'ink_tribulation',
      name: '墨劫',
      enemyHpMult: 1.15,
      enemyArmorBonus: 4,
      enemySpeedMult: 1.07,
      bossTelegraphMult: 0.8,
      bossSkillEnergyDrain: 8,
      perfectUltBonusMult: 0.12,
      earlyUltDamageMult: 0.78,
      baseHp: 16,
    });
    expect(DIFFICULTY_DEFS.abyss_seal).toMatchObject({
      id: 'abyss_seal',
      name: '绝境',
      enemyHpMult: 1.24,
      enemyArmorBonus: 7,
      enemySpeedMult: 1.12,
      bossTelegraphMult: 0.65,
      bossSkillEnergyDrain: 15,
      perfectUltBonusMult: 0.25,
      earlyUltDamageMult: 0.55,
      baseHp: 14,
    });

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
    expect(sInk.getSnapshot().baseHp).toBe(16);
    expect(sInk.getSnapshot().maxBaseHp).toBe(16);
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

    // 3) Tighter boss red-telegraph interrupt window (1.20s / 0.96s / 0.78s), faster enemy speed, and boss skill energy drain
    const measureBossTelegraphAndDrain = (difficulty: DifficultyId) => {
      // Use a single hero placed far on slot 7 so boss is never interrupted before completing its skill
      const sim = new RunelineSim(5102, {
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['luodun'],
        starterRunes: ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });

      let initialTelegraph = 0;
      let telegraphTicks = 0;
      let energyBeforeSkill = 0;
      let energyAfterSkill = 0;
      let runnerProgAfter60 = 0;
      for (let t = 0; t < TICK_RATE * 30; t++) {
        const preSnap = sim.getSnapshot();
        const preHero = preSnap.slots[7]!;
        sim.step(1);
        const snap = sim.getSnapshot();
        if (t === 59) {
          runnerProgAfter60 = snap.enemies.find((e) => e.type === 'ink_runner')?.progress ?? 0;
        }
        const evs = sim.drainEvents();
        if (evs.some((e) => e.type === 'boss_skill')) {
          energyBeforeSkill = preHero.energy;
          energyAfterSkill = snap.slots[7]!.energy;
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
      return { initialTelegraph, telegraphTicks, energyBeforeSkill, energyAfterSkill, runnerProgAfter60 };
    };

    const telNorm = measureBossTelegraphAndDrain('normal');
    const telInk = measureBossTelegraphAndDrain('ink_tribulation');
    const telAbyss = measureBossTelegraphAndDrain('abyss_seal');

    expect(telNorm.initialTelegraph).toBeCloseTo(1.2, 5);
    expect(telInk.initialTelegraph).toBeCloseTo(1.2 * 0.8, 5); // 0.96s
    expect(telAbyss.initialTelegraph).toBeCloseTo(1.2 * 0.65, 5); // 0.78s
    expect(telNorm.telegraphTicks).toBeGreaterThan(telInk.telegraphTicks);
    expect(telInk.telegraphTicks).toBeGreaterThan(telAbyss.telegraphTicks);

    // Enemy tempo scaling: ink_tribulation +7% speed, abyss_seal +12% speed
    expect(telInk.runnerProgAfter60 / telNorm.runnerProgAfter60).toBeCloseTo(1.07, 2);
    expect(telAbyss.runnerProgAfter60 / telNorm.runnerProgAfter60).toBeCloseTo(1.12, 2);

    // Uninterrupted boss skill drains exact 0 / 8 / 15 energy from nearest heroes in normal / ink_tribulation / abyss_seal
    expect(telNorm.energyBeforeSkill - telNorm.energyAfterSkill).toBeLessThan(0.5);
    expect(telInk.energyBeforeSkill - telInk.energyAfterSkill).toBeCloseTo(8, 0);
    expect(telAbyss.energyBeforeSkill - telAbyss.energyAfterSkill).toBeCloseTo(15, 0);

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
    // 1) Regression guard: Ascension global enemyArmorBonus (+4/+8) must NOT relax leading-style
    //    timing thresholds on naturally unarmored ink_runner at dangerRatio ~0.50 (must stay 'early'!),
    //    while naturally armored mist_shade (def.armor > 0) still earns 'perfect' at dangerRatio ~0.50.
    for (const [diff, expectedEarlyMult, expectedPerfectMult] of [
      ['normal', 0.45, 1.5],
      ['ink_tribulation', 0.45 * 0.78, 1.62],
      ['abyss_seal', 0.45 * 0.55, 1.75],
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

      const armoredSim = new RunelineSim(5302, {
        difficulty: diff,
        waveSet: 'm1_full',
        startWave: 4,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
      });
      armoredSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      armoredSim.issueCommand({ type: 'start_wave' });
      let checkedArmored = false;
      for (let t = 0; t < TICK_RATE * 40; t++) {
        armoredSim.step(1);
        const snap = armoredSim.getSnapshot();
        const leader = snap.enemies.reduce(
          (best, e) => (!best || e.dangerRatio > best.dangerRatio ? e : best),
          snap.enemies[0],
        );
        if (leader && leader.type === 'mist_shade' && leader.dangerRatio >= 0.485 && leader.dangerRatio <= 0.54) {
          const preview = armoredSim.previewUlt(7);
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
    expect(perfInk.previewMult).toBeCloseTo(1.62, 6);
    expect(perfAbyss.previewMult).toBeCloseTo(1.75, 6);
    expect(perfInk.firstDealt / perfNorm.firstDealt).toBeCloseTo(1.62 / 1.5, 4);
    expect(perfAbyss.firstDealt / perfNorm.firstDealt).toBeCloseTo(1.75 / 1.5, 4);

    // Verify perfectUltBonusMult stacks additively with rune_perfect_echo
    const echoBonus = RUNE_DEFS.rune_perfect_echo.effects.perfectUltExtraMult ?? 0;
    const perfAbyssEcho = measurePerfectUlt('abyss_seal', true);
    expect(perfAbyssEcho.previewMult).toBeCloseTo(1.5 + echoBonus + 0.25, 6);

    // Ascension early-ult self-refund suppression: 三曜回潮符 grants 28 refund on normal early >=3 hits, but 0 on abyss_seal early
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
    expect(checkTriRefundOnEarly('normal')).toBeGreaterThanOrEqual(28);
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
    expect(chizhuPerfInk / chizhuPerfNorm).toBeCloseTo(1.62 / 1.5, 4);
    expect(chizhuPerfAbyss / chizhuPerfNorm).toBeCloseTo(1.75 / 1.5, 4);
  });

  it(
    'plays multi-wave combat with bit-exact 60Hz verifyReplay across tiers/maps/endless and proves smart_ult outperforms spam_ult on ink_tribulation',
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

      // 3) Controlled multi-seed m1_full Waves 1-5 (through Boss 1 镇崖石王) on ink_tribulation & abyss_seal:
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
            for (let w = 0; w < 5; w++) {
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
            if (end.phase !== 'defeat' && end.wave >= 6) clears += 1;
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
});
