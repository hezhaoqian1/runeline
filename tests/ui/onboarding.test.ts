import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_ID, HERO_DEFS, RunelineSim, TICK_RATE, type UltPreview } from '../../src/sim';
import { DEFAULT_KEYBINDINGS } from '../../src/meta/settings';
import {
  OnboardingTracker,
  pickRecommendedDraftHero,
  type StorageLike,
} from '../../src/ui/onboarding';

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

  it('M9-2: tracks welcomeSeen with returning-player compat, recommends starter draft picks, respects custom keys, and bridges Wave 2 prep', () => {
    // 1. Fresh storage starts with welcomeSeen === false and persists markWelcomeSeen()
    const freshStorage = new MemoryStorage();
    const freshGuide = new OnboardingTracker(freshStorage);
    expect(freshGuide.isWelcomeSeen()).toBe(false);
    freshGuide.markWelcomeSeen();
    expect(freshGuide.isWelcomeSeen()).toBe(true);
    expect(new OnboardingTracker(freshStorage).isWelcomeSeen()).toBe(true);

    // 2. Legacy storage without welcomeSeen field auto-skips welcome if player already progressed,
    // and corrupt payloads (null, array, non-boolean welcomeSeen) sanitize safely
    const legacyStorage = new MemoryStorage();
    legacyStorage.setItem(
      'runeline.onboarding.v1',
      JSON.stringify({ dismissed: false, completed: ['draft'] }),
    );
    expect(new OnboardingTracker(legacyStorage).isWelcomeSeen()).toBe(true);

    legacyStorage.setItem(
      'runeline.onboarding.v1',
      JSON.stringify({ dismissed: true, welcomeSeen: null, completed: [] }),
    );
    expect(new OnboardingTracker(legacyStorage).isWelcomeSeen()).toBe(true);

    legacyStorage.setItem('runeline.onboarding.v1', 'null');
    expect(new OnboardingTracker(legacyStorage).isWelcomeSeen()).toBe(false);
    legacyStorage.setItem('runeline.onboarding.v1', '[]');
    expect(new OnboardingTracker(legacyStorage).isWelcomeSeen()).toBe(false);

    // 3. pickRecommendedDraftHero recommends pairable synergy picks on pick 0 and synergy-activating picks on pick 1
    const candidates = ['jinge', 'chizhu', 'linyan', 'xingren', 'moyu'] as const;
    const firstPick = pickRecommendedDraftHero(candidates, [], DEFAULT_MAP_ID);
    expect(firstPick).not.toBeNull();
    // After picking jinge (锋/盾), a candidate sharing 锋 or 盾 should be recommended to activate 2-tier immediately
    const secondPick = pickRecommendedDraftHero(
      ['jinge', 'hanfeng', 'chizhu', 'xingren', 'moyu'],
      ['jinge'],
      DEFAULT_MAP_ID,
    );
    expect(secondPick).toBe('hanfeng');
    expect(HERO_DEFS[secondPick!].tags.some((t) => HERO_DEFS.jinge.tags.includes(t))).toBe(true);

    // 4. Custom keybindings flow into active guide tip text, and Wave-2 prep shows post-Wave-1 bridge tip
    const sim = new RunelineSim(7101, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      enableRewards: true,
      waveSet: 'm1_full',
    });
    const customKeys = {
      ...DEFAULT_KEYBINDINGS,
      startWave: 'Enter',
      reward1: 'KeyZ',
      reward2: 'KeyX',
      reward3: 'KeyC',
      rerollReward: 'KeyV',
      slot1: 'KeyA',
    };
    const prep1Tip = freshGuide.getActiveTip(sim.getSnapshot(), new Array(8).fill(null), customKeys);
    expect(prep1Tip?.id).toBe('terrain');
    expect(prep1Tip?.primaryAction?.kind).toBe('start_wave');
    expect(prep1Tip?.primaryAction?.label).toContain('[回车]');

    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 2);
    const wave1Snap = sim.getSnapshot();
    const ultNormalTip = freshGuide.getActiveTip(wave1Snap, new Array(8).fill(null), customKeys);
    expect(ultNormalTip?.id).toBe('manual_ult');
    expect(ultNormalTip?.message).toContain('对应符位键');

    const readyHero0 = wave1Snap.heroes[0]!;
    const readyWaveSnap = {
      ...wave1Snap,
      heroes: wave1Snap.heroes.map((h, i) => (i === 0 ? { ...h, energy: h.maxEnergy } : h)),
    };
    const perfectPreviews: (UltPreview | null)[] = new Array(8).fill(null);
    perfectPreviews[readyHero0.slotIndex] = {
      slotIndex: readyHero0.slotIndex,
      heroId: readyHero0.id,
      x: 400,
      y: 145,
      radius: 120,
      hitCount: 4,
      comboCount: 1,
      maxDangerRatio: 0.4,
      grade: 'perfect',
      damageMult: 1.35,
      refundEnergy: 15,
      label: '破阵绝机',
    };
    const ultPerfectTip = freshGuide.getActiveTip(readyWaveSnap, perfectPreviews, customKeys);
    expect(ultPerfectTip?.tone).toBe('perfect');
    expect(ultPerfectTip?.message).toContain('[A]');

    for (let i = 0; i < TICK_RATE * 60 && sim.getSnapshot().phase === 'wave'; i++) {
      sim.step(1);
    }
    const rewardSnap = sim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    freshGuide.syncFromSnapshot(rewardSnap);
    const rewardTip = freshGuide.getActiveTip(rewardSnap, new Array(8).fill(null), customKeys);
    expect(rewardTip?.id).toBe('reward_star');
    expect(rewardTip?.message).toContain('[Z/X/C]');
    expect(rewardTip?.message).toContain('[V]');

    sim.issueCommand({ type: 'pick_reward', choiceIndex: 0 });
    const wave2PrepSnap = sim.getSnapshot();
    expect(wave2PrepSnap.phase).toBe('prep');
    expect(wave2PrepSnap.wave).toBe(2);
    freshGuide.syncFromSnapshot(wave2PrepSnap);
    const wave2Tip = freshGuide.getActiveTip(wave2PrepSnap, new Array(8).fill(null), customKeys);
    expect(wave2Tip?.title).toContain('首波告捷');
    expect(wave2Tip?.primaryAction?.kind).toBe('start_wave');
    expect(wave2Tip?.primaryAction?.label).toContain('[回车]');
  });

  it('M18: fixes setup-hero draft scoring, concrete Wave-1 move hint, early-ult coaching, and honest Boss breaker prompts', () => {
    // 1. pickRecommendedDraftHero uses real SETUP_ULT_HERO_IDS instead of dead role strings
    const pickAfterHanfeng = pickRecommendedDraftHero(
      ['hanfeng', 'yanzhui', 'jinge', 'linyan', 'chizhu'],
      ['hanfeng'],
      DEFAULT_MAP_ID,
    );
    expect(pickAfterHanfeng).toBe('jinge');

    const pickAfterNonSetup = pickRecommendedDraftHero(
      ['yanzhui', 'chizhu', 'jinge', 'luodun', 'xingren'],
      ['yanzhui'],
      DEFAULT_MAP_ID,
    );
    expect(pickAfterNonSetup).toBe('jinge');

    // 2. Wave 1 Prep names a concrete misplaced hero and empty ideal slot when present
    const prepSim = new RunelineSim(7201, {
      starterHeroes: ['hanfeng', 'yanzhui', 'jinge'],
      enableRewards: true,
      waveSet: 'm1_full',
    });
    const guide = new OnboardingTracker(new MemoryStorage());
    const prepTip = guide.getActiveTip(prepSim.getSnapshot(), new Array(8).fill(null));
    expect(prepTip?.id).toBe('terrain');
    expect(prepTip?.message).toContain('#2 焰锥');
    expect(prepTip?.message).toContain('#4 高台');

    // 3. Early ready ult shows wait-for-cluster coaching and single early cast does not swallow manual_ult
    prepSim.issueCommand({ type: 'start_wave' });
    prepSim.step(TICK_RATE * 2);
    const w1Snap = prepSim.getSnapshot();
    const earlyHero = w1Snap.heroes[0]!;
    const readyW1Snap = {
      ...w1Snap,
      heroes: w1Snap.heroes.map((h, i) => (i === 0 ? { ...h, energy: h.maxEnergy } : h)),
    };
    const earlyPreviews: (UltPreview | null)[] = new Array(8).fill(null);
    earlyPreviews[earlyHero.slotIndex] = {
      slotIndex: earlyHero.slotIndex,
      heroId: earlyHero.id,
      x: 320,
      y: 145,
      radius: 120,
      hitCount: 1,
      comboCount: 0,
      maxDangerRatio: 0.15,
      grade: 'early',
      damageMult: 0.45,
      refundEnergy: 0,
      label: '过早散阵',
    };
    const earlyTip = guide.getActiveTip(readyW1Snap, earlyPreviews);
    expect(earlyTip?.id).toBe('manual_ult');
    expect(earlyTip?.title).toContain('等聚怪');
    expect(earlyTip?.message).toContain('仅中 1 敌');

    // Ascension ultConflict preview (grade='early', ultConflict=true) must NOT trigger early-scatter coaching
    const conflictPreviews: (UltPreview | null)[] = new Array(8).fill(null);
    conflictPreviews[earlyHero.slotIndex] = {
      ...earlyPreviews[earlyHero.slotIndex]!,
      hitCount: 5,
      ultConflict: true,
    };
    const conflictTip = guide.getActiveTip(readyW1Snap, conflictPreviews);
    expect(conflictTip?.id).toBe('manual_ult');
    expect(conflictTip?.title).not.toContain('等聚怪');

    // Entering Wave 2 with 0 ult casts must NOT swallow manual_ult
    guide.syncFromSnapshot({
      ...w1Snap,
      wave: 2,
      stats: { ...w1Snap.stats, ultCasts: 0, perfectUlts: 0 },
    });
    expect(guide.isCompleted('manual_ult')).toBe(false);

    guide.syncFromSnapshot(
      { ...w1Snap, stats: { ...w1Snap.stats, ultCasts: 1, perfectUlts: 0 } },
      [
        {
          type: 'ult_impact',
          tick: w1Snap.tick,
          heroId: earlyHero.id,
          color: HERO_DEFS[earlyHero.id].color,
          x: 320,
          y: 145,
          radius: 120,
          hitCount: 1,
          timingGrade: 'early',
          energyRefund: 0,
        },
      ],
    );
    expect(guide.isCompleted('manual_ult')).toBe(false);

    guide.syncFromSnapshot(
      { ...w1Snap, stats: { ...w1Snap.stats, ultCasts: 2, perfectUlts: 0 } },
      [
        {
          type: 'ult_impact',
          tick: w1Snap.tick + 1,
          heroId: earlyHero.id,
          color: HERO_DEFS[earlyHero.id].color,
          x: 320,
          y: 145,
          radius: 120,
          hitCount: 3,
          timingGrade: 'good',
          energyRefund: 0,
        },
      ],
    );
    expect(guide.isCompleted('manual_ult')).toBe(true);

    // 4. Boss telegraph Guide 5/5 distinguishes 0 ready breakers vs exact ready breaker hotkeys
    const bossSim = new RunelineSim(7205, {
      starterHeroes: ['jinge', 'xuanpan', 'linyan'],
      starterRunes: ['rune_wave_charge'],
      waveSet: 'm1_full',
      startWave: 5,
    });
    bossSim.issueCommand({ type: 'start_wave' });
    let telegraphSnap = bossSim.getSnapshot();
    for (let i = 0; i < TICK_RATE * 25; i++) {
      bossSim.step(1);
      telegraphSnap = bossSim.getSnapshot();
      if (telegraphSnap.anyBossTelegraph) break;
    }
    expect(telegraphSnap.anyBossTelegraph).toBe(true);

    const noBreakerTip = guide.getActiveTip(telegraphSnap, new Array(8).fill(null));
    expect(noBreakerTip?.id).toBe('boss_interrupt');
    expect(noBreakerTip?.tone).toBe('danger');
    expect(noBreakerTip?.title).toContain('暂无满能');
    expect(noBreakerTip?.message).toContain('留 1 名满能');

    const breakerPreviews: (UltPreview | null)[] = new Array(8).fill(null);
    breakerPreviews[1] = {
      slotIndex: 1,
      heroId: 'xuanpan',
      x: 360,
      y: 145,
      radius: 135,
      hitCount: 2,
      comboCount: 0,
      maxDangerRatio: 0.3,
      grade: 'perfect',
      damageMult: 1.5,
      refundEnergy: 22,
      label: '破阵绝机',
      willInterruptBoss: true,
    };
    const customBossKeys = { ...DEFAULT_KEYBINDINGS, slot2: 'KeyB' };
    const readyBreakerTip = guide.getActiveTip(telegraphSnap, breakerPreviews, customBossKeys);
    expect(readyBreakerTip?.id).toBe('boss_interrupt');
    expect(readyBreakerTip?.tone).toBe('danger');
    expect(readyBreakerTip?.title).toContain('[B]');
    expect(readyBreakerTip?.message).toContain('[B]');
  });
});
