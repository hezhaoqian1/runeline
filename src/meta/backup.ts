import {
  ALL_DIFFICULTY_IDS,
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  RunelineSim,
  isValidDifficultyId,
  isValidEndlessPactId,
  isValidMapId,
  isValidPuzzleId,
  type DifficultyId,
  type EndlessPactId,
  type EnemyId,
  type HeroId,
  type PuzzleTrialId,
  type RuneId,
  type SimReplay,
} from '../sim';
import type { StorageLike } from '../ui/onboarding';
import { ALL_ACHIEVEMENT_IDS, isValidAchievementId, type AchievementId } from './codex';
import { sanitizeReplayOptions } from './replayCode';
import {
  ALL_KEY_ACTIONS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  isBindableKeyCode,
  isValidQuality,
  type GameSettings,
  type KeyAction,
} from './settings';
import {
  ALL_ENDLESS_MILESTONE_IDS,
  DATE_KEY_PATTERN,
  MAX_RECENT_RUNS,
  META_MILESTONES,
  META_STORAGE_KEY,
  MetaProgressStore,
  getCodexProgressSummary,
  isValidDailyRecord,
  isValidEndlessMilestoneId,
  isValidPuzzleRecord,
  isValidRunRecord,
  isValidWeeklyRecord,
  type EndlessMilestoneId,
  type MetaProgressData,
  type MilestoneId,
} from './storage';

export const SAVE_BACKUP_FORMAT = 'runeline-save-backup' as const;
const MAX_BACKUP_BYTES = 1_500_000;
const CHECKSUM_PATTERN = /^[0-9a-f]{8}$/i;

const VALID_HERO_SET = new Set<string>(ALL_HERO_IDS);
const VALID_RUNE_SET = new Set<string>(ALL_RUNE_IDS);
const VALID_ENEMY_SET = new Set<string>(ALL_ENEMY_IDS);
const VALID_PACT_SET = new Set<string>(ALL_ENDLESS_PACT_IDS);
const VALID_MILESTONE_SET = new Set<string>(META_MILESTONES.map((m) => m.id));
const VALID_DIFFICULTY_SET = new Set<string>(ALL_DIFFICULTY_IDS);
const VALID_MAP_SET = new Set<string>(ALL_MAP_IDS);

const COMBAT_KEY_GROUP: readonly KeyAction[] = [
  'startWave',
  'toggleSpeed',
  'slot1',
  'slot2',
  'slot3',
  'slot4',
  'slot5',
  'slot6',
  'slot7',
  'slot8',
];
const REWARD_KEY_GROUP: readonly KeyAction[] = ['reward1', 'reward2', 'reward3', 'rerollReward'];

export interface RunelineSaveBackup {
  readonly format: typeof SAVE_BACKUP_FORMAT;
  readonly version: 1;
  readonly exportedAt: number;
  readonly checksum: string;
  readonly meta: MetaProgressData;
  readonly settings: GameSettings;
}

export type ParseSaveBackupResult =
  | { readonly ok: true; readonly backup: RunelineSaveBackup }
  | { readonly ok: false; readonly error: string };

