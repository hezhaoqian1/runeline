import { describe, expect, it } from 'vitest';
import {
  M1_FULL_WAVES,
  RunelineSim,
  TICK_RATE,
  type RewardChoice,
} from '../../src/sim';
import { decideAndCastUlt } from '../../src/headless';
import { computeRewardImpact } from '../../src/ui/rewardPreview';

describe('Round-4 Read-Only 4-Axis Audit — Complete Regression Suite (M6-3)', () => {
  it('[P0-1] Final Boss pierces 盾(6) half-leak & shatters gateShield (no 98%-HP shield cheese) and caps single-ult shield gain at +2', () => {
    // 1a) Wave 30 Final Boss (青崖墨主, leakDamage=20) ignores 盾(6) halveLeakDamage and shatters gateShield=6+ -> fatal 20 damage!
    const w30Sim = new RunelineSim(9701, {
      waveSet: 'm1_full',
      startWave: 30,
      difficulty: 'normal',
      starterHeroes: ['luodun', 'bingzhang', 'xuanpan', 'jinge', 'moyu'],
      starterRunes: ['rune_emblem_shield', 'rune_gate_bastion', 'rune_ult_shield'],
    });
    // Use a squad that survives Wave 30 escorts with >= 18 HP + 8 gateShield (盾(6) + bastion) but lacks Boss-kill DPS so Final Boss reaches seal
    const leakSim = new RunelineSim(9702, {
      waveSet: 'm1_full',
      startWave: 30,
      difficulty: 'normal',
      starterHeroes: ['luodun', 'bingzhang', 'xuanpan', 'linyan', 'moyu'],
      bonusTagCounts: { 盾: 6 },
      starterRunes: ['rune_gate_bastion', 'rune_ult_shield', 'rune_spring_surge', 'rune_wave_charge'],
    });
    leakSim.issueCommand({ type: 'start_wave' });
    expect(leakSim.getSnapshot().gateShield).toBeGreaterThanOrEqual(8); // 盾(6) 6 + rune_gate_bastion 2 = 8

    let sawBossLeak = false;
    for (let t = 0; t < TICK_RATE * 90 && leakSim.getPhase() === 'wave'; t++) {
      leakSim.step(1);
      if (t % 6 === 0) decideAndCastUlt(leakSim, 'smart_ult');
      for (const ev of leakSim.drainEvents()) {
        if (ev.type === 'enemy_leaked' && ev.enemyType === 'boss_w30_ink_sovereign') {
          expect(ev.damage).toBe(20);
          expect(ev.remainingShield).toBe(0);
          expect(ev.remainingHp).toBe(0);
          sawBossLeak = true;
        }
      }
    }
    expect(sawBossLeak).toBe(true);
    expect(leakSim.getPhase()).toBe('defeat');

    // 1b) Single-ult shield gain is capped at exactly +2 even with 盾(6) (+1) + xuanpan (+1) + rune_ult_shield (+1 on perfect = +3 uncapped)
    w30Sim.issueCommand({ type: 'start_wave' });
    // With 盾(6) + rune_emblem_shield + rune_gate_bastion + rune_ult_shield, start shield <= 10 and maxGateShield = 16 (plenty of room)
    expect(w30Sim.getSnapshot().gateShield).toBeLessThanOrEqual(10);
    let checkedShieldCap = false;
    for (let t = 0; t < TICK_RATE * 25 && !checkedShieldCap; t++) {
      w30Sim.step(1);
      w30Sim.drainEvents();
      const sn = w30Sim.getSnapshot();
      const xuanpan = sn.heroes.find((h) => h.id === 'xuanpan');
      if (xuanpan && xuanpan.energy >= xuanpan.maxEnergy) {
        const prev = w30Sim.previewUlt(xuanpan.slotIndex);
        if (prev && prev.grade === 'perfect') {
          const before = sn.gateShield;
          expect(w30Sim.issueCommand({ type: 'cast_ult', slotIndex: xuanpan.slotIndex })).toBe(true);
          const gained = w30Sim.getSnapshot().gateShield - before;
          expect(gained).toBe(2);
          checkedShieldCap = true;
        }
      }
    }
    expect(checkedShieldCap).toBe(true);

    // 1c) Wave 30 Boss speedScale is capped <= 1.12 (not 1.50 sprint) and hpScale trimmed for real DPS kills
    const w30 = M1_FULL_WAVES[29]!;
    const bossG = w30.groups.find((g) => g.enemyId === 'boss_w30_ink_sovereign')!;
    expect(bossG.speedScale).toBeLessThanOrEqual(1.12);
    expect(bossG.hpScale).toBeLessThanOrEqual(3.5);
  });

  it('[P0-2] blocks normal-tier early ult setup/shield/hero-refund spam and paces normal combo 破阵绝机 to 2.2s rhythm', () => {
    // 2a) On normal difficulty, an early linyan ult must NOT plant ultSetupTimer onto enemies
    const earlySim = new RunelineSim(9703, {
      waveSet: 'm1_full',
      startWave: 1,
      difficulty: 'normal',
      starterHeroes: ['linyan', 'xuanpan', 'xingren'],
      starterRunes: ['rune_wave_charge'],
      bonusTagCounts: { 盾: 4 },
    });
    earlySim.issueCommand({ type: 'start_wave' });
    let checkedEarlyNoSetup = false;
    for (let t = 0; t < TICK_RATE * 20 && !checkedEarlyNoSetup; t++) {
      earlySim.step(1);
      earlySim.drainEvents();
      const sn = earlySim.getSnapshot();
      const linyan = sn.slots[0];
      const xuanpan = sn.slots[1];
      if (linyan && linyan.energy >= linyan.maxEnergy && xuanpan && xuanpan.energy >= xuanpan.maxEnergy) {
        const pl = earlySim.previewUlt(0);
        const px = earlySim.previewUlt(1);
        if (pl && pl.grade === 'early' && px && px.grade === 'early') {
          const shieldBefore = sn.gateShield;
          expect(earlySim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          // Early linyan must NOT grant shield or paint ultSetupTimer!
          expect(earlySim.getSnapshot().gateShield).toBe(shieldBefore);
          const afterX = earlySim.previewUlt(1);
          expect(afterX?.comboCount ?? 0).toBe(0);
          const afterXing = earlySim.previewUlt(2);
          expect(afterXing?.comboCount ?? 0).toBe(0);
          checkedEarlyNoSetup = true;
        }
      }
    }
    expect(checkedEarlyNoSetup).toBe(true);

    // 2b) Normal combo payoff pacing: 1st burst follow-up after valid setup earns combo 破阵绝机,
    //     while an immediate 2nd mashed burst 0 ticks later does NOT harvest a second combo 破阵绝机!
    const paceSim = new RunelineSim(9704, {
      waveSet: 'm1_full',
      startWave: 4, // tanky wave so all 3 charge cleanly; non-leading burst yanzhui relies on combo for 破阵绝机
      difficulty: 'normal',
      starterHeroes: ['linyan', 'xingren', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    paceSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 4 }); // yanzhui(2) -> mid choke(4)
    paceSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 }); // xingren(1) -> mid spring(5)
    paceSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // linyan(0) -> upper spring(2)
    paceSim.issueCommand({ type: 'start_wave' });
    let checkedComboPace = false;
    for (let t = 0; t < TICK_RATE * 45 && !checkedComboPace; t++) {
      paceSim.step(1);
      paceSim.drainEvents();
      const sn = paceSim.getSnapshot();
      const lin = sn.slots[2];
      const xing = sn.slots[5];
      const yan = sn.slots[4];
      if (lin && lin.energy >= 100 && xing && xing.energy >= 100 && yan && yan.energy >= 100) {
        const pl = paceSim.previewUlt(2);
        if (pl && pl.grade !== 'early' && pl.hitCount >= 4 && pl.maxDangerRatio >= 0.32) {
          expect(paceSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          const p1 = paceSim.previewUlt(5);
          if (p1 && p1.grade === 'perfect' && p1.comboCount >= 2) {
            expect(paceSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
            // Immediately mashing yanzhui while 2.2s combo cooldown is active MUST see comboCount === 0!
            const p2 = paceSim.previewUlt(4);
            expect(p2).not.toBeNull();
            expect(p2!.comboCount).toBe(0);
            // Replay bit-exact with normalComboPayoffCooldown > 0 hashed
            const replayed = RunelineSim.replay(paceSim.exportReplay());
            expect(replayed.getStateHash()).toBe(paceSim.getStateHash());
            checkedComboPace = true;
          }
        }
      }
    }
    expect(checkedComboPace).toBe(true);
  });

  it('[P1-1] preserves Ascension frost_seal combo exemption across full zone duration (t+1.8s) while blocking early-cast zones', () => {
    const sim = new RunelineSim(9903, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 19,
      starterHeroes: ['linyan', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    sim.issueCommand({ type: 'start_wave' });

    let linyanFired = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      sim.step(1);
      sim.drainEvents();
      const sn = sim.getSnapshot();
      const lin = sn.slots[2];
      const xing = sn.slots[5];
      if (lin && lin.energy >= 100 && xing && xing.energy >= 100) {
        const pl = sim.previewUlt(2);
        if (pl && pl.grade === 'perfect' && pl.hitCount >= 5) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          linyanFired = true;
          break;
        }
      }
    }
    expect(linyanFired).toBe(true);

    // Advance 1.8s (well past initial 1.3s freeze, while 4.75s frost_seal still has ~3s left & ultResonanceTimer still > 1s!)
    for (let t = 0; t < Math.round(TICK_RATE * 1.8); t++) {
      sim.step(1);
      sim.drainEvents();
    }
    const midSnap = sim.getSnapshot();
    expect(midSnap.ultResonanceTimer).toBeGreaterThan(0.5);
    expect(midSnap.zones.some((z) => z.kind === 'frost_seal' && z.remaining > 2.0)).toBe(true);
    const xingPreview = sim.previewUlt(5);
    expect(xingPreview).not.toBeNull();
    expect(xingPreview!.comboCount).toBeGreaterThanOrEqual(2);
    expect(xingPreview!.ultConflict).toBeUndefined();
    expect(xingPreview!.grade).toBe('perfect');

    // Bit-exact replay with zone.canSetup hashed
    const replayed = RunelineSim.replay(sim.exportReplay());
    expect(replayed.getStateHash()).toBe(sim.getStateHash());

    // Early-cast frost_seal on abyss_seal must NOT grant combo exemption after stepping through updateAuraZones
    const earlyZoneSim = new RunelineSim(9904, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 1,
      starterHeroes: ['linyan', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    earlyZoneSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    earlyZoneSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    earlyZoneSim.issueCommand({ type: 'start_wave' });
    let checkedEarlyZone = false;
    for (let t = 0; t < TICK_RATE * 20 && !checkedEarlyZone; t++) {
      earlyZoneSim.step(1);
      earlyZoneSim.drainEvents();
      const sn = earlyZoneSim.getSnapshot();
      const lin = sn.slots[2];
      const xing = sn.slots[5];
      if (lin && lin.energy >= 100 && xing && xing.energy >= 100) {
        const pl = earlyZoneSim.previewUlt(2);
        if (pl && pl.grade === 'early' && pl.hitCount >= 2) {
          expect(earlyZoneSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          // Step 0.3s so updateAuraZones runs on the early-cast frost_seal
          for (let k = 0; k < Math.round(TICK_RATE * 0.3); k++) {
            earlyZoneSim.step(1);
            earlyZoneSim.drainEvents();
          }
          expect(earlyZoneSim.getSnapshot().zones.some((z) => z.kind === 'frost_seal')).toBe(true);
          const xPrev = earlyZoneSim.previewUlt(5);
          expect(xPrev).not.toBeNull();
          expect(xPrev!.comboCount).toBe(0);
          expect(xPrev!.ultConflict).toBe(true);
          checkedEarlyZone = true;
        }
      }
    }
    expect(checkedEarlyZone).toBe(true);
  });

  it('[P1-2] normalizes Boss hpScale for 焰(4) burn explosions and scales Boss summons by wave regular hpScale', () => {
    // 4a) Wave 10 Boss (boss_w10_mistqueen) summons ink_runners scaled by wave hpScale (~3.8 * 0.55), NOT tiny boss.hpScale (1.25 * 0.55 = 39 HP!)
    const w10Sim = new RunelineSim(9710, {
      waveSet: 'm1_full',
      startWave: 10,
      difficulty: 'normal',
      starterHeroes: ['jinge'],
    });
    w10Sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 }); // let boss cast 千纸召魅 uninterrupted
    w10Sim.issueCommand({ type: 'start_wave' });
    let checkedSummonHp = false;
    for (let t = 0; t < TICK_RATE * 30 && !checkedSummonHp; t++) {
      w10Sim.step(1);
      const evs = w10Sim.drainEvents();
      if (evs.some((e) => e.type === 'boss_skill' && e.enemyType === 'boss_w10_mistqueen')) {
        const summons = w10Sim.getSnapshot().enemies.filter((e) => e.type === 'ink_runner');
        expect(summons.length).toBeGreaterThanOrEqual(4);
        // Base ink_runner maxHp = 56; Wave 10 hpScale = 3.80 -> 3.80 * 0.55 * 56 = ~117 HP (was 39 HP before fix!)
        expect(summons[0]!.maxHp).toBeGreaterThan(95);
        checkedSummonHp = true;
      }
    }
    expect(checkedSummonHp).toBe(true);

    // 4b) 焰(4) burn explosion normalizes Boss hpScale by maxHp/250 so Wave 10 Boss (maxHp=2250, hpScale=1.25) explodes well above raw cap=75/victim!
    const burnBossSim = new RunelineSim(9711, {
      waveSet: 'm1_full',
      startWave: 10,
      difficulty: 'normal',
      starterHeroes: ['chizhu', 'chizhu', 'chizhu', 'yanzhui', 'jinsha', 'chiwei', 'linyan'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown', 'rune_boss_slayer'],
    });
    burnBossSim.issueCommand({ type: 'start_wave' });
    let perVictimBossExplosion = 0;
    let bossExplosionCount = 0;
    let prevSnap = burnBossSim.getSnapshot();
    for (let t = 0; t < TICK_RATE * 60 && burnBossSim.getPhase() === 'wave'; t++) {
      prevSnap = burnBossSim.getSnapshot();
      burnBossSim.step(1);
      if (t % 6 === 0) decideAndCastUlt(burnBossSim, 'smart_ult');
      const evs = burnBossSim.drainEvents();
      const kb = evs.find((e) => e.type === 'enemy_killed' && e.enemyType === 'boss_w10_mistqueen');
      if (kb && kb.type === 'enemy_killed') {
        const bossSyn = evs.find(
          (e) =>
            e.type === 'damage' &&
            e.source === 'synergy' &&
            Math.hypot(e.x - kb.x, e.y - kb.y) < 1,
        );
        const nearby = prevSnap.enemies.filter(
          (e) => e.id !== kb.enemyId && Math.hypot(e.x - kb.x, e.y - kb.y) <= 95,
        );
        if (bossSyn && bossSyn.type === 'damage' && nearby.length > 0) {
          bossExplosionCount = nearby.length;
          perVictimBossExplosion = bossSyn.amount / nearby.length;
        }
        break;
      }
    }
    expect(bossExplosionCount).toBeGreaterThanOrEqual(1);
    // Unnormalized hpScale=1.25 capped W10 Boss explosion at 75/victim (<=98 even with vuln); normalized effectiveScale=9 yields ~190/victim (>125)!
    expect(perVictimBossExplosion).toBeGreaterThan(125);
  });

  it('[P1-3] bounds stress_400 high-density damage events per tick (<= 40 instead of 319) with bit-exact replay', () => {
    const sim = new RunelineSim(4001, {
      waveSet: 'stress_400',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'bingzhang', 'yanzhui', 'xingren', 'luodun', 'moyu'],
    });
    sim.issueCommand({ type: 'start_wave' });
    let maxDmgEvents = 0;
    let sawDenseWave = false;
    for (let t = 0; t < TICK_RATE * 22 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      if (t % 6 === 0) decideAndCastUlt(sim, 'spam_ult');
      const snap = sim.getSnapshot();
      if (snap.enemies.length >= 150) sawDenseWave = true;
      const dmgCount = sim.drainEvents().filter((e) => e.type === 'damage').length;
      if (dmgCount > maxDmgEvents) maxDmgEvents = dmgCount;
    }
    expect(sawDenseWave).toBe(true);
    expect(maxDmgEvents).toBeLessThanOrEqual(40);
    const replayed = RunelineSim.replay(sim.exportReplay());
    expect(replayed.getStateHash()).toBe(sim.getStateHash());
  });

  it('[P2-1] distinguishes bench-to-board star-up copy in computeRewardImpact', () => {
    // 2 copies of chizhu on bench (NOT on board!), plus open board slots -> picking 3rd chizhu merges to 2★ AND deploys onto board!
    const sim = new RunelineSim(9721, {
      starterHeroes: ['jinge', 'chizhu', 'chizhu'],
    });
    // Move both chizhu copies onto bench so chizhu is ONLY on bench while board has open slots
    expect(sim.issueCommand({ type: 'move_to_bench', slotIndex: 1 })).toBe(true);
    expect(sim.issueCommand({ type: 'move_to_bench', slotIndex: 2 })).toBe(true);
    const snap = sim.getSnapshot();
    expect(snap.heroes.some((h) => h.id === 'chizhu')).toBe(false);
    expect(snap.bench.filter((b) => b.id === 'chizhu')).toHaveLength(2);

    const starUpChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'chizhu',
      title: '赤烛',
      badge: '立即升2星',
      color: 'vermilion',
      headline: '',
      subline: '',
      willStarUp: 2,
      synergyDeltas: [],
    };
    const impact = computeRewardImpact(starUpChoice, snap);
    expect(impact.tone).toBe('good');
    expect(impact.text).toContain('并上阵');
    expect(impact.text).not.toContain('不占新人口');

    // Also verify 1× 2★ on board + 2× 1★ on bench + open board slot -> picking 3rd 1★ deploys merged 2★ onto board (NOT in-place!)
    const mixedSim = new RunelineSim(9722, {
      starterHeroes: ['jinge', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu'],
    });
    // First 3 chizhu auto-merged to 2★ on slot 1; remaining 2× 1★ sit on slots 2 & 3 -> move both 1★ to bench
    expect(mixedSim.issueCommand({ type: 'move_to_bench', slotIndex: 2 })).toBe(true);
    expect(mixedSim.issueCommand({ type: 'move_to_bench', slotIndex: 3 })).toBe(true);
    const mixedSnap = mixedSim.getSnapshot();
    expect(mixedSnap.heroes.some((h) => h.id === 'chizhu' && h.star === 2)).toBe(true);
    expect(mixedSnap.heroes.some((h) => h.id === 'chizhu' && h.star === 1)).toBe(false);
    const mixedImpact = computeRewardImpact(starUpChoice, mixedSnap);
    expect(mixedImpact.text).toContain('并上阵');
    expect(mixedImpact.text).not.toContain('不占新人口');
  });

  it('[Balance] dampens Boss slow magnitude via ccResist while leaving non-boss slow intact', () => {
    const sim = new RunelineSim(9730, {
      waveSet: 'm1_full',
      startWave: 30,
      difficulty: 'normal',
      starterHeroes: ['linyan'],
      starterRunes: ['rune_wave_charge'],
    });
    sim.issueCommand({ type: 'start_wave' });
    let checkedBossSlow = false;
    let checkedMobSlow = false;
    for (let t = 0; t < TICK_RATE * 25 && !(checkedBossSlow && checkedMobSlow); t++) {
      sim.step(1);
      sim.drainEvents();
      const sn = sim.getSnapshot();
      const lin = sn.slots[0];
      if (lin && lin.energy >= lin.maxEnergy && sn.enemies.some((e) => e.isBoss)) {
        sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
        const post = sim.getSnapshot();
        const boss = post.enemies.find((e) => e.type === 'boss_w30_ink_sovereign');
        const mob = post.enemies.find((e) => !e.isBoss && e.slowTimer > 0 && !e.isFlying);
        if (boss && boss.slowTimer > 0) {
          // W30 Boss has ccResist=0.72 -> 0.60 * (1 - 0.72 * 0.48) = ~0.393 (strictly < 0.45, not unmitigated 0.60!)
          expect(boss.slowRatio).toBeGreaterThan(0.3);
          expect(boss.slowRatio).toBeLessThan(0.45);
          checkedBossSlow = true;
        }
        if (mob) {
          expect(mob.slowRatio).toBeCloseTo(0.6, 3);
          checkedMobSlow = true;
        }
      }
    }
    expect(checkedBossSlow).toBe(true);
    expect(checkedMobSlow).toBe(true);
  });
});
