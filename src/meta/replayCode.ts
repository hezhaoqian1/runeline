import {
  ALL_DIFFICULTY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  ALL_TAGS,
  ALL_WEEKLY_MUTATOR_IDS,
  HERO_DEFS,
  RUNE_DEFS,
  TICK_RATE,
  isValidDifficultyId,
  isValidMapId,
  isValidPuzzleId,
  isValidWeeklyMutatorId,
  type DifficultyId,
  type HeroId,
  type MapId,
  type PuzzleTrialId,
  type RecordedCommand,
  type RuneId,
  type RunelineSimOptions,
  type SimCommand,
  type SimReplay,
  type Tag,
  type WaveSetId,
  type WeeklyMutatorId,
} from '../sim';
import type { ReplayBundle } from './storage';
import {
  CURRENT_BALANCE_VERSION,
  LEGACY_BALANCE_VERSION,
  isValidBalanceVersion,
} from './balanceVersion';

export const SHARE_CODE_PREFIX = 'RL2-';
export const LEGACY_SHARE_CODE_PREFIX = 'RL1-';
const MAX_SHARE_CODE_CHARS = 128_000;
const MAX_DECODED_COMMANDS = 20_000; // Matches RunelineSim MAX_VERIFY_REPLAY_COMMANDS
const MAX_DECODED_TICKS = TICK_RATE * 7200; // Matches RunelineSim MAX_VERIFY_REPLAY_TICKS (2h)
const MAX_SLOTS = 8;
const MAX_BENCH_INDEX = 63;
const MAX_CHOICE_INDEX = 7;
const MAX_FEATURED_HEROES = 5;
const MAX_FEATURED_RUNES = 3;

const WAVE_SET_IDS: readonly WaveSetId[] = ['m0', 'm1_trial', 'm1_full', 'stress_400'];

const HERO_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_HERO_IDS.map((id, i) => [id, i]),
);
const RUNE_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_RUNE_IDS.map((id, i) => [id, i]),
);
const MAP_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_MAP_IDS.map((id, i) => [id, i]),
);
const DIFF_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_DIFFICULTY_IDS.map((id, i) => [id, i]),
);
const WAVE_SET_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  WAVE_SET_IDS.map((id, i) => [id, i]),
);
const TAG_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_TAGS.map((t, i) => [t, i]),
);
const WEEKLY_MUTATOR_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_WEEKLY_MUTATOR_IDS.map((id, i) => [id, i]),
);
const PUZZLE_INDEX_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  ALL_PUZZLE_IDS.map((id, i) => [id, i]),
);
const VALID_TAG_SET = new Set<string>(ALL_TAGS);

const HEX_8_PATTERN = /^[0-9a-f]{8}$/;

// RL2 binary header flags (prefix remains RL2-; version 2 = legacy fixed-width, version 3 = extensible variable-width)
const RL2_VERSION_LEGACY = 2;
const RL2_VERSION_EXT = 3;
const RL2_FLAG_VER_MASK = 0x03;
const RL2_FLAG_HASH_U32 = 0x04;
const RL2_FLAG_SEED_U32 = 0x08;
const RL2_FLAG_HAS_OPTS = 0x10;
const RL2_FLAG_HAS_BALANCE_VER = 0x20;
const RL2_FLAG_RESERVED = 0xc0;

export const RL2_WIRE_LIMITS = {
  maxHeroes: 255,
  maxRunes: 255,
  maxWeeklyMutators: 30,
  maxPuzzles: 255,
} as const;

// RL2 options presence bitmask
const OPT_MAP = 1 << 0;
const OPT_DIFF = 1 << 1;
const OPT_WAVESET = 1 << 2;
const OPT_BOOLS = 1 << 3;
const OPT_START_WAVE = 1 << 4;
const OPT_UH_ALL = 1 << 5;
const OPT_UH_MASK = 1 << 6;
const OPT_UH_LIST = 1 << 7;
const OPT_UR_ALL = 1 << 8;
const OPT_UR_MASK = 1 << 9;
const OPT_UR_LIST = 1 << 10;
const OPT_STARTER_HEROES = 1 << 11;
const OPT_STARTER_RUNES = 1 << 12;
const OPT_FEATURED_HEROES = 1 << 13;
const OPT_FEATURED_RUNES = 1 << 14;
const OPT_BONUS_TAGS = 1 << 15;
const OPT_WEEKLY_MUTATORS = 1 << 16;
const OPT_PUZZLE_ID = 1 << 17;
const OPT_ALL_VALID_MASK = 0x3ffff;

export function isReplayShareCode(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith(SHARE_CODE_PREFIX) || trimmed.startsWith(LEGACY_SHARE_CODE_PREFIX);
}

const enum CmdOp {
  PickDraftHero = 0,
  StartWave = 1,
  SwapSlot = 2,
  DeployBench = 3,
  MoveToBench = 4,
  RecruitHero = 5,
  PickReward = 6,
  RerollReward = 7,
  SkipReward = 8,
  EnterEndless = 9,
  CastUlt = 10,
}

interface CompactOptions {
  readonly m?: number;
  readonly d?: number;
  readonly w?: number;
  readonly df?: 0 | 1;
  readonly rw?: 0 | 1;
  readonly sw?: number;
  readonly uh?: 'all' | readonly number[];
  readonly ur?: 'all' | readonly number[];
  readonly sh?: readonly number[];
  readonly sr?: readonly number[];
  readonly fh?: readonly number[];
  readonly fr?: readonly number[];
  readonly bt?: Readonly<Partial<Record<Tag, number>>>;
}

interface CompactSharePayload {
  readonly v: 1;
  readonly h: string;
  readonly s: number;
  readonly t: number;
  readonly o?: CompactOptions;
  readonly c: readonly (readonly number[])[];
}

export type DecodeReplayShareResult =
  | {
      readonly ok: true;
      readonly bundle: ReplayBundle;
      readonly format: 'share_code' | 'json';
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isBoundedInt(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const CHUNK = 0x4000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let s = '';
    for (let j = 0; j < slice.length; j++) {
      s += String.fromCharCode(slice[j]!);
    }
    chunks.push(s);
  }
  return btoa(chunks.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (b64url.length % 4 === 1) return null;
  if (!/^[A-Za-z0-9\-_]+$/.test(b64url)) return null;
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    // Enforce canonical Base64url encoding (rejects non-zero trailing padding bits)
    if (bytesToBase64Url(out) !== b64url) return null;
    return out;
  } catch {
    return null;
  }
}

function encodeHeroList(ids: readonly HeroId[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (!hasOwn(HERO_INDEX_MAP, id)) {
      throw new RangeError(`Unknown heroId in replay: ${String(id)}`);
    }
    out.push(HERO_INDEX_MAP[id]!);
  }
  return out;
}

function encodeRuneList(ids: readonly RuneId[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (!hasOwn(RUNE_INDEX_MAP, id)) {
      throw new RangeError(`Unknown runeId in replay: ${String(id)}`);
    }
    out.push(RUNE_INDEX_MAP[id]!);
  }
  return out;
}

function hasDefinedOptions(opt: RunelineSimOptions | undefined): opt is RunelineSimOptions {
  if (!opt) return false;
  return (
    opt.mapId !== undefined ||
    opt.difficulty !== undefined ||
    opt.waveSet !== undefined ||
    opt.enableDraft !== undefined ||
    opt.enableRewards !== undefined ||
    opt.startWave !== undefined ||
    opt.unlockedHeroes !== undefined ||
    opt.unlockedRunes !== undefined ||
    opt.starterHeroes !== undefined ||
    opt.starterRunes !== undefined ||
    opt.featuredHeroes !== undefined ||
    opt.featuredRunes !== undefined ||
    opt.bonusTagCounts !== undefined ||
    (opt.weeklyMutators !== undefined && opt.weeklyMutators.length > 0) ||
    opt.puzzleId !== undefined
  );
}

function decodeHeroIndexList(
  raw: unknown,
  maxLen: number,
  requireUnique = false,
): HeroId[] | null {
  if (!Array.isArray(raw) || raw.length > maxLen) return null;
  const out: HeroId[] = [];
  const seen = requireUnique ? new Set<HeroId>() : null;
  for (let i = 0; i < raw.length; i++) {
    const idx = raw[i];
    if (!isBoundedInt(idx, 0, ALL_HERO_IDS.length - 1)) return null;
    const id = ALL_HERO_IDS[idx]!;
    if (seen) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
    out.push(id);
  }
  return out;
}

function decodeRuneIndexList(
  raw: unknown,
  maxLen: number,
  requireUnique = false,
): RuneId[] | null {
  if (!Array.isArray(raw) || raw.length > maxLen) return null;
  const out: RuneId[] = [];
  const seen = requireUnique ? new Set<RuneId>() : null;
  for (let i = 0; i < raw.length; i++) {
    const idx = raw[i];
    if (!isBoundedInt(idx, 0, ALL_RUNE_IDS.length - 1)) return null;
    const id = ALL_RUNE_IDS[idx]!;
    if (seen) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
    out.push(id);
  }
  return out;
}

function decodeBonusTagCounts(raw: unknown): Partial<Record<Tag, number>> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  // Use Object.getOwnPropertyNames so an explicit "__proto__" own property from JSON.parse is always caught!
  const keys = Object.getOwnPropertyNames(raw);
  const rec = raw as Record<string, unknown>;
  const clean: Partial<Record<Tag, number>> = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (!VALID_TAG_SET.has(k)) return null;
    const v = rec[k];
    if (!isBoundedInt(v, 0, 20)) return null;
    clean[k as Tag] = v;
  }
  return clean;
}

