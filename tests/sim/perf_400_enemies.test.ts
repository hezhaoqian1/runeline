import { describe, expect, it } from 'vitest';
import { RUNE_SLOTS, RunelineSim, TICK_RATE } from '../../src/sim';

describe('M4-2: 400 simultaneous enemies 60fps simulation stress & determinism', () => {
  it('sustains >= 400 simultaneous live enemies under 8-hero combat + ult previews well within 60fps budget', () => {
    const sim = new RunelineSim(400400, {
      waveSet: 'stress_400',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: [
        'jinge',
        'chizhu',
        'linyan',
        'bingzhang',
        'yanzhui',
        'xingren',
        'luodun',
        'moyu',
      ],
      starterRunes: ['rune_ink_weight', 'rune_rapid_brush', 'rune_highland_crown', 'rune_choke_knock'],
    });

    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    // Advance 2.0 seconds (120 ticks) so all 420 enemies finish spawning onto the mountain path
    sim.step(TICK_RATE * 2);
    sim.drainEvents();

    const peakSnap = sim.getSnapshot();
    expect(peakSnap.phase).toBe('wave');
    expect(peakSnap.enemies.length).toBeGreaterThanOrEqual(400);

    // Measure 180 consecutive 60Hz ticks (3 full seconds) including getSnapshot + all ready previewUlt calls + real ults!
    const SAMPLE_TICKS = 180;
    const t0 = performance.now();
    let maxEnemiesObserved = peakSnap.enemies.length;
    let ultsCast = 0;

    for (let i = 0; i < SAMPLE_TICKS; i++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      if (snap.enemies.length > maxEnemiesObserved) {
        maxEnemiesObserved = snap.enemies.length;
      }
      for (let slot = 0; slot < RUNE_SLOTS.length; slot++) {
        const h = snap.slots[slot];
        if (h && h.energy >= h.maxEnergy) {
          const prev = sim.previewUlt(slot);
          if (prev && i % 30 === 0 && ultsCast < 6) {
            if (sim.issueCommand({ type: 'cast_ult', slotIndex: slot })) {
              ultsCast += 1;
            }
          }
        }
      }
    }

    const elapsedMs = performance.now() - t0;
    const avgMsPerTick = elapsedMs / SAMPLE_TICKS;

    expect(maxEnemiesObserved).toBeGreaterThanOrEqual(400);
    // 60Hz frame budget is 16.67ms; deterministic sim + snapshot + ult preview must stay comfortably below 8ms/tick even on busy CI hardware
    expect(avgMsPerTick).toBeLessThan(8.0);

    // Verify 60Hz bit-exact deterministic replay under 400-enemy load (and flagged non-standard)
    const hash = sim.getStateHash();
    const replay = sim.exportReplay();
    const verified = RunelineSim.verifyReplay(replay, hash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.isStandardRules).toBe(false);
  });
});
