import { describe, expect, it } from 'vitest';
import {
  LOW_FPS_REQUIRED_WINDOWS,
  LowFpsMonitor,
  canReuseCachedUltPreviews,
  getPeriodicUpdateTicks,
  shouldRefreshFocusedUltPreview,
} from '../../src/ui/perfGuard';

describe('M9-3: Low-end FPS pacing & auto-suggest monitor', () => {
  it('scales periodic HUD/preview update cadence cleanly across high/medium/low quality', () => {
    expect(getPeriodicUpdateTicks('high')).toBe(4);
    expect(getPeriodicUpdateTicks('medium')).toBe(6);
    expect(getPeriodicUpdateTicks('low')).toBe(8);
  });

  it('[v13 P1-3] canReuseCachedUltPreviews hits across full periodic cadence window and misses on invalidation/expiry/rewind', () => {
    // High quality (4-tick cadence): hits on deltas 0..3 (eliminating 75% hover misses), expires at delta 4
    expect(canReuseCachedUltPreviews(100, 100, 'high')).toBe(true);
    expect(canReuseCachedUltPreviews(100, 101, 'high')).toBe(true);
    expect(canReuseCachedUltPreviews(100, 103, 'high')).toBe(true);
    expect(canReuseCachedUltPreviews(100, 104, 'high')).toBe(false);
    // Medium (6-tick) & Low (8-tick)
    expect(canReuseCachedUltPreviews(100, 105, 'medium')).toBe(true);
    expect(canReuseCachedUltPreviews(100, 106, 'medium')).toBe(false);
    expect(canReuseCachedUltPreviews(100, 107, 'low')).toBe(true);
    expect(canReuseCachedUltPreviews(100, 108, 'low')).toBe(false);
    // Invalidation (-1 on tryCastUlt/reset) & replay rewind (< lastTick) MUST miss
    expect(canReuseCachedUltPreviews(-1, 100, 'high')).toBe(false);
    expect(canReuseCachedUltPreviews(100, 99, 'high')).toBe(false);
  });

  it('[R8 P1-1] shouldRefreshFocusedUltPreview detects per-slot staleness on dense time-sliced waves and null post-ult entries', () => {
    // Missing preview always refreshes immediately
    expect(shouldRefreshFocusedUltPreview(100, 100, 'high', false)).toBe(true);
    // Freshly computed slot within cadence skips redundant hover preview
    expect(shouldRefreshFocusedUltPreview(100, 102, 'high', true)).toBe(false);
    // Non-null slot skipped by >80 dense time-slicing (slotTick 92 vs global tick 101) MUST refresh on hover!
    expect(shouldRefreshFocusedUltPreview(92, 101, 'high', true)).toBe(true);
    expect(shouldRefreshFocusedUltPreview(92, 101, 'medium', true)).toBe(true);
    expect(shouldRefreshFocusedUltPreview(92, 101, 'low', true)).toBe(true);
    // Invalidated slot (-1 after tryCastUlt / deferDenseUltPreview) MUST refresh immediately
    expect(shouldRefreshFocusedUltPreview(-1, 101, 'high', true)).toBe(true);
  });

  it('triggers low-FPS suggestion only after sustained slow combat windows and clears cleanly on switch or dismiss', () => {
    const mon = new LowFpsMonitor();
    expect(mon.getState().suggestLowQuality).toBe(false);

    // Non-wave phases never trigger false positives
    for (let i = 0; i < 5; i++) {
      expect(mon.sample(18, false, 'high').suggestLowQuality).toBe(false);
    }

    // Transient dips followed by recovery reset streak
    expect(mon.sample(28, true, 'high').suggestLowQuality).toBe(false);
    expect(mon.sample(30, true, 'high').suggestLowQuality).toBe(false);
    expect(mon.sample(55, true, 'high').suggestLowQuality).toBe(false);
    expect(mon.sample(25, true, 'high').suggestLowQuality).toBe(false);

    // Sustained low FPS triggers on required consecutive windows
    let state = mon.getState();
    for (let i = 1; i < LOW_FPS_REQUIRED_WINDOWS; i++) {
      state = mon.sample(24, true, 'high');
    }
    expect(state.suggestLowQuality).toBe(true);
    expect(state.measuredFps).toBe(24);

    // Switching to medium also resets stale high-quality prompt and re-evaluates cleanly
    expect(mon.onQualityChanged('medium').suggestLowQuality).toBe(false);
    expect(mon.sample(60, true, 'medium').suggestLowQuality).toBe(false);

    // Invalid FPS values reset streak; hysteresis band [38, 44) preserves streak without incrementing
    expect(mon.sample(28, true, 'medium').suggestLowQuality).toBe(false);
    expect(mon.sample(40, true, 'medium').suggestLowQuality).toBe(false); // hysteresis keeps streak=1
    expect(mon.sample(Number.NaN, true, 'medium').suggestLowQuality).toBe(false); // invalid resets streak
    expect(mon.sample(0, true, 'medium').suggestLowQuality).toBe(false);
    expect(mon.sample(-5, true, 'medium').suggestLowQuality).toBe(false);

    // Switching to low quality clears suggestion and never triggers
    for (let i = 0; i < LOW_FPS_REQUIRED_WINDOWS; i++) {
      state = mon.sample(26, true, 'high');
    }
    expect(state.suggestLowQuality).toBe(true);
    expect(mon.onQualityChanged('low').suggestLowQuality).toBe(false);
    expect(mon.sample(20, true, 'low').suggestLowQuality).toBe(false);

    // Switching back to high can re-trigger if still slow, until explicitly dismissed
    for (let i = 0; i < LOW_FPS_REQUIRED_WINDOWS; i++) {
      state = mon.sample(26, true, 'high');
    }
    expect(state.suggestLowQuality).toBe(true);

    expect(mon.dismiss().suggestLowQuality).toBe(false);
    for (let i = 0; i < LOW_FPS_REQUIRED_WINDOWS + 2; i++) {
      expect(mon.sample(15, true, 'high').suggestLowQuality).toBe(false);
    }
  });
});