function validateFeaturedPoolSubsets(
  opt: RunelineSimOptions,
): { ok: true } | { ok: false; error: string } {
  if (opt.featuredHeroes && opt.unlockedHeroes) {
    const heroPool = new Set<HeroId>(opt.unlockedHeroes);
    for (let i = 0; i < opt.featuredHeroes.length; i++) {
      if (!heroPool.has(opt.featuredHeroes[i]!)) {
        return { ok: false, error: '回放置顶英雄不在已解锁英雄池内' };
      }
    }
  }
  if (opt.featuredRunes && opt.unlockedRunes) {
    const runePool = new Set<RuneId>(opt.unlockedRunes);
    for (let i = 0; i < opt.featuredRunes.length; i++) {
      if (!runePool.has(opt.featuredRunes[i]!)) {
        return { ok: false, error: '回放置顶符文不在已解锁符文池内' };
      }
    }
  }
  return { ok: true };
}

function decodeCompactOptions(
  raw: unknown,
): { ok: true; options?: RunelineSimOptions } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '分享码配置字段无效' };
  }
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  if (o.m !== undefined) {
    if (!isBoundedInt(o.m, 0, ALL_MAP_IDS.length - 1)) {
      return { ok: false, error: '分享码包含无效山道编号' };
    }
    out.mapId = ALL_MAP_IDS[o.m] as MapId;
  }
  if (o.d !== undefined) {
    if (!isBoundedInt(o.d, 0, ALL_DIFFICULTY_IDS.length - 1)) {
      return { ok: false, error: '分享码包含无效飞升难度编号' };
    }
    out.difficulty = ALL_DIFFICULTY_IDS[o.d] as DifficultyId;
  }
  if (o.w !== undefined) {
    if (!isBoundedInt(o.w, 0, WAVE_SET_IDS.length - 1)) {
      return { ok: false, error: '分享码包含无效波次配置编号' };
    }
    out.waveSet = WAVE_SET_IDS[o.w] as WaveSetId;
  }
  if (o.df !== undefined) {
    if (o.df !== 0 && o.df !== 1) return { ok: false, error: '分享码点将配置无效' };
    out.enableDraft = o.df === 1;
  }
  if (o.rw !== undefined) {
    if (o.rw !== 0 && o.rw !== 1) return { ok: false, error: '分享码奖励配置无效' };
    out.enableRewards = o.rw === 1;
  }
  if (o.sw !== undefined) {
    if (!isBoundedInt(o.sw, 1, 999)) {
      return { ok: false, error: '分享码起始波次无效' };
    }
    out.startWave = o.sw;
  }
  if (o.uh !== undefined) {
    if (o.uh === 'all') {
      // Legacy RL1 'all' shorthand originated in the fixed 16-hero era; pin to first 16 heroes for forward determinism
      out.unlockedHeroes = ALL_HERO_IDS.slice(0, 16);
    } else {
      const list = decodeHeroIndexList(o.uh, ALL_HERO_IDS.length);
      if (!list) return { ok: false, error: '分享码解锁英雄列表无效' };
      out.unlockedHeroes = list;
    }
  }
  if (o.ur !== undefined) {
    if (o.ur === 'all') {
      // Legacy RL1 'all' shorthand originated in the fixed 40-rune era; pin to first 40 runes for forward determinism
      out.unlockedRunes = ALL_RUNE_IDS.slice(0, 40);
    } else {
      const list = decodeRuneIndexList(o.ur, ALL_RUNE_IDS.length);
      if (!list) return { ok: false, error: '分享码解锁符文列表无效' };
      out.unlockedRunes = list;
    }
  }
  if (o.sh !== undefined) {
    const list = decodeHeroIndexList(o.sh, ALL_HERO_IDS.length);
    if (!list) return { ok: false, error: '分享码初始英雄列表无效' };
    out.starterHeroes = list;
  }
  if (o.sr !== undefined) {
    const list = decodeRuneIndexList(o.sr, ALL_RUNE_IDS.length);
    if (!list) return { ok: false, error: '分享码初始符文列表无效' };
    out.starterRunes = list;
  }
  if (o.fh !== undefined) {
    const list = decodeHeroIndexList(o.fh, MAX_FEATURED_HEROES, true);
    if (!list || list.length === 0) return { ok: false, error: '分享码置顶英雄列表无效' };
    out.featuredHeroes = list;
  }
  if (o.fr !== undefined) {
    const list = decodeRuneIndexList(o.fr, MAX_FEATURED_RUNES, true);
    if (!list || list.length === 0) return { ok: false, error: '分享码置顶符文列表无效' };
    out.featuredRunes = list;
  }
  if (o.bt !== undefined) {
    const cleanBt = decodeBonusTagCounts(o.bt);
    if (!cleanBt) return { ok: false, error: '分享码羁绊加层含非法值' };
    out.bonusTagCounts = cleanBt;
  }
  if (o.wm !== undefined) {
    if (!Array.isArray(o.wm) || o.wm.length === 0 || o.wm.length > ALL_WEEKLY_MUTATOR_IDS.length) {
      return { ok: false, error: '分享码每周规则列表无效' };
    }
    const seen = new Set<WeeklyMutatorId>();
    const list: WeeklyMutatorId[] = [];
    for (let i = 0; i < o.wm.length; i++) {
      const idx = o.wm[i];
      if (!isBoundedInt(idx, 0, ALL_WEEKLY_MUTATOR_IDS.length - 1)) {
        return { ok: false, error: '分享码含非法每周规则编号' };
      }
      const id = ALL_WEEKLY_MUTATOR_IDS[idx]!;
      if (seen.has(id)) return { ok: false, error: '分享码含重复每周规则' };
      seen.add(id);
      list.push(id);
    }
    out.weeklyMutators = list;
  }

  const opts = out as RunelineSimOptions;
  const subsetCheck = validateFeaturedPoolSubsets(opts);
  if (!subsetCheck.ok) return subsetCheck;

  return {
    ok: true,
    ...(Object.keys(out).length > 0 ? { options: opts } : {}),
  };
}

function decodeCommandTuple(tuple: unknown): { dt: number; command: SimCommand } | null {
  if (!Array.isArray(tuple) || tuple.length < 2 || tuple.length > 4) return null;
  const dt = tuple[0];
  const op = tuple[1];
  if (!isBoundedInt(dt, 0, MAX_DECODED_TICKS) || !isBoundedInt(op, 0, CmdOp.CastUlt)) {
    return null;
  }
  switch (op) {
    case CmdOp.PickDraftHero: {
      if (tuple.length !== 3 || !isBoundedInt(tuple[2], 0, ALL_HERO_IDS.length - 1)) return null;
      return { dt, command: { type: 'pick_draft_hero', heroId: ALL_HERO_IDS[tuple[2]]! } };
    }
    case CmdOp.StartWave:
      return tuple.length === 2 ? { dt, command: { type: 'start_wave' } } : null;
    case CmdOp.SwapSlot: {
      if (
        tuple.length !== 4 ||
        !isBoundedInt(tuple[2], 0, MAX_SLOTS - 1) ||
        !isBoundedInt(tuple[3], 0, MAX_SLOTS - 1)
      ) {
        return null;
      }
      return { dt, command: { type: 'swap_slot', fromSlot: tuple[2], toSlot: tuple[3] } };
    }
    case CmdOp.DeployBench: {
      if (
        tuple.length !== 4 ||
        !isBoundedInt(tuple[2], 0, MAX_BENCH_INDEX) ||
        !isBoundedInt(tuple[3], 0, MAX_SLOTS - 1)
      ) {
        return null;
      }
      return { dt, command: { type: 'deploy_bench', benchIndex: tuple[2], slotIndex: tuple[3] } };
    }
    case CmdOp.MoveToBench: {
      if (tuple.length !== 3 || !isBoundedInt(tuple[2], 0, MAX_SLOTS - 1)) return null;
      return { dt, command: { type: 'move_to_bench', slotIndex: tuple[2] } };
    }
    case CmdOp.RecruitHero: {
      if (tuple.length !== 3 || !isBoundedInt(tuple[2], 0, ALL_HERO_IDS.length - 1)) return null;
      return { dt, command: { type: 'recruit_hero', heroId: ALL_HERO_IDS[tuple[2]]! } };
    }
    case CmdOp.PickReward: {
      if (tuple.length !== 3 || !isBoundedInt(tuple[2], 0, MAX_CHOICE_INDEX)) return null;
      return { dt, command: { type: 'pick_reward', choiceIndex: tuple[2] } };
    }
    case CmdOp.RerollReward:
      return tuple.length === 2 ? { dt, command: { type: 'reroll_reward' } } : null;
    case CmdOp.SkipReward:
      return tuple.length === 2 ? { dt, command: { type: 'skip_reward' } } : null;
    case CmdOp.EnterEndless:
      return tuple.length === 2 ? { dt, command: { type: 'enter_endless' } } : null;
    case CmdOp.CastUlt: {
      if (tuple.length !== 3 || !isBoundedInt(tuple[2], 0, MAX_SLOTS - 1)) return null;
      return { dt, command: { type: 'cast_ult', slotIndex: tuple[2] } };
    }
    default:
      return null;
  }
}

