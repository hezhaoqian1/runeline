import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  PUZZLE_TRIAL_DEFS,
  RunelineSim,
  TICK_RATE,
  type MapId,
  type SimSnapshot,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_ID,
  ALL_ACHIEVEMENT_IDS,
  MetaProgressStore,
  evaluateAchievements,
  getAchievementCodexEntries,
  getDailyChallengeConfig,
  isValidAchievementId,
  type AchievementId,
  type DailyBestRecord,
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
  writeCount = 0;
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.writeCount += 1;
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeDailyRec(dateKey: string, victory: boolean): DailyBestRecord {
  const cfg = getDailyChallengeConfig(dateKey);
  return {
    dateKey,
    seed: cfg.seed,
    mapId: cfg.mapId,
    victory,
    waveReached: victory ? 30 : 18,
    totalWaves: 30,
    baseHp: victory ? 16 : 0,
    perfectUlts: 12,
    stateHash: 'abcd1234',
    updatedAt: 1_760_000_000_000,
  };
}

describe('Block 31: Mid-Journey & Endgame Mastery Achievements Expansion (34 -> 38, 2000 -> 2300 ink shards)', () => {
  const block31Ids: readonly AchievementId[] = [
    'ach_daily_veteran_3',
    'ach_codex_95',
    'ach_puzzle_half',
    'ach_all_maps_endless_40',
  ];

  it('appends 4 balanced achievements (1 per category, +300 shards -> 2300 exact total, 38 unique icons)', () => {
    expect(ACHIEVEMENTS).toHaveLength(38);
    expect(ALL_ACHIEVEMENT_IDS).toHaveLength(38);
    expect(ALL_ACHIEVEMENT_IDS.slice(34, 38)).toEqual(block31Ids);

    const icons = new Set(ACHIEVEMENTS.map((a) => a.icon));
    expect(icons.size).toBe(38);

    const categories = new Set(block31Ids.map((id) => ACHIEVEMENT_BY_ID[id].category));
    expect(categories).toEqual(new Set(['campaign', 'collection', 'mastery', 'endless']));

    const addedShards = block31Ids.reduce((sum, id) => sum + ACHIEVEMENT_BY_ID[id].shardReward, 0);
    expect(addedShards).toBe(300);
    const totalShards = ACHIEVEMENTS.reduce((sum, a) => sum + a.shardReward, 0);
    expect(totalShards).toBe(2300);

    for (const id of block31Ids) {
      expect(isValidAchievementId(id)).toBe(true);
      const def = ACHIEVEMENT_BY_ID[id];
      expect(def.title.length).toBeGreaterThan(1);
      expect(def.desc.length).toBeGreaterThan(6);
    }
  });

  it('enforces exact unlock thresholds, non-victory daily filtering, progress ratios, and live 5th-map Endless W40 unlock', () => {
    const store = new MetaProgressStore(new MemoryStorage());
    const base = store.getData();

    // 1) ach_daily_veteran_3: 2 wins + 2 defeats must NOT unlock (progress 2/3); 3rd distinct win unlocks!
    const daily2Wins = {
      ...base,
      dailyRecords: {
        '2026-12-01': makeDailyRec('2026-12-01', true),
        '2026-12-02': makeDailyRec('2026-12-02', true),
        '2026-12-03': makeDailyRec('2026-12-03', false),
        '2026-12-04': makeDailyRec('2026-12-04', false),
      },
    };
    expect(evaluateAchievements(daily2Wins).map((a) => a.id)).not.toContain('ach_daily_veteran_3');
    const dailyProg = getAchievementCodexEntries(daily2Wins).find(
      (e) => e.def.id === 'ach_daily_veteran_3',
    )!;
    expect(dailyProg.progressText).toBe('已通关 2 / 3 期每日挑战');
    expect(dailyProg.progressRatio).toBeCloseTo(2 / 3, 4);

    const daily3Wins = {
      ...daily2Wins,
      dailyRecords: {
        ...daily2Wins.dailyRecords,
        '2026-12-05': makeDailyRec('2026-12-05', true),
      },
    };
    expect(evaluateAchievements(daily3Wins).map((a) => a.id)).toContain('ach_daily_veteran_3');

    // 2) ach_codex_95: 94/101 items does NOT unlock; 95/101 unlocks!
    // 21 heroes + 52 runes + 18 enemies + 3 pacts = 94; +1 pact = 95
    const codex94 = {
      ...base,
      discoveredHeroes: [...ALL_HERO_IDS],
      discoveredRunes: [...ALL_RUNE_IDS],
      discoveredEnemies: [...ALL_ENEMY_IDS],
      discoveredPacts: ALL_ENDLESS_PACT_IDS.slice(0, 3),
    };
    expect(evaluateAchievements(codex94).map((a) => a.id)).not.toContain('ach_codex_95');
    const codexProg = getAchievementCodexEntries(codex94).find((e) => e.def.id === 'ach_codex_95')!;
    expect(codexProg.progressText).toBe('全图鉴点亮 94 / 95 项');
    expect(codexProg.progressRatio).toBeCloseTo(94 / 95, 4);

    const codex95 = {
      ...codex94,
      discoveredPacts: ALL_ENDLESS_PACT_IDS.slice(0, 4),
    };
    expect(evaluateAchievements(codex95).map((a) => a.id)).toContain('ach_codex_95');

    // 3) ach_puzzle_half: 15 cleared puzzles does NOT unlock; clearing the 16th via real recordPuzzleClear() unlocks & awards +50 shards once!
    const puzzleStorage = new MemoryStorage();
    const puzzleStore = new MetaProgressStore(puzzleStorage);
    const first15 = ALL_PUZZLE_IDS.slice(1, 16); // 15 puzzles (leaving #1 pz_01_highland_antiair uncleared)
    expect(
      puzzleStore.replaceDataStrict({
        ...puzzleStore.getData(),
        completedPuzzles: [...first15],
      }),
    ).toBe(true);
    const pzProg = getAchievementCodexEntries(puzzleStore.getData()).find(
      (e) => e.def.id === 'ach_puzzle_half',
    )!;
    expect(pzProg.progressText).toBe('已破阵 15 / 16 关');
    expect(pzProg.progressRatio).toBeCloseTo(15 / 16, 4);
    expect(evaluateAchievements(puzzleStore.getData()).map((a) => a.id)).not.toContain(
      'ach_puzzle_half',
    );

    // Solve #1 pz_01_highland_antiair genuinely to trigger the 16th verified puzzle clear!
    const pz1Def = PUZZLE_TRIAL_DEFS.pz_01_highland_antiair;
    const pz1Sim = new RunelineSim(pz1Def.seed, { puzzleId: pz1Def.id });
    expect(pz1Sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 })).toBe(true);
    expect(pz1Sim.issueCommand({ type: 'swap_slot', fromSlot: 7, toSlot: 0 })).toBe(true);
    expect(pz1Sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let t = 0; t < TICK_RATE * 90 && pz1Sim.getPhase() === 'wave'; t++) {
      if (t % 6 === 0) {
        for (const h of pz1Sim.getSnapshot().heroes) {
          if (h.energy < h.maxEnergy) continue;
          const p = pz1Sim.previewUlt(h.slotIndex);
          if (p && (p.grade === 'perfect' || p.hitCount >= 4 || p.maxDangerRatio >= 0.72)) {
            pz1Sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
            break;
          }
        }
      }
      pz1Sim.step(1);
    }
    expect(pz1Sim.getPhase()).toBe('victory');
    const shardsBeforePz16 = puzzleStore.getData().inkShards;
    const pz16Out = puzzleStore.recordPuzzleClear(
      pz1Def.id,
      pz1Sim.exportReplay(),
      pz1Sim.getStateHash(),
    );
    expect(pz16Out.ok).toBe(true);
    expect(pz16Out.completedCount).toBe(16);
    expect(pz16Out.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_half']);
    expect(pz16Out.achievementShardsEarned).toBe(50);
    expect(puzzleStore.getData().inkShards).toBe(shardsBeforePz16 + pz1Def.rewardShards + 50);

    // 4) ach_all_maps_endless_40: 4 maps at W40 + 5th map live W39 does NOT unlock;
    //    live 5th map (ink_spiral) W40 unlocks immediately EVEN when baseStateChanged === false and ach_endless_40 is already unlocked!
    const endlessStorage = new MemoryStorage();
    const endlessStore = new MetaProgressStore(endlessStorage);
    const fourMapsAt40: Partial<Record<MapId, number>> = {
      qingya_trail: 44,
      youjian_ravine: 41,
      star_summit: 40,
      mirror_crossing: 42,
      ink_spiral: 39,
    };
    const spiralSim = new RunelineSim(310401, {
      mapId: 'ink_spiral',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const spiralSnap = spiralSim.getSnapshot();
    expect(
      endlessStore.replaceDataStrict({
        ...endlessStore.getData(),
        discoveredHeroes: ['jinge'],
        bestEndlessWave: 44,
        bestEndlessByMap: fourMapsAt40,
        unlockedAchievements: ['ach_first_blood', 'ach_endless_40', 'ach_mirror_crossing_endless_40'],
      }),
    ).toBe(true);
    const map40Prog = getAchievementCodexEntries(endlessStore.getData()).find(
      (e) => e.def.id === 'ach_all_maps_endless_40',
    )!;
    expect(map40Prog.progressText).toBe(`已达无尽 40 波：4 / ${ALL_MAP_IDS.length} 张山道`);
    expect(map40Prog.progressRatio).toBeCloseTo(4 / 5, 4);

    // W39 on 5th map -> no unlock
    const live39: SimSnapshot = { ...spiralSnap, endlessMode: true, wave: 39, phase: 'prep' };
    expect(endlessStore.recordLiveDiscovery(live39).changed).toBe(false);

    // W40 on 5th map (baseStateChanged === false, ach_endless_40 already unlocked!) -> unlocks ach_all_maps_endless_40 live & grants +100 shards once!
    const shardsBeforeMap5W40 = endlessStore.getData().inkShards;
    const live40: SimSnapshot = { ...spiralSnap, endlessMode: true, wave: 40, phase: 'prep' };
    const out40 = endlessStore.recordLiveDiscovery(live40);
    expect(out40.changed).toBe(true);
    expect(out40.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_all_maps_endless_40']);
    expect(out40.achievementShardsEarned).toBe(100);
    expect(endlessStore.getData().inkShards).toBe(shardsBeforeMap5W40 + 100);
    // Repeat tick is zero-write no-op
    expect(endlessStore.recordLiveDiscovery(live40).changed).toBe(false);
  });

  it('retroactively upgrades veteran 34-achievement saves, round-trips 38/38 & legacy 34/34 backups, and renders 38/2300 in MetaModal', () => {
    const legacy34Ids = ALL_ACHIEVEMENT_IDS.slice(0, 34);
    const vetStorage = new MemoryStorage();
    const vetStore = new MetaProgressStore(vetStorage);
    const settings = new SettingsStore(vetStorage);

    expect(
      vetStore.replaceDataStrict({
        ...vetStore.getData(),
        unlockedAchievements: [...legacy34Ids],
        discoveredHeroes: [...ALL_HERO_IDS],
        discoveredRunes: [...ALL_RUNE_IDS],
        discoveredEnemies: [...ALL_ENEMY_IDS],
        discoveredPacts: ALL_ENDLESS_PACT_IDS.slice(0, 4), // 21 + 52 + 18 + 4 = 95
        completedPuzzles: ALL_PUZZLE_IDS.slice(0, 16),
        bestEndlessWave: 45,
        bestEndlessByMap: Object.fromEntries(ALL_MAP_IDS.map((m) => [m, 42])) as Partial<
          Record<MapId, number>
        >,
        dailyRecords: {
          '2026-12-01': makeDailyRec('2026-12-01', true),
          '2026-12-02': makeDailyRec('2026-12-02', true),
          '2026-12-03': makeDailyRec('2026-12-03', true),
        },
      }),
    ).toBe(true);

    // Pre-entry veteran save shows unified retroactive hint (ratio 1, unlocked false)
    const preEntries = getAchievementCodexEntries(vetStore.getData());
    for (const id of block31Ids) {
      const entry = preEntries.find((e) => e.def.id === id)!;
      expect(entry.unlocked).toBe(false);
      expect(entry.progressText).toBe('条件已满 · 进局或完赛自动领奖');
      expect(entry.progressRatio).toBe(1);
    }

    // First recordLiveDiscovery (baseStateChanged === false) grants all 4 achievements + 300 shards once!
    const sim = new RunelineSim(310901, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const snap = sim.getSnapshot();
    const preShards = vetStore.getData().inkShards;
    const retroOut = vetStore.recordLiveDiscovery(snap);
    expect(retroOut.changed).toBe(true);
    expect(retroOut.newlyUnlockedAchievements.map((a) => a.id)).toEqual([...block31Ids]);
    expect(retroOut.achievementShardsEarned).toBe(300);
    expect(vetStore.getData().inkShards).toBe(preShards + 300);
    expect(vetStore.getData().unlockedAchievements).toHaveLength(38);
    expect(vetStore.recordLiveDiscovery(snap).changed).toBe(false);

    // Full 38/38 backup round-trip
    const fullJson = exportSaveBackupJson(vetStore.getData(), settings.get(), 1_760_000_000_310);
    expect(validateAndParseSaveBackup(fullJson).ok).toBe(true);
    const fullStorage = new MemoryStorage();
    const fullStore = new MetaProgressStore(fullStorage);
    expect(importSaveBackupAtomic(fullJson, fullStore, new SettingsStore(fullStorage)).ok).toBe(true);
    expect(fullStore.getData().unlockedAchievements).toHaveLength(38);

    // Legacy 34/34 backup round-trip
    const leg34Json = exportSaveBackupJson(
      { ...vetStore.getData(), unlockedAchievements: [...legacy34Ids] },
      settings.get(),
      1_760_000_000_311,
    );
    expect(validateAndParseSaveBackup(leg34Json).ok).toBe(true);
    const legStorage = new MemoryStorage();
    const legStore = new MetaProgressStore(legStorage);
    expect(importSaveBackupAtomic(leg34Json, legStore, new SettingsStore(legStorage)).ok).toBe(true);
    expect(legStore.getData().unlockedAchievements).toEqual(legacy34Ids);

    // MetaModal renders all 38/38 achievements & 2300/2300 ink shards dynamically with 0 UI edits!
    const html = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'achievements',
      runeFilter: 'all',
      achievementFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-06',
      dailySeed: 20261206,
      metaData: fullStore.getData(),
      unlockedHeroCount: 21,
      unlockedRuneCount: 52,
      activeHeroPoolCount: 21,
      activeRunePoolCount: 52,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(html).toContain('成就殿堂：已达成 38 / 38 项');
    expect(html).toContain('已领成就墨晶 2300 / 2300');
    expect(html).toContain('日课三捷');
    expect(html).toContain('山海通览');
    expect(html).toContain('演武过半');
    expect(html).toContain('五岭余潮');
  });

  it('unlocks ach_daily_veteran_3 and ach_all_maps_endless_40 via real recordCompletedRun() and preserves zero-write fast path on 1-4 map Endless W40+', () => {
    // A) ach_daily_veteran_3 E2E through MetaProgressStore.recordCompletedRun()
    const dailyStorage = new MemoryStorage();
    const dailyStore = new MetaProgressStore(dailyStorage);
    expect(
      dailyStore.replaceDataStrict({
        ...dailyStore.getData(),
        unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => id !== 'ach_daily_veteran_3'),
      }),
    ).toBe(true);

    const submitDaily = (dateKey: string, victory: boolean, baseHp: number, nowMs: number) => {
      const cfg = getDailyChallengeConfig(dateKey);
      const sim = new RunelineSim(cfg.seed, {
        mapId: cfg.mapId,
        waveSet: 'm1_full',
        enableDraft: false,
        starterHeroes: ['jinge'],
      });
      const snap = sim.getSnapshot();
      return dailyStore.recordCompletedRun({
        mode: 'daily',
        dailyDate: dateKey,
        snapshot: {
          ...snap,
          phase: victory ? 'victory' : 'defeat',
          wave: victory ? snap.totalWaves : 15,
          baseHp: victory ? baseHp : 0,
        },
        replay: sim.exportReplay(),
        stateHash: sim.getStateHash(),
        nowMs,
      });
    };

    // Day 1 victory (1/3)
    const d1Win = submitDaily('2026-12-01', true, 14, 1_760_000_100_001);
    expect(d1Win.isNewDailyBest).toBe(true);
    expect(d1Win.newlyUnlockedAchievements).toHaveLength(0);

    // Day 1 repeat victory with higher HP MUST NOT double-count as 2 distinct dates!
    const d1Repeat = submitDaily('2026-12-01', true, 20, 1_760_000_100_002);
    expect(d1Repeat.isNewDailyBest).toBe(true);
    expect(d1Repeat.newlyUnlockedAchievements).toHaveLength(0);

    // Day 2 defeat MUST NOT count toward victories
    const d2Loss = submitDaily('2026-12-02', false, 0, 1_760_000_100_003);
    expect(d2Loss.newlyUnlockedAchievements).toHaveLength(0);

    // Day 2 victory (2/3)
    const d2Win = submitDaily('2026-12-02', true, 16, 1_760_000_100_004);
    expect(d2Win.isNewDailyBest).toBe(true);
    expect(d2Win.newlyUnlockedAchievements).toHaveLength(0);
    expect(
      getAchievementCodexEntries(dailyStore.getData()).find((e) => e.def.id === 'ach_daily_veteran_3')
        ?.progressText,
    ).toBe('已通关 2 / 3 期每日挑战');

    // Day 3 victory (3/3) -> unlocks ach_daily_veteran_3 & awards +60 shards once!
    const shardsBeforeDay3 = dailyStore.getData().inkShards;
    const d3Win = submitDaily('2026-12-03', true, 18, 1_760_000_100_005);
    expect(d3Win.isNewDailyBest).toBe(true);
    expect(d3Win.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_daily_veteran_3']);
    expect(d3Win.achievementShardsEarned).toBe(60);
    expect(dailyStore.getData().inkShards).toBe(shardsBeforeDay3 + d3Win.inkShardsEarned + 60);
    expect(dailyStore.getData().unlockedAchievements).toContain('ach_daily_veteran_3');

    // Day 4 victory -> already unlocked, zero duplicate achievement grant
    const d4Win = submitDaily('2026-12-04', true, 19, 1_760_000_100_006);
    expect(d4Win.newlyUnlockedAchievements).toHaveLength(0);
    expect(d4Win.achievementShardsEarned).toBe(0);

    // B) ach_all_maps_endless_40: zero-write fast path on maps 1-4 at W40+, AND direct recordCompletedRun() unlock on 5th map
    const endlessStorage = new MemoryStorage();
    const endlessStore = new MetaProgressStore(endlessStorage);
    expect(
      endlessStore.replaceDataStrict({
        ...endlessStore.getData(),
        discoveredHeroes: ['jinge'],
        bestEndlessWave: 45,
        bestEndlessByMap: {
          qingya_trail: 44,
          youjian_ravine: 41,
          star_summit: 40,
        },
        unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => id !== 'ach_all_maps_endless_40'),
      }),
    ).toBe(true);

    // Live tick on 4th map (mirror_crossing) at W45 (only 4/5 maps >= 40) MUST hit zero-write fast path!
    const mirrorSim = new RunelineSim(310501, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const mirrorSnap = mirrorSim.getSnapshot();
    const writesBefore4thMap = endlessStorage.writeCount;
    const fourthMapLive = endlessStore.recordLiveDiscovery({
      ...mirrorSnap,
      endlessMode: true,
      wave: 45,
      phase: 'prep',
    });
    expect(fourthMapLive.changed).toBe(false);
    expect(endlessStorage.writeCount).toBe(writesBefore4thMap);

    // Now seed 4 maps >= 40 and settle 5th map (ink_spiral) Endless W40 directly via recordCompletedRun() (no prior recordLiveDiscovery!)
    expect(
      endlessStore.replaceDataStrict({
        ...endlessStore.getData(),
        discoveredHeroes: ['jinge'],
        bestEndlessWave: 45,
        bestEndlessByMap: {
          qingya_trail: 44,
          youjian_ravine: 41,
          star_summit: 40,
          mirror_crossing: 42,
          ink_spiral: 39,
        },
        unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => id !== 'ach_all_maps_endless_40'),
      }),
    ).toBe(true);

    const spiralSim = new RunelineSim(310502, {
      mapId: 'ink_spiral',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const spiralSnap = spiralSim.getSnapshot();
    const shardsBefore5thMap = endlessStore.getData().inkShards;
    const map5Run = endlessStore.recordCompletedRun({
      mode: 'standard',
      snapshot: {
        ...spiralSnap,
        endlessMode: true,
        wave: 40,
        phase: 'defeat',
        baseHp: 0,
      },
      replay: spiralSim.exportReplay(),
      stateHash: spiralSim.getStateHash(),
      nowMs: 1_760_000_200_001,
    });
    expect(map5Run.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_all_maps_endless_40']);
    expect(map5Run.achievementShardsEarned).toBe(100);
    expect(endlessStore.getData().bestEndlessByMap?.ink_spiral).toBe(40);
    expect(endlessStore.getData().inkShards).toBe(
      shardsBefore5thMap + map5Run.inkShardsEarned + (map5Run.endlessMilestoneShardsEarned ?? 0) + 100,
    );
    expect(endlessStore.getData().unlockedAchievements).toContain('ach_all_maps_endless_40');

    // Follow-up W42 settlement on ink_spiral -> zero duplicate achievement grant
    const map5Repeat = endlessStore.recordCompletedRun({
      mode: 'standard',
      snapshot: {
        ...spiralSnap,
        endlessMode: true,
        wave: 42,
        phase: 'defeat',
        baseHp: 0,
      },
      replay: spiralSim.exportReplay(),
      stateHash: spiralSim.getStateHash(),
      nowMs: 1_760_000_200_002,
    });
    expect(map5Repeat.newlyUnlockedAchievements).toHaveLength(0);
    expect(map5Repeat.achievementShardsEarned).toBe(0);
  });
});
