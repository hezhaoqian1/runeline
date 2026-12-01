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

  it('[P0 #3] prioritizes ultSetupTimer targets inside the resonance window so fresh spawn runners never hijack a setup combo', () => {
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

  it('[P1 #5] falls back to nearest living enemy in splash radius on 锋(4) 4th hit / 霜(4) brittle when primary target dies mid-flight', () => {
    const sim = new RunelineSim(9606, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['chiwei', 'yingfeng', 'jinge', 'hanfeng'], // activates 锋(4) fourth-hit!
      bonusTagCounts: { 霜: 4 }, // activates 霜(4) primary-gated brittle!
    });
    sim.issueCommand({ type: 'start_wave' });

    let observedDeadTargetSplash = false;
    for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
      const pre = sim.getSnapshot();
      const deadIds = new Set(
        pre.projectiles
          .filter(
            (p) =>
              p.heroId === 'chiwei' &&
              p.splashRadius > 0 &&
              !pre.enemies.some((e) => e.id === p.targetId && e.hp > 0),
          )
          .map((p) => p.id),
      );
      sim.step(1);
      const post = sim.getSnapshot();
      const landedDead = [...deadIds].some((id) => !post.projectiles.some((p) => p.id === id));
      const evs = sim
        .drainEvents()
        .filter(
          (e) =>
            e.type === 'damage' &&
            e.heroId === 'chiwei' &&
            (e.source === 'basic' || e.source === 'splash'),
        );
      if (landedDead && evs.length > 0) {
        // One surviving enemy in the splash radius MUST be promoted to primary ('basic')!
        expect(evs.some((e) => e.type === 'damage' && e.source === 'basic')).toBe(true);
        observedDeadTargetSplash = true;
        break;
      }
    }
    expect(observedDeadTargetSplash).toBe(true);
  });

  it('[P1 #6] scales 霜(6) current-HP cap sublinearly with hpScale, raises ctrl cap to 1.75, and grants frost direct linger on flying bosses', () => {
    // 6a) 霜(6) on late-campaign (Wave 30) high-HP controlled enemy: damage bonus exceeds legacy flat 30 cap
    const measureFrost6Hit = (withFrost6: boolean) => {
      const sim = new RunelineSim(9607, {
        difficulty: 'normal',
        waveSet: 'm1_full',
        startWave: 30,
        starterHeroes: ['linyan', 'hanfeng', 'bingzhang', 'shuangxing', 'shuangzhu'],
        starterRunes: withFrost6 ? ['rune_emblem_frost', 'rune_wave_charge'] : ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 45; t++) {
        const controlledBefore = new Set(
          sim
            .getSnapshot()
            .enemies.filter((e) => e.freezeTimer > 0 || e.slowTimer > 0)
            .map((e) => e.id),
        );
        sim.step(1);
        const sn = sim.getSnapshot();
        const linyan = sn.slots[0];
        if (linyan && linyan.energy >= linyan.maxEnergy && sn.enemies.length >= 2) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'hanfeng' && ev.source === 'basic' && !ev.isCrit) {
            const target = sn.enemies.find((e) => e.id === ev.enemyId);
            // Require enemy to be controlled BEFORE step(1) so hanfeng's post-damage slow never self-matches
            if (target && !target.isBoss && controlledBefore.has(target.id) && target.hp > 6000) {
              return { amount: ev.amount, armor: target.effectiveArmor, vuln: target.vulnRatio };
            }
          }
        }
      }
      return null;
    };
    const without6 = measureFrost6Hit(false);
    const with6 = measureFrost6Hit(true);
    expect(without6).not.toBeNull();
    expect(with6).not.toBeNull();
    const rawDiff =
      (with6!.amount / (1 + with6!.vuln)) * ((100 + with6!.armor) / 100) -
      (without6!.amount / (1 + without6!.vuln)) * ((100 + without6!.armor) / 100);
    expect(rawDiff).toBeGreaterThan(65);

    // 6b) 霜(2) (1.20) + 寒渊凝霜符 (1.25) + 玄霜纹章符 (1.08) is no longer silently swallowed by 1.55 cap
    const measureFreezeDur = (withEmblem: boolean) => {
      const sim = new RunelineSim(9608, {
        difficulty: 'normal',
        waveSet: 'm1_full',
        startWave: 3,
        starterHeroes: ['linyan', 'hanfeng'],
        starterRunes: withEmblem
          ? ['rune_deep_frost', 'rune_emblem_frost', 'rune_wave_charge']
          : ['rune_deep_frost', 'rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 20; t++) {
        sim.step(1);
        const sn = sim.getSnapshot();
        const ly = sn.slots[0];
        if (ly && ly.energy >= ly.maxEnergy && sn.enemies.length >= 2) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
          const frozen = sim.getSnapshot().enemies.find((e) => e.freezeTimer > 0 && !e.isBoss);
          if (frozen) return frozen.freezeTimer;
        }
      }
      return 0;
    };
    const durBase = measureFreezeDur(false);
    const durWithEmblem = measureFreezeDur(true);
    expect(durBase).toBeGreaterThan(0);
    expect(durWithEmblem).toBeGreaterThan(durBase * 1.05);

    // 6c) Wave 15 flying boss (boss_w15_galeroc): linyan ult grants meaningful direct frost vuln (>= 1.2s, NOT 0.4s!)
    const flySim = new RunelineSim(9609, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 15,
      starterHeroes: ['linyan'],
      starterRunes: ['rune_wave_charge'],
    });
    flySim.issueCommand({ type: 'start_wave' });
    let flyerVulnTimer = 0;
    for (let t = 0; t < TICK_RATE * 45 && flySim.getPhase() === 'wave'; t++) {
      flySim.step(1);
      const sn = flySim.getSnapshot();
      const ly = sn.slots[0];
      const boss = sn.enemies.find((e) => e.isBoss && e.isFlying);
      if (boss && ly && ly.energy >= ly.maxEnergy) {
        const p = flySim.previewUlt(0);
        if (p && Math.hypot(boss.x - p.x, boss.y - p.y) <= p.radius) {
          flySim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
          const bossAfter = flySim.getSnapshot().enemies.find((e) => e.isBoss && e.isFlying);
          if (bossAfter && bossAfter.vulnTimer > 0) {
            flyerVulnTimer = bossAfter.vulnTimer;
            break;
          }
        }
      }
    }
    expect(flyerVulnTimer).toBeGreaterThanOrEqual(1.2);
  });

  it('[P1 #7] computes applyPostCastRefund from pre-kill overcharge base so holding to 140-150 matches preview and never loses refund to kill energy', () => {
    // 影(4) (+5 kill energy, up to +10) + rune_spring_surge (+10 overcharge -> 150 max) + rune_ult_tri_refund (28% refund)
    // Solo xingren on spring slot 2 holding to >= 142 energy kills 3+ Wave 3 runners with a perfect ult!
    const sim = new RunelineSim(9610, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['xingren'],
      bonusTagCounts: { 影: 4 },
      starterRunes: ['rune_spring_surge', 'rune_ult_tri_refund', 'rune_wave_charge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // spring slot for fast 150 overcharge
    sim.issueCommand({ type: 'start_wave' });

    let checkedRefundIntegrity = false;
    for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const sn = sim.getSnapshot();
      const xr = sn.slots[2];
      if (xr && xr.energy >= 142) {
        const prev = sim.previewUlt(2);
        if (prev && prev.hitCount >= 3 && prev.grade === 'perfect') {
          const energyBefore = xr.energy;
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          const evs = sim.drainEvents();
          const kills = evs.filter((e) => e.type === 'enemy_killed' && e.killerHeroId === 'xingren').length;
          const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'xingren');
          if (kills >= 2 && imp && imp.type === 'ult_impact') {
            const overcharge = energyBefore - 100; // >= 42
            // Independent pre-kill budget against MAX_POST_CAST_ENERGY_WITH_REFUND (65) matches previewUlt()!
            // Legacy bug: cap=65 minus +10 kill energy gave only 5 at 150 energy instead of 15!
            const expectedRefund = Math.min(prev.refundEnergy, Math.max(0, 65 - overcharge));
            expect(imp.energyRefund).toBeCloseTo(expectedRefund, 2);
            expect(imp.energyRefund).toBeGreaterThanOrEqual(14.5);
            expect(sim.getSnapshot().slots[2]!.energy).toBeLessThanOrEqual(75.01);
            checkedRefundIntegrity = true;
            break;
          }
        }
      }
    }
    expect(checkedRefundIntegrity).toBe(true);
    const vr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
    expect(vr.ok).toBe(true);
  });

  it('[P1 #7b] hashes chizhu delayed ult postCastEnergyBase mid-telegraph and enforces <=75 post-refund anti-loop hard cap', () => {
    const sim = new RunelineSim(9611, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['chizhu'],
      bonusTagCounts: { 影: 4 },
      starterRunes: ['rune_spring_surge', 'rune_ult_tri_refund', 'rune_wave_charge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // spring slot for 150 overcharge
    sim.issueCommand({ type: 'start_wave' });

    let verifiedMidTelegraph = false;
    let verifiedPostDetonation = false;
    for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const sn = sim.getSnapshot();
      const cz = sn.slots[2];
      if (cz && cz.energy >= 140) {
        const prev = sim.previewUlt(2);
        if (prev && prev.hitCount >= 3 && prev.grade === 'perfect') {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          sim.drainEvents();
          // Step 5 ticks while ult_telegraph_fire (0.25s = 15 ticks) is still live with postCastEnergyBase > 0
          sim.step(5);
          sim.drainEvents();
          expect(sim.getSnapshot().zones.some((z) => z.kind === 'ult_telegraph_fire')).toBe(true);
          const midVr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
          expect(midVr.ok).toBe(true);
          verifiedMidTelegraph = true;

          // Step remaining 12 ticks through detonation and verify refund & <=75 anti-loop hard cap
          let impRefund = -1;
          for (let k = 0; k < 12 && sim.getPhase() === 'wave'; k++) {
            sim.step(1);
            for (const ev of sim.drainEvents()) {
              if (ev.type === 'ult_impact' && ev.heroId === 'chizhu') {
                impRefund = ev.energyRefund;
              }
            }
            if (impRefund >= 0) break;
          }
          expect(impRefund).toBeGreaterThanOrEqual(14.5);
          // detonateFireUlt hard-caps at 75.0 during updateTimedZones(), followed by 1 tick of spring passive regen (+0.0242)
          expect(sim.getSnapshot().slots[2]!.energy).toBeLessThanOrEqual(75.1);
          const postVr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
          expect(postVr.ok).toBe(true);
          verifiedPostDetonation = true;
          break;
        }
      }
    }
    expect(verifiedMidTelegraph).toBe(true);
    expect(verifiedPostDetonation).toBe(true);
  });

  it('[M6-1] normalizes boss hpScale by maxHp/250 for 霜(6) brittle cap so Wave 20 Boss is not throttled to flat base cap', () => {
    const measureBossFrost6Hit = (withFrost6: boolean) => {
      const sim = new RunelineSim(9620, {
        difficulty: 'normal',
        waveSet: 'm1_full',
        startWave: 20,
        starterHeroes: ['linyan', 'shuangxing'],
        bonusTagCounts: { 霜: withFrost6 ? 4 : 3 },
        starterRunes: ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        const sn = sim.getSnapshot();
        const linyan = sn.slots[0];
        const shuangxing = sn.slots[1];
        if (
          linyan &&
          linyan.energy >= linyan.maxEnergy &&
          shuangxing &&
          shuangxing.energy >= shuangxing.maxEnergy &&
          sn.enemies.some((e) => e.isBoss)
        ) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          sim.drainEvents();
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
          const post = sim.getSnapshot();
          for (const ev of sim.drainEvents()) {
            if (ev.type === 'damage' && ev.heroId === 'shuangxing' && ev.source === 'ult') {
              const target = post.enemies.find((e) => e.id === ev.enemyId);
              if (target && target.isBoss) {
                return { amount: ev.amount, armor: target.effectiveArmor, vuln: target.vulnRatio };
              }
            }
          }
          break;
        }
        sim.drainEvents();
      }
      return null;
    };

    const without6 = measureBossFrost6Hit(false);
    const with6 = measureBossFrost6Hit(true);
    expect(without6).not.toBeNull();
    expect(with6).not.toBeNull();
    const rawDiff =
      (with6!.amount / (1 + with6!.vuln)) * ((100 + with6!.armor) / 100) -
      (without6!.amount / (1 + without6!.vuln)) * ((100 + without6!.armor) / 100);
    // Wave 20 Boss has 10.35k HP (effectiveHpScale ~41.4); 0.6% current HP adds ~62-69 raw bonus, NOT flat base cap 16!
    expect(rawDiff).toBeGreaterThan(55);
  });
});
