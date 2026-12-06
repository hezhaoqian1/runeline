import {
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_MAP_ID,
  HERO_DEFS,
  RunelineSim,
  WEEK_KEY_PATTERN,
  getWeeklyChallengeConfig,
  isValidDifficultyId,
  isValidMapId,
  type DifficultyId,
  type GamePhase,
  type HeroStar,
  type MapId,
  type SimReplay,
  type SimSnapshot,
} from '../sim';
import type { StorageLike } from '../ui/onboarding';
import {
  CURRENT_BALANCE_VERSION,
  isValidBalanceVersion,
} from './balanceVersion';
import {
  getDailyChallengeConfig,
  validateDailyReplayConfig,
  validateWeeklyReplayConfig,
  type EndlessContinuationBase,
  type RunCompHero,
  type RunMode,
} from './storage';

export const ACTIVE_RUN_STORAGE_KEY = 'runeline.activeRun.v1';
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RESUMABLE_PHASES = new Set<GamePhase>(['draft', 'prep', 'wave', 'reward']);

export interface ActiveRunStorageLike extends StorageLike {
  removeItem?(key: string): void;
}

export interface ActiveRunSaveSummary {
  readonly mode: RunMode;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly mapId: MapId;
  readonly difficulty: DifficultyId;
  readonly seed: number;
  readonly phase: GamePhase;
  readonly wave: number;
  readonly totalWaves: number;
  readonly endlessMode: boolean;
  readonly baseHp: number;
  readonly maxBaseHp: number;
  readonly heroCount: number;
  readonly runeCount: number;
  readonly heroes: readonly RunCompHero[];
  readonly savedAt: number;
}

export interface ActiveRunSaveRecord {
  readonly version: 1;
  readonly balanceVersion?: number;
  readonly mode: RunMode;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly stateHash: string;
  readonly replay: SimReplay;
  readonly endlessContinuationBase?: EndlessContinuationBase;
  readonly summary: ActiveRunSaveSummary;
}

export interface SaveActiveRunInput {
  readonly mode: RunMode;
  readonly balanceVersion?: number;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly snapshot: SimSnapshot;
  readonly stateHash: string;
  readonly replay: SimReplay;
  readonly endlessContinuationBase?: EndlessContinuationBase;
  readonly nowMs?: number;
}

