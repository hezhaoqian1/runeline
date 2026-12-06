import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  ALL_ACHIEVEMENT_IDS,
  ENEMY_CODEX_META,
  META_STORAGE_KEY,
  MetaProgressStore,
  PACT_CODEX_META,
  STARTER_INK_SHARDS,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getEnemyCodexEntries,
  getHeroCodexEntries,
  getPactCodexEntries,
  getRuneCodexEntries,
  getDailyChallengeConfig,
  getDailyChallengeSeed,
} from '../../src/meta/storage';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  BOSS_ENEMY_IDS,
  REGULAR_ENEMY_IDS,
  RunelineSim,
  type EndlessPactId,
  type EnemyId,
  type HeroId,
  type MapId,
  type RuneId,
  type SimEvent,
  type SimSnapshot,
} from '../../src/sim';
import type { StorageLike } from '../../src/ui/onboarding';
import {
  isAchievementFilter,
  isCodexSubTab,
  isRuneCodexFilter,
  renderMetaModalBody,
  type AchievementFilter,
  type CodexSubTab,
  type MetaModalViewState,
  type RuneCodexFilter,
} from '../../src/ui/metaModal';

class CountingMemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  public writes = 0;

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeBaseSnapshot(seed = 10101): { sim: RunelineSim; snap: SimSnapshot } {
  const sim = new RunelineSim(seed, {
    enableDraft: true,
    enableRewards: true,
    waveSet: 'm1_full',
  });
  const draft = sim.getSnapshot().draft!;
  for (const heroId of draft.candidates.slice(0, 3)) {
    sim.issueCommand({ type: 'pick_draft_hero', heroId });
  }
  return { sim, snap: sim.getSnapshot() };
}

