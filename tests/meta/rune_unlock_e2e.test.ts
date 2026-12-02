import { describe, expect, it } from 'vitest';
import { ALL_HERO_IDS, ALL_RUNE_IDS, RunelineSim, TICK_RATE, type HeroId, type RuneId } from '../../src/sim';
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
  STARTER_UNLOCKED_RUNES,
  getHeroCodexEntries,
  getRuneCodexEntries,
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

describe('M3 Rune Unlock Line & Full 30-Wave Victory Settlement E2E', () => {
  it('completes a full 30-wave victory from fresh 10/24 save, unlocks all 16 heroes & 40 runes, and offers newly unlocked runes in Run 2', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const starterHeroSet = new Set<HeroId>(STARTER_UNLOCKED_HEROES);
    const starterRuneSet = new Set<RuneId>(STARTER_UNLOCKED_RUNES);

    // 1) Fresh save: 24 starter runes unlocked, remaining locked with 0 progress
    const runesBefore = getRuneCodexEntries(store.getData());
    expect(runesBefore).toHaveLength(ALL_RUNE_IDS.length);
    expect(runesBefore.filter((r) => r.unlocked)).toHaveLength(STARTER_UNLOCKED_RUNES.length);
    expect(runesBefore.filter((r) => !r.unlocked)).toHaveLength(
      ALL_RUNE_IDS.length - STARTER_UNLOCKED_RUNES.length,
    );
    expect(runesBefore.find((r) => r.id === 'rune_highland_crown')?.unlocked).toBe(false);
    expect(runesBefore.find((r) => r.id === 'rune_star_resonance')?.unlocked).toBe(false);

    // 2) Play real full 30-wave runs from fresh 10/24 pool until we hit an authentic Wave 30 victory
    let winningSim: RunelineSim | null = null;
    const candidateSeeds = [202611, 202612, 202613, 202614, 202615, 202616, 202617, 202618, 202619, 202620];
    const arch = BUILD_ARCHETYPES.flame_choke;

    for (const seed of candidateSeeds) {
      const sim = new RunelineSim(seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: store.getUnlockedHeroes(),
        unlockedRunes: store.getUnlockedRunes(),
      });
      expect(sim.getSnapshot().draft!.candidates.every((h) => starterHeroSet.has(h))).toBe(true);
      performDraft(sim, arch);

      let guard = 0;
      while (guard++ < 150) {
        const snap = sim.getSnapshot();
        if (snap.phase === 'victory' || snap.phase === 'defeat') break;
        if (snap.phase === 'reward') {
          for (const c of snap.rewardChoices) {
            if (c.kind === 'hero' && c.heroId) expect(starterHeroSet.has(c.heroId)).toBe(true);
            if (c.kind === 'rune' && c.runeId) expect(starterRuneSet.has(c.runeId)).toBe(true);
          }
          performRewardPick(sim, arch);
          continue;
        }
        if (snap.phase === 'prep') {
          arrangeBoardPlacement(sim, arch, 'optimal');
          expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
          let ticks = 0;
          while (ticks < TICK_RATE * 180) {
            sim.step(6);
            ticks += 6;
            sim.drainEvents();
            if (sim.getSnapshot().phase !== 'wave') break;
            decideAndCastUlt(sim, 'smart_ult');
          }
        }
      }

      if (sim.getSnapshot().phase === 'victory') {
        winningSim = sim;
        break;
      }
    }

    expect(winningSim).not.toBeNull();
    const winSnap = winningSim!.getSnapshot();
    expect(winSnap.phase).toBe('victory');
    expect(winSnap.wave).toBe(30);
    expect(winSnap.baseHp).toBeGreaterThan(0);

    // Verify full 30-wave victory replay bit-exactly
    const winHash = winningSim!.getStateHash();
    const winReplay = winningSim!.exportReplay();
    expect(RunelineSim.verifyReplay(winReplay, winHash).ok).toBe(true);

    // Record completed 30-wave victory -> unlocks ALL 6 heroes (16/16) & ALL 16 runes (40/40)
    const outcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: winSnap,
      stateHash: winHash,
      replay: winReplay,
      nowMs: 1795875000000,
    });
    expect(outcome.newlyUnlockedHeroes).toHaveLength(ALL_HERO_IDS.length - STARTER_UNLOCKED_HEROES.length);
    expect(outcome.newlyUnlockedRunes).toHaveLength(ALL_RUNE_IDS.length - STARTER_UNLOCKED_RUNES.length);

    const reloaded = new MetaProgressStore(storage);
    expect(getHeroCodexEntries(reloaded.getData()).every((h) => h.unlocked)).toBe(true);
    expect(getRuneCodexEntries(reloaded.getData()).every((r) => r.unlocked)).toBe(true);
    expect(reloaded.getUnlockedRunes()).toHaveLength(ALL_RUNE_IDS.length);

    // 3) Run 2: Previously locked runes now actually appear in real post-wave 3-choose-1 offers!
    const lockedRuneIds = new Set<RuneId>(
      runesBefore.filter((r) => !r.unlocked).map((r) => r.id),
    );
    let sawNewlyUnlockedRune = false;
    for (let s = 1; s <= 15 && !sawNewlyUnlockedRune; s++) {
      const sim2 = new RunelineSim(70000 + s, {
        starterHeroes: ['jinge', 'chizhu', 'linyan'],
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: reloaded.getUnlockedHeroes(),
        unlockedRunes: reloaded.getUnlockedRunes(),
      });
      sim2.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 65 && sim2.getSnapshot().phase === 'wave'; t++) {
        sim2.step(1);
      }
      const rewardSnap = sim2.getSnapshot();
      expect(rewardSnap.phase).toBe('reward');
      if (rewardSnap.rewardChoices.some((c) => c.runeId && lockedRuneIds.has(c.runeId))) {
        sawNewlyUnlockedRune = true;
      }
    }
    expect(sawNewlyUnlockedRune).toBe(true);
  }, 20_000);
});
