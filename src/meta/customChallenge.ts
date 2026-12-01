import {
  ALL_DIFFICULTY_IDS,
  ALL_MAP_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_MAP_ID,
  isValidDifficultyId,
  isValidMapId,
  normalizeWeeklyMutators,
  type DifficultyId,
  type MapId,
  type WeeklyMutatorId,
} from '../sim';

export const CUSTOM_CODE_PREFIX = 'RLC-';
export const MAX_CUSTOM_MUTATORS = 3;
export const MIN_CUSTOM_SEED = 1;
export const MAX_CUSTOM_SEED = 999_999_999;

export interface CustomChallengeConfig {
  readonly seed: number;
  readonly mapId: MapId;
  readonly difficulty: DifficultyId;
  readonly mutators: readonly WeeklyMutatorId[];
}

export type DecodeCustomChallengeResult =
  | { readonly ok: true; readonly config: CustomChallengeConfig }
  | { readonly ok: false; readonly error: string };

export function defaultCustomChallengeConfig(seed = 20261201): CustomChallengeConfig {
  return {
    seed: sanitizeCustomSeed(seed),
    mapId: DEFAULT_MAP_ID,
    difficulty: DEFAULT_DIFFICULTY_ID,
    mutators: [],
  };
}

export function sanitizeCustomSeed(value: unknown, fallback = 20261201): number {
  if (typeof value === 'string' && value.trim().length === 0) return fallback;
  const num = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.floor(Math.abs(num));
  if (rounded < MIN_CUSTOM_SEED) return MIN_CUSTOM_SEED;
  if (rounded > MAX_CUSTOM_SEED) return (rounded % MAX_CUSTOM_SEED) || 1;
  return rounded;
}

export function normalizeCustomChallengeConfig(
  cfg: Partial<CustomChallengeConfig>,
): CustomChallengeConfig {
  const seed = sanitizeCustomSeed(cfg.seed);
  const mapId: MapId = isValidMapId(cfg.mapId) ? cfg.mapId : DEFAULT_MAP_ID;
  const difficulty: DifficultyId = isValidDifficultyId(cfg.difficulty)
    ? cfg.difficulty
    : DEFAULT_DIFFICULTY_ID;
  const mutators = normalizeWeeklyMutators(cfg.mutators).slice(0, MAX_CUSTOM_MUTATORS);
  return { seed, mapId, difficulty, mutators };
}

function computeCustomChecksum4(
  mapIdx: number,
  diffIdx: number,
  mutMask: number,
  seed: number,
): number {
  let h = 0x811c9dc5;
  h = Math.imul(h ^ (mapIdx & 0xff), 0x01000193);
  h = Math.imul(h ^ (diffIdx & 0xff), 0x01000193);
  h = Math.imul(h ^ (mutMask & 0xff), 0x01000193);
  h = Math.imul(h ^ (seed >>> 0), 0x01000193);
  return ((h >>> 0) ^ (h >>> 12) ^ (h >>> 24)) & 0x0f;
}

function computeCustomChecksum6(
  mapIdx: number,
  diffIdx: number,
  mutMask: number,
  seed: number,
): number {
  let h = 0x811c9dc5;
  h = Math.imul(h ^ 2, 0x01000193);
  h = Math.imul(h ^ (mapIdx & 0xff), 0x01000193);
  h = Math.imul(h ^ (diffIdx & 0xff), 0x01000193);
  h = Math.imul(h ^ (mutMask >>> 0), 0x01000193);
  h = Math.imul(h ^ (seed >>> 0), 0x01000193);
  return ((h >>> 0) ^ (h >>> 11) ^ (h >>> 22)) & 0x3f;
}

export const RLC_WIRE_LIMITS = {
  maxMaps: 8,
  maxDifficulties: 8,
  maxMutators: 30,
} as const;

/**
 * Encodes a custom puzzle (seed + map + ascension + 0..3 mutators) into a short
 * code with embedded checksum:
 * - Legacy 2-part `RLC-<flagsBase36>-<seedBase36>` (12-16 chars) when map<=3, diff<=3 & mutators fit in bits 0..5
 * - Extended 3-part `RLC-<metaBase36>-<mutBase36>-<seedBase36>` when using mutator idx >= 6, map >= 4, or diff >= 4
 */