describe('M10-1: Full discovery codex & achievements data layer', () => {
  it('covers all codex items (21 heroes + 52 runes + 18 enemies + 10 pacts = 101) and 34 achievements with complete metadata', () => {
    expect(ALL_HERO_IDS.length).toBe(21);
    expect(ALL_RUNE_IDS.length).toBe(52);
    expect(ALL_ENEMY_IDS.length).toBe(18);
    expect(REGULAR_ENEMY_IDS.length).toBe(12);
    expect(BOSS_ENEMY_IDS.length).toBe(6);
    expect(ALL_ENDLESS_PACT_IDS.length).toBe(10);
    expect(ACHIEVEMENTS.length).toBe(34);
    expect(new Set(ALL_ACHIEVEMENT_IDS).size).toBe(34);

    for (const enemyId of ALL_ENEMY_IDS) {
      const meta = ENEMY_CODEX_META[enemyId];
      expect(meta.firstWaveHint.length).toBeGreaterThan(2);
      expect(meta.roleTag.length).toBeGreaterThan(1);
      expect(meta.mechanicSummary.length).toBeGreaterThan(8);
      expect(meta.counterTip.length).toBeGreaterThan(8);
    }

    for (const pactId of ALL_ENDLESS_PACT_IDS) {
      const meta = PACT_CODEX_META[pactId];
      expect(meta.unlockHint.length).toBeGreaterThan(4);
      expect(meta.bestFor.length).toBeGreaterThan(8);
    }

    for (const ach of ACHIEVEMENTS) {
      expect(ach.title.length).toBeGreaterThan(1);
      expect(ach.desc.length).toBeGreaterThan(4);
      expect(ach.shardReward).toBeGreaterThanOrEqual(25);
    }

    const store = new MetaProgressStore(new CountingMemoryStorage());
    const summary = getCodexProgressSummary(store.getData());
    expect(summary.totalItems).toBe(101);
    expect(summary.totalDiscovered).toBe(0);
    expect(summary.maps).toEqual({ discovered: 0, total: 5 });
    expect(summary.achievementsTotal).toBe(34);
    expect(summary.achievementsUnlocked).toBe(0);
  });

  it('tracks live hero/rune/enemy/pact discoveries with zero redundant storage writes and triggers live achievements once', () => {
    const storage = new CountingMemoryStorage();
    const store = new MetaProgressStore(storage);
    const { snap } = makeBaseSnapshot(10201);

    // Prep snapshot lights up the 3 drafted heroes on board, not ach_first_blood yet (wave 1 prep)
    const first = store.recordLiveDiscovery(snap);
    expect(first.changed).toBe(true);
    expect(first.newlyDiscoveredHeroes.length).toBe(3);
    expect(first.newlyUnlockedAchievements).toEqual([]);
    expect(storage.writes).toBe(1);

    // Repeating identical snapshot performs ZERO storage writes
    const repeat = store.recordLiveDiscovery(snap);
    expect(repeat.changed).toBe(false);
    expect(storage.writes).toBe(1);

    // HeroCodexEntry.discovered reflects fielded heroes independently of unlock status
    const heroEntries = getHeroCodexEntries(store.getData());
    const discoveredHeroes = heroEntries.filter((e) => e.discovered);
    expect(discoveredHeroes.length).toBe(3);
    expect(heroEntries.filter((e) => e.unlocked && !e.discovered).length).toBeGreaterThan(0);

    // Wave 1 cleared enters realistic reward snapshot (`wave: 2, phase: 'reward'` as RunelineSim advances wave before reward)
    const killEvents: SimEvent[] = [
      {
        type: 'enemy_killed',
        tick: 120,
        enemyId: 1,
        enemyType: 'ink_runner',
        x: 300,
        y: 145,
        killerHeroId: snap.heroes[0]!.id,
      },
      {
        type: 'boss_interrupted',
        tick: 180,
        enemyId: 2,
        enemyType: 'boss_w5_rocklord',
        heroId: snap.heroes[0]!.id,
        x: 420,
        y: 145,
        skillName: '石甲震山',
      },
    ];
    const rewardSnap: SimSnapshot = {
      ...snap,
      phase: 'reward',
      wave: 2,
      bench: [{ instanceId: 99, id: 'moyu', star: 3 }],
      runes: ['rune_ink_weight'],
      synergies: snap.synergies.map((s, idx) =>
        idx === 0 ? { ...s, count: 6, activeTier: 6, nextTier: null } : s,
      ),
      stats: { ...snap.stats, perfectUlts: 15 },
    };
    const liveOut = store.recordLiveDiscovery(rewardSnap, killEvents);
    expect(liveOut.changed).toBe(true);
    expect(liveOut.newlyDiscoveredHeroes).toEqual(['moyu']);
    expect(liveOut.newlyDiscoveredRunes).toEqual(['rune_ink_weight']);
    expect(liveOut.newlyDiscoveredEnemies).toEqual(['ink_runner', 'boss_w5_rocklord']);
    expect(liveOut.newlyUnlockedAchievements.map((a) => a.id)).toEqual([
      'ach_first_blood',
      'ach_three_star',
      'ach_six_synergy',
      'ach_perfect_15_run',
    ]);
    const expectedShards = 25 + 35 + 45 + 40;
    expect(liveOut.achievementShardsEarned).toBe(expectedShards);
    expect(store.getData().inkShards).toBe(STARTER_INK_SHARDS + expectedShards);
    expect(store.getData().totalBossInterrupts).toBe(1);

    // Calling again does not double-grant shards or re-unlock achievements
    const liveRepeat = store.recordLiveDiscovery(rewardSnap, []);
    expect(liveRepeat.changed).toBe(false);
    expect(store.getData().inkShards).toBe(STARTER_INK_SHARDS + expectedShards);

    // Verify RuneCodexEntry.discovered & EnemyCodexEntry.discovered
    expect(
      getRuneCodexEntries(store.getData()).find((r) => r.id === 'rune_ink_weight')?.discovered,
    ).toBe(true);
    const enemyEntries = getEnemyCodexEntries(store.getData());
    expect(enemyEntries.filter((e) => e.discovered).map((e) => e.id).sort()).toEqual([
      'boss_w5_rocklord',
      'ink_runner',
    ]);

    // Reload from storage verifies full persistence
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getData().discoveredEnemies).toEqual(['ink_runner', 'boss_w5_rocklord']);
    expect(reloaded.getData().unlockedAchievements).toEqual([
      'ach_first_blood',
      'ach_three_star',
      'ach_six_synergy',
      'ach_perfect_15_run',
    ]);
    expect(reloaded.getData().totalBossInterrupts).toBe(1);

    // Every enemy & pact entry provides an explicit discoverHint so undiscovered cards are never opaque gray boxes
    for (const e of getEnemyCodexEntries(reloaded.getData())) {
      expect(e.discoverHint.length).toBeGreaterThan(6);
    }
    for (const p of getPactCodexEntries(reloaded.getData())) {
      expect(p.discoverHint.length).toBeGreaterThan(6);
    }

    // resetProgress() clears internal discovery/achievement caches so re-encountering lights up cleanly
    reloaded.resetProgress();
    const afterReset = reloaded.recordLiveDiscovery(snap);
    expect(afterReset.changed).toBe(true);
    expect(afterReset.newlyDiscoveredHeroes.length).toBe(3);
  });

  it('unlocks bestiary, codex-half, boss-breaker, endless-40, pact-collector, and perfect-100 without double-counting continuation perfectUlts', () => {
    const storage = new CountingMemoryStorage();
    const store = new MetaProgressStore(storage);
    const { snap } = makeBaseSnapshot(10301);

    // Feed 4 boss interrupts first (not yet 5)
    const interruptEvents: SimEvent[] = Array.from({ length: 4 }, (_, i) => ({
      type: 'boss_interrupted',
      tick: 200 + i,
      enemyId: 10 + i,
      enemyType: 'boss_w5_rocklord',
      heroId: snap.heroes[0]!.id,
      x: 300,
      y: 200,
      skillName: '石甲震山',
    }));
    const r1 = store.recordLiveDiscovery(snap, interruptEvents);
    expect(r1.newlyUnlockedAchievements.some((a) => a.id === 'ach_boss_breaker')).toBe(false);

    // 5th interrupt unlocks ach_boss_breaker
    const r2 = store.recordLiveDiscovery(snap, [interruptEvents[0]!]);
    expect(r2.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_boss_breaker');
    expect(store.getData().totalBossInterrupts).toBe(5);

    // Discover all 16 enemies + 24 runes + 2 pacts + reach endless wave 40
    const allEnemyEvents: SimEvent[] = ALL_ENEMY_IDS.map((enemyType, i) => ({
      type: 'enemy_killed',
      tick: 500 + i,
      enemyId: 100 + i,
      enemyType,
      x: 300,
      y: 200,
      killerHeroId: snap.heroes[0]!.id,
    }));
    const bigSnap: SimSnapshot = {
      ...snap,
      endlessMode: true,
      wave: 40,
      totalWaves: 30,
      runes: ALL_RUNE_IDS.slice(0, 24),
      endlessPacts: ['pact_star_ascend', 'pact_tag_imprint'],
      stats: { ...snap.stats, perfectUlts: 99 },
    };
    const r3 = store.recordLiveDiscovery(bigSnap, allEnemyEvents, {
      alreadyCountedPerfectUlts: 0,
    });
    const ids3 = r3.newlyUnlockedAchievements.map((a) => a.id);
    expect(ids3).toContain('ach_bestiary_complete');
    expect(ids3).toContain('ach_codex_half'); // 3 heroes + 24 runes + 16 enemies + 2 pacts = 45 >= 40
    expect(ids3).toContain('ach_endless_40');
    expect(ids3).toContain('ach_pact_collector');
    expect(ids3).not.toContain('ach_perfect_100_total'); // 99 < 100

    // With alreadyCountedPerfectUlts: 50 and totalPerfectUlts: 0, liveTotal is 49 (must NOT false-trigger 100!)
    const rNoDouble = store.recordLiveDiscovery(
      { ...bigSnap, stats: { ...bigSnap.stats, perfectUlts: 100 } },
      [],
      { alreadyCountedPerfectUlts: 50 },
    );
    expect(rNoDouble.newlyUnlockedAchievements).toEqual([]);

    // With alreadyCountedPerfectUlts: 0 and perfectUlts: 100 -> unlocks ach_perfect_100_total
    const r100 = store.recordLiveDiscovery(
      { ...bigSnap, stats: { ...bigSnap.stats, perfectUlts: 100 } },
      [],
      { alreadyCountedPerfectUlts: 0 },
    );
    expect(r100.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_perfect_100_total']);

    const pactEntries = getPactCodexEntries(store.getData());
    expect(pactEntries.filter((p) => p.discovered).map((p) => p.id)).toEqual([
      'pact_star_ascend',
      'pact_tag_imprint',
    ]);
  });

  it('unlocks campaign, flawless, all-maps, daily, and Ascension 2/3 achievements in recordCompletedRun without double-paying', () => {
    const storage = new CountingMemoryStorage();
    const store = new MetaProgressStore(storage);

    const clearMap = (mapId: MapId, difficulty: 'normal' | 'ink_tribulation' | 'abyss_seal', hp?: number) => {
      const sim = new RunelineSim(10400 + ALL_MAP_IDS.indexOf(mapId), {
        waveSet: 'm1_full',
        mapId,
        difficulty,
      });
      const base = sim.getSnapshot();
      const winSnap: SimSnapshot = {
        ...base,
        phase: 'victory',
        wave: 30,
        totalWaves: 30,
        baseHp: hp ?? base.maxBaseHp,
      };
      return store.recordCompletedRun({
        mode: 'standard',
        snapshot: winSnap,
        stateHash: sim.getStateHash(),
        replay: sim.exportReplay(),
      });
    };

    // Wave 1 defeat must NOT unlock ach_first_blood
    const w1DefeatSim = new RunelineSim(10399, { waveSet: 'm1_full' });
    const w1DefeatOut = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...w1DefeatSim.getSnapshot(), phase: 'defeat', wave: 1, baseHp: 0 },
      stateHash: w1DefeatSim.getStateHash(),
      replay: w1DefeatSim.exportReplay(),
    });
    expect(w1DefeatOut.newlyUnlockedAchievements).toEqual([]);

    // First clear on map 1 (non-flawless, normal) -> unlocks ach_first_blood + ach_clear_30
    const out1 = clearMap(ALL_MAP_IDS[0]!, 'normal', 15);
    expect(out1.newlyUnlockedAchievements.map((a) => a.id)).toEqual([
      'ach_first_blood',
      'ach_clear_30',
    ]);
    expect(out1.achievementShardsEarned).toBe(25 + 40);

    // Clear remaining maps; include real Ascension 2 flawless (17/17 HP) on second map and Ascension 3 on last map
    const restMaps = ALL_MAP_IDS.slice(1);
    let sawFlawless = false;
    let sawAsc2 = false;
    let sawAsc3 = false;
    let sawAllMaps = false;
    restMaps.forEach((m, idx) => {
      const diff = idx === 0 ? 'ink_tribulation' : 'abyss_seal';
      const hp = idx === 0 ? undefined : 12; // undefined -> exact base.maxBaseHp (17 on ink_tribulation!)
      const out = clearMap(m, diff, hp);
      const ids = out.newlyUnlockedAchievements.map((a) => a.id);
      if (ids.includes('ach_flawless_clear')) sawFlawless = true;
      if (ids.includes('ach_ascension_2')) sawAsc2 = true;
      if (ids.includes('ach_ascension_3')) sawAsc3 = true;
      if (ids.includes('ach_all_maps_master')) sawAllMaps = true;
      // Never re-unlocks ach_clear_30
      expect(ids).not.toContain('ach_clear_30');
    });
    expect(sawFlawless).toBe(true);
    expect(sawAsc2).toBe(true);
    expect(sawAsc3).toBe(true);
    expect(sawAllMaps).toBe(true);

    // Daily challenge victory unlocks ach_daily_clear
    const dailyDate = '2026-12-01';
    const dailyMapId = getDailyChallengeConfig(dailyDate).mapId;
    const dailySim = new RunelineSim(getDailyChallengeSeed(dailyDate), {
      waveSet: 'm1_full',
      mapId: dailyMapId,
    });
    const dailyWin: SimSnapshot = {
      ...dailySim.getSnapshot(),
      phase: 'victory',
      wave: 30,
      totalWaves: 30,
      baseHp: 18,
    };
    const outDaily = store.recordCompletedRun({
      mode: 'daily',
      dailyDate,
      snapshot: dailyWin,
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
    });
    expect(outDaily.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_daily_clear']);
    expect(outDaily.achievementShardsEarned).toBe(45);

    const achEntries = getAchievementCodexEntries(store.getData());
    expect(achEntries.find((a) => a.def.id === 'ach_daily_clear')?.unlocked).toBe(true);
    expect(achEntries.find((a) => a.def.id === 'ach_daily_clear')?.progressRatio).toBe(1);
  });

  it('migrates legacy pre-M10 saves cleanly without mutating inkShards and sanitizes bogus codex/achievement IDs', () => {
    const storage = new CountingMemoryStorage();
    const { sim } = makeBaseSnapshot(10501);
    const legacyPayload = {
      version: 1,
      totalRuns: 3,
      victories: 1,
      bestWave: 30,
      bestEndlessWave: 0,
      bestVictoryHp: 17,
      totalKills: 900,
      totalPerfectUlts: 18,
      inkShards: 320,
      unlockAllOverride: false,
      unlockedMilestones: ['reach_wave_5', 'first_victory'],
      clearedDifficulties: ['qingya_trail:normal', 'qingya_trail:ink_tribulation'],
      recentRuns: [
        {
          id: 'legacy-1',
          timestamp: 1700000000000,
          mode: 'standard',
          difficulty: 'ink_tribulation',
          seed: 10501,
          victory: true,
          waveReached: 30,
          totalWaves: 30,
          baseHp: 17,
          enemiesKilled: 500,
          ultCasts: 30,
          perfectUlts: 16,
          heroes: [
            { id: 'chizhu', star: 3 },
            { id: 'linyan', star: 2 },
          ],
          runes: ['rune_ink_weight', 'rune_rapid_brush'],
          synergies: [{ tag: '焰', tier: 6 }],
          stateHash: sim.getStateHash(),
          replay: sim.exportReplay(),
        },
      ],
      dailyRecords: {},
    };
    storage.setItem(META_STORAGE_KEY, JSON.stringify(legacyPayload));

    const migrated = new MetaProgressStore(storage);
    const d = migrated.getData();
    // Shards remain untouched on legacy migration
    expect(d.inkShards).toBe(320);
    // Heroes & runes backfilled from recentRuns
    expect(d.discoveredHeroes).toEqual(['chizhu', 'linyan']);
    expect(d.discoveredRunes).toEqual(['rune_ink_weight', 'rune_rapid_brush']);
    expect(d.hasThreeStarHero).toBe(true);
    expect(d.hasSixTierSynergy).toBe(true);
    expect(d.hasFlawlessVictory).toBe(true);
    expect(d.bestRunPerfectUlts).toBe(16);
    // Already-satisfied achievements silently backfilled
    expect(d.unlockedAchievements).toContain('ach_first_blood');
    expect(d.unlockedAchievements).toContain('ach_clear_30');
    expect(d.unlockedAchievements).toContain('ach_flawless_clear');
    expect(d.unlockedAchievements).toContain('ach_three_star');
    expect(d.unlockedAchievements).toContain('ach_six_synergy');
    expect(d.unlockedAchievements).toContain('ach_perfect_15_run');

    // Bogus IDs in explicit M10 save are strictly stripped
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        ...d,
        discoveredHeroes: ['chizhu', 'bogus_hero' as HeroId, '__proto__'],
        discoveredRunes: ['rune_ink_weight', 'bogus_rune' as RuneId],
        discoveredEnemies: ['ink_runner', 'bogus_enemy' as EnemyId],
        discoveredPacts: ['pact_star_ascend', 'bogus_pact' as EndlessPactId],
        unlockedAchievements: ['ach_first_blood', 'bogus_ach', 'constructor'],
      }),
    );
    const sanitized = new MetaProgressStore(storage).getData();
    expect(sanitized.discoveredHeroes).toEqual(['chizhu', 'linyan']); // linyan preserved from recentRuns
    expect(sanitized.discoveredRunes).toEqual(['rune_ink_weight', 'rune_rapid_brush']);
    expect(sanitized.discoveredEnemies).toEqual(['ink_runner']);
    expect(sanitized.discoveredPacts).toEqual(['pact_star_ascend']);
    expect(sanitized.unlockedAchievements).toEqual(['ach_first_blood']);
  });

  it('M10-2: renders 77-item overview, explicit unlock/discovery hints on all 6 codex subtabs, and achievement filters', () => {
    const storage = new CountingMemoryStorage();
    const store = new MetaProgressStore(storage);
    const { snap } = makeBaseSnapshot(10601);
    store.recordLiveDiscovery(
      {
        ...snap,
        phase: 'reward',
        wave: 2,
        runes: ['rune_ink_weight'],
        endlessPacts: ['pact_star_ascend'],
      },
      [
        {
          type: 'enemy_killed',
          tick: 90,
          enemyId: 1,
          enemyType: 'ink_runner',
          x: 200,
          y: 145,
          killerHeroId: snap.heroes[0]!.id,
        },
        {
          type: 'boss_interrupted',
          tick: 150,
          enemyId: 2,
          enemyType: 'boss_w5_rocklord',
          heroId: snap.heroes[0]!.id,
          x: 320,
          y: 145,
          skillName: '石甲震山',
        },
      ],
    );

    expect(isCodexSubTab('enemies')).toBe(true);
    expect(isCodexSubTab('pacts')).toBe(true);
    expect(isCodexSubTab('achievements')).toBe(true);
    expect(isCodexSubTab('bogus')).toBe(false);
    expect(isRuneCodexFilter('undiscovered')).toBe(true);
    expect(isAchievementFilter('mastery')).toBe(true);
    expect(isAchievementFilter('bogus')).toBe(false);

    const buildView = (
      codexSubTab: CodexSubTab,
      opts?: { runeFilter?: RuneCodexFilter; achievementFilter?: AchievementFilter },
    ): MetaModalViewState => ({
      open: true,
      activeTab: 'unlocks',
      codexSubTab,
      runeFilter: opts?.runeFilter ?? 'all',
      achievementFilter: opts?.achievementFilter ?? 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-01',
      dailySeed: getDailyChallengeSeed('2026-12-01'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: store.getUnlockedHeroes().length,
      activeRunePoolCount: store.getUnlockedRunes().length,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });

    // Heroes subtab: 101-item overview + explicit discovery hint on unlocked-but-undiscovered heroes
    const heroesHtml = renderMetaModalBody(buildView('heroes'));
    expect(heroesHtml).toContain('全收集图鉴点亮：7 / 101');
    expect(heroesHtml).toContain('还差 94 项待点亮');
    expect(heroesHtml).toContain('★ 已点亮');
    expect(heroesHtml).toContain('点亮条件：开局点将或波后招募上阵 1 次');

    // Runes subtab: 'undiscovered' filter lists 51 remaining runes with explicit pick condition
    const undiscRunesHtml = renderMetaModalBody(
      buildView('runes', { runeFilter: 'undiscovered' }),
    );
    expect(undiscRunesHtml).toContain('未点亮 (51)');
    expect(undiscRunesHtml).toContain('点亮条件：波后三选一拾取 1 次');
    expect(undiscRunesHtml).not.toContain('data-codex-rune="rune_ink_weight"');

    // Enemies subtab: discovered boss shows stats & counter tip; undiscovered enemy shows wave gap
    const enemiesHtml = renderMetaModalBody(buildView('enemies'));
    expect(enemiesHtml).toContain('镇崖石王');
    expect(enemiesHtml).toContain('克制对策：');
    expect(enemiesHtml).toContain('绝技·石甲震山');
    expect(enemiesHtml).toContain('第 10 波关底首领 · 战中遭遇或击败 1 次点亮');
    expect(enemiesHtml).toContain('还差：再推进 10 波');

    // Pacts subtab: discovered pact shows bestFor; undiscovered pacts explain wave 30 -> 35 requirement
    const pactsHtml = renderMetaModalBody(buildView('pacts'));
    expect(pactsHtml).toContain('破界跃升');
    expect(pactsHtml).toContain('适用时机：');
    expect(pactsHtml).toContain('需先通关第 30 波');

    // Maps subtab: lists all 5 mountain trails including Map 5 镜湖双渡 & its mirror terrain mechanic
    const mapsHtml = renderMetaModalBody(buildView('maps'));
    expect(mapsHtml).toContain('data-codex-map="mirror_crossing"');
    expect(mapsHtml).toContain('镜湖双渡');
    expect(mapsHtml).toContain('镜映连结');
    expect(mapsHtml).toContain('镜湖双映脉');

    // Achievements subtab: unlocked + locked filters + ink shard summary + progress bars
    const achAllHtml = renderMetaModalBody(buildView('achievements', { achievementFilter: 'all' }));
    expect(achAllHtml).toContain('成就殿堂：已达成 1 / 34 项');
    expect(achAllHtml).toContain('已领成就墨晶 25 / 2000');
    expect(achAllHtml).toContain('初试锋芒');
    expect(achAllHtml).toContain('累计破招 1 / 5 次');

    const achUnlockedHtml = renderMetaModalBody(
      buildView('achievements', { achievementFilter: 'unlocked' }),
    );
    expect(achUnlockedHtml).toContain('data-codex-ach="ach_first_blood"');
    expect(achUnlockedHtml).not.toContain('data-codex-ach="ach_clear_30"');

    const achMasteryHtml = renderMetaModalBody(
      buildView('achievements', { achievementFilter: 'mastery' }),
    );
    expect(achMasteryHtml).toContain('data-codex-ach="ach_boss_breaker"');
    expect(achMasteryHtml).not.toContain('data-codex-ach="ach_clear_30"');
  });

  it('M10-2 regression: applies final-tick events inside recordCompletedRun and never double-counts perfectUlts on finish', () => {
    const storage = new CountingMemoryStorage();
    // Seed 60 prior totalPerfectUlts + 4 prior boss interrupts + 15/16 enemies discovered (missing boss_w30_ink_sovereign)
    const missingFinalBoss = ALL_ENEMY_IDS.filter((id) => id !== 'boss_w30_ink_sovereign');
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 4,
        victories: 0,
        bestWave: 29,
        bestEndlessWave: 0,
        bestEndlessByDifficulty: {},
        bestVictoryHp: 0,
        totalKills: 1200,
        totalPerfectUlts: 60,
        totalBossInterrupts: 4,
        hasThreeStarHero: false,
        hasSixTierSynergy: false,
        hasFlawlessVictory: false,
        bestRunPerfectUlts: 12,
        bestRunPacts: 0,
        inkShards: 100,
        unlockAllOverride: false,
        unlockedMilestones: [],
        manualUnlockedHeroes: [],
        pendingSpotlightHeroes: [],
        manualUnlockedRunes: [],
        pendingSpotlightRunes: [],
        pendingSpotlightDifficulties: [],
        clearedDifficulties: [],
        discoveredHeroes: ['jinge'],
        discoveredRunes: [],
        discoveredEnemies: missingFinalBoss,
        discoveredPacts: [],
        unlockedAchievements: ['ach_first_blood'],
        recentRuns: [],
        dailyRecords: {},
      }),
    );

    const store = new MetaProgressStore(storage);
    const { sim, snap } = makeBaseSnapshot(10701);
    const victorySnap: SimSnapshot = {
      ...snap,
      phase: 'victory',
      wave: 30,
      totalWaves: 30,
      baseHp: 18,
      enemies: [], // boss already removed on victory tick
      stats: { ...snap.stats, perfectUlts: 25 }, // 60 + 25 = 85 (< 100!)
    };
    const finalTickEvents: SimEvent[] = [
      {
        type: 'boss_interrupted',
        tick: 9000,
        enemyId: 99,
        enemyType: 'boss_w30_ink_sovereign',
        heroId: snap.heroes[0]!.id,
        x: 500,
        y: 335,
        skillName: '墨潮覆岳',
      },
    ];

    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: victorySnap,
      events: finalTickEvents,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
    });

    // Final-tick boss_interrupted discovers the 16th enemy AND hits 5th interrupt -> both surface in RecordRunOutcome!
    const ids = out.newlyUnlockedAchievements.map((a) => a.id);
    expect(ids).toContain('ach_clear_30');
    expect(ids).toContain('ach_boss_breaker');
    expect(ids).toContain('ach_bestiary_complete');
    // 60 + 25 = 85 < 100 -> must NOT falsely unlock ach_perfect_100_total!
    expect(ids).not.toContain('ach_perfect_100_total');
    expect(store.getData().totalPerfectUlts).toBe(85);
    expect(store.getData().totalBossInterrupts).toBe(5);
    expect(store.getData().discoveredEnemies).toContain('boss_w30_ink_sovereign');
    expect(store.getData().unlockedAchievements).not.toContain('ach_perfect_100_total');
  });

  it('M18-14: renders hero concise summaries, map leyline callouts, and non-contradictory achievement badges (>=70% near / 100% ready-claim)', () => {
    const storage = new CountingMemoryStorage();
    // Seed 75/100 perfect ults (75% -> near-complete) + 5/5 boss interrupts while ach_boss_breaker not yet claimed (100% -> 条件已满 / 待领奖)
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 5,
        victories: 1,
        bestWave: 30,
        bestEndlessWave: 35,
        bestEndlessByDifficulty: {},
        bestVictoryHp: 18,
        totalKills: 900,
        totalPerfectUlts: 75,
        totalBossInterrupts: 5,
        hasThreeStarHero: false,
        hasSixTierSynergy: false,
        hasFlawlessVictory: false,
        bestRunPerfectUlts: 8,
        bestRunPacts: 1,
        inkShards: 120,
        unlockAllOverride: false,
        unlockedMilestones: [],
        manualUnlockedHeroes: [],
        pendingSpotlightHeroes: [],
        manualUnlockedRunes: [],
        pendingSpotlightRunes: [],
        pendingSpotlightDifficulties: [],
        clearedDifficulties: ['qingya_trail:normal'],
        discoveredHeroes: ['jinge'],
        discoveredRunes: [],
        discoveredEnemies: [],
        discoveredPacts: [],
        unlockedAchievements: ['ach_first_blood'],
        recentRuns: [],
        dailyRecords: {},
      }),
    );
    const store = new MetaProgressStore(storage);
    const baseView = (codexSubTab: 'heroes' | 'maps' | 'achievements') => ({
      open: true,
      activeTab: 'unlocks' as const,
      codexSubTab,
      runeFilter: 'all' as const,
      achievementFilter: 'all' as const,
      runMode: 'standard' as const,
      todayDailyDate: '2026-12-06',
      dailySeed: getDailyChallengeSeed('2026-12-06'),
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroes().length,
      unlockedRuneCount: store.getUnlockedRunes().length,
      activeHeroPoolCount: store.getUnlockedHeroes().length,
      activeRunePoolCount: store.getUnlockedRunes().length,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });

    const heroesHtml = renderMetaModalBody(baseView('heroes'));
    expect(heroesHtml).toContain('codex-hero-meta');
    expect(heroesHtml).toContain('codex-hero-passive');
    expect(heroesHtml).toContain('terrain-chip terrain-highland');
    expect(heroesHtml).toContain('宜高台');

    const mapsHtml = renderMetaModalBody(baseView('maps'));
    expect(mapsHtml).toContain('enemy-stat-pill tier-cleared');
    expect(mapsHtml).toContain('enemy-stat-pill tier-todo');
    expect(mapsHtml).toContain('map-leyline-callout color-');

    const achHtml = renderMetaModalBody(baseView('achievements'));
    expect(achHtml).toMatch(/战役征途 \(\d+\/\d+\)/);
    expect(achHtml).toContain('即将达成 75%');
    expect(achHtml).toContain('条件已满');
    expect(achHtml).toContain('待领奖');
    expect(achHtml).not.toContain('即将达成 100%');
  });
});
