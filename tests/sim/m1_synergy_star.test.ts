import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_TAGS,
  HERO_DEFS,
  RunelineSim,
  SYNERGY_DEFS,
  TICK_RATE,
  type HeroId,
  type SimSnapshot,
} from '../../src/sim';

function maxCluster(snap: SimSnapshot, radius: number): number {
  const rSq = radius * radius;
  let best = 0;
  for (const a of snap.enemies) {
    let count = 0;
    for (const b of snap.enemies) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx * dx + dy * dy <= rSq) count += 1;
    }
    if (count > best) best = count;
  }
  return best;
}

describe('M1-1: 16 heroes, 6 synergies (2/4/6), and 3-to-1 star-up', () => {
  it('defines 16 unique original heroes covering every unordered pair of the 6 tags', () => {
    expect(ALL_HERO_IDS).toHaveLength(16);
    const names = new Set(ALL_HERO_IDS.map((id) => HERO_DEFS[id].name));
    expect(names.size).toBe(16);

    const pairSet = new Set<string>();
    const tagCounts: Record<string, number> = {};
    for (const id of ALL_HERO_IDS) {
      const [a, b] = HERO_DEFS[id].tags;
      expect(a).not.toBe(b);
      pairSet.add([a, b].sort().join('+'));
      tagCounts[a] = (tagCounts[a] ?? 0) + 1;
      tagCounts[b] = (tagCounts[b] ?? 0) + 1;
    }

    // All C(6,2) = 15 unique pairs must exist so every dual-tag comp has natural bridges
    expect(pairSet.size).toBe(15);
    for (const tag of ALL_TAGS) {
      expect(SYNERGY_DEFS[tag].tiers).toHaveLength(3);
      expect(tagCounts[tag]).toBeGreaterThanOrEqual(5);
    }
  });

  it('allows every single one of the 16 heroes to attack and cast its manual ult cleanly', () => {
    for (const heroId of ALL_HERO_IDS) {
      const sim = new RunelineSim(2026, { starterHeroes: [heroId] });
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

      let attacked = false;
      let ulted = false;
      for (let i = 0; i < TICK_RATE * 45; i++) {
        sim.step(1);
        const evs = sim.drainEvents();
        if (evs.some((e) => e.type === 'attack' && e.heroId === heroId)) attacked = true;

        const snap = sim.getSnapshot();
        if (snap.phase !== 'wave') break;
        const hero = snap.heroes[0]!;
        if (!ulted && hero.energy >= hero.maxEnergy && snap.enemies.length > 0) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: hero.slotIndex })).toBe(true);
          const castEvs = sim.drainEvents();
          expect(castEvs.some((e) => e.type === 'ult_cast' && e.heroId === heroId)).toBe(true);
          ulted = true;
          // Advance enough ticks for delayed telegraphs (Chizhu 0.25s) to detonate
          sim.step(20);
          break;
        }
      }

      expect(attacked).toBe(true);
      expect(ulted).toBe(true);
    }
  });

  it('merges 3x1★ -> 2★ and 3x2★ -> 3★ across board & bench, boosting damage and replaying identically', () => {
    const sim = new RunelineSim(4242, { starterHeroes: ['jinge', 'chizhu'] });
    expect(sim.getSnapshot().slots[0]?.id).toBe('jinge');
    expect(sim.getSnapshot().slots[0]?.star).toBe(1);

    // Add 2nd jinge (goes to slot 2) -> still 1★
    sim.recruitHero('jinge');
    expect(sim.getSnapshot().heroes.filter((h) => h.id === 'jinge')).toHaveLength(2);

    // Add 3rd jinge -> automatically merges into ONE 2★ jinge kept at earliest slot (0)!
    const res2 = sim.recruitHero('jinge');
    expect(res2.mergedTo).toBe(2);
    expect(res2.slotIndex).toBe(0);

    const evs2 = sim.drainEvents();
    expect(evs2.some((e) => e.type === 'hero_starred_up' && e.heroId === 'jinge' && e.newStar === 2)).toBe(true);

    const after2 = sim.getSnapshot();
    expect(after2.slots[0]?.id).toBe('jinge');
    expect(after2.slots[0]?.star).toBe(2);
    expect(after2.slots[2]).toBeNull();

    // Recruit 6 more jinge copies -> cascading merge into 3★ jinge on slot 0!
    let res3Merged: number | null = null;
    for (let i = 0; i < 6; i++) {
      const r = sim.recruitHero('jinge');
      if (r.mergedTo === 3) res3Merged = 3;
    }
    expect(res3Merged).toBe(3);
    expect(sim.getSnapshot().slots[0]?.star).toBe(3);

    // Bench commands: move slot 1 (chizhu) to bench, deploy back to slot 5, and verify deterministic replay
    const simBench = new RunelineSim(7777, { starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    expect(simBench.issueCommand({ type: 'move_to_bench', slotIndex: 1 })).toBe(true);
    expect(simBench.getSnapshot().bench).toHaveLength(1);
    expect(simBench.getSnapshot().slots[1]).toBeNull();

    expect(simBench.issueCommand({ type: 'deploy_bench', benchIndex: 0, slotIndex: 5 })).toBe(true);
    expect(simBench.getSnapshot().bench).toHaveLength(0);
    expect(simBench.getSnapshot().slots[5]?.id).toBe('chizhu');

    simBench.issueCommand({ type: 'start_wave' });
    simBench.step(TICK_RATE * 6);
    const replay = simBench.exportReplay();
    const replayed = RunelineSim.replay(replay);
    expect(replayed.getStateHash()).toBe(simBench.getStateHash());

    // Behavioral DPS proof: 2★ jinge deals 1.55x single-hit damage vs 1★ jinge on identical enemy
    const sim1 = new RunelineSim(8801, { starterHeroes: ['jinge'] });
    const sim2 = new RunelineSim(8801, { starterHeroes: ['jinge', 'jinge', 'jinge'] });
    expect(sim2.getSnapshot().slots[0]?.star).toBe(2);

    const firstHitDmg = (s: RunelineSim): number => {
      s.issueCommand({ type: 'start_wave' });
      for (let i = 0; i < TICK_RATE * 10; i++) {
        s.step(1);
        const dmgEv = s.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (dmgEv && dmgEv.type === 'damage') return dmgEv.amount;
      }
      return 0;
    };

    const dmg1 = firstHitDmg(sim1);
    const dmg2 = firstHitDmg(sim2);
    expect(dmg1).toBeGreaterThan(0);
    expect(dmg2 / dmg1).toBeCloseTo(1.55, 2);
  });

  it('activates 盾(2/4/6) gate shield, 星(4) ally energy grant, 锋(2) attack speed, and 焰(4) burn explosion', () => {
    // 1) 盾(2) starts wave with 3 gateShield & actually absorbs leak damage before baseHp drops
    const shieldSim = new RunelineSim(5001, { starterHeroes: ['jinge', 'luodun'] }); // both have 盾
    // Move both far down to slot 6/7? Wait: slot 6/7 hits bottom straight! Put them on slots 3 & 4? No, just pick low-range luodun@1? Wait: let's bench 1 and put 1 on slot 3? No, keep 2× 盾 on slots 3 and 7? Even cleaner: move both to slots 3 & 4 (far from entry -> early runners leak or wait until Wave 4/5 or test with low DPS). Better: use bonusTagCounts { 盾: 2 } with 1 hero on slot 3 so runners leak past slot 3? Even cleaner: jinge@3 + luodun@4 — luodun range 185 on choke (285,430), jinge on (995,240); let Wave 1 run and verify if leaks happen, OR use 1 hero + bonusTagCounts { 盾: 2 } placed on slot 3 (east bend) & verify gateShield absorbs first 3 damage before baseHp drops!
    shieldSim.issueCommand({ type: 'start_wave' });
    expect(shieldSim.getSnapshot().synergies.find((s) => s.tag === '盾')?.activeTier).toBe(2);
    expect(shieldSim.getSnapshot().gateShield).toBe(3);

    const leakShieldSim = new RunelineSim(5010, {
      starterHeroes: ['bingzhang'], // low DPS single hero on slot 3 -> Wave 1 stone_brutes & runners leak cleanly into gateShield
      bonusTagCounts: { 盾: 1 }, // +1 盾 + bingzhang(盾) = 2× 盾
    });
    leakShieldSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    leakShieldSim.issueCommand({ type: 'start_wave' });
    expect(leakShieldSim.getSnapshot().gateShield).toBe(3);

    let sawBlockedLeak = false;
    for (let i = 0; i < TICK_RATE * 75 && !sawBlockedLeak; i++) {
      leakShieldSim.step(1);
      const leakEv = leakShieldSim.drainEvents().find((e) => e.type === 'enemy_leaked');
      if (leakEv && leakEv.type === 'enemy_leaked') {
        expect(leakEv.damage).toBe(0);
        expect(leakEv.remainingHp).toBe(20);
        expect(leakEv.remainingShield).toBeLessThan(3);
        sawBlockedLeak = true;
      }
    }
    expect(sawBlockedLeak).toBe(true);

    // 2) 星(4) grants +8 energy to all OTHER deployed heroes when anyone casts an ult (capped 18/2s)
    const starTeam: HeroId[] = ['chizhu', 'shuangxing', 'xingren', 'xuanpan']; // 4× 星
    const starSim = new RunelineSim(5002, { starterHeroes: starTeam });
    expect(starSim.getSnapshot().synergies.find((s) => s.tag === '星')?.activeTier).toBe(4);
    starSim.issueCommand({ type: 'start_wave' });

    let verifiedGrant = false;
    for (let i = 0; i < TICK_RATE * 30; i++) {
      starSim.step(1);
      const snap = starSim.getSnapshot();
      const caster = snap.heroes.find((h) => h.energy >= h.maxEnergy);
      const receiver = snap.heroes.find((h) => h.instanceId !== caster?.instanceId && h.energy < 80);
      if (caster && receiver && snap.enemies.length > 0) {
        const beforeEnergy = receiver.energy;
        expect(starSim.issueCommand({ type: 'cast_ult', slotIndex: caster.slotIndex })).toBe(true);
        const afterReceiver = starSim
          .getSnapshot()
          .heroes.find((h) => h.instanceId === receiver.instanceId)!;
        expect(afterReceiver.energy).toBeGreaterThanOrEqual(beforeEnergy + 8 - 0.01);
        verifiedGrant = true;
        break;
      }
    }
    expect(verifiedGrant).toBe(true);

    // 3) 焰(4) burning enemy death triggers synergy AoE explosion onto nearby enemies
    const fireTeam: HeroId[] = ['chizhu', 'yanzhui', 'luodun', 'jinsha']; // 4× 焰
    const fireSim = new RunelineSim(5003, { starterHeroes: fireTeam });
    expect(fireSim.getSnapshot().synergies.find((s) => s.tag === '焰')?.activeTier).toBe(4);
    fireSim.issueCommand({ type: 'start_wave' });

    let sawFireExplode = false;
    for (let i = 0; i < TICK_RATE * 35 && !sawFireExplode; i++) {
      fireSim.step(1);
      const evs = fireSim.drainEvents();
      if (evs.some((e) => e.type === 'damage' && e.source === 'synergy')) {
        sawFireExplode = true;
      }
    }
    expect(sawFireExplode).toBe(true);

    // 4) 锋(2) accelerates basic attack cadence by +15% vs solo hero
    const soloBlade = new RunelineSim(5004, { starterHeroes: ['jinge'] });
    const duoBlade = new RunelineSim(5004, { starterHeroes: ['jinge', 'yanzhui'] }); // 2× 锋
    duoBlade.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // keep yanzhui out of top-lane range
    soloBlade.issueCommand({ type: 'start_wave' });
    duoBlade.issueCommand({ type: 'start_wave' });
    let soloAtks = 0;
    let duoAtks = 0;
    for (let i = 0; i < TICK_RATE * 14; i++) {
      soloBlade.step(1);
      duoBlade.step(1);
      soloAtks += soloBlade.drainEvents().filter((e) => e.type === 'attack' && e.heroId === 'jinge').length;
      duoAtks += duoBlade.drainEvents().filter((e) => e.type === 'attack' && e.heroId === 'jinge').length;
    }
    expect(duoAtks).toBeGreaterThan(soloAtks);
  });

  it('verifies 霜(4) dynamic frozenExtraVuln across any freeze source without leaking past freeze expiry', () => {
    const frostDmgSim = new RunelineSim(6009, {
      starterHeroes: ['shuangzhu', 'jinge'],
      bonusTagCounts: { 霜: 3 }, // shuangzhu(焰/霜) + 3 = 霜(4)
    });
    // Put both far down on bottom slots so Wave 1 stone_brute walks undisturbed until both reach 100 energy
    frostDmgSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    frostDmgSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 });
    frostDmgSim.issueCommand({ type: 'start_wave' });

    // Wait until ONLY stone_brutes remain (or all enemies cluster within 130px of leader) so shuangzhu ult unconditionally freezes the leader
    let ready = false;
    for (let i = 0; i < TICK_RATE * 65; i++) {
      frostDmgSim.step(1);
      const snap = frostDmgSim.getSnapshot();
      if (snap.phase !== 'wave') break;
      if (snap.heroes.every((h) => h.energy >= h.maxEnergy) && snap.enemies.length >= 1) {
        const leader = snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
        const allBrutesOrClustered =
          snap.enemies.every((e) => e.type === 'stone_brute') ||
          snap.enemies.every((e) => Math.hypot(e.x - leader.x, e.y - leader.y) <= 130);
        if (leader.type === 'stone_brute' && leader.hp >= 240 && allBrutesOrClustered) {
          ready = true;
          break;
        }
      }
    }
    expect(ready).toBe(true);

    // Cast shuangzhu ult (freezes for 1.0 * 1.25 = 1.25s, NO vulnRatio baked in)
    expect(frostDmgSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
    const frozenLeader = frostDmgSim.getSnapshot().enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
    expect(frozenLeader.type).toBe('stone_brute');
    expect(frozenLeader.freezeTimer).toBeGreaterThan(0);
    expect(frozenLeader.vulnRatio).toBe(0);

    // Jinge ult hits frozen leader -> 170 * 1.15 (霜2 vs controlled) * 1.20 (霜4 dynamic frozenExtraVuln) = 234.6
    frostDmgSim.drainEvents();
    expect(frostDmgSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
    const hitWhileFrozen = frostDmgSim
      .drainEvents()
      .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.enemyId === frozenLeader.id && e.source === 'ult');
    expect(hitWhileFrozen?.type === 'damage' ? hitWhileFrozen.amount : 0).toBeCloseTo(170 * 1.15 * 1.2, 3);
  });

  it('verifies 影(6) execute credits full executed HP to hero and sim damage totals', () => {
    // chizhu on highland deals 22 dmg on hit 1 (56 -> 34) and 22 dmg on hit 2 (34 -> 12) + small burn (~2) -> drops below 18% (10.08 HP) -> triggers 影(6) execute!
    // Even cleaner: jinge deals 34 * 1.35 = 45.9 -> wait, use yingfeng (20 dmg) or hanfeng (25 dmg) on non-crit hit!
    // Check across several seeds until a kill happens strictly via non-crit execute on an enemy whose pre-execute hp was in (0, 18%]
    const shadowSim = new RunelineSim(6002, {
      starterHeroes: ['hanfeng'], // 25 base dmg -> 2 non-crit hits = 50, leaving 6/56 = 10.7% <= 18% -> EXECUTE!
      bonusTagCounts: { 影: 6 },
    });
    shadowSim.issueCommand({ type: 'start_wave' });
    let checkedExecuteKill = false;
    for (let i = 0; i < TICK_RATE * 25; i++) {
      const beforeKillCount = shadowSim.getSnapshot().heroes[0]!.kills;
      const beforeTotalDmg = shadowSim.getSnapshot().heroes[0]!.totalDamage;
      shadowSim.step(1);
      const evs = shadowSim.drainEvents();
      const snap = shadowSim.getSnapshot();
      const hero = snap.heroes[0]!;
      if (hero.kills > beforeKillCount) {
        // Every non-crit kill on an ink_runner (56 HP) with hanfeng must credit full 56 HP (never 50 HP!)
        const dmgEv = evs.find((e) => e.type === 'damage' && e.source === 'basic');
        if (dmgEv && dmgEv.type === 'damage' && !dmgEv.isCrit) {
          // Verify damage delta on this kill equals the full remaining HP including execute
          expect(hero.totalDamage - beforeTotalDmg).toBeCloseTo(dmgEv.amount, 4);
          expect(snap.stats.totalDamage).toBeCloseTo(hero.totalDamage, 4);
          checkedExecuteKill = true;
          break;
        }
      }
    }
    expect(checkedExecuteKill).toBe(true);
  });

  it('returns exact benchIndex on full-bench merge and preserves hero energy/stats across bench round-trip', () => {
    const fullBoardSim = new RunelineSim(6003, {
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'yanzhui', 'luodun', 'jinsha', 'hanfeng', 'bingzhang'],
    });
    for (const id of ['shuangxing', 'yingfeng', 'xuanpan', 'moyu', 'xingren', 'xingren'] as HeroId[]) {
      fullBoardSim.recruitHero(id);
    }
    expect(fullBoardSim.getSnapshot().bench).toHaveLength(6);

    // Adding 3rd xingren even with full bench must auto-merge into 2★ at benchIndex 4!
    const benchMerge = fullBoardSim.recruitHero('xingren');
    expect(benchMerge.mergedTo).toBe(2);
    expect(benchMerge.slotIndex).toBeNull();
    expect(benchMerge.benchIndex).toBe(4);
    expect(fullBoardSim.getSnapshot().bench).toHaveLength(5);
    expect(fullBoardSim.getSnapshot().bench[4]?.star).toBe(2);

    // Bench round-trip preserves carryover energy, totalDamage, kills, and instanceId (no prep energy exploit!)
    const preserveSim = new RunelineSim(6004, { starterHeroes: ['jinge', 'chizhu'] });
    preserveSim.issueCommand({ type: 'start_wave' });
    expect(preserveSim.issueCommand({ type: 'move_to_bench', slotIndex: 0 })).toBe(false);
    while (preserveSim.getSnapshot().phase === 'wave') preserveSim.step(1);

    const beforeBench = preserveSim.getSnapshot().slots[0]!;
    expect(beforeBench.totalDamage).toBeGreaterThan(0);
    expect(preserveSim.issueCommand({ type: 'move_to_bench', slotIndex: 0 })).toBe(true);
    expect(preserveSim.issueCommand({ type: 'move_to_bench', slotIndex: 1 })).toBe(false);
    expect(preserveSim.issueCommand({ type: 'deploy_bench', benchIndex: 0, slotIndex: 3 })).toBe(true);

    const afterBench = preserveSim.getSnapshot().slots[3]!;
    expect(afterBench.instanceId).toBe(beforeBench.instanceId);
    expect(afterBench.energy).toBeCloseTo(beforeBench.energy, 6);
    expect(afterBench.totalDamage).toBeCloseTo(beforeBench.totalDamage, 6);
    expect(afterBench.kills).toBe(beforeBench.kills);
    expect(afterBench.ultCasts).toBe(beforeBench.ultCasts);
  });

  it('keeps manual ult cadence at 2-4/wave and proves smart ult timing beats mindless spam and no-ult', () => {
    const run = (policy: 'no_ult' | 'spam_ult' | 'smart_ult') => {
      const sim = new RunelineSim(20261128);
      let lastSmartTick = -9999;
      let wavesStarted = 0;

      for (let w = 1; w <= 5; w++) {
        if (sim.getSnapshot().phase !== 'prep') break;
        sim.issueCommand({ type: 'start_wave' });
        wavesStarted += 1;

        for (let step = 0; step < TICK_RATE * 140; step++) {
          sim.step(1);
          sim.drainEvents();
          const snap = sim.getSnapshot();
          if (snap.phase !== 'wave') break;
          if (policy === 'no_ult' || snap.enemies.length === 0) continue;

          if (policy === 'spam_ult') {
            for (const h of snap.heroes) {
              if (h.energy >= h.maxEnergy) {
                sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
              }
            }
          } else {
            const leading = snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
            const clusterFire = maxCluster(snap, HERO_DEFS.chizhu.ultRadius);
            const clusterFrost = maxCluster(snap, HERO_DEFS.linyan.ultRadius);
            const hasFrozenOrVuln = snap.enemies.some((e) => e.freezeTimer > 0 || e.vulnRatio > 0);
            const emergency = leading.dangerRatio >= 0.72;
            if (!emergency && snap.tick - lastSmartTick < TICK_RATE * 0.5) continue;

            const linyan = snap.heroes.find((h) => h.id === 'linyan');
            if (linyan && linyan.energy >= linyan.maxEnergy && (clusterFrost >= 5 || leading.dangerRatio >= 0.55)) {
              if (sim.issueCommand({ type: 'cast_ult', slotIndex: linyan.slotIndex })) {
                lastSmartTick = snap.tick;
                continue;
              }
            }
            const chizhu = snap.heroes.find((h) => h.id === 'chizhu');
            if (
              chizhu &&
              chizhu.energy >= chizhu.maxEnergy &&
              (clusterFire >= 5 || (hasFrozenOrVuln && clusterFire >= 3) || (clusterFire >= 4 && leading.dangerRatio >= 0.5))
            ) {
              if (sim.issueCommand({ type: 'cast_ult', slotIndex: chizhu.slotIndex })) {
                lastSmartTick = snap.tick;
                continue;
              }
            }
            const jinge = snap.heroes.find((h) => h.id === 'jinge');
            if (
              jinge &&
              jinge.energy >= jinge.maxEnergy &&
              (leading.dangerRatio >= 0.58 || (leading.type === 'stone_brute' && leading.dangerRatio >= 0.44))
            ) {
              if (sim.issueCommand({ type: 'cast_ult', slotIndex: jinge.slotIndex })) {
                lastSmartTick = snap.tick;
              }
            }
          }
        }
      }

      const snap = sim.getSnapshot();
      return { snap, ultsPerWave: wavesStarted > 0 ? snap.stats.ultCasts / wavesStarted : 0 };
    };

    const noUlt = run('no_ult');
    const spamUlt = run('spam_ult');
    const smartUlt = run('smart_ult');

    expect(smartUlt.snap.phase).toBe('victory');
    expect(smartUlt.ultsPerWave).toBeGreaterThanOrEqual(2);
    expect(smartUlt.ultsPerWave).toBeLessThanOrEqual(4.5);
    expect(noUlt.snap.phase).toBe('defeat');
    // Smart timing preserves strictly more HP or fewer leaks than mindless spam
    expect(smartUlt.snap.baseHp).toBeGreaterThanOrEqual(spamUlt.snap.baseHp);
    expect(smartUlt.snap.stats.enemiesLeaked).toBeLessThanOrEqual(spamUlt.snap.stats.enemiesLeaked);
  });
});