export type RestoreActiveRunResult =
  | {
      readonly ok: true;
      readonly sim: RunelineSim;
      readonly record: ActiveRunSaveRecord;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

function hasOwn(obj: object, key: unknown): boolean {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
}

function isValidStar(v: unknown): v is HeroStar {
  return v === 1 || v === 2 || v === 3;
}

function isValidContinuationBase(v: unknown): v is EndlessContinuationBase {
  if (!v || typeof v !== 'object') return false;
  const b = v as Partial<EndlessContinuationBase>;
  return (
    typeof b.recordId === 'string' &&
    b.recordId.length > 0 &&
    typeof b.enemiesKilled === 'number' &&
    Number.isFinite(b.enemiesKilled) &&
    b.enemiesKilled >= 0 &&
    typeof b.perfectUlts === 'number' &&
    Number.isFinite(b.perfectUlts) &&
    b.perfectUlts >= 0
  );
}

function isValidSummary(v: unknown): v is ActiveRunSaveSummary {
  if (!v || typeof v !== 'object') return false;
  const s = v as Partial<ActiveRunSaveSummary>;
  if (
    (s.mode !== 'standard' && s.mode !== 'daily' && s.mode !== 'weekly') ||
    (s.dailyDate !== undefined && (typeof s.dailyDate !== 'string' || !DATE_KEY_PATTERN.test(s.dailyDate))) ||
    (s.weeklyKey !== undefined && (typeof s.weeklyKey !== 'string' || !WEEK_KEY_PATTERN.test(s.weeklyKey))) ||
    !isValidMapId(s.mapId) ||
    !isValidDifficultyId(s.difficulty) ||
    typeof s.seed !== 'number' ||
    !Number.isFinite(s.seed) ||
    typeof s.phase !== 'string' ||
    !RESUMABLE_PHASES.has(s.phase as GamePhase) ||
    typeof s.wave !== 'number' ||
    !Number.isInteger(s.wave) ||
    s.wave < 1 ||
    typeof s.totalWaves !== 'number' ||
    !Number.isInteger(s.totalWaves) ||
    s.totalWaves < 1 ||
    typeof s.endlessMode !== 'boolean' ||
    typeof s.baseHp !== 'number' ||
    !Number.isFinite(s.baseHp) ||
    s.baseHp < 0 ||
    typeof s.maxBaseHp !== 'number' ||
    !Number.isFinite(s.maxBaseHp) ||
    s.maxBaseHp < 1 ||
    typeof s.heroCount !== 'number' ||
    !Number.isInteger(s.heroCount) ||
    s.heroCount < 0 ||
    typeof s.runeCount !== 'number' ||
    !Number.isInteger(s.runeCount) ||
    s.runeCount < 0 ||
    !Array.isArray(s.heroes) ||
    typeof s.savedAt !== 'number' ||
    !Number.isFinite(s.savedAt)
  ) {
    return false;
  }
  return s.heroes.every(
    (h) =>
      Boolean(h) &&
      typeof h === 'object' &&
      hasOwn(HERO_DEFS, (h as RunCompHero).id) &&
      isValidStar((h as RunCompHero).star),
  );
}

export function shouldSaveActiveRun(snapshot: SimSnapshot, commandCount: number): boolean {
  if (!RESUMABLE_PHASES.has(snapshot.phase)) return false;
  if (
    snapshot.phase === 'draft' &&
    (snapshot.draft?.picked.length ?? 0) === 0 &&
    snapshot.tick === 0 &&
    commandCount === 0
  ) {
    return false;
  }
  return true;
}

export function formatActiveRunPhaseLabel(summary: ActiveRunSaveSummary): string {
  switch (summary.phase) {
    case 'draft':
      return '点将中';
    case 'prep':
      return '备战中';
    case 'wave':
      return '战中暂停';
    case 'reward':
      return '三选一';
    default:
      return '进行中';
  }
}

export function formatSavedTimestamp(savedAt: number, nowMs = Date.now()): string {
  const saved = new Date(savedAt);
  const now = new Date(nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(saved.getHours())}:${pad(saved.getMinutes())}`;
  const sameDay =
    saved.getFullYear() === now.getFullYear() &&
    saved.getMonth() === now.getMonth() &&
    saved.getDate() === now.getDate();
  return sameDay ? hhmm : `${pad(saved.getMonth() + 1)}-${pad(saved.getDate())} ${hhmm}`;
}

export class ActiveRunSaveStore {
  private readonly storage: ActiveRunStorageLike | null;

  constructor(storage?: ActiveRunStorageLike) {
    this.storage = storage ?? this.resolveBrowserStorage();
  }

  private resolveBrowserStorage(): ActiveRunStorageLike | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  }

  save(input: SaveActiveRunInput): ActiveRunSaveRecord | null {
    const { snapshot, replay, stateHash, mode } = input;
    if (!shouldSaveActiveRun(snapshot, replay.commands.length)) {
      return null;
    }
    if (typeof stateHash !== 'string' || stateHash.length === 0) {
      return null;
    }
    let validDailyDate: string | undefined;
    if (mode === 'daily') {
      if (!input.dailyDate || !DATE_KEY_PATTERN.test(input.dailyDate)) {
        return null;
      }
      if (!validateDailyReplayConfig(input.dailyDate, replay, { allowLegacyRuleset: true }).ok) {
        return null;
      }
      const expectedDailyMap = replay.options?.mapId ?? DEFAULT_MAP_ID;
      if (
        snapshot.seed !== replay.seed ||
        snapshot.mapId !== expectedDailyMap ||
        snapshot.difficulty !== DEFAULT_DIFFICULTY_ID ||
        snapshot.weeklyMutators.length !== 0 ||
        snapshot.puzzleId !== undefined
      ) {
        return null;
      }
      validDailyDate = input.dailyDate;
    }
    let validWeeklyKey: string | undefined;
    if (mode === 'weekly') {
      if (!input.weeklyKey || !WEEK_KEY_PATTERN.test(input.weeklyKey)) {
        return null;
      }
      if (!validateWeeklyReplayConfig(input.weeklyKey, replay, { allowLegacyRuleset: true }).ok) {
        return null;
      }
      const expectedWeeklyMap = replay.options?.mapId ?? DEFAULT_MAP_ID;
      const replayMutators = replay.options?.weeklyMutators;
      if (
        snapshot.seed !== replay.seed ||
        snapshot.mapId !== expectedWeeklyMap ||
        snapshot.difficulty !== DEFAULT_DIFFICULTY_ID ||
        !replayMutators ||
        replayMutators.length !== 2 ||
        snapshot.weeklyMutators.length !== 2 ||
        snapshot.weeklyMutators[0] !== replayMutators[0] ||
        snapshot.weeklyMutators[1] !== replayMutators[1]
      ) {
        return null;
      }
      validWeeklyKey = input.weeklyKey;
    }

    const heroes: RunCompHero[] = snapshot.heroes.map((h) => ({ id: h.id, star: h.star }));
    const savedAt = input.nowMs ?? Date.now();
    const innerSaveBv = replay.options?.balanceVersion;
    if (innerSaveBv !== undefined && !isValidBalanceVersion(innerSaveBv)) {
      return null;
    }
    if (input.balanceVersion !== undefined && !isValidBalanceVersion(input.balanceVersion)) {
      return null;
    }
    if (
      input.balanceVersion !== undefined &&
      innerSaveBv !== undefined &&
      input.balanceVersion !== innerSaveBv
    ) {
      return null;
    }
    const resolvedSaveBv = input.balanceVersion ?? innerSaveBv ?? CURRENT_BALANCE_VERSION;
    const record: ActiveRunSaveRecord = {
      version: 1,
      balanceVersion: resolvedSaveBv,
      mode,
      ...(validDailyDate ? { dailyDate: validDailyDate } : {}),
      ...(validWeeklyKey ? { weeklyKey: validWeeklyKey } : {}),
      stateHash,
      replay,
      ...(input.endlessContinuationBase
        ? { endlessContinuationBase: { ...input.endlessContinuationBase } }
        : {}),
      summary: {
        mode,
        ...(validDailyDate ? { dailyDate: validDailyDate } : {}),
        ...(validWeeklyKey ? { weeklyKey: validWeeklyKey } : {}),
        mapId: snapshot.mapId,
        difficulty: snapshot.difficulty,
        seed: snapshot.seed,
        phase: snapshot.phase,
        wave: snapshot.wave,
        totalWaves: snapshot.totalWaves,
        endlessMode: snapshot.endlessMode,
        baseHp: snapshot.baseHp,
        maxBaseHp: snapshot.maxBaseHp,
        heroCount: snapshot.heroes.length + snapshot.bench.length,
        runeCount: snapshot.runes.length,
        heroes,
        savedAt,
      },
    };

    try {
      this.storage?.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(record));
      return record;
    } catch {
      return null;
    }
  }

  load(): ActiveRunSaveRecord | null {
    const raw = (() => {
      try {
        return this.storage?.getItem(ACTIVE_RUN_STORAGE_KEY) ?? null;
      } catch {
        return null;
      }
    })();
    if (!raw) return null;
    const dropInvalid = (): null => {
      this.clear();
      return null;
    };
    try {
      const parsed = JSON.parse(raw) as Partial<ActiveRunSaveRecord>;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return dropInvalid();
      if (parsed.balanceVersion !== undefined && !isValidBalanceVersion(parsed.balanceVersion)) {
        return dropInvalid();
      }
      if (parsed.mode !== 'standard' && parsed.mode !== 'daily' && parsed.mode !== 'weekly') {
        return dropInvalid();
      }
      if (typeof parsed.stateHash !== 'string' || parsed.stateHash.length === 0) return dropInvalid();
      if (!parsed.replay || typeof parsed.replay !== 'object' || Array.isArray(parsed.replay)) {
        return dropInvalid();
      }
      const rawReplayOpts = (parsed.replay as Partial<SimReplay>).options;
      const innerReplayBv =
        rawReplayOpts && typeof rawReplayOpts === 'object' && !Array.isArray(rawReplayOpts)
          ? rawReplayOpts.balanceVersion
          : undefined;
      if (innerReplayBv !== undefined && !isValidBalanceVersion(innerReplayBv)) {
        return dropInvalid();
      }
      if (
        parsed.balanceVersion !== undefined &&
        innerReplayBv !== undefined &&
        parsed.balanceVersion !== innerReplayBv
      ) {
        return dropInvalid();
      }
      if (!isValidSummary(parsed.summary)) return dropInvalid();
      if (parsed.summary.mode !== parsed.mode) return dropInvalid();
      if (
        parsed.endlessContinuationBase !== undefined &&
        !isValidContinuationBase(parsed.endlessContinuationBase)
      ) {
        return dropInvalid();
      }
      if (parsed.mode === 'daily') {
        if (
          typeof parsed.dailyDate !== 'string' ||
          !DATE_KEY_PATTERN.test(parsed.dailyDate) ||
          parsed.summary.dailyDate !== parsed.dailyDate ||
          !validateDailyReplayConfig(parsed.dailyDate, parsed.replay, { allowLegacyRuleset: true }).ok
        ) {
          return dropInvalid();
        }
        const dCfg = getDailyChallengeConfig(parsed.dailyDate);
        const expectedDailyMap = parsed.replay.options?.mapId ?? DEFAULT_MAP_ID;
        if (
          parsed.summary.seed !== dCfg.seed ||
          parsed.summary.mapId !== expectedDailyMap ||
          parsed.summary.difficulty !== DEFAULT_DIFFICULTY_ID
        ) {
          return dropInvalid();
        }
      } else if (parsed.dailyDate !== undefined) {
        return dropInvalid();
      }
      if (parsed.mode === 'weekly') {
        if (
          typeof parsed.weeklyKey !== 'string' ||
          !WEEK_KEY_PATTERN.test(parsed.weeklyKey) ||
          parsed.summary.weeklyKey !== parsed.weeklyKey ||
          !validateWeeklyReplayConfig(parsed.weeklyKey, parsed.replay, { allowLegacyRuleset: true }).ok
        ) {
          return dropInvalid();
        }
        const wCfg = getWeeklyChallengeConfig(parsed.weeklyKey);
        const expectedWeeklyMap = parsed.replay.options?.mapId ?? DEFAULT_MAP_ID;
        if (
          parsed.summary.seed !== wCfg.seed ||
          parsed.summary.mapId !== expectedWeeklyMap ||
          parsed.summary.difficulty !== DEFAULT_DIFFICULTY_ID
        ) {
          return dropInvalid();
        }
      } else if (parsed.weeklyKey !== undefined) {
        return dropInvalid();
      }

      return {
        version: 1,
        ...(parsed.balanceVersion !== undefined ? { balanceVersion: parsed.balanceVersion } : {}),
        mode: parsed.mode,
        ...(parsed.dailyDate ? { dailyDate: parsed.dailyDate } : {}),
        ...(parsed.weeklyKey ? { weeklyKey: parsed.weeklyKey } : {}),
        stateHash: parsed.stateHash,
        replay: parsed.replay,
        ...(parsed.endlessContinuationBase
          ? { endlessContinuationBase: { ...parsed.endlessContinuationBase } }
          : {}),
        summary: {
          ...parsed.summary,
          heroes: parsed.summary.heroes.map((h) => ({ id: h.id, star: h.star })),
        },
      };
    } catch {
      return dropInvalid();
    }
  }

  clear(): void {
    try {
      if (!this.storage) return;
      if (typeof this.storage.removeItem === 'function') {
        this.storage.removeItem(ACTIVE_RUN_STORAGE_KEY);
      } else {
        this.storage.setItem(ACTIVE_RUN_STORAGE_KEY, '');
      }
    } catch {
      // ignore storage errors
    }
  }

  restore(record: ActiveRunSaveRecord): RestoreActiveRunResult {
    if (record.mode === 'daily') {
      if (!record.dailyDate) {
        return { ok: false, error: '每日挑战存档缺少日期编号' };
      }
      const cfgCheck = validateDailyReplayConfig(record.dailyDate, record.replay, {
        allowLegacyRuleset: true,
      });
      if (!cfgCheck.ok) {
        return { ok: false, error: `每日挑战存档校验失败：${cfgCheck.error}` };
      }
    } else if (record.mode === 'weekly') {
      if (!record.weeklyKey) {
        return { ok: false, error: '每周挑战存档缺少周期编号' };
      }
      const cfgCheck = validateWeeklyReplayConfig(record.weeklyKey, record.replay, {
        allowLegacyRuleset: true,
      });
      if (!cfgCheck.ok) {
        return { ok: false, error: `每周挑战存档校验失败：${cfgCheck.error}` };
      }
    }
    const innerRestoreBv = record.replay.options?.balanceVersion;
    if (
      record.balanceVersion !== undefined &&
      innerRestoreBv !== undefined &&
      record.balanceVersion !== innerRestoreBv
    ) {
      return { ok: false, error: '存档与回放配置中的平衡版本号不一致' };
    }
    let resolvedRecord = record;
    let res = RunelineSim.restoreFromReplay(record.replay, record.stateHash, record.balanceVersion);
    // Seamless upgrade path: untagged pre-v14 standard mid-run saves on Map #2 Ascension retry under v13 rules
    if (
      !res.ok &&
      record.mode === 'standard' &&
      record.balanceVersion === undefined &&
      record.replay.options?.balanceVersion === undefined &&
      record.replay.options?.mapId === 'youjian_ravine' &&
      (record.replay.options?.difficulty ?? DEFAULT_DIFFICULTY_ID) !== DEFAULT_DIFFICULTY_ID
    ) {
      const legacyV13 = RunelineSim.restoreFromReplay(record.replay, record.stateHash, 13);
      if (legacyV13.ok) {
        res = legacyV13;
        resolvedRecord = { ...record, balanceVersion: 13 };
      }
    }
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const phase = res.sim.getPhase();
    if (!RESUMABLE_PHASES.has(phase)) {
      return { ok: false, error: '该对局存档已结束，无需继续' };
    }
    return {
      ok: true,
      sim: res.sim,
      record: resolvedRecord,
    };
  }
}
