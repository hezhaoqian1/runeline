import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  RunelineSim,
  TICK_RATE,
  type SimEvent,
} from '../../src/sim';

describe('Round-4 Strict 4-Axis Quality Audit (v10) Regression Suite', () => {
  it('[P0-1] demotes same-corpse 焰(4)+mut_chain_detonation dual explosions (no double Gen-0) and enforces unified <=16/tick cap', () => {
    const runBurnDetonation = (withMut: boolean) => {
      const sim = new RunelineSim(999, {
        waveSet: 'm1_full',
        startWave: 15,
        enableDraft: false,
        starterHeroes: ['chizhu', 'yanzhui', 'luodun', 'jinsha'],
        starterRunes: ['rune_burn_spread'],
        weeklyMutators: withMut ? ['mut_chain_detonation'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let synergyCount = 0;
      let maxSynergyPerTick = 0;
      let totalSynergyDmg = 0;
      let kills = 0;
      for (let t = 0; t < TICK_RATE * 25 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        let tickSynergy = 0;
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'enemy_killed') kills += 1;
          if (ev.type === 'damage' && ev.source === 'synergy') {
            synergyCount += 1;
            tickSynergy += 1;
            totalSynergyDmg += ev.amount;
          }
        }
        if (tickSynergy > maxSynergyPerTick) maxSynergyPerTick = tickSynergy;
      }
      const vr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
      return { kills, synergyCount, maxSynergyPerTick, totalSynergyDmg, vr };
    };

    const burnOnly = runBurnDetonation(false);
    const burnPlusMut = runBurnDetonation(true);
    expect(burnOnly.vr.ok).toBe(true);
    expect(burnPlusMut.vr.ok).toBe(true);
    expect(burnPlusMut.maxSynergyPerTick).toBeLessThanOrEqual(16);
    // Same-corpse Gen-1 demotion keeps combined damage bounded well below old double Gen-0 inflation (was 5777 vs 4082)
    expect(burnPlusMut.totalSynergyDmg).toBeLessThan(burnOnly.totalSynergyDmg * 1.38);
  });

  it('[P0-2] preserves stored overcharge and real 破阵绝机 refund headroom under mut_overcharge_tide (165) & rune_echo_reservoir (180)', () => {
    const runOverchargedCast = (runes: readonly ('rune_echo_reservoir' | 'rune_wave_charge' | 'rune_spring_surge')[]) => {
      const sim = new RunelineSim(40202, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['xingren'],
        starterRunes: [...runes],
        weeklyMutators: ['mut_overcharge_tide', 'mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const h = sim.getSnapshot().slots[2];
        if (!h || h.energy < h.maxOvercharge - 2) continue;
        const prev = sim.previewUlt(2);
        if (prev && prev.grade === 'perfect' && prev.hitCount >= 3) {
          const eBefore = h.energy;
          sim.drainEvents();
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          const impact = sim.drainEvents().find((e) => e.type === 'ult_impact');
          const eAfter = sim.getSnapshot().slots[2]!.energy;
          const vr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
          return { eBefore, eAfter, prev, impact, vr };
        }
      }
      return null;
    };

    // 1) mut_overcharge_tide alone (165 maxOvercharge): keeps 65 base AND earns real +20..+23 refund (was 0.0!)
    const tide165 = runOverchargedCast(['rune_wave_charge']);
    expect(tide165).not.toBeNull();
    expect(tide165!.vr.ok).toBe(true);
    expect(tide165!.eBefore).toBeGreaterThanOrEqual(163);
    expect(tide165!.prev.refundEnergy).toBeGreaterThanOrEqual(20);
    if (tide165!.impact && tide165!.impact.type === 'ult_impact') {
      expect(tide165!.impact.energyRefund).toBeCloseTo(tide165!.prev.refundEnergy, 3);
    }
    expect(tide165!.eAfter).toBeGreaterThanOrEqual(84);
    expect(tide165!.eAfter).toBeLessThan(95);

    // 2) mut_overcharge_tide + rune_echo_reservoir (180 maxOvercharge): preserves all ~80 stored overcharge (was clamped to 65 -> -15 deleted!) + refund headroom
    const tide180 = runOverchargedCast(['rune_echo_reservoir', 'rune_wave_charge']);
    expect(tide180).not.toBeNull();
    expect(tide180!.vr.ok).toBe(true);
    expect(tide180!.eBefore).toBeGreaterThanOrEqual(178);
    expect(tide180!.prev.refundEnergy).toBeGreaterThanOrEqual(7);
    expect(tide180!.eAfter).toBeGreaterThanOrEqual(86);
    expect(tide180!.eAfter).toBeLessThan(95);
  });

  it('[P1-3] grants mut_execution_window non-early ult execution payoff (<=45% HP) and penalizes Normal early ult debuff/burn', () => {
    // 1) Normal-tier early ult applies 0.70x debuff duration vs 1.0x on good/perfect
    const measureVulnDur = (forceEarly: boolean) => {
      const sim = new RunelineSim(40301, {
        waveSet: 'm1_full',
        startWave: forceEarly ? 1 : 5,
        enableDraft: false,
        starterHeroes: ['yexing'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const h = sim.getSnapshot().slots[2];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(2);
        if (!p || p.hitCount <= 0) continue;
        if (forceEarly ? p.grade === 'early' : p.grade === 'perfect') {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 2 });
          const hit = sim.getSnapshot().enemies.find((e) => e.vulnTimer > 0);
          if (hit) return hit.vulnTimer;
        }
      }
      return 0;
    };
    const earlyDur = measureVulnDur(true);
    const perfectDur = measureVulnDur(false);
    expect(earlyDur).toBeGreaterThan(0);
    expect(perfectDur).toBeGreaterThan(earlyDur * 1.3);

    // 2) mut_execution_window: perfect ult vs unshielded >=70% target gets softened 0.94x (vs 0.88x on non-perfect)
    const measureFirstUltHitOnFullHp = (withExecMut: boolean) => {
      const sim = new RunelineSim(40302, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
        weeklyMutators: withExecMut ? ['mut_execution_window', 'mut_turbo_energy'] : ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const h = sim.getSnapshot().slots[2];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(2);
        if (p && p.grade === 'perfect' && p.hitCount >= 3) {
          sim.drainEvents();
          sim.issueCommand({ type: 'cast_ult', slotIndex: 2 });
          const hits = sim
            .drainEvents()
            .filter(
              (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
                ev.type === 'damage' && ev.source === 'ult',
            );
          if (hits.length > 0) return Math.min(...hits.map((x) => x.amount));
        }
      }
      return 0;
    };
    const baseHit = measureFirstUltHitOnFullHp(false);
    const execHit = measureFirstUltHitOnFullHp(true);
    expect(baseHit).toBeGreaterThan(0);
    // Softened 0.94x on perfect ult vs full-HP unshielded enemies (harmonized in f1653c5; strictly > 0.88x non-perfect)
    expect(execHit / baseHit).toBeCloseTo(0.94, 2);

    // 3) mut_execution_window <=45% HP: non-early perfect ult earns 1.28 * 1.25 = 1.60x vs base ult!
    const measureLowHpBossUlt = (withExecMut: boolean) => {
      const sim = new RunelineSim(40303, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'chizhu', 'xingren', 'xuanpan'],
        starterRunes: ['rune_wave_charge', 'rune_keen_blade', 'rune_pierce_stone'],
        weeklyMutators: withExecMut ? ['mut_execution_window'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 50 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        if (!boss) continue;
        const ratio = boss.hp / boss.maxHp;
        // Let non-jinge allies fire ults while Boss > 45% HP so Boss drops cleanly into <=45% execution range
        if (ratio > 0.45 && t % 6 === 0) {
          for (const allySlot of [1, 2, 3]) {
            const ally = snap.slots[allySlot];
            if (ally && ally.energy >= ally.maxEnergy) {
              sim.issueCommand({ type: 'cast_ult', slotIndex: allySlot });
              break;
            }
          }
          continue;
        }
        const jinge = snap.slots[0];
        if (!jinge || jinge.energy < jinge.maxEnergy) continue;
        if (ratio > 0 && ratio <= 0.45) {
          const prev = sim.previewUlt(0);
          if (prev && prev.grade === 'perfect') {
            sim.drainEvents();
            sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
            const hit = sim
              .drainEvents()
              .find(
                (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
                  ev.type === 'damage' && ev.source === 'ult' && ev.enemyId === boss.id,
              );
            if (hit) {
              const vuln = boss.vulnRatio;
              return hit.amount / (prev.damageMult * (1 + vuln));
            }
          }
        }
      }
      return 0;
    };
    const lowBase = measureLowHpBossUlt(false);
    const lowExec = measureLowHpBossUlt(true);
    expect(lowBase).toBeGreaterThan(0);
    expect(lowExec).toBeGreaterThan(0);
    // Exact 1.28 * 1.25 = 1.60x execution payoff on perfect ult against <=45% HP Boss
    expect(lowExec / lowBase).toBeCloseTo(1.6, 2);
  });

  it('[P1-4] retargets single-target projectiles on mid-flight overkill, grants 影(6) +30% vs <=30% Boss, and calibrates Map #5 abyss bridge shield', () => {
    // 1) Map #5 bridge shield: 0.14 on normal, 0.08 on campaign abyss_seal
    const measureMap5BridgeShield = (difficulty: 'normal' | 'abyss_seal') => {
      const sim = new RunelineSim(40401, {
        mapId: 'mirror_crossing',
        difficulty,
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: ['linyan'],
      });
      // Move linyan to far slot so runners cross the 20% bridge untouched
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 4 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const runner = sim.getSnapshot().enemies.find((e) => e.type === 'ink_runner' && e.dangerRatio >= 0.21);
        if (runner && runner.shield > 0) {
          return { shield: runner.shield, maxHp: runner.maxHp };
        }
      }
      return null;
    };
    const normBridge = measureMap5BridgeShield('normal')!;
    const abyssBridge = measureMap5BridgeShield('abyss_seal')!;
    expect(normBridge.shield).toBe(Math.round(normBridge.maxHp * 0.14));
    expect(abyssBridge.shield).toBe(Math.round(abyssBridge.maxHp * 0.08));

    // 2) 影(6) adds +30% direct/ult execution damage vs <=30% HP Boss (unconditional true-damage jinge ult comparison)
    const runShadowVsBoss = (bonusShadow: number) => {
      const sim = new RunelineSim(40402, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'chizhu', 'xingren', 'xuanpan'],
        starterRunes: ['rune_wave_charge', 'rune_keen_blade', 'rune_pierce_stone'],
        bonusTagCounts: { 影: bonusShadow },
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 50 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        if (!boss) continue;
        const ratio = boss.hp / boss.maxHp;
        if (ratio > 0.3 && t % 6 === 0) {
          for (const allySlot of [1, 2, 3]) {
            const ally = snap.slots[allySlot];
            if (ally && ally.energy >= ally.maxEnergy) {
              sim.issueCommand({ type: 'cast_ult', slotIndex: allySlot });
              break;
            }
          }
          continue;
        }
        const jinge = snap.slots[0];
        if (!jinge || jinge.energy < jinge.maxEnergy) continue;
        if (boss.hp > 0 && ratio <= 0.3) {
          const prev = sim.previewUlt(0);
          if (!prev) continue;
          sim.drainEvents();
          sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
          const hit = sim
            .drainEvents()
            .find(
              (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
                ev.type === 'damage' && ev.source === 'ult' && ev.enemyId === boss.id,
            );
          if (hit) {
            return hit.amount / (prev.damageMult * (1 + boss.vulnRatio));
          }
        }
      }
      return 0;
    };
    expect(ENEMY_DEFS.boss_w5_rocklord.isBoss).toBe(true);
    const s4Hit = runShadowVsBoss(4);
    const s6Hit = runShadowVsBoss(6);
    expect(s4Hit).toBeGreaterThan(0);
    expect(s6Hit).toBeGreaterThan(0);
    expect(s6Hit / s4Hit).toBeCloseTo(1.3, 2);

    // 3) Single-target overkill retarget under 锋(4): 4 single-target 锋 heroes attacking a dense Wave 10 pack lose near-zero basic attacks in flight
    const stSim = new RunelineSim(40403, {
      waveSet: 'm1_full',
      startWave: 10,
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren', 'hanfeng', 'moxiao'],
    });
    stSim.issueCommand({ type: 'start_wave' });
    let stAttacks = 0;
    let stBasicHits = 0;
    for (let t = 0; t < TICK_RATE * 25 && stSim.getPhase() === 'wave'; t++) {
      stSim.step(1);
      for (const ev of stSim.drainEvents()) {
        if (ev.type === 'attack') stAttacks += 1;
        if (ev.type === 'damage' && ev.source === 'basic') stBasicHits += 1;
      }
    }
    expect(stAttacks).toBeGreaterThan(30);
    // With 75px retarget, >97% of single-target shots connect (vs ~94% before retarget)
    expect(stBasicHits / stAttacks).toBeGreaterThan(0.97);
    expect(RunelineSim.verifyReplay(stSim.exportReplay(), stSim.getStateHash()).ok).toBe(true);
  });

  it('[P1-5] keeps read-only previewUlt cluster cache bit-exact and zero-drift across dense 400-enemy ticks', () => {
    const sim = new RunelineSim(40501, {
      waveSet: 'stress_400',
      enableDraft: false,
      starterHeroes: ['chizhu', 'linyan', 'shuangxing', 'bingzhang', 'xuanpan', 'shuangzhu', 'xuanshu', 'qingsuo'],
    });
    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 6);
    const hashBefore = sim.getStateHash();
    const firstPass = [];
    for (let i = 0; i < 8; i++) firstPass.push(sim.previewUlt(i));
    const secondPass = [];
    for (let i = 0; i < 8; i++) secondPass.push(sim.previewUlt(i));
    expect(secondPass).toEqual(firstPass);
    expect(sim.getStateHash()).toBe(hashBefore);
  });
});
