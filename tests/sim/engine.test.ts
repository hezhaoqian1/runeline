import { describe, expect, it } from 'vitest';
import {
  ALL_TAGS,
  DT,
  ENEMY_DEFS,
  getHeroEffectiveRange,
  getTerrainBonus,
  HERO_DEFS,
  M0_WAVES,
  PATH_TOTAL_LENGTH,
  PATH_WAYPOINTS,
  RUNE_SLOTS,
  RunelineSim,
  samplePath,
  TICK_RATE,
  type SimEvent,
  type SimSnapshot,
} from '../../src/sim';

function runCampaignWithPacedUlts(seed: number, useManualUlts: boolean): {
  sim: RunelineSim;
  waveSummaries: { wave: number; hpAfter: number; leaks: number; ults: number; durationSec: number }[];
} {
  const sim = new RunelineSim(seed);
  const waveSummaries: { wave: number; hpAfter: number; leaks: number; ults: number; durationSec: number }[] = [];

  for (let w = 1; w <= M0_WAVES.length; w++) {
    const before = sim.getSnapshot();
    if (before.phase !== 'prep') break;

    const leaksBefore = before.stats.enemiesLeaked;
    const ultsBefore = before.stats.ultCasts;
    const startTick = before.tick;
    let lastUltTick = -9999;

    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    for (let guard = 0; guard < TICK_RATE * 180; guard++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      if (snap.phase !== 'wave') break;
      if (!useManualUlts || snap.enemies.length === 0) continue;

      const leadingDanger = Math.max(...snap.enemies.map((e) => e.dangerRatio));
      const emergency = leadingDanger >= 0.72;

      if (!emergency && snap.tick - lastUltTick < TICK_RATE * 0.35) continue;

      const ordered = [...snap.heroes].sort(
        (a, b) =>
          (a.id === 'linyan' ? 0 : a.id === 'chizhu' ? 1 : 2) -
          (b.id === 'linyan' ? 0 : b.id === 'chizhu' ? 1 : 2),
      );
      for (const hero of ordered) {
        if (hero.energy < hero.maxEnergy) continue;
        const preview = sim.previewUlt(hero.slotIndex);
        if (!preview) continue;
        const shouldCast = preview.grade === 'perfect' || (emergency && preview.grade !== 'early');
        if (shouldCast && sim.issueCommand({ type: 'cast_ult', slotIndex: hero.slotIndex })) {
          lastUltTick = snap.tick;
          break;
        }
      }
      if (sim.getSnapshot().phase !== 'wave') break;
    }

    const after = sim.getSnapshot();
    waveSummaries.push({
      wave: w,
      hpAfter: after.baseHp,
      leaks: after.stats.enemiesLeaked - leaksBefore,
      ults: after.stats.ultCasts - ultsBefore,
      durationSec: (after.tick - startTick) / TICK_RATE,
    });
  }

  return { sim, waveSummaries };
}

function findHero(snap: SimSnapshot, id: 'jinge' | 'chizhu' | 'linyan') {
  const hero = snap.heroes.find((h) => h.id === id);
  if (!hero) {
    throw new Error(`Hero ${id} not found`);
  }
  return hero;
}

