import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  RunelineSim,
  getPuzzleDef,
  getWeeklyChallengeConfig,
  getWeeklyChallengeMapIdForPoolSize,
  type MapId,
  type WeeklyMutatorId,
} from '../../src/sim';
import {
  CURRENT_BALANCE_VERSION,
  LEGACY_BALANCE_VERSION,
  META_STORAGE_KEY,
  MetaProgressStore,
  formatImportedReplayVersionSuffix,
  getDailyChallengeConfig,
  getDailyChallengeSeed,
  getLegacy6WeeklyMutators,
  getLegacyWeeklyMutatorsForPoolSize,
  isValidDailyRecord,
  isValidPuzzleRecord,
  isValidRunRecord,
  isValidWeeklyRecord,
  validateDailyReplayConfig,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';
import {
  DEFAULT_BGM_VOLUME,
  DEFAULT_KEYBINDINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
} from '../../src/meta/settings';
import {
  SAVE_BACKUP_FORMAT,
  computeSaveBackupChecksum,
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { ReplayPlayer } from '../../src/meta/replayPlayer';
import { ActiveRunSaveStore } from '../../src/meta/activeRunSave';

function createMemStorage() {
  const map = new Map<string, string>();
  return {
    getItem(k: string): string | null {
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string): void {
      map.set(k, v);
    },
    removeItem(k: string): void {
      map.delete(k);
    },
  };
}

function findWeekWhereLegacy6DiffersFromCurrent8(): {
  weekKey: string;
  legacyMutators: readonly [WeeklyMutatorId, WeeklyMutatorId];
  currentMutators: readonly [WeeklyMutatorId, WeeklyMutatorId];
} {
  for (let w = 1; w <= 52; w++) {
    const weekKey = `2026-W${String(w).padStart(2, '0')}`;
    const legacy = getLegacy6WeeklyMutators(weekKey);
    const current = getWeeklyChallengeConfig(weekKey).mutators;
    if (legacy[0] !== current[0] || legacy[1] !== current[1]) {
      return { weekKey, legacyMutators: legacy, currentMutators: current };
    }
  }
  throw new Error('Expected at least one week where 6-mutator and 8-mutator rotations differ');
}

function legacy3MapDailyId(dateKey: string): MapId {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dayNumber = Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
  const idx = ((dayNumber % 3) + 3) % 3;
  return ALL_MAP_IDS.slice(0, 3)[idx]!;
}

function legacy4MapDailyId(dateKey: string): MapId {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dayNumber = Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
  const idx = ((dayNumber % 4) + 4) % 4;
  return ALL_MAP_IDS.slice(0, 4)[idx]!;
}

function makeSignedLegacyBackup(meta: Record<string, unknown>, settings: Record<string, unknown>): string {
  const cleanMeta = JSON.parse(JSON.stringify(meta));
  const cleanSettings = JSON.parse(JSON.stringify(settings));
  return JSON.stringify({
    format: SAVE_BACKUP_FORMAT,
    version: 1,
    exportedAt: 1796000000000,
    checksum: computeSaveBackupChecksum(cleanMeta, cleanSettings),
    meta: cleanMeta,
    settings: cleanSettings,
  });
}

function makeBaselineM12Settings(): Record<string, unknown> {
  return {
    version: 1,
    bgmVolume: 55,
    bgmMuted: false,
    sfxVolume: 80,
    muted: false,
    quality: 'high',
    screenShake: true,
    showFps: false,
    keybindings: { ...DEFAULT_KEYBINDINGS },
  };
}

function makeStandardLegacyRun(seed: number) {
  const sim = new RunelineSim(seed, {
    enableDraft: true,
    enableRewards: true,
    waveSet: 'm1_full',
    unlockedHeroes: ALL_HERO_IDS.slice(0, 10),
    unlockedRunes: ALL_RUNE_IDS.slice(0, 24),
  });
  for (const h of sim.getSnapshot().draft!.candidates.slice(0, 3)) {
    sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
  }
  sim.issueCommand({ type: 'start_wave' });
  sim.step(60);
  return {
    id: `run-${seed}`,
    timestamp: 1795000000000,
    mode: 'standard' as const,
    seed,
    victory: false,
    waveReached: 5,
    totalWaves: 30,
    baseHp: 0,
    enemiesKilled: 42,
    ultCasts: 6,
    perfectUlts: 4,
    heroes: [
      { id: 'jinge', star: 1 },
      { id: 'chizhu', star: 1 },
      { id: 'linyan', star: 2 },
    ],
    runes: ['rune_highland_crown'],
    synergies: [{ tag: '焰', tier: 2 }],
    stateHash: sim.getStateHash(),
    replay: sim.exportReplay(),
  };
}

function makeLegacy6WeeklyRecord(
  weekKey: string,
  legacyMutators: readonly [WeeklyMutatorId, WeeklyMutatorId],
  useLegacy16HeroPool = false,
) {
  const cfg = getWeeklyChallengeConfig(weekKey);
  const sim = new RunelineSim(cfg.seed, {
    mapId: cfg.mapId,
    difficulty: 'normal',
    waveSet: 'm1_full',
    enableDraft: true,
    enableRewards: true,
    unlockedHeroes: useLegacy16HeroPool ? ALL_HERO_IDS.slice(0, 16) : [...ALL_HERO_IDS],
    unlockedRunes: useLegacy16HeroPool ? ALL_RUNE_IDS.slice(0, 40) : [...ALL_RUNE_IDS],
    weeklyMutators: legacyMutators,
  });
  for (const h of sim.getSnapshot().draft!.candidates.slice(0, 3)) {
    sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
  }
  sim.issueCommand({ type: 'start_wave' });
  sim.step(90);
  // Omit balanceVersion exactly as M11-3 .. M14-3 persisted records did
  return {
    weekKey,
    seed: cfg.seed,
    mapId: cfg.mapId,
    mutators: [legacyMutators[0], legacyMutators[1]],
    victory: true,
    waveReached: 30,
    totalWaves: 30,
    baseHp: 14,
    perfectUlts: 11,
    stateHash: sim.getStateHash(),
    replay: sim.exportReplay(),
    verified: true,
    updatedAt: 1795500000000,
  };
}

function makeBaselineM12Meta(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  // Exact 32-field MetaProgressData shape exported by M12-2 (commit 1feb9ad):
  // notably NO `completedPuzzles` and NO `puzzleRecords`!
  return {
    version: 1,
    totalRuns: 8,
    victories: 2,
    bestWave: 30,
    bestEndlessWave: 36,
    bestEndlessByDifficulty: { normal: 36 },
    bestVictoryHp: 20,
    totalKills: 1200,
    totalPerfectUlts: 45,
    totalBossInterrupts: 9,
    hasThreeStarHero: true,
    hasSixTierSynergy: true,
    hasFlawlessVictory: true,
    bestRunPerfectUlts: 14,
    bestRunPacts: 2,
    inkShards: 420,
    unlockAllOverride: false,
    unlockedMilestones: ['reach_wave_5', 'clear_boss_5', 'perfect_ults_10', 'first_victory'],
    manualUnlockedHeroes: [],
    pendingSpotlightHeroes: [],
    manualUnlockedRunes: [],
    pendingSpotlightRunes: [],
    pendingSpotlightDifficulties: [],
    clearedDifficulties: ['qingya_trail:normal'],
    discoveredHeroes: ['jinge', 'chizhu', 'linyan'],
    discoveredRunes: ['rune_highland_crown'],
    discoveredEnemies: ['ink_runner', 'boss_w5_rocklord'],
    discoveredPacts: ['pact_overdrive_ult'],
    unlockedAchievements: ['ach_clear_30'],
    recentRuns: [makeStandardLegacyRun(120201)],
    dailyRecords: {},
    weeklyRecords: {},
    ...overrides,
  };
}

describe('Legacy save & backup backward compatibility across M3 -> M15-1B', () => {
  it('loads M3-1/M3-3 minimal localStorage save (with pre-M7 daily record lacking mapId & extra replay field) and M9-1 settings cleanly', () => {
    const storage = createMemStorage();
    const run = makeStandardLegacyRun(30101);
    const m3DailyDate = '2026-11-20';
    const m3Meta = {
      version: 1,
      totalRuns: 3,
      victories: 1,
      bestWave: 30,
      bestVictoryHp: 18,
      totalKills: 400,
      totalPerfectUlts: 12,
      unlockAllOverride: false,
      unlockedMilestones: ['reach_wave_5', 'clear_boss_5', 'first_victory'],
      recentRuns: [run],
      dailyRecords: {
        [m3DailyDate]: {
          dateKey: m3DailyDate,
          seed: getDailyChallengeSeed(m3DailyDate),
          // M3-3 had no mapId and included an extra `replay` property
          victory: false,
          waveReached: 14,
          totalWaves: 30,
          baseHp: 0,
          perfectUlts: 5,
          stateHash: 'a1b2c3d4',
          updatedAt: 1794000000000,
          replay: run.replay,
        },
      },
    };
    storage.setItem(META_STORAGE_KEY, JSON.stringify(m3Meta));

    // M9-1 settings lacked bgmVolume and bgmMuted
    const m9Settings = {
      version: 1,
      sfxVolume: 65,
      muted: false,
      quality: 'medium',
      screenShake: false,
      showFps: true,
      keybindings: { ...DEFAULT_KEYBINDINGS, startWave: 'KeyG' },
    };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(m9Settings));

    const metaStore = new MetaProgressStore(storage);
    const loaded = metaStore.getData();
    expect(loaded.totalRuns).toBe(3);
    expect(loaded.victories).toBe(1);
    expect(loaded.recentRuns).toHaveLength(1);
    expect(loaded.dailyRecords[m3DailyDate]).toBeDefined();
    expect(loaded.dailyRecords[m3DailyDate]?.waveReached).toBe(14);
    expect(loaded.clearedDifficulties).toContain('qingya_trail:normal');
    expect(loaded.inkShards).toBeGreaterThan(0);
    expect(loaded.completedPuzzles).toEqual([]);
    expect(loaded.puzzleRecords).toEqual({});

    const settingsStore = new SettingsStore(storage);
    const s = settingsStore.get();
    expect(s.sfxVolume).toBe(65);
    expect(s.bgmVolume).toBe(DEFAULT_BGM_VOLUME);
    expect(s.bgmMuted).toBe(false);
    expect(s.quality).toBe('medium');
    expect(s.keybindings.startWave).toBe('KeyG');
  });

  it('imports M12-2 full backup JSON carrying BOTH M7-M10 3-map daily records AND M11-M14 6-mutator weekly records losslessly', () => {
    // Pick a real date where 3-map rotation !== 4-map rotation
    const legacyDate = '2026-12-02';
    const map3 = legacy3MapDailyId(legacyDate);
    const map4 = getDailyChallengeConfig(legacyDate).mapId;
    expect(map3).not.toBe(map4);

    const { weekKey, legacyMutators, currentMutators } = findWeekWhereLegacy6DiffersFromCurrent8();
    expect(legacyMutators).not.toEqual(currentMutators);

    // Pin to the legacy 16-hero / 40-rune canonical fair pool (M11-3..M15-1) so 17+ hero expansion stays 100% backward-compatible
    const legacyWeekly = makeLegacy6WeeklyRecord(weekKey, legacyMutators, true);
    expect(legacyWeekly.replay.options?.unlockedHeroes).toHaveLength(16);
    const legacyDaily = {
      dateKey: legacyDate,
      seed: getDailyChallengeSeed(legacyDate),
      mapId: map3,
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 17,
      perfectUlts: 9,
      stateHash: 'deadbeef',
      updatedAt: 1795600000000,
    };

    const m12BackupJson = makeSignedLegacyBackup(
      makeBaselineM12Meta({
        dailyRecords: { [legacyDate]: legacyDaily },
        weeklyRecords: { [weekKey]: legacyWeekly },
      }),
      makeBaselineM12Settings(),
    );

    const parsed = validateAndParseSaveBackup(m12BackupJson);
    expect(parsed.ok).toBe(true);

    const storage = createMemStorage();
    const metaStore = new MetaProgressStore(storage);
    const settingsStore = new SettingsStore(storage);
    const imported = importSaveBackupAtomic(m12BackupJson, metaStore, settingsStore);
    expect(imported.ok).toBe(true);

    const data = metaStore.getData();
    expect(data.dailyRecords[legacyDate]?.mapId).toBe(map3);
    expect(data.weeklyRecords[weekKey]?.mutators).toEqual([legacyMutators[0], legacyMutators[1]]);
    expect(data.recentRuns).toHaveLength(1);
    expect(data.completedPuzzles).toEqual([]);
    expect(data.puzzleRecords).toEqual({});

    // Reload from persisted localStorage to verify MetaProgressStore.load() ALSO preserves both records
    const reloaded = new MetaProgressStore(storage).getData();
    expect(reloaded.dailyRecords[legacyDate]?.mapId).toBe(map3);
    expect(reloaded.weeklyRecords[weekKey]?.mutators).toEqual([legacyMutators[0], legacyMutators[1]]);

    // Imported legacy weekly replay plays cleanly in ReplayPlayer and flags v1 version mismatch
    const rec = reloaded.weeklyRecords[weekKey]!;
    const player = new ReplayPlayer(
      rec.replay,
      rec.stateHash,
      weekKey,
      rec.balanceVersion ?? LEGACY_BALANCE_VERSION,
    );
    expect(player.getState().balanceVersion).toBe(LEGACY_BALANCE_VERSION);
    expect(player.getState().balanceVersionMismatch).toBe(true);
  });

  it('imports M13-3a (with completedPuzzles, no puzzleRecords) and M14-1/M14-3 (with puzzleRecords, no balanceVersion) backups losslessly', () => {
    const { weekKey, legacyMutators } = findWeekWhereLegacy6DiffersFromCurrent8();
    const legacyWeekly = makeLegacy6WeeklyRecord(weekKey, legacyMutators);

    // 1) M13-3a backup: has completedPuzzles, NO puzzleRecords
    const m13BackupJson = makeSignedLegacyBackup(
      makeBaselineM12Meta({
        completedPuzzles: ['pz_01_highland_antiair', 'pz_03_boss_interrupt'],
        weeklyRecords: { [weekKey]: legacyWeekly },
      }),
      makeBaselineM12Settings(),
    );
    const m13Store = new MetaProgressStore(createMemStorage());
    const m13Settings = new SettingsStore(createMemStorage());
    const m13Res = importSaveBackupAtomic(m13BackupJson, m13Store, m13Settings);
    expect(m13Res.ok).toBe(true);
    expect(m13Store.getData().completedPuzzles).toEqual([
      'pz_01_highland_antiair',
      'pz_03_boss_interrupt',
    ]);
    expect(m13Store.getData().puzzleRecords).toEqual({});

    // 2) M14-1 / M14-3 backup: has completedPuzzles + puzzleRecords (no balanceVersion)
    const pzDef = getPuzzleDef('pz_01_highland_antiair')!;
    const pzSim = new RunelineSim(pzDef.seed, { puzzleId: pzDef.id });
    pzSim.issueCommand({ type: 'start_wave' });
    pzSim.step(30);
    const pzReplay = pzSim.exportReplay();
    const m14BackupJson = makeSignedLegacyBackup(
      makeBaselineM12Meta({
        completedPuzzles: ['pz_01_highland_antiair'],
        puzzleRecords: {
          pz_01_highland_antiair: {
            puzzleId: 'pz_01_highland_antiair',
            baseHp: pzDef.baseHp,
            maxBaseHp: pzDef.baseHp,
            perfectUlts: 2,
            totalTicks: pzReplay.totalTicks,
            stateHash: pzSim.getStateHash(),
            replay: pzReplay,
            updatedAt: 1795800000000,
          },
        },
        weeklyRecords: { [weekKey]: legacyWeekly },
      }),
      makeBaselineM12Settings(),
    );
    const m14Storage = createMemStorage();
    const m14Store = new MetaProgressStore(m14Storage);
    const m14Settings = new SettingsStore(m14Storage);
    const m14Res = importSaveBackupAtomic(m14BackupJson, m14Store, m14Settings);
    expect(m14Res.ok).toBe(true);
    expect(m14Store.getData().puzzleRecords.pz_01_highland_antiair?.stateHash).toBe(
      pzSim.getStateHash(),
    );
    expect(m14Store.getData().weeklyRecords[weekKey]?.mutators).toEqual([
      legacyMutators[0],
      legacyMutators[1],
    ]);
  });

  it('still rejects forged mutator pairs, cross-mixed weekly mutators, forged daily maps, and legacy rules on live submissions', () => {
    const legacyDate = '2026-12-02';
    const map3 = legacy3MapDailyId(legacyDate);
    const map4 = legacy4MapDailyId(legacyDate);
    const mapCur = getDailyChallengeConfig(legacyDate).mapId;
    const forgedMap = ALL_MAP_IDS.find((m) => m !== map3 && m !== map4 && m !== mapCur)!;

    // Daily: 3-map & 4-map historical records pass isValidDailyRecord, forged map STILL rejected, and live validateDailyReplayConfig STILL rejects legacy pools!
    const baseDaily = {
      dateKey: legacyDate,
      seed: getDailyChallengeSeed(legacyDate),
      mapId: map3,
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 15,
      perfectUlts: 7,
      stateHash: '12345678',
      updatedAt: 1795600000000,
    };
    expect(isValidDailyRecord(legacyDate, baseDaily)).toBe(true);
    expect(isValidDailyRecord(legacyDate, { ...baseDaily, mapId: map4 })).toBe(true);
    expect(isValidDailyRecord(legacyDate, { ...baseDaily, mapId: forgedMap })).toBe(false);

    // Weekly: legacy 4-map rotation record passes isValidWeeklyRecord when replay matches, while forged map fails
    const legacy4WeekKey = '2026-W49';
    const legacy4WeekMap = getWeeklyChallengeMapIdForPoolSize(legacy4WeekKey, 4);
    const curWeekCfg = getWeeklyChallengeConfig(legacy4WeekKey);
    const legacy4WeekSim = new RunelineSim(curWeekCfg.seed, {
      mapId: legacy4WeekMap,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      weeklyMutators: curWeekCfg.mutators,
    });
    for (const h of legacy4WeekSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      legacy4WeekSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    legacy4WeekSim.issueCommand({ type: 'start_wave' });
    legacy4WeekSim.step(30);
    const legacy4WeekRec = {
      weekKey: legacy4WeekKey,
      seed: curWeekCfg.seed,
      mapId: legacy4WeekMap,
      mutators: [...curWeekCfg.mutators],
      victory: false,
      waveReached: 1,
      totalWaves: 30,
      baseHp: 0,
      perfectUlts: 0,
      stateHash: legacy4WeekSim.getStateHash(),
      replay: legacy4WeekSim.exportReplay(),
      verified: true,
      updatedAt: 1795600000000,
    };
    expect(isValidWeeklyRecord(legacy4WeekKey, legacy4WeekRec)).toBe(true);
    const forgedWeekMap = ALL_MAP_IDS.find((m) => m !== legacy4WeekMap && m !== curWeekCfg.mapId)!;
    expect(isValidWeeklyRecord(legacy4WeekKey, { ...legacy4WeekRec, mapId: forgedWeekMap })).toBe(false);

    // ActiveRunSaveStore MUST preserve mid-run legacy 4-map weekly saves across save -> load -> re-save without wiping!
    const activeRunStorage = createMemStorage();
    const activeStore = new ActiveRunSaveStore(activeRunStorage);
    const savedLegacy4 = activeStore.save({
      mode: 'weekly',
      weeklyKey: legacy4WeekKey,
      snapshot: legacy4WeekSim.getSnapshot(),
      stateHash: legacy4WeekSim.getStateHash(),
      replay: legacy4WeekSim.exportReplay(),
      nowMs: 1795600001000,
    });
    expect(savedLegacy4).not.toBeNull();
    expect(savedLegacy4!.summary.mapId).toBe(legacy4WeekMap);
    const reloadedLegacy4 = activeStore.load();
    expect(reloadedLegacy4).not.toBeNull();
    expect(reloadedLegacy4!.summary.mapId).toBe(legacy4WeekMap);
    expect(reloadedLegacy4!.stateHash).toBe(legacy4WeekSim.getStateHash());

    const liveLegacyDailySim = new RunelineSim(baseDaily.seed, {
      mapId: map3,
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
    });
    expect(validateDailyReplayConfig(legacyDate, liveLegacyDailySim.exportReplay()).ok).toBe(false);

    // Weekly: forged mutators & cross-mixed record/replay mutators STILL rejected; live submission rejects old 6-mutator pair!
    const { weekKey, legacyMutators, currentMutators } = findWeekWhereLegacy6DiffersFromCurrent8();
    const legacyWeekly = makeLegacy6WeeklyRecord(weekKey, legacyMutators);
    expect(isValidWeeklyRecord(weekKey, legacyWeekly)).toBe(true);

    // Cross-mixed record mutators (current8) vs replay mutators (legacy6) -> MUST FAIL
    expect(
      isValidWeeklyRecord(weekKey, {
        ...legacyWeekly,
        mutators: [currentMutators[0], currentMutators[1]],
      }),
    ).toBe(false);

    // Arbitrary forged pair matching neither legacy6, legacy8, legacy10, legacy12, nor current -> MUST FAIL
    const legacy8Mutators = getLegacyWeeklyMutatorsForPoolSize(weekKey, 8);
    const legacy10Mutators = getLegacyWeeklyMutatorsForPoolSize(weekKey, 10);
    const legacy12Mutators = getLegacyWeeklyMutatorsForPoolSize(weekKey, 12);
    let forgedPair: [WeeklyMutatorId, WeeklyMutatorId] | null = null;
    for (let i = 0; i < ALL_WEEKLY_MUTATOR_IDS.length && !forgedPair; i++) {
      for (let j = i + 1; j < ALL_WEEKLY_MUTATOR_IDS.length && !forgedPair; j++) {
        const a = ALL_WEEKLY_MUTATOR_IDS[i]!;
        const b = ALL_WEEKLY_MUTATOR_IDS[j]!;
        const matchesCur = a === currentMutators[0] && b === currentMutators[1];
        const matchesLeg6 = a === legacyMutators[0] && b === legacyMutators[1];
        const matchesLeg8 = a === legacy8Mutators[0] && b === legacy8Mutators[1];
        const matchesLeg10 = a === legacy10Mutators[0] && b === legacy10Mutators[1];
        const matchesLeg12 = a === legacy12Mutators[0] && b === legacy12Mutators[1];
        if (!matchesCur && !matchesLeg6 && !matchesLeg8 && !matchesLeg10 && !matchesLeg12) {
          forgedPair = [a, b];
        }
      }
    }
    expect(forgedPair).not.toBeNull();
    const forgedWeekly = makeLegacy6WeeklyRecord(weekKey, forgedPair!);
    expect(isValidWeeklyRecord(weekKey, forgedWeekly)).toBe(false);

    // Live weekly submission MUST still enforce current 8-mutator official config
    const liveVerify = verifyWeeklyRunSubmission(
      weekKey,
      legacyWeekly.replay,
      legacyWeekly.stateHash,
    );
    expect(liveVerify.ok).toBe(false);

    // Persisted weekly records from intermediate hero-pool sizes (16, 17, 18, ... up to current) remain valid
    // so adding new heroes NEVER invalidates older players' pinned weekly records or backups!
    for (let heroPoolSize = 16; heroPoolSize <= ALL_HERO_IDS.length; heroPoolSize++) {
      const cfg = getWeeklyChallengeConfig(weekKey);
      const pinnedSim = new RunelineSim(cfg.seed, {
        mapId: cfg.mapId,
        difficulty: 'normal',
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
        unlockedHeroes: ALL_HERO_IDS.slice(0, heroPoolSize),
        unlockedRunes: ALL_RUNE_IDS.slice(0, 40),
        weeklyMutators: cfg.mutators,
      });
      for (const h of pinnedSim.getSnapshot().draft!.candidates.slice(0, 3)) {
        pinnedSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
      }
      pinnedSim.issueCommand({ type: 'start_wave' });
      pinnedSim.step(30);
      const rec = {
        weekKey,
        seed: cfg.seed,
        mapId: cfg.mapId,
        mutators: [cfg.mutators[0], cfg.mutators[1]],
        victory: true,
        waveReached: 30,
        totalWaves: 30,
        baseHp: 15,
        perfectUlts: 8,
        stateHash: pinnedSim.getStateHash(),
        replay: pinnedSim.exportReplay(),
        verified: true,
        updatedAt: 1795900000000,
      };
      expect(isValidWeeklyRecord(weekKey, rec)).toBe(true);
    }
  });

  it('imports real v13 and v14 legacy save backups, normalizes omitted top-level balanceVersion from replay.options across recentRuns/weeklyRecords/puzzleRecords, and preserves bit-exact replay verification', () => {
    // 1) Real v13 vs v14 diverging youjian_ravine ink_tribulation W5 replay (4 ults)
    const runYoujian4Ult = (bv: 13 | 14) => {
      const sim = new RunelineSim(20261401, {
        starterHeroes: ['linyan', 'jinge', 'chizhu', 'bingzhang'],
        waveSet: 'm1_full',
        enableDraft: false,
        enableRewards: false,
        mapId: 'youjian_ravine',
        difficulty: 'ink_tribulation',
        startWave: 5,
        balanceVersion: bv,
      });
      sim.issueCommand({ type: 'start_wave' });
      sim.step(492);
      sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
      sim.step(396);
      sim.issueCommand({ type: 'cast_ult', slotIndex: 1 });
      sim.step(144);
      sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
      sim.step(84);
      sim.issueCommand({ type: 'cast_ult', slotIndex: 3 });
      sim.step(444);
      return {
        hash: sim.getStateHash(),
        replay: sim.exportReplay(),
      };
    };

    const v13RunSim = runYoujian4Ult(13);
    const v14RunSim = runYoujian4Ult(14);
    expect(v13RunSim.hash).toBe('f4e8e4c8');
    expect(v14RunSim.hash).not.toBe(v13RunSim.hash);

    const makeVersionedWeekly = (weekKey: string, bv: 13 | 14, omitTopLevel: boolean, omitInner: boolean) => {
      const cfg = getWeeklyChallengeConfig(weekKey);
      const sim = new RunelineSim(cfg.seed, {
        mapId: cfg.mapId,
        difficulty: 'normal',
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
        weeklyMutators: cfg.mutators,
        balanceVersion: bv,
      });
      for (const h of sim.getSnapshot().draft!.candidates.slice(0, 3)) {
        sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
      }
      sim.issueCommand({ type: 'start_wave' });
      sim.step(60);
      const rawReplay = sim.exportReplay();
      const replay = omitInner
        ? {
            ...rawReplay,
            options: Object.fromEntries(
              Object.entries(rawReplay.options ?? {}).filter(([k]) => k !== 'balanceVersion'),
            ),
          }
        : rawReplay;
      return {
        weekKey,
        seed: cfg.seed,
        mapId: cfg.mapId,
        mutators: [cfg.mutators[0], cfg.mutators[1]],
        victory: true,
        waveReached: 30,
        totalWaves: 30,
        baseHp: 18,
        perfectUlts: 9,
        stateHash: sim.getStateHash(),
        ...(omitTopLevel ? {} : { balanceVersion: bv }),
        replay,
        verified: true,
        updatedAt: 1796100000000,
      };
    };

    const makeVersionedPuzzle = (
      puzzleId: 'pz_01_highland_antiair' | 'pz_03_boss_interrupt',
      bv: 13 | 14,
      omitTopLevel: boolean,
      omitInner: boolean,
    ) => {
      const def = getPuzzleDef(puzzleId)!;
      const sim = new RunelineSim(def.seed, { puzzleId: def.id, balanceVersion: bv });
      sim.issueCommand({ type: 'start_wave' });
      sim.step(30);
      const rawReplay = sim.exportReplay();
      const replay = omitInner ? { ...rawReplay, options: { puzzleId: def.id } } : rawReplay;
      return {
        puzzleId,
        baseHp: def.baseHp,
        maxBaseHp: def.baseHp,
        perfectUlts: 2,
        totalTicks: replay.totalTicks,
        stateHash: sim.getStateHash(),
        ...(omitTopLevel ? {} : { balanceVersion: bv }),
        replay,
        updatedAt: 1796100000000,
      };
    };

    const makeRunEntry = (
      id: string,
      simRes: { hash: string; replay: ReturnType<RunelineSim['exportReplay']> },
      bv: 13 | 14,
      omitTopLevel: boolean,
      omitInner: boolean,
    ) => {
      const replay = omitInner
        ? {
            ...simRes.replay,
            options: Object.fromEntries(
              Object.entries(simRes.replay.options ?? {}).filter(([k]) => k !== 'balanceVersion'),
            ),
          }
        : simRes.replay;
      return {
        ...makeStandardLegacyRun(20261401),
        id,
        mapId: 'youjian_ravine' as const,
        difficulty: 'ink_tribulation' as const,
        stateHash: simRes.hash,
        ...(omitTopLevel ? {} : { balanceVersion: bv }),
        replay,
      };
    };

    // Case A: Real v13 backup exported in classic v13 shape (top-level balanceVersion=13, replay.options omits balanceVersion)
    // AND Case B: v13 & v14 backups where top-level balanceVersion is omitted while replay.options.balanceVersion carries 13 / 14
    // AND Case C: Pre-versioning legacy v1 record (both omitted) alongside v13 & v14 in the same save
    const v13ClassicRun = makeRunEntry('run-v13-classic', v13RunSim, 13, false, true);
    const v13NormalizedRun = makeRunEntry('run-v13-inner-only', v13RunSim, 13, true, false);
    const v14ExplicitRun = makeRunEntry('run-v14-explicit', v14RunSim, 14, false, false);
    const v14NormalizedRun = makeRunEntry('run-v14-inner-only', v14RunSim, 14, true, false);
    const legacyV1Run = makeStandardLegacyRun(120299);

    const v13WeeklyClassic = makeVersionedWeekly('2026-W44', 13, false, true);
    const v13WeeklyInnerOnly = makeVersionedWeekly('2026-W45', 13, true, false);
    const v14WeeklyInnerOnly = makeVersionedWeekly('2026-W46', 14, true, false);

    const v13PuzzleInnerOnly = makeVersionedPuzzle('pz_01_highland_antiair', 13, true, false);
    const v14PuzzleInnerOnly = makeVersionedPuzzle('pz_03_boss_interrupt', 14, true, false);

    const backupJson = makeSignedLegacyBackup(
      makeBaselineM12Meta({
        completedPuzzles: ['pz_01_highland_antiair', 'pz_03_boss_interrupt'],
        puzzleRecords: {
          pz_01_highland_antiair: v13PuzzleInnerOnly,
          pz_03_boss_interrupt: v14PuzzleInnerOnly,
        },
        recentRuns: [
          v13ClassicRun,
          v13NormalizedRun,
          v14ExplicitRun,
          v14NormalizedRun,
          legacyV1Run,
        ],
        weeklyRecords: {
          '2026-W44': v13WeeklyClassic,
          '2026-W45': v13WeeklyInnerOnly,
          '2026-W46': v14WeeklyInnerOnly,
        },
      }),
      makeBaselineM12Settings(),
    );

    const storage = createMemStorage();
    const metaStore = new MetaProgressStore(storage);
    const settingsStore = new SettingsStore(storage);
    const imported = importSaveBackupAtomic(backupJson, metaStore, settingsStore);
    expect(imported.ok).toBe(true);

    // Check both immediately after import AND after reloading from persisted storage
    for (const data of [metaStore.getData(), new MetaProgressStore(storage).getData()]) {
      const byId = new Map(data.recentRuns.map((r) => [r.id, r]));
      expect(byId.get('run-v13-classic')?.balanceVersion).toBe(13);
      expect(byId.get('run-v13-inner-only')?.balanceVersion).toBe(13);
      expect(byId.get('run-v14-explicit')?.balanceVersion).toBe(14);
      expect(byId.get('run-v14-inner-only')?.balanceVersion).toBe(14);
      expect(byId.get('run-120299')?.balanceVersion).toBeUndefined();

      expect(data.weeklyRecords['2026-W44']?.balanceVersion).toBe(13);
      expect(data.weeklyRecords['2026-W45']?.balanceVersion).toBe(13);
      expect(data.weeklyRecords['2026-W46']?.balanceVersion).toBe(14);

      expect(data.puzzleRecords.pz_01_highland_antiair?.balanceVersion).toBe(13);
      expect(data.puzzleRecords.pz_03_boss_interrupt?.balanceVersion).toBe(14);

      // Bit-exact verification using normalized top-level balanceVersion for BOTH v13 and v14!
      const v13ClassicRec = byId.get('run-v13-classic')!;
      const v13ClassicVer = RunelineSim.verifyReplay(
        v13ClassicRec.replay,
        v13ClassicRec.stateHash,
        v13ClassicRec.balanceVersion,
      );
      expect(v13ClassicVer.ok).toBe(true);
      expect(v13ClassicVer.hashMatched).toBe(true);
      expect(v13ClassicVer.stateHash).toBe('f4e8e4c8');

      const v13NormRec = byId.get('run-v13-inner-only')!;
      const v13NormVer = RunelineSim.verifyReplay(
        v13NormRec.replay,
        v13NormRec.stateHash,
        v13NormRec.balanceVersion,
      );
      expect(v13NormVer.ok).toBe(true);
      expect(v13NormVer.hashMatched).toBe(true);
      expect(v13NormVer.stateHash).toBe('f4e8e4c8');

      const v14NormRec = byId.get('run-v14-inner-only')!;
      const v14NormVer = RunelineSim.verifyReplay(
        v14NormRec.replay,
        v14NormRec.stateHash,
        v14NormRec.balanceVersion,
      );
      expect(v14NormVer.ok).toBe(true);
      expect(v14NormVer.hashMatched).toBe(true);
      expect(v14NormVer.stateHash).toBe(v14RunSim.hash);

      // ReplayPlayer respects normalized balanceVersion for both v13 (mismatch=true) and v14 (mismatch=false)
      const v13Player = new ReplayPlayer(
        v13NormRec.replay,
        v13NormRec.stateHash,
        'v13-run',
        v13NormRec.balanceVersion ?? LEGACY_BALANCE_VERSION,
      );
      expect(v13Player.getState().balanceVersion).toBe(13);
      expect(v13Player.getState().balanceVersionMismatch).toBe(true);

      const v14Player = new ReplayPlayer(
        v14NormRec.replay,
        v14NormRec.stateHash,
        'v14-run',
        v14NormRec.balanceVersion ?? LEGACY_BALANCE_VERSION,
      );
      expect(v14Player.getState().balanceVersion).toBe(CURRENT_BALANCE_VERSION);
      expect(v14Player.getState().balanceVersionMismatch).toBe(false);

      // Weekly & puzzle records also verify bit-exactly under their normalized balanceVersion
      const w13 = data.weeklyRecords['2026-W45']!;
      expect(RunelineSim.verifyReplay(w13.replay, w13.stateHash, w13.balanceVersion).hashMatched).toBe(true);
      const w14 = data.weeklyRecords['2026-W46']!;
      expect(RunelineSim.verifyReplay(w14.replay, w14.stateHash, w14.balanceVersion).hashMatched).toBe(true);
      const p13 = data.puzzleRecords.pz_01_highland_antiair!;
      expect(RunelineSim.verifyReplay(p13.replay, p13.stateHash, p13.balanceVersion).hashMatched).toBe(true);
      const p14 = data.puzzleRecords.pz_03_boss_interrupt!;
      expect(RunelineSim.verifyReplay(p14.replay, p14.stateHash, p14.balanceVersion).hashMatched).toBe(true);
    }

    // Re-export normalized save and re-import into a fresh store — stays 100% lossless
    const reexported = exportSaveBackupJson(metaStore.getData(), settingsStore.get(), 1796200000000);
    const freshStorage = createMemStorage();
    const freshMeta = new MetaProgressStore(freshStorage);
    const freshSettings = new SettingsStore(freshStorage);
    const reimported = importSaveBackupAtomic(reexported, freshMeta, freshSettings);
    expect(reimported.ok).toBe(true);
    expect(freshMeta.getData().weeklyRecords['2026-W45']?.balanceVersion).toBe(13);
    expect(freshMeta.getData().weeklyRecords['2026-W46']?.balanceVersion).toBe(14);
    expect(freshMeta.getData().puzzleRecords.pz_01_highland_antiair?.balanceVersion).toBe(13);
    expect(freshMeta.getData().puzzleRecords.pz_03_boss_interrupt?.balanceVersion).toBe(14);
  });

  it('rejects backups and persisted records whose top-level balanceVersion contradicts replay.options.balanceVersion without mutating existing saves', () => {
    const simV13 = new RunelineSim(20261413, {
      mapId: 'youjian_ravine',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      balanceVersion: 13,
    });
    for (const h of simV13.getSnapshot().draft!.candidates.slice(0, 3)) {
      simV13.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    simV13.issueCommand({ type: 'start_wave' });
    simV13.step(30);

    const conflictedRun = {
      ...makeStandardLegacyRun(20261413),
      id: 'run-conflict',
      mapId: 'youjian_ravine' as const,
      stateHash: simV13.getStateHash(),
      balanceVersion: 14,
      replay: simV13.exportReplay(), // options.balanceVersion === 13
    };
    expect(isValidRunRecord(conflictedRun)).toBe(false);
    // Also reject reversed conflict direction (top-level 13 vs replay.options.balanceVersion 14)
    const simV14 = new RunelineSim(20261414, {
      mapId: 'youjian_ravine',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      balanceVersion: 14,
    });
    for (const h of simV14.getSnapshot().draft!.candidates.slice(0, 3)) {
      simV14.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    simV14.issueCommand({ type: 'start_wave' });
    simV14.step(30);
    expect(
      isValidRunRecord({
        ...makeStandardLegacyRun(20261414),
        id: 'run-conflict-rev',
        mapId: 'youjian_ravine' as const,
        stateHash: simV14.getStateHash(),
        balanceVersion: 13,
        replay: simV14.exportReplay(), // options.balanceVersion === 14
      }),
    ).toBe(false);

    const weekKey = '2026-W47';
    const weekCfg = getWeeklyChallengeConfig(weekKey);
    const weekSim = new RunelineSim(weekCfg.seed, {
      mapId: weekCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      weeklyMutators: weekCfg.mutators,
      balanceVersion: 13,
    });
    for (const h of weekSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      weekSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    weekSim.issueCommand({ type: 'start_wave' });
    weekSim.step(30);
    const conflictedWeekly = {
      weekKey,
      seed: weekCfg.seed,
      mapId: weekCfg.mapId,
      mutators: [weekCfg.mutators[0], weekCfg.mutators[1]],
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 17,
      perfectUlts: 5,
      stateHash: weekSim.getStateHash(),
      balanceVersion: 14,
      replay: weekSim.exportReplay(), // options.balanceVersion === 13
      verified: true,
      updatedAt: 1796100000000,
    };
    expect(isValidWeeklyRecord(weekKey, conflictedWeekly)).toBe(false);

    const pzDef = getPuzzleDef('pz_01_highland_antiair')!;
    const pzSim = new RunelineSim(pzDef.seed, { puzzleId: pzDef.id, balanceVersion: 13 });
    pzSim.issueCommand({ type: 'start_wave' });
    pzSim.step(30);
    const conflictedPuzzle = {
      puzzleId: 'pz_01_highland_antiair' as const,
      baseHp: pzDef.baseHp,
      maxBaseHp: pzDef.baseHp,
      perfectUlts: 1,
      totalTicks: pzSim.exportReplay().totalTicks,
      stateHash: pzSim.getStateHash(),
      balanceVersion: 14,
      replay: pzSim.exportReplay(), // options.balanceVersion === 13
      updatedAt: 1796100000000,
    };
    expect(isValidPuzzleRecord('pz_01_highland_antiair', conflictedPuzzle)).toBe(false);

    // Seed a valid live store and confirm ALL 3 conflicted backups are atomically rejected without mutating it
    const liveStorage = createMemStorage();
    const liveMeta = new MetaProgressStore(liveStorage);
    const liveSettings = new SettingsStore(liveStorage);
    const initialBackup = makeSignedLegacyBackup(
      makeBaselineM12Meta({ totalRuns: 42 }),
      makeBaselineM12Settings(),
    );
    expect(importSaveBackupAtomic(initialBackup, liveMeta, liveSettings).ok).toBe(true);
    expect(liveMeta.getData().totalRuns).toBe(42);

    const badRunBackup = makeSignedLegacyBackup(
      makeBaselineM12Meta({ totalRuns: 99, recentRuns: [conflictedRun] }),
      makeBaselineM12Settings(),
    );
    const badWeeklyBackup = makeSignedLegacyBackup(
      makeBaselineM12Meta({ totalRuns: 99, weeklyRecords: { [weekKey]: conflictedWeekly } }),
      makeBaselineM12Settings(),
    );
    const badPuzzleBackup = makeSignedLegacyBackup(
      makeBaselineM12Meta({
        totalRuns: 99,
        completedPuzzles: ['pz_01_highland_antiair'],
        puzzleRecords: { pz_01_highland_antiair: conflictedPuzzle },
      }),
      makeBaselineM12Settings(),
    );

    expect(importSaveBackupAtomic(badRunBackup, liveMeta, liveSettings).ok).toBe(false);
    expect(importSaveBackupAtomic(badWeeklyBackup, liveMeta, liveSettings).ok).toBe(false);
    expect(importSaveBackupAtomic(badPuzzleBackup, liveMeta, liveSettings).ok).toBe(false);
    expect(liveMeta.getData().totalRuns).toBe(42);

    // Direct localStorage load also drops only conflicted records while preserving valid ones
    const rawStorage = createMemStorage();
    rawStorage.setItem(
      META_STORAGE_KEY,
      JSON.stringify(
        makeBaselineM12Meta({
          completedPuzzles: ['pz_01_highland_antiair'],
          puzzleRecords: { pz_01_highland_antiair: conflictedPuzzle },
          recentRuns: [conflictedRun, makeStandardLegacyRun(120300)],
          weeklyRecords: { [weekKey]: conflictedWeekly },
        }),
      ),
    );
    const loaded = new MetaProgressStore(rawStorage).getData();
    expect(loaded.recentRuns.map((r) => r.id)).toEqual(['run-120300']);
    expect(loaded.weeklyRecords[weekKey]).toBeUndefined();
    expect(loaded.puzzleRecords.pz_01_highland_antiair).toBeUndefined();
  });

  it('formats imported replay version suffix consistently for bit-exact v13, diverged v13, and current v14 replays', () => {
    const simV13 = new RunelineSim(20261401, {
      starterHeroes: ['linyan', 'jinge', 'chizhu', 'bingzhang'],
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      mapId: 'youjian_ravine',
      difficulty: 'ink_tribulation',
      startWave: 5,
      balanceVersion: 13,
    });
    simV13.issueCommand({ type: 'start_wave' });
    simV13.step(120);
    const v13Hash = simV13.getStateHash();
    const v13Replay = simV13.exportReplay();

    const exactV13 = RunelineSim.verifyReplay(v13Replay, v13Hash, 13);
    expect(exactV13.ok).toBe(true);
    expect(exactV13.hashMatched).toBe(true);
    expect(formatImportedReplayVersionSuffix(13, exactV13)).toBe(' · ✓ 兼容一致 (v13)');

    const divergedV13 = RunelineSim.verifyReplay(v13Replay, '00000000', 13);
    expect(divergedV13.ok).toBe(false);
    expect(divergedV13.hashMatched).toBe(false);
    expect(formatImportedReplayVersionSuffix(13, divergedV13)).toBe(
      ` · ⚠ 此回放来自旧版本，结果可能不同（平衡 v13 → 当前 v${CURRENT_BALANCE_VERSION}）`,
    );

    const simV14 = new RunelineSim(20261401, {
      starterHeroes: ['linyan', 'jinge', 'chizhu', 'bingzhang'],
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      mapId: 'youjian_ravine',
      difficulty: 'ink_tribulation',
      startWave: 5,
      balanceVersion: CURRENT_BALANCE_VERSION,
    });
    simV14.issueCommand({ type: 'start_wave' });
    simV14.step(120);
    const exactV14 = RunelineSim.verifyReplay(
      simV14.exportReplay(),
      simV14.getStateHash(),
      CURRENT_BALANCE_VERSION,
    );
    expect(exactV14.ok).toBe(true);
    expect(formatImportedReplayVersionSuffix(CURRENT_BALANCE_VERSION, exactV14)).toBe('');
  });
});
