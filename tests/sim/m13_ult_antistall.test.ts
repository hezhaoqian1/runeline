import { describe, expect, it } from 'vitest';
import {
  DIFFICULTY_DEFS,
  RunelineSim,
  TICK_RATE,
  type DifficultyId,
} from '../../src/sim';

describe('M13-2: Core ult-timing gap deepening & W28 anti-stall (freeze DR + knockback floor)', () => {
  it('forbids early (过早散阵) ults from receiving rune_ult_tri_refund even on Normal difficulty', () => {
    const sim = new RunelineSim(13201, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['chizhu', 'jinge', 'linyan'],
      starterRunes: ['rune_ult_tri_refund', 'rune_wave_charge'],
    });
    sim.issueCommand({ type: 'start_wave' });

    let verifiedEarlyZeroRefund = false;
    for (let t = 0; t < TICK_RATE * 20; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const jinge = snap.slots[1];
      if (!jinge || jinge.energy < jinge.maxEnergy) continue;
      const preview = sim.previewUlt(1);
      if (preview && preview.grade === 'early' && preview.hitCount >= 3) {
        expect(preview.refundEnergy).toBe(0);
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        const evs = sim.drainEvents();
        const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'jinge');
        expect(imp).toBeDefined();
        if (imp && imp.type === 'ult_impact') {
          expect(imp.timingGrade).toBe('early');
          expect(imp.energyRefund).toBe(0);
        }
        verifiedEarlyZeroRefund = true;
        break;
      }
      sim.drainEvents();
    }
    expect(verifiedEarlyZeroRefund).toBe(true);
  });

  it('gates 星(4) ally energy on non-early timing, halves 星(6) refund on good vs perfect, and applies 2x/1x shield shatter on Normal', () => {
    // 1) 星(4) must NOT grant +4 ally energy on an early cast on Normal
    const starSim = new RunelineSim(13202, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['xuanpan', 'chizhu', 'shuangxing', 'xingren'], // 4× 星
      starterRunes: ['rune_wave_charge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    starSim.issueCommand({ type: 'start_wave' });

    let verifiedEarlyNoStarGrant = false;
    for (let t = 0; t < TICK_RATE * 25; t++) {
      starSim.step(1);
      const snap = starSim.getSnapshot();
      const caster = snap.slots[0]; // xuanpan (instant)
      const ally = snap.slots[1];
      if (!caster || !ally || caster.energy < caster.maxEnergy || ally.energy >= 80) continue;
      const preview = starSim.previewUlt(0);
      if (preview && preview.grade === 'early') {
        const before = ally.energy;
        expect(starSim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
        const after = starSim.getSnapshot().slots[1]!.energy;
        // Must receive ZERO ally energy from 星(4) or xuanpan +8 on early cast!
        expect(after).toBeCloseTo(before, 5);
        verifiedEarlyNoStarGrant = true;
        break;
      }
    }
    expect(verifiedEarlyNoStarGrant).toBe(true);

    // 2) 星(6) multi-hit refund on >=4 hits gives 9 (half of 18%) on 'good' vs 22+18=40 on 'perfect'
    const star6Sim = new RunelineSim(13205, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['chizhu', 'shuangxing', 'xingren', 'xuanpan', 'yexing'], // 5× 星 + emblem = 星(6)
      starterRunes: ['rune_emblem_star', 'rune_wave_charge'],
    });
    star6Sim.issueCommand({ type: 'start_wave' });
    let checkedGoodHalfRefund = false;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      star6Sim.step(1);
      const p = star6Sim.previewUlt(1); // shuangxing
      if (p && p.grade === 'good' && p.hitCount >= 4) {
        // Half of 星(6) 18% = 9 (strictly less than full 18)
        expect(p.refundEnergy).toBeGreaterThanOrEqual(8.9);
        expect(p.refundEnergy).toBeLessThanOrEqual(9.1);
        checkedGoodHalfRefund = true;
        break;
      }
    }
    expect(checkedGoodHalfRefund).toBe(true);

    // 3) Normal difficulty applies 2.0x shield shatter on 'perfect' vs 1.0x on 'early' against shielded ward_turtle
    const measureShieldShatterRatio = (wantPerfect: boolean): number => {
      const s = new RunelineSim(13206, {
        difficulty: 'normal',
        waveSet: 'm1_full',
        startWave: 20, // Wave 20 spawns high-shield ward_turtle right at startTime=0
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      const slot = wantPerfect ? 7 : 0; // slot 7 = choke (+25% AoE), slot 0 = highland (1.0x AoE)
      if (slot !== 0) s.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slot });
      s.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 60; t++) {
        s.step(1);
        const snap = s.getSnapshot();
        const hero = snap.slots[slot];
        if (!hero || hero.energy < hero.maxEnergy) continue;
        const p = s.previewUlt(slot);
        if (!p || p.grade !== (wantPerfect ? 'perfect' : 'early')) continue;
        const shieldedBefore = snap.enemies.find(
          (e) =>
            e.type === 'ward_turtle' &&
            e.shield > 600 &&
            Math.hypot(e.x - p.x, e.y - p.y) <= p.radius + 1e-6,
        );
        if (!shieldedBefore) continue;
        expect(s.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
        const after = s.getSnapshot().enemies.find((e) => e.id === shieldedBefore.id);
        if (!after) continue;
        const shieldLost = shieldedBefore.shield - after.shield;
        const terrainMult = wantPerfect ? 1.25 : 1.0;
        const baseRaw = 170 * terrainMult * p.damageMult;
        return shieldLost / baseRaw;
      }
      return -1;
    };

    const earlyRatio = measureShieldShatterRatio(false);
    const perfectRatio = measureShieldShatterRatio(true);
    expect(earlyRatio).toBeCloseTo(1.0, 2);
    expect(perfectRatio).toBeCloseTo(2.0, 2);
  });

  it('enables mild repeat-freeze diminishing returns on Normal (4.0s) and caps cumulative knockback retreat behind maxProgress', () => {
    // 1) Normal repeatFreezeWindowSec is 4.0s (gentler than Ascension 6.0s)
    expect(DIFFICULTY_DEFS.normal.repeatFreezeWindowSec).toBe(4.0);
    expect(DIFFICULTY_DEFS.ink_tribulation.repeatFreezeWindowSec).toBe(6.0);

    // 2) Verify consecutive freezes within 4.0s on Normal halve the second freeze duration
    const fSim = new RunelineSim(13203, {
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 28,
      starterHeroes: ['linyan', 'bingzhang'],
      starterRunes: ['rune_wave_charge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    fSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // spring
    fSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 }); // spring
    fSim.issueCommand({ type: 'start_wave' });
    let firstFreeze = 0;
    let secondFreeze = 0;
    let targetId = -1;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      fSim.step(1);
      const snap = fSim.getSnapshot();
      if (targetId < 0 && snap.slots[2] && snap.slots[2].energy >= snap.slots[2].maxEnergy && snap.enemies.length >= 2) {
        if (fSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })) {
          const after1 = fSim.getSnapshot().enemies.find((e) => !e.isBoss && e.freezeTimer > 0);
          if (after1) {
            targetId = after1.id;
            firstFreeze = after1.freezeTimer;
          }
        }
      } else if (targetId > 0) {
        const tracked = snap.enemies.find((e) => e.id === targetId);
        // Wait until first freeze expires (still well inside 4.0s repeatFreezeWindowSec!) then cast 2nd freeze
        if (tracked && tracked.freezeTimer === 0 && snap.slots[5] && snap.slots[5].energy >= snap.slots[5].maxEnergy) {
          if (fSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })) {
            const after2 = fSim.getSnapshot().enemies.find((e) => e.id === targetId);
            if (after2 && after2.freezeTimer > 0) {
              secondFreeze = after2.freezeTimer;
              break;
            }
          }
        }
      }
    }
    expect(firstFreeze).toBeGreaterThan(1.0);
    // Under Normal 4.0s repeat-freeze DR, Bingzhang's follow-up freeze (1.5s w/ 霜(2) -> 0.75s) is halved
    expect(secondFreeze).toBeGreaterThan(0);
    expect(secondFreeze).toBeLessThanOrEqual(0.8);
    expect(secondFreeze).toBeLessThan(firstFreeze * 0.65);

    // 3) Verify cumulative multi-window knockback NEVER shoves a stone_brute more than 240px behind its maxProgress
    const kbSim = new RunelineSim(13204, {
      difficulty: 'normal' as DifficultyId,
      waveSet: 'm1_full',
      startWave: 28,
      starterHeroes: ['jinge', 'xuanpan', 'luodun', 'moyu'],
      starterRunes: ['rune_choke_knock', 'rune_spring_surge', 'rune_wave_charge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    // Place knockback heroes on spring/choke so they spam ults across multiple 5s poise windows
    kbSim.issueCommand({ type: 'start_wave' });

    const maxProgSeen = new Map<number, number>();
    let observedKnockbacks = 0;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      kbSim.step(1);
      const snap = kbSim.getSnapshot();
      for (const e of snap.enemies) {
        if (e.type !== 'stone_brute') continue;
        const prevMax = maxProgSeen.get(e.id) ?? 0;
        if (e.progress > prevMax) {
          maxProgSeen.set(e.id, e.progress);
        } else {
          // Even after repeated knockbacks across multiple 5s poise cycles, retreat must stay <= 240px (+ tiny float epsilon)
          expect(prevMax - e.progress).toBeLessThanOrEqual(241);
        }
      }
      // Fire ready knockback ults aggressively once enemies pass progress 320
      if (t % 15 === 0) {
        const hasDeepBrute = snap.enemies.some((e) => e.type === 'stone_brute' && e.progress >= 320);
        if (hasDeepBrute) {
          for (const h of snap.heroes) {
            if (h.energy >= h.maxEnergy) {
              if (kbSim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex })) {
                observedKnockbacks += 1;
                break;
              }
            }
          }
        }
      }
    }
    expect(observedKnockbacks).toBeGreaterThanOrEqual(6);
    // Bit-exact deterministic replay still matches with new maxProgress tracking
    const replay = kbSim.exportReplay();
    const ver = RunelineSim.verifyReplay(replay, kbSim.getStateHash());
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });
});
