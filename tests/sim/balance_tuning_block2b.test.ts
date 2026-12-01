import { describe, expect, it } from 'vitest';
import { HERO_DEFS, RunelineSim, TICK_RATE } from '../../src/sim';

describe('Block 2B Balance Tuning — Ascension Control Discipline, Setup Shield Melt, Boss Threshold & Star(6)', () => {
  it('blocks control->control resonance exemption on Ascension Bosses while preserving setup->burst Boss combo exemption', () => {
    const sim = new RunelineSim(8201, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'jinge', 'jinge', 'linyan', 'shuangxing', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 7 });
    sim.issueCommand({ type: 'start_wave' });

    let verified = false;
    for (let t = 0; t < TICK_RATE * 60 && !verified; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const ly = snap.slots[5];
      const sx = snap.slots[6];
      const xr = snap.slots[7];
      if (
        boss &&
        snap.enemies.length === 1 &&
        !snap.anyBossTelegraph &&
        boss.dangerRatio >= 0.42 &&
        ly &&
        sx &&
        xr &&
        ly.energy >= ly.maxEnergy &&
        sx.energy >= sx.maxEnergy &&
        xr.energy >= xr.maxEnergy
      ) {
        // 1) linyan opens 3s Ascension resonance window + plants ultSetupTimer on lone Boss
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);

        // 2) shuangxing (isControlUlt) MUST hit 灵脉冲突 even though Boss has ultSetupTimer!
        const sxPre = sim.previewUlt(6)!;
        expect(sxPre.hitCount).toBe(1);
        expect(sxPre.ultConflict).toBe(true);
        expect(sxPre.label).toBe('灵脉冲突');

        // 3) xingren (non-control burst payoff) MUST still earn Ascension Boss combo exemption & 'perfect'!
        const xrPre = sim.previewUlt(7)!;
        expect(xrPre.hitCount).toBe(1);
        expect(xrPre.ultConflict).toBeUndefined();
        expect(xrPre.grade).toBe('perfect');

        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
        const replayed = RunelineSim.replay(sim.exportReplay());
        expect(replayed.getStateHash()).toBe(sim.getStateHash());
        verified = true;
      }
    }
    expect(verified).toBe(true);
  });

  it('verifies 盾(4/6) trimmed shieldedTeamDamageMult (1.05/1.15) and 星(6) +35% perfect / +10% good ult scaling', () => {
    const d4 = new RunelineSim(8202, {
      waveSet: 'm0',
      starterHeroes: ['jinge'],
      bonusTagCounts: { 盾: 3 },
    });
    const d6 = new RunelineSim(8202, {
      waveSet: 'm0',
      starterHeroes: ['jinge'],
      bonusTagCounts: { 盾: 5 },
    });
    expect(d4.getSnapshot().synergyBonuses.shieldedTeamDamageMult).toBeCloseTo(1.05, 4);
    expect(d6.getSnapshot().synergyBonuses.shieldedTeamDamageMult).toBeCloseTo(1.15, 4);

    const s6 = new RunelineSim(8202, {
      waveSet: 'm0',
      starterHeroes: ['xingren'],
      bonusTagCounts: { 星: 5 },
    });
    expect(s6.getSnapshot().synergyBonuses.ultDamageMult).toBeCloseTo(1.35, 4);
  });

  it('applies setup-gated 焰(6) 1.75x burn shield melt and 锋(4) 1.6x 4th-hit shield shatter (excluding xingren 3rd arrow)', () => {
    // 1) Directly isolate burnShieldMult via (shieldDrop / burnEventAmount):
    //    burnEventAccum reports pre-shieldFactor finalDamage, while enemy.shield drops by finalDamage * burnShieldMult!
    const measureExactBurnShieldFactor = (withSetupMark: boolean): number => {
      const sim = new RunelineSim(8203, {
        difficulty: 'abyss_seal',
        waveSet: 'm1_full',
        startWave: 20,
        enableDraft: false,
        starterHeroes: ['chizhu', 'linyan'],
        bonusTagCounts: { 焰: 5 }, // chizhu(焰) + 5 = 焰(6)
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // center highland covers mid-lane
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // keep linyan out of basic range
      sim.issueCommand({ type: 'start_wave' });

      let marked = !withSetupMark;
      let trackingId = -1;
      let windowShieldDrop = 0;
      let windowClean = false;
      for (let t = 0; t < TICK_RATE * 45; t++) {
        const pre = sim.getSnapshot();
        const shieldedPre = pre.enemies.find((e) => e.shield > 400 && e.burnTimer > 0);
        if (!marked && shieldedPre && pre.slots[7]!.energy >= 100 && shieldedPre.dangerRatio >= 0.42) {
          const p = sim.previewUlt(7);
          if (p && p.grade !== 'early') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 7 });
            sim.drainEvents();
            marked = true;
            trackingId = -1;
            windowClean = false;
            continue;
          }
        }
        if (marked && trackingId < 0) {
          const cand = pre.enemies.find(
            (e) => e.shield > 120 && e.burnTimer > 0 && (!withSetupMark || (e.ultSetupTimer ?? 0) > 1.0),
          );
          if (cand) {
            trackingId = cand.id;
            windowShieldDrop = 0;
            windowClean = false;
          }
        }
        const before = trackingId >= 0 ? pre.enemies.find((e) => e.id === trackingId) : undefined;
        sim.step(1);
        const evs = sim.drainEvents();
        if (!before || !marked) continue;
        const after = sim.getSnapshot().enemies.find((e) => e.id === trackingId);
        if (!after || after.shield <= 0 || (withSetupMark && (before.ultSetupTimer ?? 0) <= 0)) {
          trackingId = -1;
          windowClean = false;
          continue;
        }
        const nonBurnDmg = evs.some((e) => e.type === 'damage' && e.enemyId === trackingId && e.source !== 'burn');
        const burnEv = evs.find((e) => e.type === 'damage' && e.enemyId === trackingId && e.source === 'burn');
        if (nonBurnDmg) {
          windowShieldDrop = 0;
          windowClean = false;
        } else {
          windowShieldDrop += before.shield - after.shield;
          if (burnEv && burnEv.type === 'damage') {
            if (windowClean && burnEv.amount > 0.5) {
              return windowShieldDrop / burnEv.amount;
            }
            // Align to exact start of next burn flush window
            windowShieldDrop = 0;
            windowClean = true;
          }
        }
      }
      return 0;
    };

    expect(measureExactBurnShieldFactor(false)).toBeCloseTo(1.0, 2);
    expect(measureExactBurnShieldFactor(true)).toBeCloseTo(1.75, 2);

    // 2) Verify 锋(4) 4th-hit 1.6x shield shatter on marked vs unmarked target AND xingren's 3rd arrow (isStarArrow) stays 1.0x!
    const measureXingrenShieldFactors = (
      withSetupMark: boolean,
    ): { thirdArrowFactor: number; fourthHitFactor: number } => {
      const sim = new RunelineSim(8206, {
        waveSet: 'm1_full',
        startWave: 20,
        enableDraft: false,
        starterHeroes: ['xingren', 'linyan'],
        bonusTagCounts: { 锋: 3 }, // xingren(锋) + 3 = 锋(4)
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // center highland covers mid-lane
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // keep linyan out of basic range
      sim.issueCommand({ type: 'start_wave' });

      let marked = !withSetupMark;
      let basicHits = 0;
      let thirdArrowFactor = 0;
      let fourthHitFactor = 0;
      for (let t = 0; t < TICK_RATE * 35 && (!thirdArrowFactor || !fourthHitFactor); t++) {
        const pre = sim.getSnapshot();
        const shieldedPre = pre.enemies.find((e) => e.shield > 300);
        if (!marked && shieldedPre && pre.slots[7]!.energy >= 100 && shieldedPre.dangerRatio >= 0.42) {
          const p = sim.previewUlt(7);
          if (p && p.grade !== 'early') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 7 });
            sim.drainEvents();
            marked = true;
            continue;
          }
        }
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        const evs = sim.drainEvents();
        const hit = evs.find((e) => e.type === 'damage' && e.heroId === 'xingren' && e.source === 'basic');
        if (hit && hit.type === 'damage') {
          basicHits += 1;
          const before = preById.get(hit.enemyId);
          const after = sim.getSnapshot().enemies.find((e) => e.id === hit.enemyId);
          if (
            marked &&
            before &&
            after &&
            before.shield > 300 &&
            (!withSetupMark || (before.ultSetupTimer ?? 0) > 0) &&
            before.shield > after.shield
          ) {
            const factor = (before.shield - after.shield) / hit.amount;
            if (basicHits % 3 === 0 && basicHits % 4 !== 0 && !thirdArrowFactor) {
              thirdArrowFactor = factor;
            } else if (basicHits % 4 === 0 && !fourthHitFactor) {
              fourthHitFactor = factor;
            }
          }
        }
      }
      return { thirdArrowFactor, fourthHitFactor };
    };

    const unmarkedFactors = measureXingrenShieldFactors(false);
    const markedFactors = measureXingrenShieldFactors(true);
    expect(unmarkedFactors.thirdArrowFactor).toBeCloseTo(1.0, 2);
    expect(unmarkedFactors.fourthHitFactor).toBeCloseTo(1.0, 2);
    expect(markedFactors.thirdArrowFactor).toBeCloseTo(1.0, 2); // 3rd arrow isStarArrow MUST NOT steal 锋(4) 1.6x!
    expect(markedFactors.fourthHitFactor).toBeCloseTo(1.6, 2);
  });

  it('keeps 星(4) ultDamageMult at 1.0x, grants 星(6) +35% perfect / +10% good, and aligns shuangzhu ultDesc + 锋(6) cleave', () => {
    // 1) Verify metadata alignment
    expect(HERO_DEFS.shuangzhu.ultDesc).toContain('30%减速');

    // 2) Verify 星(4) keeps 1.0x and 星(6) grants +35% on 'perfect' and +10% on 'good'
    const measureXingrenUlt = (bonusStar: number, targetGrade: 'good' | 'perfect'): number => {
      const sim = new RunelineSim(8204, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge', 'jinge', 'jinge', 'linyan', 'xingren'],
        bonusTagCounts: bonusStar > 0 ? { 星: bonusStar } : undefined,
        starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 50; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        const xr = snap.slots[6]!;
        if (boss && snap.enemies.length === 1 && !snap.anyBossTelegraph && xr.energy >= xr.maxEnergy) {
          if (targetGrade === 'good' && boss.dangerRatio >= 0.46 && boss.dangerRatio < 0.72) {
            const p = sim.previewUlt(6)!;
            if (p.grade === 'good') {
              expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
              const dmgEv = sim.drainEvents().find((e) => e.type === 'damage' && e.heroId === 'xingren' && e.source === 'ult');
              return dmgEv && dmgEv.type === 'damage' ? dmgEv.amount : 0;
            }
          } else if (targetGrade === 'perfect' && snap.slots[5]!.energy >= 100 && boss.dangerRatio >= 0.42) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
            sim.drainEvents();
            const p = sim.previewUlt(6)!;
            expect(p.grade).toBe('perfect');
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
            const dmgEv = sim.drainEvents().find((e) => e.type === 'damage' && e.heroId === 'xingren' && e.source === 'ult');
            return dmgEv && dmgEv.type === 'damage' ? dmgEv.amount : 0;
          }
        }
      }
      return 0;
    };

    const goodBase = measureXingrenUlt(0, 'good');
    const goodStar4 = measureXingrenUlt(3, 'good'); // xingren(星) + 3 = 星(4)
    const goodStar6 = measureXingrenUlt(5, 'good'); // xingren(星) + 5 = 星(6)
    expect(goodBase).toBeGreaterThan(0);
    expect(goodStar4 / goodBase).toBeCloseTo(1.0, 2);
    expect(goodStar6 / goodBase).toBeCloseTo(1.1, 2);

    const perfBase = measureXingrenUlt(0, 'perfect');
    const perfStar4 = measureXingrenUlt(3, 'perfect');
    const perfStar6 = measureXingrenUlt(5, 'perfect');
    expect(perfBase).toBeGreaterThan(0);
    expect(perfStar4 / perfBase).toBeCloseTo(1.0, 2);
    expect(perfStar6 / perfBase).toBeCloseTo(1.35, 2);

    // 3) Verify 锋(6) critCleaveRatio === 0.30
    const blade6 = new RunelineSim(8205, {
      waveSet: 'm0',
      starterHeroes: ['jinge'],
      bonusTagCounts: { 锋: 5 },
    });
    expect(blade6.getSnapshot().synergyBonuses.critCleaveRatio).toBeCloseTo(0.3, 4);
  });
});