export type ImportSaveBackupResult =
  | { readonly ok: true; readonly backup: RunelineSaveBackup }
  | { readonly ok: false; readonly error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function isUniqueValidArray<T extends string>(
  v: unknown,
  validator: (item: unknown) => item is T,
  maxLen: number,
): v is T[] {
  if (!Array.isArray(v) || v.length > maxLen) return false;
  const seen = new Set<string>();
  for (let i = 0; i < v.length; i++) {
    const item = v[i];
    if (!validator(item) || seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function computeSaveBackupChecksum(meta: unknown, settings: unknown): string {
  return fnv1aHex(JSON.stringify({ meta, settings }));
}

export function exportSaveBackupJson(
  meta: MetaProgressData,
  settings: GameSettings,
  exportedAt = Date.now(),
): string {
  const cleanMeta = JSON.parse(JSON.stringify(meta)) as MetaProgressData;
  const cleanSettings = JSON.parse(JSON.stringify(settings)) as GameSettings;
  const payload: RunelineSaveBackup = {
    format: SAVE_BACKUP_FORMAT,
    version: 1,
    exportedAt: Number.isFinite(exportedAt) && exportedAt > 0 ? Math.floor(exportedAt) : Date.now(),
    checksum: computeSaveBackupChecksum(cleanMeta, cleanSettings),
    meta: cleanMeta,
    settings: cleanSettings,
  };
  return JSON.stringify(payload, null, 2);
}

function validateStrictMeta(raw: unknown): { ok: true; data: MetaProgressData } | { ok: false; error: string } {
  if (!isPlainObject(raw) || raw.version !== 1) {
    return { ok: false, error: '成长存档版本或根结构无效' };
  }
  const intFields = [
    'totalRuns',
    'victories',
    'bestWave',
    'bestEndlessWave',
    'bestVictoryHp',
    'totalKills',
    'totalPerfectUlts',
    'totalBossInterrupts',
    'bestRunPerfectUlts',
    'bestRunPacts',
    'inkShards',
  ] as const;
  for (const field of intFields) {
    if (!isNonNegInt(raw[field])) {
      return { ok: false, error: `成长存档数值字段「${field}」非法` };
    }
  }
  if ((raw.victories as number) > (raw.totalRuns as number)) {
    return { ok: false, error: '成长存档胜场大于总对局数，数据不一致' };
  }

  const boolFields = [
    'hasThreeStarHero',
    'hasSixTierSynergy',
    'hasFlawlessVictory',
    'unlockAllOverride',
  ] as const;
  for (const field of boolFields) {
    if (typeof raw[field] !== 'boolean') {
      return { ok: false, error: `成长存档布尔字段「${field}」非法` };
    }
  }

  if (!isPlainObject(raw.bestEndlessByDifficulty)) {
    return { ok: false, error: '无尽分档纪录格式无效' };
  }
  for (const k of Object.getOwnPropertyNames(raw.bestEndlessByDifficulty)) {
    if (!VALID_DIFFICULTY_SET.has(k) || !isNonNegInt(raw.bestEndlessByDifficulty[k])) {
      return { ok: false, error: `无尽分档纪录包含非法键或值「${k}」` };
    }
  }
  if (raw.bestEndlessByMap !== undefined) {
    if (!isPlainObject(raw.bestEndlessByMap)) {
      return { ok: false, error: '无尽分图纪录格式无效' };
    }
    for (const k of Object.getOwnPropertyNames(raw.bestEndlessByMap)) {
      if (!VALID_MAP_SET.has(k) || !isValidMapId(k) || !isNonNegInt(raw.bestEndlessByMap[k])) {
        return { ok: false, error: `无尽分图纪录包含非法键或值「${k}」` };
      }
    }
  }
  const isEndlessMilestone = (x: unknown): x is EndlessMilestoneId =>
    isValidEndlessMilestoneId(x);
  if (
    raw.claimedEndlessMilestones !== undefined &&
    !isUniqueValidArray(
      raw.claimedEndlessMilestones,
      isEndlessMilestone,
      ALL_ENDLESS_MILESTONE_IDS.length,
    )
  ) {
    return { ok: false, error: '无尽阶段里程碑列表损坏' };
  }

  const isHero = (x: unknown): x is HeroId => typeof x === 'string' && VALID_HERO_SET.has(x);
  const isRune = (x: unknown): x is RuneId => typeof x === 'string' && VALID_RUNE_SET.has(x);
  const isEnemy = (x: unknown): x is EnemyId => typeof x === 'string' && VALID_ENEMY_SET.has(x);
  const isPact = (x: unknown): x is EndlessPactId => isValidEndlessPactId(x) && VALID_PACT_SET.has(x);
  const isMilestone = (x: unknown): x is MilestoneId => typeof x === 'string' && VALID_MILESTONE_SET.has(x);
  const isDiff = (x: unknown): x is DifficultyId => isValidDifficultyId(x);
  const isAch = (x: unknown): x is AchievementId => isValidAchievementId(x);
  const isPuzzle = (x: unknown): x is PuzzleTrialId => isValidPuzzleId(x);

  if (!isUniqueValidArray(raw.unlockedMilestones, isMilestone, META_MILESTONES.length)) {
    return { ok: false, error: '里程碑解锁列表损坏' };
  }
  if (!isUniqueValidArray(raw.manualUnlockedHeroes, isHero, ALL_HERO_IDS.length)) {
    return { ok: false, error: '已解锁英雄列表损坏' };
  }
  if (!isUniqueValidArray(raw.pendingSpotlightHeroes, isHero, ALL_HERO_IDS.length)) {
    return { ok: false, error: '待亮相英雄队列损坏' };
  }
  if (!isUniqueValidArray(raw.manualUnlockedRunes, isRune, ALL_RUNE_IDS.length)) {
    return { ok: false, error: '已解锁符文列表损坏' };
  }
  if (!isUniqueValidArray(raw.pendingSpotlightRunes, isRune, ALL_RUNE_IDS.length)) {
    return { ok: false, error: '待亮相符文队列损坏' };
  }
  if (!isUniqueValidArray(raw.pendingSpotlightDifficulties, isDiff, ALL_DIFFICULTY_IDS.length)) {
    return { ok: false, error: '待亮相飞升列表损坏' };
  }
  if (!Array.isArray(raw.clearedDifficulties) || raw.clearedDifficulties.length > ALL_MAP_IDS.length * ALL_DIFFICULTY_IDS.length) {
    return { ok: false, error: '飞升通关勋章列表损坏' };
  }
  const seenCleared = new Set<string>();
  for (const entry of raw.clearedDifficulties) {
    if (typeof entry !== 'string' || seenCleared.has(entry)) {
      return { ok: false, error: '飞升通关勋章存在重复或非法项' };
    }
    const parts = entry.split(':');
    if (parts.length !== 2 || !VALID_MAP_SET.has(parts[0]!) || !isValidMapId(parts[0]) || !isValidDifficultyId(parts[1])) {
      return { ok: false, error: `飞升通关勋章项无效：${entry}` };
    }
    seenCleared.add(entry);
  }

  if (!isUniqueValidArray(raw.discoveredHeroes, isHero, ALL_HERO_IDS.length)) {
    return { ok: false, error: '英雄图鉴点亮记录损坏' };
  }
  if (!isUniqueValidArray(raw.discoveredRunes, isRune, ALL_RUNE_IDS.length)) {
    return { ok: false, error: '符文图鉴点亮记录损坏' };
  }
  if (!isUniqueValidArray(raw.discoveredEnemies, isEnemy, ALL_ENEMY_IDS.length)) {
    return { ok: false, error: '山魅图鉴点亮记录损坏' };
  }
  if (!isUniqueValidArray(raw.discoveredPacts, isPact, ALL_ENDLESS_PACT_IDS.length)) {
    return { ok: false, error: '无尽奇策图鉴点亮记录损坏' };
  }
  if (!isUniqueValidArray(raw.unlockedAchievements, isAch, ALL_ACHIEVEMENT_IDS.length)) {
    return { ok: false, error: '成就解锁记录损坏' };
  }
  if (
    raw.completedPuzzles !== undefined &&
    !isUniqueValidArray(raw.completedPuzzles, isPuzzle, ALL_PUZZLE_IDS.length)
  ) {
    return { ok: false, error: '残局演武破阵记录损坏' };
  }
  if (raw.puzzleRecords !== undefined) {
    if (!isPlainObject(raw.puzzleRecords)) {
      return { ok: false, error: '残局演武最佳回放格式无效' };
    }
    const completedList = new Set<string>(
      Array.isArray(raw.completedPuzzles) ? (raw.completedPuzzles as string[]) : [],
    );
    for (const key of Object.getOwnPropertyNames(raw.puzzleRecords)) {
      const rec = raw.puzzleRecords[key];
      if (!isValidPuzzleRecord(key, rec) || !isValidReplayCommands(rec)) {
        return { ok: false, error: `残局演武最佳记录「${key}」配置或回放指令校验未通过` };
      }
      if (!completedList.has(key)) {
        return { ok: false, error: `残局演武记录「${key}」与破阵印章列表不一致` };
      }
    }
  }

  if (!Array.isArray(raw.recentRuns) || raw.recentRuns.length > MAX_RECENT_RUNS) {
    return { ok: false, error: '最近战绩列表格式无效' };
  }
  for (let i = 0; i < raw.recentRuns.length; i++) {
    if (!isValidRunRecord(raw.recentRuns[i]) || !isValidReplayCommands(raw.recentRuns[i])) {
      return { ok: false, error: `第 ${i + 1} 条历史战绩结构或回放指令无效` };
    }
  }

  if (!isPlainObject(raw.dailyRecords)) {
    return { ok: false, error: '每日挑战记录格式无效' };
  }
  for (const key of Object.getOwnPropertyNames(raw.dailyRecords)) {
    if (!DATE_KEY_PATTERN.test(key) || !isValidDailyRecord(key, raw.dailyRecords[key])) {
      return { ok: false, error: `每日挑战记录「${key}」校验未通过` };
    }
  }

  if (!isPlainObject(raw.weeklyRecords)) {
    return { ok: false, error: '每周挑战记录格式无效' };
  }
  for (const key of Object.getOwnPropertyNames(raw.weeklyRecords)) {
    const rec = raw.weeklyRecords[key];
    if (!isValidWeeklyRecord(key, rec) || !isValidReplayCommands(rec)) {
      return { ok: false, error: `每周挑战记录「${key}」配置或回放指令校验未通过` };
    }
  }

  return { ok: true, data: raw as unknown as MetaProgressData };
}

function isValidReplayCommands(holder: unknown): boolean {
  if (!isPlainObject(holder) || !isPlainObject(holder.replay)) return false;
  const rep = holder.replay as unknown as SimReplay;
  return (
    sanitizeReplayOptions(rep.options).ok &&
    RunelineSim.validateReplayPayload(rep) === null
  );
}

function validateStrictSettings(raw: unknown): { ok: true; data: GameSettings } | { ok: false; error: string } {
  if (!isPlainObject(raw) || raw.version !== 1) {
    return { ok: false, error: '设置存档版本或根结构无效' };
  }
  if (
    typeof raw.sfxVolume !== 'number' ||
    !Number.isFinite(raw.sfxVolume) ||
    raw.sfxVolume < 0 ||
    raw.sfxVolume > 100
  ) {
    return { ok: false, error: '音效音量数值超出范围' };
  }
  if (
    typeof raw.bgmVolume !== 'number' ||
    !Number.isFinite(raw.bgmVolume) ||
    raw.bgmVolume < 0 ||
    raw.bgmVolume > 100
  ) {
    return { ok: false, error: '配乐音量数值超出范围' };
  }
  if (
    typeof raw.muted !== 'boolean' ||
    typeof raw.bgmMuted !== 'boolean' ||
    typeof raw.screenShake !== 'boolean' ||
    typeof raw.showFps !== 'boolean' ||
    (raw.highContrastSymbols !== undefined && typeof raw.highContrastSymbols !== 'boolean')
  ) {
    return { ok: false, error: '设置开关字段类型无效' };
  }
  if (!isValidQuality(raw.quality)) {
    return { ok: false, error: '画质档位字段无效' };
  }
  if (!isPlainObject(raw.keybindings)) {
    return { ok: false, error: '快捷键配置结构无效' };
  }
  const kb = raw.keybindings;
  for (const action of ALL_KEY_ACTIONS) {
    if (!Object.prototype.hasOwnProperty.call(kb, action) || !isBindableKeyCode(kb[action])) {
      return { ok: false, error: `快捷键「${action}」绑定值无效` };
    }
  }
  for (const group of [COMBAT_KEY_GROUP, REWARD_KEY_GROUP]) {
    const used = new Set<string>();
    for (const action of group) {
      const code = kb[action] as string;
      if (used.has(code)) {
        return { ok: false, error: `同组快捷键存在重复冲突（${code}）` };
      }
      used.add(code);
    }
  }

  return {
    ok: true,
    data: {
      ...(raw as unknown as GameSettings),
      highContrastSymbols: Boolean(raw.highContrastSymbols),
    },
  };
}

function createDryMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

/**
 * Pure strict validator for full save backups. Performs schema + checksum + dry-run
 * rehydration checks without touching any live store or localStorage.
 */
export function validateAndParseSaveBackup(rawJson: string): ParseSaveBackupResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: '存档备份文件为空' };
  }
  if (rawJson.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: '存档备份文件体积超过 1.5MB 上限' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '存档备份不是合法的 JSON 格式' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '存档备份根节点须为 JSON 对象' };
  }
  if (parsed.format !== SAVE_BACKUP_FORMAT) {
    return { ok: false, error: '文件标识不符（非《符阵一线》存档备份文件）' };
  }
  if (parsed.version !== 1) {
    return { ok: false, error: `不支持的备份格式版本：${String(parsed.version)}` };
  }
  if (!isNonNegInt(parsed.exportedAt) || parsed.exportedAt === 0) {
    return { ok: false, error: '备份导出时间戳无效' };
  }
  if (typeof parsed.checksum !== 'string' || !CHECKSUM_PATTERN.test(parsed.checksum)) {
    return { ok: false, error: '缺少有效的 8 位校验和' };
  }

  const expectedChecksum = computeSaveBackupChecksum(parsed.meta, parsed.settings);
  if (parsed.checksum.toLowerCase() !== expectedChecksum) {
    return { ok: false, error: '校验和不一致（存档文件已损坏或被手动篡改）' };
  }

  const metaCheck = validateStrictMeta(parsed.meta);
  if (!metaCheck.ok) {
    return { ok: false, error: metaCheck.error };
  }
  const settingsCheck = validateStrictSettings(parsed.settings);
  if (!settingsCheck.ok) {
    return { ok: false, error: settingsCheck.error };
  }

  // Dry-run rehydration into isolated memory stores to guarantee lossless load
  const dryStorage = createDryMemoryStorage();
  dryStorage.setItem(META_STORAGE_KEY, JSON.stringify(metaCheck.data));
  dryStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsCheck.data));
  const dryMeta = new MetaProgressStore(dryStorage).getData();
  const drySettings = new SettingsStore(dryStorage).get();

  return {
    ok: true,
    backup: {
      format: SAVE_BACKUP_FORMAT,
      version: 1,
      exportedAt: parsed.exportedAt,
      checksum: expectedChecksum,
      meta: dryMeta,
      settings: drySettings,
    },
  };
}

