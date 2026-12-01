import {
  ALL_DIFFICULTY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  ALL_TAGS,
  HERO_DEFS,
  RUNE_DEFS,
  TICK_RATE,
  isValidDifficultyId,
  isValidMapId,
  type DifficultyId,
  type HeroId,
  type MapId,
  type RecordedCommand,
  type RuneId,
  type RunelineSimOptions,
  type SimCommand,
  type SimReplay,
  type Tag,
  type WaveSetId,
} from '../sim';
import type { ReplayBundle } from './storage';

export const SHARE_CODE_PREFIX = 'RL1-';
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
const VALID_TAG_SET = new Set<string>(ALL_TAGS);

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

function isFullHeroPool(ids: readonly HeroId[]): boolean {
  if (ids.length !== ALL_HERO_IDS.length) return false;
  for (let i = 0; i < ALL_HERO_IDS.length; i++) {
    if (ids[i] !== ALL_HERO_IDS[i]) return false;
  }
  return true;
}

function isFullRunePool(ids: readonly RuneId[]): boolean {
  if (ids.length !== ALL_RUNE_IDS.length) return false;
  for (let i = 0; i < ALL_RUNE_IDS.length; i++) {
    if (ids[i] !== ALL_RUNE_IDS[i]) return false;
  }
  return true;
}

function encodeOptions(opt: RunelineSimOptions | undefined): CompactOptions | undefined {
  if (!opt) return undefined;
  const out: Record<string, unknown> = {};
  if (opt.mapId !== undefined) {
    if (!isValidMapId(opt.mapId)) throw new RangeError(`Invalid mapId: ${String(opt.mapId)}`);
    out.m = MAP_INDEX_MAP[opt.mapId];
  }
  if (opt.difficulty !== undefined) {
    if (!isValidDifficultyId(opt.difficulty)) {
      throw new RangeError(`Invalid difficulty: ${String(opt.difficulty)}`);
    }
    out.d = DIFF_INDEX_MAP[opt.difficulty];
  }
  if (opt.waveSet !== undefined) {
    if (!hasOwn(WAVE_SET_INDEX_MAP, opt.waveSet)) {
      throw new RangeError(`Invalid waveSet: ${String(opt.waveSet)}`);
    }
    out.w = WAVE_SET_INDEX_MAP[opt.waveSet];
  }
  if (opt.enableDraft !== undefined) out.df = opt.enableDraft ? 1 : 0;
  if (opt.enableRewards !== undefined) out.rw = opt.enableRewards ? 1 : 0;
  if (opt.startWave !== undefined) out.sw = opt.startWave;
  if (opt.unlockedHeroes !== undefined) {
    out.uh = isFullHeroPool(opt.unlockedHeroes) ? 'all' : encodeHeroList(opt.unlockedHeroes);
  }
  if (opt.unlockedRunes !== undefined) {
    out.ur = isFullRunePool(opt.unlockedRunes) ? 'all' : encodeRuneList(opt.unlockedRunes);
  }
  if (opt.starterHeroes !== undefined) out.sh = encodeHeroList(opt.starterHeroes);
  if (opt.starterRunes !== undefined) out.sr = encodeRuneList(opt.starterRunes);
  if (opt.featuredHeroes !== undefined) out.fh = encodeHeroList(opt.featuredHeroes);
  if (opt.featuredRunes !== undefined) out.fr = encodeRuneList(opt.featuredRunes);
  if (opt.bonusTagCounts !== undefined) out.bt = { ...opt.bonusTagCounts };
  return Object.keys(out).length > 0 ? (out as CompactOptions) : undefined;
}

