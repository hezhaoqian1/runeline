import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE } from '../../src/sim';

describe('Round-3 Read-Only 4-Axis Audit — P0 Sim Regression Suite (M5-9d-1)', () => {
  it('[P0 #1] tiers xuanpan basic splash armor shred (30%, blocked by shield & boss ccResist) instead of full 100% ult armor break', () => {
    // 1a) Wave 5 Boss (armor=55, shieldRatio=0.25, ccResist=0.60):
    //     - while barrier shield > 0, xuanpan basic hit must NOT shred armor (effectiveArmor === 55);
    //     - once xingren shatters barrier shield (shield === 0, zero ult armor-break), xuanpan basic hit shreds exact 30% armor (38.5), NEVER 0!
    const bossSim = new RunelineSim(9601, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['xuanpan', 'xingren', 'yingfeng'],
      starterRunes: ['rune_wave_charge'],
    });
    bossSim.issueCommand({ type: 'start_wave' });

    let checkedBossShielded = false;
    let checkedBossUnshieldedShred = false;
    for (let t = 0; t < TICK_RATE * 55 && bossSim.getPhase() === 'wave'; t++) {
      const pre = bossSim.getSnapshot();
      const xr = pre.slots[1];
      const bossPre = pre.enemies.find((e) => e.isBoss);
      if (checkedBossShielded && bossPre && bossPre.shield > 0 && xr && xr.energy >= xr.maxEnergy) {
        bossSim.issueCommand({ type: 'cast_ult', slotIndex: 1 });
      }
      bossSim.step(1);
      const evs = bossSim.drainEvents();
      const hit = evs.find((e) => e.type === 'damage' && e.heroId === 'xuanpan');
      if (hit && hit.type === 'damage') {
        const boss = bossSim.getSnapshot().enemies.find((e) => e.id === hit.enemyId && e.isBoss);
        if (boss) {
          if (boss.shield > 0 && !checkedBossShielded) {
            expect(boss.effectiveArmor).toBeCloseTo(boss.armor, 4);
            checkedBossShielded = true;
          } else if (boss.shield <= 0 && !checkedBossUnshieldedShred) {
            expect(boss.effectiveArmor).toBeGreaterThan(boss.armor * 0.5);
            expect(boss.effectiveArmor).toBeCloseTo(boss.armor * 0.7, 2);
            checkedBossUnshieldedShred = true;
            break;
          }
        }
      }
    }
    expect(checkedBossShielded).toBe(true);
    expect(checkedBossUnshieldedShred).toBe(true);

    // 1b) Wave 6 ward_turtle while barrier shield > 0: xuanpan basic hit must NOT shred armor through barrier shield!
    const shieldSim = new RunelineSim(9602, {
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['xuanpan', 'linyan', 'bingzhang'],
    });
    shieldSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    shieldSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    shieldSim.issueCommand({ type: 'start_wave' });

    let checkedShield = false;
    for (let t = 0; t < TICK_RATE * 25 && shieldSim.getPhase() === 'wave'; t++) {
      shieldSim.step(1);
      const evs = shieldSim.drainEvents();
      const hit = evs.find((e) => e.type === 'damage' && e.heroId === 'xuanpan');
      if (hit && hit.type === 'damage') {
        const turtle = shieldSim
          .getSnapshot()
          .enemies.find((e) => e.id === hit.enemyId && e.type === 'ward_turtle' && e.shield > 0);
        if (turtle) {
          expect(turtle.effectiveArmor).toBeCloseTo(turtle.armor, 4);
          checkedShield = true;
          break;
        }
      }
    }
    expect(checkedShield).toBe(true);
  });

  it('[P0 #2] scales ult debuff durations (armor-break/vuln) by evalRes.controlMult and ult burn DPS by evalRes.damageMult', () => {
    // 2a) Early chizhu ult on abyss_seal (damageMult = 0.2475) must scale ult burn DPS down from 26 -> ~6.435!
    const burnSim = new RunelineSim(9603, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    burnSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    burnSim.issueCommand({ type: 'start_wave' });

    let earlyBurnDps = -1;
    for (let t = 0; t < TICK_RATE * 30 && burnSim.getPhase() === 'wave'; t++) {
      burnSim.step(1);
      burnSim.drainEvents();
      const cz = burnSim.getSnapshot().slots[2];
      const p = cz && cz.energy >= cz.maxEnergy ? burnSim.previewUlt(2) : null;
      if (p && p.grade === 'early' && p.hitCount >= 1) {
        expect(burnSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        for (let d = 0; d < TICK_RATE; d++) {
          burnSim.step(1);
          const imp = burnSim.drainEvents().find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            expect(imp.timingGrade).toBe('early');
            const burned = burnSim.getSnapshot().enemies.find((e) => e.burnDps > 0);
            expect(burned).toBeDefined();
            earlyBurnDps = burned!.burnDps;
            break;
          }
        }
        break;
      }
    }
    expect(earlyBurnDps).toBeGreaterThan(0);
    expect(earlyBurnDps).toBeLessThan(12);

    // 2b) Early moyu ult on abyss_seal (controlMult = 0.65) must scale direct armor-break & vuln duration down to 2.6s (NOT 4.0s)!
    const moyuSim = new RunelineSim(9604, {
      difficulty: 'abyss_seal',
      waveSet: 'm0',
      starterHeroes: ['moyu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    moyuSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    moyuSim.issueCommand({ type: 'start_wave' });

    let moyuEarlyVulnTimer = -1;
    for (let t = 0; t < TICK_RATE * 30 && moyuSim.getPhase() === 'wave'; t++) {
      moyuSim.step(1);
      moyuSim.drainEvents();
      const my = moyuSim.getSnapshot().slots[2];
      const p = my && my.energy >= my.maxEnergy ? moyuSim.previewUlt(2) : null;
      if (p && p.grade === 'early' && p.hitCount >= 1) {
        expect(moyuSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        const debuffed = moyuSim.getSnapshot().enemies.find((e) => e.vulnTimer > 0);
        expect(debuffed).toBeDefined();
        moyuEarlyVulnTimer = debuffed!.vulnTimer;
        break;
      }
    }
    expect(moyuEarlyVulnTimer).toBeGreaterThan(0);
    expect(moyuEarlyVulnTimer).toBeLessThan(3.0);
  });

  it('[P0 #3] aligns selectClusterUltTarget with dangerRatio and ultSetupTimer so fresh spawn runners never hijack a setup combo', () => {
    // Wave 9 on abyss_seal: linyan freezes leading dangerous pack (danger ~0.47) while fresh runners gather near start (~0.27);
    // xingren (non-frost cluster ult) MUST lock onto the dangerous setup pack (comboCount >= 2, no conflict!) instead of fresh runners!
    const sim = new RunelineSim(9605, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 9,
      starterHeroes: ['linyan', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    sim.issueCommand({ type: 'start_wave' });

    let checkedTargeting = false;
    for (let t = 0; t < TICK_RATE * 45 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const sn = sim.getSnapshot();
      const ly = sn.slots[2];
      const xr = sn.slots[5];
      if (!ly || !xr || ly.energy < ly.maxEnergy || xr.energy < xr.maxEnergy) continue;
      const lp = sim.previewUlt(2);
      if (lp && lp.maxDangerRatio >= 0.45 && lp.hitCount >= 2 && lp.grade !== 'early') {
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        const xp = sim.previewUlt(5);
        expect(xp).not.toBeNull();
        expect(xp!.comboCount).toBeGreaterThanOrEqual(2);
        expect(xp!.ultConflict).toBeUndefined();
        expect(xp!.maxDangerRatio).toBeGreaterThanOrEqual(0.4);
        checkedTargeting = true;
        break;
      }
    }
    expect(checkedTargeting).toBe(true);
  });
});
