import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE, type HeroId } from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
} from '../../src/headless/bots';
import {
  MetaProgressStore,
  STARTER_UNLOCKED_HEROES,
  getHeroCodexEntries,
} from '../../src/meta/storage';
import type { StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('M3 Hero Unlock Line: End-to-end 2-run lifecycle', () => {
  it('runs a complete Run 1 from fresh 10-hero pool, unlocks new heroes via combat, and drafts them in Run 2', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const starterSet = new Set<HeroId>(STARTER_UNLOCKED_HEROES);

    // 1) Fresh save: 10/16 unlocked, 6 locked with 0 progress in codex
    const beforeCodex = getHeroCodexEntries(store.getData());
    expect(beforeCodex).toHaveLength(16);
    expect(beforeCodex.filter((e) => e.unlocked)).toHaveLength(10);
    expect(beforeCodex.filter((e) => !e.unlocked)).toHaveLength(6);
    const xingrenBefore = beforeCodex.find((e) => e.id === 'xingren')!;
    expect(xingrenBefore.unlocked).toBe(false);
    expect(xingrenBefore.progressRatio).toBe(0);

    // 2) Run 1: Real full playthrough using fresh 10-hero / 24-rune unlocked pool
    const sim1 = new RunelineSim(20261129, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      unlockedHeroes: store.getUnlockedHeroes(),
      unlockedRunes: store.getUnlockedRunes(),
    });
    const arch = BUILD_ARCHETYPES.flame_choke;

    // Draft must ONLY present starter 10 heroes
    const draft1 = sim1.getSnapshot().draft!;
    expect(draft1.candidates.every((h) => starterSet.has(h))).toBe(true);
    performDraft(sim1, arch);

    // Play real waves through at least Wave 6 (beats Wave 5 boss -> unlocks xingren & luodun)
    let guard = 0;
    while (guard++ < 150) {
      const snap = sim1.getSnapshot();
      if (snap.phase === 'victory' || snap.phase === 'defeat') break;
      if (snap.phase === 'reward') {
        // Every hero reward offered during Run 1 must belong to starter 10 pool
        for (const c of snap.rewardChoices) {
          if (c.kind === 'hero' && c.heroId) {
            expect(starterSet.has(c.heroId)).toBe(true);
          }
        }
        performRewardPick(sim1, arch);
        continue;
      }
      if (snap.phase === 'prep') {
        arrangeBoardPlacement(sim1, arch, 'optimal');
        expect(sim1.issueCommand({ type: 'start_wave' })).toBe(true);
        let ticks = 0;
        while (ticks < TICK_RATE * 180) {
          sim1.step(6);
          ticks += 6;
          sim1.drainEvents();
          if (sim1.getSnapshot().phase !== 'wave') break;
          decideAndCastUlt(sim1, 'smart_ult');
        }
      }
    }

    const end1 = sim1.getSnapshot();
    expect(end1.phase === 'victory' || end1.phase === 'defeat').toBe(true);
    const waveReached1 = end1.phase === 'victory' ? end1.totalWaves : end1.wave;
    expect(waveReached1).toBeGreaterThanOrEqual(6);

    // Record completed Run 1 & verify replay bit-exactness
    const hash1 = sim1.getStateHash();
    const replay1 = sim1.exportReplay();
    expect(RunelineSim.verifyReplay(replay1, hash1).ok).toBe(true);

    const outcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: end1,
      stateHash: hash1,
      replay: replay1,
      nowMs: 1795870000000,
    });
    expect(outcome.newlyUnlockedHeroes).toContain('xingren');
    expect(outcome.newlyUnlockedHeroes).toContain('luodun');

    // 3) Reloaded store & codex reflect newly unlocked heroes immediately
    const reloaded = new MetaProgressStore(storage);
    const unlockedAfter = reloaded.getUnlockedHeroes();
    expect(unlockedAfter).toContain('xingren');
    expect(unlockedAfter).toContain('luodun');
    expect(unlockedAfter.length).toBeGreaterThanOrEqual(12);

    const afterCodex = getHeroCodexEntries(reloaded.getData());
    expect(afterCodex.find((e) => e.id === 'xingren')?.unlocked).toBe(true);
    expect(afterCodex.find((e) => e.id === 'luodun')?.unlocked).toBe(true);

    // 4) Run 2: Newly unlocked heroes actually enter real 5-choose-3 drafts across seeds
    let sawXingrenInDraft = false;
    let sawLuodunInDraft = false;
    for (let s = 1; s <= 40 && !(sawXingrenInDraft && sawLuodunInDraft); s++) {
      const sim2 = new RunelineSim(50000 + s, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: unlockedAfter,
        unlockedRunes: reloaded.getUnlockedRunes(),
      });
      const cands = sim2.getSnapshot().draft!.candidates;
      if (cands.includes('xingren')) sawXingrenInDraft = true;
      if (cands.includes('luodun')) sawLuodunInDraft = true;
    }
    expect(sawXingrenInDraft).toBe(true);
    expect(sawLuodunInDraft).toBe(true);
  });
});
