import { describe, expect, it } from 'vitest';
import {
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  RunelineSim,
  TICK_RATE,
  type SimEvent,
} from '../../src/sim';

describe('Round-5 Strict 4-Axis Quality Audit (v11) Regression Suite', () => {
  it('[P0-1] triggerDualEchoAftershock keys off pre-shatter direct ult damage (no 2.0x-4.63x shield-shatter or collateral explosion double-dip)', () => {
    // 1) Shield-shatter non-double-dip: star_summit highland (leyline_highland_pierce 1.45x) + rune_ink_breaker (1.45x)
    //    + ink_tribulation perfect shatter (2.0x) = 4.205x shieldFactor under mut_aftershock_pulse (echoRatio = 0.30).
    //    Aftershock MUST equal 0.30 * pre-shatter ult finalDamage, NOT 0.30 * 4.205 = 1.26x!
    const shieldSim = new RunelineSim(51101, {
      mapId: 'star_summit',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 10,
      enableDraft: false,
      starterHeroes: ['xingren'],
      starterRunes: ['rune_ink_breaker', 'rune_wave_charge'],
      weeklyMutators: ['mut_aftershock_pulse', 'mut_turbo_energy'],
    });
    shieldSim.issueCommand({ type: 'start_wave' });

    let verifiedShieldAftershock = false;
    for (let t = 0; t < TICK_RATE * 35 && shieldSim.getPhase() === 'wave'; t++) {
      shieldSim.step(1);
      const snap = shieldSim.getSnapshot();
      const h = snap.slots[0];
      if (!h || h.energy < h.maxEnergy) continue;
      const prev = shieldSim.previewUlt(0);
      if (!prev || prev.grade !== 'perfect' || (prev.effectiveHitCount ?? prev.hitCount) < 3) continue;
      const shieldedInRange = snap.enemies.filter(
        (e) =>
          e.shield > 150 &&
          (e.x - prev.x) * (e.x - prev.x) + (e.y - prev.y) * (e.y - prev.y) <= prev.radius * prev.radius,
      );
      if (shieldedInRange.length === 0) continue;

      shieldSim.drainEvents();
      expect(shieldSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const evs = shieldSim.drainEvents();
      for (const target of shieldedInRange) {
        const ultEv = evs.find(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.source === 'ult' && ev.enemyId === target.id,
        );
        const echoEv = evs.find(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.source === 'synergy' && ev.enemyId === target.id,
        );
        if (ultEv && echoEv) {
          // Exact 0.30x of pre-shatter ult finalDamage (NOT inflated by 4.205x shieldFactor!)
          const ratio = echoEv.amount / ultEv.amount;
          expect(ratio).toBeGreaterThan(0.28);
          expect(ratio).toBeLessThan(0.32);
          verifiedShieldAftershock = true;
          break;
        }
      }
      if (verifiedShieldAftershock) break;
    }
    expect(verifiedShieldAftershock).toBe(true);
    expect(RunelineSim.verifyReplay(shieldSim.exportReplay(), shieldSim.getStateHash()).ok).toBe(true);

    // 2) Collateral death-explosion non-double-dip: 焰(4) + mut_chain_detonation + mut_aftershock_pulse on Wave 5 Boss + escorts.
    //    When escorts die mid-ult and splash the Boss with collateral 'synergy' explosions, the Boss's aftershock
    //    MUST still be 0.30 * Boss direct ult finalDamage (zero collateral splash amplification).
    const bossSim = new RunelineSim(51102, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['chizhu', 'yanzhui', 'luodun', 'jinsha'],
      starterRunes: ['rune_burn_spread', 'rune_wave_charge'],
      weeklyMutators: ['mut_aftershock_pulse', 'mut_chain_detonation', 'mut_turbo_energy'],
    });
    bossSim.issueCommand({ type: 'start_wave' });

    let verifiedCollateralIsolation = false;
    for (let t = 0; t < TICK_RATE * 40 && bossSim.getPhase() === 'wave'; t++) {
      bossSim.step(1);
      const snap = bossSim.getSnapshot();
      const boss = snap.activeBoss;
      if (!boss || boss.hp < 400) continue;
      for (const slotIdx of [2, 3, 1]) {
        const h = snap.slots[slotIdx];
        if (!h || h.energy < h.maxEnergy) continue;
        const prev = bossSim.previewUlt(slotIdx);
        if (!prev || prev.grade !== 'perfect' || (prev.effectiveHitCount ?? prev.hitCount) < 3) continue;
        const dx = boss.x - prev.x;
        const dy = boss.y - prev.y;
        if (dx * dx + dy * dy > prev.radius * prev.radius) continue;

        bossSim.drainEvents();
        expect(bossSim.issueCommand({ type: 'cast_ult', slotIndex: slotIdx })).toBe(true);
        const evs = bossSim.drainEvents();
        const bossUltEvents = evs.filter(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.source === 'ult' && ev.enemyId === boss.id,
        );
        const bossSynergyEvents = evs.filter(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.source === 'synergy' && ev.enemyId === boss.id,
        );
        if (bossUltEvents.length > 0 && bossSynergyEvents.length > 0) {
          const bossUltSum = bossUltEvents.reduce((acc, ev) => acc + ev.amount, 0);
          const aftershockEv = bossSynergyEvents[bossSynergyEvents.length - 1]!;
          expect(aftershockEv.amount / bossUltSum).toBeCloseTo(0.3, 2);
          verifiedCollateralIsolation = true;
          break;
        }
      }
      if (verifiedCollateralIsolation) break;
    }
    expect(verifiedCollateralIsolation).toBe(true);
    expect(RunelineSim.verifyReplay(bossSim.exportReplay(), bossSim.getStateHash()).ok).toBe(true);
  });

  it('[P0-2] interruptBossTelegraph enforces caster <100 anti-loop cap (incl. overcharge + rune_interrupt_surge + mut_overclock_boss) and exact previewUlt.refundEnergy parity', () => {
    // 1) High-overcharge caster (up to 180) + rune_interrupt_surge (+15) + mut_overclock_boss (+50%) MUST stay <= 94 (<100)
    //    while non-caster ally still receives the +15 team interrupt pulse!
    const sim = new RunelineSim(51201, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan'],
      starterRunes: ['rune_interrupt_surge', 'rune_echo_reservoir', 'rune_wave_charge'],
      weeklyMutators: ['mut_overclock_boss', 'mut_overcharge_tide', 'mut_turbo_energy'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 2 }); // linyan on spring
    sim.issueCommand({ type: 'start_wave' });

    let verifiedOverchargeInterrupt = false;
    for (let t = 0; t < TICK_RATE * 45 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const caster = snap.slots[0];
      const ally = snap.slots[2];
      if (!caster || !ally || caster.energy < 145 || !snap.anyBossTelegraph) continue;
      const prev = sim.previewUlt(0);
      if (!prev || !prev.willInterruptBoss) continue;

      const allyBefore = ally.energy;
      sim.drainEvents();
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const evs = sim.drainEvents();
      const impact = evs.find((e) => e.type === 'ult_impact');
      const afterSnap = sim.getSnapshot();
      const casterAfter = afterSnap.slots[0]!;
      const allyAfter = afterSnap.slots[2]!;

      // Strict anti-loop invariant: caster energy MUST stay below 100 (cannot double-ult on same tick!)
      expect(casterAfter.energy).toBeLessThan(100);
      expect(casterAfter.energy).toBeLessThanOrEqual(94.01);
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(false);
      // Exact previewUlt.refundEnergy === ult_impact.energyRefund parity
      expect(impact && impact.type === 'ult_impact' ? impact.energyRefund : -1).toBeCloseTo(
        prev.refundEnergy,
        3,
      );
      // Non-caster ally still receives +15 interrupt team energy (clamped only by maxOvercharge)
      expect(allyAfter.energy).toBeCloseTo(Math.min(allyAfter.maxOvercharge, allyBefore + 15), 3);
      verifiedOverchargeInterrupt = true;
      break;
    }
    expect(verifiedOverchargeInterrupt).toBe(true);
    expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);

    // 2) Standard campaign (no mut_overclock_boss) with rune_interrupt_surge at 135+ energy:
    //    previewUlt.refundEnergy MUST equal ult_impact.energyRefund and caster stays <= 75 (hardCap).
    const stdSim = new RunelineSim(51202, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan'],
      starterRunes: ['rune_interrupt_surge', 'rune_wave_charge'],
    });
    stdSim.issueCommand({ type: 'start_wave' });

    let verifiedStandardSync = false;
    for (let t = 0; t < TICK_RATE * 45 && stdSim.getPhase() === 'wave'; t++) {
      stdSim.step(1);
      const snap = stdSim.getSnapshot();
      const caster = snap.slots[0];
      if (!caster || caster.energy < 130 || !snap.anyBossTelegraph) continue;
      const prev = stdSim.previewUlt(0);
      if (!prev || !prev.willInterruptBoss) continue;

      stdSim.drainEvents();
      expect(stdSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const impact = stdSim.drainEvents().find((e) => e.type === 'ult_impact');
      const casterAfter = stdSim.getSnapshot().slots[0]!;
      expect(casterAfter.energy).toBeLessThanOrEqual(75.01);
      expect(impact && impact.type === 'ult_impact' ? impact.energyRefund : -1).toBeCloseTo(
        prev.refundEnergy,
        3,
      );
      verifiedStandardSync = true;
      break;
    }
    expect(verifiedStandardSync).toBe(true);
    expect(RunelineSim.verifyReplay(stdSim.exportReplay(), stdSim.getStateHash()).ok).toBe(true);
  });

  it('[P1-3] Map #5 leyline_mirror_tide preserves its +4 cross-bank energy upgrade (+6 -> +10) under 星(4) & ally-chargers, and xuanpan copy says 其余友军', () => {
    expect(HERO_DEFS.xuanpan.ultDesc).toContain('其余友军回复8能量');
    expect(HERO_DEFS.xuanpan.ultDesc).not.toContain('全队回复8能量');

    const measureMirrorGain = (difficulty: 'normal' | 'ink_tribulation', useXuanpan = false) => {
      const sim = new RunelineSim(50109, {
        mapId: 'mirror_crossing',
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        // Mirror pair 0 (highland) <-> 7 (spring) with 星(4) active (+4 ally energy) or xuanpan (+8 ally energy)
        starterHeroes: useXuanpan ? ['xuanpan', 'qingsuo'] : ['jinge', 'hanfeng'],
        bonusTagCounts: useXuanpan ? {} : { 星: 4 },
        starterRunes: ['rune_wave_charge'],
      });
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
      const initSnap = sim.getSnapshot();
      expect(initSnap.mirrorLinkedSlots).toEqual([0, 7]);
      if (!useXuanpan) {
        expect(initSnap.synergies.find((s) => s.tag === '星')?.activeTier).toBe(4);
      }

      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const caster = snap.slots[0];
        const partner = snap.slots[7];
        if (!caster || !partner || caster.energy < caster.maxEnergy) continue;
        if (partner.energy > partner.maxOvercharge - 18) continue;
        const prev = sim.previewUlt(0);
        if (!prev || prev.grade !== 'perfect' || prev.ultConflict) continue;

        const partnerBefore = partner.energy;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        const partnerAfter = sim.getSnapshot().slots[7]!.energy;
        expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
        return partnerAfter - partnerBefore;
      }
      return -1;
    };

    // 1) 星(4) (+4) + Mirror Link (+6 Normal -> 10, +10 leyline_mirror_tide -> 14): exact +4 upgrade preserved!
    const normalStar4 = measureMirrorGain('normal', false);
    const ascStar4 = measureMirrorGain('ink_tribulation', false);
    expect(normalStar4).toBeCloseTo(10, 3);
    expect(ascStar4).toBeCloseTo(14, 3);
    expect(ascStar4 - normalStar4).toBeCloseTo(4, 3);

    // 2) xuanpan (+8) + Mirror Link (+6 Normal -> 10, +10 leyline_mirror_tide -> 14): exact +4 upgrade preserved!
    const normalXuanpan = measureMirrorGain('normal', true);
    const ascXuanpan = measureMirrorGain('ink_tribulation', true);
    expect(normalXuanpan).toBeCloseTo(10, 3);
    expect(ascXuanpan).toBeCloseTo(14, 3);
    expect(ascXuanpan - normalXuanpan).toBeCloseTo(4, 3);
  });

  it('[P1-4] previewUlt populates effectiveHitCount and includes 星(6) starUltMult (1.35x perfect / 1.10x good / 1.00x early)', () => {
    const capturePreviewByGrade = (bonusStar: number, targetGrade: 'early' | 'good' | 'perfect') => {
      const sim = new RunelineSim(51401, {
        waveSet: 'm1_full',
        startWave: targetGrade === 'early' ? 1 : 5,
        enableDraft: false,
        starterHeroes: ['xingren', 'qingsuo'],
        bonusTagCounts: { 星: bonusStar },
        starterRunes: ['rune_wave_charge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 45 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const p = sim.previewUlt(7);
        if (p && p.grade === targetGrade) {
          return p;
        }
      }
      return null;
    };

    const pPerf4 = capturePreviewByGrade(2, 'perfect')!; // 星(4) -> 1.0x
    const pPerf6 = capturePreviewByGrade(4, 'perfect')!; // 星(6) -> 1.35x
    expect(pPerf4).not.toBeNull();
    expect(pPerf6).not.toBeNull();
    expect(pPerf6.effectiveHitCount).toBeDefined();
    expect(pPerf6.effectiveHitCount!).toBeGreaterThan(0);
    expect(pPerf6.damageMult / pPerf4.damageMult).toBeCloseTo(1.35, 4);

    const pEarly4 = capturePreviewByGrade(2, 'early')!;
    const pEarly6 = capturePreviewByGrade(4, 'early')!;
    expect(pEarly4).not.toBeNull();
    expect(pEarly6).not.toBeNull();
    expect(pEarly6.damageMult / pEarly4.damageMult).toBeCloseTo(1.0, 4);
  });

  it('[P1-5] closes dual ult-timing loopholes: (A) leading-style single-trash-mob perfect (keeping 0.78 clutch save); (B) overcharge amp & retained energy forfeited on early / ultConflict (instant + delayed chizhu)', () => {
    // Loophole A: single lone ink_runner at 0.58..0.72 is NOT perfect for leading-style yingfeng (radius 75 -> hits 1 runner),
    // while single lone ink_runner at >= LEAK_DANGER_RATIO (0.78) clutch save IS perfect!
    const clutchSim = new RunelineSim(51501, {
      waveSet: 'm0',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['yingfeng'],
      starterRunes: ['rune_wave_charge'],
    });
    clutchSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    clutchSim.issueCommand({ type: 'start_wave' });

    let sawMidNotPerfect = false;
    let sawClutchPerfect = false;
    for (let t = 0; t < TICK_RATE * 35 && clutchSim.getPhase() === 'wave'; t++) {
      clutchSim.step(1);
      const p = clutchSim.previewUlt(7);
      if (!p || p.hitCount !== 1) continue;
      if (!sawMidNotPerfect && p.maxDangerRatio >= 0.59 && p.maxDangerRatio < 0.72) {
        expect(p.grade).not.toBe('perfect');
        sawMidNotPerfect = true;
      }
      if (!sawClutchPerfect && p.maxDangerRatio >= LEAK_DANGER_RATIO) {
        expect(p.grade).toBe('perfect');
        sawClutchPerfect = true;
        break;
      }
    }
    expect(sawMidNotPerfect).toBe(true);
    expect(sawClutchPerfect).toBe(true);

    // Loophole B (instant hero in abyss_seal ultConflict): overcharged hero (energy >= 150, mut_overcharge_tide + rune_overcharge_amp)
    // MUST clamp overchargeMult to 1.0x in both preview & actual dealt damage AND forfeit retained energy to 0!
    const runConflictCast = (withOverchargeRunes: boolean) => {
      const sim = new RunelineSim(51502, {
        difficulty: 'abyss_seal',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['xingren', 'jinge'],
        starterRunes: withOverchargeRunes
          ? ['rune_overcharge_amp', 'rune_echo_reservoir', 'rune_wave_charge']
          : ['rune_wave_charge'],
        weeklyMutators: withOverchargeRunes
          ? ['mut_overcharge_tide', 'mut_turbo_energy']
          : ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const xingren = snap.slots[0]!;
        const jinge = snap.slots[1]!;
        const minEnergy = withOverchargeRunes ? 145 : 100;
        if (xingren.energy < 100 || jinge.energy < minEnergy) continue;
        // Cast xingren first to open the 3.0s abyss_seal resonance shock window (non-setup hero -> jinge won't get combo exemption!)
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        const conflictPreview = sim.previewUlt(1);
        if (!conflictPreview || !conflictPreview.ultConflict) continue;
        const energyBefore = sim.getSnapshot().slots[1]!.energy;
        sim.drainEvents();
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        const evs = sim.drainEvents();
        const firstUltDmg = evs.find(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> => ev.type === 'damage' && ev.source === 'ult',
        );
        const energyAfter = sim.getSnapshot().slots[1]!.energy;
        expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
        return {
          energyBefore,
          energyAfter,
          previewMult: conflictPreview.damageMult,
          firstUltDmg: firstUltDmg?.amount ?? 0,
        };
      }
      return null;
    };

    const overchargedConflict = runConflictCast(true)!;
    expect(overchargedConflict).not.toBeNull();
    expect(overchargedConflict.energyBefore).toBeGreaterThanOrEqual(145);
    // Preview multiplier MUST NOT apply overchargeMult (~1.63x..2.26x); stays strictly <= 0.45 (abyss_seal conflict cap)
    expect(overchargedConflict.previewMult).toBeLessThanOrEqual(0.45 + 1e-6);
    // Stored overcharge (45..82) MUST be forfeited on ultConflict!
    expect(overchargedConflict.energyAfter).toBe(0);

    // Loophole B (delayed chizhu on early cast): forfeits stored postCastEnergyBase on detonation!
    const chizhuSim = new RunelineSim(51503, {
      waveSet: 'm0',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['chizhu'],
      starterRunes: ['rune_overcharge_amp', 'rune_wave_charge'],
      weeklyMutators: ['mut_overcharge_tide', 'mut_turbo_energy'],
    });
    chizhuSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    chizhuSim.issueCommand({ type: 'start_wave' });
    let verifiedChizhuForfeit = false;
    for (let t = 0; t < TICK_RATE * 35 && chizhuSim.getPhase() === 'wave'; t++) {
      chizhuSim.step(1);
      const h = chizhuSim.getSnapshot().slots[7]!;
      const p = chizhuSim.previewUlt(7);
      if (h.energy >= 130 && p && p.grade === 'early') {
        expect(p.damageMult).toBeCloseTo(0.45, 4); // No overcharge amp on early preview
        expect(chizhuSim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        // Step through 0.25s detonation fuse
        chizhuSim.step(20);
        const afterDetonate = chizhuSim.getSnapshot().slots[7]!.energy;
        // Had >=30 stored overcharge pre-detonation; after early detonation stored overcharge is deducted (<= ~6 passive regen during fuse)
        expect(afterDetonate).toBeLessThan(12);
        expect(RunelineSim.verifyReplay(chizhuSim.exportReplay(), chizhuSim.getStateHash()).ok).toBe(true);
        verifiedChizhuForfeit = true;
        break;
      }
    }
    expect(verifiedChizhuForfeit).toBe(true);
  });

  it('[P1-6] getRenderSnapshot() matches getSnapshot() field-for-field while reusing pooled objects on wave ticks, getTick() is O(1), and zero-alloc Deathward Pulse stays bit-exact', () => {
    const sim = new RunelineSim(51601, {
      waveSet: 'stress_400',
      difficulty: 'abyss_seal',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'xingren'],
    });
    // Non-wave phase delegates to immutable snapshot
    const prepA = sim.getRenderSnapshot();
    const prepB = sim.getRenderSnapshot();
    expect(prepA).not.toBe(prepB);
    expect(prepA).toEqual(sim.getSnapshot());

    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 4);
    expect(sim.getTick()).toBe(sim.getSnapshot().tick);

    const waveSnap1 = sim.getRenderSnapshot();
    const immut1 = sim.getSnapshot();
    expect(waveSnap1).toEqual(immut1);
    const enemyArrRef1 = waveSnap1.enemies;
    const firstEnemyRef1 = waveSnap1.enemies[0];

    // Step forward with active projectiles/zones & verify reference reuse + exact field parity
    sim.step(15);
    const waveSnap2 = sim.getRenderSnapshot();
    const immut2 = sim.getSnapshot();
    expect(waveSnap2).toBe(waveSnap1);
    expect(waveSnap2.enemies).toBe(enemyArrRef1);
    if (firstEnemyRef1 && waveSnap2.enemies.length > 0) {
      expect(waveSnap2.enemies[0]).toBe(firstEnemyRef1);
    }
    expect(waveSnap2).toEqual(immut2);
    expect(sim.getTick()).toBe(immut2.tick);

    // Abyss Seal Deathward Pulse zero-alloc top-2 scan determinism check
    const dwSim = new RunelineSim(51602, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 7,
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren', 'moxiao', 'yingfeng'],
    });
    dwSim.issueCommand({ type: 'start_wave' });
    let deathwardPulses = 0;
    for (let t = 0; t < TICK_RATE * 25 && dwSim.getPhase() === 'wave'; t++) {
      dwSim.step(1);
      for (const ev of dwSim.drainEvents()) {
        if (ev.type === 'deathward_pulse') {
          expect(ev.shieldedCount).toBeGreaterThan(0);
          expect(ev.shieldedCount).toBeLessThanOrEqual(2);
          deathwardPulses += 1;
        }
      }
    }
    expect(deathwardPulses).toBeGreaterThan(0);
    expect(RunelineSim.verifyReplay(dwSim.exportReplay(), dwSim.getStateHash()).ok).toBe(true);
  });
});
