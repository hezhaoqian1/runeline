import { describe, expect, it } from 'vitest';
import { ALL_MAP_IDS, ALL_RUNE_IDS, RunelineSim, type SimSnapshot } from '../../src/sim';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_ID,
  ALL_ACHIEVEMENT_IDS,
  MetaProgressStore,
  evaluateAchievements,
  getAchievementCodexEntries,
  isValidAchievementId,
  type AchievementId,
  type WeeklyBestRecord,
} from '../../src/meta/storage';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { SettingsStore } from '../../src/meta/settings';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import type { StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('Block 27: Map #5 & Mastery Hall Achievements Expansion (30 -> 34, 1720 -> 2000 ink shards)', () => {
  const block27Ids: readonly AchievementId[] = [
    'ach_mirror_crossing_abyss',
    'ach_mirror_crossing_endless_40',
    'ach_weekly_veteran_3',
    'ach_rune_grandmaster_50',
  ];

  it('appends 4 balanced achievements (1 per category, +280 shards, unique icons)', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(34);
    expect(ALL_ACHIEVEMENT_IDS).toHaveLength(ACHIEVEMENTS.length);
    expect(ALL_ACHIEVEMENT_IDS.slice(30, 34)).toEqual(block27Ids);

    const icons = new Set(ACHIEVEMENTS.map((a) => a.icon));
    expect(icons.size).toBe(ACHIEVEMENTS.length);

    const categories = new Set(block27Ids.map((id) => ACHIEVEMENT_BY_ID[id].category));
    expect(categories).toEqual(new Set(['campaign', 'collection', 'mastery', 'endless']));

    const addedShards = block27Ids.reduce((sum, id) => sum + ACHIEVEMENT_BY_ID[id].shardReward, 0);
    expect(addedShards).toBe(280);
    const totalShards = ACHIEVEMENTS.reduce((sum, a) => sum + a.shardReward, 0);
    expect(totalShards).toBeGreaterThanOrEqual(2000);

    for (const id of block27Ids) {
      expect(isValidAchievementId(id)).toBe(true);
      const def = ACHIEVEMENT_BY_ID[id];
      expect(def.title.length).toBeGreaterThan(1);
      expect(def.desc.length).toBeGreaterThan(6);
    }
  });

  it('enforces exact unlock thresholds & progress tracking for all 4 Block 27 achievements (including live Map #5 W40)', () => {
    const store = new MetaProgressStore(new MemoryStorage());
    const baseData = store.getData();

    // 1) ach_mirror_crossing_abyss: normal / ink clears progress 0.33 / 0.66 without unlocking; abyss unlocks!
    const map5Normal = { ...baseData, clearedDifficulties: ['mirror_crossing:normal'] };
    expect(evaluateAchievements(map5Normal).map((a) => a.id)).not.toContain('ach_mirror_crossing_abyss');
    const progNormal = getAchievementCodexEntries(map5Normal).find(
      (e) => e.def.id === 'ach_mirror_crossing_abyss',
    )!;
    expect(progNormal.progressRatio).toBeCloseTo(0.33, 2);

    const map5Ink = { ...baseData, clearedDifficulties: ['mirror_crossing:ink_tribulation'] };
    expect(evaluateAchievements(map5Ink).map((a) => a.id)).not.toContain('ach_mirror_crossing_abyss');
    const progInk = getAchievementCodexEntries(map5Ink).find(
      (e) => e.def.id === 'ach_mirror_crossing_abyss',
    )!;
    expect(progInk.progressRatio).toBeCloseTo(0.66, 2);

    const map5Abyss = { ...baseData, clearedDifficulties: ['mirror_crossing:abyss_seal'] };
    expect(evaluateAchievements(map5Abyss).map((a) => a.id)).toContain('ach_mirror_crossing_abyss');

    // 2) ach_mirror_crossing_endless_40: W40 on qingya_trail does NOT unlock; live Map #5 W39 does NOT unlock;
    //    live Map #5 W40 unlocks immediately (even with baseStateChanged === false) and awards +60 shards once!
    const map1Sim = new RunelineSim(270101, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      enableDraft: false,
    });
    const map1Snap = map1Sim.getSnapshot();
    store.recordLiveDiscovery(map1Snap);
    const map1W40 = store.recordLiveDiscovery({
      ...map1Snap,
      phase: 'wave',
      wave: 40,
      totalWaves: 30,
      endlessMode: true,
    });
    expect(map1W40.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_endless_40');
    expect(map1W40.newlyUnlockedAchievements.map((a) => a.id)).not.toContain(
      'ach_mirror_crossing_endless_40',
    );

    const map5Sim = new RunelineSim(270102, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      enableDraft: false,
    });
    const map5Snap = map5Sim.getSnapshot();
    store.recordLiveDiscovery(map5Snap);
    const map5W39: SimSnapshot = {
      ...map5Snap,
      phase: 'wave',
      wave: 39,
      totalWaves: 30,
      endlessMode: true,
    };
    expect(
      store.recordLiveDiscovery(map5W39).newlyUnlockedAchievements.map((a) => a.id),
    ).not.toContain('ach_mirror_crossing_endless_40');

    const shardsBefore = store.getData().inkShards;
    const map5W40: SimSnapshot = { ...map5W39, wave: 40 };
    const live40 = store.recordLiveDiscovery(map5W40);
    expect(live40.changed).toBe(true);
    expect(live40.newlyUnlockedAchievements.map((a) => a.id)).toEqual([
      'ach_mirror_crossing_endless_40',
    ]);
    expect(store.getData().inkShards).toBe(
      shardsBefore + ACHIEVEMENT_BY_ID.ach_mirror_crossing_endless_40.shardReward,
    );
    expect(store.recordLiveDiscovery(map5W40).changed).toBe(false);

    // P2-2a: Completing the same Map #5 W40 Endless run via recordCompletedRun does NOT re-unlock or double-grant +60 shards!
    const map5EndSnap: SimSnapshot = {
      ...map5W40,
      phase: 'defeat',
      baseHp: 0,
      enemies: [],
    };
    const shardsAfterLive = store.getData().inkShards;
    const completedAfterLive = store.recordCompletedRun({
      mode: 'standard',
      snapshot: map5EndSnap,
      stateHash: map5Sim.getStateHash(),
      replay: map5Sim.exportReplay(),
    });
    expect(completedAfterLive.newlyUnlockedAchievements.map((a) => a.id)).not.toContain(
      'ach_mirror_crossing_endless_40',
    );
    expect(store.getData().inkShards).toBe(
      shardsAfterLive +
        completedAfterLive.inkShardsEarned +
        (completedAfterLive.endlessMilestoneShardsEarned ?? 0) +
        completedAfterLive.achievementShardsEarned,
    );

    // P2-2b: Direct recordCompletedRun on a fresh store (without prior recordLiveDiscovery) STILL unlocks ach_mirror_crossing_endless_40 via bestEndlessByMap!
    const freshStore = new MetaProgressStore(new MemoryStorage());
    const directComplete = freshStore.recordCompletedRun({
      mode: 'standard',
      snapshot: map5EndSnap,
      stateHash: map5Sim.getStateHash(),
      replay: map5Sim.exportReplay(),
    });
    expect(directComplete.newlyUnlockedAchievements.map((a) => a.id)).toContain(
      'ach_mirror_crossing_endless_40',
    );
    expect(freshStore.getData().bestEndlessByMap?.mirror_crossing).toBe(40);

    const progMap5E35 = getAchievementCodexEntries({
      ...baseData,
      bestEndlessByMap: { mirror_crossing: 35 },
    }).find((e) => e.def.id === 'ach_mirror_crossing_endless_40')!;
    expect(progMap5E35.progressText).toBe('镜湖无尽最高第 35 / 40 波');
    expect(progMap5E35.progressRatio).toBeCloseTo(0.5, 5);

    // 3) ach_weekly_veteran_3: 2 victories (+1 defeat) NOT enough; 3 distinct weekly victories unlocks!
    const makeWeeklyRec = (weekKey: string, victory: boolean): WeeklyBestRecord => ({
      weekKey,
      seed: 12345,
      mapId: 'mirror_crossing',
      mutators: ['mut_chain_detonation', 'mut_execution_window'],
      victory,
      waveReached: victory ? 30 : 18,
      totalWaves: 30,
      baseHp: victory ? 12 : 0,
      perfectUlts: 10,
      stateHash: 'abcdef12',
      replay: { seed: 12345, totalTicks: 60, commands: [] },
      verified: true,
      updatedAt: 1_760_000_000_000,
    });
    const twoWeekly = {
      ...baseData,
      weeklyRecords: {
        '2026-W47': makeWeeklyRec('2026-W47', true),
        '2026-W48': makeWeeklyRec('2026-W48', true),
        '2026-W49': makeWeeklyRec('2026-W49', false),
      },
    };
    expect(evaluateAchievements(twoWeekly).map((a) => a.id)).not.toContain('ach_weekly_veteran_3');
    const prog2W = getAchievementCodexEntries(twoWeekly).find(
      (e) => e.def.id === 'ach_weekly_veteran_3',
    )!;
    expect(prog2W.progressText).toBe('已通关 2 / 3 周每周挑战');
    expect(prog2W.progressRatio).toBeCloseTo(2 / 3, 5);

    const threeWeekly = {
      ...baseData,
      weeklyRecords: {
        ...twoWeekly.weeklyRecords,
        '2026-W50': makeWeeklyRec('2026-W50', true),
      },
    };
    expect(evaluateAchievements(threeWeekly).map((a) => a.id)).toContain('ach_weekly_veteran_3');

    // 4) ach_rune_grandmaster_50: 49 runes NOT enough; 50 runes unlocks cleanly!
    const runes49 = { ...baseData, discoveredRunes: ALL_RUNE_IDS.slice(0, 49) };
    expect(evaluateAchievements(runes49).map((a) => a.id)).not.toContain('ach_rune_grandmaster_50');
    const prog49 = getAchievementCodexEntries(runes49).find(
      (e) => e.def.id === 'ach_rune_grandmaster_50',
    )!;
    expect(prog49.progressText).toBe('已点亮 49 / 50 枚符文');
    expect(prog49.progressRatio).toBeCloseTo(49 / 50, 5);

    const runes50 = { ...baseData, discoveredRunes: ALL_RUNE_IDS.slice(0, 50) };
    expect(evaluateAchievements(runes50).map((a) => a.id)).toContain('ach_rune_grandmaster_50');
  });

  it('round-trips backups with all achievements, preserves legacy 30-achievement backups, and renders Block 27 honors in MetaModal', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const settings = new SettingsStore(storage);

    const fullJson = exportSaveBackupJson(
      { ...store.getData(), unlockedAchievements: [...ALL_ACHIEVEMENT_IDS] },
      settings.get(),
      1_760_000_000_270,
    );
    expect(validateAndParseSaveBackup(fullJson).ok).toBe(true);
    const storageFull = new MemoryStorage();
    const storeFull = new MetaProgressStore(storageFull);
    expect(importSaveBackupAtomic(fullJson, storeFull, new SettingsStore(storageFull)).ok).toBe(true);
    expect(storeFull.getData().unlockedAchievements).toHaveLength(ALL_ACHIEVEMENT_IDS.length);

    const legacy30Ids = ALL_ACHIEVEMENT_IDS.slice(0, 30);
    const legacy30Json = exportSaveBackupJson(
      { ...store.getData(), unlockedAchievements: [...legacy30Ids] },
      settings.get(),
      1_760_000_000_271,
    );
    expect(validateAndParseSaveBackup(legacy30Json).ok).toBe(true);
    const storageLegacy = new MemoryStorage();
    const storeLegacy = new MetaProgressStore(storageLegacy);
    expect(
      importSaveBackupAtomic(legacy30Json, storeLegacy, new SettingsStore(storageLegacy)).ok,
    ).toBe(true);
    expect(storeLegacy.getData().unlockedAchievements).toEqual(legacy30Ids);

    const html = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'achievements',
      runeFilter: 'all',
      achievementFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-03',
      dailySeed: 20261203,
      metaData: storeFull.getData(),
      unlockedHeroCount: 21,
      unlockedRuneCount: 52,
      activeHeroPoolCount: 21,
      activeRunePoolCount: 52,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    const expectedTotalShards = ACHIEVEMENTS.reduce((sum, a) => sum + a.shardReward, 0);
    expect(html).toContain(`成就殿堂：已达成 ${ACHIEVEMENTS.length} / ${ACHIEVEMENTS.length} 项`);
    expect(html).toContain(`已领成就墨晶 ${expectedTotalShards} / ${expectedTotalShards}`);
    expect(html).toContain('镜湖破绝');
    expect(html).toContain('双渡余潮');
    expect(html).toContain('三周封山');
    expect(html).toContain('半百符尊');

    // Audit P1-4: Map #5 Codex card surfaces all 3 Map #5 honors & Weekly Records card surfaces 三周封山!
    const mapsHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'maps',
      runeFilter: 'all',
      achievementFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-03',
      dailySeed: 20261203,
      metaData: storeFull.getData(),
      unlockedHeroCount: 21,
      unlockedRuneCount: 52,
      activeHeroPoolCount: 21,
      activeRunePoolCount: 52,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(mapsHtml).toContain('双渡映月 ✓');
    expect(mapsHtml).toContain('镜湖破绝（3层·绝境） ✓');
    expect(mapsHtml).toContain('双渡余潮（无尽W40） ✓');

    const recordsHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      achievementFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-03',
      dailySeed: 20261203,
      metaData: storeFull.getData(),
      unlockedHeroCount: 21,
      unlockedRuneCount: 52,
      activeHeroPoolCount: 21,
      activeRunePoolCount: 52,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(recordsHtml).toContain('成就「三周封山」✓');
  });

  it('Audit P1-4 & P1-6: upgrades veteran M10+ saves without locked/100% copy contradiction and unlocks all 4 Block 27 honors E2E via MetaProgressStore', () => {
    // 1) Veteran save with legacy 30 achievements already satisfying all 4 Block 27 thresholds
    const vetStorage = new MemoryStorage();
    const seedStore = new MetaProgressStore(vetStorage);
    const legacy30Ids = ALL_ACHIEVEMENT_IDS.slice(0, 30);
    const makeRec = (weekKey: string): WeeklyBestRecord => ({
      weekKey,
      seed: 12345,
      mapId: 'mirror_crossing',
      mutators: ['mut_chain_detonation', 'mut_execution_window'],
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 15,
      perfectUlts: 12,
      stateHash: 'abcdef12',
      replay: { seed: 12345, totalTicks: 60, commands: [] },
      verified: true,
      updatedAt: 1_760_000_000_000,
    });
    const upgraded = seedStore.replaceDataStrict({
      ...seedStore.getData(),
      unlockedAchievements: [...legacy30Ids],
      clearedDifficulties: ['mirror_crossing:abyss_seal'],
      bestEndlessByMap: { mirror_crossing: 42 },
      discoveredRunes: ALL_RUNE_IDS.slice(0, 50),
      weeklyRecords: {
        '2026-W47': makeRec('2026-W47'),
        '2026-W48': makeRec('2026-W48'),
        '2026-W49': makeRec('2026-W49'),
      },
    });
    expect(upgraded).toBe(true);

    // Before live entry, ALL satisfied-yet-locked veteran achievements display unified '条件已满 · 进局或完赛自动领奖' (ratio 1, never '已达成'!)
    const preEntries = getAchievementCodexEntries(seedStore.getData());
    for (const id of block27Ids) {
      const entry = preEntries.find((e) => e.def.id === id)!;
      expect(entry.unlocked).toBe(false);
      expect(entry.progressText).toBe('条件已满 · 进局或完赛自动领奖');
      expect(entry.progressRatio).toBe(1);
    }

    // Also verify pre-Block-27 achievements (e.g. ach_endless_twin_boss, ach_all_maps_ink) inherit the SAME unified retroactive upgrade path!
    const legacyTwinStorage = new MemoryStorage();
    const legacyTwinStore = new MetaProgressStore(legacyTwinStorage);
    legacyTwinStore.replaceDataStrict({
      ...legacyTwinStore.getData(),
      discoveredHeroes: ['jinge'],
      bestEndlessWave: 52,
      clearedDifficulties: ALL_MAP_IDS.map((m) => `${m}:ink_tribulation`),
      unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter(
        (id) => id !== 'ach_endless_twin_boss' && id !== 'ach_all_maps_ink',
      ),
    });
    const twinPre = getAchievementCodexEntries(legacyTwinStore.getData()).find(
      (e) => e.def.id === 'ach_endless_twin_boss',
    )!;
    const allInkPre = getAchievementCodexEntries(legacyTwinStore.getData()).find(
      (e) => e.def.id === 'ach_all_maps_ink',
    )!;
    expect(twinPre.progressText).toBe('条件已满 · 进局或完赛自动领奖');
    expect(twinPre.progressRatio).toBe(1);
    expect(allInkPre.progressText).toBe('条件已满 · 进局或完赛自动领奖');
    expect(allInkPre.progressRatio).toBe(1);

    // Immediately upon entering any run (recordLiveDiscovery with baseStateChanged === false), ALL pending veteran achievements unlock & award shards ONCE!
    const liveSim = new RunelineSim(270901, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const liveSnap = liveSim.getSnapshot();
    const legacyShardsBefore = legacyTwinStore.getData().inkShards;
    const legacyOut = legacyTwinStore.recordLiveDiscovery(liveSnap);
    expect(legacyOut.changed).toBe(true);
    expect(legacyOut.newlyUnlockedAchievements.map((a) => a.id)).toEqual([
      'ach_endless_twin_boss',
      'ach_all_maps_ink',
    ]);
    expect(legacyTwinStore.getData().inkShards).toBe(
      legacyShardsBefore +
        ACHIEVEMENT_BY_ID.ach_endless_twin_boss.shardReward +
        ACHIEVEMENT_BY_ID.ach_all_maps_ink.shardReward,
    );
    expect(legacyTwinStore.recordLiveDiscovery(liveSnap).changed).toBe(false);

    const preShards = seedStore.getData().inkShards;
    // Pre-mark jinge discovered so baseStateChanged === false on the upgrade tick!
    seedStore.replaceDataStrict({
      ...seedStore.getData(),
      discoveredHeroes: ['jinge'],
    });
    const upgradeOut = seedStore.recordLiveDiscovery(liveSnap);
    expect(upgradeOut.changed).toBe(true);
    expect(upgradeOut.newlyUnlockedAchievements.map((a) => a.id)).toEqual([...block27Ids]);
    expect(upgradeOut.achievementShardsEarned).toBe(280);
    expect(seedStore.getData().inkShards).toBe(preShards + 280);
    // Repeat tick is a zero-write no-op!
    expect(seedStore.recordLiveDiscovery(liveSnap).changed).toBe(false);

    // 2) E2E MetaProgressStore.recordCompletedRun unlocks ach_mirror_crossing_abyss + recordLiveDiscovery unlocks ach_rune_grandmaster_50 on 50th rune!
    const freshStorage = new MemoryStorage();
    const freshStore = new MetaProgressStore(freshStorage);
    freshStore.replaceDataStrict({
      ...freshStore.getData(),
      discoveredHeroes: ['jinge'],
      discoveredRunes: ALL_RUNE_IDS.slice(0, 49),
    });
    const rune50Out = freshStore.recordLiveDiscovery({
      ...liveSnap,
      runes: [ALL_RUNE_IDS[49]!],
    });
    expect(rune50Out.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_rune_grandmaster_50');

    const map5AbyssSim = new RunelineSim(270902, {
      mapId: 'mirror_crossing',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      enableDraft: false,
    });
    const map5AbyssOut = freshStore.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...map5AbyssSim.getSnapshot(), phase: 'victory', wave: 30, totalWaves: 30, baseHp: 8, enemies: [] },
      stateHash: map5AbyssSim.getStateHash(),
      replay: map5AbyssSim.exportReplay(),
    });
    expect(map5AbyssOut.newlyUnlockedAchievements.map((a) => a.id)).toContain(
      'ach_mirror_crossing_abyss',
    );
  });
});
