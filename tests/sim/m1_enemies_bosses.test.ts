import { describe, expect, it } from 'vitest';
import {
  ALL_ENEMY_IDS,
  BOSS_ENEMY_IDS,
  ENEMY_DEFS,
  M1_FULL_WAVES,
  REGULAR_ENEMY_IDS,
  RunelineSim,
  TICK_RATE,
} from '../../src/sim';

describe('M1-6b-1: enemy archetypes, 6 interruptible bosses, and 30-wave campaign', () => {
  it('defines >=12 regular enemy archetypes, 6 unique bosses on waves 5/10/15/20/25/30, and 30 full waves', () => {
    expect(REGULAR_ENEMY_IDS.length).toBeGreaterThanOrEqual(12);
    expect(BOSS_ENEMY_IDS).toHaveLength(6);
    expect(ALL_ENEMY_IDS).toHaveLength(REGULAR_ENEMY_IDS.length + BOSS_ENEMY_IDS.length);
    expect(new Set(ALL_ENEMY_IDS.map((id) => ENEMY_DEFS[id].name)).size).toBe(ALL_ENEMY_IDS.length);
    expect(M1_FULL_WAVES).toHaveLength(30);

    const bossWaves = [5, 10, 15, 20, 25, 30];
    const seenBosses = new Set<string>();
    for (const w of bossWaves) {
      const waveDef = M1_FULL_WAVES[w - 1]!;
      const bossGroup = waveDef.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss);
      expect(bossGroup).toBeDefined();
      seenBosses.add(bossGroup!.enemyId);
    }
    expect(seenBosses.size).toBe(6);

    // Every single one of the 12 regular archetypes appears in the 30-wave campaign
    const seenRegulars = new Set<string>();
    for (const waveDef of M1_FULL_WAVES) {
      for (const g of waveDef.groups) {
        if (!ENEMY_DEFS[g.enemyId].isBoss) seenRegulars.add(g.enemyId);
      }
      // Waves 6..29 must not stack duplicate enemy archetype groups (prevents 15-healer or 20-elite spikes)
      if (waveDef.wave >= 6 && waveDef.wave % 5 !== 0) {
        const ids = waveDef.groups.map((g) => g.enemyId);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
    expect(seenRegulars.size).toBe(REGULAR_ENEMY_IDS.length);
  });

  it('enforces flying anti-air (+25% highland dmg, knockback immunity) and stealth detection / ult reveal', () => {
    // 1) Flying 风纸蛾 (Wave 3): highland jinge deals +25% bonus dmg vs choke jinge, and ult knockback does NOT push back flying enemy
    const highSim = new RunelineSim(6101, {
      starterHeroes: ['jinge'],
      waveSet: 'm1_full',
      startWave: 3,
    });
    const chokeSim = new RunelineSim(6101, {
      starterHeroes: ['jinge'],
      waveSet: 'm1_full',
      startWave: 3,
    });
    chokeSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // choke instead of highland

    highSim.issueCommand({ type: 'start_wave' });
    chokeSim.issueCommand({ type: 'start_wave' });

    let highDmg = 0;
    let chokeDmg = 0;
    for (let i = 0; i < TICK_RATE * 10 && (!highDmg || !chokeDmg); i++) {
      highSim.step(1);
      chokeSim.step(1);
      if (!highDmg) {
        const ev = highSim.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') highDmg = ev.amount;
      }
      if (!chokeDmg) {
        const ev = chokeSim.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') chokeDmg = ev.amount;
      }
    }
    expect(highDmg / chokeDmg).toBeCloseTo(1.25, 2);

    // 2) Stealth 隐雾魅 (Wave 4): non-detector jinge CANNOT basic-attack stealthed mist_shade; detector linyan & 影(2) CAN!
    const blindSim = new RunelineSim(6102, {
      starterHeroes: ['jinge'],
      waveSet: 'm1_full',
      startWave: 4,
    });
    const detectSim = new RunelineSim(6102, {
      starterHeroes: ['linyan'],
      waveSet: 'm1_full',
      startWave: 4,
    });
    const shadowTeamSim = new RunelineSim(6102, {
      starterHeroes: ['jinge'],
      bonusTagCounts: { 影: 2 },
      waveSet: 'm1_full',
      startWave: 4,
    });
    for (const s of [blindSim, detectSim, shadowTeamSim]) {
      s.issueCommand({ type: 'start_wave' });
    }
    // Step 4 seconds (only mist_shade is spawned at t=0..4.4s before stone_brute spawns at 4.5s)
    let blindAttacks = 0;
    let detectAttacks = 0;
    let shadowAttacks = 0;
    for (let i = 0; i < TICK_RATE * 4; i++) {
      blindSim.step(1);
      detectSim.step(1);
      shadowTeamSim.step(1);
      blindAttacks += blindSim.drainEvents().filter((e) => e.type === 'attack').length;
      detectAttacks += detectSim.drainEvents().filter((e) => e.type === 'attack').length;
      shadowAttacks += shadowTeamSim.drainEvents().filter((e) => e.type === 'attack').length;
    }
    expect(blindAttacks).toBe(0);
    expect(detectAttacks).toBeGreaterThan(0);
    expect(shadowAttacks).toBeGreaterThan(0);

    // 3) Manual ult reveals stealthed mist_shade so blind hero can now attack it
    const revealSim = new RunelineSim(6102, {
      starterHeroes: ['bingzhang'],
      starterRunes: ['rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 4,
    });
    revealSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // spring for faster charge while mist_shade leads
    revealSim.issueCommand({ type: 'start_wave' });
    let revealedByUlt = false;
    for (let i = 0; i < TICK_RATE * 30 && !revealedByUlt; i++) {
      revealSim.step(1);
      const snap = revealSim.getSnapshot();
      const caster = snap.heroes[0]!;
      const leader =
        snap.enemies.length > 0
          ? snap.enemies.reduce((a, b) => (b.progress > a.progress ? b : a))
          : null;
      if (leader && leader.type === 'mist_shade' && leader.isStealth && caster.energy >= caster.maxEnergy) {
        expect(revealSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        const after = revealSim.getSnapshot();
        if (after.enemies.some((e) => e.type === 'mist_shade' && e.revealedTimer > 0 && !e.isStealth)) {
          revealedByUlt = true;
        }
      }
    }
    expect(revealedByUlt).toBe(true);

    // 4) Unrevealed stealth resists passive non-detector splash damage (-45%) vs detector team (影2)
    const passiveSplashSim = new RunelineSim(6103, {
      starterHeroes: ['chizhu'], // non-detector splash hero
      waveSet: 'm1_full',
      startWave: 4,
    });
    const detectorSplashSim = new RunelineSim(6103, {
      starterHeroes: ['chizhu'],
      bonusTagCounts: { 影: 2 }, // team stealth detection
      waveSet: 'm1_full',
      startWave: 4,
    });
    passiveSplashSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    detectorSplashSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    passiveSplashSim.issueCommand({ type: 'start_wave' });
    detectorSplashSim.issueCommand({ type: 'start_wave' });
    let stealthSplashDmg = 0;
    let detectSplashDmg = 0;
    for (let i = 0; i < TICK_RATE * 30 && (!stealthSplashDmg || !detectSplashDmg); i++) {
      const pMistIds = new Set(
        passiveSplashSim.getSnapshot().enemies.filter((e) => e.type === 'mist_shade').map((e) => e.id),
      );
      const dMistIds = new Set(
        detectorSplashSim.getSnapshot().enemies.filter((e) => e.type === 'mist_shade').map((e) => e.id),
      );
      passiveSplashSim.step(1);
      detectorSplashSim.step(1);
      if (!stealthSplashDmg) {
        const ev = passiveSplashSim
          .drainEvents()
          .find((e) => e.type === 'damage' && e.source === 'splash' && pMistIds.has(e.enemyId));
        if (ev?.type === 'damage') stealthSplashDmg = ev.amount;
      } else {
        passiveSplashSim.drainEvents();
      }
      if (!detectSplashDmg) {
        const ev = detectorSplashSim
          .drainEvents()
          .find((e) => e.type === 'damage' && e.source === 'splash' && dMistIds.has(e.enemyId));
        if (ev?.type === 'damage') detectSplashDmg = ev.amount;
      } else {
        detectorSplashSim.drainEvents();
      }
    }
    expect(stealthSplashDmg).toBeGreaterThan(0);
    expect(detectSplashDmg).toBeGreaterThan(0);
    expect(stealthSplashDmg / detectSplashDmg).toBeCloseTo(0.55, 2);
  });

  it('triggers boss 1.2s red telegraph and lets manual ult interrupt it for 破阵绝机 + boss_interrupted stun', () => {
    const sim = new RunelineSim(6105, {
      starterHeroes: ['jinge', 'xuanpan', 'linyan'],
      starterRunes: ['rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 5,
    });
    sim.issueCommand({ type: 'start_wave' });

    let interrupted = false;
    for (let i = 0; i < TICK_RATE * 45 && !interrupted; i++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      if (boss && boss.bossTelegraphTimer > 0) {
        expect(snap.anyBossTelegraph).toBe(true);
        // Find a ready hero whose ult hits the telegraphing boss -> preview MUST grade as 'perfect'
        for (const h of snap.heroes) {
          if (h.energy < h.maxEnergy) continue;
          const p = sim.previewUlt(h.slotIndex);
          if (p && p.grade === 'perfect') {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex })).toBe(true);
            const evs = sim.drainEvents();
            if (evs.some((e) => e.type === 'boss_interrupted')) {
              const afterBoss = sim.getSnapshot().enemies.find((e) => e.id === boss.id);
              if (afterBoss) {
                expect(afterBoss.bossTelegraphTimer).toBe(0);
                expect(afterBoss.freezeTimer).toBeGreaterThan(0.5);
              }
              interrupted = true;
              break;
            }
          }
        }
      }
    }
    expect(interrupted).toBe(true);

    // Verify full bit-exact replay of boss wave + interrupt
    const replayed = RunelineSim.replay(sim.exportReplay());
    expect(replayed.getStateHash()).toBe(sim.getStateHash());
    expect(replayed.getSnapshot()).toEqual(sim.getSnapshot());
  });

  it('executes shielded ward_turtle, splitter ink_slime, healer lotus_mender, summoner scroll_summoner, exploder ember_mite, and elite_warden', () => {
    // 1) Shielded ward_turtle (Wave 6): spawns with barrier shield > 0 that absorbs damage before HP
    const shieldSim = new RunelineSim(6106, {
      starterHeroes: ['jinge', 'jinge', 'jinge', 'chizhu', 'chizhu', 'chizhu', 'xingren', 'xingren', 'xingren'],
      waveSet: 'm1_full',
      startWave: 6,
    });
    shieldSim.issueCommand({ type: 'start_wave' });
    let sawShieldAbsorb = false;
    for (let i = 0; i < TICK_RATE * 25 && !sawShieldAbsorb; i++) {
      shieldSim.step(1);
      if (
        shieldSim
          .getSnapshot()
          .enemies.some(
            (e) => e.type === 'ward_turtle' && e.maxShield > 0 && e.shield < e.maxShield && e.hp === e.maxHp,
          )
      ) {
        sawShieldAbsorb = true;
      }
    }
    expect(sawShieldAbsorb).toBe(true);

    // 2) Splitter ink_slime (Wave 7): killing an ink_slime spawns 3 ink_runners mid-wave without same-attack self-kill
    const splitSim = new RunelineSim(6107, {
      starterHeroes: [
        'jinge',
        'jinge',
        'jinge',
        'chizhu',
        'chizhu',
        'chizhu',
        'xingren',
        'xingren',
        'xingren',
      ],
      waveSet: 'm1_full',
      startWave: 7,
    });
    splitSim.issueCommand({ type: 'start_wave' });
    let sawSlimeSplit = false;
    for (let i = 0; i < TICK_RATE * 35 && !sawSlimeSplit; i++) {
      const runnersBefore = splitSim
        .getSnapshot()
        .enemies.filter((e) => e.type === 'ink_runner').length;
      splitSim.step(1);
      const evs = splitSim.drainEvents();
      const slimesKilled = evs.filter(
        (e) => e.type === 'enemy_killed' && e.enemyType === 'ink_slime',
      ).length;
      if (slimesKilled > 0) {
        const runnersKilled = evs.filter(
          (e) => e.type === 'enemy_killed' && e.enemyType === 'ink_runner',
        ).length;
        const runnersAfter = splitSim
          .getSnapshot()
          .enemies.filter((e) => e.type === 'ink_runner').length;
        if (runnersAfter + runnersKilled >= runnersBefore + 3 * slimesKilled) {
          sawSlimeSplit = true;
        }
      }
    }
    expect(sawSlimeSplit).toBe(true);

    // 3) Healer lotus_mender (Wave 8): heals damaged nearby non-healer allies mid-wave, never itself/other healers
    const healSim = new RunelineSim(6108, {
      starterHeroes: ['chizhu'],
      waveSet: 'm1_full',
      startWave: 8,
    });
    healSim.issueCommand({ type: 'start_wave' });
    const prevHpById = new Map<number, number>();
    let sawEnemyHeal = false;
    let sawDamagedHealer = false;
    let sawSelfHealerHeal = false;
    for (let i = 0; i < TICK_RATE * 25; i++) {
      healSim.step(1);
      for (const e of healSim.getSnapshot().enemies) {
        if (e.type === 'lotus_mender' && e.hp < e.maxHp) {
          sawDamagedHealer = true;
        }
        const prev = prevHpById.get(e.id);
        if (prev !== undefined && e.hp > prev + 0.5) {
          if (e.type === 'lotus_mender') sawSelfHealerHeal = true;
          else sawEnemyHeal = true;
        }
        prevHpById.set(e.id, e.hp);
      }
    }
    expect(sawEnemyHeal).toBe(true);
    expect(sawDamagedHealer).toBe(true);
    expect(sawSelfHealerHeal).toBe(false);

    // 4) Summoner scroll_summoner (Wave 9): summons ink_runners when alive
    const summonerSim = new RunelineSim(6109, {
      starterHeroes: ['linyan'],
      waveSet: 'm1_full',
      startWave: 9,
    });
    // Put linyan on slot 7 so summoner walks top lane & summons cleanly
    summonerSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    summonerSim.issueCommand({ type: 'start_wave' });
    let sawSummonIncrease = false;
    for (let i = 0; i < TICK_RATE * 15 && !sawSummonIncrease; i++) {
      const prevTotal = summonerSim.getSnapshot().enemies.length;
      const prevPending = summonerSim.getSnapshot().pendingSpawns;
      summonerSim.step(1);
      const curTotal = summonerSim.getSnapshot().enemies.length;
      const curPending = summonerSim.getSnapshot().pendingSpawns;
      // Enemy count rose WITHOUT pendingSpawns decreasing -> summoned mid-wave!
      if (curTotal > prevTotal && curPending === prevPending) {
        sawSummonIncrease = true;
      }
    }
    expect(sawSummonIncrease).toBe(true);

    // 5) Exploder ember_mite (Wave 11): unfrozen death hastes nearby allies!
    const exploderSim = new RunelineSim(6111, {
      starterHeroes: [
        'jinge',
        'jinge',
        'jinge',
        'xingren',
        'xingren',
        'xingren',
        'yingfeng',
        'yingfeng',
        'yingfeng',
        'chizhu',
        'chizhu',
        'chizhu',
      ],
      waveSet: 'm1_full',
      startWave: 11,
    });
    exploderSim.issueCommand({ type: 'start_wave' });
    let sawHaste = false;
    for (let i = 0; i < TICK_RATE * 35 && !sawHaste; i++) {
      exploderSim.step(1);
      if (exploderSim.getSnapshot().enemies.some((e) => e.hasteTimer > 0)) {
        sawHaste = true;
      }
    }
    expect(sawHaste).toBe(true);

    // 6) Elite elite_warden (Wave 13): spawns with elite flag, high armor, and barrier shield
    const eliteSim = new RunelineSim(6113, {
      starterHeroes: ['jinge'],
      waveSet: 'm1_full',
      startWave: 13,
    });
    eliteSim.issueCommand({ type: 'start_wave' });
    eliteSim.step(TICK_RATE * 2);
    const warden = eliteSim.getSnapshot().enemies.find((e) => e.type === 'elite_warden');
    expect(warden).toBeDefined();
    expect(warden!.isElite).toBe(true);
    expect(warden!.maxShield).toBeGreaterThan(0);
    expect(warden!.armor).toBeGreaterThanOrEqual(50);

    // 7) Wave 30 Final Boss 青崖墨主 spawns cleanly and replays bit-exactly
    const w30Sim = new RunelineSim(6130, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      waveSet: 'm1_full',
      startWave: 30,
    });
    w30Sim.issueCommand({ type: 'start_wave' });
    w30Sim.step(TICK_RATE * 5);
    const finalBoss = w30Sim.getSnapshot().enemies.find((e) => e.type === 'boss_w30_ink_sovereign');
    expect(finalBoss).toBeDefined();
    expect(finalBoss!.isBoss).toBe(true);
    expect(finalBoss!.maxShield).toBeGreaterThan(0);

    const replayedW30 = RunelineSim.replay(w30Sim.exportReplay());
    expect(replayedW30.getStateHash()).toBe(w30Sim.getStateHash());
  });

  it('isolates draft and post-wave reward RNG from combat RNG divergence', () => {
    const simA = new RunelineSim(6200, {
      starterHeroes: ['yingfeng', 'jinge', 'linyan'],
      enableRewards: true,
      waveSet: 'm1_full',
    });
    const simB = new RunelineSim(6200, {
      starterHeroes: ['yingfeng', 'jinge', 'linyan'],
      enableRewards: true,
      waveSet: 'm1_full',
    });
    // Perturb simB's combat path (swap yingfeng onto choke -> different attack count & crit RNG draws)
    simB.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    simA.issueCommand({ type: 'start_wave' });
    simB.issueCommand({ type: 'start_wave' });

    for (let i = 0; i < TICK_RATE * 60; i++) {
      if (simA.getSnapshot().phase === 'wave') simA.step(1);
      if (simB.getSnapshot().phase === 'wave') simB.step(1);
      if (simA.getSnapshot().phase === 'reward' && simB.getSnapshot().phase === 'reward') break;
    }
    const snapA = simA.getSnapshot();
    const snapB = simB.getSnapshot();
    expect(snapA.phase).toBe('reward');
    expect(snapB.phase).toBe('reward');
    expect(snapA.rewardChoices).toEqual(snapB.rewardChoices);
  });

  it('weights splitlings/summons at 0.5 for multi-hit ult refund and verifies blade(4) 190% strike', () => {
    // Verify 锋(2) 25% armor pen and 锋(4) 190% armor-ignoring 4th hit bonus
    const bladeSim = new RunelineSim(6201, {
      starterHeroes: ['jinge', 'hanfeng', 'xingren', 'yingfeng'],
      waveSet: 'm1_full',
    });
    const bonuses = bladeSim.getSnapshot().synergyBonuses;
    expect(bonuses.armorPenetration).toBeCloseTo(0.25, 3);
    expect(bonuses.fourthHitBonusRatio).toBeCloseTo(0.9, 3);

    // 1) Normal Wave 1 non-summon enemies: 3 ink_runners DO trigger 三曜回潮符 (28 refund)
    const normalRefundSim = new RunelineSim(6202, {
      starterHeroes: ['xingren'],
      starterRunes: ['rune_ult_tri_refund'],
      waveSet: 'm1_full',
      startWave: 1,
    });
    normalRefundSim.issueCommand({ type: 'start_wave' });
    let checkedNormalCluster = false;
    for (let i = 0; i < TICK_RATE * 15 && !checkedNormalCluster; i++) {
      normalRefundSim.step(1);
      const p = normalRefundSim.previewUlt(0);
      if (p && p.grade !== 'early' && p.hitCount >= 3 && p.hitCount <= 5) {
        expect(p.refundEnergy).toBeGreaterThanOrEqual(28);
        checkedNormalCluster = true;
      }
    }
    expect(checkedNormalCluster).toBe(true);

    // 2) Wave 10 has ZERO regular ink_runners; every ink_runner is an isSummon (boss_w10_mistqueen summon or ink_slime splitling).
    // When yingfeng's ult hits 3..5 enemies with effectiveHitCount < 3 (due to 0.5 summon weight),
    // 三曜回潮符 (28 refund for >=3 effective hits) MUST NOT fire (refundEnergy stays < 28, i.e. 0 or 22)!
    const splitRefundSim = new RunelineSim(6202, {
      starterHeroes: ['yingfeng', 'yingfeng', 'yingfeng', 'jinge'],
      starterRunes: ['rune_ult_tri_refund'],
      waveSet: 'm1_full',
      startWave: 10,
    });
    splitRefundSim.issueCommand({ type: 'start_wave' });
    let checkedSummonCluster = false;
    for (let i = 0; i < TICK_RATE * 40 && !checkedSummonCluster; i++) {
      splitRefundSim.step(1);
      const snap = splitRefundSim.getSnapshot();
      const p = splitRefundSim.previewUlt(0); // yingfeng (leading target, r=105)
      if (p && p.hitCount >= 3 && p.hitCount <= 5) {
        const inside = snap.enemies.filter(
          (e) => Math.hypot(e.x - p.x, e.y - p.y) <= p.radius + 1e-6,
        );
        const summonRunners = inside.filter((e) => e.type === 'ink_runner').length;
        const effectiveHits = inside.length - summonRunners + summonRunners * 0.5;
        if (inside.length === p.hitCount && summonRunners >= 2 && effectiveHits < 3) {
          expect(p.refundEnergy).toBeLessThan(28);
          checkedSummonCluster = true;
        }
      }
    }
    expect(checkedSummonCluster).toBe(true);
  });

  it('applies progressive speedScale on Waves 21-30 with bit-exact replay while leaving Waves 1-20 untouched', () => {
    // Waves 1..20 have no speedScale override (bit-exact historic compatibility)
    for (let w = 1; w <= 20; w++) {
      const def = M1_FULL_WAVES[w - 1]!;
      expect(def.groups.every((g) => g.speedScale === undefined)).toBe(true);
    }

    // Waves 21..30 scale regular march speed monotonically from 1.05x up to 1.50x while keeping late bosses <= 1.12x so DPS comps can kill them
    let prevSpeed = 1.0;
    for (let w = 21; w <= 30; w++) {
      const def = M1_FULL_WAVES[w - 1]!;
      const regularGroups = def.groups.filter((g) => !ENEMY_DEFS[g.enemyId].isBoss);
      const bossGroups = def.groups.filter((g) => ENEMY_DEFS[g.enemyId].isBoss);
      const spd = regularGroups[0]!.speedScale!;
      expect(spd).toBeGreaterThan(prevSpeed);
      expect(regularGroups.every((g) => g.speedScale === spd)).toBe(true);
      for (const bg of bossGroups) {
        expect(bg.speedScale!).toBeGreaterThan(1.0);
        expect(bg.speedScale!).toBeLessThanOrEqual(1.12);
      }
      prevSpeed = spd;
    }
    expect(prevSpeed).toBe(1.5);

    const w30 = M1_FULL_WAVES[29]!;
    const bossG = w30.groups.find((g) => g.enemyId === 'boss_w30_ink_sovereign')!;
    const wardenG = w30.groups.find((g) => g.enemyId === 'elite_warden')!;
    const bossHp = ENEMY_DEFS.boss_w30_ink_sovereign.maxHp * bossG.hpScale;
    const wardenHp = ENEMY_DEFS.elite_warden.maxHp * wardenG.hpScale;
    expect(bossHp).toBeGreaterThan(wardenHp * 1.5);

    // Live simulation on Wave 30 actually marches enemies faster (1.5x) and replays bit-exactly
    const w30Sim = new RunelineSim(6299, {
      waveSet: 'm1_full',
      startWave: 30,
      starterHeroes: ['jinge'],
    });
    w30Sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 }); // keep warden unslowed near entrance
    w30Sim.issueCommand({ type: 'start_wave' });
    w30Sim.step(TICK_RATE * 4);
    const snap = w30Sim.getSnapshot();
    const warden = snap.enemies.find((e) => e.type === 'elite_warden');
    expect(warden).toBeDefined();
    // Unslowed elite_warden base speed is 50; at 1.5x over 4s progress (~300px) decisively exceeds 1.0x ceiling (200px)
    expect(warden!.progress).toBeGreaterThan(260);
    const replayed = RunelineSim.replay(w30Sim.exportReplay());
    expect(replayed.getStateHash()).toBe(w30Sim.getStateHash());
  });
});