function sanitizeJsonHeroList(raw: unknown, maxLen: number, requireUnique = false): HeroId[] | null {
  if (!Array.isArray(raw) || raw.length > maxLen) return null;
  const out: HeroId[] = [];
  const seen = requireUnique ? new Set<HeroId>() : null;
  for (let i = 0; i < raw.length; i++) {
    const id = raw[i];
    if (typeof id !== 'string' || !hasOwn(HERO_DEFS, id)) return null;
    const h = id as HeroId;
    if (seen) {
      if (seen.has(h)) return null;
      seen.add(h);
    }
    out.push(h);
  }
  return out;
}

function sanitizeJsonRuneList(raw: unknown, maxLen: number, requireUnique = false): RuneId[] | null {
  if (!Array.isArray(raw) || raw.length > maxLen) return null;
  const out: RuneId[] = [];
  const seen = requireUnique ? new Set<RuneId>() : null;
  for (let i = 0; i < raw.length; i++) {
    const id = raw[i];
    if (typeof id !== 'string' || !hasOwn(RUNE_DEFS, id)) return null;
    const r = id as RuneId;
    if (seen) {
      if (seen.has(r)) return null;
      seen.add(r);
    }
    out.push(r);
  }
  return out;
}

function sanitizeJsonCommand(raw: unknown): SimCommand | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  switch (c.type) {
    case 'pick_draft_hero':
      return typeof c.heroId === 'string' && hasOwn(HERO_DEFS, c.heroId)
        ? { type: 'pick_draft_hero', heroId: c.heroId as HeroId }
        : null;
    case 'start_wave':
      return { type: 'start_wave' };
    case 'swap_slot':
      return isBoundedInt(c.fromSlot, 0, MAX_SLOTS - 1) && isBoundedInt(c.toSlot, 0, MAX_SLOTS - 1)
        ? { type: 'swap_slot', fromSlot: c.fromSlot, toSlot: c.toSlot }
        : null;
    case 'deploy_bench':
      return isBoundedInt(c.benchIndex, 0, MAX_BENCH_INDEX) &&
        isBoundedInt(c.slotIndex, 0, MAX_SLOTS - 1)
        ? { type: 'deploy_bench', benchIndex: c.benchIndex, slotIndex: c.slotIndex }
        : null;
    case 'move_to_bench':
      return isBoundedInt(c.slotIndex, 0, MAX_SLOTS - 1)
        ? { type: 'move_to_bench', slotIndex: c.slotIndex }
        : null;
    case 'recruit_hero':
      return typeof c.heroId === 'string' && hasOwn(HERO_DEFS, c.heroId)
        ? { type: 'recruit_hero', heroId: c.heroId as HeroId }
        : null;
    case 'pick_reward':
      return isBoundedInt(c.choiceIndex, 0, MAX_CHOICE_INDEX)
        ? { type: 'pick_reward', choiceIndex: c.choiceIndex }
        : null;
    case 'reroll_reward':
      return { type: 'reroll_reward' };
    case 'skip_reward':
      return { type: 'skip_reward' };
    case 'enter_endless':
      return { type: 'enter_endless' };
    case 'cast_ult':
      return isBoundedInt(c.slotIndex, 0, MAX_SLOTS - 1)
        ? { type: 'cast_ult', slotIndex: c.slotIndex }
        : null;
    default:
      return null;
  }
}

export function sanitizeReplayOptions(
  raw: unknown,
): { ok: true; options?: RunelineSimOptions } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '回放配置 options 格式无效' };
  }
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.mapId !== undefined) {
    if (!isValidMapId(o.mapId)) return { ok: false, error: '回放配置含非法山道 ID' };
    out.mapId = o.mapId;
  }
  if (o.difficulty !== undefined) {
    if (!isValidDifficultyId(o.difficulty)) return { ok: false, error: '回放配置含非法飞升难度 ID' };
    out.difficulty = o.difficulty;
  }
  if (o.waveSet !== undefined) {
    if (typeof o.waveSet !== 'string' || !hasOwn(WAVE_SET_INDEX_MAP, o.waveSet)) {
      return { ok: false, error: '回放配置含非法波次配置' };
    }
    out.waveSet = o.waveSet as WaveSetId;
  }
  if (o.enableDraft !== undefined) {
    if (typeof o.enableDraft !== 'boolean') return { ok: false, error: '回放点将配置无效' };
    out.enableDraft = o.enableDraft;
  }
  if (o.enableRewards !== undefined) {
    if (typeof o.enableRewards !== 'boolean') return { ok: false, error: '回放奖励配置无效' };
    out.enableRewards = o.enableRewards;
  }
  if (o.startWave !== undefined) {
    if (!isBoundedInt(o.startWave, 1, 999)) return { ok: false, error: '回放起始波次无效' };
    out.startWave = o.startWave;
  }
  if (o.unlockedHeroes !== undefined) {
    const list = sanitizeJsonHeroList(o.unlockedHeroes, ALL_HERO_IDS.length);
    if (!list) return { ok: false, error: '回放配置含非法解锁英雄列表' };
    out.unlockedHeroes = list;
  }
  if (o.unlockedRunes !== undefined) {
    const list = sanitizeJsonRuneList(o.unlockedRunes, ALL_RUNE_IDS.length);
    if (!list) return { ok: false, error: '回放配置含非法解锁符文列表' };
    out.unlockedRunes = list;
  }
  if (o.starterHeroes !== undefined) {
    const list = sanitizeJsonHeroList(o.starterHeroes, ALL_HERO_IDS.length);
    if (!list) return { ok: false, error: '回放配置含非法初始英雄列表' };
    out.starterHeroes = list;
  }
  if (o.starterRunes !== undefined) {
    const list = sanitizeJsonRuneList(o.starterRunes, ALL_RUNE_IDS.length);
    if (!list) return { ok: false, error: '回放配置含非法初始符文列表' };
    out.starterRunes = list;
  }
  if (o.featuredHeroes !== undefined) {
    const list = sanitizeJsonHeroList(o.featuredHeroes, MAX_FEATURED_HEROES, true);
    if (!list || list.length === 0) return { ok: false, error: '回放配置含非法置顶英雄列表' };
    out.featuredHeroes = list;
  }
  if (o.featuredRunes !== undefined) {
    const list = sanitizeJsonRuneList(o.featuredRunes, MAX_FEATURED_RUNES, true);
    if (!list || list.length === 0) return { ok: false, error: '回放配置含非法置顶符文列表' };
    out.featuredRunes = list;
  }
  if (o.bonusTagCounts !== undefined) {
    const cleanBt = decodeBonusTagCounts(o.bonusTagCounts);
    if (!cleanBt) return { ok: false, error: '回放配置含非法羁绊加层' };
    out.bonusTagCounts = cleanBt;
  }
  if (o.weeklyMutators !== undefined) {
    if (
      !Array.isArray(o.weeklyMutators) ||
      o.weeklyMutators.length === 0 ||
      o.weeklyMutators.length > ALL_WEEKLY_MUTATOR_IDS.length
    ) {
      return { ok: false, error: '回放配置含非法每周规则列表' };
    }
    const seen = new Set<WeeklyMutatorId>();
    const list: WeeklyMutatorId[] = [];
    for (let i = 0; i < o.weeklyMutators.length; i++) {
      const id = o.weeklyMutators[i];
      if (!isValidWeeklyMutatorId(id) || seen.has(id)) {
        return { ok: false, error: '回放配置含非法或重复每周规则' };
      }
      seen.add(id);
      list.push(id);
    }
    out.weeklyMutators = list;
  }
  if (o.puzzleId !== undefined) {
    if (!isValidPuzzleId(o.puzzleId)) {
      return { ok: false, error: '回放配置含无效残局编号' };
    }
    out.puzzleId = o.puzzleId;
  }
  if (o.balanceVersion !== undefined) {
    if (!isValidBalanceVersion(o.balanceVersion)) {
      return { ok: false, error: '回放配置含无效平衡版本号' };
    }
    out.balanceVersion = o.balanceVersion;
  }
  if (
    out.puzzleId !== undefined &&
    Object.keys(out).some((k) => k !== 'puzzleId' && k !== 'balanceVersion')
  ) {
    return { ok: false, error: '残局回放不允许混入其他自定义规则字段' };
  }
  const opts = out as RunelineSimOptions;
  const subsetCheck = validateFeaturedPoolSubsets(opts);
  if (!subsetCheck.ok) return subsetCheck;
  return {
    ok: true,
    ...(Object.keys(out).length > 0 ? { options: opts } : {}),
  };
}

class BinaryWriter {
  private readonly buf: number[] = [];

  writeByte(v: number): void {
    this.buf.push(v & 0xff);
  }

