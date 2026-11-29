import { describe, expect, it } from 'vitest';
import { DIFFICULTY_DEFS, ENEMY_DEFS, RUNE_DEFS, RunelineSim, TICK_RATE, type DifficultyId } from '../../src/sim';
import { computeRewardImpact } from '../../src/ui/rewardPreview';

describe('4-Axis Strict Quality Audit Round 2 — Regression Repro Suite', () => {
  it('[P0 Defect #1] blocks early/conflicted ults from painting ultSetupTimer and limits resonance combo exemption to 1 follow-up', () => {
    // 1a) Early cast of jinge (armor break) must NOT arm ultSetupTimer so Hero 2 cannot immediately bypass 灵脉冲突
    const earlySetupSim = new RunelineSim(9201, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['jinge', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    earlySetupSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    earlySetupSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    earlySetupSim.issueCommand({ type: 'start_wave' });

    let checkedEarlyNoSetup = false;
    for (let t = 0; t < TICK_RATE * 25; t++) {
      earlySetupSim.step(1);
      const snap = earlySetupSim.getSnapshot();
      const jinge = snap.slots[7];
      const xingren = snap.slots[6];
      const jp = jinge && jinge.energy >= jinge.maxEnergy ? earlySetupSim.previewUlt(7) : null;
      if (jp && jp.grade === 'early' && jp.hitCount >= 2 && xingren && xingren.energy >= xingren.maxEnergy) {
        expect(earlySetupSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const xp = earlySetupSim.previewUlt(6);
        expect(xp).not.toBeNull();
        expect(xp!.comboCount).toBe(0);
        expect(xp!.ultConflict).toBe(true);
        checkedEarlyNoSetup = true;
        break;
      }
    }
    expect(checkedEarlyNoSetup).toBe(true);

    // 1b) After a valid non-early setup ult (linyan), Hero 2 (xingren) gets 1 combo-exempt follow-up,
    //     and Hero 3 (yingfeng) dumping a 3rd ult inside the same resonance window hits 灵脉冲突!
    const dumpSim = new RunelineSim(9202, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['linyan', 'xingren', 'yingfeng'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    dumpSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    dumpSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    dumpSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    dumpSim.issueCommand({ type: 'start_wave' });

    let checkedSingleComboCap = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      dumpSim.step(1);
      const snap = dumpSim.getSnapshot();
      const h0 = snap.slots[7];
      const h1 = snap.slots[6];
      const h2 = snap.slots[5];
      const lp = h0 && h0.energy >= h0.maxEnergy ? dumpSim.previewUlt(7) : null;
      if (
        lp &&
        lp.grade !== 'early' &&
        lp.hitCount >= 4 &&
        lp.maxDangerRatio >= 0.38 &&
        h1 &&
        h1.energy >= h1.maxEnergy &&
        h2 &&
        h2.energy >= h2.maxEnergy
      ) {
        // Hero 1 (linyan) valid setup ult
        expect(dumpSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        // Hero 2 (xingren) chains onto frozen pack -> combo-exempt!
        const p2 = dumpSim.previewUlt(6);
        expect(p2).not.toBeNull();
        expect(p2!.comboCount).toBeGreaterThanOrEqual(2);
        expect(p2!.ultConflict).toBeUndefined();
        expect(dumpSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);

        // Hero 3 (yingfeng) immediately trying to dump a 3rd ult inside the resonance window -> MUST trigger 灵脉冲突!
        const p3 = dumpSim.previewUlt(5);
        expect(p3).not.toBeNull();
        expect(p3!.ultConflict).toBe(true);
        checkedSingleComboCap = true;
        break;
      }
    }
    expect(checkedSingleComboCap).toBe(true);
  });

  it('[P0 Defect #2] gates ult shield/ally-energy utility on early/conflict casts and spills excess boss gate shock into baseHp', () => {
    // 2a) Early cast by xuanpan with 盾(4) + 星(4) must NOT grant gate shield or ally energy on Ascension
    const spamShieldSim = new RunelineSim(9203, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['xuanpan', 'luodun', 'bingzhang', 'jinge', 'shuangxing', 'xingren'],
      starterRunes: ['rune_wave_charge'],
    });
    spamShieldSim.issueCommand({ type: 'start_wave' });
    let checkedNoEarlyUtility = false;
    for (let t = 0; t < TICK_RATE * 20; t++) {
      spamShieldSim.step(1);
      const snap = spamShieldSim.getSnapshot();
      const xuanpan = snap.slots[0];
      const ally = snap.slots[1];
      const xp = xuanpan && xuanpan.energy >= xuanpan.maxEnergy ? spamShieldSim.previewUlt(0) : null;
      if (xp && xp.grade === 'early' && ally && ally.energy < 80) {
        const shieldBefore = snap.gateShield;
        const allyEnergyBefore = ally.energy;
        expect(spamShieldSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        const after = spamShieldSim.getSnapshot();
        expect(after.gateShield).toBe(shieldBefore);
        expect(after.slots[1]!.energy).toBeCloseTo(allyEnergyBefore, 5);
        checkedNoEarlyUtility = true;
        break;
      }
    }
    expect(checkedNoEarlyUtility).toBe(true);

    // 2b) On abyss_seal (bossSkillGateShock = 2), having only 1 gateShield must shatter that 1 shield AND spill 1 baseHp damage!
    const spilloverSim = new RunelineSim(5102, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_ult_shield', 'rune_wave_charge'], // starts with 0 shield; 1 perfect jinge ult grants exact +1 shield
    });
    spilloverSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    spilloverSim.issueCommand({ type: 'start_wave' });
    expect(spilloverSim.getSnapshot().gateShield).toBe(0);

    let grantedSingleShield = false;
    let checkedSpillover = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      const pre = spilloverSim.getSnapshot();
      const jinge = pre.slots[7];
      // Cast 1 perfect ult while boss is NOT telegraphing so rune_ult_shield grants exact +1 gateShield
      if (!grantedSingleShield && !pre.anyBossTelegraph && jinge && jinge.energy >= jinge.maxEnergy) {
        const p = spilloverSim.previewUlt(7);
        if (p && p.grade === 'perfect') {
          expect(spilloverSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
          expect(spilloverSim.getSnapshot().gateShield).toBe(1);
          grantedSingleShield = true;
          spilloverSim.drainEvents();
          continue;
        }
      }
      spilloverSim.step(1);
      const post = spilloverSim.getSnapshot();
      const ev = spilloverSim.drainEvents().find((e) => e.type === 'boss_skill');
      if (grantedSingleShield && ev && ev.type === 'boss_skill') {
        expect(pre.gateShield).toBe(1);
        expect(post.gateShield).toBe(0);
        expect(pre.baseHp - post.baseHp).toBe(1);
        expect(ev.gateShieldShock).toBe(1);
        expect(ev.gateHpShock).toBe(1);
        checkedSpillover = true;
        break;
      }
    }
    expect(grantedSingleShield).toBe(true);
    expect(checkedSpillover).toBe(true);
  });

  it('[P0 Defect #3] keys jinge, chiwei, and rune_pierce_stone anti-armor bonuses off natural ENEMY_DEFS armor, not Ascension armor bonus', () => {
    const measureRawBasicOnRunner = (
      difficulty: DifficultyId,
      heroId: 'jinge' | 'chiwei' | 'chizhu',
      runes: ('rune_pierce_stone')[],
      hitIndex: number,
    ) => {
      const sim = new RunelineSim(9901, {
        difficulty,
        waveSet: 'm0',
        starterHeroes: [heroId],
        starterRunes: runes,
      });
      sim.issueCommand({ type: 'start_wave' });
      let seen = 0;
      for (let t = 0; t < TICK_RATE * 20; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === heroId && ev.source === 'basic') {
            seen++;
            if (seen === hitIndex) {
              const effArmor =
                (ENEMY_DEFS.ink_runner.armor + DIFFICULTY_DEFS[difficulty].enemyArmorBonus) *
                (runes.includes('rune_pierce_stone') ? 0.7 : 1.0);
              return (ev.amount * (100 + effArmor)) / 100;
            }
          }
        }
      }
      return 0;
    };

    // jinge 2nd basic hit on ink_runner (now <=70% HP): must NOT gain +35% on abyss_seal
    const jingeNorm = measureRawBasicOnRunner('normal', 'jinge', [], 2);
    const jingeAbyss = measureRawBasicOnRunner('abyss_seal', 'jinge', [], 2);
    expect(jingeNorm).toBeGreaterThan(0);
    expect(jingeAbyss / jingeNorm).toBeCloseTo(1.0, 3);

    // chiwei 1st basic hit on unarmored ink_runner: must NOT gain +20% on abyss_seal
    const chiweiNorm = measureRawBasicOnRunner('normal', 'chiwei', [], 1);
    const chiweiAbyss = measureRawBasicOnRunner('abyss_seal', 'chiwei', [], 1);
    expect(chiweiNorm).toBeGreaterThan(0);
    expect(chiweiAbyss / chiweiNorm).toBeCloseTo(1.0, 3);

    // chizhu + rune_pierce_stone on unarmored ink_runner: must NOT gain +15% on abyss_seal
    const pierceNorm = measureRawBasicOnRunner('normal', 'chizhu', ['rune_pierce_stone'], 1);
    const pierceAbyss = measureRawBasicOnRunner('abyss_seal', 'chizhu', ['rune_pierce_stone'], 1);
    expect(pierceNorm).toBeGreaterThan(0);
    expect(pierceAbyss / pierceNorm).toBeCloseTo(1.0, 3);
  });

  it('[P1 Defect #5] prevents chizhu 0.25s fuse from falsely promising boss interrupt/perfect when bossTelegraphTimer <= 0.25s', () => {
    const sim = new RunelineSim(5403, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    sim.issueCommand({ type: 'start_wave' });

    let checkedLateWindow = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const chizhu = snap.slots[5];
      const jinge = snap.slots[7];
      if (
        boss &&
        boss.bossTelegraphTimer > 0.05 &&
        boss.bossTelegraphTimer <= 0.2 &&
        chizhu &&
        chizhu.energy >= chizhu.maxEnergy &&
        jinge &&
        jinge.energy >= jinge.maxEnergy
      ) {
        // Instant hero (jinge) CAN still interrupt -> willInterruptBoss === true & perfect
        const jp = sim.previewUlt(7);
        expect(jp).not.toBeNull();
        expect(jp!.willInterruptBoss).toBe(true);
        expect(jp!.grade).toBe('perfect');

        // Delayed 0.25s fuse hero (chizhu) CANNOT land in time -> MUST NOT claim willInterruptBoss
        const cp = sim.previewUlt(5);
        expect(cp).not.toBeNull();
        expect(cp!.willInterruptBoss).toBeUndefined();
        checkedLateWindow = true;
        break;
      }
    }
    expect(checkedLateWindow).toBe(true);
  });

  it('[P2 Defect #7] scales rune_blood_pact threshold proportionally to tier maxBaseHp (<= 60% HP) in sim and UI preview', () => {
    // On abyss_seal (maxBaseHp=14, 60% = 8 HP), 12/14 (85.7%) must NOT trigger +30%, while 8/14 MUST trigger exact +30%!
    const measureRunnerBasicAtHp = (withBloodPact: boolean, targetMaxHp: number, exact: boolean) => {
      const sim = new RunelineSim(9207, {
        difficulty: 'abyss_seal',
        waveSet: 'm1_full',
        startWave: 2,
        starterHeroes: ['jinge'],
        starterRunes: withBloodPact ? ['rune_blood_pact'] : [],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 65; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const hpMatch = exact ? snap.baseHp === targetMaxHp : snap.baseHp > 0 && snap.baseHp <= targetMaxHp;
        for (const ev of sim.drainEvents()) {
          if (hpMatch && ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            return { amount: ev.amount, snap };
          }
        }
      }
      return { amount: 0, snap: sim.getSnapshot() };
    };

    const base12 = measureRunnerBasicAtHp(false, 12, true);
    const pact12 = measureRunnerBasicAtHp(true, 12, true);
    expect(base12.amount).toBeGreaterThan(0);
    expect(pact12.amount).toBeCloseTo(base12.amount, 4);

    // Lower boundary: at <= 8/14 (Math.round(14 * 0.6) === 8), rune_blood_pact MUST grant exact 1.30x
    const base8 = measureRunnerBasicAtHp(false, 8, false);
    const pact8 = measureRunnerBasicAtHp(true, 8, false);
    expect(base8.amount).toBeGreaterThan(0);
    expect(base8.snap.baseHp).toBeLessThanOrEqual(8);
    expect(pact8.amount / base8.amount).toBeCloseTo(1.3, 4);

    // UI rewardPreview alignment: warn (≤8才增伤) at 12/14, good (立刻生效 +30%伤) at 8/14
    const bloodChoice = {
      index: 0,
      kind: 'rune' as const,
      runeId: 'rune_blood_pact' as const,
      title: RUNE_DEFS.rune_blood_pact.name,
      badge: '灵品',
      headline: RUNE_DEFS.rune_blood_pact.shortEffect,
      subline: RUNE_DEFS.rune_blood_pact.desc,
      color: RUNE_DEFS.rune_blood_pact.color,
      synergyDeltas: [],
      willStarUp: null,
    };
    const impact12 = computeRewardImpact(bloodChoice, base12.snap);
    expect(impact12.tone).toBe('warn');
    expect(impact12.text).toContain('≤8才增伤');
    const impact8 = computeRewardImpact(bloodChoice, base8.snap);
    expect(impact8.tone).toBe('good');
    expect(impact8.text).toContain('立刻生效 +30%伤');
  });
});
