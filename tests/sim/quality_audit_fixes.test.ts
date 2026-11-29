import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  M1_FULL_WAVES,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  type HeroId,
} from '../../src/sim';

describe('4-Axis Quality Audit Reproduction & Regression Suite', () => {
  it('Axis 1: prevents weaker 1★ burn from extending 3★ burn DPS mid-burn or inheriting stale DPS after expiry', () => {
    const sim = new RunelineSim(4101, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: [
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'chizhu',
        'luodun',
      ],
      starterRunes: ['rune_wave_charge'],
    });
    // Move 1★ luodun (slot 1) onto Spring slot 2 so it charges fast enough to overlap 3★ chizhu's ult burn
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 2 })).toBe(true);
    expect(sim.getSnapshot().slots[0]?.id).toBe('chizhu');
    expect(sim.getSnapshot().slots[0]?.star).toBe(3);
    expect(sim.getSnapshot().slots[2]?.id).toBe('luodun');
    expect(sim.getSnapshot().slots[2]?.star).toBe(1);

    sim.issueCommand({ type: 'start_wave' });
    // Wait until Wave 5 Boss spawns AND both 3★ chizhu and 1★ luodun are ready
    let chizhuCast = false;
    for (let t = 0; t < TICK_RATE * 30 && !chizhuCast; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const cz = snap.slots[0];
      const ld = snap.slots[2];
      if (boss && cz && cz.energy >= cz.maxEnergy && ld && ld.energy >= ld.maxEnergy) {
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        sim.step(Math.ceil(TICK_RATE * 0.3));
        sim.drainEvents();
        chizhuCast = true;
      }
    }
    expect(chizhuCast).toBe(true);

    // Boss now has 3★ chizhu ult burn (42.9 DPS)
    const bossAfterCz = sim.getSnapshot().enemies.find((e) => e.isBoss)!;
    expect(bossAfterCz.burnDps).toBeCloseTo(42.9, 1);

    // Wait until <= 0.6s left on 3★ burn, then cast 1★ luodun ult (26.0 DPS)
    let luodunCast = false;
    for (let t = 0; t < TICK_RATE * 5 && !luodunCast; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      if (boss && boss.burnTimer > 0.1 && boss.burnTimer <= 0.6) {
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        luodunCast = true;
      }
    }
    expect(luodunCast).toBe(true);

    // Advance 0.8s so 3★ burn layer MUST expire; remaining burn MUST step down to 1★ 26.0 DPS (NOT stay 42.9!)
    sim.step(Math.ceil(TICK_RATE * 0.8));
    sim.drainEvents();
    const bossMid = sim.getSnapshot().enemies.find((e) => e.isBoss);
    expect(bossMid).toBeDefined();
    expect(bossMid!.burnTimer).toBeGreaterThan(0.5);
    expect(bossMid!.burnDps).toBeCloseTo(26.0, 1);
  });

  it('Axis 2a: ensures every campaign and endless Boss maxHp strictly exceeds every non-boss enemy in the same wave', () => {
    const bossWaves = [
      M1_FULL_WAVES[4]!,
      M1_FULL_WAVES[9]!,
      M1_FULL_WAVES[14]!,
      M1_FULL_WAVES[19]!,
      M1_FULL_WAVES[24]!,
      M1_FULL_WAVES[29]!,
      generateEndlessWave(35),
      generateEndlessWave(40),
      generateEndlessWave(45),
    ];

    for (const wave of bossWaves) {
      let bossHp = 0;
      let maxNonBossHp = 0;
      for (const g of wave.groups) {
        const def = ENEMY_DEFS[g.enemyId];
        const hp = Math.round(def.maxHp * g.hpScale);
        if (def.isBoss) {
          bossHp = Math.max(bossHp, hp);
        } else {
          maxNonBossHp = Math.max(maxNonBossHp, hp);
        }
      }
      expect(
        bossHp,
        `Wave ${wave.wave} Boss HP (${bossHp}) must exceed max mob HP (${maxNonBossHp})`,
      ).toBeGreaterThan(maxNonBossHp);
    }
  });

  it('Axis 2b: prevents 影(6) and 绝命断煞符 from instant-executing Bosses on a single basic attack', () => {
    const checkNoBossExecute = (
      opts: { bonusTagCounts?: { 影: number }; starterRunes?: readonly ('rune_execute_seal' | 'rune_rapid_brush')[] },
      heroes: readonly HeroId[],
    ) => {
      const sim = new RunelineSim(4202, {
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: heroes,
        ...opts,
      });
      sim.issueCommand({ type: 'start_wave' });
      let bossId = -1;
      let bossKilled = false;
      let maxBasicHitOnBoss = 0;
      let prevBossHp = 0;
      let hpBeforeKill = 0;
      for (let t = 0; t < TICK_RATE * 65; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        if (boss) {
          if (bossId === -1) bossId = boss.id;
          prevBossHp = boss.hp;
        }
        const evs = sim.drainEvents();
        for (const ev of evs) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.enemyId === bossId) {
            if (ev.amount > maxBasicHitOnBoss) maxBasicHitOnBoss = ev.amount;
          }
          if (ev.type === 'enemy_killed' && ev.enemyId === bossId) {
            bossKilled = true;
            hpBeforeKill = prevBossHp;
          }
        }
        if (snap.phase !== 'wave') break;
      }
      expect(bossId).toBeGreaterThan(0);
      expect(bossKilled).toBe(true);
      // 1★ basic hit on Wave 5 boss (maxHp 1400) must NOT deal instant 18% (~252) / 7% (~98+) execute burst
      expect(maxBasicHitOnBoss).toBeLessThan(90);
      expect(hpBeforeKill).toBeLessThan(90);
    };

    checkNoBossExecute(
      { bonusTagCounts: { 影: 6 }, starterRunes: ['rune_rapid_brush'] },
      ['yingfeng', 'chizhu', 'linyan', 'luodun', 'xuanpan', 'moyu'],
    );
    checkNoBossExecute(
      { starterRunes: ['rune_execute_seal', 'rune_rapid_brush'] },
      ['yingfeng', 'chizhu', 'linyan', 'luodun', 'xuanpan', 'moyu', 'jinge'],
    );
  });

  it('Axis 3: rejects entrance basic-debuff perfect ults and weights summons at 0.5 in selectClusterUltTarget', () => {
    // 3a: Basic-attack debuffs (xuanpan armorBreak / moyu vuln) near entrance (dangerRatio < 0.32) must NOT grant 破阵绝机
    const sim = new RunelineSim(4303, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['xuanpan', 'moyu', 'chizhu'],
      starterRunes: ['rune_wave_charge'],
    });
    sim.issueCommand({ type: 'start_wave' });

    let checkedEntrancePreview = false;
    for (let t = 0; t < TICK_RATE * 15 && !checkedEntrancePreview; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const debuffedAtEntrance = snap.enemies.filter(
        (e) => e.dangerRatio < 0.32 && (e.armorBreakTimer > 0 || e.vulnTimer > 0),
      );
      if (debuffedAtEntrance.length >= 2) {
        const preview = sim.previewUlt(2); // chizhu cluster ult
        if (preview && preview.maxDangerRatio < 0.32 && preview.hitCount >= 3) {
          expect(preview.grade).not.toBe('perfect');
          checkedEntrancePreview = true;
        }
      }
    }
    expect(checkedEntrancePreview).toBe(true);

    // 3b: selectClusterUltTarget must weight summons at 0.5 consistently with evaluateUltArea
    const sumSim = new RunelineSim(4304, {
      waveSet: 'm1_full',
      startWave: 9, // scroll_summoner wave
      starterHeroes: ['chizhu'],
    });
    sumSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 }); // keep chizhu far back so summons accumulate cleanly
    sumSim.issueCommand({ type: 'start_wave' });

    // Wave 9 regular ink_runner has maxHp ~183 (hpScale 3.26), while scroll_summoner spawns summons at 0.45x (~89 HP)
    const isWave9Summon = (e: { type: string; maxHp: number }) => e.type === 'ink_runner' && e.maxHp < 130;

    let verifiedWeightedDiff = false;
    for (let t = 0; t < TICK_RATE * 35 && !verifiedWeightedDiff; t++) {
      sumSim.step(1);
      sumSim.drainEvents();
      const snap = sumSim.getSnapshot();
      const alive = snap.enemies;
      if (alive.length < 8 || !alive.some(isWave9Summon)) continue;

      const preview = sumSim.previewUlt(7);
      if (!preview) continue;
      const rSq = preview.radius * preview.radius;
      const pickBest = (summonWeight: number) => {
        let best = alive[0]!;
        let bestScore = -1;
        let bestProg = -1;
        const stride = alive.length > 64 ? Math.ceil(alive.length / 64) : 1;
        for (let i = 0; i < alive.length; i += stride) {
          const cand = alive[i]!;
          let score = 0;
          let prog = 0;
          for (let j = 0; j < alive.length; j++) {
            const o = alive[j]!;
            const dx = cand.x - o.x;
            const dy = cand.y - o.y;
            if (dx * dx + dy * dy <= rSq) {
              const w = isWave9Summon(o) ? summonWeight : 1.0;
              score += w;
              prog += o.progress * w;
            }
          }
          if (
            score > bestScore + 1e-9 ||
            (Math.abs(score - bestScore) <= 1e-9 && prog > bestProg + 1e-9) ||
            (Math.abs(score - bestScore) <= 1e-9 &&
              Math.abs(prog - bestProg) <= 1e-9 &&
              (cand.progress > best.progress || (cand.progress === best.progress && cand.id < best.id)))
          ) {
            best = cand;
            bestScore = score;
            bestProg = prog;
          }
        }
        return best;
      };

      const weightedBest = pickBest(0.5);
      const unweightedBest = pickBest(1.0);
      if (weightedBest.id !== unweightedBest.id) {
        expect(preview.x).toBeCloseTo(weightedBest.x, 4);
        expect(preview.y).toBeCloseTo(weightedBest.y, 4);
        verifiedWeightedDiff = true;
      }
    }
    expect(verifiedWeightedDiff).toBe(true);
  });

  it('Axis 4: keeps 焰(4) mass-kill chain explosions under 300 events/tick and exposes lightweight getPhase()', () => {
    const sim = new RunelineSim(4404, {
      waveSet: 'stress_400',
      starterHeroes: ['chizhu', 'yanzhui', 'luodun', 'jinsha', 'linyan', 'xingren', 'bingzhang', 'moyu'],
      starterRunes: ['rune_burn_spread', 'rune_cinder_oil', 'rune_ink_weight', 'rune_rapid_brush'],
    });
    expect(sim.getPhase()).toBe('prep');
    sim.issueCommand({ type: 'start_wave' });
    expect(sim.getPhase()).toBe('wave');

    let maxEventsInTick = 0;
    let maxTickMs = 0;
    let totalTickMs = 0;
    let tickCount = 0;
    for (let t = 0; t < TICK_RATE * 6; t++) {
      const t0 = performance.now();
      sim.step(1);
      const dt = performance.now() - t0;
      totalTickMs += dt;
      tickCount += 1;
      const evs = sim.drainEvents();
      if (evs.length > maxEventsInTick) maxEventsInTick = evs.length;
      if (dt > maxTickMs) maxTickMs = dt;
      if (t % 20 === 0 && t > TICK_RATE * 2) {
        for (let s = 0; s < 4; s++) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: s });
        }
      }
      if (sim.getPhase() !== 'wave') break;
    }

    const avgTickMs = tickCount > 0 ? totalTickMs / tickCount : 0;
    expect(maxEventsInTick).toBeLessThan(300);
    expect(avgTickMs).toBeLessThan(3.0);
    expect(maxTickMs).toBeLessThan(25.0);
  });
});
