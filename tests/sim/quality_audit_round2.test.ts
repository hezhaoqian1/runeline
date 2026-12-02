import { describe, expect, it } from 'vitest';
import { DIFFICULTY_DEFS, ENEMY_DEFS, RUNE_DEFS, RunelineSim, TICK_RATE, type DifficultyId } from '../../src/sim';
import { decideAndCastUlt } from '../../src/headless';
import { computeRewardImpact } from '../../src/ui/rewardPreview';

describe('4-Axis Strict Quality Audit Round 2 — Regression Repro Suite', () => {
  it('[P0 Defect #1] blocks early/conflicted ults from painting ultSetupTimer and limits resonance combo exemption to 1 follow-up', () => {
    // 1a) Early cast of jinge (armor break) must NOT arm ultSetupTimer so Hero 2 cannot immediately bypass 灵脉冲突
    const earlySetupSim = new RunelineSim(9201, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      startWave: 2,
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

    const base12 = measureRunnerBasicAtHp(false, 11, true);
    const pact12 = measureRunnerBasicAtHp(true, 11, true);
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

describe('M5-9a: Deep Audit Round-2 Core & Bot Fixes', () => {
  it('[Defect A] requires chizhu 0.25s fuse margin on enemy.ultSetupTimer so <0.25s setup never falsely claims combo or steals ultResonanceComboUsed', () => {
    // 1) When enemy.ultSetupTimer is strictly in (0, 0.25s]:
    //    - instant hero (xingren) STILL sees comboCount >= 2 and ultConflict === undefined
    //    - delayed chizhu (0.25s fuse) MUST see comboCount === 0 and ultConflict === true
    //    - forcing chizhu cast MUST NOT consume ultResonanceComboUsed (so xingren STILL gets combo exempt right after),
    //      and chizhu's detonation 0.25s later emits ultConflict === true consistent with preview!
    const sim = new RunelineSim(9501, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['bingzhang', 'chizhu', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    sim.issueCommand({ type: 'start_wave' });

    let linyanCast = false;
    let linyanFreezeDur = 0;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const linyan = snap.slots[7];
      const chizhu = snap.slots[6];
      const xingren = snap.slots[5];
      const lp = linyan && linyan.energy >= linyan.maxEnergy ? sim.previewUlt(7) : null;
      if (
        lp &&
        lp.grade !== 'early' &&
        lp.hitCount >= 5 &&
        lp.maxDangerRatio >= 0.38 &&
        chizhu &&
        chizhu.energy >= chizhu.maxEnergy &&
        xingren &&
        xingren.energy >= xingren.maxEnergy
      ) {
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const frozen = sim.getSnapshot().enemies.filter((e) => e.freezeTimer > 0);
        expect(frozen.length).toBeGreaterThanOrEqual(2);
        linyanFreezeDur = Math.max(...frozen.map((e) => e.freezeTimer));
        linyanCast = true;
        break;
      }
    }
    expect(linyanCast).toBe(true);
    expect(linyanFreezeDur).toBeGreaterThan(0.5);

    // Positive check right after linyan cast (ultSetupTimer >> 0.25s): BOTH chizhu & xingren see combo exempt!
    const earlyChizhuPreview = sim.previewUlt(6);
    expect(earlyChizhuPreview).not.toBeNull();
    expect(earlyChizhuPreview!.comboCount).toBeGreaterThanOrEqual(2);
    expect(earlyChizhuPreview!.ultConflict).toBeUndefined();

    // Advance until remaining freeze/ultSetupTimer is strictly inside (0.05s, 0.20s] (< 0.25s fuse!)
    let checkedSub250 = false;
    for (let t = 0; t < TICK_RATE * 3; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const maxFreeze = snap.enemies.reduce((m, e) => Math.max(m, e.freezeTimer), 0);
      if (maxFreeze > 0.05 && maxFreeze <= 0.18 && snap.ultResonanceTimer > 0.5) {
        // Instant hero (xingren) can STILL chain before setup expires!
        const xpBefore = sim.previewUlt(5);
        expect(xpBefore).not.toBeNull();
        expect(xpBefore!.comboCount).toBeGreaterThanOrEqual(2);
        expect(xpBefore!.ultConflict).toBeUndefined();

        // Delayed chizhu (0.25s fuse) CANNOT land before setup expires -> MUST see comboCount === 0 & ultConflict === true!
        const cp = sim.previewUlt(6);
        expect(cp).not.toBeNull();
        expect(cp!.comboCount).toBe(0);
        expect(cp!.ultConflict).toBe(true);

        // Even if forced to cast, chizhu MUST NOT steal ultResonanceComboUsed from instant xingren!
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const xpAfterChizhuCast = sim.previewUlt(5);
        expect(xpAfterChizhuCast).not.toBeNull();
        expect(xpAfterChizhuCast!.comboCount).toBeGreaterThanOrEqual(2);
        expect(xpAfterChizhuCast!.ultConflict).toBeUndefined();

        // 0.25s later, chizhu's detonation MUST match its cast-time preview (ultConflict === true)!
        let detConflict = false;
        for (let d = 0; d < TICK_RATE; d++) {
          sim.step(1);
          const imp = sim.drainEvents().find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            expect(imp.ultConflict).toBe(true);
            detConflict = true;
            break;
          }
        }
        expect(detConflict).toBe(true);
        checkedSub250 = true;
        break;
      }
    }
    expect(checkedSub250).toBe(true);

    // 2) Consistency check when ultSetupTimer > 0.30s: chizhu casting consumes ultResonanceComboUsed
    //    AND detonates cleanly with ultConflict === undefined & timingGrade === 'perfect'
    const simValid = new RunelineSim(9501, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['linyan', 'chizhu', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    simValid.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    simValid.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    simValid.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    simValid.issueCommand({ type: 'start_wave' });

    let checkedValidChizhuCombo = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      simValid.step(1);
      simValid.drainEvents();
      const snap = simValid.getSnapshot();
      const linyan = snap.slots[7];
      const chizhu = snap.slots[6];
      const xingren = snap.slots[5];
      const lp = linyan && linyan.energy >= linyan.maxEnergy ? simValid.previewUlt(7) : null;
      if (
        lp &&
        lp.grade !== 'early' &&
        lp.hitCount >= 4 &&
        lp.maxDangerRatio >= 0.38 &&
        chizhu &&
        chizhu.energy >= chizhu.maxEnergy &&
        xingren &&
        xingren.energy >= xingren.maxEnergy
      ) {
        expect(simValid.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const cp = simValid.previewUlt(6);
        expect(cp).not.toBeNull();
        expect(cp!.comboCount).toBeGreaterThanOrEqual(2);
        expect(cp!.ultConflict).toBeUndefined();
        expect(simValid.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);

        // Chizhu legitimately claimed the single resonance combo slot -> 3rd hero xingren hits 灵脉冲突!
        const xp = simValid.previewUlt(5);
        expect(xp).not.toBeNull();
        expect(xp!.ultConflict).toBe(true);

        // 0.25s later, chizhu detonates cleanly without 灵脉冲突
        let detClean = false;
        for (let d = 0; d < TICK_RATE; d++) {
          simValid.step(1);
          const imp = simValid.drainEvents().find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            expect(imp.ultConflict).toBeUndefined();
            expect(imp.timingGrade).toBe('perfect');
            detClean = true;
            break;
          }
        }
        expect(detClean).toBe(true);
        checkedValidChizhuCombo = true;
        break;
      }
    }
    expect(checkedValidChizhuCombo).toBe(true);
  });

  it('[Defect B] scales yanzhui burn detonation by evalRes.damageMult and suppresses 3.5s burn re-application when canSetup is false on Ascension', () => {
    // 1) On abyss_seal during 灵脉冲突 (canSetup === false), yanzhui detonating chizhu's ult burn on Wave 5 Boss
    //    must scale detonateBurn by preview.damageMult AND must NOT re-apply a fresh 3.5s ult burn!
    const conflictSim = new RunelineSim(9502, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    // Both on highland/spring far from entrance so boss arrives intact with no terrain mismatch on yanzhui (slot 3 highland = ideal)
    conflictSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // chizhu -> slot 6
    conflictSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 }); // yanzhui -> slot 3 (highland ideal, 1.0x aoe)
    conflictSim.issueCommand({ type: 'start_wave' });

    let checkedConflictDetonate = false;
    for (let t = 0; t < TICK_RATE * 40; t++) {
      conflictSim.step(1);
      conflictSim.drainEvents();
      const snap = conflictSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const chizhu = snap.slots[6];
      const yanzhui = snap.slots[3];
      const cp = chizhu && chizhu.energy >= chizhu.maxEnergy ? conflictSim.previewUlt(6) : null;
      const ypPre = yanzhui && yanzhui.energy >= yanzhui.maxEnergy ? conflictSim.previewUlt(3) : null;
      // Wait until fast runners have cleared ahead (boss.dangerRatio >= 0.34) while boss is unburned so both chizhu & yanzhui hit the boss
      if (
        boss &&
        boss.dangerRatio >= 0.34 &&
        !snap.anyBossTelegraph &&
        cp &&
        ypPre &&
        Math.hypot(cp.x - boss.x, cp.y - boss.y) <= cp.radius * 0.75 &&
        Math.hypot(ypPre.x - boss.x, ypPre.y - boss.y) <= ypPre.radius * 0.75 &&
        boss.burnTimer === 0
      ) {
        expect(conflictSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        // Step 16 ticks so chizhu's 0.25s fire ult detonates and puts 26 DPS / ~4.0s burn onto the boss
        conflictSim.step(16);
        conflictSim.drainEvents();
        // Wait (still inside 3.0s ultResonanceTimer conflict window & burnTimer > 1.5s) until yanzhui's target cluster covers the burned boss
        let midSnap = conflictSim.getSnapshot();
        let burnedBoss = midSnap.enemies.find((e) => e.isBoss);
        let yp = conflictSim.previewUlt(3);
        for (let wait = 0; wait < TICK_RATE * 1.5; wait++) {
          if (
            burnedBoss &&
            yp &&
            Math.hypot(yp.x - burnedBoss.x, yp.y - burnedBoss.y) <= yp.radius &&
            midSnap.ultResonanceTimer > 0.5 &&
            !midSnap.anyBossTelegraph
          ) {
            break;
          }
          conflictSim.step(1);
          conflictSim.drainEvents();
          midSnap = conflictSim.getSnapshot();
          burnedBoss = midSnap.enemies.find((e) => e.isBoss);
          yp = conflictSim.previewUlt(3);
        }
        expect(burnedBoss).toBeDefined();
        expect(burnedBoss!.burnTimer).toBeGreaterThan(1.5);
        expect(midSnap.ultResonanceTimer).toBeGreaterThan(0.5);
        expect(midSnap.anyBossTelegraph).toBe(false);

        expect(yp).not.toBeNull();
        expect(yp!.ultConflict).toBe(true);
        const bossBurnDpsBefore = burnedBoss!.burnDps;
        const bossBurnTimerBefore = burnedBoss!.burnTimer;
        const bossArmor = burnedBoss!.effectiveArmor;
        const burnMult = midSnap.synergyBonuses.burnDamageMult * midSnap.runeBonuses.burnDamageMult;

        expect(conflictSim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
        const bossUltDmgs = conflictSim
          .drainEvents()
          .filter(
            (e): e is Extract<typeof e, { type: 'damage' }> =>
              e.type === 'damage' && e.heroId === 'yanzhui' && e.source === 'ult' && e.enemyId === burnedBoss!.id,
          );
        // Expect 2 ult damage events on boss: [0]=125 burst, [1]=detonateBurn
        expect(bossUltDmgs.length).toBe(2);
        const expectedDetonate =
          bossBurnDpsBefore * bossBurnTimerBefore * 0.9 * burnMult * yp!.damageMult * (100 / (100 + bossArmor));
        expect(bossUltDmgs[1]!.amount).toBeCloseTo(expectedDetonate, 2);

        // Because canSetup === false on Ascension conflict, boss must NOT receive a free 3.5s burn refresh!
        const bossAfter = conflictSim.getSnapshot().enemies.find((e) => e.id === burnedBoss!.id)!;
        expect(bossAfter.burnTimer).toBe(0);
        checkedConflictDetonate = true;
        break;
      }
    }
    expect(checkedConflictDetonate).toBe(true);

    // 2) Positive control: on abyss_seal with valid non-conflict perfect timing (canSetup === true),
    //    detonateBurn scales UP by perfect damageMult AND refreshes 3.5s ult burn!
    const perfectSim = new RunelineSim(9502, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    perfectSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    perfectSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 });
    perfectSim.issueCommand({ type: 'start_wave' });

    let chizhuBurnedBoss = false;
    let checkedPerfectDetonate = false;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      perfectSim.step(1);
      perfectSim.drainEvents();
      const snap = perfectSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const chizhu = snap.slots[6];
      const yanzhui = snap.slots[3];
      if (!chizhuBurnedBoss && boss && !snap.anyBossTelegraph && chizhu && chizhu.energy >= chizhu.maxEnergy) {
        expect(perfectSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        perfectSim.step(16);
        perfectSim.drainEvents();
        chizhuBurnedBoss = true;
        continue;
      }
      // Wait for boss telegraph (exempt from resonance, grade === 'perfect', canSetup === true) while boss is still burning!
      if (
        chizhuBurnedBoss &&
        boss &&
        boss.burnTimer > 0.3 &&
        boss.bossTelegraphTimer > 0.1 &&
        yanzhui &&
        yanzhui.energy >= yanzhui.maxEnergy
      ) {
        const yp = perfectSim.previewUlt(3);
        expect(yp).not.toBeNull();
        expect(yp!.grade).toBe('perfect');
        expect(yp!.ultConflict).toBeUndefined();
        const bossBurnDpsBefore = boss.burnDps;
        const bossBurnTimerBefore = boss.burnTimer;
        const bossArmor = boss.effectiveArmor;
        const burnMult = snap.synergyBonuses.burnDamageMult * snap.runeBonuses.burnDamageMult;

        expect(perfectSim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
        const bossUltDmgs = perfectSim
          .drainEvents()
          .filter(
            (e): e is Extract<typeof e, { type: 'damage' }> =>
              e.type === 'damage' && e.heroId === 'yanzhui' && e.source === 'ult' && e.enemyId === boss.id,
          );
        expect(bossUltDmgs.length).toBe(2);
        const expectedDetonate =
          bossBurnDpsBefore * bossBurnTimerBefore * 0.9 * burnMult * yp!.damageMult * (100 / (100 + bossArmor));
        expect(bossUltDmgs[1]!.amount).toBeCloseTo(expectedDetonate, 2);

        const bossAfter = perfectSim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        expect(bossAfter.burnTimer).toBeCloseTo(3.5, 4);
        checkedPerfectDetonate = true;
        break;
      }
    }
    expect(checkedPerfectDetonate).toBe(true);
  });

  it('[Defect C1] preserves real self-refund gains for 星(6), xingren, and chiwei on 破阵绝机 while keeping post-cast energy <=65', () => {
    const measurePerfectMultiHitRefund = (
      heroId: 'chizhu' | 'xingren' | 'chiwei',
      starBonus: number,
      extraRunes: ('rune_ult_tri_refund')[] = [],
    ) => {
      // Park hero alone on slot 7 (far back) on Wave 4 m1_full so enemy waves cluster undisturbed identically,
      // reaching natural >=4-hit 破阵绝机 regardless of 星(6) damage bonus!
      const sim = new RunelineSim(9503, {
        waveSet: 'm1_full',
        startWave: 4,
        starterHeroes: [heroId],
        bonusTagCounts: starBonus > 0 ? { 星: starBonus } : undefined,
        starterRunes: ['rune_wave_charge', 'rune_spring_surge', ...extraRunes],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // spring for faster passive charge without early hits
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 55; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const tester = snap.slots[5];
        if (tester && tester.energy >= tester.maxEnergy) {
          const tp = sim.previewUlt(5);
          if (tp && tp.grade === 'perfect' && tp.hitCount >= 4) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
            let actualRefund = -1;
            const initialEvs = sim.drainEvents();
            const immediateImp = initialEvs.find((e) => e.type === 'ult_impact' && e.heroId === heroId);
            if (immediateImp && immediateImp.type === 'ult_impact') {
              actualRefund = immediateImp.energyRefund;
            } else {
              // chizhu has 0.25s detonation fuse
              for (let d = 0; d < TICK_RATE; d++) {
                sim.step(1);
                const detImp = sim.drainEvents().find((e) => e.type === 'ult_impact' && e.heroId === heroId);
                if (detImp && detImp.type === 'ult_impact') {
                  actualRefund = detImp.energyRefund;
                  break;
                }
              }
            }
            const afterHero = sim.getSnapshot().slots[5]!;
            return {
              previewRefund: tp.refundEnergy,
              actualRefund,
              postEnergy: afterHero.energy,
              canRecastImmediately: sim.issueCommand({ type: 'cast_ult', slotIndex: 5 }),
            };
          }
        }
      }
      return null;
    };

    // 1) 星(6) must add full +18 refund on top of 破阵绝机 (22 -> 40, NOT truncated at 25!)
    const chizhuNoStar = measurePerfectMultiHitRefund('chizhu', 0);
    const chizhuStar6 = measurePerfectMultiHitRefund('chizhu', 5); // chizhu(星) + 5 = 星(6)
    expect(chizhuNoStar).not.toBeNull();
    expect(chizhuStar6).not.toBeNull();
    expect(chizhuNoStar!.previewRefund).toBeCloseTo(22, 4);
    expect(chizhuStar6!.previewRefund).toBeGreaterThanOrEqual(38);
    expect(chizhuStar6!.actualRefund).toBeGreaterThan(chizhuNoStar!.actualRefund + 12);

    // 2) xingren (+25 on >=4 hits) + 破阵绝机 (22) must strictly exceed 25 (e.g. 45)
    const xingrenPerf = measurePerfectMultiHitRefund('xingren', 0);
    expect(xingrenPerf).not.toBeNull();
    expect(xingrenPerf!.previewRefund).toBeGreaterThanOrEqual(40);
    expect(xingrenPerf!.actualRefund).toBeGreaterThanOrEqual(40);

    // 3) chiwei (+20 on >=3 hits) + 破阵绝机 (22) must strictly exceed 25 (exact 42)
    const chiweiPerf = measurePerfectMultiHitRefund('chiwei', 0);
    expect(chiweiPerf).not.toBeNull();
    expect(chiweiPerf!.previewRefund).toBeGreaterThanOrEqual(40);
    expect(chiweiPerf!.actualRefund).toBeGreaterThanOrEqual(40);

    // 4) Anti-loop safety: xingren + 星(6) + 三曜回潮符 MUST remain <= 65 post-cast energy and cannot recast in 0 ticks!
    const stackedStar = measurePerfectMultiHitRefund('xingren', 5, ['rune_ult_tri_refund']);
    expect(stackedStar).not.toBeNull();
    expect(stackedStar!.postEnergy).toBeLessThanOrEqual(65.01);
    expect(stackedStar!.canRecastImmediately).toBe(false);
  });

  it('[Defect C2] stacks 焰(4) + rune_burn_spread death explosion cap synergistically instead of +0.0 on capped high-HP targets', () => {
    // On m1_full Wave 5, Boss 镇崖石王 has maxHp=1400, hpScale=1.0 -> 1400*0.14=196 > 75 (strictly capped!).
    // 3★ yanzhui (slot 0) burns the boss and 3★ jinge (slot 3, single-target) helps finish it off;
    // any surviving stone_brute inside 92px takes ONLY the exact burn-explosion damage!
    const measureCappedBurnExplosionRaw = (withBurnSpread: boolean) => {
      const sim = new RunelineSim(9505, {
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: [
          'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui', 'yanzhui',
          'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge',
        ],
        bonusTagCounts: { 焰: 3 }, // yanzhui(焰) + 3 = 焰(4)
        starterRunes: withBurnSpread
          ? ['rune_burn_spread', 'rune_ink_weight', 'rune_rapid_brush', 'rune_highland_crown']
          : ['rune_ink_weight', 'rune_rapid_brush', 'rune_highland_crown'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 45; t++) {
        const preSnap = sim.getSnapshot();
        sim.step(1);
        const evs = sim.drainEvents();
        const killedBoss = evs.find((e) => e.type === 'enemy_killed' && e.enemyType === 'boss_w5_rocklord');
        const synEv = evs.find((e) => e.type === 'damage' && e.source === 'synergy');
        if (killedBoss && killedBoss.type === 'enemy_killed' && synEv && synEv.type === 'damage') {
          const postSnap = sim.getSnapshot();
          const postById = new Map(postSnap.enemies.map((e) => [e.id, e]));
          const directHitIds = new Set<number>();
          for (const e of evs) {
            if (e.type === 'damage' && e.source !== 'synergy' && e.source !== 'burn') {
              directHitIds.add(e.enemyId);
            }
          }
          for (const pre of preSnap.enemies) {
            if (pre.id === killedBoss.enemyId || directHitIds.has(pre.id)) continue;
            if (Math.hypot(pre.x - synEv.x, pre.y - synEv.y) > 92) continue;
            const post = postById.get(pre.id);
            if (post && post.hp < pre.hp - 10) {
              const hpDrop = pre.hp - post.hp;
              const effArmor = pre.effectiveArmor * (1 - preSnap.synergyBonuses.armorPenetration);
              return (hpDrop * (100 + effArmor)) / 100;
            }
          }
        }
      }
      return null;
    };

    const onlyFlame4 = measureCappedBurnExplosionRaw(false);
    const flame4PlusSpread = measureCappedBurnExplosionRaw(true);
    expect(onlyFlame4).not.toBeNull();
    expect(flame4PlusSpread).not.toBeNull();

    // After Round-4 [P1-2] boss hpScale normalization (boss_w5 maxHp=1250 -> effectiveScale=5.0 -> 1.339x -> ~100.7),
    // 焰(4) + 燎原纸符 still scales cap synergistically (~1.467x) while staying capped (< 2.0x).
    expect(onlyFlame4!).toBeGreaterThan(95);
    expect(onlyFlame4!).toBeLessThan(110);
    expect(flame4PlusSpread!).toBeGreaterThan(onlyFlame4! * 1.3);
    expect(flame4PlusSpread!).toBeLessThan(onlyFlame4! * 2.0);
  });

  it('[Defect D] excludes non-setup xuanpan from SETUP_ULT_HEROES and gates smart_ult boss interrupt on preview.willInterruptBoss', () => {
    // D1) xuanpan has NO ultSetupTimer -> smart_ult must NOT fire xuanpan on a 'good' window to "set up" a ready burst ally
    //     (which previously triggered 3.0s 灵脉震荡 and self-locked the burst ally into 灵脉冲突!).
    const xuanpanSim = new RunelineSim(9506, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 2, // dense unarmored ink_runner packs so xuanpan hits >=3 with grade === 'good'
      starterHeroes: ['xuanpan', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    xuanpanSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // spring -> charges quickly without thinning front pack
    xuanpanSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // far rear -> stays below maxOvercharge
    xuanpanSim.issueCommand({ type: 'start_wave' });

    let checkedXuanpanNoFakeSetup = false;
    for (let t = 0; t < TICK_RATE * 55; t++) {
      xuanpanSim.step(1);
      xuanpanSim.drainEvents();
      const snap = xuanpanSim.getSnapshot();
      const xuanpan = snap.slots[5];
      const xingren = snap.slots[7];
      const leadingDanger = snap.enemies.reduce((m, e) => Math.max(m, e.dangerRatio), 0);
      if (
        leadingDanger < 0.72 &&
        xuanpan &&
        xuanpan.energy >= xuanpan.maxEnergy &&
        xuanpan.energy < xuanpan.maxOvercharge - 10 &&
        xingren &&
        xingren.energy >= xingren.maxEnergy * 0.9 &&
        xingren.energy < xingren.maxOvercharge - 10
      ) {
        const xp = xuanpanSim.previewUlt(5);
        const bp = xingren.energy >= xingren.maxEnergy ? xuanpanSim.previewUlt(7) : null;
        if (xp && xp.grade === 'good' && xp.hitCount >= 3 && (!bp || bp.grade !== 'perfect')) {
          // No hero is perfect, no emergency, not near overcharge cap -> smart_ult MUST wait, NOT fire xuanpan as fake setup!
          expect(decideAndCastUlt(xuanpanSim, 'smart_ult')).toBe(false);
          expect(xuanpanSim.getSnapshot().ultResonanceTimer).toBe(0);
          checkedXuanpanNoFakeSetup = true;
          break;
        }
      }
    }
    expect(checkedXuanpanNoFakeSetup).toBe(true);

    // D2) Exact boss-interrupt priority collision: when bossTelegraphTimer <= 0.20s, chizhu CANNOT interrupt
    //     (willInterruptBoss === undefined) yet has grade === 'perfect' with MORE hits than jinge!
    //     smart_ult MUST pick jinge (willInterruptBoss === true) instead of chizhu stealing +200 via snap.anyBossTelegraph!
    const collisionSim = new RunelineSim(5403, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_wide_seal'],
    });
    collisionSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    collisionSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    collisionSim.issueCommand({ type: 'start_wave' });

    let checkedPriorityCollision = false;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      collisionSim.step(1);
      collisionSim.drainEvents();
      const snap = collisionSim.getSnapshot();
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
        const cp = collisionSim.previewUlt(5);
        const jp = collisionSim.previewUlt(7);
        if (cp && jp && cp.grade === 'perfect' && cp.hitCount > jp.hitCount && !cp.willInterruptBoss && jp.willInterruptBoss) {
          expect(decideAndCastUlt(collisionSim, 'smart_ult')).toBe(true);
          const evs = collisionSim.drainEvents();
          expect(evs.some((e) => e.type === 'ult_cast' && e.heroId === 'jinge')).toBe(true);
          expect(evs.some((e) => e.type === 'boss_interrupted' && e.heroId === 'jinge')).toBe(true);
          checkedPriorityCollision = true;
          break;
        }
      }
    }
    expect(checkedPriorityCollision).toBe(true);
  });
});