function encodeCommandTuple(dt: number, cmd: SimCommand): number[] {
  switch (cmd.type) {
    case 'pick_draft_hero':
      if (!hasOwn(HERO_INDEX_MAP, cmd.heroId)) throw new RangeError(`Unknown hero: ${cmd.heroId}`);
      return [dt, CmdOp.PickDraftHero, HERO_INDEX_MAP[cmd.heroId]!];
    case 'start_wave':
      return [dt, CmdOp.StartWave];
    case 'swap_slot':
      return [dt, CmdOp.SwapSlot, cmd.fromSlot, cmd.toSlot];
    case 'deploy_bench':
      return [dt, CmdOp.DeployBench, cmd.benchIndex, cmd.slotIndex];
    case 'move_to_bench':
      return [dt, CmdOp.MoveToBench, cmd.slotIndex];
    case 'recruit_hero':
      if (!hasOwn(HERO_INDEX_MAP, cmd.heroId)) throw new RangeError(`Unknown hero: ${cmd.heroId}`);
      return [dt, CmdOp.RecruitHero, HERO_INDEX_MAP[cmd.heroId]!];
    case 'pick_reward':
      return [dt, CmdOp.PickReward, cmd.choiceIndex];
    case 'reroll_reward':
      return [dt, CmdOp.RerollReward];
    case 'skip_reward':
      return [dt, CmdOp.SkipReward];
    case 'enter_endless':
      return [dt, CmdOp.EnterEndless];
    case 'cast_ult':
      return [dt, CmdOp.CastUlt, cmd.slotIndex];
  }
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
      out.unlockedHeroes = [...ALL_HERO_IDS];
    } else {
      const list = decodeHeroIndexList(o.uh, ALL_HERO_IDS.length);
      if (!list) return { ok: false, error: '分享码解锁英雄列表无效' };
      out.unlockedHeroes = list;
    }
  }
  if (o.ur !== undefined) {
    if (o.ur === 'all') {
      out.unlockedRunes = [...ALL_RUNE_IDS];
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

  return {
    ok: true,
    ...(Object.keys(out).length > 0 ? { options: out as RunelineSimOptions } : {}),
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

function sanitizeJsonOptions(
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
  return {
    ok: true,
    ...(Object.keys(out).length > 0 ? { options: out as RunelineSimOptions } : {}),
  };
}

/**
 * Encodes a deterministic SimReplay + stateHash into a compact, URL-safe `RL1-...` share code.
 * Delta-encodes ticks and packs command types & hero/rune IDs into numeric indices (~70-80% smaller than raw JSON).
 */
export function encodeReplayShareCode(replay: SimReplay, stateHash: string): string {
  if (typeof stateHash !== 'string' || stateHash.trim().length === 0) {
    throw new RangeError('stateHash must be a non-empty string');
  }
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
  const compactCommands: number[][] = [];
  let prevTick = 0;
  for (let i = 0; i < ordered.length; i++) {
    const entry = ordered[i]!;
    if (!Number.isInteger(entry.tick) || entry.tick < prevTick || entry.tick > replay.totalTicks) {
      throw new RangeError(`Invalid command tick in replay: ${entry.tick}`);
    }
    const dt = entry.tick - prevTick;
    prevTick = entry.tick;
    compactCommands.push(encodeCommandTuple(dt, entry.command));
  }
  const compactOptions = encodeOptions(replay.options);
  const payload: CompactSharePayload = {
    v: 1,
    h: stateHash.trim(),
    s: replay.seed,
    t: replay.totalTicks,
    ...(compactOptions ? { o: compactOptions } : {}),
    c: compactCommands,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return `${SHARE_CODE_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeReplayShareCode(rawCode: string): DecodeReplayShareResult {
  if (rawCode.length > MAX_SHARE_CODE_CHARS * 2) {
    return { ok: false, error: '分享码长度超出安全上限' };
  }
  // Strip whitespace/newlines so chat-wrapped share codes paste cleanly
  const compact = rawCode.replace(/\s+/g, '');
  if (!compact.startsWith(SHARE_CODE_PREFIX)) {
    return { ok: false, error: `分享码须以 ${SHARE_CODE_PREFIX} 开头` };
  }
  if (compact.length > MAX_SHARE_CODE_CHARS) {
    return { ok: false, error: '分享码长度超出安全上限' };
  }
  const body = compact.slice(SHARE_CODE_PREFIX.length);
  if (body.length < 8) {
    return { ok: false, error: '分享码内容不完整' };
  }
  const bytes = base64UrlToBytes(body);
  if (!bytes) {
    return { ok: false, error: '分享码编码损坏（含非法 Base64 字符）' };
  }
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
      stateHash: p.h.trim(),
      replay,
    },
  };
}

/**
 * Universal replay share parser accepting BOTH compact `RL1-...` share codes
 * and legacy `{"version":1,"stateHash":"...","replay":{...}}` JSON bundles.
 * Both paths enforce identical structural, bounds, and prototype-pollution sanitization
 * so any returned `{ ok: true }` bundle is guaranteed safe for `new ReplayPlayer(...)`.
 */
export function decodeReplayShareInput(rawInput: string): DecodeReplayShareResult {
  if (rawInput.length > MAX_SHARE_CODE_CHARS * 4) {
    return { ok: false, error: '回放内容体积超出安全上限' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴 RL1-... 回放分享码或回放 JSON' };
  }
  if (trimmed.startsWith(SHARE_CODE_PREFIX)) {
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
    const optRes = sanitizeJsonOptions(rep.options);
    if (!optRes.ok) return optRes;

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