export function encodeCustomChallengeCode(
  config: CustomChallengeConfig,
  forceExtended = false,
): string {
  const norm = normalizeCustomChallengeConfig(config);
  const mapIdx = ALL_MAP_IDS.indexOf(norm.mapId);
  const diffIdx = ALL_DIFFICULTY_IDS.indexOf(norm.difficulty);
  if (
    mapIdx < 0 ||
    mapIdx >= RLC_WIRE_LIMITS.maxMaps ||
    diffIdx < 0 ||
    diffIdx >= RLC_WIRE_LIMITS.maxDifficulties ||
    ALL_WEEKLY_MUTATOR_IDS.length > RLC_WIRE_LIMITS.maxMutators
  ) {
    throw new RangeError('Custom challenge config exceeds RLC wire bit width');
  }
  let mutMask = 0;
  for (let i = 0; i < norm.mutators.length; i++) {
    const idx = ALL_WEEKLY_MUTATOR_IDS.indexOf(norm.mutators[i]!);
    if (idx >= 0) mutMask |= 1 << idx;
  }
  const seedPart = norm.seed.toString(36).toUpperCase();
  if (!forceExtended && mapIdx <= 3 && diffIdx <= 3 && (mutMask & ~0x3f) === 0) {
    const chk = computeCustomChecksum4(mapIdx, diffIdx, mutMask, norm.seed);
    const packed = (chk << 10) | (mutMask << 4) | (diffIdx << 2) | mapIdx;
    const flagsPart = packed.toString(36).toUpperCase();
    return `${CUSTOM_CODE_PREFIX}${flagsPart}-${seedPart}`;
  }
  const chk6 = computeCustomChecksum6(mapIdx, diffIdx, mutMask, norm.seed);
  const metaPacked = (chk6 << 6) | (diffIdx << 3) | mapIdx;
  const metaPart = metaPacked.toString(36).toUpperCase();
  const mutPart = (mutMask >>> 0).toString(36).toUpperCase();
  return `${CUSTOM_CODE_PREFIX}${metaPart}-${mutPart}-${seedPart}`;
}

const STRICT_BASE36_PATTERN = /^[0-9A-Z]+$/;

