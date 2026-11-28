import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE, type HeroId } from '../../src/sim';

describe('M1-2a: Synergy 2/4/6 audit fixes, star-up preservation, replayability & balance guardrails', () => {
  it('prevents 0-tick infinite ult loops across 8-hero 星(4/6)+玄磐+霜星 and 影(4)+赤威', () => {
    // 8-hero 星(6) + xuanpan + shuangxing: previously cast 86-160 ults in 0ms
    const squad: HeroId[] = [
      'xuanpan',
      'shuangxing',
      'chizhu',
      'xingren',
      'yexing',
      'bingzhang',
      'linyan',
      'moyu',
    ];
    const sim = new RunelineSim(9001, {
      starterHeroes: squad,
      bonusTagCounts: { 星: 1 }, // 5 星 heroes + 1 = 星(6)
    });
    expect(sim.getSnapshot().synergies.find((s) => s.tag === '星')?.activeTier).toBe(6);

    // Advance to Wave 5 so enemies are plentiful, waiting passively without casting until all 8 reach 100 energy
    for (let w = 1; w <= 4; w++) {
      sim.issueCommand({ type: 'start_wave' });
      while (sim.getSnapshot().phase === 'wave') sim.step(1);
    }
    sim.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 30; i++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      if (snap.phase !== 'wave') break;
      if (snap.enemies.length >= 6 && snap.heroes.every((h) => h.energy >= h.maxEnergy)) {
        break;
      }
    }

    // Attempt to fire as many ults as possible on the SAME tick (0ms elapsed)
    let sameTickCasts = 0;
    for (let round = 0; round < 30; round++) {
      const snap = sim.getSnapshot();
      if (snap.phase !== 'wave' || snap.enemies.length === 0) break;
      const ready = snap.heroes.find((h) => h.energy >= h.maxEnergy);
      if (!ready) break;
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: ready.slotIndex })).toBe(true);
      sameTickCasts += 1;
    }

    // At most 8 casts (once per hero) — NEVER refilling to 100 on the same tick!
    expect(sameTickCasts).toBeGreaterThanOrEqual(1);
    expect(sameTickCasts).toBeLessThanOrEqual(8);
    for (const hero of sim.getSnapshot().heroes) {
      expect(hero.energy).toBeLessThan(hero.maxEnergy);
    }

    // Also test 影(4)+赤威 single-hero kill-energy + self-refund loop: cannot recast in 0ms!
    const shadowChiwei = new RunelineSim(9007, {
      starterHeroes: ['chiwei'],
      bonusTagCounts: { 影: 4 },
    });
    shadowChiwei.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    shadowChiwei.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 50; i++) {
      shadowChiwei.step(1);
      const snap = shadowChiwei.getSnapshot();
      if (snap.phase !== 'wave') break;
      if (snap.heroes[0]!.energy >= 100 && snap.enemies.length >= 6) break;
    }
    expect(shadowChiwei.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    // Max self-refund (25) + capped kill window (10) + small overcharge << 100
    expect(shadowChiwei.getSnapshot().slots[5]!.energy).toBeLessThanOrEqual(40);
    expect(shadowChiwei.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(false);
  });

  it('preserves veteran hero slot, energy, and cumulative stats on star merge and replays recruit_hero bit-exactly', () => {
    const sim = new RunelineSim(9002, { starterHeroes: ['jinge', 'chizhu'] });
    // Move veteran jinge to slot 5 (spring) and fight Wave 1 so it accumulates real damage/kills/carryover energy
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 })).toBe(true);
    sim.issueCommand({ type: 'start_wave' });

    // Recruit MUST be rejected during active wave
    const rejected = sim.recruitHero('jinge');
    expect(rejected).toEqual({ mergedTo: null, slotIndex: null, benchIndex: null });
    expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(false);

    while (sim.getSnapshot().phase === 'wave') {
      sim.step(1);
    }

    // Back in prep (Wave 2): veteran jinge sits at slot 5 with real stats & energy
    const veteran = sim.getSnapshot().slots[5]!;
    expect(veteran.id).toBe('jinge');
    expect(veteran.totalDamage).toBeGreaterThan(0);
    const veteranEnergy = veteran.energy;
    const veteranDamage = veteran.totalDamage;
    const veteranKills = veteran.kills;

    // Recruit 2 fresh copies of jinge -> must merge ONTO veteran at slot 5, preserving stats & max energy!
    expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
    const mergeRes = sim.recruitHero('jinge');
    expect(mergeRes.mergedTo).toBe(2);
    expect(mergeRes.slotIndex).toBe(5);

    const after = sim.getSnapshot();
    expect(after.slots[5]?.id).toBe('jinge');
    expect(after.slots[5]?.star).toBe(2);
    expect(after.slots[0]).toBeNull();
    expect(after.slots[5]!.totalDamage).toBeCloseTo(veteranDamage, 4);
    expect(after.slots[5]!.kills).toBe(veteranKills);
    expect(after.slots[5]!.energy).toBeGreaterThanOrEqual(veteranEnergy - 1e-6);

    // Total hero damage must match sim stats totalDamage without loss
    const sumHeroDmg = after.heroes.reduce((acc, h) => acc + h.totalDamage, 0);
    expect(sumHeroDmg).toBeCloseTo(after.stats.totalDamage, 3);

    // Step Wave 2 slightly and verify bit-exact replay including recruit_hero commands!
    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 5);
    const replayed = RunelineSim.replay(sim.exportReplay());
    expect(replayed.getStateHash()).toBe(sim.getStateHash());
    expect(replayed.getSnapshot()).toEqual(sim.getSnapshot());
  });

  it('halves 1-damage ink_runner leaks accurately under 盾(6) and resets gateShield when 盾 synergy is removed', () => {
    const sim = new RunelineSim(9003, {
      starterHeroes: ['bingzhang'],
      bonusTagCounts: { 盾: 5 }, // 1 + 5 = 盾(6)
    });
    // Put bingzhang on slot 3 (east bend) so early runners leak cleanly
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    sim.issueCommand({ type: 'start_wave' });
    expect(sim.getSnapshot().gateShield).toBe(6);

    let runnerLeaks = 0;
    let totalHpAndShieldCost = 0;
    let prevHp = 20;
    let prevShield = 6;

    for (let i = 0; i < TICK_RATE * 90 && runnerLeaks < 6; i++) {
      sim.step(1);
      for (const ev of sim.drainEvents()) {
        if (ev.type === 'enemy_leaked' && ev.enemyType === 'ink_runner') {
          runnerLeaks += 1;
          const cost = (prevHp - ev.remainingHp) + (prevShield - ev.remainingShield);
          totalHpAndShieldCost += cost;
          prevHp = ev.remainingHp;
          prevShield = ev.remainingShield;
        }
      }
    }

    // 6 leaked 1-damage runners under 盾(6) must cost exactly 3 total shield/HP (true 50% halving, not 6!)
    expect(runnerLeaks).toBe(6);
    expect(totalHpAndShieldCost).toBe(3);

    // Shield reset check: Wave 1 with 盾(2) gives 3 shield; benching shield heroes before Wave 2 resets shield to 0
    const resetSim = new RunelineSim(9004, { starterHeroes: ['jinge', 'luodun', 'chizhu'] });
    resetSim.issueCommand({ type: 'start_wave' });
    expect(resetSim.getSnapshot().gateShield).toBe(3);
    while (resetSim.getSnapshot().phase === 'wave') resetSim.step(1);

    expect(resetSim.issueCommand({ type: 'move_to_bench', slotIndex: 0 })).toBe(true);
    expect(resetSim.issueCommand({ type: 'move_to_bench', slotIndex: 1 })).toBe(true);
    expect(resetSim.getSnapshot().synergies.find((s) => s.tag === '盾')?.activeTier).toBe(0);
    resetSim.issueCommand({ type: 'start_wave' });
    expect(resetSim.getSnapshot().gateShield).toBe(0);
  });

  it('prevents weaker basic slow/vuln from permanently extending stronger debuffs and scopes 影(6) execute to direct hits', () => {
    // 1) Verify weaker 15% moyu basic vuln does NOT extend 30% linyan frost_seal vuln after seal expires
    const sim = new RunelineSim(9005, { starterHeroes: ['linyan', 'moyu'] });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // linyan on spring (out of early range)
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 }); // moyu attacks top lane (15% vuln / 2.5s)
    sim.issueCommand({ type: 'start_wave' });

    let bruteId = -1;
    for (let i = 0; i < TICK_RATE * 50; i++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const linyan = snap.heroes.find((h) => h.id === 'linyan')!;
      const brute = snap.enemies.find((e) => e.type === 'stone_brute' && e.vulnRatio > 0 && e.hp > 140);
      if (linyan.energy >= 100 && brute) {
        bruteId = brute.id;
        break;
      }
    }
    expect(bruteId).toBeGreaterThan(0);
    // Cast linyan ult -> sets 30% auraVuln on frost_seal (3.8s + 0.4s linger)
    expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    // Advance 4.4s (past 3.8s seal + 0.4s linger) while moyu keeps applying 15% basic vuln
    sim.step(Math.round(TICK_RATE * 4.4));
    const afterSeal = sim.getSnapshot().enemies.find((e) => e.id === bruteId);
    expect(afterSeal).toBeDefined();
    // Must have fallen back to <= 0.15, NEVER stuck at 0.30!
    expect(afterSeal!.vulnRatio).toBeLessThanOrEqual(0.15 + 1e-6);

    // 2) Verify 影(6) execute NEVER triggers on 60Hz burn ticks (non-vacuous: burn events observed)
    const burnExecSim = new RunelineSim(9006, {
      starterHeroes: ['chizhu'],
      bonusTagCounts: { 影: 6 },
    });
    burnExecSim.issueCommand({ type: 'start_wave' });
    let burnEventCount = 0;
    let burnExecFound = false;
    for (let i = 0; i < TICK_RATE * 35; i++) {
      const beforeEnemies = new Map(burnExecSim.getSnapshot().enemies.map((e) => [e.id, e]));
      burnExecSim.step(1);
      for (const ev of burnExecSim.drainEvents()) {
        if (ev.type === 'damage' && ev.source === 'burn') {
          burnEventCount += 1;
          const prev = beforeEnemies.get(ev.enemyId);
          // A normal 15-tick basic burn flush is at most ~2.5-3.5 dmg; an 18% execute on 56-250 HP would jump >= 9 dmg!
          if (prev && ev.amount > 8) {
            burnExecFound = true;
          }
        }
      }
    }
    expect(burnEventCount).toBeGreaterThan(0);
    expect(burnExecFound).toBe(false);
  });

  it('triggers 焰(4) death explosion on yanzhui ult kills and flips snapshot.anyLeakDanger cleanly', () => {
    // 1) yanzhui ult killing a burning enemy must still trigger 焰(4) synergy explosion
    const fireSim = new RunelineSim(9008, {
      starterHeroes: ['yanzhui', 'chizhu'],
      bonusTagCounts: { 焰: 2 }, // yanzhui + chizhu + 2 = 焰(4)
    });
    fireSim.issueCommand({ type: 'start_wave' });
    let triggeredByYanzhuiUlt = false;
    for (let i = 0; i < TICK_RATE * 45 && !triggeredByYanzhuiUlt; i++) {
      fireSim.step(1);
      fireSim.drainEvents();
      const snap = fireSim.getSnapshot();
      const yanzhui = snap.heroes.find((h) => h.id === 'yanzhui')!;
      const burningCluster = snap.enemies.filter((e) => e.burnTimer > 0 && e.hp <= 140);
      if (yanzhui.energy >= 100 && burningCluster.length >= 2 && snap.enemies.length >= 3) {
        expect(fireSim.issueCommand({ type: 'cast_ult', slotIndex: yanzhui.slotIndex })).toBe(true);
        const evs = fireSim.drainEvents();
        if (evs.some((e) => e.type === 'damage' && e.heroId === 'yanzhui' && e.source === 'synergy')) {
          triggeredByYanzhuiUlt = true;
        }
      }
    }
    expect(triggeredByYanzhuiUlt).toBe(true);

    // 2) anyLeakDanger starts false and flips true when an enemy approaches the gate
    const dangerSim = new RunelineSim(9009, { starterHeroes: ['bingzhang'] });
    dangerSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    expect(dangerSim.getSnapshot().anyLeakDanger).toBe(false);
    dangerSim.issueCommand({ type: 'start_wave' });
    let sawDangerTrue = false;
    for (let i = 0; i < TICK_RATE * 60; i++) {
      dangerSim.step(1);
      if (dangerSim.getSnapshot().anyLeakDanger) {
        sawDangerTrue = true;
        break;
      }
    }
    expect(sawDangerTrue).toBe(true);
  });

  it('prevents 1★ splash outliers (shuangzhu/chiwei) from solo-clearing all 5 waves effortlessly', () => {
    for (const heroId of ['shuangzhu', 'chiwei'] as const) {
      const sim = new RunelineSim(20261128, { starterHeroes: [heroId] });
      for (let w = 1; w <= 5; w++) {
        if (sim.getSnapshot().phase !== 'prep') break;
        sim.issueCommand({ type: 'start_wave' });
        for (let t = 0; t < TICK_RATE * 140; t++) {
          sim.step(1);
          sim.drainEvents();
          const snap = sim.getSnapshot();
          if (snap.phase !== 'wave') break;
          const h = snap.heroes[0];
          if (h && h.energy >= h.maxEnergy && snap.enemies.length > 0) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
          }
        }
      }
      const finalSnap = sim.getSnapshot();
      // A lone 1★ hero must NOT full-HP zero-leak solo clear all 5 waves!
      expect(finalSnap.phase === 'defeat' || finalSnap.baseHp < 18).toBe(true);
    }
  });

  it('grants knockback poise immunity after 3 rapid knockbacks to prevent infinite wave-stall exploits', () => {
    // 4 leading-target knockback heroes vs Wave 5 Boss 镇崖石王 (high HP + 0.72 kbResist so it survives all 4 ults without hitting progress=0)
    const sim = new RunelineSim(9012, {
      starterHeroes: ['jinge', 'luodun', 'xuanpan', 'moyu'],
      starterRunes: ['rune_choke_knock', 'rune_gate_bastion', 'rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 5,
    });
    sim.issueCommand({ type: 'start_wave' });

    let tested = false;
    for (let i = 0; i < TICK_RATE * 60 && !tested; i++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      // Wait until the boss is the leading enemy with ample progress and all 4 knockback heroes have full energy
      const leader =
        snap.enemies.length > 0
          ? snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a))
          : null;
      if (
        leader &&
        leader.isBoss &&
        leader.progress >= 300 &&
        leader.hp + leader.shield > 700 &&
        snap.heroes.every((h) => h.energy >= h.maxEnergy)
      ) {
        const targetId = leader.id;
        const progressTrace: number[] = [leader.progress];
        const slots = [0, 1, 2, 3] as const;
        for (const slot of slots) {
          sim.drainEvents();
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          const evs = sim.drainEvents();
          const hitTarget = evs.some(
            (e) => e.type === 'damage' && e.enemyId === targetId && e.source === 'ult',
          );
          expect(hitTarget).toBe(true);
          const cur = sim.getSnapshot().enemies.find((e) => e.id === targetId);
          expect(cur).toBeDefined();
          progressTrace.push(cur!.progress);
        }

        // First 3 knockbacks must strictly push back with diminishing distance (p0 > p1 > p2 > p3 > 0)
        const [p0, p1, p2, p3, p4] = progressTrace as [number, number, number, number, number];
        expect(p1).toBeLessThan(p0 - 1);
        expect(p2).toBeLessThan(p1 - 1);
        expect(p3).toBeLessThan(p2 - 1);
        expect(p3).toBeGreaterThan(0);
        // 4th knockback within 5s window hits poise immunity (factor 0.0) -> damage lands, progress unchanged!
        expect(p4).toBeCloseTo(p3, 5);
        tested = true;
      }
    }
    expect(tested).toBe(true);
  });
});