  writeVarint(raw: number): void {
    let v = raw >>> 0;
    while (v >= 0x80) {
      this.buf.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    this.buf.push(v);
  }

  writeFloat64(v: number): void {
    const tmp = new Uint8Array(8);
    new DataView(tmp.buffer).setFloat64(0, v, true);
    for (let i = 0; i < 8; i++) this.buf.push(tmp[i]!);
  }

  writeBytes(bytes: Uint8Array): void {
    for (let i = 0; i < bytes.length; i++) this.buf.push(bytes[i]!);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

class BinaryReader {
  private offset = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  isAtEnd(): boolean {
    return this.offset === this.bytes.length;
  }

  readByte(): number | null {
    if (this.offset >= this.bytes.length) return null;
    return this.bytes[this.offset++]!;
  }

  readVarint(): number | null {
    let result = 0;
    let mult = 1;
    for (let i = 0; i < 5; i++) {
      if (this.offset >= this.bytes.length) return null;
      const b = this.bytes[this.offset++]!;
      if (i === 4 && b > 0x0f) return null;
      result += (b & 0x7f) * mult;
      // Reject non-canonical (overlong) varint encodings with trailing zero high-byte
      if ((b & 0x80) === 0) return i > 0 && b === 0 ? null : result;
      mult *= 128;
    }
    return null;
  }

  readFloat64(): number | null {
    if (this.offset + 8 > this.bytes.length) return null;
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 8);
    this.offset += 8;
    const val = view.getFloat64(0, true);
    return Number.isFinite(val) ? val : null;
  }

  readBytes(len: number): Uint8Array | null {
    if (len < 0 || this.offset + len > this.bytes.length) return null;
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }
}

function isStrictlyIncreasingIndices(indices: readonly number[]): boolean {
  for (let i = 1; i < indices.length; i++) {
    if (indices[i]! <= indices[i - 1]!) return false;
  }
  return true;
}

function writeMinimalBitmask(w: BinaryWriter, strictlyIncreasingIndices: readonly number[]): void {
  if (strictlyIncreasingIndices.length === 0) {
    w.writeByte(0);
    return;
  }
  const maxIdx = strictlyIncreasingIndices[strictlyIncreasingIndices.length - 1]!;
  const byteLen = (maxIdx >> 3) + 1;
  const bitBytes = new Uint8Array(byteLen);
  for (let i = 0; i < strictlyIncreasingIndices.length; i++) {
    const idx = strictlyIncreasingIndices[i]!;
    bitBytes[idx >> 3]! |= 1 << (idx & 7);
  }
  w.writeByte(byteLen);
  w.writeBytes(bitBytes);
}

function readMinimalBitmask<T extends string>(
  r: BinaryReader,
  catalog: readonly T[],
): T[] | null {
  const byteLen = r.readByte();
  const maxByteLen = Math.ceil(catalog.length / 8);
  if (byteLen === null || byteLen > maxByteLen) return null;
  if (byteLen === 0) return [];
  const bitBytes = r.readBytes(byteLen);
  if (!bitBytes) return null;
  // Reject non-canonical trailing zero byte
  if (bitBytes[byteLen - 1] === 0) return null;
  const out: T[] = [];
  for (let b = 0; b < byteLen; b++) {
    const val = bitBytes[b]!;
    if (val === 0) continue;
    for (let bit = 0; bit < 8; bit++) {
      if ((val & (1 << bit)) === 0) continue;
      const idx = (b << 3) + bit;
      if (idx >= catalog.length) return null;
      out.push(catalog[idx]!);
    }
  }
  return out;
}

function writeBinaryOptions(w: BinaryWriter, opt: RunelineSimOptions): void {
  // RL2 v3 wire invariant: length-prefixed hero/rune bitmasks (<=255), varint weekly mutators (<=30) & 1-byte puzzle id (<=255)
  if (
    ALL_HERO_IDS.length > RL2_WIRE_LIMITS.maxHeroes ||
    ALL_RUNE_IDS.length > RL2_WIRE_LIMITS.maxRunes ||
    ALL_WEEKLY_MUTATOR_IDS.length > RL2_WIRE_LIMITS.maxWeeklyMutators ||
    ALL_PUZZLE_IDS.length > RL2_WIRE_LIMITS.maxPuzzles
  ) {
    throw new RangeError(
      `RL2 v3 wire format exceeds supported hero (${RL2_WIRE_LIMITS.maxHeroes}), rune (${RL2_WIRE_LIMITS.maxRunes}), weekly mutator (${RL2_WIRE_LIMITS.maxWeeklyMutators}), or puzzle (${RL2_WIRE_LIMITS.maxPuzzles}) width`,
    );
  }
  let mask = 0;
  let mapIdx = 0;
  let diffIdx = 0;
  let waveSetIdx = 0;
  let boolFlags = 0;
  let startWave = 1;
  let uhIndices: number[] | null = null;
  let uhMode: 'none' | 'mask' | 'list' = 'none';
  let urIndices: number[] | null = null;
  let urMode: 'none' | 'mask' | 'list' = 'none';
  let shIndices: number[] | null = null;
  let srIndices: number[] | null = null;
  let fhIndices: number[] | null = null;
  let frIndices: number[] | null = null;
  let bonusTagPairs: [number, number][] | null = null;
  let weeklyMutatorMask = 0;
  let puzzleIdx = 0;

  if (opt.mapId !== undefined) {
    if (!isValidMapId(opt.mapId)) throw new RangeError(`Invalid mapId: ${String(opt.mapId)}`);
    mask |= OPT_MAP;
    mapIdx = MAP_INDEX_MAP[opt.mapId]!;
  }
  if (opt.difficulty !== undefined) {
    if (!isValidDifficultyId(opt.difficulty)) {
      throw new RangeError(`Invalid difficulty: ${String(opt.difficulty)}`);
    }
    mask |= OPT_DIFF;
    diffIdx = DIFF_INDEX_MAP[opt.difficulty]!;
  }
  if (opt.waveSet !== undefined) {
    if (!hasOwn(WAVE_SET_INDEX_MAP, opt.waveSet)) {
      throw new RangeError(`Invalid waveSet: ${String(opt.waveSet)}`);
    }
    mask |= OPT_WAVESET;
    waveSetIdx = WAVE_SET_INDEX_MAP[opt.waveSet]!;
  }
  if (opt.enableDraft !== undefined || opt.enableRewards !== undefined) {
    mask |= OPT_BOOLS;
    if (opt.enableDraft !== undefined) {
      boolFlags |= 0x01;
      if (opt.enableDraft) boolFlags |= 0x02;
    }
    if (opt.enableRewards !== undefined) {
      boolFlags |= 0x04;
      if (opt.enableRewards) boolFlags |= 0x08;
    }
  }
  if (opt.startWave !== undefined) {
    if (!isBoundedInt(opt.startWave, 1, 999)) {
      throw new RangeError(`Invalid startWave: ${String(opt.startWave)}`);
    }
    mask |= OPT_START_WAVE;
    startWave = opt.startWave;
  }
  if (opt.unlockedHeroes !== undefined) {
    if (opt.unlockedHeroes.length > ALL_HERO_IDS.length) {
      throw new RangeError('unlockedHeroes exceeds maximum hero roster size');
    }
    // Always serialize explicit bitmask/list in v3 (never catalog-length-dependent OPT_UH_ALL) so future hero additions never shift replay RNG
    uhIndices = encodeHeroList(opt.unlockedHeroes);
    if (isStrictlyIncreasingIndices(uhIndices)) {
      mask |= OPT_UH_MASK;
      uhMode = 'mask';
    } else {
      mask |= OPT_UH_LIST;
      uhMode = 'list';
    }
  }
  if (opt.unlockedRunes !== undefined) {
    if (opt.unlockedRunes.length > ALL_RUNE_IDS.length) {
      throw new RangeError('unlockedRunes exceeds maximum rune pool size');
    }
    // Always serialize explicit bitmask/list in v3 (never catalog-length-dependent OPT_UR_ALL) so future rune additions never shift replay RNG
    urIndices = encodeRuneList(opt.unlockedRunes);
    if (isStrictlyIncreasingIndices(urIndices)) {
      mask |= OPT_UR_MASK;
      urMode = 'mask';
    } else {
      mask |= OPT_UR_LIST;
      urMode = 'list';
    }
  }
  if (opt.starterHeroes !== undefined) {
    if (opt.starterHeroes.length > ALL_HERO_IDS.length) {
      throw new RangeError('starterHeroes exceeds maximum hero roster size');
    }
    shIndices = encodeHeroList(opt.starterHeroes);
    mask |= OPT_STARTER_HEROES;
  }
  if (opt.starterRunes !== undefined) {
    if (opt.starterRunes.length > ALL_RUNE_IDS.length) {
      throw new RangeError('starterRunes exceeds maximum rune pool size');
    }
    srIndices = encodeRuneList(opt.starterRunes);
    mask |= OPT_STARTER_RUNES;
  }
  if (opt.featuredHeroes !== undefined) {
    fhIndices = encodeHeroList(opt.featuredHeroes);
    if (
      fhIndices.length === 0 ||
      fhIndices.length > MAX_FEATURED_HEROES ||
      new Set(fhIndices).size !== fhIndices.length
    ) {
      throw new RangeError('Invalid featuredHeroes list in replay options');
    }
    mask |= OPT_FEATURED_HEROES;
  }
  if (opt.featuredRunes !== undefined) {
    frIndices = encodeRuneList(opt.featuredRunes);
    if (
      frIndices.length === 0 ||
      frIndices.length > MAX_FEATURED_RUNES ||
      new Set(frIndices).size !== frIndices.length
    ) {
      throw new RangeError('Invalid featuredRunes list in replay options');
    }
    mask |= OPT_FEATURED_RUNES;
  }
  if (opt.bonusTagCounts !== undefined) {
    bonusTagPairs = [];
    const keys = Object.getOwnPropertyNames(opt.bonusTagCounts);
    for (let i = 0; i < keys.length; i++) {
      const tag = keys[i]!;
      const count = opt.bonusTagCounts[tag as Tag];
      if (!hasOwn(TAG_INDEX_MAP, tag) || !isBoundedInt(count, 0, 20)) {
        throw new RangeError(`Invalid bonusTagCounts entry: ${tag}=${String(count)}`);
      }
      bonusTagPairs.push([TAG_INDEX_MAP[tag]!, count]);
    }
    mask |= OPT_BONUS_TAGS;
  }
  if (opt.weeklyMutators !== undefined && opt.weeklyMutators.length > 0) {
    if (opt.weeklyMutators.length > ALL_WEEKLY_MUTATOR_IDS.length) {
      throw new RangeError('weeklyMutators exceeds maximum mutator count');
    }
    for (let i = 0; i < opt.weeklyMutators.length; i++) {
      const id = opt.weeklyMutators[i]!;
      if (!hasOwn(WEEKLY_MUTATOR_INDEX_MAP, id)) {
        throw new RangeError(`Unknown weeklyMutatorId: ${String(id)}`);
      }
      const bit = 1 << WEEKLY_MUTATOR_INDEX_MAP[id]!;
      if ((weeklyMutatorMask & bit) !== 0) {
        throw new RangeError(`Duplicate weeklyMutatorId: ${String(id)}`);
      }
      weeklyMutatorMask |= bit;
    }
    mask |= OPT_WEEKLY_MUTATORS;
  }
  if (opt.puzzleId !== undefined) {
    if (!isValidPuzzleId(opt.puzzleId)) {
      throw new RangeError(`Invalid puzzleId: ${String(opt.puzzleId)}`);
    }
    puzzleIdx = PUZZLE_INDEX_MAP[opt.puzzleId]!;
    mask |= OPT_PUZZLE_ID;
  }
  if ((mask & OPT_PUZZLE_ID) !== 0 && mask !== OPT_PUZZLE_ID) {
    throw new RangeError('puzzleId cannot be combined with custom override options');
  }

  w.writeVarint(mask);
  if (mask & OPT_MAP) w.writeByte(mapIdx);
  if (mask & OPT_DIFF) w.writeByte(diffIdx);
  if (mask & OPT_WAVESET) w.writeByte(waveSetIdx);
  if (mask & OPT_BOOLS) w.writeByte(boolFlags);
  if (mask & OPT_START_WAVE) w.writeVarint(startWave);
  if (uhMode === 'mask' && uhIndices) {
    writeMinimalBitmask(w, uhIndices);
  } else if (uhMode === 'list' && uhIndices) {
    w.writeByte(uhIndices.length);
    for (let i = 0; i < uhIndices.length; i++) w.writeByte(uhIndices[i]!);
  }
  if (urMode === 'mask' && urIndices) {
    writeMinimalBitmask(w, urIndices);
  } else if (urMode === 'list' && urIndices) {
    w.writeByte(urIndices.length);
    for (let i = 0; i < urIndices.length; i++) w.writeByte(urIndices[i]!);
  }
  if (shIndices) {
    w.writeByte(shIndices.length);
    for (let i = 0; i < shIndices.length; i++) w.writeByte(shIndices[i]!);
  }
  if (srIndices) {
    w.writeByte(srIndices.length);
    for (let i = 0; i < srIndices.length; i++) w.writeByte(srIndices[i]!);
  }
  if (fhIndices) {
    w.writeByte(fhIndices.length);
    for (let i = 0; i < fhIndices.length; i++) w.writeByte(fhIndices[i]!);
  }
  if (frIndices) {
    w.writeByte(frIndices.length);
    for (let i = 0; i < frIndices.length; i++) w.writeByte(frIndices[i]!);
  }
  if (bonusTagPairs) {
    w.writeByte(bonusTagPairs.length);
    for (let i = 0; i < bonusTagPairs.length; i++) {
      w.writeByte(bonusTagPairs[i]![0]);
      w.writeByte(bonusTagPairs[i]![1]);
    }
  }
  if (mask & OPT_WEEKLY_MUTATORS) {
    w.writeVarint(weeklyMutatorMask >>> 0);
  }
  if (mask & OPT_PUZZLE_ID) {
    w.writeByte(puzzleIdx);
  }
}

function readBinaryHeroList(
  r: BinaryReader,
  maxLen: number,
  requireNonEmpty: boolean,
  requireUnique: boolean,
): HeroId[] | null {
  const len = r.readByte();
  if (len === null || len > maxLen || (requireNonEmpty && len === 0)) return null;
  const out: HeroId[] = [];
  const seen = requireUnique ? new Set<HeroId>() : null;
  for (let i = 0; i < len; i++) {
    const idx = r.readByte();
    if (idx === null || idx >= ALL_HERO_IDS.length) return null;
    const id = ALL_HERO_IDS[idx]!;
    if (seen) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
    out.push(id);
  }
  return out;
}

function readBinaryRuneList(
  r: BinaryReader,
  maxLen: number,
  requireNonEmpty: boolean,
  requireUnique: boolean,
): RuneId[] | null {
  const len = r.readByte();
  if (len === null || len > maxLen || (requireNonEmpty && len === 0)) return null;
  const out: RuneId[] = [];
  const seen = requireUnique ? new Set<RuneId>() : null;
  for (let i = 0; i < len; i++) {
    const idx = r.readByte();
    if (idx === null || idx >= ALL_RUNE_IDS.length) return null;
    const id = ALL_RUNE_IDS[idx]!;
    if (seen) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
    out.push(id);
  }
  return out;
}

function readBinaryOptions(
  r: BinaryReader,
  ver: typeof RL2_VERSION_LEGACY | typeof RL2_VERSION_EXT,
): { ok: true; options: RunelineSimOptions } | { ok: false; error: string } {
  const mask = r.readVarint();
  if (mask === null || mask === 0 || (mask & ~OPT_ALL_VALID_MASK) !== 0) {
    return { ok: false, error: '分享码配置位图损坏或含未知字段' };
  }
  if ((mask & OPT_PUZZLE_ID) !== 0 && mask !== OPT_PUZZLE_ID) {
    return { ok: false, error: '残局分享码不允许混入其他自定义规则字段' };
  }
  const uhBits =
    ((mask & OPT_UH_ALL) !== 0 ? 1 : 0) +
    ((mask & OPT_UH_MASK) !== 0 ? 1 : 0) +
    ((mask & OPT_UH_LIST) !== 0 ? 1 : 0);
  const urBits =
    ((mask & OPT_UR_ALL) !== 0 ? 1 : 0) +
    ((mask & OPT_UR_MASK) !== 0 ? 1 : 0) +
    ((mask & OPT_UR_LIST) !== 0 ? 1 : 0);
  if (uhBits > 1 || urBits > 1) {
    return { ok: false, error: '分享码卡池配置冲突' };
  }
  if (ver === RL2_VERSION_EXT && (mask & (OPT_UH_ALL | OPT_UR_ALL)) !== 0) {
    return { ok: false, error: '分享码 v3 格式不允许使用非显式全池简写位' };
  }

  const out: Record<string, unknown> = {};
  if (mask & OPT_MAP) {
    const idx = r.readByte();
    if (idx === null || idx >= ALL_MAP_IDS.length) {
      return { ok: false, error: '分享码包含无效山道编号' };
    }
    out.mapId = ALL_MAP_IDS[idx]!;
  }
  if (mask & OPT_DIFF) {
    const idx = r.readByte();
    if (idx === null || idx >= ALL_DIFFICULTY_IDS.length) {
      return { ok: false, error: '分享码包含无效飞升难度编号' };
    }
    out.difficulty = ALL_DIFFICULTY_IDS[idx]!;
  }
  if (mask & OPT_WAVESET) {
    const idx = r.readByte();
    if (idx === null || idx >= WAVE_SET_IDS.length) {
      return { ok: false, error: '分享码包含无效波次配置编号' };
    }
    out.waveSet = WAVE_SET_IDS[idx]!;
  }
  if (mask & OPT_BOOLS) {
    const b = r.readByte();
    if (b === null || (b & 0xf0) !== 0) {
      return { ok: false, error: '分享码布尔配置损坏' };
    }
    const hasDraft = (b & 0x01) !== 0;
    const draftVal = (b & 0x02) !== 0;
    const hasRewards = (b & 0x04) !== 0;
    const rewardsVal = (b & 0x08) !== 0;
    if ((!hasDraft && draftVal) || (!hasRewards && rewardsVal) || (!hasDraft && !hasRewards)) {
      return { ok: false, error: '分享码布尔配置标志异常' };
    }
    if (hasDraft) out.enableDraft = draftVal;
    if (hasRewards) out.enableRewards = rewardsVal;
  }
  if (mask & OPT_START_WAVE) {
    const sw = r.readVarint();
    if (sw === null || sw < 1 || sw > 999) {
      return { ok: false, error: '分享码起始波次无效' };
    }
    out.startWave = sw;
  }
  if (mask & OPT_UH_ALL) {
    // Legacy v2 OPT_UH_ALL only existed in the 16-hero era; pin width to 16 so future hero expansions stay bit-exact
    out.unlockedHeroes = ALL_HERO_IDS.slice(0, 16);
  } else if (mask & OPT_UH_MASK) {
    if (ver === RL2_VERSION_EXT) {
      const list = readMinimalBitmask(r, ALL_HERO_IDS);
      if (!list) return { ok: false, error: '分享码英雄池位图损坏或含未知英雄' };
      out.unlockedHeroes = list;
    } else {
      const lo = r.readByte();
      const hi = r.readByte();
      if (lo === null || hi === null) return { ok: false, error: '分享码英雄池位图截断' };
      const bits = lo | (hi << 8);
      const list: HeroId[] = [];
      for (let i = 0; i < 16; i++) {
        if ((bits & (1 << i)) !== 0) {
          if (i >= ALL_HERO_IDS.length) {
            return { ok: false, error: '分享码英雄池位图含未知英雄' };
          }
          list.push(ALL_HERO_IDS[i]!);
        }
      }
      out.unlockedHeroes = list;
    }
  } else if (mask & OPT_UH_LIST) {
    const list = readBinaryHeroList(r, ALL_HERO_IDS.length, false, false);
    if (!list) return { ok: false, error: '分享码解锁英雄列表无效' };
    if (ver === RL2_VERSION_EXT && isStrictlyIncreasingIndices(encodeHeroList(list))) {
      return { ok: false, error: '分享码解锁英雄列表非规范编码' };
    }
    out.unlockedHeroes = list;
  }
  if (mask & OPT_UR_ALL) {
    // Legacy v2 OPT_UR_ALL only existed in the 40-rune era; pin width to 40 so future rune expansions stay bit-exact
    out.unlockedRunes = ALL_RUNE_IDS.slice(0, 40);
  } else if (mask & OPT_UR_MASK) {
    if (ver === RL2_VERSION_EXT) {
      const list = readMinimalBitmask(r, ALL_RUNE_IDS);
      if (!list) return { ok: false, error: '分享码符文池位图损坏或含未知符文' };
      out.unlockedRunes = list;
    } else {
      const bitBytes = r.readBytes(5);
      if (!bitBytes) return { ok: false, error: '分享码符文池位图截断' };
      const list: RuneId[] = [];
      for (let i = 0; i < 40; i++) {
        if ((bitBytes[i >> 3]! & (1 << (i & 7))) !== 0) {
          if (i >= ALL_RUNE_IDS.length) {
            return { ok: false, error: '分享码符文池位图含未知符文' };
          }
          list.push(ALL_RUNE_IDS[i]!);
        }
      }
      out.unlockedRunes = list;
    }
  } else if (mask & OPT_UR_LIST) {
    const list = readBinaryRuneList(r, ALL_RUNE_IDS.length, false, false);
    if (!list) return { ok: false, error: '分享码解锁符文列表无效' };
    if (ver === RL2_VERSION_EXT && isStrictlyIncreasingIndices(encodeRuneList(list))) {
      return { ok: false, error: '分享码解锁符文列表非规范编码' };
    }
    out.unlockedRunes = list;
  }
  if (mask & OPT_STARTER_HEROES) {
    const list = readBinaryHeroList(r, ALL_HERO_IDS.length, false, false);
    if (!list) return { ok: false, error: '分享码初始英雄列表无效' };
    out.starterHeroes = list;
  }
  if (mask & OPT_STARTER_RUNES) {
    const list = readBinaryRuneList(r, ALL_RUNE_IDS.length, false, false);
    if (!list) return { ok: false, error: '分享码初始符文列表无效' };
    out.starterRunes = list;
  }
  if (mask & OPT_FEATURED_HEROES) {
    const list = readBinaryHeroList(r, MAX_FEATURED_HEROES, true, true);
    if (!list) return { ok: false, error: '分享码置顶英雄列表无效' };
    out.featuredHeroes = list;
  }
  if (mask & OPT_FEATURED_RUNES) {
    const list = readBinaryRuneList(r, MAX_FEATURED_RUNES, true, true);
    if (!list) return { ok: false, error: '分享码置顶符文列表无效' };
    out.featuredRunes = list;
  }
  if (mask & OPT_BONUS_TAGS) {
    const len = r.readByte();
    if (len === null || len > ALL_TAGS.length) {
      return { ok: false, error: '分享码羁绊加层数量无效' };
    }
    const clean: Partial<Record<Tag, number>> = {};
    const seen = new Set<number>();
    for (let i = 0; i < len; i++) {
      const tagIdx = r.readByte();
      const count = r.readByte();
      if (
        tagIdx === null ||
        count === null ||
        tagIdx >= ALL_TAGS.length ||
        count > 20 ||
        seen.has(tagIdx)
      ) {
        return { ok: false, error: '分享码羁绊加层含非法值' };
      }
      seen.add(tagIdx);
      clean[ALL_TAGS[tagIdx]!] = count;
    }
    out.bonusTagCounts = clean;
  }
  if (mask & OPT_WEEKLY_MUTATORS) {
    const wmBits = ver === RL2_VERSION_EXT ? r.readVarint() : r.readByte();
    const validBits = Math.min(
      ALL_WEEKLY_MUTATOR_IDS.length,
      ver === RL2_VERSION_EXT ? RL2_WIRE_LIMITS.maxWeeklyMutators : 8,
    );
    const maxMask = validBits >= 30 ? 0x3fffffff : (1 << validBits) - 1;
    if (wmBits === null || wmBits === 0 || (wmBits & ~maxMask) !== 0) {
      return { ok: false, error: '分享码每周规则位图损坏或含未知规则' };
    }
    const list: WeeklyMutatorId[] = [];
    for (let i = 0; i < validBits; i++) {
      if ((wmBits & (1 << i)) !== 0) list.push(ALL_WEEKLY_MUTATOR_IDS[i]!);
    }
    out.weeklyMutators = list;
  }
  if (mask & OPT_PUZZLE_ID) {
    const idx = r.readByte();
    if (idx === null || idx >= ALL_PUZZLE_IDS.length) {
      return { ok: false, error: '分享码包含无效残局编号' };
    }
    out.puzzleId = ALL_PUZZLE_IDS[idx]! as PuzzleTrialId;
  }

  const opts = out as RunelineSimOptions;
  const subsetCheck = validateFeaturedPoolSubsets(opts);
  if (!subsetCheck.ok) return subsetCheck;

  return { ok: true, options: opts };
}

function writeBinaryCommand(w: BinaryWriter, dt: number, cmd: SimCommand): void {
  w.writeVarint(dt);
  switch (cmd.type) {
    case 'pick_draft_hero': {
      if (!hasOwn(HERO_INDEX_MAP, cmd.heroId)) throw new RangeError(`Unknown hero: ${cmd.heroId}`);
      const idx = HERO_INDEX_MAP[cmd.heroId]!;
      if (idx < 15) {
        w.writeByte((CmdOp.PickDraftHero << 4) | idx);
      } else {
        w.writeByte((CmdOp.PickDraftHero << 4) | 0x0f);
        w.writeVarint(idx);
      }
      return;
    }
    case 'start_wave':
      w.writeByte(CmdOp.StartWave << 4);
      return;
    case 'swap_slot':
      if (!isBoundedInt(cmd.fromSlot, 0, MAX_SLOTS - 1) || !isBoundedInt(cmd.toSlot, 0, MAX_SLOTS - 1)) {
        throw new RangeError(`Invalid swap_slot args: ${cmd.fromSlot}->${cmd.toSlot}`);
      }
      w.writeByte((CmdOp.SwapSlot << 4) | cmd.fromSlot);
      w.writeByte(cmd.toSlot);
      return;
    case 'deploy_bench':
      if (
        !isBoundedInt(cmd.benchIndex, 0, MAX_BENCH_INDEX) ||
        !isBoundedInt(cmd.slotIndex, 0, MAX_SLOTS - 1)
      ) {
        throw new RangeError(`Invalid deploy_bench args: ${cmd.benchIndex}->${cmd.slotIndex}`);
      }
      w.writeByte((CmdOp.DeployBench << 4) | cmd.slotIndex);
      w.writeByte(cmd.benchIndex);
      return;
    case 'move_to_bench':
      if (!isBoundedInt(cmd.slotIndex, 0, MAX_SLOTS - 1)) {
        throw new RangeError(`Invalid move_to_bench slotIndex: ${cmd.slotIndex}`);
      }
      w.writeByte((CmdOp.MoveToBench << 4) | cmd.slotIndex);
      return;
    case 'recruit_hero': {
      if (!hasOwn(HERO_INDEX_MAP, cmd.heroId)) throw new RangeError(`Unknown hero: ${cmd.heroId}`);
      const idx = HERO_INDEX_MAP[cmd.heroId]!;
      if (idx < 15) {
        w.writeByte((CmdOp.RecruitHero << 4) | idx);
      } else {
        w.writeByte((CmdOp.RecruitHero << 4) | 0x0f);
        w.writeVarint(idx);
      }
      return;
    }
    case 'pick_reward':
      if (!isBoundedInt(cmd.choiceIndex, 0, MAX_CHOICE_INDEX)) {
        throw new RangeError(`Invalid pick_reward choiceIndex: ${cmd.choiceIndex}`);
      }
      w.writeByte((CmdOp.PickReward << 4) | cmd.choiceIndex);
      return;
    case 'reroll_reward':
      w.writeByte(CmdOp.RerollReward << 4);
      return;
    case 'skip_reward':
      w.writeByte(CmdOp.SkipReward << 4);
      return;
    case 'enter_endless':
      w.writeByte(CmdOp.EnterEndless << 4);
      return;
    case 'cast_ult':
      if (!isBoundedInt(cmd.slotIndex, 0, MAX_SLOTS - 1)) {
        throw new RangeError(`Invalid cast_ult slotIndex: ${cmd.slotIndex}`);
      }
      w.writeByte((CmdOp.CastUlt << 4) | cmd.slotIndex);
      return;
  }
}

function readBinaryCommand(
  r: BinaryReader,
  ver: typeof RL2_VERSION_LEGACY | typeof RL2_VERSION_EXT,
): { dt: number; command: SimCommand } | null {
  const dt = r.readVarint();
  if (dt === null || dt > MAX_DECODED_TICKS) return null;
  const opArg = r.readByte();
  if (opArg === null) return null;
  const op = opArg >> 4;
  const arg = opArg & 0x0f;
  switch (op) {
    case CmdOp.PickDraftHero: {
      let heroIdx = arg;
      if (ver === RL2_VERSION_EXT && arg === 0x0f) {
        const ext = r.readVarint();
        if (ext === null || ext < 15 || ext >= ALL_HERO_IDS.length) return null;
        heroIdx = ext;
      }
      return heroIdx < ALL_HERO_IDS.length
        ? { dt, command: { type: 'pick_draft_hero', heroId: ALL_HERO_IDS[heroIdx]! } }
        : null;
    }
    case CmdOp.StartWave:
      return arg === 0 ? { dt, command: { type: 'start_wave' } } : null;
    case CmdOp.SwapSlot: {
      if (arg >= MAX_SLOTS) return null;
      const toSlot = r.readByte();
      if (toSlot === null || toSlot >= MAX_SLOTS) return null;
      return { dt, command: { type: 'swap_slot', fromSlot: arg, toSlot } };
    }
    case CmdOp.DeployBench: {
      if (arg >= MAX_SLOTS) return null;
      const benchIndex = r.readByte();
      if (benchIndex === null || benchIndex > MAX_BENCH_INDEX) return null;
      return { dt, command: { type: 'deploy_bench', benchIndex, slotIndex: arg } };
    }
    case CmdOp.MoveToBench:
      return arg < MAX_SLOTS ? { dt, command: { type: 'move_to_bench', slotIndex: arg } } : null;
    case CmdOp.RecruitHero: {
      let heroIdx = arg;
      if (ver === RL2_VERSION_EXT && arg === 0x0f) {
        const ext = r.readVarint();
        if (ext === null || ext < 15 || ext >= ALL_HERO_IDS.length) return null;
        heroIdx = ext;
      }
      return heroIdx < ALL_HERO_IDS.length
        ? { dt, command: { type: 'recruit_hero', heroId: ALL_HERO_IDS[heroIdx]! } }
        : null;
    }
    case CmdOp.PickReward:
      return arg <= MAX_CHOICE_INDEX
        ? { dt, command: { type: 'pick_reward', choiceIndex: arg } }
        : null;
    case CmdOp.RerollReward:
      return arg === 0 ? { dt, command: { type: 'reroll_reward' } } : null;
    case CmdOp.SkipReward:
      return arg === 0 ? { dt, command: { type: 'skip_reward' } } : null;
    case CmdOp.EnterEndless:
      return arg === 0 ? { dt, command: { type: 'enter_endless' } } : null;
    case CmdOp.CastUlt:
      return arg < MAX_SLOTS ? { dt, command: { type: 'cast_ult', slotIndex: arg } } : null;
    default:
      return null;
  }
}

/**
 * Encodes a deterministic SimReplay + stateHash into an ultra-compact binary bit-packed `RL2-...` share code.
 * Packs `(opcode 4-bit | arg 4-bit)` + LEB128 delta-ticks + raw 4-byte hash + hero/rune bitmasks
 * (~75% smaller than `RL1-` JSON and ~95% smaller than raw replay JSON).
 */
export function encodeReplayShareCode(
  replay: SimReplay,
  stateHash: string,
  balanceVersion?: number,
): string {
  const cleanHash = typeof stateHash === 'string' ? stateHash.trim() : '';
  if (cleanHash.length === 0 || cleanHash.length > 64) {
    throw new RangeError('stateHash must be a non-empty string (<= 64 chars)');
  }
  const innerBv = replay.options?.balanceVersion;
  if (innerBv !== undefined && !isValidBalanceVersion(innerBv)) {
    throw new RangeError(`Invalid replay options.balanceVersion: ${String(innerBv)}`);
  }
  if (balanceVersion !== undefined && !isValidBalanceVersion(balanceVersion)) {
    throw new RangeError(`Invalid replay balanceVersion: ${String(balanceVersion)}`);
  }
  if (balanceVersion !== undefined && innerBv !== undefined && balanceVersion !== innerBv) {
    throw new RangeError(
      `Conflicting replay balanceVersion (${balanceVersion}) vs options.balanceVersion (${innerBv})`,
    );
  }
  const effectiveBalanceVersion = balanceVersion ?? innerBv ?? CURRENT_BALANCE_VERSION;
  if (typeof replay.seed !== 'number' || !Number.isFinite(replay.seed)) {
    throw new RangeError(`Invalid replay seed: ${String(replay.seed)}`);
  }
  if (!isBoundedInt(replay.totalTicks, 0, MAX_DECODED_TICKS)) {
    throw new RangeError(`Invalid replay totalTicks: ${String(replay.totalTicks)}`);
  }
  if (!Array.isArray(replay.commands) || replay.commands.length > MAX_DECODED_COMMANDS) {
    throw new RangeError('Invalid or oversized replay commands list');
  }

  const ordered = [...replay.commands].sort((a, b) => a.tick - b.tick);
  const hashIsU32 = HEX_8_PATTERN.test(cleanHash);
  const seedIsU32 = Number.isInteger(replay.seed) && replay.seed >= 0 && replay.seed <= 0xffffffff;
  const hasOpts = hasDefinedOptions(replay.options);

  let flags = RL2_VERSION_EXT | RL2_FLAG_HAS_BALANCE_VER;
  if (hashIsU32) flags |= RL2_FLAG_HASH_U32;
  if (seedIsU32) flags |= RL2_FLAG_SEED_U32;
  if (hasOpts) flags |= RL2_FLAG_HAS_OPTS;

  const w = new BinaryWriter();
  w.writeByte(flags);
  w.writeVarint(effectiveBalanceVersion);

  if (hashIsU32) {
    for (let i = 0; i < 8; i += 2) {
      w.writeByte(parseInt(cleanHash.slice(i, i + 2), 16));
    }
  } else {
    const hashBytes = new TextEncoder().encode(cleanHash);
    if (hashBytes.length > 64) {
      throw new RangeError('stateHash UTF-8 byte length exceeds 64');
    }
    w.writeVarint(hashBytes.length);
    w.writeBytes(hashBytes);
  }

  if (seedIsU32) {
    w.writeVarint(replay.seed);
  } else {
    w.writeFloat64(replay.seed);
  }

  w.writeVarint(replay.totalTicks);
  if (hasOpts && replay.options) {
    writeBinaryOptions(w, replay.options);
  }

  w.writeVarint(ordered.length);
  let prevTick = 0;
  for (let i = 0; i < ordered.length; i++) {
    const entry = ordered[i]!;
    if (!Number.isInteger(entry.tick) || entry.tick < prevTick || entry.tick > replay.totalTicks) {
      throw new RangeError(`Invalid command tick in replay: ${entry.tick}`);
    }
    const dt = entry.tick - prevTick;
    prevTick = entry.tick;
    writeBinaryCommand(w, dt, entry.command);
  }

  return `${SHARE_CODE_PREFIX}${bytesToBase64Url(w.toUint8Array())}`;
}

function decodeReplayShareCodeV2(bytes: Uint8Array): DecodeReplayShareResult {
  const r = new BinaryReader(bytes);
  const flags = r.readByte();
  if (flags === null) return { ok: false, error: '分享码头部不完整' };
  const rawVer = flags & RL2_FLAG_VER_MASK;
  if ((rawVer !== RL2_VERSION_LEGACY && rawVer !== RL2_VERSION_EXT) || (flags & RL2_FLAG_RESERVED) !== 0) {
    return { ok: false, error: '分享码版本号或标志位不受支持' };
  }
  const ver: typeof RL2_VERSION_LEGACY | typeof RL2_VERSION_EXT = rawVer;
  const hasBalanceVer = (flags & RL2_FLAG_HAS_BALANCE_VER) !== 0;
  if (ver === RL2_VERSION_LEGACY && hasBalanceVer) {
    return { ok: false, error: '分享码版本号或标志位不受支持' };
  }
  let balanceVersion = LEGACY_BALANCE_VERSION;
  if (hasBalanceVer) {
    const rawBv = r.readVarint();
    if (rawBv === null || !isValidBalanceVersion(rawBv)) {
      return { ok: false, error: '分享码平衡版本号无效' };
    }
    balanceVersion = rawBv;
  }

  let stateHash: string;
  if (flags & RL2_FLAG_HASH_U32) {
    const hb = r.readBytes(4);
    if (!hb) return { ok: false, error: '分享码校验摘要被截断' };
    stateHash = Array.from(hb, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    const hLen = r.readVarint();
    if (hLen === null || hLen < 1 || hLen > 64) {
      return { ok: false, error: '分享码校验摘要长度无效' };
    }
    const hb = r.readBytes(hLen);
    if (!hb) return { ok: false, error: '分享码校验摘要被截断' };
    let rawHash: string;
    try {
      rawHash = new TextDecoder('utf-8', { fatal: true }).decode(hb);
    } catch {
      return { ok: false, error: '分享码校验摘要编码损坏' };
    }
    stateHash = rawHash.trim();
    if (!stateHash) return { ok: false, error: '分享码缺少有效 stateHash 校验摘要' };
    if (ver === RL2_VERSION_EXT && (rawHash !== stateHash || HEX_8_PATTERN.test(stateHash))) {
      return { ok: false, error: '分享码校验摘要非规范编码' };
    }
  }

  const seedIsU32Flag = (flags & RL2_FLAG_SEED_U32) !== 0;
  const seed = seedIsU32Flag ? r.readVarint() : r.readFloat64();
  if (seed === null) return { ok: false, error: '分享码种子字段损坏' };
  if (
    ver === RL2_VERSION_EXT &&
    !seedIsU32Flag &&
    (Object.is(seed, -0) || (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff))
  ) {
    return { ok: false, error: '分享码种子字段非规范编码' };
  }

  const totalTicks = r.readVarint();
  if (totalTicks === null || totalTicks > MAX_DECODED_TICKS) {
    return { ok: false, error: '分享码总帧数无效或超限' };
  }

  let options: RunelineSimOptions | undefined;
  if (flags & RL2_FLAG_HAS_OPTS) {
    const optRes = readBinaryOptions(r, ver);
    if (!optRes.ok) return optRes;
    options = optRes.options;
  }

  const cmdCount = r.readVarint();
  if (cmdCount === null || cmdCount > MAX_DECODED_COMMANDS) {
    return { ok: false, error: '分享码指令数量无效或超限' };
  }

  const commands: RecordedCommand[] = [];
  let accTick = 0;
  for (let i = 0; i < cmdCount; i++) {
    const decoded = readBinaryCommand(r, ver);
    if (!decoded) {
      return { ok: false, error: `分享码第 ${i + 1} 条操作指令损坏或截断` };
    }
    accTick += decoded.dt;
    if (accTick > totalTicks) {
      return { ok: false, error: `分享码第 ${i + 1} 条指令时间戳超出总帧数` };
    }
    commands.push({ tick: accTick, command: decoded.command });
  }

  if (!r.isAtEnd()) {
    return { ok: false, error: '分享码末尾含多余字节（可能粘贴混入了其他字符）' };
  }

  const replay: SimReplay = {
    seed,
    totalTicks,
    commands,
    ...(options ? { options } : {}),
  };

  return {
    ok: true,
    format: 'share_code',
    bundle: {
      version: 1,
      balanceVersion,
      stateHash,
      replay,
    },
  };
}

function decodeReplayShareCodeV1(bytes: Uint8Array): DecodeReplayShareResult {
  let parsed: unknown;
  try {
    const jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(jsonStr);
  } catch {
    return { ok: false, error: '分享码解码失败（数据已损坏或被截断）' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '分享码载荷格式无效' };
  }
  const p = parsed as Partial<CompactSharePayload>;
  if (p.v !== 1) {
    return { ok: false, error: `不支持的分享码版本（v=${String(p.v)}）` };
  }
  if (typeof p.h !== 'string' || p.h.trim().length === 0 || p.h.length > 64) {
    return { ok: false, error: '分享码缺少有效 stateHash 校验摘要' };
  }
  if (typeof p.s !== 'number' || !Number.isFinite(p.s)) {
    return { ok: false, error: '分享码种子字段无效' };
  }
  if (!isBoundedInt(p.t, 0, MAX_DECODED_TICKS)) {
    return { ok: false, error: '分享码总帧数无效或超限' };
  }
  if (!Array.isArray(p.c) || p.c.length > MAX_DECODED_COMMANDS) {
    return { ok: false, error: '分享码指令列表无效或超限' };
  }
  const optRes = decodeCompactOptions(p.o);
  if (!optRes.ok) return optRes;

  const commands: RecordedCommand[] = [];
  let accTick = 0;
  for (let i = 0; i < p.c.length; i++) {
    const decoded = decodeCommandTuple(p.c[i]);
    if (!decoded) {
      return { ok: false, error: `分享码第 ${i + 1} 条操作指令损坏` };
    }
    accTick += decoded.dt;
    if (accTick > p.t) {
      return { ok: false, error: `分享码第 ${i + 1} 条指令时间戳超出总帧数` };
    }
    commands.push({ tick: accTick, command: decoded.command });
  }

  const replay: SimReplay = {
    seed: p.s,
    totalTicks: p.t,
    commands,
    ...(optRes.options ? { options: optRes.options } : {}),
  };

  return {
    ok: true,
    format: 'share_code',
    bundle: {
      version: 1,
      balanceVersion: LEGACY_BALANCE_VERSION,
      stateHash: p.h.trim(),
      replay,
    },
  };
}

export function decodeReplayShareCode(rawCode: string): DecodeReplayShareResult {
  if (rawCode.length > MAX_SHARE_CODE_CHARS * 2) {
    return { ok: false, error: '分享码长度超出安全上限' };
  }
  // Strip whitespace/newlines so chat-wrapped share codes paste cleanly
  const compact = rawCode.replace(/\s+/g, '');
  const isV2 = compact.startsWith(SHARE_CODE_PREFIX);
  const isV1 = !isV2 && compact.startsWith(LEGACY_SHARE_CODE_PREFIX);
  if (!isV2 && !isV1) {
    return { ok: false, error: `分享码须以 ${SHARE_CODE_PREFIX} 或 ${LEGACY_SHARE_CODE_PREFIX} 开头` };
  }
  if (compact.length > MAX_SHARE_CODE_CHARS) {
    return { ok: false, error: '分享码长度超出安全上限' };
  }
  const prefixLen = isV2 ? SHARE_CODE_PREFIX.length : LEGACY_SHARE_CODE_PREFIX.length;
  const body = compact.slice(prefixLen);
  if (body.length < 8) {
    return { ok: false, error: '分享码内容不完整' };
  }
  const bytes = base64UrlToBytes(body);
  if (!bytes) {
    return { ok: false, error: '分享码编码损坏（含非法 Base64 字符）' };
  }
  return isV2 ? decodeReplayShareCodeV2(bytes) : decodeReplayShareCodeV1(bytes);
}

/**
 * Universal replay share parser accepting compact `RL2-...` binary share codes,
 * legacy `RL1-...` share codes, and `{"version":1,"stateHash":"...","replay":{...}}` JSON bundles.
 * All paths enforce identical structural, bounds, and prototype-pollution sanitization
 * so any returned `{ ok: true }` bundle is guaranteed safe for `new ReplayPlayer(...)`.
 */
export function decodeReplayShareInput(rawInput: string): DecodeReplayShareResult {
  if (rawInput.length > MAX_SHARE_CODE_CHARS * 4) {
    return { ok: false, error: '回放内容体积超出安全上限' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴 RL2-... / RL1-... 回放分享码或回放 JSON' };
  }
  if (isReplayShareCode(trimmed)) {
    return decodeReplayShareCode(trimmed);
  }
  try {
    const parsed = JSON.parse(trimmed) as Partial<ReplayBundle>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '回放内容不是有效 JSON 对象' };
    }
    if (!parsed.replay || typeof parsed.replay !== 'object' || Array.isArray(parsed.replay)) {
      return { ok: false, error: '回放 JSON 缺少有效 replay 字段' };
    }
    if (
      parsed.balanceVersion !== undefined &&
      !isValidBalanceVersion(parsed.balanceVersion)
    ) {
      return { ok: false, error: '回放 JSON 平衡版本号无效' };
    }
    if (
      typeof parsed.stateHash !== 'string' ||
      parsed.stateHash.trim().length === 0 ||
      parsed.stateHash.length > 64
    ) {
      return { ok: false, error: '回放 JSON 缺少有效 stateHash 校验摘要' };
    }
    const rep = parsed.replay as Partial<SimReplay>;
    if (typeof rep.seed !== 'number' || !Number.isFinite(rep.seed)) {
      return { ok: false, error: '回放 JSON 种子字段无效' };
    }
    if (!isBoundedInt(rep.totalTicks, 0, MAX_DECODED_TICKS)) {
      return { ok: false, error: '回放 JSON 总帧数无效或超限' };
    }
    if (!Array.isArray(rep.commands) || rep.commands.length > MAX_DECODED_COMMANDS) {
      return { ok: false, error: '回放 JSON 指令数组无效或超限' };
    }
    const optRes = sanitizeReplayOptions(rep.options);
    if (!optRes.ok) return optRes;
    if (
      parsed.balanceVersion !== undefined &&
      optRes.options?.balanceVersion !== undefined &&
      parsed.balanceVersion !== optRes.options.balanceVersion
    ) {
      return { ok: false, error: '回放包与 options 中的平衡版本号不一致' };
    }
    const balanceVersion =
      parsed.balanceVersion ?? optRes.options?.balanceVersion ?? LEGACY_BALANCE_VERSION;

    const cleanCommands: RecordedCommand[] = [];
    for (let i = 0; i < rep.commands.length; i++) {
      const entry = rep.commands[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return { ok: false, error: `第 ${i + 1} 条回放指令格式无效` };
      }
      if (!isBoundedInt(entry.tick, 0, rep.totalTicks)) {
        return { ok: false, error: `第 ${i + 1} 条回放指令时间戳无效` };
      }
      const cmd = sanitizeJsonCommand(entry.command);
      if (!cmd) {
        return { ok: false, error: `第 ${i + 1} 条回放指令含非法操作或参数` };
      }
      cleanCommands.push({ tick: entry.tick, command: cmd });
    }

    const sanitizedReplay: SimReplay = {
      seed: rep.seed,
      totalTicks: rep.totalTicks,
      commands: cleanCommands,
      ...(optRes.options ? { options: optRes.options } : {}),
    };

    return {
      ok: true,
      format: 'json',
      bundle: {
        version: 1,
        balanceVersion,
        stateHash: parsed.stateHash.trim(),
        replay: sanitizedReplay,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `JSON 解析失败：${err.message}` : 'JSON 解析失败',
    };
  }
}
