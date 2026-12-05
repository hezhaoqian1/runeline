import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  RunelineSim,
  type SimEvent,
  type SimSnapshot,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_ID,
  ALL_ACHIEVEMENT_IDS,
  META_STORAGE_KEY,
  MetaProgressStore,
  STARTER_INK_SHARDS,
  evaluateAchievements,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  isValidAchievementId,
  type AchievementId,
} from '../../src/meta/storage';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { SettingsStore } from '../../src/meta/settings';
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

describe('Block 16: Endgame Prestige Achievements Hall Expansion (25 -> 30, +430 ink shards)', () => {
  const block16Ids: readonly AchievementId[] = [
    'ach_all_maps_ink',
    'ach_all_maps_abyss',
    'ach_endless_60',
    'ach_boss_breaker_25',
    'ach_codex_80',
  ];

  it('registers all 5 new endgame achievements (+430 shards, 25 -> 30 total) with valid metadata and progress text', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
    expect(ALL_ACHIEVEMENT_IDS.length).toBe(ACHIEVEMENTS.length);
    expect(new Set(ALL_ACHIEVEMENT_IDS).size).toBe(ACHIEVEMENTS.length);

    let addedShards = 0;
    for (const id of block16Ids) {
      expect(isValidAchievementId(id)).toBe(true);
      const def = ACHIEVEMENT_BY_ID[id];
      expect(def).toBeDefined();
      expect(def.title.length).toBeGreaterThan(1);
      expect(def.desc.length).toBeGreaterThan(6);
      expect(def.shardReward).toBeGreaterThanOrEqual(60);
      addedShards += def.shardReward;
    }
    expect(addedShards).toBe(430);
    const totalShards = ACHIEVEMENTS.reduce((acc, a) => acc + a.shardReward, 0);
    expect(totalShards).toBeGreaterThanOrEqual(1720);

    const store = new MetaProgressStore(new MemoryStorage());
    const entries = getAchievementCodexEntries(store.getData());
    expect(entries).toHaveLength(ACHIEVEMENTS.length);
    for (const id of block16Ids) {
      const entry = entries.find((e) => e.def.id === id);
      expect(entry).toBeDefined();
      expect(entry!.unlocked).toBe(false);
      expect(entry!.progressRatio).toBe(0);
      expect(entry!.progressText.length).toBeGreaterThan(4);
    }
  });

  it('unlocks all 5 new endgame achievements at exact thresholds (live & run completion) without double-granting shards', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const baseData = store.getData();

    // 1) ach_all_maps_ink & ach_all_maps_abyss: 4/5 maps NOT enough; 5/5 unlocks cleanly
    const fourInk = ALL_MAP_IDS.slice(0, 4).map((m) => `${m}:ink_tribulation`);
    expect(
      evaluateAchievements({ ...baseData, clearedDifficulties: fourInk }).map((a) => a.id),
    ).not.toContain('ach_all_maps_ink');
    const allInk = ALL_MAP_IDS.map((m) => `${m}:ink_tribulation`);
    expect(
      evaluateAchievements({ ...baseData, clearedDifficulties: allInk }).map((a) => a.id),
    ).toContain('ach_all_maps_ink');
    expect(
      evaluateAchievements({ ...baseData, clearedDifficulties: allInk }).map((a) => a.id),
    ).not.toContain('ach_all_maps_abyss');

    const fourAbyss = ALL_MAP_IDS.slice(0, 4).map((m) => `${m}:abyss_seal`);
    expect(
      evaluateAchievements({ ...baseData, clearedDifficulties: fourAbyss }).map((a) => a.id),
    ).not.toContain('ach_all_maps_abyss');
    const allAbyss = ALL_MAP_IDS.map((m) => `${m}:abyss_seal`);
    expect(
      evaluateAchievements({ ...baseData, clearedDifficulties: allAbyss }).map((a) => a.id),
    ).toContain('ach_all_maps_abyss');

    // Progress text tracks partial clears accurately
    const partialEntries = getAchievementCodexEntries({
      ...baseData,
      clearedDifficulties: [
        'qingya_trail:ink_tribulation',
        'youjian_ravine:ink_tribulation',
        'mirror_crossing:ink_tribulation',
        'star_summit:abyss_seal',
      ],
    });
    const inkEntry = partialEntries.find((e) => e.def.id === 'ach_all_maps_ink')!;
    expect(inkEntry.progressText).toBe('已渡墨劫 3 / 5 张山道');
    expect(inkEntry.progressRatio).toBeCloseTo(0.6, 5);
    const abyssEntry = partialEntries.find((e) => e.def.id === 'ach_all_maps_abyss')!;
    expect(abyssEntry.progressText).toBe('已破绝境 1 / 5 张山道');
    expect(abyssEntry.progressRatio).toBeCloseTo(0.2, 5);

    // 2) ach_endless_60: W59 does NOT unlock; live recordLiveDiscovery at W60 (even with zero other state delta!) unlocks immediately
    const sim = new RunelineSim(202616, { waveSet: 'm1_full', enableDraft: false });
    const baseSnap: SimSnapshot = sim.getSnapshot();
    // Pre-discover starter heroes on wave 1 so subsequent W59/W60 ticks have baseStateChanged === false
    store.recordLiveDiscovery(baseSnap);
    const w59Snap: SimSnapshot = {
      ...baseSnap,
      phase: 'wave',
      wave: 59,
      totalWaves: 30,
      endlessMode: true,
    };
    const live59 = store.recordLiveDiscovery(w59Snap);
    expect(live59.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_endless_50');
    expect(live59.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_endless_twin_boss');
    expect(live59.newlyUnlockedAchievements.map((a) => a.id)).not.toContain('ach_endless_60');

    const w60Snap: SimSnapshot = {
      ...w59Snap,
      wave: 60,
    };
    const shardsBefore60 = store.getData().inkShards;
    const live60 = store.recordLiveDiscovery(w60Snap);
    expect(live60.changed).toBe(true);
    expect(live60.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['ach_endless_60']);
    expect(store.getData().inkShards).toBe(
      shardsBefore60 + ACHIEVEMENT_BY_ID.ach_endless_60.shardReward,
    );
    // Repeat W60 tick does NOT re-grant shards
    const live60Repeat = store.recordLiveDiscovery(w60Snap);
    expect(live60Repeat.changed).toBe(false);
    expect(store.getData().inkShards).toBe(
      shardsBefore60 + ACHIEVEMENT_BY_ID.ach_endless_60.shardReward,
    );

    const w45Entry = getAchievementCodexEntries({ ...baseData, bestEndlessWave: 45 }).find(
      (e) => e.def.id === 'ach_endless_60',
    )!;
    expect(w45Entry.progressText).toBe('无尽最高第 45 / 60 波');
    expect(w45Entry.progressRatio).toBeCloseTo(0.5, 5);

    // 3) ach_boss_breaker_25: 24 interrupts NOT enough; 25th live interrupt unlocks & grants +60 shards once
    const makeInterruptEvents = (count: number): SimEvent[] =>
      Array.from({ length: count }, (_, idx) => ({
        type: 'boss_interrupted' as const,
        tick: 100 + idx,
        enemyId: 10 + idx,
        enemyType: 'boss_w5_rocklord' as const,
        heroId: 'jinge' as const,
        x: 300,
        y: 200,
        skillName: '石甲震山',
      }));
    const live24 = store.recordLiveDiscovery(baseSnap, makeInterruptEvents(24));
    expect(live24.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_boss_breaker');
    expect(live24.newlyUnlockedAchievements.map((a) => a.id)).not.toContain('ach_boss_breaker_25');
    expect(store.getData().totalBossInterrupts).toBe(24);
    const shardsBefore25 = store.getData().inkShards;
    const live25 = store.recordLiveDiscovery(baseSnap, makeInterruptEvents(1));
    expect(live25.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_boss_breaker_25');
    expect(store.getData().totalBossInterrupts).toBe(25);
    expect(store.getData().inkShards).toBe(
      shardsBefore25 + ACHIEVEMENT_BY_ID.ach_boss_breaker_25.shardReward,
    );
    // Repeat event does not re-unlock ach_boss_breaker_25
    const live26 = store.recordLiveDiscovery(baseSnap, makeInterruptEvents(1));
    expect(live26.newlyUnlockedAchievements.map((a) => a.id)).not.toContain('ach_boss_breaker_25');

    // 4) ach_codex_80: 79 items NOT enough; 80 items unlocks cleanly
    const partial79 = {
      ...baseData,
      discoveredHeroes: ALL_HERO_IDS.slice(0, 21),
      discoveredRunes: ALL_RUNE_IDS.slice(0, 40),
      discoveredEnemies: ALL_ENEMY_IDS.slice(0, 18),
      discoveredPacts: [] as const,
    };
    expect(getCodexProgressSummary(partial79).totalDiscovered).toBe(79);
    expect(evaluateAchievements(partial79).map((a) => a.id)).not.toContain('ach_codex_80');
    const entry79 = getAchievementCodexEntries(partial79).find((e) => e.def.id === 'ach_codex_80')!;
    expect(entry79.progressText).toBe('全图鉴点亮 79 / 80 项');
    expect(entry79.progressRatio).toBeCloseTo(79 / 80, 5);

    const full80 = {
      ...partial79,
      discoveredPacts: ALL_ENDLESS_PACT_IDS.slice(0, 1),
    };
    expect(getCodexProgressSummary(full80).totalDiscovered).toBe(80);
    expect(evaluateAchievements(full80).map((a) => a.id)).toContain('ach_codex_80');
  });

  it('triggers ach_all_maps_ink & ach_all_maps_abyss via recordCompletedRun on 5th map clear and round-trips backups safely', () => {
    const storage = new MemoryStorage();
    const seedStore = new MetaProgressStore(storage);
    const seedData = seedStore.getData();
    // Seed 4/5 Ink & 4/5 Abyss clears (missing mirror_crossing)
    const fourMaps = ALL_MAP_IDS.filter((m) => m !== 'mirror_crossing');
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        ...seedData,
        clearedDifficulties: [
          ...fourMaps.map((m) => `${m}:ink_tribulation`),
          ...fourMaps.map((m) => `${m}:abyss_seal`),
        ],
        unlockedAchievements: ['ach_first_blood', 'ach_clear_30', 'ach_ascension_2', 'ach_ascension_3'],
      }),
    );

    const store = new MetaProgressStore(storage);
    const inkSim = new RunelineSim(202616, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
    });
    const inkVictorySnap: SimSnapshot = {
      ...inkSim.getSnapshot(),
      phase: 'victory',
      wave: 30,
      totalWaves: 30,
      baseHp: 12,
      enemies: [],
    };
    const inkOut = store.recordCompletedRun({
      mode: 'standard',
      snapshot: inkVictorySnap,
      stateHash: inkSim.getStateHash(),
      replay: inkSim.exportReplay(),
    });
    expect(inkOut.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_all_maps_ink');
    expect(inkOut.newlyUnlockedAchievements.map((a) => a.id)).not.toContain('ach_all_maps_abyss');

    const abyssSim = new RunelineSim(202617, {
      mapId: 'mirror_crossing',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      enableDraft: false,
    });
    const abyssVictorySnap: SimSnapshot = {
      ...abyssSim.getSnapshot(),
      phase: 'victory',
      wave: 30,
      totalWaves: 30,
      baseHp: 10,
      enemies: [],
    };
    const abyssOut = store.recordCompletedRun({
      mode: 'standard',
      snapshot: abyssVictorySnap,
      stateHash: abyssSim.getStateHash(),
      replay: abyssSim.exportReplay(),
    });
    expect(abyssOut.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_all_maps_abyss');
    expect(store.getData().inkShards).toBeGreaterThanOrEqual(
      STARTER_INK_SHARDS +
        ACHIEVEMENT_BY_ID.ach_all_maps_ink.shardReward +
        ACHIEVEMENT_BY_ID.ach_all_maps_abyss.shardReward,
    );

    // Save backup round-trip preserves all 5 Block 16 IDs, and legacy 25-achievement backup imports cleanly
    const settings = new SettingsStore(storage);
    const fullBackupJson = exportSaveBackupJson(
      {
        ...store.getData(),
        unlockedAchievements: [...ALL_ACHIEVEMENT_IDS],
      },
      settings.get(),
      1_760_000_000_160,
    );
    expect(validateAndParseSaveBackup(fullBackupJson).ok).toBe(true);
    const storage2 = new MemoryStorage();
    const store2 = new MetaProgressStore(storage2);
    const settings2 = new SettingsStore(storage2);
    expect(importSaveBackupAtomic(fullBackupJson, store2, settings2).ok).toBe(true);
    for (const id of block16Ids) {
      expect(store2.getData().unlockedAchievements).toContain(id);
    }

    const legacy25Ids = ALL_ACHIEVEMENT_IDS.slice(0, 25);
    const legacyBackupJson = exportSaveBackupJson(
      {
        ...seedData,
        unlockedAchievements: [...legacy25Ids],
      },
      settings.get(),
      1_760_000_000_161,
    );
    expect(validateAndParseSaveBackup(legacyBackupJson).ok).toBe(true);
    const storage3 = new MemoryStorage();
    const store3 = new MetaProgressStore(storage3);
    const settings3 = new SettingsStore(storage3);
    expect(importSaveBackupAtomic(legacyBackupJson, store3, settings3).ok).toBe(true);
    expect(store3.getData().unlockedAchievements).toEqual(legacy25Ids);
    for (const id of block16Ids) {
      expect(store3.getData().unlockedAchievements).not.toContain(id);
    }
  });
});