export function formatSaveBackupSummary(backup: RunelineSaveBackup): string {
  const m = backup.meta;
  const codex = getCodexProgressSummary(m);
  const weeklyCount = Object.keys(m.weeklyRecords).length;
  const puzzleCount = m.completedPuzzles.length;
  return `${m.totalRuns} 局 · 图鉴 ${codex.totalDiscovered}/${codex.totalItems} · 成就 ${codex.achievementsUnlocked}/${codex.achievementsTotal}${puzzleCount > 0 ? ` · 残局 ${puzzleCount}/${ALL_PUZZLE_IDS.length}` : ''}${weeklyCount > 0 ? ` · 周赛 ${weeklyCount} 周` : ''}`;
}

/**
 * Atomically validates and imports a full backup into both MetaProgressStore and SettingsStore.
 * Guarantees that invalid, corrupted, or failing writes NEVER overwrite the existing good save.
 */
export function importSaveBackupAtomic(
  rawJson: string,
  metaStore: MetaProgressStore,
  settingsStore: SettingsStore,
): ImportSaveBackupResult {
  const validated = validateAndParseSaveBackup(rawJson);
  if (!validated.ok) {
    return validated;
  }

  const prevSettings = settingsStore.get();
  const settingsStorage = settingsStore.getStorage();
  let prevRawSettings: string | null = null;
  try {
    prevRawSettings = settingsStorage ? settingsStorage.getItem(SETTINGS_STORAGE_KEY) : null;
  } catch {
    prevRawSettings = null;
  }

  // Write the small settings payload FIRST so a quota failure on either key never leaves
  // the much larger MetaProgressData partially overwritten.
  const settingsOk = settingsStore.replaceDataStrict(validated.backup.settings);
  if (!settingsOk) {
    return { ok: false, error: '写入设置存档失败（本地存储空间不足），原存档已完整保留' };
  }

  const metaOk = metaStore.replaceDataStrict(validated.backup.meta);
  if (!metaOk) {
    const rolledBack = settingsStore.rollbackStrict(prevSettings, prevRawSettings);
    return {
      ok: false,
      error: rolledBack
        ? '写入成长存档失败（本地存储空间不足），已自动回滚保留原存档'
        : '写入成长存档失败且设置回滚受限（本地存储已满），原成长存档完整保留，请释放空间后重试',
    };
  }

  return { ok: true, backup: validated.backup };
}
