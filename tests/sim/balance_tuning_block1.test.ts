import { describe, expect, it } from 'vitest';
import { M1_FULL_WAVES, RunelineSim, TICK_RATE } from '../../src/sim';
import { formatBalanceMatrixMarkdown, runBalanceMatrix } from '../../src/headless';

describe('Block 1 Balance Tuning — Flame/Shield/Frost/Boss Ult/Matrix Verification', () => {
  it('applies 焰(4)/(6) vsBurningDamageMult (keeping 焰(2) at 1.0x) and capped burnMaxHpDpsRatio on high-HP Bosses with bit-exact replay', () => {
    const measureBurningDirectHit = (bonusFire: number) => {
      // chizhu(焰/星) + jinge(锋/盾): total 焰 count = 1 + bonusFire
      const sim = new RunelineSim(8101, {
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['chizhu', 'jinge'],
        bonusTagCounts: bonusFire > 0 ? { 焰: bonusFire } : undefined,
      });
      // Place chizhu on slot 0 so it burns enemies first, jinge on slot 1 (choke: 1.0x single-target basic)
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const burningIds = new Set(pre.enemies.filter((e) => e.burnTimer > 0 && e.hp > e.maxHp * 0.7).map((e) => e.id));
        const armorById = new Map(pre.enemies.map((e) => [e.id, e.effectiveArmor]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic' && burningIds.has(ev.enemyId)) {
            const armor = armorById.get(ev.enemyId) ?? 0;
            return {
              rawHit: (ev.amount * (100 + armor)) / 100,
              bonuses: pre.synergyBonuses,
            };
          }
        }
      }
      return null;
    };

    const f1 = measureBurningDirectHit(0);
    const f2 = measureBurningDirectHit(1);
    const f4 = measureBurningDirectHit(3);
    const f6 = measureBurningDirectHit(5);
    expect(f1).not.toBeNull();
    expect(f2).not.toBeNull();
    expect(f4).not.toBeNull();
    expect(f6).not.toBeNull();

    // 焰(2) MUST keep vsBurningDamageMult === 1.0 and burnMaxHpDpsRatio === 0
    expect(f2!.bonuses.vsBurningDamageMult).toBe(1.0);
    expect(f2!.bonuses.burnMaxHpDpsRatio).toBe(0);
    expect(f2!.rawHit / f1!.rawHit).toBeCloseTo(1.0, 3);

    // 焰(4) = 1.05x direct on burning, 焰(6) = 1.12x direct on burning
    expect(f4!.bonuses.vsBurningDamageMult).toBeCloseTo(1.05, 4);
    expect(f6!.bonuses.vsBurningDamageMult).toBeCloseTo(1.12, 4);
    expect(f4!.rawHit / f2!.rawHit).toBeCloseTo(1.05, 2);
    expect(f6!.rawHit / f2!.rawHit).toBeCloseTo(1.12, 2);

    // Wave 30 Boss burn scaling: 焰(6) burn damage dramatically outscales 焰(2) due to burnMaxHpDpsRatio + burnArmorIgnore
    const measureBossBurn = (bonusFire: number) => {
      const sim = new RunelineSim(8102, {
        waveSet: 'm1_full',
        startWave: 30,
        starterHeroes: ['chizhu'],
        bonusTagCounts: { 焰: bonusFire },
      });
      sim.issueCommand({ type: 'start_wave' });
      let bossBurnTotal = 0;
      let bossId = -1;
      for (let t = 0; t < TICK_RATE * 18; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        if (bossId < 0) {
          const boss = snap.enemies.find((e) => e.isBoss);
          if (boss) bossId = boss.id;
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn' && ev.enemyId === bossId) {
            bossBurnTotal += ev.amount;
          }
        }
      }
      return { bossBurnTotal, sim };
    };

    const burnF2 = measureBossBurn(1); // 焰(2)
    const burnF6 = measureBossBurn(5); // 焰(6)
    expect(burnF2.bossBurnTotal).toBeGreaterThan(0);
    expect(burnF6.bossBurnTotal).toBeGreaterThan(burnF2.bossBurnTotal * 3);

    // Bit-exact replay of 焰(6) Wave 30 Boss burn simulation
    const replayed = RunelineSim.replay(burnF6.sim.exportReplay());
    expect(replayed.getStateHash()).toBe(burnF6.sim.getStateHash());
  });

  it('activates 盾(6) +15% shieldedTeamDamageMult while gateShield > 0 and deactivates it once gateShield reaches 0', () => {
    const sim = new RunelineSim(8103, {
      waveSet: 'm0',
      startWave: 5,
      starterHeroes: ['jinge'],
      bonusTagCounts: { 盾: 5 }, // jinge(盾) + 5 = 盾(6) -> starts with 6 gateShield
    });
    // Park jinge on slot 3 (mid-lane highland, dangerRatio strictly < 0.78 so nearGateDamageMult never triggers)
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    sim.issueCommand({ type: 'start_wave' });
    expect(sim.getSnapshot().gateShield).toBe(6);
    expect(sim.getSnapshot().synergyBonuses.shieldedTeamDamageMult).toBeCloseTo(1.15, 4);

    let shieldedHit = 0;
    let unshieldedHit = 0;
    for (let t = 0; t < TICK_RATE * 65 && (!shieldedHit || !unshieldedHit); t++) {
      const pre = sim.getSnapshot();
      const runners = new Map(
        pre.enemies
          .filter((e) => e.type === 'ink_runner' && e.hp > e.maxHp * 0.75 && e.dangerRatio < 0.75)
          .map((e) => [e.id, e]),
      );
      sim.step(1);
      for (const ev of sim.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic' && runners.has(ev.enemyId)) {
          if (pre.gateShield > 0 && !shieldedHit) {
            shieldedHit = ev.amount;
          } else if (pre.gateShield === 0 && !unshieldedHit) {
            unshieldedHit = ev.amount;
          }
        }
      }
    }

    expect(shieldedHit).toBeGreaterThan(0);
    expect(unshieldedHit).toBeGreaterThan(0);
    expect(shieldedHit / unshieldedHit).toBeCloseTo(1.15, 3);
  });

  it('grants Boss cluster-ult 破阵绝机 and Ascension Boss combo-exemption while keeping early non-combo Boss ults early', () => {
    // Lone Boss (2★ jinge on slot 0 clears escorts) on abyss_seal:
    // 1) Before setup & < 0.45 danger, cluster ult xingren on lone Boss MUST remain 'early'
    // 2) After linyan setup ult starts 3s resonance + sets boss.ultSetupTimer,
    //    cluster ult xingren (hitCount === 1, comboCount === 1) gets Ascension Boss combo-exemption AND 'perfect'!
    // 3) 3rd ult chizhu hits 灵脉冲突 inside the same resonance window
    // 4) After resonance expires & boss reaches >= 0.78 danger (no setup, no telegraph), cluster ult chizhu earns 'perfect'!
    const bossSim = new RunelineSim(8104, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'jinge', 'jinge', 'linyan', 'xingren', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
    });
    // 2★ jinge on slot 0 clears escorts quickly while linyan/xingren/chizhu wait on back slots 5, 6, 7
    bossSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    bossSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    bossSim.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 7 });
    bossSim.issueCommand({ type: 'start_wave' });

    let checkedEarlyLoneBoss = false;
    let checkedBossComboExempt = false;
    let checkedLateLoneBossPerfect = false;
    for (let t = 0; t < TICK_RATE * 90 && !(checkedEarlyLoneBoss && checkedBossComboExempt && checkedLateLoneBossPerfect); t++) {
      bossSim.step(1);
      bossSim.drainEvents();
      const snap = bossSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const linyan = snap.slots[5];
      const xingren = snap.slots[6];
      const chizhu = snap.slots[7];
      if (!boss || snap.anyBossTelegraph) continue;

      const xpCur = xingren && xingren.energy >= 100 ? bossSim.previewUlt(6) : null;
      const bossInXingren =
        xpCur !== null && Math.hypot(xpCur.x - boss.x, xpCur.y - boss.y) <= xpCur.radius;

      // 1) Early non-combo Boss (< 0.45 danger, <= 4 hits, no setup): cluster ult MUST remain 'early'
      if (
        !checkedEarlyLoneBoss &&
        bossInXingren &&
        xpCur.hitCount <= 4 &&
        boss.dangerRatio < 0.42 &&
        (boss.ultSetupTimer ?? 0) === 0
      ) {
        expect(xpCur.grade).toBe('early');
        checkedEarlyLoneBoss = true;
      }

      // 2) Lone Boss (snap.enemies.length === 1 -> hitCount === 1, effectiveComboCount === 1 < 2):
      //    linyan setup ult starts 3s resonance + sets boss.ultSetupTimer;
      //    cluster ult xingren earns Ascension Boss combo-exemption (no ultConflict!) AND 'perfect';
      //    3rd ult chizhu hits 灵脉冲突 inside the same resonance window.
      if (
        checkedEarlyLoneBoss &&
        !checkedBossComboExempt &&
        snap.enemies.length === 1 &&
        linyan &&
        linyan.energy >= 100 &&
        xingren &&
        xingren.energy >= 100 &&
        chizhu &&
        chizhu.energy >= 100
      ) {
        const lpPre = bossSim.previewUlt(5)!;
        expect(lpPre.hitCount).toBe(1);
        expect(lpPre.grade).toBe('good'); // control ult sets up lone Boss cleanly without free self-perfect loop
        expect(bossSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);

        const xpAfter = bossSim.previewUlt(6)!;
        expect(xpAfter.hitCount).toBe(1);
        expect(xpAfter.comboCount).toBe(1);
        expect(xpAfter.ultConflict).toBeUndefined();
        expect(xpAfter.grade).toBe('perfect');

        expect(bossSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const cpAfter = bossSim.previewUlt(7)!;
        expect(cpAfter.ultConflict).toBe(true);
        checkedBossComboExempt = true;
        continue;
      }

      // 3) After resonance expires & boss.ultSetupTimer is 0, non-combo lone Boss at >= 0.78 danger
      //    still earns damage cluster-ult 'perfect' (chizhu)!
      if (
        checkedBossComboExempt &&
        !checkedLateLoneBossPerfect &&
        snap.enemies.length === 1 &&
        boss.dangerRatio >= 0.78 &&
        snap.ultResonanceTimer === 0 &&
        (boss.ultSetupTimer ?? 0) === 0 &&
        chizhu &&
        chizhu.energy >= 100
      ) {
        const cp = bossSim.previewUlt(7)!;
        expect(cp.hitCount).toBe(1);
        expect(cp.grade).toBe('perfect');
        checkedLateLoneBossPerfect = true;
      }
    }

    expect(checkedEarlyLoneBoss).toBe(true);
    expect(checkedBossComboExempt).toBe(true);
    expect(checkedLateLoneBossPerfect).toBe(true);

    // Also verify W13-29 elite_warden pacing while Waves 1-12 and 30 remain intact
    const w29Wardens = M1_FULL_WAVES[28]!.groups.find((g) => g.enemyId === 'elite_warden')!;
    expect(w29Wardens.count).toBe(5);
    const w25Wardens = M1_FULL_WAVES[24]!.groups.find((g) => g.enemyId === 'elite_warden')!;
    expect(w25Wardens.count).toBe(3);
  });

  it('separates shuangxing/shuangzhu 0.30 frost_seal slow from linyan 0.60 slow without downgrading overlapping zones', () => {
    const measureZoneSlow = (heroId: 'linyan' | 'shuangxing' | 'shuangzhu') => {
      const sim = new RunelineSim(8105, {
        waveSet: 'm1_full',
        startWave: 2,
        starterHeroes: [heroId],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const sn = sim.getSnapshot();
        const h = sn.slots[5];
        if (h && h.energy >= 100 && sn.enemies.some((e) => e.type === 'stone_brute')) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
          sim.step(10); // let updateAuraZones apply frost_seal slow cleanly
          const post = sim.getSnapshot();
          const seal = post.zones.find((z) => z.kind === 'frost_seal');
          if (seal) {
            const inside = post.enemies.filter(
              (e) => !e.isFlying && Math.hypot(e.x - seal.x, e.y - seal.y) <= seal.radius,
            );
            if (inside.length > 0) {
              return Math.max(...inside.map((e) => e.slowRatio));
            }
          }
        }
      }
      return 0;
    };

    expect(measureZoneSlow('linyan')).toBeCloseTo(0.6, 3);
    expect(measureZoneSlow('shuangxing')).toBeCloseTo(0.3, 3);
    expect(measureZoneSlow('shuangzhu')).toBeCloseTo(0.3, 3);

    // Overlap non-downgrade test: linyan (0.60) + shuangxing (0.30) on same pack MUST hold at 0.60 and replay bit-exactly
    const overlapSim = new RunelineSim(8106, {
      waveSet: 'm1_full',
      startWave: 2,
      starterHeroes: ['linyan', 'shuangxing'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    overlapSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    overlapSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    overlapSim.issueCommand({ type: 'start_wave' });

    let checkedOverlap = false;
    for (let t = 0; t < TICK_RATE * 35 && !checkedOverlap; t++) {
      overlapSim.step(1);
      overlapSim.drainEvents();
      const sn = overlapSim.getSnapshot();
      const ly = sn.slots[5];
      const sx = sn.slots[6];
      if (ly && sx && ly.energy >= 100 && sx.energy >= 100 && sn.enemies.length >= 4) {
        expect(overlapSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        expect(overlapSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        overlapSim.step(15);
        const post = overlapSim.getSnapshot();
        expect(post.zones.filter((z) => z.kind === 'frost_seal')).toHaveLength(2);
        const maxSlow = post.enemies.reduce((m, e) => Math.max(m, e.slowRatio), 0);
        expect(maxSlow).toBeCloseTo(0.6, 3);
        const replayed = RunelineSim.replay(overlapSim.exportReplay());
        expect(replayed.getStateHash()).toBe(overlapSim.getStateHash());
        checkedOverlap = true;
      }
    }
    expect(checkedOverlap).toBe(true);
  });

  it('runs deterministic runBalanceMatrix smoke test and formats markdown summary', () => {
    const opts = {
      baseSeed: 202611,
      runsPerCell: 1,
      difficulty: 'normal' as const,
      ultPolicy: 'smart_ult' as const,
      waveSet: 'm0' as const,
      maps: ['qingya_trail' as const],
      archetypes: ['flame_choke' as const, 'frost_shatter' as const],
    };
    const reportA = runBalanceMatrix(opts);
    const reportB = runBalanceMatrix(opts);
    expect(reportA).toEqual(reportB);
    expect(reportA.totalRuns).toBe(2);
    expect(reportA.cells).toHaveLength(2);
    expect(reportA.byMap).toHaveLength(1);
    expect(reportA.byArchetype).toHaveLength(2);

    const md = formatBalanceMatrixMarkdown(reportA);
    expect(md).toContain('Runeline Balance Matrix');
    expect(md).toContain('青崖山径');
    expect(md).toContain('焰爆隘口流');
    expect(md).toContain('玄霜控杀流');
  });
});
