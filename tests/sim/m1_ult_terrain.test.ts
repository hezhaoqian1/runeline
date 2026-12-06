import { describe, expect, it } from 'vitest';
import {
  getHeroTerrainFit,
  HERO_DEFS,
  M0_WAVES,
  RunelineSim,
  TICK_RATE,
  type SimSnapshot,
} from '../../src/sim';

function runCampaignPolicy(
  seed: number,
  policy: 'no_ult' | 'spam_ult' | 'smart_ult',
  layoutSwaps: readonly [number, number][] = [],
): {
  snap: SimSnapshot;
  wavesStarted: number;
  ultsPerWave: number;
} {
  const sim = new RunelineSim(seed);
  for (const [fromSlot, toSlot] of layoutSwaps) {
    sim.issueCommand({ type: 'swap_slot', fromSlot, toSlot });
  }

  let wavesStarted = 0;
  let lastSmartTick = -9999;

  for (let w = 1; w <= M0_WAVES.length; w++) {
    if (sim.getSnapshot().phase !== 'prep') break;
    sim.issueCommand({ type: 'start_wave' });
    wavesStarted += 1;

    for (let t = 0; t < TICK_RATE * 150; t++) {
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
        const leadingDanger = snap.enemies.reduce((m, e) => Math.max(m, e.dangerRatio), 0);
        const emergency = leadingDanger >= 0.72;
        if (!emergency && snap.tick - lastSmartTick < TICK_RATE * 0.25) continue;

        const ordered = [...snap.heroes].sort((a, b) => {
          const rank = (id: string) => (id === 'linyan' ? 0 : id === 'chizhu' ? 1 : 2);
          return rank(a.id) - rank(b.id);
        });
        for (const h of ordered) {
          if (h.energy < h.maxEnergy) continue;
          const preview = sim.previewUlt(h.slotIndex);
          if (!preview) continue;
          if (preview.grade === 'perfect' || (emergency && preview.grade !== 'early')) {
            if (sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex })) {
              lastSmartTick = snap.tick;
              break;
            }
          }
        }
      }
    }
  }

  const snap = sim.getSnapshot();
  return {
    snap,
    wavesStarted,
    ultsPerWave: wavesStarted > 0 ? snap.stats.ultCasts / wavesStarted : 0,
  };
}