export function decodeCustomChallengeCode(raw: string): DecodeCustomChallengeResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: '题面码格式无效' };
  }
  const clean = raw.trim().toUpperCase();
  if (!clean.startsWith(CUSTOM_CODE_PREFIX)) {
    return { ok: false, error: '奇局题面码须以 RLC- 开头' };
  }
  const parts = clean.slice(CUSTOM_CODE_PREFIX.length).split('-');
  if (parts.length !== 2 && parts.length !== 3) {
    return { ok: false, error: '奇局题面码分段格式错误（应为 RLC-XXX-XXXXX 或 RLC-XXX-XX-XXXXX）' };
  }

  let mapIdx: number;
  let diffIdx: number;
  let mutMask: number;
  let seed: number;
  let maxMutBits: number;

  if (parts.length === 2) {
    const [flagsStr, seedStr] = parts as [string, string];
    if (
      !flagsStr ||
      !seedStr ||
      flagsStr.length > 5 ||
      seedStr.length > 8 ||
      !STRICT_BASE36_PATTERN.test(flagsStr) ||
      !STRICT_BASE36_PATTERN.test(seedStr)
    ) {
      return { ok: false, error: '奇局题面码含非法字符或长度异常' };
    }

    const packed = Number.parseInt(flagsStr, 36);
    seed = Number.parseInt(seedStr, 36);
    if (
      !Number.isInteger(packed) ||
      packed < 0 ||
      packed > 0x3fff ||
      !Number.isInteger(seed) ||
      seed < MIN_CUSTOM_SEED ||
      seed > MAX_CUSTOM_SEED
    ) {
      return { ok: false, error: '奇局题面码数值超出范围' };
    }
    if (
      flagsStr !== packed.toString(36).toUpperCase() ||
      seedStr !== seed.toString(36).toUpperCase()
    ) {
      return { ok: false, error: '奇局题面码含非规范前导零' };
    }

    mapIdx = packed & 0x03;
    diffIdx = (packed >>> 2) & 0x03;
    mutMask = (packed >>> 4) & 0x3f;
    const chk = (packed >>> 10) & 0x0f;
    const expectedChk = computeCustomChecksum4(mapIdx, diffIdx, mutMask, seed);
    if (chk !== expectedChk) {
      return { ok: false, error: '奇局题面码校验未通过（可能拼写有误）' };
    }
    maxMutBits = Math.min(6, ALL_WEEKLY_MUTATOR_IDS.length);
  } else {
    const [metaStr, mutStr, seedStr] = parts as [string, string, string];
    if (
      !metaStr ||
      !mutStr ||
      !seedStr ||
      metaStr.length > 4 ||
      mutStr.length > 7 ||
      seedStr.length > 8 ||
      !STRICT_BASE36_PATTERN.test(metaStr) ||
      !STRICT_BASE36_PATTERN.test(mutStr) ||
      !STRICT_BASE36_PATTERN.test(seedStr)
    ) {
      return { ok: false, error: '奇局题面码含非法字符或长度异常' };
    }

    const metaPacked = Number.parseInt(metaStr, 36);
    mutMask = Number.parseInt(mutStr, 36);
    seed = Number.parseInt(seedStr, 36);
    if (
      !Number.isInteger(metaPacked) ||
      metaPacked < 0 ||
      metaPacked > 0xfff ||
      !Number.isInteger(mutMask) ||
      mutMask < 0 ||
      mutMask > 0x3fffffff ||
      !Number.isInteger(seed) ||
      seed < MIN_CUSTOM_SEED ||
      seed > MAX_CUSTOM_SEED
    ) {
      return { ok: false, error: '奇局题面码数值超出范围' };
    }
    if (
      metaStr !== metaPacked.toString(36).toUpperCase() ||
      mutStr !== (mutMask >>> 0).toString(36).toUpperCase() ||
      seedStr !== seed.toString(36).toUpperCase()
    ) {
      return { ok: false, error: '奇局题面码含非规范前导零' };
    }

    mapIdx = metaPacked & 0x07;
    diffIdx = (metaPacked >>> 3) & 0x07;
    const chk6 = (metaPacked >>> 6) & 0x3f;
    const expectedChk6 = computeCustomChecksum6(mapIdx, diffIdx, mutMask, seed);
    if (chk6 !== expectedChk6) {
      return { ok: false, error: '奇局题面码校验未通过（可能拼写有误）' };
    }
    maxMutBits = Math.min(RLC_WIRE_LIMITS.maxMutators, ALL_WEEKLY_MUTATOR_IDS.length);
  }

  if (mapIdx >= ALL_MAP_IDS.length) {
    return { ok: false, error: '奇局题面码包含无效山道编号' };
  }
  if (diffIdx >= ALL_DIFFICULTY_IDS.length) {
    return { ok: false, error: '奇局题面码包含无效飞升层级' };
  }
  const validMutMask = maxMutBits >= 30 ? 0x3fffffff : (1 << maxMutBits) - 1;
  if ((mutMask & ~validMutMask) !== 0) {
    return { ok: false, error: '奇局题面码包含未知特殊规则' };
  }

  const mutators: WeeklyMutatorId[] = [];
  for (let i = 0; i < maxMutBits; i++) {
    if ((mutMask & (1 << i)) !== 0) {
      mutators.push(ALL_WEEKLY_MUTATOR_IDS[i]!);
    }
  }
  if (mutators.length > MAX_CUSTOM_MUTATORS) {
    return { ok: false, error: `奇局最多同时启用 ${MAX_CUSTOM_MUTATORS} 条特殊规则` };
  }

  return {
    ok: true,
    config: {
      seed,
      mapId: ALL_MAP_IDS[mapIdx]!,
      difficulty: ALL_DIFFICULTY_IDS[diffIdx]!,
      mutators,
    },
  };
}
