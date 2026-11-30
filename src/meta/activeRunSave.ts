import {
  HERO_DEFS,
  RunelineSim,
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
  getDailyChallengeSeed,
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
  readonly mode: RunMode;
  readonly dailyDate?: string;
  readonly stateHash: string;
  readonly replay: SimReplay;
  readonly endlessContinuationBase?: EndlessContinuationBase;
  readonly summary: ActiveRunSaveSummary;
}

export interface SaveActiveRunInput {
  readonly mode: RunMode;
  readonly dailyDate?: string;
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
    (s.mode !== 'standard' && s.mode !== 'daily') ||
    (s.dailyDate !== undefined && (typeof s.dailyDate !== 'string' || !DATE_KEY_PATTERN.test(s.dailyDate))) ||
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
    const validDailyDate =
      mode === 'daily' &&
      input.dailyDate &&
      DATE_KEY_PATTERN.test(input.dailyDate) &&
      snapshot.seed === getDailyChallengeSeed(input.dailyDate)
        ? input.dailyDate
        : undefined;
    if (mode === 'daily' && !validDailyDate) {
      return null;
    }

    const heroes: RunCompHero[] = snapshot.heroes.map((h) => ({ id: h.id, star: h.star }));
    const savedAt = input.nowMs ?? Date.now();
    const record: ActiveRunSaveRecord = {
      version: 1,
      mode,
      ...(validDailyDate ? { dailyDate: validDailyDate } : {}),
      stateHash,
      replay,
      ...(input.endlessContinuationBase
        ? { endlessContinuationBase: { ...input.endlessContinuationBase } }
        : {}),
      summary: {
        mode,
        ...(validDailyDate ? { dailyDate: validDailyDate } : {}),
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
    try {
      const raw = this.storage?.getItem(ACTIVE_RUN_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ActiveRunSaveRecord>;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
      if (parsed.mode !== 'standard' && parsed.mode !== 'daily') return null;
      if (typeof parsed.stateHash !== 'string' || parsed.stateHash.length === 0) return null;
      if (!parsed.replay || typeof parsed.replay !== 'object') return null;
      if (!isValidSummary(parsed.summary)) return null;
      if (parsed.summary.mode !== parsed.mode) return null;
      if (
        parsed.endlessContinuationBase !== undefined &&
        !isValidContinuationBase(parsed.endlessContinuationBase)
      ) {
        return null;
      }
      if (parsed.mode === 'daily') {
        if (
          typeof parsed.dailyDate !== 'string' ||
          !DATE_KEY_PATTERN.test(parsed.dailyDate) ||
          parsed.replay.seed !== getDailyChallengeSeed(parsed.dailyDate) ||
          parsed.summary.dailyDate !== parsed.dailyDate
        ) {
          return null;
        }
      } else if (parsed.dailyDate !== undefined) {
        return null;
      }

      return {
        version: 1,
        mode: parsed.mode,
        ...(parsed.dailyDate ? { dailyDate: parsed.dailyDate } : {}),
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
      return null;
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
      if (
        !record.dailyDate ||
        !DATE_KEY_PATTERN.test(record.dailyDate) ||
        record.replay.seed !== getDailyChallengeSeed(record.dailyDate)
      ) {
        return { ok: false, error: '每日挑战存档日期与种子不匹配' };
      }
    }
    const res = RunelineSim.restoreFromReplay(record.replay, record.stateHash);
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
      record,
    };
  }
}
