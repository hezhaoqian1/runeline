import { describe, expect, it } from 'vitest';
import { ALL_HERO_IDS, RunelineSim, TICK_RATE, type HeroId } from '../../src/sim';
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

    // 1) Fresh save: 10 starter heroes unlocked, remaining locked with 0 progress in codex
    const beforeCodex = getHeroCodexEntries(store.getData());
    expect(beforeCodex).toHaveLength(ALL_HERO_IDS.length);
    expect(beforeCodex.filter((e) => e.unlocked)).toHaveLength(10);
    expect(beforeCodex.filter((e) => !e.unlocked)).toHaveLength(ALL_HERO_IDS.length - 10);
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

  it('unlocks a hero with Ink Shards, guarantees immediate Draft appearance on restart across any seed, and verifies bit-exact replay', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    // 1) Fresh save starts with 10/16 unlocked & enough starter Ink Shards (60) to unlock xingren
    expect(store.getUnlockedHeroes()).toHaveLength(10);
    expect(store.getUnlockedHeroes()).not.toContain('xingren');
    expect(store.getData().inkShards).toBe(60);

    // 2) Unlock xingren directly in meta progression
    const unlockRes = store.unlockHeroWithShards('xingren');
    expect(unlockRes.ok).toBe(true);
    expect(unlockRes.cost).toBe(60);
    expect(unlockRes.remainingShards).toBe(0);
    expect(store.getUnlockedHeroes()).toHaveLength(11);
    expect(store.getUnlockedHeroes()).toContain('xingren');
    expect(store.getPendingSpotlightHeroes()).toEqual(['xingren']);

    // 3) Reload from storage -> unlocked hero & pending spotlight persist!
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getUnlockedHeroes()).toContain('xingren');
    expect(reloaded.getPendingSpotlightHeroes()).toEqual(['xingren']);
    const codex = getHeroCodexEntries(reloaded.getData());
    expect(codex.find((e) => e.id === 'xingren')).toMatchObject({
      unlocked: true,
      source: 'shards',
    });

    // 4) Restart a new run on ANY seed (even seeds that normally wouldn't roll xingren!) -> xingren MUST appear in Draft!
    for (const seed of [20261128, 777, 12345, 99991]) {
      const restarted = new RunelineSim(seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: reloaded.getUnlockedHeroes(),
        unlockedRunes: reloaded.getUnlockedRunes(),
        featuredHeroes: reloaded.getPendingSpotlightHeroes(),
      });
      const cands = restarted.getSnapshot().draft!.candidates;
      expect(cands).toHaveLength(5);
      expect(new Set(cands).size).toBe(5);
      expect(cands[0]).toBe('xingren');
    }

    // 5) Actually draft xingren, deploy onto the battlefield, fight Wave 1, and verify 60Hz replay + isStandardRules
    const run = new RunelineSim(20261128, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      unlockedHeroes: reloaded.getUnlockedHeroes(),
      unlockedRunes: reloaded.getUnlockedRunes(),
      featuredHeroes: reloaded.getPendingSpotlightHeroes(),
    });
    const draftCands = [...run.getSnapshot().draft!.candidates];
    expect(draftCands[0]).toBe('xingren');
    expect(run.issueCommand({ type: 'pick_draft_hero', heroId: 'xingren' })).toBe(true);
    expect(run.issueCommand({ type: 'pick_draft_hero', heroId: draftCands[1]! })).toBe(true);
    expect(run.issueCommand({ type: 'pick_draft_hero', heroId: draftCands[2]! })).toBe(true);
    expect(run.getPhase()).toBe('prep');
    expect(run.getSnapshot().heroes.some((h) => h.id === 'xingren')).toBe(true);

    // Completing Draft clears xingren from pendingSpotlightHeroes so subsequent runs return to uniform shuffle
    reloaded.markSpotlightHeroesSeen(draftCands);
    expect(reloaded.getPendingSpotlightHeroes()).toEqual([]);

    expect(run.issueCommand({ type: 'start_wave' })).toBe(true);
    run.step(TICK_RATE * 5);
    const verify = RunelineSim.verifyReplay(run.exportReplay(), run.getStateHash());
    expect(verify.ok).toBe(true);
    expect(verify.hashMatched).toBe(true);
    expect(verify.isStandardRules).toBe(true);

    // 6) Security check: locked hero passed in featuredHeroes must NEVER bypass unlockedHeroes,
    //    and verifyReplay must strictly reject tampered/locked/duplicate/empty/overlong/prototype featuredHeroes!
    const cheatSim = new RunelineSim(20261128, {
      enableDraft: true,
      waveSet: 'm1_full',
      unlockedHeroes: STARTER_UNLOCKED_HEROES,
      featuredHeroes: ['chiwei', 'xingren'],
    });
    const cheatCands = cheatSim.getSnapshot().draft!.candidates;
    expect(cheatCands).not.toContain('chiwei');
    expect(cheatCands).not.toContain('xingren');

    const baseReplay = run.exportReplay();
    const baseHash = run.getStateHash();
    const lockedTamper = RunelineSim.verifyReplay(
      { ...baseReplay, options: { ...baseReplay.options, featuredHeroes: ['chiwei'] } },
      baseHash,
    );
    expect(lockedTamper.ok).toBe(false);
    expect(lockedTamper.error).toContain('未解锁');

    const dupTamper = RunelineSim.verifyReplay(
      { ...baseReplay, options: { ...baseReplay.options, featuredHeroes: ['xingren', 'xingren'] } },
      baseHash,
    );
    expect(dupTamper.ok).toBe(false);

    const emptyTamper = RunelineSim.verifyReplay(
      { ...baseReplay, options: { ...baseReplay.options, featuredHeroes: [] } },
      baseHash,
    );
    expect(emptyTamper.ok).toBe(false);

    const overlongTamper = RunelineSim.verifyReplay(
      {
        ...baseReplay,
        options: {
          ...baseReplay.options,
          featuredHeroes: ['jinge', 'chizhu', 'linyan', 'yanzhui', 'hanfeng', 'xingren'],
        },
      },
      baseHash,
    );
    expect(overlongTamper.ok).toBe(false);

    const protoTamper = RunelineSim.verifyReplay(
      {
        ...baseReplay,
        options: { ...baseReplay.options, featuredHeroes: ['toString' as HeroId] },
      },
      baseHash,
    );
    expect(protoTamper.ok).toBe(false);
  });
});
