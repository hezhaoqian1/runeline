import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE, type UltPreview } from '../../src/sim';
import { OnboardingTracker, type StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('M2-3: Lightweight contextual onboarding tracker', () => {
  it('guides a new player step-by-step through draft, terrain swap, manual ult, reward, and boss interrupt', () => {
    const storage = new MemoryStorage();
    const guide = new OnboardingTracker(storage);
    const emptyPreviews: (UltPreview | null)[] = new Array(8).fill(null);

    // Step 1: Draft
    const sim = new RunelineSim(7001, { enableDraft: true, enableRewards: true, waveSet: 'm1_full' });
    let snap = sim.getSnapshot();
    guide.syncFromSnapshot(snap);
    const step1 = guide.getActiveTip(snap, emptyPreviews);
    expect(step1?.id).toBe('draft');
    expect(step1?.placement).toBe('modal');
    expect(step1?.stepNumber).toBe(1);

    // Pick 3 draft heroes -> enters Wave 1 prep -> Step 2: Terrain
    for (const heroId of snap.draft!.candidates.slice(0, 3)) {
      expect(sim.issueCommand({ type: 'pick_draft_hero', heroId })).toBe(true);
    }
    snap = sim.getSnapshot();
    guide.syncFromSnapshot(snap);
    expect(guide.isCompleted('draft')).toBe(true);
    const step2 = guide.getActiveTip(snap, emptyPreviews);
    expect(step2?.id).toBe('terrain');
    expect(step2?.placement).toBe('sky');

    // Swapping a slot completes terrain immediately
    guide.recordSwap();
    expect(guide.isCompleted('terrain')).toBe(true);
    expect(guide.getActiveTip(snap, emptyPreviews)).toBeNull();

    // Start Wave 1 -> Step 3: Manual Ult (upgrades to 'perfect' tone when preview hits perfect)
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    sim.step(TICK_RATE * 2);
    snap = sim.getSnapshot();
    guide.syncFromSnapshot(snap);
    const step3 = guide.getActiveTip(snap, emptyPreviews);
    expect(step3?.id).toBe('manual_ult');
    expect(step3?.tone).toBe('normal');

    // Simulate a ready hero with perfect preview -> tip upgrades to perfect callout
    const fakeReadySnap = {
      ...snap,
      heroes: snap.heroes.map((h, idx) => (idx === 0 ? { ...h, energy: h.maxEnergy } : h)),
    };
    const hero0 = snap.heroes[0]!;
    const previewsWithPerfect: (UltPreview | null)[] = new Array(8).fill(null);
    previewsWithPerfect[hero0.slotIndex] = {
      slotIndex: hero0.slotIndex,
      heroId: hero0.id,
      x: 400,
      y: 145,
      radius: 120,
      hitCount: 5,
      comboCount: 2,
      maxDangerRatio: 0.45,
      grade: 'perfect',
      damageMult: 1.5,
      refundEnergy: 22,
      label: '破阵绝机',
    };
    const step3Perfect = guide.getActiveTip(fakeReadySnap, previewsWithPerfect);
    expect(step3Perfect?.id).toBe('manual_ult');
    expect(step3Perfect?.tone).toBe('perfect');
    expect(step3Perfect?.message).toContain('+50%');
    expect(step3Perfect?.message).toContain('22');

    // Step 4: Reward & 3-to-1 star-up tip
    const rewardSim = new RunelineSim(7002, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      enableRewards: true,
      waveSet: 'm1_full',
    });
    rewardSim.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 60 && rewardSim.getSnapshot().phase === 'wave'; i++) {
      rewardSim.step(1);
    }
    const rewardSnap = rewardSim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    guide.syncFromSnapshot(rewardSnap);
    const step4 = guide.getActiveTip(rewardSnap, emptyPreviews);
    expect(step4?.id).toBe('reward_star');
    expect(step4?.placement).toBe('modal');

    // Picking a reward completes reward_star
    rewardSim.issueCommand({ type: 'pick_reward', choiceIndex: 0 });
    guide.syncFromSnapshot(rewardSim.getSnapshot());
    expect(guide.isCompleted('reward_star')).toBe(true);

    // Step 5: Boss red telegraph interrupt tip on Wave 5
    const bossSim = new RunelineSim(7005, {
      starterHeroes: ['jinge', 'xuanpan', 'linyan'],
      starterRunes: ['rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 5,
    });
    bossSim.issueCommand({ type: 'start_wave' });
    let sawBossTip = false;
    let sawDangerTip = false;
    for (let i = 0; i < TICK_RATE * 25; i++) {
      bossSim.step(1);
      const evs = bossSim.drainEvents();
      const bSnap = bossSim.getSnapshot();
      guide.syncFromSnapshot(bSnap, evs);
      const tip = guide.getActiveTip(bSnap, emptyPreviews);
      if (tip?.id === 'boss_interrupt') {
        expect(tip.placement).toBe('boss-sky');
        sawBossTip = true;
        if (bSnap.anyBossTelegraph) {
          expect(tip.tone).toBe('danger');
          sawDangerTip = true;
          break;
        }
      }
    }
    expect(sawBossTip).toBe(true);
    expect(sawDangerTip).toBe(true);

    // Persists progress across reload & supports dismiss / resetAndShow
    const reloaded = new OnboardingTracker(storage);
    expect(reloaded.isCompleted('draft')).toBe(true);
    expect(reloaded.isCompleted('terrain')).toBe(true);
    expect(reloaded.isCompleted('reward_star')).toBe(true);

    reloaded.dismiss();
    expect(reloaded.isEnabled()).toBe(false);
    expect(reloaded.getActiveTip(rewardSnap, emptyPreviews)).toBeNull();

    reloaded.resetAndShow();
    expect(reloaded.isEnabled()).toBe(true);
    expect(reloaded.isCompleted('draft')).toBe(false);

    // Re-enabling guide on Wave 6+ must stay enabled (not auto-dismiss on same frame)
    const lateSim = new RunelineSim(7006, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      starterRunes: ['rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 6,
    });
    const lateSnap = {
      ...lateSim.getSnapshot(),
      stats: { ...lateSim.getSnapshot().stats, ultCasts: 3 },
    };
    reloaded.syncFromSnapshot(lateSnap, []);
    expect(reloaded.isEnabled()).toBe(true);
    expect(reloaded.isCompleted('boss_interrupt')).toBe(false);

    // End-of-run victory/defeat snapshot must not swallow freshly re-enabled guide progress
    reloaded.resetAndShow();
    reloaded.syncFromSnapshot({ ...lateSnap, phase: 'victory' }, []);
    expect(reloaded.isEnabled()).toBe(true);
    expect(reloaded.isCompleted('draft')).toBe(false);
  });
});