describe('M1-2b: Manual ult precision judgment (绝机/散阵), overcharge buffer, and 3-terrain mastery', () => {
  it('grades early isolated casts as 过早散阵 (0.45x) and combo/choke/clutch casts as 破阵绝机 (1.5x + 22 energy)', () => {
    let sawEarly = false;
    let earlyDmg = 0;
    let earlyRefund = -1;
    let sawPerfect = false;
    let perfectDmg = 0;
    let perfectRefund = -1;

    // Early cast test: Jinge casts into an early isolated enemy before choke/combo
    const simEarly = new RunelineSim(8103, { starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    simEarly.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 60 && !sawEarly; i++) {
      simEarly.step(1);
      simEarly.drainEvents();
      const jinge = simEarly.getSnapshot().slots[0];
      if (jinge && jinge.energy >= jinge.maxEnergy) {
        const preview = simEarly.previewUlt(0);
        if (preview && preview.grade === 'early') {
          expect(preview.damageMult).toBeCloseTo(0.45, 5);
          expect(preview.label).toBe('过早散阵');
          expect(simEarly.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          const evs = simEarly.drainEvents();
          const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'jinge');
          const dmg = evs.find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
          expect(imp?.type === 'ult_impact' ? imp.timingGrade : '').toBe('early');
          earlyRefund = imp?.type === 'ult_impact' ? imp.energyRefund : -1;
          earlyDmg = dmg?.type === 'damage' ? dmg.amount : 0;
          sawEarly = true;
        }
      }
    }

    // Perfect cast test: move Jinge to slot 5 (spring) so enemies advance cleanly into clutch/armored danger >= 0.48
    const simPerf = new RunelineSim(8103, { starterHeroes: ['jinge'] });
    simPerf.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    simPerf.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 90 && !sawPerfect; i++) {
      simPerf.step(1);
      simPerf.drainEvents();
      const jinge = simPerf.getSnapshot().slots[5];
      if (jinge && jinge.energy >= jinge.maxEnergy) {
        const preview = simPerf.previewUlt(5);
        if (preview && preview.grade === 'perfect') {
          expect(preview.damageMult).toBeCloseTo(1.5, 5);
          expect(preview.refundEnergy).toBe(22);
          expect(preview.label).toBe('破阵绝机');
          expect(simPerf.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
          const evs = simPerf.drainEvents();
          const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'jinge');
          const dmg = evs.find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
          expect(imp?.type === 'ult_impact' ? imp.timingGrade : '').toBe('perfect');
          perfectRefund = imp?.type === 'ult_impact' ? imp.energyRefund : -1;
          perfectDmg = dmg?.type === 'damage' ? dmg.amount : 0;
          sawPerfect = true;
        }
      }
    }

    expect(sawEarly).toBe(true);
    expect(sawPerfect).toBe(true);
    expect(earlyRefund).toBe(0);
    expect(perfectRefund).toBe(22);
    expect(perfectDmg / earlyDmg).toBeCloseTo(1.5 / 0.45, 2);
  });

  it('buffers overcharge energy up to 140 while holding a ready ult and preserves remainder on non-early cast (forfeiting on early cast)', () => {
    const sim = new RunelineSim(8105, { starterHeroes: ['jinge'] });
    sim.issueCommand({ type: 'start_wave' });

    let reachedNonEarlyOvercharge = false;
    for (let i = 0; i < TICK_RATE * 55; i++) {
      sim.step(1);
      const jinge = sim.getSnapshot().slots[0]!;
      const preview = sim.previewUlt(0);
      if (jinge.energy >= 120 && preview && preview.grade !== 'early') {
        expect(jinge.maxOvercharge).toBe(140);
        expect(jinge.energy).toBeLessThanOrEqual(140);
        reachedNonEarlyOvercharge = true;
        break;
      }
    }
    expect(reachedNonEarlyOvercharge).toBe(true);

    const beforeCast = sim.getSnapshot().slots[0]!.energy;
    const preview = sim.previewUlt(0)!;
    expect(preview.grade).not.toBe('early');
    expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
    const afterCast = sim.getSnapshot().slots[0]!.energy;
    expect(afterCast).toBeGreaterThanOrEqual(beforeCast - 100 + preview.refundEnergy - 0.01);

    // Conversely, slamming an overcharged ult into an early (过早散阵) window forfeits stored overcharge
    const earlySim = new RunelineSim(8105, { starterHeroes: ['jinge'] });
    earlySim.issueCommand({ type: 'start_wave' });
    let hitEarlyOvercharge = false;
    for (let i = 0; i < TICK_RATE * 45; i++) {
      earlySim.step(1);
      const jinge = earlySim.getSnapshot().slots[0]!;
      const earlyPreview = earlySim.previewUlt(0);
      if (jinge.energy >= 120 && earlyPreview && earlyPreview.grade === 'early') {
        expect(earlySim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        expect(earlySim.getSnapshot().slots[0]!.energy).toBe(0);
        hitEarlyOvercharge = true;
        break;
      }
    }
    expect(hitEarlyOvercharge).toBe(true);
  });

  it('proves smart ult timing (破阵绝机) wins cleanly while mindless spam and zero-ult both lose', () => {
    const noUlt = runCampaignPolicy(20261128, 'no_ult');
    const spamUlt = runCampaignPolicy(20261128, 'spam_ult');
    const smartUlt = runCampaignPolicy(20261128, 'smart_ult');

    expect(noUlt.snap.phase).toBe('defeat');
    expect(spamUlt.snap.phase).toBe('defeat');
    expect(smartUlt.snap.phase).toBe('victory');
    expect(smartUlt.snap.baseHp).toBe(20);
    expect(smartUlt.snap.stats.enemiesLeaked).toBe(0);

    // Smart timing has dramatically higher 破阵绝机 precision and zero 过早散阵 casts
    expect(smartUlt.snap.stats.perfectUlts).toBeGreaterThan(spamUlt.snap.stats.perfectUlts);
    expect(smartUlt.snap.stats.earlyUlts).toBe(0);
    expect(spamUlt.snap.stats.earlyUlts).toBeGreaterThan(0);
    expect(smartUlt.snap.baseHp).toBeGreaterThan(spamUlt.snap.baseHp);
    expect(smartUlt.snap.stats.enemiesLeaked).toBeLessThan(spamUlt.snap.stats.enemiesLeaked);
  });

  it('proves 3-terrain optimal placement (高台/隘口/泉眼) decides victory vs mismatched terrain placement', () => {
    expect(getHeroTerrainFit('jinge', 'highland').fit).toBe('ideal');
    expect(getHeroTerrainFit('chizhu', 'choke').fit).toBe('ideal');
    expect(getHeroTerrainFit('linyan', 'spring').fit).toBe('ideal');
    expect(getHeroTerrainFit('jinge', 'choke').fit).toBe('neutral');

    // Optimal starter terrains (高台 jinge / 隘口 chizhu / 泉眼 linyan) vs mismatched terrain slots
    const optimal = runCampaignPolicy(20261128, 'smart_ult', []);
    const mismatched = runCampaignPolicy(20261128, 'smart_ult', [
      [0, 4], // jinge off highland -> choke 4
      [1, 5], // chizhu off choke -> spring 5
      [2, 3], // linyan off spring -> highland 3
    ]);

    expect(optimal.snap.phase).toBe('victory');
    expect(optimal.snap.baseHp).toBe(20);
    expect(mismatched.snap.phase).toBe('defeat');
    expect(optimal.snap.baseHp).toBeGreaterThan(mismatched.snap.baseHp);
    expect(optimal.snap.stats.enemiesLeaked).toBeLessThan(mismatched.snap.stats.enemiesLeaked);

    // Direct single-hero terrain bonus check: highland widens effectiveRange by exact +25%
    const simOpt = new RunelineSim(20261128);
    expect(simOpt.getSnapshot().slots[0]!.effectiveRange).toBeCloseTo(HERO_DEFS.jinge.range * 1.25, 4);
  });
});