describe('RunelineSim M0 engine', () => {
  it('initializes starter layout, synergies, and path sampling cleanly', () => {
    const sim = new RunelineSim(20261128);
    const snap = sim.getSnapshot();

    expect(snap.phase).toBe('prep');
    expect(snap.wave).toBe(1);
    expect(snap.totalWaves).toBe(5);
    expect(snap.baseHp).toBe(20);
    expect(snap.maxBaseHp).toBe(20);
    expect(snap.slots).toHaveLength(8);
    expect(snap.heroes).toHaveLength(3);

    expect(snap.slots[0]?.id).toBe('jinge');
    expect(snap.slots[0]?.terrain).toBe('highland');
    expect(snap.slots[0]?.energy).toBe(28);
    expect(snap.slots[1]?.id).toBe('chizhu');
    expect(snap.slots[1]?.terrain).toBe('choke');
    expect(snap.slots[2]?.id).toBe('linyan');
    expect(snap.slots[2]?.terrain).toBe('spring');
    expect(snap.slots[3]).toBeNull();

    expect(snap.synergies).toHaveLength(ALL_TAGS.length);
    for (const syn of snap.synergies) {
      expect(syn.count).toBe(1);
      expect(syn.activeTier).toBe(0);
      expect(syn.nextTier).toBe(2);
    }

    const start = samplePath(-50);
    expect(start.x).toBe(PATH_WAYPOINTS[0]!.x);
    expect(start.y).toBe(PATH_WAYPOINTS[0]!.y);
    const negInf = samplePath(Number.NEGATIVE_INFINITY);
    expect(negInf.x).toBe(PATH_WAYPOINTS[0]!.x);
    expect(negInf.y).toBe(PATH_WAYPOINTS[0]!.y);
    const end = samplePath(PATH_TOTAL_LENGTH + 500);
    expect(end.x).toBe(PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!.x);
    expect(end.y).toBe(PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!.y);
    const posInf = samplePath(Number.POSITIVE_INFINITY);
    expect(posInf.x).toBe(PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!.x);
    expect(posInf.y).toBe(PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!.y);
    expect(() => samplePath(Number.NaN)).toThrow(RangeError);
    expect(PATH_TOTAL_LENGTH).toBeGreaterThan(2500);
  });

  it('replays deterministically across prep swaps, multiple waves, and manual ults', () => {
    const sim = new RunelineSim(133742);
    sim.step(12);
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 })).toBe(true);
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 })).toBe(true);
    sim.step(7);
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 })).toBe(true);
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    // Run through wave 1 & wave 2 with timed ults on all three heroes
    let castCount = 0;
    for (let i = 0; i < TICK_RATE * 90; i++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      if (snap.phase === 'prep' && snap.wave === 2) {
        expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 2 })).toBe(true);
        sim.step(5);
        expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
        continue;
      }
      if (snap.phase === 'prep' && snap.wave === 3) {
        break;
      }
      if (snap.phase === 'wave' && snap.enemies.length >= 2) {
        for (const hero of snap.heroes) {
          if (hero.energy >= hero.maxEnergy) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: hero.slotIndex })).toBe(true);
            castCount += 1;
            break;
          }
        }
      }
    }

    expect(castCount).toBeGreaterThanOrEqual(4);

    const replay = sim.exportReplay();
    const expectedHash = sim.getStateHash();
    const expectedSnap = sim.getSnapshot();

    // Mutating exported snapshot/replay must not affect live sim
    (expectedSnap.stats as { ultCasts: number }).ultCasts = 9999;
    expect(sim.getSnapshot().stats.ultCasts).toBe(castCount);

    const replayed = RunelineSim.replay(replay);
    expect(replayed.getStateHash()).toBe(expectedHash);
    expect(replayed.getSnapshot()).toEqual(sim.getSnapshot());

    // Different seed produces distinct hash
    const otherSeed = new RunelineSim(999999);
    expect(otherSeed.getStateHash()).not.toBe(new RunelineSim(133742).getStateHash());
  });

  it('verifies highland (+25% range), choke (+25% AoE/ult dmg), and spring (+30% energy) behaviorally', () => {
    expect(getTerrainBonus('highland').rangeMult).toBe(1.25);
    expect(getTerrainBonus('choke').aoeDamageMult).toBe(1.25);
    expect(getTerrainBonus('spring').energyRateMult).toBe(1.3);

    // 1) Highland (+25% range): Chizhu base range 205 -> 256.25 on highland (slot 0)
    const simHigh = new RunelineSim(100);
    simHigh.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // Chizhu -> slot 0 (highland)
    simHigh.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // Jinge away
    simHigh.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 }); // Linyan away
    expect(findHero(simHigh.getSnapshot(), 'chizhu').effectiveRange).toBeCloseTo(
      getHeroEffectiveRange('chizhu', 'highland'),
      6,
    );
    simHigh.issueCommand({ type: 'start_wave' });

    let firstHighlandAttackDist = -1;
    for (let i = 0; i < TICK_RATE * 10; i++) {
      simHigh.step(1);
      const events = simHigh.drainEvents();
      const atk = events.find((e) => e.type === 'attack' && e.heroId === 'chizhu');
      if (atk && atk.type === 'attack') {
        firstHighlandAttackDist = Math.hypot(atk.targetX - atk.x, atk.targetY - atk.y);
        break;
      }
    }
    expect(firstHighlandAttackDist).toBeGreaterThan(HERO_DEFS.chizhu.range);
    expect(firstHighlandAttackDist).toBeLessThanOrEqual(HERO_DEFS.chizhu.range * 1.25 + 1);

    // 2) Choke (+25% AoE/ult damage): compare Chizhu basic splash on choke vs highland
    const simChoke = new RunelineSim(200);
    simChoke.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 }); // Jinge away
    simChoke.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 }); // Linyan away
    // Chizhu remains on slot 1 (choke)
    simChoke.issueCommand({ type: 'start_wave' });

    const simNonChoke = new RunelineSim(200);
    simNonChoke.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // Chizhu -> slot 0 (highland)
    simNonChoke.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // Jinge away
    simNonChoke.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 }); // Linyan away
    simNonChoke.issueCommand({ type: 'start_wave' });

    let chokeBasicDmg = 0;
    let nonChokeBasicDmg = 0;
    for (let i = 0; i < TICK_RATE * 10 && (chokeBasicDmg === 0 || nonChokeBasicDmg === 0); i++) {
      simChoke.step(1);
      simNonChoke.step(1);
      if (chokeBasicDmg === 0) {
        const hit = simChoke.drainEvents().find((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'basic');
        if (hit && hit.type === 'damage') chokeBasicDmg = hit.amount;
      }
      if (nonChokeBasicDmg === 0) {
        const hit = simNonChoke.drainEvents().find((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'basic');
        if (hit && hit.type === 'damage') nonChokeBasicDmg = hit.amount;
      }
    }
    expect(nonChokeBasicDmg).toBeCloseTo(HERO_DEFS.chizhu.damage, 5);
    expect(chokeBasicDmg).toBeCloseTo(HERO_DEFS.chizhu.damage * 1.25, 5);

    // Also verify Jinge ult damage scales by +25% on choke
    const simJingeChoke = new RunelineSim(201);
    simJingeChoke.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 4 }); // Jinge -> slot 4 (choke)
    simJingeChoke.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    simJingeChoke.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    simJingeChoke.issueCommand({ type: 'start_wave' });

    const simJingeHigh = new RunelineSim(201);
    simJingeHigh.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // Jinge -> slot 3 (highland, out of early range)
    simJingeHigh.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    simJingeHigh.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    simJingeHigh.issueCommand({ type: 'start_wave' });

    // Wait passively for both Jinges to reach 100 energy (neither attacks early since they're far down path)
    while (findHero(simJingeChoke.getSnapshot(), 'jinge').energy < 100) {
      simJingeChoke.step(1);
    }
    while (findHero(simJingeHigh.getSnapshot(), 'jinge').energy < 100) {
      simJingeHigh.step(1);
    }
    const chokePreview = simJingeChoke.previewUlt(4)!;
    const highPreview = simJingeHigh.previewUlt(3)!;
    simJingeChoke.drainEvents();
    simJingeHigh.drainEvents();
    expect(simJingeChoke.issueCommand({ type: 'cast_ult', slotIndex: 4 })).toBe(true);
    expect(simJingeHigh.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);

    const chokeUltHit = simJingeChoke.drainEvents().find((e) => e.type === 'damage' && e.source === 'ult');
    const highUltHit = simJingeHigh.drainEvents().find((e) => e.type === 'damage' && e.source === 'ult');
    expect(chokeUltHit?.type === 'damage' ? chokeUltHit.amount : 0).toBeCloseTo(
      170 * 1.25 * chokePreview.damageMult,
      4,
    );
    expect(highUltHit?.type === 'damage' ? highUltHit.amount : 0).toBeCloseTo(
      170 * highPreview.damageMult,
      4,
    );

    // 3) Spring (+30% energy gain rate): passive regen check when out of attack range
    const simSpring = new RunelineSim(300);
    simSpring.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // Jinge -> slot 5 (spring)
    simSpring.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // Chizhu -> slot 7 (choke)
    simSpring.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 3 }); // Linyan -> slot 3 (highland)
    simSpring.issueCommand({ type: 'start_wave' });
    simSpring.step(TICK_RATE * 2); // 2 seconds, enemies still on top-left far from slot 5/7

    const jingeOnSpring = findHero(simSpring.getSnapshot(), 'jinge');
    const chizhuOnChoke = findHero(simSpring.getSnapshot(), 'chizhu');
    const startEnergy = 28;
    const baseRegen = HERO_DEFS.jinge.passiveEnergyPerSec;
    expect(jingeOnSpring.energy - startEnergy).toBeCloseTo(baseRegen * 1.3 * 2, 4);
    expect(chizhuOnChoke.energy - startEnergy).toBeCloseTo(HERO_DEFS.chizhu.passiveEnergyPerSec * 1.0 * 2, 4);
    expect((jingeOnSpring.energy - startEnergy) / (chizhuOnChoke.energy - startEnergy)).toBeCloseTo(1.3, 4);
  });

  it('tracks pathing dangerRatio, enemy leaks decreasing baseHp, and defeat state', () => {
    const sim = new RunelineSim(500);
    // Keep default layout with zero ults and verify dangerRatio increases on wave 1
    sim.issueCommand({ type: 'start_wave' });
    sim.step(1);
    const firstSnap = sim.getSnapshot();
    expect(firstSnap.enemies.length).toBeGreaterThan(0);
    const runnerId = firstSnap.enemies[0]!.id;
    const d0 = firstSnap.enemies[0]!.dangerRatio;

    sim.step(30);
    const laterRunner = sim.getSnapshot().enemies.find((e) => e.id === runnerId);
    expect(laterRunner).toBeDefined();
    expect(laterRunner!.dangerRatio).toBeGreaterThan(d0);
    expect(laterRunner!.dangerRatio).toBeLessThan(1);

    // Run full campaign with zero ults -> leaks reduce baseHp and trigger defeat
    const { sim: noUltSim } = runCampaignWithPacedUlts(20261128, false);
    const allEvents: SimEvent[] = noUltSim.drainEvents();
    const leakEvents = allEvents.filter((e) => e.type === 'enemy_leaked');
    const gameOverEvent = allEvents.find((e) => e.type === 'game_over');

    expect(leakEvents.length).toBeGreaterThan(0);
    for (const ev of leakEvents) {
      if (ev.type === 'enemy_leaked') {
        expect(ev.damage).toBe(ENEMY_DEFS[ev.enemyType].leakDamage);
      }
    }

    const finalSnap = noUltSim.getSnapshot();
    expect(finalSnap.phase).toBe('defeat');
    expect(finalSnap.baseHp).toBe(0);
    expect(gameOverEvent?.type === 'game_over' && gameOverEvent.victory === false).toBe(true);

    // Stepping after defeat is a strict no-op
    const tickAtDefeat = finalSnap.tick;
    noUltSim.step(60);
    expect(noUltSim.getSnapshot().tick).toBe(tickAtDefeat);
    expect(noUltSim.drainEvents()).toHaveLength(0);
  });

  it('verifies Linyan slow, 凝墨 passive (+25% vs slowed), and 玄冰封途 freeze/vuln zone', () => {
    const sim = new RunelineSim(701);
    // Move Jinge & Chizhu to bottom slots so Linyan hits the first ink_runner solo
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    // Put Linyan on slot 0 (highland) to reach runner immediately
    sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 0 });
    sim.issueCommand({ type: 'start_wave' });

    const linyanHits: number[] = [];
    let targetEnemyId = -1;
    let progressAfterFirstHit = -1;
    let progressHalfSecLater = -1;
    let slowRecordedTick = -1;

    for (let i = 0; i < TICK_RATE * 8; i++) {
      sim.step(1);
      const events = sim.drainEvents();
      for (const ev of events) {
        if (ev.type === 'damage' && ev.heroId === 'linyan' && ev.source === 'basic') {
          if (targetEnemyId === -1) {
            targetEnemyId = ev.enemyId;
            const enemy = sim.getSnapshot().enemies.find((e) => e.id === targetEnemyId);
            expect(enemy?.slowRatio).toBeCloseTo(0.35, 5);
            progressAfterFirstHit = enemy?.progress ?? -1;
            slowRecordedTick = sim.getSnapshot().tick;
          }
          if (ev.enemyId === targetEnemyId) {
            linyanHits.push(ev.amount);
          }
        }
      }
      if (slowRecordedTick > 0 && sim.getSnapshot().tick === slowRecordedTick + 30) {
        const enemy = sim.getSnapshot().enemies.find((e) => e.id === targetEnemyId);
        if (enemy) {
          progressHalfSecLater = enemy.progress;
        }
      }
      if (linyanHits.length >= 2) break;
    }

    expect(linyanHits.length).toBeGreaterThanOrEqual(2);
    expect(linyanHits[0]).toBeCloseTo(19, 5);
    expect(linyanHits[1]).toBeCloseTo(19 * 1.25, 5);

    // Slowed speed check: ink_runner base speed 92 * (1 - 0.35) = 59.8 px/s -> 29.9px in 0.5s
    expect(progressHalfSecLater - progressAfterFirstHit).toBeCloseTo(92 * 0.65 * 0.5, 1);

    // Advance to Wave 3 where stone_brute (300 HP) and ink_runner (67 HP) both survive Linyan's 60 ult damage, then verify 玄冰封途 freeze/vuln/expiry cleanly
    for (let w = 1; w <= 2; w++) {
      while (sim.getSnapshot().phase === 'wave') {
        sim.step(1);
        sim.drainEvents();
      }
      sim.issueCommand({ type: 'start_wave' });
    }
    while (findHero(sim.getSnapshot(), 'linyan').energy < 100 || sim.getSnapshot().enemies.length < 3) {
      sim.step(1);
      sim.drainEvents();
    }
    expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
    const ultEvents = sim.drainEvents();
    expect(ultEvents.some((e) => e.type === 'ult_cast' && e.heroId === 'linyan')).toBe(true);
    expect(ultEvents.some((e) => e.type === 'ult_impact' && e.heroId === 'linyan' && e.hitCount >= 1)).toBe(true);

      const snapAfterUlt = sim.getSnapshot();
    expect(snapAfterUlt.zones.some((z) => z.kind === 'frost_seal' && z.radius === 135)).toBe(true);
    const frozenTarget = [...snapAfterUlt.enemies]
      .filter((e) => e.freezeTimer > 0)
      .sort((a, b) => b.hp - a.hp)[0];
    expect(frozenTarget).toBeDefined();
    expect(frozenTarget!.vulnRatio).toBeCloseTo(0.3, 5);
    expect(frozenTarget!.slowRatio).toBeCloseTo(0.6, 5);

    // Frozen target must survive and must not advance on next 30 ticks (and retains 0.4s refreshed frost timers)
    const frozenId = frozenTarget!.id;
    const frozenStartProg = frozenTarget!.progress;
    const zoneAfterCast = snapAfterUlt.zones.find((z) => z.kind === 'frost_seal')!;
    const totalZoneTicks = Math.round(zoneAfterCast.duration * TICK_RATE);
    sim.step(30);
    const stillFrozen = sim.getSnapshot().enemies.find((e) => e.id === frozenId);
    expect(stillFrozen).toBeDefined();
    expect(stillFrozen!.progress).toBeCloseTo(frozenStartProg, 6);
    expect(stillFrozen!.slowTimer).toBeCloseTo(0.4, 5);
    expect(stillFrozen!.vulnTimer).toBeCloseTo(0.4, 5);

    // Verify frost_seal zone expires at its exact duration
    sim.step(totalZoneTicks - 30);
    expect(sim.getSnapshot().zones.some((z) => z.kind === 'frost_seal')).toBe(false);
  });

  it('verifies Jinge 镇关 passive (+35% vs >70% HP / armored) and 裂石镇岳 knockback & armor break', () => {
    // Part A: isolate Jinge on slot 0 to verify >70% HP passive threshold on unarmored ink_runner
    const simSolo = new RunelineSim(702);
    simSolo.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    simSolo.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    simSolo.issueCommand({ type: 'start_wave' });

    const hitsOnFirstRunner: number[] = [];
    let firstRunnerId = -1;

    for (let i = 0; i < TICK_RATE * 6 && hitsOnFirstRunner.length < 2; i++) {
      simSolo.step(1);
      for (const ev of simSolo.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
          if (firstRunnerId === -1) firstRunnerId = ev.enemyId;
          if (ev.enemyId === firstRunnerId) {
            hitsOnFirstRunner.push(ev.amount);
          }
        }
      }
    }

    // 1st hit: full HP (>70%) -> 34 * 1.35 = 45.9 (leaves 10.1 / 56 < 70%)
    // 2nd hit: unarmored & <= 70% HP -> 34
    expect(hitsOnFirstRunner[0]).toBeCloseTo(34 * 1.35, 5);
    expect(hitsOnFirstRunner[1]).toBeCloseTo(34, 5);

    // Part B: with default layout, runners clear quickly so stone_brute leads; test armor passive, global ult, knockback & armor break
    const sim = new RunelineSim(702);
    sim.issueCommand({ type: 'start_wave' });

    let bruteId = -1;
    let sawArmoredLowHpPassive = false;
    for (let i = 0; i < TICK_RATE * 35; i++) {
      const beforeEnemies = sim.getSnapshot().enemies;
      sim.step(1);
      const events = sim.drainEvents();
      for (const ev of events) {
        if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
          const prev = beforeEnemies.find((e) => e.id === ev.enemyId);
          if (prev && prev.type === 'stone_brute' && prev.hp <= prev.maxHp * 0.7 && prev.effectiveArmor === 48) {
            // Even below 70% HP, armor > 0 keeps +35% passive: 34 * 1.35 * (100/148)
            expect(ev.amount).toBeCloseTo(34 * 1.35 * (100 / 148), 4);
            sawArmoredLowHpPassive = true;
          }
        }
      }

      const snap = sim.getSnapshot();
      const jinge = findHero(snap, 'jinge');
      const leader = snap.enemies.reduce(
        (best, e) => (!best || e.progress > best.progress ? e : best),
        snap.enemies[0],
      );
      if (
        jinge.energy >= 100 &&
        leader &&
        leader.type === 'stone_brute' &&
        leader.progress > 200 &&
        leader.hp > 170
      ) {
        bruteId = leader.id;
        break;
      }
    }
    expect(bruteId).toBeGreaterThan(0);

    const beforeUlt = sim.getSnapshot().enemies.find((e) => e.id === bruteId)!;
    expect(beforeUlt.effectiveArmor).toBe(48);
    const jingePreview = sim.previewUlt(0)!;
    const expectedKb =
      jingePreview.grade === 'perfect'
        ? 145 * 1.25
        : jingePreview.grade === 'early'
          ? 145 * 0.65
          : 145;
    expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);

    const ultEvents = sim.drainEvents();
    const ultDmg = ultEvents.find((e) => e.type === 'damage' && e.enemyId === bruteId && e.source === 'ult');
    // Armor-ignoring exact 170 * timingGradeMult on highland (aoeDamageMult = 1.0, vulnRatio = 0)
    expect(ultDmg?.type === 'damage' ? ultDmg.amount : 0).toBeCloseTo(
      170 * jingePreview.damageMult,
      4,
    );

    const afterUltSnap = sim.getSnapshot();
    expect(afterUltSnap.zones.some((z) => z.kind === 'gold_slash_flash')).toBe(true);
    const afterUltBrute = afterUltSnap.enemies.find((e) => e.id === bruteId)!;
    expect(afterUltBrute.progress).toBeCloseTo(Math.max(0, beforeUlt.progress - expectedKb), 4);
    expect(afterUltBrute.armorBreakTimer).toBeCloseTo(4.5, 4);
    expect(afterUltBrute.effectiveArmor).toBe(0);

    // Part C: global-range ult clutch check (leader strictly outside Jinge's basic attack range) + knockback >= 0
    const simGlobal = new RunelineSim(704);
    simGlobal.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    simGlobal.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    simGlobal.issueCommand({ type: 'start_wave' });

    // Let Jinge charge to 100 energy on early runners, then wait until a runner advances past his 293.75px range
    let foundOutOfRangeLeader = false;
    for (let i = 0; i < TICK_RATE * 20; i++) {
      simGlobal.step(1);
      const snapGlobal = simGlobal.getSnapshot();
      const jingeFar = findHero(snapGlobal, 'jinge');
      if (jingeFar.energy < 100 || snapGlobal.enemies.length === 0) continue;
      const leaderFar = snapGlobal.enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
      const distToLeader = Math.hypot(leaderFar.x - jingeFar.x, leaderFar.y - jingeFar.y);
      if (distToLeader > jingeFar.effectiveRange + 20) {
        foundOutOfRangeLeader = true;
        break;
      }
    }
    expect(foundOutOfRangeLeader).toBe(true);
    expect(simGlobal.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
    for (const enemy of simGlobal.getSnapshot().enemies) {
      expect(enemy.progress).toBeGreaterThanOrEqual(0);
    }

    // Also ensure armored low-HP passive check was exercised on a stone_brute
    if (!sawArmoredLowHpPassive) {
      const simArmor = new RunelineSim(705);
      simArmor.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
      simArmor.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
      simArmor.issueCommand({ type: 'start_wave' });
      for (let i = 0; i < TICK_RATE * 35 && !sawArmoredLowHpPassive; i++) {
        const beforeEnemies = simArmor.getSnapshot().enemies;
        simArmor.step(1);
        for (const ev of simArmor.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const prev = beforeEnemies.find((e) => e.id === ev.enemyId);
            if (prev && prev.type === 'stone_brute' && prev.hp <= prev.maxHp * 0.7 && prev.effectiveArmor === 48) {
              expect(ev.amount).toBeCloseTo(34 * 1.35 * (100 / 148), 4);
              sawArmoredLowHpPassive = true;
            }
          }
        }
      }
    }
    expect(sawArmoredLowHpPassive).toBe(true);
  });

  it('verifies Chizhu splash burn, 余烬 bonus energy on burning targets, and delayed 焚径符阵 detonation', () => {
    const sim = new RunelineSim(703);
    // Isolate Chizhu on slot 1 (choke), move others away
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    sim.issueCommand({ type: 'start_wave' });

    // Step until Chizhu attacks a target once, applies burn, and then attacks that burning target again
    let sawFirstAttack = false;
    let energyJumpOnBurningTarget = 0;
    let sawBurnDamage = false;

    for (let i = 0; i < TICK_RATE * 15; i++) {
      const prevEnergy = findHero(sim.getSnapshot(), 'chizhu').energy;
      const prevEnemies = sim.getSnapshot().enemies;
      sim.step(1);
      const events = sim.drainEvents();
      const currEnergy = findHero(sim.getSnapshot(), 'chizhu').energy;

      if (events.some((e) => e.type === 'damage' && e.source === 'burn')) {
        sawBurnDamage = true;
      }

      const atk = events.find((e) => e.type === 'attack' && e.heroId === 'chizhu');
      if (atk && atk.type === 'attack') {
        const targetBefore = prevEnemies.find((e) => e.id === atk.targetId);
        if (!sawFirstAttack) {
          sawFirstAttack = true;
        } else if (targetBefore && targetBefore.burnTimer > 0 && currEnergy < 100) {
          energyJumpOnBurningTarget = currEnergy - prevEnergy;
          break;
        }
      }
    }

    expect(sawBurnDamage).toBe(true);
    // energyPerAttack (5.8) + 3 余烬 bonus + passiveEnergyPerSec * DT
    expect(energyJumpOnBurningTarget).toBeCloseTo(
      HERO_DEFS.chizhu.energyPerAttack + 3 + HERO_DEFS.chizhu.passiveEnergyPerSec / TICK_RATE,
      3,
    );

    // Wait for 100 energy when the stone_brute sits inside the uniquely densest 130px cluster
    let sawSplash = false;
    for (let i = 0; i < TICK_RATE * 40; i++) {
      const snap = sim.getSnapshot();
      const chizhu = findHero(snap, 'chizhu');
      if (chizhu.energy >= 100) {
        const brute = snap.enemies.find((e) => e.type === 'stone_brute' && e.hp > 180);
        if (brute) {
          let bestWithBrute = 0;
          let bestWithoutBrute = 0;
          for (const cand of snap.enemies) {
            let count = 0;
            let hasBrute = false;
            for (const other of snap.enemies) {
              if (Math.hypot(cand.x - other.x, cand.y - other.y) <= 130) {
                count += 1;
                if (other.id === brute.id) hasBrute = true;
              }
            }
            if (hasBrute && count > bestWithBrute) bestWithBrute = count;
            if (!hasBrute && count > bestWithoutBrute) bestWithoutBrute = count;
          }
          if (bestWithBrute > bestWithoutBrute) break;
        }
      }
      sim.step(1);
      if (sim.drainEvents().some((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'splash')) {
        sawSplash = true;
      }
    }

    expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
    const castEvents = sim.drainEvents();
    expect(castEvents.some((e) => e.type === 'ult_cast' && e.heroId === 'chizhu')).toBe(true);
    expect(castEvents.some((e) => e.type === 'ult_impact')).toBe(false);
    expect(sim.getSnapshot().zones.some((z) => z.kind === 'ult_telegraph_fire')).toBe(true);

    // 14 ticks later: still telegraphing, not detonated yet
    sim.step(14);
    const midEvents = sim.drainEvents();
    expect(midEvents.some((e) => e.type === 'ult_impact')).toBe(false);
    if (midEvents.some((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'splash')) {
      sawSplash = true;
    }

    // 15th tick (0.25s): detonates with choke +25% and timingGrade multiplier + 26 dps burn
    sim.step(1);
    const detEvents = sim.drainEvents();
    const impact = detEvents.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
    expect(impact?.type === 'ult_impact' && impact.hitCount >= 1).toBe(true);
    const detGradeMult =
      impact?.type === 'ult_impact'
        ? impact.timingGrade === 'perfect'
          ? 1.5
          : impact.timingGrade === 'early'
            ? 0.45
            : 1.0
        : 1.0;
    const ultDmg = detEvents.find((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'ult');
    expect(ultDmg?.type === 'damage' ? ultDmg.amount : 0).toBeGreaterThan(100 * detGradeMult);

    // Surviving stone_brute unconditionally receives 26 dps ult burn (4.0s minus the 1st burn tick on detonation tick)
    const survivingBurned = sim.getSnapshot().enemies.find((e) => e.burnDps === 26);
    expect(survivingBurned).toBeDefined();
    expect(survivingBurned!.burnTimer).toBeCloseTo(4.0 - DT, 5);

    // Verify Chizhu basic attack actually splashes secondary enemies when clustered
    for (let i = 0; i < TICK_RATE * 25 && !sawSplash; i++) {
      sim.step(1);
      if (sim.drainEvents().some((e) => e.type === 'damage' && e.heroId === 'chizhu' && e.source === 'splash')) {
        sawSplash = true;
      }
    }
    expect(sawSplash).toBe(true);
  });

  it('proves manual ult timing beats zero-ult dramatically across all 5 waves and rejects invalid commands', () => {
    // Invalid command guards
    const guardSim = new RunelineSim(808);
    expect(guardSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(false); // prep phase
    expect(guardSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 0 })).toBe(false); // same slot
    expect(guardSim.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 5 })).toBe(false); // both empty
    expect(guardSim.issueCommand({ type: 'swap_slot', fromSlot: -1, toSlot: 2 })).toBe(false); // OOB
    expect(guardSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 8 })).toBe(false); // OOB
    expect(() => guardSim.step(-1)).toThrow(RangeError);
    expect(() => guardSim.step(1.5)).toThrow(RangeError);
    expect(() => RunelineSim.replay({ seed: 1, totalTicks: -5, commands: [] })).toThrow(RangeError);
    expect(() =>
      RunelineSim.replay({ seed: 1, totalTicks: 10, commands: [{ tick: 11, command: { type: 'start_wave' } }] }),
    ).toThrow(RangeError);

    expect(guardSim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(guardSim.issueCommand({ type: 'start_wave' })).toBe(false); // already in wave
    expect(guardSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(false); // cannot swap in wave
    expect(guardSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(false); // low energy & no enemies yet
    expect(findHero(guardSim.getSnapshot(), 'jinge').energy).toBe(28); // energy untouched

    guardSim.step(1);
    expect(guardSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(false); // still low energy
    expect(guardSim.issueCommand({ type: 'cast_ult', slotIndex: 4 })).toBe(false); // empty slot
    expect(guardSim.issueCommand({ type: 'cast_ult', slotIndex: 99 })).toBe(false); // OOB
    expect(findHero(guardSim.getSnapshot(), 'jinge').energy).toBeGreaterThan(28);

    // Campaign comparison on identical seed
    const noUlt = runCampaignWithPacedUlts(20261128, false);
    const manualUlt = runCampaignWithPacedUlts(20261128, true);

    const noUltSnap = noUlt.sim.getSnapshot();
    const manualSnap = manualUlt.sim.getSnapshot();

    // Timely manual ults (~2-4 casts/wave) clear all 5 waves cleanly with high HP
    expect(manualSnap.phase).toBe('victory');
    expect(manualSnap.baseHp).toBeGreaterThanOrEqual(16);
    expect(manualSnap.stats.ultCasts).toBeGreaterThanOrEqual(10);
    expect(manualSnap.stats.ultCasts).toBeLessThanOrEqual(24);

    // Zero-ult leaks significantly in waves 4-5 and loses
    expect(noUltSnap.phase).toBe('defeat');
    expect(noUltSnap.baseHp).toBe(0);
    expect(noUltSnap.stats.enemiesLeaked).toBeGreaterThan(manualSnap.stats.enemiesLeaked);
    expect(manualSnap.baseHp).toBeGreaterThan(noUltSnap.baseHp + 10);

    // Wave energy carryover check: after wave 1 clears, heroes start wave 2 prep with energy in [22, 55]
    const carrySim = new RunelineSim(20261128);
    carrySim.issueCommand({ type: 'start_wave' });
    while (carrySim.getSnapshot().phase === 'wave') {
      carrySim.step(1);
    }
    expect(carrySim.getSnapshot().phase).toBe('prep');
    expect(carrySim.getSnapshot().wave).toBe(2);
    for (const hero of carrySim.getSnapshot().heroes) {
      expect(hero.energy).toBeGreaterThanOrEqual(22);
      expect(hero.energy).toBeLessThanOrEqual(55);
    }

    // Slot metadata integrity
    expect(RUNE_SLOTS).toHaveLength(8);
  });

  it('verifies exact status durations, dual-layer burn fallback, frost_seal knockback linger, and combined multipliers', () => {
    // 1) Exact freeze duration & exact 0.4s (24 ticks) frost_seal linger (isolate Linyan so brute survives full freeze)
    const simFreeze = new RunelineSim(901, { starterHeroes: ['linyan'] });
    simFreeze.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // Linyan on spring (out of top-lane attack range)
    simFreeze.issueCommand({ type: 'start_wave' });

    for (let i = 0; i < TICK_RATE * 70; i++) {
      simFreeze.step(1);
      const snap = simFreeze.getSnapshot();
      if (findHero(snap, 'linyan').energy >= 100 && snap.enemies.some((e) => e.type === 'stone_brute')) {
        break;
      }
    }
    const linyanPreview = simFreeze.previewUlt(5)!;
    expect(simFreeze.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    const frozenBrute = simFreeze.getSnapshot().enemies.find((e) => e.type === 'stone_brute' && e.freezeTimer > 0);
    expect(frozenBrute).toBeDefined();

    const bruteId = frozenBrute!.id;
    const frozenProg = frozenBrute!.progress;
    const expectedFreezeTicks = Math.round(frozenBrute!.freezeTimer * TICK_RATE);
    expect(expectedFreezeTicks).toBe(
      Math.round(
        1.3 *
          (linyanPreview.grade === 'perfect' ? 1.25 : linyanPreview.grade === 'early' ? 0.65 : 1.0) *
          TICK_RATE,
      ),
    );
    // Frozen for exact freeze duration ticks, begins moving on the very next tick
    simFreeze.step(expectedFreezeTicks);
    const atTick78 = simFreeze.getSnapshot().enemies.find((e) => e.id === bruteId)!;
    expect(atTick78.progress).toBeCloseTo(frozenProg, 6);
    expect(atTick78.freezeTimer).toBe(0);
    expect(atTick78.slowTimer).toBeCloseTo(0.4, 5);
    expect(atTick78.vulnTimer).toBeCloseTo(0.4, 5);

    simFreeze.step(1);
    const atTick79 = simFreeze.getSnapshot().enemies.find((e) => e.id === bruteId)!;
    expect(atTick79.progress).toBeGreaterThan(frozenProg);

    // 2) Combined armorBreak (Jinge ult) + vuln (+30% Linyan frost_seal) + choke (+25% Chizhu AoE) on a surviving stone_brute
    // Wait on Wave 3 (300 HP brutes) until all 3 ults are full and cast Linyan -> Jinge -> Chizhu so the leading brute has armorBreak + vuln (0.4s linger > 0.25s Chizhu telegraph)!
    const simMult = new RunelineSim(904);
    for (let w = 1; w <= 2; w++) {
      simMult.issueCommand({ type: 'start_wave' });
      while (simMult.getSnapshot().phase === 'wave') simMult.step(1);
    }
    // Keep Chizhu on slot 1 (choke), move Jinge & Linyan to bottom slots so brutes stay full HP
    simMult.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simMult.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 });
    simMult.issueCommand({ type: 'start_wave' });

    let readyForCombo = false;
    for (let i = 0; i < TICK_RATE * 45; i++) {
      simMult.step(1);
      const snap = simMult.getSnapshot();
      if (snap.phase !== 'wave') break;
      if (
        snap.enemies.length > 0 &&
        findHero(snap, 'jinge').energy >= 100 &&
        findHero(snap, 'chizhu').energy >= 100 &&
        findHero(snap, 'linyan').energy >= 100
      ) {
        const brutes = snap.enemies.filter((e) => e.type === 'stone_brute' && e.hp >= 270);
        if (brutes.length >= 1) {
          readyForCombo = true;
          break;
        }
      }
    }
    expect(readyForCombo).toBe(true);

    // 1) Linyan ult freezes & applies +30% vuln (persists 0.4s = 24 ticks even after knockback)
    expect(simMult.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    // 2) Jinge ult hits the leading target & breaks armor for 4.5s
    expect(simMult.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
    // 3) Chizhu ult from choke (slot 1): detonates 15 ticks later (< 24 tick vuln linger!)
    // Comboing onto frozen/vulnerable/armor-broken enemies earns 破阵绝机 (1.5x)!
    expect(simMult.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
    simMult.step(14);
    simMult.drainEvents();
    simMult.step(1);
    const comboDetEvents = simMult.drainEvents();
    const comboImpact = comboDetEvents.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
    const gradeMult =
      comboImpact?.type === 'ult_impact'
        ? comboImpact.timingGrade === 'perfect'
          ? 1.5
          : comboImpact.timingGrade === 'early'
            ? 0.45
            : 1.0
        : 1.0;
    const combinedChizhuUlt = comboDetEvents.find(
      (e) =>
        e.type === 'damage' &&
        e.heroId === 'chizhu' &&
        e.source === 'ult' &&
        Math.abs(e.amount - 145 * 1.25 * 1.3 * gradeMult) < 0.05,
    );
    expect(combinedChizhuUlt).toBeDefined();

    // 3) Verify exact 24-tick (0.4s) frost_seal linger after zone expiry
    const simLinger = new RunelineSim(905);
    for (let w = 1; w <= 2; w++) {
      simLinger.issueCommand({ type: 'start_wave' });
      while (simLinger.getSnapshot().phase === 'wave') simLinger.step(1);
    }
    simLinger.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // Jinge
    simLinger.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // Chizhu
    simLinger.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 }); // Linyan (spring)
    simLinger.issueCommand({ type: 'start_wave' });

    for (let i = 0; i < TICK_RATE * 45; i++) {
      simLinger.step(1);
      const snap = simLinger.getSnapshot();
      if (findHero(snap, 'linyan').energy >= 100 && findHero(snap, 'jinge').energy >= 100 && snap.enemies.length > 0) {
        const leader = snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
        if (leader.progress > 250) break;
      }
    }
    expect(simLinger.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    const frostZone = simLinger.getSnapshot().zones.find((z) => z.kind === 'frost_seal')!;
    expect(frostZone).toBeDefined();

    const lingerZoneTicks = Math.round(frostZone.duration * TICK_RATE);
    // Advance until 1 tick before frost_seal expires, picking a stone_brute still inside -> must linger exact 24 ticks (0.4s)!
    simLinger.step(lingerZoneTicks - 1);
    const insideBeforeExpiry = simLinger
      .getSnapshot()
      .enemies.find(
        (e) =>
          e.type === 'stone_brute' &&
          Math.hypot(e.x - frostZone.x, e.y - frostZone.y) <= frostZone.radius - 10 &&
          e.slowRatio === 0.6,
      );
    expect(insideBeforeExpiry).toBeDefined();
    const lingerId = insideBeforeExpiry!.id;

    // 228th tick: frost_seal refreshes one last time and expires cleanly
    simLinger.step(1);
    expect(simLinger.getSnapshot().zones.some((z) => z.kind === 'frost_seal')).toBe(false);
    const atExpiry = simLinger.getSnapshot().enemies.find((e) => e.id === lingerId)!;
    expect(atExpiry.slowRatio).toBeCloseTo(0.6, 5);
    expect(atExpiry.slowTimer).toBeCloseTo(0.4, 5);
    expect(atExpiry.vulnRatio).toBeCloseTo(0.3, 5);
    expect(atExpiry.vulnTimer).toBeCloseTo(0.4, 5);

    // Must linger for exact 24 ticks (0.4s): still active after 23 ticks, cleared on tick 24
    simLinger.step(23);
    const at23 = simLinger.getSnapshot().enemies.find((e) => e.id === lingerId)!;
    expect(at23.slowRatio).toBeCloseTo(0.6, 5);
    expect(at23.vulnRatio).toBeCloseTo(0.3, 5);
    expect(at23.slowTimer).toBeCloseTo(DT, 5);

    simLinger.step(1);
    const at24 = simLinger.getSnapshot().enemies.find((e) => e.id === lingerId)!;
    expect(at24.slowRatio).toBe(0);
    expect(at24.slowTimer).toBe(0);
    expect(at24.vulnRatio).toBe(0);
    expect(at24.vulnTimer).toBe(0);

    // Also verify exact 24-tick (0.4s) frost_seal linger AFTER Jinge ult knocks a surviving stone_brute OUT of active frost_seal!
    // Wave 3 setup: Chizhu@0 (highland) clears frail runners while Jinge@2 (spring) & Linyan@5 (spring) charge up -> stone_brute leads cleanly with >=290 HP!
    const simKnock = new RunelineSim(908);
    for (let w = 1; w <= 2; w++) {
      simKnock.issueCommand({ type: 'start_wave' });
      while (simKnock.getSnapshot().phase === 'wave') simKnock.step(1);
    }
    simKnock.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // Jinge -> slot 5 (spring)
    simKnock.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // Chizhu -> slot 7 (far bottom)
    // Linyan stays on slot 2 (spring) to charge quickly on top lane while brutes advance!
    simKnock.issueCommand({ type: 'start_wave' });

    let knockReady = false;
    for (let i = 0; i < TICK_RATE * 75; i++) {
      simKnock.step(1);
      const snap = simKnock.getSnapshot();
      if (
        snap.enemies.length > 0 &&
        findHero(snap, 'linyan').energy >= 100 &&
        findHero(snap, 'jinge').energy >= 100
      ) {
        const leader = snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
        if (leader.type === 'stone_brute' && leader.hp >= 220 && leader.progress > 220) {
          knockReady = true;
          break;
        }
      }
    }
    expect(knockReady).toBe(true);

    const leadBefore = simKnock.getSnapshot().enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
    expect(simKnock.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true); // Linyan frost_seal
    const fz = simKnock.getSnapshot().zones.find((z) => z.kind === 'frost_seal')!;
    expect(fz).toBeDefined();

    // Pick a surviving stone_brute that IS inside frost_seal & gets knocked out by Jinge (or verify leader directly)
    const targetInsideFrost = simKnock.getSnapshot().enemies.find((e) => e.id === leadBefore.id)!;
    const wasLeaderInFrost = Math.hypot(targetInsideFrost.x - fz.x, targetInsideFrost.y - fz.y) <= fz.radius;

    const jingeKnockPreview = simKnock.previewUlt(5)!;
    const jingeKnockDist =
      145 *
      (jingeKnockPreview.grade === 'perfect'
        ? 1.25
        : jingeKnockPreview.grade === 'early'
          ? 0.65
          : 1.0);
    simKnock.drainEvents();
    expect(simKnock.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true); // Jinge knocks leader out!
    const knockEvents = simKnock.drainEvents();
    const jHit = knockEvents.find(
      (e) => e.type === 'damage' && e.heroId === 'jinge' && e.enemyId === leadBefore.id && e.source === 'ult',
    );
    expect(jHit?.type === 'damage' ? jHit.amount : 0).toBeCloseTo(
      (wasLeaderInFrost ? 170 * 1.3 : 170) * jingeKnockPreview.damageMult,
      4,
    );

    const knockedBrute = simKnock.getSnapshot().enemies.find((e) => e.id === leadBefore.id)!;
    expect(knockedBrute).toBeDefined();
    expect(knockedBrute.progress).toBeCloseTo(Math.max(0, leadBefore.progress - jingeKnockDist), 4);
    expect(knockedBrute.armorBreakTimer).toBeCloseTo(4.5, 4);

    if (wasLeaderInFrost) {
      expect(Math.hypot(knockedBrute.x - fz.x, knockedBrute.y - fz.y)).toBeGreaterThan(fz.radius);
      expect(knockedBrute.slowRatio).toBeCloseTo(0.6, 5);
      expect(knockedBrute.slowTimer).toBeCloseTo(0.4, 5);
      expect(knockedBrute.vulnRatio).toBeCloseTo(0.3, 5);
      expect(knockedBrute.vulnTimer).toBeCloseTo(0.4, 5);

      simKnock.step(23);
      const knockAt23 = simKnock.getSnapshot().enemies.find((e) => e.id === leadBefore.id)!;
      expect(knockAt23.slowTimer).toBeCloseTo(DT, 5);
      expect(knockAt23.vulnTimer).toBeCloseTo(DT, 5);

      simKnock.step(1);
      const knockAt24 = simKnock.getSnapshot().enemies.find((e) => e.id === leadBefore.id)!;
      expect(knockAt24.slowRatio).toBe(0);
      expect(knockAt24.vulnRatio).toBe(0);
    }

    // 4) Chizhu dual-layer burn: 26 dps ult burn (4s) + late 10 dps basic burn (3s) never downgrades 26 dps AND persists at 10 dps after 4s
    const simBurn = new RunelineSim(906);
    for (let w = 1; w <= 2; w++) {
      simBurn.issueCommand({ type: 'start_wave' });
      while (simBurn.getSnapshot().phase === 'wave') simBurn.step(1);
    }
    simBurn.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simBurn.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 });
    // Chizhu isolated on slot 1 (choke)
    simBurn.issueCommand({ type: 'start_wave' });

    let burnBruteId = -1;
    for (let i = 0; i < TICK_RATE * 45; i++) {
      simBurn.step(1);
      const snap = simBurn.getSnapshot();
      const chizhu = findHero(snap, 'chizhu');
      const brute = snap.enemies.find(
        (e) => e.type === 'stone_brute' && e.hp > 270 && Math.hypot(e.x - chizhu.x, e.y - chizhu.y) <= chizhu.effectiveRange,
      );
      if (chizhu.energy >= 100 && brute) {
        burnBruteId = brute.id;
        break;
      }
    }
    expect(burnBruteId).toBeGreaterThan(0);

    expect(simBurn.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
    simBurn.step(15); // detonate -> 26 dps ult burn for 4.0s (240 ticks, 1st burn tick runs on tick 15)
    let sawBasicHitDuringUltBurn = false;
    for (let t = 1; t <= 238; t++) {
      simBurn.step(1);
      const evs = simBurn.drainEvents();
      if (
        t >= 120 &&
        evs.some(
          (e) =>
            e.type === 'damage' &&
            e.heroId === 'chizhu' &&
            e.enemyId === burnBruteId &&
            (e.source === 'basic' || e.source === 'splash'),
        )
      ) {
        sawBasicHitDuringUltBurn = true;
        const during = simBurn.getSnapshot().enemies.find((e) => e.id === burnBruteId)!;
        expect(during.burnDps).toBe(26);
      }
    }
    expect(sawBasicHitDuringUltBurn).toBe(true);
    expect(simBurn.getSnapshot().enemies.find((e) => e.id === burnBruteId)!.burnDps).toBe(26);

    // 240th tick: ult burn expires; basic burn (10 dps) MUST seamlessly remain active!
    simBurn.step(1);
    const afterUltBurn = simBurn.getSnapshot().enemies.find((e) => e.id === burnBruteId)!;
    expect(afterUltBurn).toBeDefined();
    expect(afterUltBurn.burnDps).toBe(10);
    expect(afterUltBurn.burnTimer).toBeGreaterThan(0.5);
  });

  it('handles wave-boundary ult clears, empty-field ult guard, multi-command tick 0/final-tick replay, and alternate layout', () => {
    // 1) Mid-wave empty-field cast_ult while pendingSpawns > 0 must return false without spending energy
    // On Wave 1, Group 2 spawns a lone stone_brute at t=7.5s followed by a 3s gap before Group 3 (t=10.5s).
    // 2★ Jinge + 2★ Chizhu + Xuanpan + Xingren clear that brute rapidly while a teammate holds 100 energy!
    const emptyFieldSim = new RunelineSim(1101, {
      starterHeroes: ['jinge', 'jinge', 'jinge', 'xuanpan', 'linyan', 'xingren'],
      bonusTagCounts: { 星: 6 },
    });
    emptyFieldSim.issueCommand({ type: 'start_wave' });

    let usedBattery = false;
    let testedMidWaveEmpty = false;
    for (let i = 0; i < TICK_RATE * 20; i++) {
      emptyFieldSim.step(1);
      const curr = emptyFieldSim.getSnapshot();
      if (curr.phase !== 'wave') break;
      const xuanpan = curr.heroes.find((h) => h.id === 'xuanpan');
      if (!usedBattery && xuanpan && xuanpan.energy >= xuanpan.maxEnergy && curr.enemies.length > 0) {
        // Xuanpan ult + 星(4) gives +34 energy to every ally so multiple allies immediately hit 100 energy!
        emptyFieldSim.issueCommand({ type: 'cast_ult', slotIndex: xuanpan.slotIndex });
        usedBattery = true;
      }
      const after = emptyFieldSim.getSnapshot();
      const readyHero = after.heroes.find((h) => h.energy >= h.maxEnergy);
      if (after.pendingSpawns > 0 && after.enemies.length === 0 && readyHero) {
        const energyBeforeGuard = readyHero.energy;
        expect(emptyFieldSim.issueCommand({ type: 'cast_ult', slotIndex: readyHero.slotIndex })).toBe(false);
        expect(
          emptyFieldSim.getSnapshot().heroes.find((h) => h.instanceId === readyHero.instanceId)!.energy,
        ).toBe(energyBeforeGuard);
        testedMidWaveEmpty = true;
        break;
      }
    }
    expect(testedMidWaveEmpty).toBe(true);

    // 2) cast_ult killing the final enemy of Wave 1 clears Wave 1 synchronously without phantom fire-ult detonation
    const clearW1Sim = new RunelineSim(20261128);
    clearW1Sim.issueCommand({ type: 'start_wave' });
    let testedSyncW1Clear = false;
    for (let i = 0; i < TICK_RATE * 60; i++) {
      clearW1Sim.step(1);
      const snap = clearW1Sim.getSnapshot();
      if (snap.phase !== 'wave') break;
      const jinge = findHero(snap, 'jinge');
      const chizhu = findHero(snap, 'chizhu');
      if (
        snap.pendingSpawns === 0 &&
        snap.enemies.length === 1 &&
        snap.enemies[0]!.hp <= 70 &&
        jinge.energy >= 100 &&
        chizhu.energy >= 100
      ) {
        // Place Chizhu's 15-tick fire telegraph, advance 14 ticks (1 tick left!), then finish last enemy with Jinge ult
        expect(clearW1Sim.issueCommand({ type: 'cast_ult', slotIndex: chizhu.slotIndex })).toBe(true);
        clearW1Sim.step(14);
        expect(clearW1Sim.getSnapshot().enemies.length).toBe(1);
        clearW1Sim.drainEvents();

        const killTick = clearW1Sim.getSnapshot().tick;
        expect(clearW1Sim.issueCommand({ type: 'cast_ult', slotIndex: jinge.slotIndex })).toBe(true);

        const afterKill = clearW1Sim.getSnapshot();
        const killEvents = clearW1Sim.drainEvents();
        expect(afterKill.phase).toBe('prep');
        expect(afterKill.wave).toBe(2);
        expect(afterKill.zones).toHaveLength(0);
        expect(killEvents.some((e) => e.type === 'wave_cleared' && e.tick === killTick && e.wave === 1)).toBe(true);

        // Next tick must NOT emit a phantom empty-field ult_impact from the cancelled fire telegraph
        clearW1Sim.step(1);
        expect(clearW1Sim.drainEvents()).toHaveLength(0);
        testedSyncW1Clear = true;
        break;
      }
    }
    expect(testedSyncW1Clear).toBe(true);

    // 3) Multiple commands on tick 0 + cast_ult clearing the final enemy of Wave 5 on totalTicks -> exact replay
    const winByUltSim = new RunelineSim(20261128);
    // Issue multiple commands at tick 0 (swap twice back to default, then start wave 1)
    expect(winByUltSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 })).toBe(true);
    expect(winByUltSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 })).toBe(true);
    expect(winByUltSim.issueCommand({ type: 'start_wave' })).toBe(true);

    let finishedW5ByUlt = false;
    for (let w = 1; w <= M0_WAVES.length; w++) {
      if (w > 1) {
        expect(winByUltSim.issueCommand({ type: 'start_wave' })).toBe(true);
      }
      let lastUltTick = -9999;
      for (let guard = 0; guard < TICK_RATE * 180; guard++) {
        winByUltSim.step(1);
        const snap = winByUltSim.getSnapshot();
        if (snap.phase !== 'wave') break;

        // On Wave 5 final enemy(s), finish with an instant ult (Jinge or Linyan) to test final-tick command replay!
        if (w === M0_WAVES.length && snap.pendingSpawns === 0 && snap.enemies.length === 1) {
          for (const finisherId of ['jinge', 'linyan'] as const) {
            const finisher = findHero(snap, finisherId);
            const preview = winByUltSim.previewUlt(finisher.slotIndex);
            const baseDmg = finisherId === 'jinge' ? 170 : 60;
            const lethalThreshold = preview ? baseDmg * preview.damageMult * 0.65 : 35;
            if (finisher.energy >= 100 && snap.enemies[0]!.hp <= lethalThreshold) {
              winByUltSim.drainEvents();
              const victoryTick = snap.tick;
              expect(winByUltSim.issueCommand({ type: 'cast_ult', slotIndex: finisher.slotIndex })).toBe(true);
              const vicEvents = winByUltSim.drainEvents();
              expect(winByUltSim.getSnapshot().phase).toBe('victory');
              expect(winByUltSim.getSnapshot().tick).toBe(victoryTick);
              expect(vicEvents.some((e) => e.type === 'game_over' && e.victory && e.tick === victoryTick)).toBe(true);
              finishedW5ByUlt = true;
              break;
            }
          }
          if (finishedW5ByUlt) break;
          continue;
        }

        if (snap.enemies.length === 0) continue;
        const leadingDanger = Math.max(...snap.enemies.map((e) => e.dangerRatio));
        const emergency = leadingDanger >= 0.72;
        if (!emergency && snap.tick - lastUltTick < TICK_RATE * 0.35) continue;

        const ordered = [...snap.heroes].sort(
          (a, b) =>
            (a.id === 'linyan' ? 0 : a.id === 'chizhu' ? 1 : 2) -
            (b.id === 'linyan' ? 0 : b.id === 'chizhu' ? 1 : 2),
        );
        for (const hero of ordered) {
          if (hero.energy < hero.maxEnergy) continue;
          // Reserve Jinge only when the wave is nearly finished
          if (w === M0_WAVES.length && hero.id === 'jinge' && snap.pendingSpawns === 0 && snap.enemies.length <= 1) continue;
          const preview = winByUltSim.previewUlt(hero.slotIndex);
          if (!preview) continue;
          const shouldCast = preview.grade === 'perfect' || (emergency && preview.grade !== 'early');
          if (shouldCast) {
            winByUltSim.drainEvents();
            const castTick = snap.tick;
            if (winByUltSim.issueCommand({ type: 'cast_ult', slotIndex: hero.slotIndex })) {
              lastUltTick = castTick;
              if (w === M0_WAVES.length && winByUltSim.getSnapshot().phase === 'victory') {
                const vicEvents = winByUltSim.drainEvents();
                expect(winByUltSim.getSnapshot().tick).toBe(castTick);
                expect(vicEvents.some((e) => e.type === 'game_over' && e.victory && e.tick === castTick)).toBe(true);
                finishedW5ByUlt = true;
              }
              break;
            }
          }
        }
        if (winByUltSim.getSnapshot().phase !== 'wave') break;
      }
    }
    expect(finishedW5ByUlt).toBe(true);
    // Stepping after victory is a no-op and does not advance totalTicks
    const finalVictoryTick = winByUltSim.getSnapshot().tick;
    winByUltSim.step(30);
    expect(winByUltSim.getSnapshot().tick).toBe(finalVictoryTick);

    const replay = winByUltSim.exportReplay();
    expect(replay.commands.filter((c) => c.tick === 0)).toHaveLength(3);
    expect(replay.commands[replay.commands.length - 1]!.tick).toBe(replay.totalTicks);
    const replayed = RunelineSim.replay(replay);
    expect(replayed.getStateHash()).toBe(winByUltSim.getStateHash());
    expect(replayed.getSnapshot()).toEqual(winByUltSim.getSnapshot());

    // 4) Alternate lower-terrace layout (slots 4, 5, 6): timed ults win cleanly while zero-ult loses
    const runLowerTerrace = (useUlts: boolean) => {
      const sim = new RunelineSim(20261128);
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 })).toBe(true); // Jinge -> highland
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 4 })).toBe(true); // Chizhu -> choke
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 })).toBe(true); // Linyan -> spring
      for (let w = 1; w <= M0_WAVES.length; w++) {
        if (sim.getSnapshot().phase !== 'prep') break;
        let lastUltTick = -9999;
        sim.issueCommand({ type: 'start_wave' });
        for (let g = 0; g < TICK_RATE * 180; g++) {
          sim.step(1);
          const snap = sim.getSnapshot();
          if (snap.phase !== 'wave') break;
          if (!useUlts || snap.enemies.length === 0) continue;
          const leadingDanger = Math.max(...snap.enemies.map((e) => e.dangerRatio));
          const emergency = leadingDanger >= 0.72;
          if (!emergency && snap.tick - lastUltTick < TICK_RATE * 0.35) continue;
          const ordered = [...snap.heroes].sort(
            (a, b) =>
              (a.id === 'linyan' ? 0 : a.id === 'chizhu' ? 1 : 2) -
              (b.id === 'linyan' ? 0 : b.id === 'chizhu' ? 1 : 2),
          );
          for (const hero of ordered) {
            if (hero.energy < hero.maxEnergy) continue;
            const preview = sim.previewUlt(hero.slotIndex);
            if (!preview) continue;
            const shouldCast = preview.grade === 'perfect' || (emergency && preview.grade !== 'early');
            if (shouldCast && sim.issueCommand({ type: 'cast_ult', slotIndex: hero.slotIndex })) {
              lastUltTick = snap.tick;
              break;
            }
          }
          if (sim.getSnapshot().phase !== 'wave') break;
        }
      }
      return sim.getSnapshot();
    };
    const lowerNoUlt = runLowerTerrace(false);
    const lowerPaced = runLowerTerrace(true);
    expect(lowerNoUlt.phase).toBe('defeat');
    expect(lowerPaced.phase).toBe('victory');
    expect(lowerPaced.baseHp).toBeGreaterThanOrEqual(12);
  });
});
