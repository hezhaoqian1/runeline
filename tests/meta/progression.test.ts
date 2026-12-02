import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  ALL_TAGS,
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  type HeroId,
  type RuneId,
} from '../../src/sim';
import {
  MAX_CAMPAIGN_PERFECT_ULT_SHARDS,
  MAX_ENDLESS_PERFECT_ULT_SHARDS,
  MAX_LEGACY_BACKFILL_PERFECT_ULT_SHARDS,
  META_MILESTONES,
  META_STORAGE_KEY,
  MetaProgressStore,
  STARTER_INK_SHARDS,
  STARTER_UNLOCKED_HEROES,
  STARTER_UNLOCKED_RUNES,
  computePerfectUltShardBonus,
  estimateRunInkShards,
  formatTimeUntilNextDailyReset,
  getAscensionShardMult,
  getCheapestLockedHeroCost,
  getCheapestLockedRuneCost,
  getDailyChallengeConfig,
  getDailyChallengeDateKey,
  getDailyChallengeMapId,
  getDailyChallengeSeed,
  getDailyChallengeStats,
  getHeroUnlockCost,
  getRuneUnlockCost,
  getNextAscensionGoal,
  hasClearedDifficultyTier,
  isDifficultyUnlocked,
  parseAndVerifyReplayJson,
  serializeReplayBundle,
} from '../../src/meta/storage';
import type { StorageLike } from '../../src/ui/onboarding';
import {
  isRuneCodexFilter,
  renderMetaModalBody,
  type MetaModalViewState,
} from '../../src/ui/metaModal';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('M3: Meta persistence, progressive unlocks, daily challenge, and replay verification', () => {
  it('partitions all 16 heroes and 40 runes cleanly between starter pool and 6 milestones with full tag coverage', () => {
    const unlockedByMilestonesH = META_MILESTONES.flatMap((m) => m.rewardHeroes);
    const unlockedByMilestonesR = META_MILESTONES.flatMap((m) => m.rewardRunes);

    expect(STARTER_UNLOCKED_HEROES).toHaveLength(10);
    expect(unlockedByMilestonesH).toHaveLength(ALL_HERO_IDS.length - STARTER_UNLOCKED_HEROES.length);
    expect(new Set([...STARTER_UNLOCKED_HEROES, ...unlockedByMilestonesH]).size).toBe(
      ALL_HERO_IDS.length,
    );

    expect(STARTER_UNLOCKED_RUNES).toHaveLength(24);
    expect(unlockedByMilestonesR).toHaveLength(ALL_RUNE_IDS.length - STARTER_UNLOCKED_RUNES.length);
    expect(new Set([...STARTER_UNLOCKED_RUNES, ...unlockedByMilestonesR]).size).toBe(
      ALL_RUNE_IDS.length,
    );

    // Every synergy tag has at least 2 starter heroes so Run 1 can activate every 2-tier synergy
    for (const tag of ALL_TAGS) {
      const count = STARTER_UNLOCKED_HEROES.filter((id) => HERO_DEFS[id].tags.includes(tag)).length;
      expect(count).toBeGreaterThanOrEqual(2);
    }
  });

  it('restricts draft and rewards to unlockedHeroes/unlockedRunes and preserves bit-exact replay', () => {
    const allowedHeroes: HeroId[] = ['jinge', 'chizhu', 'linyan', 'yanzhui', 'hanfeng', 'bingzhang'];
    const allowedRunes: RuneId[] = ['rune_ink_weight', 'rune_rapid_brush', 'rune_long_sight', 'rune_keen_blade'];

    const sim = new RunelineSim(8088, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      unlockedHeroes: allowedHeroes,
      unlockedRunes: allowedRunes,
    });

    const draft = sim.getSnapshot().draft!;
    expect(draft.candidates).toHaveLength(5);
    for (const h of draft.candidates) {
      expect(allowedHeroes).toContain(h);
    }

    for (const h of draft.candidates.slice(0, 3)) {
      expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: h })).toBe(true);
    }
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let i = 0; i < TICK_RATE * 65 && sim.getSnapshot().phase === 'wave'; i++) {
      sim.step(1);
    }
    const rewardSnap = sim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    for (const c of rewardSnap.rewardChoices) {
      if (c.kind === 'hero' && c.heroId) expect(allowedHeroes).toContain(c.heroId);
      if (c.kind === 'rune' && c.runeId) expect(allowedRunes).toContain(c.runeId);
    }

    const hash = sim.getStateHash();
    const replay = sim.exportReplay();
    expect(replay.options?.unlockedHeroes).toEqual(allowedHeroes);
    expect(replay.options?.unlockedRunes).toEqual(allowedRunes);

    const verified = RunelineSim.verifyReplay(replay, hash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.stateHash).toBe(hash);

    // Tampering with hash or replay commands must fail verification cleanly
    const badHash = RunelineSim.verifyReplay(replay, '00000000');
    expect(badHash.ok).toBe(false);
    expect(badHash.hashMatched).toBe(false);

    const bundleJson = serializeReplayBundle(replay, hash);
    const parsedOk = parseAndVerifyReplayJson(bundleJson);
    expect(parsedOk.ok).toBe(true);
    expect(parsedOk.stateHash).toBe(hash);

    const tamperedJson = bundleJson.replace(hash, 'deadbeef');
    const parsedBad = parseAndVerifyReplayJson(tamperedJson);
    expect(parsedBad.ok).toBe(false);
    expect(parsedBad.hashMatched).toBe(false);

    // Empty or stripped stateHash in bundle JSON must NEVER bypass hash verification
    const emptyHashRes = parseAndVerifyReplayJson(JSON.stringify({ version: 1, stateHash: '', replay }));
    expect(emptyHashRes.ok).toBe(false);
    expect(emptyHashRes.hashMatched).toBe(false);

    const strippedHashRes = parseAndVerifyReplayJson(JSON.stringify({ version: 1, replay }));
    expect(strippedHashRes.ok).toBe(false);
    expect(strippedHashRes.hashMatched).toBe(false);

    // Excessive totalTicks must be rejected immediately without hanging the thread
    const dosRes = RunelineSim.verifyReplay({ ...replay, totalTicks: 999_999_999 });
    expect(dosRes.ok).toBe(false);
    expect(dosRes.error).toContain('超限');

    // Direct empty expectedHash string must fail verification
    const directEmpty = RunelineSim.verifyReplay(replay, '');
    expect(directEmpty.ok).toBe(false);
    expect(directEmpty.hashMatched).toBe(false);

    // Raw SimReplay JSON without stateHash must NOT bypass parseAndVerifyReplayJson
    const bareReplayRes = parseAndVerifyReplayJson(JSON.stringify(replay));
    expect(bareReplayRes.ok).toBe(false);
    expect(bareReplayRes.hashMatched).toBe(false);

    // Locked hero recruit_hero cheat in draft run must be blocked
    expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'chiwei' })).toBe(false);

    // Prototype chain keys in unlockedHeroes must never enter draftCandidates
    const protoSim = new RunelineSim(8089, {
      enableDraft: true,
      unlockedHeroes: ['toString', 'valueOf', 'constructor', 'hasOwnProperty', 'isPrototypeOf'] as unknown as HeroId[],
    });
    expect(protoSim.getSnapshot().draft!.candidates.every((id) => ALL_HERO_IDS.includes(id))).toBe(true);

    // Excessive commands array must be rejected cleanly with friendly Chinese error
    const bigCmds = Array.from({ length: 20_005 }, () => ({
      tick: 0,
      command: { type: 'swap_slot' as const, fromSlot: 0, toSlot: 1 },
    }));
    const cmdDosRes = RunelineSim.verifyReplay({ seed: 1, totalTicks: 0, commands: bigCmds });
    expect(cmdDosRes.ok).toBe(false);
    expect(cmdDosRes.error).toContain('命令数超限');

    // Debug startWave/starterRunes replay is flagged as non-standard rules
    const debugSim = new RunelineSim(99, { startWave: 30, starterHeroes: ['jinge'], waveSet: 'm1_full' });
    const debugVerify = RunelineSim.verifyReplay(debugSim.exportReplay(), debugSim.getStateHash());
    expect(debugVerify.ok).toBe(true);
    expect(debugVerify.isStandardRules).toBe(false);
  });

  it('persists best wave, run history, milestone unlocks, unlock-all toggle, and daily challenge bests', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(store.getUnlockedHeroes()).toHaveLength(10);
    expect(store.getUnlockedRunes()).toHaveLength(24);

    // Daily seed determinism
    const dateKey = getDailyChallengeDateKey(new Date(2026, 10, 29));
    expect(dateKey).toBe('2026-11-29');
    const dailySeedA = getDailyChallengeSeed('2026-11-29');
    const dailySeedB = getDailyChallengeSeed('2026-11-29');
    const dailySeedNext = getDailyChallengeSeed('2026-11-30');
    expect(dailySeedA).toBe(dailySeedB);
    expect(dailySeedA).not.toBe(dailySeedNext);

    // Run 1: Standard run reaching Wave 6 with 10 perfect ults -> unlocks reach_wave_5, clear_boss_5, perfect_ults_10
    const sim1 = new RunelineSim(9001, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      waveSet: 'm1_full',
      startWave: 6,
    });
    sim1.issueCommand({ type: 'start_wave' });
    sim1.step(TICK_RATE * 2);
    const snap1 = {
      ...sim1.getSnapshot(),
      phase: 'defeat' as const,
      wave: 6,
      baseHp: 0,
      stats: { ...sim1.getSnapshot().stats, enemiesKilled: 48, ultCasts: 12, perfectUlts: 10 },
    };
    const out1 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: snap1,
      stateHash: sim1.getStateHash(),
      replay: sim1.exportReplay(),
      nowMs: 1795860000000,
    });

    expect(out1.isNewBestWave).toBe(true);
    expect(out1.newlyUnlockedMilestones.map((m) => m.id)).toEqual([
      'reach_wave_5',
      'clear_boss_5',
      'perfect_ults_10',
    ]);
    expect(out1.newlyUnlockedHeroes).toEqual(['xingren', 'luodun', 'xuanshu', 'moyu', 'qingsuo']);
    expect(store.getUnlockedHeroes()).toHaveLength(15);
    expect(store.getUnlockedRunes()).toHaveLength(38);

    // Run 2: Daily challenge victory on 2026-11-29 -> unlocks remaining 3 milestones & sets daily record
    const dailySim = new RunelineSim(dailySeedA, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      waveSet: 'm1_full',
      mapId: getDailyChallengeMapId('2026-11-29'),
      startWave: 30,
    });
    const dailySnap = {
      ...dailySim.getSnapshot(),
      phase: 'victory' as const,
      wave: 30,
      baseHp: 14,
      stats: { ...dailySim.getSnapshot().stats, enemiesKilled: 320, ultCasts: 60, perfectUlts: 42 },
    };
    const out2 = store.recordCompletedRun({
      mode: 'daily',
      dailyDate: '2026-11-29',
      snapshot: dailySnap,
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
      nowMs: 1795863600000,
    });

    expect(out2.isNewDailyBest).toBe(true);
    expect(store.getUnlockedHeroes()).toHaveLength(ALL_HERO_IDS.length);
    expect(store.getUnlockedRunes()).toHaveLength(ALL_RUNE_IDS.length);
    expect(store.getData().victories).toBe(1);
    expect(store.getData().bestWave).toBe(30);
    expect(store.getData().bestVictoryHp).toBe(14);

    // Reload from storage verifies full persistence
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getData().totalRuns).toBe(2);
    expect(reloaded.getData().recentRuns).toHaveLength(2);
    expect(reloaded.getDailyRecord('2026-11-29')?.victory).toBe(true);
    expect(reloaded.getDailyRecord('2026-11-29')?.baseHp).toBe(14);
    expect(reloaded.getUnlockedHeroes()).toHaveLength(ALL_HERO_IDS.length);

    // Reset + unlockAllOverride works cleanly
    reloaded.resetProgress();
    expect(reloaded.getUnlockedHeroes()).toHaveLength(10);
    reloaded.setUnlockAllOverride(true);
    expect(reloaded.getUnlockedHeroes()).toHaveLength(ALL_HERO_IDS.length);
    expect(reloaded.getUnlockedRunes()).toHaveLength(ALL_RUNE_IDS.length);

    // Corrupt persisted JSON with non-finite numbers, prototype keys ("toString"), mismatched daily seed, etc.
    const corruptStorage = new MemoryStorage();
    corruptStorage.setItem(
      'runeline.meta.v1',
      JSON.stringify({
        version: 1,
        totalRuns: null,
        bestWave: 1e309,
        unlockedMilestones: ['toString', 'constructor', 'reach_wave_5'],
        recentRuns: [
          { id: 'bad', seed: 1, heroes: [{ id: 'jinge', star: 99 }], runes: [] },
        ],
        dailyRecords: {
          __proto__: { dateKey: '__proto__', seed: 1 },
          'bad-date': { dateKey: 'bad-date', seed: 1 },
          '2026-11-29': {
            dateKey: '2026-11-29',
            seed: getDailyChallengeSeed('2026-11-28'), // mismatched yesterday seed!
            victory: true,
            waveReached: 30,
            totalWaves: 30,
            baseHp: 20,
            perfectUlts: 50,
            stateHash: 'abcd',
            updatedAt: 1,
          },
        },
      }),
    );
    const sanitized = new MetaProgressStore(corruptStorage);
    expect(sanitized.getData().totalRuns).toBe(0);
    expect(sanitized.getData().bestWave).toBe(0);
    expect(sanitized.getData().unlockedMilestones).toEqual(['reach_wave_5']);
    expect(sanitized.getUnlockedHeroes()).toHaveLength(11); // Must NOT throw TypeError on "toString"!
    expect(sanitized.getData().recentRuns).toHaveLength(0);
    expect(Object.keys(sanitized.getData().dailyRecords)).toHaveLength(0);

    // Midnight mismatch in recordCompletedRun must NOT pollute today's dailyRecords
    const mismatchOutcome = sanitized.recordCompletedRun({
      mode: 'daily',
      dailyDate: '2026-11-29',
      snapshot: { ...dailySnap, seed: getDailyChallengeSeed('2026-11-28') },
      stateHash: 'abc',
      replay: dailySim.exportReplay(),
      nowMs: 1795863700000,
    });
    expect(mismatchOutcome.isNewDailyBest).toBe(false);
    expect(sanitized.getDailyRecord('2026-11-29')).toBeNull();

    // QuotaExceededError fallback trims old recentRuns replays while preserving unlocked milestones!
    const quotaStorage: StorageLike = {
      getItem: (k) => storage.getItem(k),
      setItem: (k, v) => {
        if (v.length > 960) throw new Error('QuotaExceededError');
        storage.setItem(k, v);
      },
    };
    const qStore = new MetaProgressStore(quotaStorage);
    qStore.resetProgress();
    qStore.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...dailySnap, wave: 30, phase: 'victory' },
      stateHash: dailySim.getStateHash(),
      replay: {
        seed: dailySim.seed,
        totalTicks: 50,
        commands: Array.from({ length: 40 }, () => ({
          tick: 0,
          command: { type: 'swap_slot' as const, fromSlot: 0, toSlot: 1 },
        })),
      },
      nowMs: 1795863800000,
    });
    const qReloaded = new MetaProgressStore(quotaStorage);
    expect(qReloaded.getData().victories).toBe(1);
    expect(qReloaded.getUnlockedHeroes()).toHaveLength(ALL_HERO_IDS.length);
    expect(qReloaded.getData().recentRuns).toHaveLength(0); // Trimmed replay blob to fit quota!
  });

  it('filters Rune Codex by unlock status and category, sorting locked runes by milestone order', () => {
    const store = new MetaProgressStore(new MemoryStorage());
    const buildState = (runeFilter: MetaModalViewState['runeFilter']): MetaModalViewState => ({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'runes',
      runeFilter,
      runMode: 'standard',
      todayDailyDate: '2026-11-29',
      dailySeed: getDailyChallengeSeed('2026-11-29'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: store.getUnlockedHeroes().length,
      activeRunePoolCount: store.getUnlockedRunes().length,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });

    const extractRuneIds = (html: string): string[] =>
      Array.from(html.matchAll(/data-codex-rune="([^"]+)"/g), (m) => m[1]!);

    expect(isRuneCodexFilter('locked')).toBe(true);
    expect(isRuneCodexFilter('bogus')).toBe(false);

    // Fresh save: all runes total, 24 unlocked, remaining locked
    expect(extractRuneIds(renderMetaModalBody(buildState('all')))).toHaveLength(ALL_RUNE_IDS.length);
    expect(extractRuneIds(renderMetaModalBody(buildState('unlocked')))).toHaveLength(24);
    const lockedIds = extractRuneIds(renderMetaModalBody(buildState('locked')));
    expect(lockedIds).toHaveLength(ALL_RUNE_IDS.length - 24);
    // Milestone 1 (reach_wave_5) runes appear before Milestone 6 (first_victory) runes!
    expect(lockedIds.slice(0, 3)).toEqual(META_MILESTONES[0]!.rewardRunes);
    expect(lockedIds.slice(-META_MILESTONES[META_MILESTONES.length - 1]!.rewardRunes.length)).toEqual(
      META_MILESTONES[META_MILESTONES.length - 1]!.rewardRunes,
    );

    // Synergy category shows exactly the 6 synergy emblems
    expect(extractRuneIds(renderMetaModalBody(buildState('synergy')))).toHaveLength(6);

    // When all runes are unlocked (override or completion), 'locked' renders clean empty state
    store.setUnlockAllOverride(true);
    const emptyLockedHtml = renderMetaModalBody(buildState('locked'));
    expect(extractRuneIds(emptyLockedHtml)).toHaveLength(0);
    expect(emptyLockedHtml).toContain(`全部 ${ALL_RUNE_IDS.length} 块符文均已解锁`);
  });

  it('persists and sanitizes per-map difficulty clear medals and renders them in Records tab', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'runeline.meta.v1',
      JSON.stringify({
        version: 1,
        clearedDifficulties: ['toString:normal', 'qingya_trail:bogus', 'qingya_trail:normal'],
      }),
    );
    const store = new MetaProgressStore(storage);
    expect(store.getData().clearedDifficulties).toEqual(['qingya_trail:normal']);

    const sim = new RunelineSim(9090, {
      waveSet: 'm1_full',
      mapId: 'youjian_ravine',
      difficulty: 'ink_tribulation',
    });
    const winSnap = { ...sim.getSnapshot(), phase: 'victory' as const, wave: 30 };
    store.recordCompletedRun({
      mode: 'standard',
      snapshot: winSnap,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1795890000000,
    });

    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getData().clearedDifficulties).toEqual([
      'qingya_trail:normal',
      'youjian_ravine:ink_tribulation',
    ]);
    const html = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-29',
      dailySeed: getDailyChallengeSeed('2026-11-29'),
      metaData: reloaded.getData(),
      unlockedHeroCount: reloaded.getUnlockedHeroes().length,
      unlockedRuneCount: reloaded.getUnlockedRunes().length,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(html).toContain('青崖·1层·寻常 ✓');
    expect(html).toContain('幽涧·2层·墨劫 ✓');
    expect(html).toContain('diff-ink_tribulation');
    expect(html).toContain('飞升阶梯');
    expect(html).toContain('全部 3 层飞升已解锁');
  });

  it('enforces progressive Ascension tier unlocks (1 -> 2 -> 3), computes next-tier goal, and supports legacy saves & unlockAllOverride', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    // Fresh save: only 1层·寻常 unlocked; next goal points to 2层·墨劫
    expect(isDifficultyUnlocked(store.getData(), 'normal')).toBe(true);
    expect(isDifficultyUnlocked(store.getData(), 'ink_tribulation')).toBe(false);
    expect(isDifficultyUnlocked(store.getData(), 'abyss_seal')).toBe(false);
    const goal1 = getNextAscensionGoal(store.getData());
    expect(goal1?.nextTier).toBe('ink_tribulation');
    expect(goal1?.tierLabel).toBe('2层·墨劫');
    expect(goal1?.conditionDesc).toContain('1层·寻常');

    // Clear 1层·寻常 on qingya_trail -> unlocks 2层·墨劫 across all maps, 3层·绝境 still locked!
    const sim1 = new RunelineSim(9101, { waveSet: 'm1_full', difficulty: 'normal' });
    const out1 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...sim1.getSnapshot(), phase: 'victory' as const, wave: 30 },
      stateHash: sim1.getStateHash(),
      replay: sim1.exportReplay(),
      nowMs: 1795890001000,
    });
    expect(out1.newlyUnlockedDifficulty).toBe('ink_tribulation');
    expect(hasClearedDifficultyTier(store.getData(), 'normal')).toBe(true);
    expect(isDifficultyUnlocked(store.getData(), 'ink_tribulation')).toBe(true);
    expect(isDifficultyUnlocked(store.getData(), 'abyss_seal')).toBe(false);
    const goal2 = getNextAscensionGoal(store.getData());
    expect(goal2?.nextTier).toBe('abyss_seal');
    expect(goal2?.tierLabel).toBe('3层·绝境');
    expect(goal2?.conditionDesc).toContain('2层·墨劫');

    // Repeat clear of 1层·寻常 on youjian_ravine is idempotent (must NOT emit duplicate newlyUnlockedDifficulty)
    const sim1b = new RunelineSim(9103, {
      waveSet: 'm1_full',
      mapId: 'youjian_ravine',
      difficulty: 'normal',
    });
    const out1b = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...sim1b.getSnapshot(), phase: 'victory' as const, wave: 30 },
      stateHash: sim1b.getStateHash(),
      replay: sim1b.exportReplay(),
      nowMs: 1795890001500,
    });
    expect(out1b.newlyUnlockedDifficulty).toBeNull();

    // Clear 2层·墨劫 on youjian_ravine -> unlocks 3层·绝境, next goal becomes null!
    const sim2 = new RunelineSim(9102, {
      waveSet: 'm1_full',
      mapId: 'youjian_ravine',
      difficulty: 'ink_tribulation',
    });
    const out2 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...sim2.getSnapshot(), phase: 'victory' as const, wave: 30 },
      stateHash: sim2.getStateHash(),
      replay: sim2.exportReplay(),
      nowMs: 1795890002000,
    });
    expect(out2.newlyUnlockedDifficulty).toBe('abyss_seal');
    expect(isDifficultyUnlocked(store.getData(), 'abyss_seal')).toBe(true);
    expect(getNextAscensionGoal(store.getData())).toBeNull();

    // Daily Challenge victory alone must NOT unlock standard 2层·墨劫
    const dailyOnlyStore = new MetaProgressStore(new MemoryStorage());
    const dailyDate = '2026-11-29';
    const dailySim = new RunelineSim(getDailyChallengeSeed(dailyDate), {
      waveSet: 'm1_full',
      mapId: getDailyChallengeMapId(dailyDate),
    });
    const dailyOut = dailyOnlyStore.recordCompletedRun({
      mode: 'daily',
      dailyDate,
      snapshot: { ...dailySim.getSnapshot(), phase: 'victory' as const, wave: 30 },
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
      nowMs: 1795890003000,
    });
    expect(dailyOut.newlyUnlockedDifficulty).toBeNull();
    expect(isDifficultyUnlocked(dailyOnlyStore.getData(), 'ink_tribulation')).toBe(false);

    // Pre-M5 legacy save (no clearedDifficulties key yet) with victories=1 migrates cleanly to unlock 2层·墨劫
    const legacyStorage = new MemoryStorage();
    legacyStorage.setItem(META_STORAGE_KEY, JSON.stringify({ version: 1, victories: 1 }));
    const legacyStore = new MetaProgressStore(legacyStorage);
    expect(isDifficultyUnlocked(legacyStore.getData(), 'ink_tribulation')).toBe(true);
    expect(isDifficultyUnlocked(legacyStore.getData(), 'abyss_seal')).toBe(false);

    // unlockAllOverride unlocks all 3 tiers immediately on a fresh save
    const freshStore = new MetaProgressStore(new MemoryStorage());
    freshStore.setUnlockAllOverride(true);
    expect(isDifficultyUnlocked(freshStore.getData(), 'ink_tribulation')).toBe(true);
    expect(isDifficultyUnlocked(freshStore.getData(), 'abyss_seal')).toBe(true);
    expect(getNextAscensionGoal(freshStore.getData())).toBeNull();
  });

  it('supports Ink Shard direct hero unlocks, shard earnings, legacy save migration, sanitization, and Codex unlock CTA rendering', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(store.getData().inkShards).toBe(STARTER_INK_SHARDS);
    expect(getHeroUnlockCost('xingren')).toBe(60);
    expect(getHeroUnlockCost('jinge')).toBeNull();

    // Starter hero & insufficient shards are rejected cleanly without mutating balance
    expect(store.unlockHeroWithShards('jinge').ok).toBe(false);
    expect(store.unlockHeroWithShards('chiwei').ok).toBe(false);
    expect(store.getData().inkShards).toBe(STARTER_INK_SHARDS);

    // Codex UI renders actionable unlock button for affordable hero (xingren) and disabled button for unaffordable hero (chiwei)
    const beforeHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-29',
      dailySeed: getDailyChallengeSeed('2026-11-29'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(beforeHtml).toContain('data-unlock-hero="xingren"');
    expect(beforeHtml).toContain('消耗 60 墨晶 · 立即解锁');
    expect(beforeHtml).toMatch(/data-unlock-hero="chiwei"\s+disabled/);

    // Unlock xingren -> shards drop 60 -> 0, duplicate unlock rejected
    const res = store.unlockHeroWithShards('xingren');
    expect(res.ok).toBe(true);
    expect(store.getData().inkShards).toBe(0);
    expect(store.unlockHeroWithShards('xingren').ok).toBe(false);

    // Codex UI now shows unlocked xingren + spotlight badge + restart CTA + feedback strip
    const afterHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-29',
      dailySeed: getDailyChallengeSeed('2026-11-29'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      unlockFeedback: '✓ 已消耗 60 墨晶永久解锁英雄「星刃」',
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(afterHtml).toContain('墨晶解锁 ✓');
    expect(afterHtml).toContain('下局亮相');
    expect(afterHtml).toContain('携新英雄重开一局');
    expect(afterHtml).toContain('meta-unlock-feedback');

    // Completing a Wave 5 run earns Ink Shards and does NOT double-report already-unlocked xingren
    const sim = new RunelineSim(9301, { waveSet: 'm1_full', startWave: 5 });
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: {
        ...sim.getSnapshot(),
        phase: 'defeat',
        wave: 5,
        baseHp: 0,
        stats: { ...sim.getSnapshot().stats, perfectUlts: 4 },
      },
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1795899000000,
    });
    expect(out.inkShardsEarned).toBe(5 * 15 + 4 * 5 + 30); // 125 run shards
    expect(out.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_first_blood');
    expect(out.achievementShardsEarned).toBe(25);
    expect(store.getData().inkShards).toBe(125 + out.achievementShardsEarned);
    expect(out.newlyUnlockedHeroes).toEqual([]); // xingren already permanently unlocked!
    expect(out.newlyUnlockedRunes).toHaveLength(3); // milestone runes still granted!

    // Sanitization drops invalid/prototype/locked entries in manualUnlockedHeroes & pendingSpotlightHeroes
    const dirtyStorage = new MemoryStorage();
    dirtyStorage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        bestWave: 10,
        victories: 0,
        totalPerfectUlts: 2,
        manualUnlockedHeroes: ['toString', 'jinge', 'luodun', 'luodun'],
        pendingSpotlightHeroes: ['chiwei', 'luodun', 'constructor', 'jinge'],
      }),
    );
    const clean = new MetaProgressStore(dirtyStorage);
    expect(clean.getData().manualUnlockedHeroes).toEqual(['luodun']);
    expect(clean.getData().pendingSpotlightHeroes).toEqual(['luodun']); // chiwei wasn't unlocked -> dropped!
    // Legacy save without inkShards key backfills deterministically
    expect(clean.getData().inkShards).toBe(STARTER_INK_SHARDS + 10 * 15 + 2 * 5);
  });

  it('estimates in-run Ink Shards consistently with settlement and computes cheapest locked hero cost', () => {
    const store = new MetaProgressStore(new MemoryStorage());
    // Fresh save: cheapest locked hero is xingren (60 shards)
    expect(getCheapestLockedHeroCost(store.getData())).toBe(60);
    expect(store.unlockHeroWithShards('xingren').ok).toBe(true);
    // Next cheapest is luodun (80 shards)
    expect(getCheapestLockedHeroCost(store.getData())).toBe(80);

    // Unlock all 6 locked heroes via victory settlement -> cheapest becomes null
    const winSim = new RunelineSim(9310, { waveSet: 'm1_full', startWave: 30 });
    const winSnap = {
      ...winSim.getSnapshot(),
      phase: 'victory' as const,
      wave: 30,
      stats: { ...winSim.getSnapshot().stats, perfectUlts: 12 },
    };
    expect(estimateRunInkShards(winSnap)).toBe(30 * 15 + 12 * 5 + 100); // 610

    const wave1PrepSim = new RunelineSim(9311, { waveSet: 'm1_full' });
    expect(estimateRunInkShards(wave1PrepSim.getSnapshot())).toBe(20); // floor 20 on Wave 1

    const wave6Snap = {
      ...wave1PrepSim.getSnapshot(),
      phase: 'reward' as const,
      wave: 6,
      stats: { ...wave1PrepSim.getSnapshot().stats, perfectUlts: 5 },
    };
    expect(estimateRunInkShards(wave6Snap)).toBe(6 * 15 + 5 * 5); // 115

    const endlessSnap = {
      ...winSnap,
      phase: 'prep' as const,
      endlessMode: true,
      wave: 34,
    };
    expect(estimateRunInkShards(endlessSnap)).toBe(4 * 12); // 48 endless wave bonus

    store.recordCompletedRun({
      mode: 'standard',
      snapshot: winSnap,
      stateHash: winSim.getStateHash(),
      replay: winSim.exportReplay(),
      nowMs: 1795900000000,
    });
    expect(getCheapestLockedHeroCost(store.getData())).toBeNull();
    expect(getCheapestLockedRuneCost(store.getData())).toBeNull();
  });

  it('unlocks locked runes via Ink Shards, spotlights them on Wave 1 reward, and validates featuredRunes in verifyReplay', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(store.getUnlockedRunes()).toHaveLength(24);
    expect(getRuneUnlockCost('rune_highland_crown')).toBe(40);
    expect(getCheapestLockedRuneCost(store.getData())).toBe(40);

    // Reject starter rune & prototype key & unaffordable rune
    expect(store.unlockRuneWithShards('rune_cinder_oil').ok).toBe(false);
    expect(store.unlockRuneWithShards('toString' as unknown as RuneId).ok).toBe(false);
    expect(store.unlockRuneWithShards('rune_star_resonance').ok).toBe(false); // needs 110 > 60

    // Before unlock: Rune Codex shows 40-shard buy button
    const beforeHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'runes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-30',
      dailySeed: getDailyChallengeSeed('2026-11-30'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(beforeHtml).toContain('消耗 40 墨晶 · 立即解锁');
    expect(beforeHtml).toContain('data-unlock-rune="rune_highland_crown"');

    // Unlock rune_highland_crown (40 shards -> 20 remaining)
    const buy = store.unlockRuneWithShards('rune_highland_crown');
    expect(buy).toEqual({
      ok: true,
      runeId: 'rune_highland_crown',
      cost: 40,
      remainingShards: 20,
    });
    expect(store.getUnlockedRunes()).toHaveLength(25);
    expect(store.getUnlockedRunes()).toContain('rune_highland_crown');
    expect(store.getPendingSpotlightRunes()).toEqual(['rune_highland_crown']);
    // Double purchase blocked cleanly
    expect(store.unlockRuneWithShards('rune_highland_crown').ok).toBe(false);

    // Persists across reload & updates Codex UI
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getData().inkShards).toBe(20);
    expect(reloaded.getUnlockedRunes()).toContain('rune_highland_crown');
    expect(reloaded.getPendingSpotlightRunes()).toEqual(['rune_highland_crown']);
    const afterHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'runes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-30',
      dailySeed: getDailyChallengeSeed('2026-11-30'),
      metaData: reloaded.getData(),
      unlockedHeroCount: reloaded.getUnlockedHeroes().length,
      unlockedRuneCount: reloaded.getUnlockedRunes().length,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      unlockFeedback: '✓ 已消耗 40 墨晶永久解锁符文「高台镇印符」',
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(afterHtml).toContain('墨晶解锁 ✓');
    expect(afterHtml).toContain('下局亮相');
    expect(afterHtml).toContain('携新符文重开一局');

    // Restarting with featuredRunes GUARANTEES rune_highland_crown appears in Wave 1 3-choose-1 & replays bit-exact
    const sim = new RunelineSim(9401, {
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      unlockedRunes: reloaded.getUnlockedRunes(),
      featuredRunes: reloaded.getPendingSpotlightRunes(),
    });
    const preHash = sim.getStateHash();
    expect(RunelineSim.verifyReplay(sim.exportReplay(), preHash).ok).toBe(true);
    sim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 100 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
    }
    const rewardSnap = sim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    expect(rewardSnap.rewardChoices.some((c) => c.runeId === 'rune_highland_crown')).toBe(true);
    const postHash = sim.getStateHash();
    const postVerify = RunelineSim.verifyReplay(sim.exportReplay(), postHash);
    expect(postVerify.ok).toBe(true);

    // Reroll after spotlight is NOT locked by featuredRunes and remains bit-exact replayable
    expect(sim.issueCommand({ type: 'reroll_reward' })).toBe(true);
    const rerollHash = sim.getStateHash();
    expect(RunelineSim.verifyReplay(sim.exportReplay(), rerollHash).ok).toBe(true);

    // Standard-rule featuredRunes run keeps isStandardRules === true
    const stdFeatured = new RunelineSim(9402, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: reloaded.getUnlockedHeroes(),
      unlockedRunes: reloaded.getUnlockedRunes(),
      featuredRunes: reloaded.getPendingSpotlightRunes(),
    });
    const stdVr = RunelineSim.verifyReplay(stdFeatured.exportReplay(), stdFeatured.getStateHash());
    expect(stdVr.ok).toBe(true);
    expect(stdVr.isStandardRules).toBe(true);

    // Omitting featuredRunes, passing empty [], or passing only locked runes all produce identical baseline hash
    const baseUndefined = new RunelineSim(9401, {
      waveSet: 'm1_full',
      enableRewards: true,
      unlockedRunes: reloaded.getUnlockedRunes(),
    });
    const baseEmpty = new RunelineSim(9401, {
      waveSet: 'm1_full',
      enableRewards: true,
      unlockedRunes: reloaded.getUnlockedRunes(),
      featuredRunes: [],
    });
    const baseLockedOnly = new RunelineSim(9401, {
      waveSet: 'm1_full',
      enableRewards: true,
      unlockedRunes: reloaded.getUnlockedRunes(),
      featuredRunes: ['rune_star_resonance'], // locked -> stripped cleanly
    });
    expect(baseEmpty.getStateHash()).toBe(baseUndefined.getStateHash());
    expect(baseLockedOnly.getStateHash()).toBe(baseUndefined.getStateHash());
    expect(baseLockedOnly.exportReplay().options?.featuredRunes).toBeUndefined();

    // verifyReplay rejects tampered featuredRunes (empty, dup, >3, prototype, locked)
    const validReplay = sim.exportReplay();
    for (const badFeatured of [
      [],
      ['rune_highland_crown', 'rune_highland_crown'],
      ['rune_highland_crown', 'rune_cinder_oil', 'rune_choke_blast', 'rune_spring_surge'],
      ['toString'],
      ['rune_star_resonance'], // locked (not in unlockedRunes)
    ]) {
      const badReplay = {
        ...validReplay,
        options: {
          ...validReplay.options,
          featuredRunes: badFeatured as unknown as RuneId[],
        },
      };
      expect(RunelineSim.verifyReplay(badReplay).ok).toBe(false);
    }

    // Marking spotlight rune seen clears pendingSpotlightRunes
    reloaded.markSpotlightRunesSeen(['rune_highland_crown']);
    expect(reloaded.getPendingSpotlightRunes()).toEqual([]);

    // Completing Wave 5 milestone does NOT double-report already shard-unlocked rune_highland_crown
    const out = reloaded.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...rewardSnap, phase: 'defeat', wave: 5, baseHp: 0 },
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1795905000000,
    });
    expect(out.newlyUnlockedRunes).not.toContain('rune_highland_crown');
    expect(out.newlyUnlockedRunes).toEqual(['rune_first_strike', 'rune_wave_charge']);
    expect(reloaded.getPendingSpotlightRunes()).toEqual(['rune_first_strike', 'rune_wave_charge']);

    // Sanitization drops invalid/prototype/starter/unowned rune entries on load
    const dirty = new MemoryStorage();
    dirty.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        manualUnlockedRunes: ['toString', 'rune_cinder_oil', 'rune_jade_repair', 'rune_jade_repair'],
        pendingSpotlightRunes: ['rune_star_resonance', 'rune_jade_repair', 'constructor', 'rune_cinder_oil'],
      }),
    );
    const cleaned = new MetaProgressStore(dirty);
    expect(cleaned.getData().manualUnlockedRunes).toEqual(['rune_jade_repair']);
    expect(cleaned.getData().pendingSpotlightRunes).toEqual(['rune_jade_repair']);
  });

  it('caps per-run perfect-ult Ink Shards and applies Ascension shard multipliers consistently', () => {
    expect(computePerfectUltShardBonus(10, false)).toBe(50);
    expect(computePerfectUltShardBonus(400, false)).toBe(MAX_CAMPAIGN_PERFECT_ULT_SHARDS);
    expect(computePerfectUltShardBonus(120, true)).toBe(MAX_ENDLESS_PERFECT_ULT_SHARDS);
    expect(getAscensionShardMult('normal')).toBe(1.0);
    expect(getAscensionShardMult('ink_tribulation')).toBe(1.2);
    expect(getAscensionShardMult('abyss_seal')).toBe(1.4);

    // 1. Campaign high-ult victory caps perfect-ult shards at 150 (30*15 + 150 + 100 = 700, NOT 2550!)
    const store = new MetaProgressStore(new MemoryStorage());
    const simNormal = new RunelineSim(9501, { waveSet: 'm1_full', startWave: 30 });
    const highUltWinSnap = {
      ...simNormal.getSnapshot(),
      phase: 'victory' as const,
      wave: 30,
      stats: { ...simNormal.getSnapshot().stats, perfectUlts: 400 },
    };
    expect(estimateRunInkShards(highUltWinSnap)).toBe(700);
    const outNormal = store.recordCompletedRun({
      mode: 'standard',
      snapshot: highUltWinSnap,
      stateHash: simNormal.getStateHash(),
      replay: simNormal.exportReplay(),
      nowMs: 1795910000000,
    });
    // 700 base + 6 milestones * 30 = 880
    expect(outNormal.inkShardsEarned).toBe(700 + 6 * 30);

    // 2. Ascension 2 (墨劫 ×1.2) and Ascension 3 (绝境 ×1.4) apply consistently without double-scaling milestones
    const simAsc2 = new RunelineSim(9502, {
      waveSet: 'm1_full',
      startWave: 30,
      difficulty: 'ink_tribulation',
    });
    const asc2WinSnap = {
      ...simAsc2.getSnapshot(),
      phase: 'victory' as const,
      wave: 30,
      stats: { ...simAsc2.getSnapshot().stats, perfectUlts: 400 },
    };
    expect(estimateRunInkShards(asc2WinSnap)).toBe(Math.round(700 * 1.2)); // 840
    const outAsc2 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: asc2WinSnap,
      stateHash: simAsc2.getStateHash(),
      replay: simAsc2.exportReplay(),
      nowMs: 1795911000000,
    });
    expect(outAsc2.inkShardsEarned).toBe(840); // all milestones already unlocked

    const simAsc3 = new RunelineSim(9503, {
      waveSet: 'm1_full',
      startWave: 30,
      difficulty: 'abyss_seal',
    });
    const asc3WinSnap = {
      ...simAsc3.getSnapshot(),
      phase: 'victory' as const,
      wave: 30,
      stats: { ...simAsc3.getSnapshot().stats, perfectUlts: 400 },
    };
    expect(estimateRunInkShards(asc3WinSnap)).toBe(Math.round(700 * 1.4)); // 980

    // 3. Endless continuation segment caps deltaPerfectUlts shards at 100 and scales by Ascension mult
    const endlessContSnap = {
      ...asc2WinSnap,
      phase: 'defeat' as const,
      endlessMode: true,
      wave: 35,
      baseHp: 0,
      stats: { ...asc2WinSnap.stats, perfectUlts: 550 }, // delta = 150 -> capped at 100 shards
    };
    expect(estimateRunInkShards(endlessContSnap)).toBe(Math.round(5 * 12 * 1.2)); // 72
    const outEndless = store.recordCompletedRun({
      mode: 'standard',
      snapshot: endlessContSnap,
      stateHash: simAsc2.getStateHash(),
      replay: simAsc2.exportReplay(),
      continuationBase: {
        recordId: outAsc2.record.id,
        enemiesKilled: outAsc2.record.enemiesKilled,
        perfectUlts: outAsc2.record.perfectUlts,
      },
      nowMs: 1795912000000,
    });
    expect(outEndless.inkShardsEarned).toBe(Math.round((5 * 12 + MAX_ENDLESS_PERFECT_ULT_SHARDS) * 1.2)); // 192

    // 4. Legacy save backfill caps huge totalPerfectUlts cleanly
    const legacy = new MemoryStorage();
    legacy.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        bestWave: 30,
        victories: 1,
        totalPerfectUlts: 500,
      }),
    );
    const loadedLegacy = new MetaProgressStore(legacy);
    expect(loadedLegacy.getData().inkShards).toBe(
      STARTER_INK_SHARDS + 30 * 15 + MAX_LEGACY_BACKFILL_PERFECT_ULT_SHARDS + 100,
    );

    // 5. Fresh store on Ascension 2 verifies milestone bonus (+30 each) is NOT double-scaled by 1.2x
    const freshAsc2Store = new MetaProgressStore(new MemoryStorage());
    const freshAsc2Out = freshAsc2Store.recordCompletedRun({
      mode: 'standard',
      snapshot: asc2WinSnap,
      stateHash: simAsc2.getStateHash(),
      replay: simAsc2.exportReplay(),
      nowMs: 1795913000000,
    });
    expect(freshAsc2Out.inkShardsEarned).toBe(Math.round(700 * 1.2) + 6 * 30); // 840 + 180 = 1020
  });

  it('persists pendingSpotlightDifficulties across reload, sanitizes unearned/bogus entries, and consumes on selection', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    expect(store.getPendingSpotlightDifficulties()).toEqual([]);

    // Clearing Wave 30 on normal unlocks ink_tribulation and queues it for next-run Draft spotlight
    const winSim = new RunelineSim(9550, { waveSet: 'm1_full', startWave: 30 });
    const winSnap = { ...winSim.getSnapshot(), phase: 'victory' as const, wave: 30 };
    const out1 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: winSnap,
      stateHash: winSim.getStateHash(),
      replay: winSim.exportReplay(),
      nowMs: 1795920000000,
    });
    expect(out1.newlyUnlockedDifficulty).toBe('ink_tribulation');
    expect(store.getPendingSpotlightDifficulties()).toEqual(['ink_tribulation']);

    // Survives full storage reload (F5 persistence)
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getPendingSpotlightDifficulties()).toEqual(['ink_tribulation']);

    // Hidden while unlockAllOverride is active, preserved when turned back off, and cleared once seen
    reloaded.setUnlockAllOverride(true);
    expect(reloaded.getPendingSpotlightDifficulties()).toEqual([]);
    reloaded.setUnlockAllOverride(false);
    expect(reloaded.getPendingSpotlightDifficulties()).toEqual(['ink_tribulation']);
    reloaded.markSpotlightDifficultySeen('ink_tribulation');
    expect(reloaded.getPendingSpotlightDifficulties()).toEqual([]);
    expect(new MetaProgressStore(storage).getPendingSpotlightDifficulties()).toEqual([]);

    // Sanitization drops normal, prototype keys, duplicates, and unearned abyss_seal
    const dirty = new MemoryStorage();
    dirty.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        clearedDifficulties: ['qingya_trail:normal'],
        pendingSpotlightDifficulties: [
          'normal',
          'toString',
          'abyss_seal',
          'ink_tribulation',
          'ink_tribulation',
        ],
      }),
    );
    const cleaned = new MetaProgressStore(dirty);
    expect(cleaned.getData().pendingSpotlightDifficulties).toEqual(['ink_tribulation']);
  });

  it('M7-1: rotates daily maps deterministically, guarantees identical opening/rewards for same date, and computes daily streaks & dashboard HTML', () => {
    // 1. Consecutive 5 days deterministically cover all 5 mountain maps without repeating adjacent days
    const m1 = getDailyChallengeMapId('2026-11-30');
    const m2 = getDailyChallengeMapId('2026-12-01');
    const m3 = getDailyChallengeMapId('2026-12-02');
    const m4 = getDailyChallengeMapId('2026-12-03');
    const m5 = getDailyChallengeMapId('2026-12-04');
    const m6 = getDailyChallengeMapId('2026-12-05');
    expect(new Set([m1, m2, m3, m4, m5]).size).toBe(5);
    expect(m6).toBe(m1);

    // 2. Two independent Daily sims on the same date produce bit-exact identical 5-choose-3 candidates, map, Wave 1 combat, and reward offers
    const cfg = getDailyChallengeConfig('2026-12-01');
    expect(cfg.seed).toBe(getDailyChallengeSeed('2026-12-01'));
    expect(cfg.mapId).toBe(m2);
    expect(cfg.difficulty).toBe('normal');

    const simA = new RunelineSim(cfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: cfg.mapId,
    });
    const simB = new RunelineSim(cfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: cfg.mapId,
    });
    const candA = simA.getSnapshot().draft!.candidates;
    const candB = simB.getSnapshot().draft!.candidates;
    expect(candA).toHaveLength(5);
    expect(candA).toEqual(candB);

    for (const h of candA.slice(0, 3)) {
      expect(simA.issueCommand({ type: 'pick_draft_hero', heroId: h })).toBe(true);
      expect(simB.issueCommand({ type: 'pick_draft_hero', heroId: h })).toBe(true);
    }
    expect(simA.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(simB.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let i = 0; i < TICK_RATE * 65 && simA.getSnapshot().phase === 'wave'; i++) {
      simA.step(1);
      simB.step(1);
    }
    expect(simA.getSnapshot().phase).toBe('reward');
    expect(simA.getSnapshot().rewardChoices).toEqual(simB.getSnapshot().rewardChoices);
    expect(simA.getStateHash()).toBe(simB.getStateHash());

    // Different day produces different fixed seed & opening
    const nextCfg = getDailyChallengeConfig('2026-12-02');
    expect(nextCfg.seed).not.toBe(cfg.seed);
    expect(nextCfg.mapId).not.toBe(cfg.mapId);

    // 3. Streak & recent daily history calculation + MetaModal daily dashboard rendering
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    for (const [dKey, victory, wave] of [
      ['2026-11-28', false, 14],
      ['2026-11-29', true, 30],
      ['2026-11-30', false, 22],
    ] as const) {
      const c = getDailyChallengeConfig(dKey);
      const s = new RunelineSim(c.seed, {
        waveSet: 'm1_full',
        mapId: c.mapId,
        startWave: wave,
        starterHeroes: ['jinge', 'chizhu', 'linyan'],
      });
      const snap = {
        ...s.getSnapshot(),
        phase: victory ? ('victory' as const) : ('defeat' as const),
        wave,
        baseHp: victory ? 18 : 0,
      };
      store.recordCompletedRun({
        mode: 'daily',
        dailyDate: dKey,
        snapshot: snap,
        stateHash: s.getStateHash(),
        replay: s.exportReplay(),
      });
    }

    const statsSameDay = getDailyChallengeStats(store.getData(), '2026-11-30');
    expect(statsSameDay.totalDaysPlayed).toBe(3);
    expect(statsSameDay.totalDaysCleared).toBe(1);
    expect(statsSameDay.currentStreak).toBe(3);
    expect(statsSameDay.todayRecord?.waveReached).toBe(22);
    expect(statsSameDay.todayRecord?.mapId).toBe(getDailyChallengeMapId('2026-11-30'));
    expect(statsSameDay.recentRecords.map((r) => r.dateKey)).toEqual([
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
    ]);

    // Carried streak on next morning (2026-12-01 before playing today) stays 3; skips a day (2026-12-02) resets to 0
    expect(getDailyChallengeStats(store.getData(), '2026-12-01').currentStreak).toBe(3);
    expect(getDailyChallengeStats(store.getData(), '2026-12-02').currentStreak).toBe(0);

    // Midnight countdown helper
    expect(formatTimeUntilNextDailyReset(new Date(2026, 10, 30, 18, 0, 0))).toBe('06时00分');
    expect(formatTimeUntilNextDailyReset(new Date(2026, 10, 30, 23, 59, 30))).toBe('00时01分');

    // MetaModal records view shows daily map, fixed seed, streak, and recent daily chips
    const view: MetaModalViewState = {
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'daily',
      todayDailyDate: '2026-11-30',
      dailySeed: getDailyChallengeSeed('2026-11-30'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    };
    const html = renderMetaModalBody(view);
    expect(html).toContain(`种子 #${getDailyChallengeSeed('2026-11-30')}`);
    expect(html).toContain('累计挑战 3 天 · 通关 1 天 · 连战 3 天');
    expect(html).toContain('meta-daily-history');
    expect(html).toContain('11-29');
    expect(html).toContain('通关✓');
  });
});
