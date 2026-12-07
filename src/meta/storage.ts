import {
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  ALL_TAGS,
  ALL_WEEKLY_MUTATOR_IDS,
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_MAP_ID,
  DIFFICULTY_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  SeededRng,
  WEEK_KEY_PATTERN,
  getPuzzleDef,
  getWeeklyChallengeConfig,
  getWeeklyChallengeMapIdForPoolSize,
  isValidDifficultyId,
  isValidEndlessPactId,
  isValidMapId,
  isValidPuzzleId,
  isValidWeeklyMutatorId,
  normalizeWeeklyMutators,
  type DifficultyId,
  type EndlessPactId,
  type EnemyId,
  type HeroId,
  type HeroStar,
  type MapId,
  type PuzzleTrialId,
  type ReplayVerifyResult,
  type RuneId,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
  type Tag,
  type WeeklyMutatorId,
} from '../sim';
import type { StorageLike } from '../ui/onboarding';
import {
  ALL_ACHIEVEMENT_IDS,
  evaluateAchievements,
  isValidAchievementId,
  type AchievementDef,
  type AchievementEvalContext,
  type AchievementId,
} from './codex';
import {
  decodeReplayShareCode,
  isReplayShareCode,
  sanitizeReplayOptions,
} from './replayCode';
import {
  CURRENT_BALANCE_VERSION,
  LEGACY_BALANCE_VERSION,
  formatBalanceVersionNotice,
  isValidBalanceVersion,
  resolveBalanceVersion,
} from './balanceVersion';

export * from './balanceVersion';
export * from './codex';
export * from './replayCode';
export * from './replayPlayer';

export type RunMode = 'standard' | 'daily' | 'weekly';

export type MilestoneId =
  | 'reach_wave_5'
  | 'clear_boss_5'
  | 'perfect_ults_10'
  | 'reach_wave_15'
  | 'reach_wave_25'
  | 'first_victory';

export interface MilestoneDef {
  readonly id: MilestoneId;
  readonly title: string;
  readonly conditionDesc: string;
  readonly rewardHeroes: readonly HeroId[];
  readonly rewardRunes: readonly RuneId[];
}

export type EndlessMilestoneId =
  | 'endless_w35'
  | 'endless_w40'
  | 'endless_w45'
  | 'endless_w50'
  | 'endless_w60';

export interface EndlessMilestoneDef {
  readonly id: EndlessMilestoneId;
  readonly targetWave: number;
  readonly title: string;
  readonly desc: string;
  readonly shardReward: number;
}

export const ENDLESS_MILESTONES: readonly EndlessMilestoneDef[] = [
  {
    id: 'endless_w35',
    targetWave: 35,
    title: '初破余潮',
    desc: '无尽余潮抵达第 35 波首领战',
    shardReward: 40,
  },
  {
    id: 'endless_w40',
    targetWave: 40,
    title: '斩渊四十',
    desc: '无尽余潮抵达第 40 波首领战',
    shardReward: 60,
  },
  {
    id: 'endless_w45',
    targetWave: 45,
    title: '镇浪四五',
    desc: '无尽余潮突破双劫抵达第 45 波',
    shardReward: 80,
  },
  {
    id: 'endless_w50',
    targetWave: 50,
    title: '双王压境',
    desc: '无尽余潮直面第 50 波双王首领战',
    shardReward: 120,
  },
  {
    id: 'endless_w60',
    targetWave: 60,
    title: '墨渊六十',
    desc: '无尽余潮深入第 60 波墨渊绝潮',
    shardReward: 160,
  },
];

export const ALL_ENDLESS_MILESTONE_IDS: readonly EndlessMilestoneId[] = ENDLESS_MILESTONES.map(
  (m) => m.id,
);

const VALID_ENDLESS_MILESTONE_SET = new Set<string>(ALL_ENDLESS_MILESTONE_IDS);

export function isValidEndlessMilestoneId(val: unknown): val is EndlessMilestoneId {
  return typeof val === 'string' && VALID_ENDLESS_MILESTONE_SET.has(val);
}

/**
 * Escalating Endless wave shard curve:
 * - Waves 31..40 (first 10 extra waves): 12 shards / wave
 * - Waves 41..50 (next 10 extra waves):  16 shards / wave
 * - Waves 51+    (deep endless):         22 shards / wave
 */
export function computeEndlessWaveShards(extraWaves: number): number {
  const safe = Math.max(0, Math.floor(Number.isFinite(extraWaves) ? extraWaves : 0));
  const tier1 = Math.min(10, safe);
  const tier2 = Math.min(10, Math.max(0, safe - 10));
  const tier3 = Math.max(0, safe - 20);
  return tier1 * 12 + tier2 * 16 + tier3 * 22;
}

export interface RunCompHero {
  readonly id: HeroId;
  readonly star: HeroStar;
}

export interface RunSynergyBadge {
  readonly tag: Tag;
  readonly tier: 2 | 4 | 6;
}

export interface RunRecord {
  readonly id: string;
  readonly timestamp: number;
  readonly mode: RunMode;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly weeklyMutators?: readonly WeeklyMutatorId[];
  readonly endless?: boolean;
  readonly endlessPacts?: readonly EndlessPactId[];
  readonly mapId?: MapId;
  readonly difficulty?: DifficultyId;
  readonly seed: number;
  readonly victory: boolean;
  readonly waveReached: number;
  readonly totalWaves: number;
  readonly baseHp: number;
  readonly enemiesKilled: number;
  readonly ultCasts: number;
  readonly perfectUlts: number;
  readonly heroes: readonly RunCompHero[];
  readonly runes: readonly RuneId[];
  readonly synergies: readonly RunSynergyBadge[];
  readonly stateHash: string;
  readonly balanceVersion?: number;
  readonly replay: SimReplay;
}

export interface DailyBestRecord {
  readonly dateKey: string;
  readonly seed: number;
  readonly mapId?: MapId;
  readonly victory: boolean;
  readonly waveReached: number;
  readonly totalWaves: number;
  readonly baseHp: number;
  readonly perfectUlts: number;
  readonly stateHash: string;
  readonly updatedAt: number;
}

export interface WeeklyBestRecord {
  readonly weekKey: string;
  readonly seed: number;
  readonly mapId: MapId;
  readonly mutators: readonly [WeeklyMutatorId, WeeklyMutatorId];
  readonly victory: boolean;
  readonly waveReached: number;
  readonly totalWaves: number;
  readonly baseHp: number;
  readonly perfectUlts: number;
  readonly stateHash: string;
  readonly balanceVersion?: number;
  readonly replay: SimReplay;
  readonly verified: true;
  readonly updatedAt: number;
}

export interface WeeklyChallengeStats {
  readonly totalWeeksPlayed: number;
  readonly totalWeeksCleared: number;
  readonly currentRecord: WeeklyBestRecord | null;
  readonly recentRecords: readonly WeeklyBestRecord[];
}

export interface WeeklyVerifyResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly verified?: ReplayVerifyResult;
}

export interface DailyChallengeConfig {
  readonly dateKey: string;
  readonly seed: number;
  readonly mapId: MapId;
  readonly difficulty: DifficultyId;
}

export interface DailyChallengeStats {
  readonly totalDaysPlayed: number;
  readonly totalDaysCleared: number;
  readonly currentStreak: number;
  readonly todayRecord: DailyBestRecord | null;
  readonly recentRecords: readonly DailyBestRecord[];
}

export interface PuzzleBestRecord {
  readonly puzzleId: PuzzleTrialId;
  readonly baseHp: number;
  readonly maxBaseHp: number;
  readonly perfectUlts: number;
  readonly totalTicks: number;
  readonly stateHash: string;
  readonly balanceVersion?: number;
  readonly replay: SimReplay;
  readonly updatedAt: number;
}

export interface MetaProgressData {
  readonly version: 1;
  readonly totalRuns: number;
  readonly victories: number;
  readonly bestWave: number;
  readonly bestEndlessWave: number;
  readonly bestEndlessByDifficulty: Readonly<Partial<Record<DifficultyId, number>>>;
  readonly bestEndlessByMap?: Readonly<Partial<Record<MapId, number>>>;
  readonly claimedEndlessMilestones?: readonly EndlessMilestoneId[];
  readonly bestVictoryHp: number;
  readonly totalKills: number;
  readonly totalPerfectUlts: number;
  readonly totalBossInterrupts: number;
  readonly hasThreeStarHero: boolean;
  readonly hasSixTierSynergy: boolean;
  readonly hasFlawlessVictory: boolean;
  readonly bestRunPerfectUlts: number;
  readonly bestRunPacts: number;
  readonly inkShards: number;
  readonly unlockAllOverride: boolean;
  readonly unlockedMilestones: readonly MilestoneId[];
  readonly manualUnlockedHeroes: readonly HeroId[];
  readonly pendingSpotlightHeroes: readonly HeroId[];
  readonly manualUnlockedRunes: readonly RuneId[];
  readonly pendingSpotlightRunes: readonly RuneId[];
  readonly pendingSpotlightDifficulties: readonly DifficultyId[];
  readonly clearedDifficulties: readonly string[];
  readonly discoveredHeroes: readonly HeroId[];
  readonly discoveredRunes: readonly RuneId[];
  readonly discoveredEnemies: readonly EnemyId[];
  readonly discoveredPacts: readonly EndlessPactId[];
  readonly unlockedAchievements: readonly AchievementId[];
  readonly completedPuzzles: readonly PuzzleTrialId[];
  readonly puzzleRecords: Readonly<Partial<Record<PuzzleTrialId, PuzzleBestRecord>>>;
  readonly recentRuns: readonly RunRecord[];
  readonly dailyRecords: Readonly<Record<string, DailyBestRecord>>;
  readonly weeklyRecords: Readonly<Record<string, WeeklyBestRecord>>;
}

export interface LiveDiscoveryOptions {
  readonly alreadyCountedPerfectUlts?: number;
  readonly scanEnemies?: boolean;
}

export interface LiveDiscoveryOutcome {
  readonly newlyDiscoveredHeroes: readonly HeroId[];
  readonly newlyDiscoveredRunes: readonly RuneId[];
  readonly newlyDiscoveredEnemies: readonly EnemyId[];
  readonly newlyDiscoveredPacts: readonly EndlessPactId[];
  readonly newlyUnlockedAchievements: readonly AchievementDef[];
  readonly achievementShardsEarned: number;
  readonly changed: boolean;
}

const EMPTY_LIVE_DISCOVERY: LiveDiscoveryOutcome = Object.freeze({
  newlyDiscoveredHeroes: Object.freeze([]),
  newlyDiscoveredRunes: Object.freeze([]),
  newlyDiscoveredEnemies: Object.freeze([]),
  newlyDiscoveredPacts: Object.freeze([]),
  newlyUnlockedAchievements: Object.freeze([]),
  achievementShardsEarned: 0,
  changed: false,
});

export interface EndlessContinuationBase {
  readonly recordId: string;
  readonly enemiesKilled: number;
  readonly perfectUlts: number;
}

export interface RecordRunInput {
  readonly mode: RunMode;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly snapshot: SimSnapshot;
  readonly events?: readonly SimEvent[];
  readonly stateHash: string;
  readonly replay: SimReplay;
  readonly nowMs?: number;
  readonly continuationBase?: EndlessContinuationBase;
}

export interface RecordRunOutcome {
  readonly record: RunRecord;
  readonly newlyUnlockedMilestones: readonly MilestoneDef[];
  readonly newlyUnlockedHeroes: readonly HeroId[];
  readonly newlyUnlockedRunes: readonly RuneId[];
  readonly newlyUnlockedDifficulty: DifficultyId | null;
  readonly newlyUnlockedAchievements: readonly AchievementDef[];
  readonly newlyClaimedEndlessMilestones?: readonly EndlessMilestoneDef[];
  readonly inkShardsEarned: number;
  readonly endlessMilestoneShardsEarned?: number;
  readonly achievementShardsEarned: number;
  readonly isNewBestWave: boolean;
  readonly isNewBestEndlessWave: boolean;
  readonly isNewBestEndlessMapWave?: boolean;
  readonly isNewDailyBest: boolean;
  readonly isNewWeeklyBest: boolean;
  readonly weeklyVerified?: boolean;
  readonly weeklyVerifyError?: string;
}

export interface PuzzleClearOutcome {
  readonly ok: boolean;
  readonly puzzleId: PuzzleTrialId;
  readonly firstClear: boolean;
  readonly isNewBest: boolean;
  readonly shardsEarned: number;
  readonly achievementShardsEarned?: number;
  readonly completedCount: number;
  readonly totalPuzzles: number;
  readonly newlyUnlockedAchievements?: readonly AchievementDef[];
  readonly record?: PuzzleBestRecord;
  readonly error?: string;
}

export interface UnlockHeroResult {
  readonly ok: boolean;
  readonly heroId: HeroId;
  readonly cost: number;
  readonly remainingShards: number;
  readonly reason?: string;
}

export interface UnlockRuneResult {
  readonly ok: boolean;
  readonly runeId: RuneId;
  readonly cost: number;
  readonly remainingShards: number;
  readonly reason?: string;
}

export interface NextAscensionGoal {
  readonly nextTier: DifficultyId;
  readonly tierLabel: string;
  readonly conditionDesc: string;
  readonly progressText: string;
}

export interface ReplayBundle {
  readonly version: 1;
  readonly stateHash: string;
  readonly balanceVersion?: number;
  readonly replay: SimReplay;
}

export interface ReplayJsonVerifyResult extends ReplayVerifyResult {
  readonly balanceVersion?: number;
  readonly balanceMismatch?: boolean;
  readonly balanceNotice?: string;
}

export interface HeroCodexEntry {
  readonly id: HeroId;
  readonly unlocked: boolean;
  readonly discovered: boolean;
  readonly source: 'starter' | 'milestone' | 'shards' | 'override';
  readonly milestone?: MilestoneDef;
  readonly unlockCost: number | null;
  readonly canUnlockWithShards: boolean;
  readonly progressText: string;
  readonly progressRatio: number;
}

export interface RuneCodexEntry {
  readonly id: RuneId;
  readonly unlocked: boolean;
  readonly discovered: boolean;
  readonly source: 'starter' | 'milestone' | 'shards' | 'override';
  readonly milestone?: MilestoneDef;
  readonly unlockCost: number | null;
  readonly canUnlockWithShards: boolean;
  readonly progressText: string;
  readonly progressRatio: number;
}

export function hasClearedDifficultyTier(data: MetaProgressData, tier: DifficultyId): boolean {
  return data.clearedDifficulties.some((key) => key.endsWith(`:${tier}`));
}

export function isDifficultyUnlocked(data: MetaProgressData, difficulty: DifficultyId): boolean {
  if (difficulty === 'normal' || data.unlockAllOverride) return true;
  const req = DIFFICULTY_DEFS[difficulty].unlockRequiresTier;
  return req === null || hasClearedDifficultyTier(data, req);
}

export function getNextAscensionGoal(data: MetaProgressData): NextAscensionGoal | null {
  if (!isDifficultyUnlocked(data, 'ink_tribulation')) {
    const def = DIFFICULTY_DEFS.ink_tribulation;
    const curWave = Math.min(30, data.bestWave);
    return {
      nextTier: def.id,
      tierLabel: def.tierLabel,
      conditionDesc: def.unlockConditionDesc,
      progressText: `当前最高第 ${curWave}/30 波`,
    };
  }
  if (!isDifficultyUnlocked(data, 'abyss_seal')) {
    const def = DIFFICULTY_DEFS.abyss_seal;
    return {
      nextTier: def.id,
      tierLabel: def.tierLabel,
      conditionDesc: def.unlockConditionDesc,
      progressText: '已通关 1层·寻常，待破 2层·墨劫',
    };
  }
  return null;
}

export const META_STORAGE_KEY = 'runeline.meta.v1';
export const MAX_RECENT_RUNS = 12;
const MAX_DAILY_RECORDS = 30;

function hasOwn(obj: object, key: unknown): boolean {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * 6 Progression Milestones unlocking non-starter heroes + non-starter runes.
 * Headless simulations & Daily Challenges always run with all heroes + runes unlocked.
 */
export const META_MILESTONES: readonly MilestoneDef[] = [
  {
    id: 'reach_wave_5',
    title: '初登青崖',
    conditionDesc: '单局抵达第 5 波',
    rewardHeroes: ['xingren'],
    rewardRunes: ['rune_highland_crown', 'rune_first_strike', 'rune_wave_charge'],
  },
  {
    id: 'clear_boss_5',
    title: '破石镇关',
    conditionDesc: '击败第 5 波首领（闯过第 5 波）',
    rewardHeroes: ['luodun', 'xuanshu'],
    rewardRunes: ['rune_choke_knock', 'rune_ult_shield', 'rune_jade_repair', 'rune_ink_breaker', 'rune_shield_bulwark'],
  },
  {
    id: 'perfect_ults_10',
    title: '绝机初成',
    conditionDesc: '累计触发 10 次「破阵绝机」',
    rewardHeroes: ['moyu', 'qingsuo'],
    rewardRunes: ['rune_combo_chain', 'rune_overcharge_amp', 'rune_kill_siphon', 'rune_debuff_surge', 'rune_combo_tempo', 'rune_echo_reservoir'],
  },
  {
    id: 'reach_wave_15',
    title: '裂风御空',
    conditionDesc: '单局抵达第 15 波',
    rewardHeroes: ['shuangxing', 'xueya'],
    rewardRunes: ['rune_ult_tri_refund', 'rune_deep_frost', 'rune_tri_terrain', 'rune_sky_hunter', 'rune_burn_catalyst', 'rune_pierce_afterburn'],
  },
  {
    id: 'reach_wave_25',
    title: '焚山问鼎',
    conditionDesc: '单局抵达第 25 波',
    rewardHeroes: ['yexing', 'moxiao'],
    rewardRunes: ['rune_execute_seal', 'rune_blood_pact', 'rune_boss_slayer', 'rune_interrupt_surge'],
  },
  {
    id: 'first_victory',
    title: '封山大捷',
    conditionDesc: '首次通关第 30 波完整战役',
    rewardHeroes: ['chiwei', 'chigang'],
    rewardRunes: ['rune_star_resonance', 'rune_vanguard_oath', 'rune_craft_ledger', 'rune_mirror_harmony'],
  },
];

const MILESTONE_BY_ID: Readonly<Record<MilestoneId, MilestoneDef>> = Object.fromEntries(
  META_MILESTONES.map((m) => [m.id, m]),
) as Readonly<Record<MilestoneId, MilestoneDef>>;

const LOCKED_HERO_SET = new Set<HeroId>(META_MILESTONES.flatMap((m) => m.rewardHeroes));
const LOCKED_RUNE_SET = new Set<RuneId>(META_MILESTONES.flatMap((m) => m.rewardRunes));

/** Starter Ink Shards ("初行墨晶") so a new player can unlock their first meta hero or save for higher tiers. */
export const STARTER_INK_SHARDS = 60;

/** Direct Ink Shard unlock cost for each non-starter hero (alternative to free milestone unlock). */
export const HERO_UNLOCK_COSTS: Readonly<Partial<Record<HeroId, number>>> = {
  xingren: 60,
  luodun: 80,
  moyu: 90,
  xuanshu: 100,
  qingsuo: 110,
  shuangxing: 120,
  xueya: 130,
  moxiao: 140,
  yexing: 150,
  chigang: 160,
  chiwei: 180,
};

/** Direct Ink Shard unlock cost for each non-starter rune (alternative to free milestone unlock). */
export const RUNE_UNLOCK_COSTS: Readonly<Partial<Record<RuneId, number>>> = {
  rune_highland_crown: 40,
  rune_first_strike: 40,
  rune_wave_charge: 40,
  rune_choke_knock: 50,
  rune_ult_shield: 50,
  rune_jade_repair: 50,
  rune_combo_chain: 60,
  rune_overcharge_amp: 60,
  rune_kill_siphon: 60,
  rune_shield_bulwark: 65,
  rune_sky_hunter: 70,
  rune_burn_catalyst: 70,
  rune_ult_tri_refund: 75,
  rune_deep_frost: 75,
  rune_tri_terrain: 75,
  rune_debuff_surge: 75,
  rune_pierce_afterburn: 80,
  rune_ink_breaker: 85,
  rune_combo_tempo: 85,
  rune_echo_reservoir: 90,
  rune_execute_seal: 90,
  rune_blood_pact: 90,
  rune_boss_slayer: 95,
  rune_craft_ledger: 95,
  rune_mirror_harmony: 95,
  rune_interrupt_surge: 100,
  rune_star_resonance: 110,
  rune_vanguard_oath: 110,
};

export function getHeroUnlockCost(id: HeroId): number | null {
  return hasOwn(HERO_UNLOCK_COSTS, id) ? (HERO_UNLOCK_COSTS[id] ?? null) : null;
}

export function getRuneUnlockCost(id: RuneId): number | null {
  return hasOwn(RUNE_UNLOCK_COSTS, id) ? (RUNE_UNLOCK_COSTS[id] ?? null) : null;
}

/** Per-run cap on 破阵绝机 Ink Shard bonus so late-wave ult density never blows out meta currency in a single run. */
export const MAX_CAMPAIGN_PERFECT_ULT_SHARDS = 150;
export const MAX_ENDLESS_PERFECT_ULT_SHARDS = 100;
export const MAX_LEGACY_BACKFILL_PERFECT_ULT_SHARDS = 600;

export function computePerfectUltShardBonus(perfectUlts: number, endless = false): number {
  const cap = endless ? MAX_ENDLESS_PERFECT_ULT_SHARDS : MAX_CAMPAIGN_PERFECT_ULT_SHARDS;
  const safeCount = Number.isFinite(perfectUlts) ? Math.max(0, Math.floor(perfectUlts)) : 0;
  return Math.min(cap, safeCount * 5);
}

export function getAscensionShardMult(difficulty?: DifficultyId): number {
  if (difficulty === 'abyss_seal') return 1.4;
  if (difficulty === 'ink_tribulation') return 1.2;
  return 1.0;
}

/**
 * Estimates baseline Ink Shards earned so far in the current run (a conservative lower bound:
 * excludes unseen milestone bonuses, and in endless mode excludes per-segment perfect-ult deltas)
 * so the player understands during prep/reward how clearing waves and landing 破阵绝机 feeds unlocks.
 */
export function estimateRunInkShards(snapshot: SimSnapshot): number {
  const waveReached = snapshot.phase === 'victory' ? snapshot.totalWaves : snapshot.wave;
  const ascMult = getAscensionShardMult(snapshot.difficulty);
  if (snapshot.endlessMode) {
    return Math.round(computeEndlessWaveShards(Math.max(0, waveReached - snapshot.totalWaves)) * ascMult);
  }
  const campaignWave = Math.min(snapshot.totalWaves, waveReached);
  const baseShards = Math.max(
    20,
    campaignWave * 15 +
      computePerfectUltShardBonus(snapshot.stats.perfectUlts, false) +
      (snapshot.phase === 'victory' ? 100 : 0),
  );
  return Math.round(baseShards * ascMult);
}

/**
 * Returns the lowest Ink Shard cost among heroes not yet permanently unlocked, or null if all heroes are unlocked.
 */
export function getCheapestLockedHeroCost(data: MetaProgressData): number | null {
  const unlockedLockedHeroes = new Set<HeroId>();
  for (const mid of data.unlockedMilestones) {
    const def = MILESTONE_BY_ID[mid];
    if (!def) continue;
    for (const h of def.rewardHeroes) unlockedLockedHeroes.add(h);
  }
  for (const h of data.manualUnlockedHeroes) {
    if (LOCKED_HERO_SET.has(h)) unlockedLockedHeroes.add(h);
  }
  let minCost: number | null = null;
  for (const id of LOCKED_HERO_SET) {
    if (unlockedLockedHeroes.has(id)) continue;
    const cost = getHeroUnlockCost(id);
    if (cost !== null && (minCost === null || cost < minCost)) {
      minCost = cost;
    }
  }
  return minCost;
}

/**
 * Returns the lowest Ink Shard cost among runes not yet permanently unlocked, or null if all runes are unlocked.
 */
export function getCheapestLockedRuneCost(data: MetaProgressData): number | null {
  const unlockedLockedRunes = new Set<RuneId>();
  for (const mid of data.unlockedMilestones) {
    const def = MILESTONE_BY_ID[mid];
    if (!def) continue;
    for (const r of def.rewardRunes) unlockedLockedRunes.add(r);
  }
  for (const r of data.manualUnlockedRunes) {
    if (LOCKED_RUNE_SET.has(r)) unlockedLockedRunes.add(r);
  }
  let minCost: number | null = null;
  for (const id of LOCKED_RUNE_SET) {
    if (unlockedLockedRunes.has(id)) continue;
    const cost = getRuneUnlockCost(id);
    if (cost !== null && (minCost === null || cost < minCost)) {
      minCost = cost;
    }
  }
  return minCost;
}

const HERO_MILESTONE_MAP: Readonly<Partial<Record<HeroId, MilestoneDef>>> = Object.fromEntries(
  META_MILESTONES.flatMap((m) => m.rewardHeroes.map((heroId) => [heroId, m] as const)),
);

const RUNE_MILESTONE_MAP: Readonly<Partial<Record<RuneId, MilestoneDef>>> = Object.fromEntries(
  META_MILESTONES.flatMap((m) => m.rewardRunes.map((runeId) => [runeId, m] as const)),
);

/** 10 starter heroes covering all 6 tags cleanly so every 2/4 synergy works on Run 1. */
export const STARTER_UNLOCKED_HEROES: readonly HeroId[] = ALL_HERO_IDS.filter(
  (id) => !LOCKED_HERO_SET.has(id),
);

/** 24 starter runes including all 6 Synergy Emblems and core terrain/stat/reroll runes. */
export const STARTER_UNLOCKED_RUNES: readonly RuneId[] = ALL_RUNE_IDS.filter(
  (id) => !LOCKED_RUNE_SET.has(id),
);

function computeMilestoneProgress(
  id: MilestoneId,
  data: MetaProgressData,
): { readonly text: string; readonly ratio: number } {
  switch (id) {
    case 'reach_wave_5': {
      const cur = Math.max(0, Math.min(5, data.bestWave));
      return { text: `进度 ${cur} / 5 波`, ratio: cur / 5 };
    }
    case 'clear_boss_5': {
      const cur = Math.max(0, Math.min(5, data.bestWave));
      const cleared = data.unlockedMilestones.includes('clear_boss_5') || data.bestWave >= 6;
      return {
        text: cleared ? '已突破第 5 波首领' : `需击败第 5 波首领（最高第 ${cur} 波）`,
        ratio: cleared ? 1 : cur / 6,
      };
    }
    case 'perfect_ults_10': {
      const cur = Math.max(0, Math.min(10, data.totalPerfectUlts));
      return { text: `绝机 ${cur} / 10 次`, ratio: cur / 10 };
    }
    case 'reach_wave_15': {
      const cur = Math.max(0, Math.min(15, data.bestWave));
      return { text: `进度 ${cur} / 15 波`, ratio: cur / 15 };
    }
    case 'reach_wave_25': {
      const cur = Math.max(0, Math.min(25, data.bestWave));
      return { text: `进度 ${cur} / 25 波`, ratio: cur / 25 };
    }
    case 'first_victory': {
      const cur = Math.max(0, Math.min(1, data.victories));
      return { text: `通关 ${cur} / 1 次`, ratio: cur };
    }
  }
}

export function getHeroCodexEntries(data: MetaProgressData): HeroCodexEntry[] {
  const unlockedMilestoneSet = new Set<MilestoneId>(data.unlockedMilestones);
  const manualHeroSet = new Set<HeroId>(data.manualUnlockedHeroes);
  const discoveredHeroSet = new Set<HeroId>(data.discoveredHeroes);
  return ALL_HERO_IDS.map((id) => {
    const milestone = HERO_MILESTONE_MAP[id];
    const unlockCost = getHeroUnlockCost(id);
    const discovered = discoveredHeroSet.has(id);
    if (!milestone) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'starter',
        unlockCost: null,
        canUnlockWithShards: false,
        progressText: '初始英雄',
        progressRatio: 1,
      };
    }
    if (unlockedMilestoneSet.has(milestone.id)) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'milestone',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: `已解锁 · ${milestone.title}`,
        progressRatio: 1,
      };
    }
    if (manualHeroSet.has(id)) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'shards',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: '已解锁 · 墨晶直解',
        progressRatio: 1,
      };
    }
    if (data.unlockAllOverride) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'override',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: '全图鉴体验中',
        progressRatio: 1,
      };
    }
    const prog = computeMilestoneProgress(milestone.id, data);
    return {
      id,
      unlocked: false,
      discovered,
      source: 'milestone',
      milestone,
      unlockCost,
      canUnlockWithShards: unlockCost !== null && data.inkShards >= unlockCost,
      progressText: prog.text,
      progressRatio: prog.ratio,
    };
  });
}

export function getRuneCodexEntries(data: MetaProgressData): RuneCodexEntry[] {
  const unlockedMilestoneSet = new Set<MilestoneId>(data.unlockedMilestones);
  const manualRuneSet = new Set<RuneId>(data.manualUnlockedRunes);
  const discoveredRuneSet = new Set<RuneId>(data.discoveredRunes);
  return ALL_RUNE_IDS.map((id) => {
    const milestone = RUNE_MILESTONE_MAP[id];
    const unlockCost = getRuneUnlockCost(id);
    const discovered = discoveredRuneSet.has(id);
    if (!milestone) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'starter',
        unlockCost: null,
        canUnlockWithShards: false,
        progressText: '初始符文',
        progressRatio: 1,
      };
    }
    if (unlockedMilestoneSet.has(milestone.id)) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'milestone',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: `已解锁 · ${milestone.title}`,
        progressRatio: 1,
      };
    }
    if (manualRuneSet.has(id)) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'shards',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: '已解锁 · 墨晶直解',
        progressRatio: 1,
      };
    }
    if (data.unlockAllOverride) {
      return {
        id,
        unlocked: true,
        discovered,
        source: 'override',
        milestone,
        unlockCost,
        canUnlockWithShards: false,
        progressText: '全图鉴体验中',
        progressRatio: 1,
      };
    }
    const prog = computeMilestoneProgress(milestone.id, data);
    return {
      id,
      unlocked: false,
      discovered,
      source: 'milestone',
      milestone,
      unlockCost,
      canUnlockWithShards: unlockCost !== null && data.inkShards >= unlockCost,
      progressText: prog.text,
      progressRatio: prog.ratio,
    };
  });
}

const EMPTY_MILESTONES: readonly MilestoneDef[] = Object.freeze([]);

export function evaluateLiveMilestones(
  data: MetaProgressData,
  snapshot: SimSnapshot,
  alreadyCountedPerfectUlts = 0,
): readonly MilestoneDef[] {
  if (data.unlockedMilestones.length >= META_MILESTONES.length) {
    return EMPTY_MILESTONES;
  }
  const existing = new Set<MilestoneId>(data.unlockedMilestones);
  const victory = snapshot.phase === 'victory';
  const waveReached = victory ? snapshot.totalWaves : snapshot.wave;
  const alreadyCounted = safeNonNegInt(alreadyCountedPerfectUlts);
  const deltaPerfectUlts = Math.max(0, snapshot.stats.perfectUlts - alreadyCounted);
  const livePerfectUlts = data.totalPerfectUlts + deltaPerfectUlts;
  const checks: Readonly<Record<MilestoneId, boolean>> = {
    reach_wave_5: waveReached >= 5,
    clear_boss_5: victory || waveReached >= 6,
    perfect_ults_10: livePerfectUlts >= 10,
    reach_wave_15: waveReached >= 15,
    reach_wave_25: waveReached >= 25,
    first_victory: victory || data.victories >= 1,
  };
  return META_MILESTONES.filter((m) => !existing.has(m.id) && checks[m.id]);
}

export function getDailyChallengeDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeSeed(dateKey: string): number {
  let h = 0x811c9dc5;
  const input = `runeline-daily-${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const positive = (h >>> 0) % 899_999_999;
  return 100_000_000 + positive;
}

function getDailyChallengeMapIdForPoolSize(dateKey: string, poolSize: number): MapId {
  const len = Math.max(1, Math.min(ALL_MAP_IDS.length, poolSize));
  if (DATE_KEY_PATTERN.test(dateKey)) {
    const [yStr, mStr, dStr] = dateKey.split('-');
    const dayNumber = Math.floor(
      Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)) / 86_400_000,
    );
    const idx = ((dayNumber % len) + len) % len;
    return ALL_MAP_IDS[idx]!;
  }
  const seed = getDailyChallengeSeed(dateKey);
  return ALL_MAP_IDS[seed % len]!;
}

export function getDailyChallengeMapId(dateKey: string): MapId {
  return getDailyChallengeMapIdForPoolSize(dateKey, ALL_MAP_IDS.length);
}

const HISTORICAL_DAILY_MAP_POOL_SIZES: readonly number[] = [3, 4];
const HISTORICAL_WEEKLY_MAP_POOL_SIZES: readonly number[] = [4];

/**
 * Accepts the current 5-map daily rotation as well as the legacy 3-map (M7-1..M10-2)
 * and 4-map (M10-3..Block 10) rotations, so older players' historical daily records
 * & save backups never fail validation.
 */
function isValidHistoricalDailyMapId(dateKey: string, mapId: unknown): boolean {
  if (!isValidMapId(mapId)) return false;
  if (mapId === getDailyChallengeMapId(dateKey)) return true;
  for (let i = 0; i < HISTORICAL_DAILY_MAP_POOL_SIZES.length; i++) {
    const poolSize = HISTORICAL_DAILY_MAP_POOL_SIZES[i]!;
    if (ALL_MAP_IDS.length > poolSize && mapId === getDailyChallengeMapIdForPoolSize(dateKey, poolSize)) {
      return true;
    }
  }
  return false;
}

/**
 * Accepts the current 5-map weekly rotation as well as the legacy 4-map rotation
 * (M11-3..Block 10, before Map 5 `mirror_crossing` was added).
 */
function isValidHistoricalWeeklyMapId(weekKey: string, mapId: unknown): boolean {
  if (!isValidMapId(mapId)) return false;
  if (mapId === getWeeklyChallengeConfig(weekKey).mapId) return true;
  for (let i = 0; i < HISTORICAL_WEEKLY_MAP_POOL_SIZES.length; i++) {
    const poolSize = HISTORICAL_WEEKLY_MAP_POOL_SIZES[i]!;
    if (ALL_MAP_IDS.length > poolSize && mapId === getWeeklyChallengeMapIdForPoolSize(weekKey, poolSize)) {
      return true;
    }
  }
  return false;
}

export function getDailyChallengeConfig(dateKey: string): DailyChallengeConfig {
  return {
    dateKey,
    seed: getDailyChallengeSeed(dateKey),
    mapId: getDailyChallengeMapId(dateKey),
    difficulty: DEFAULT_DIFFICULTY_ID,
  };
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeStats(
  data: MetaProgressData,
  todayDateKey: string,
): DailyChallengeStats {
  const entries = Object.values(data.dailyRecords)
    .filter((rec) => DATE_KEY_PATTERN.test(rec.dateKey))
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const todayRecord = hasOwn(data.dailyRecords, todayDateKey)
    ? (data.dailyRecords[todayDateKey] ?? null)
    : null;
  let currentStreak = 0;
  if (DATE_KEY_PATTERN.test(todayDateKey)) {
    let cursor = todayRecord ? todayDateKey : shiftDateKey(todayDateKey, -1);
    while (hasOwn(data.dailyRecords, cursor) && data.dailyRecords[cursor]) {
      currentStreak += 1;
      cursor = shiftDateKey(cursor, -1);
    }
  }
  return {
    totalDaysPlayed: entries.length,
    totalDaysCleared: entries.filter((r) => r.victory).length,
    currentStreak,
    todayRecord,
    recentRecords: entries.slice(0, 7),
  };
}

export function formatTimeUntilNextDailyReset(now = new Date()): string {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const remMinutes = Math.max(1, Math.ceil((nextMidnight.getTime() - now.getTime()) / 60_000));
  const hours = Math.floor(remMinutes / 60);
  const minutes = remMinutes % 60;
  return `${String(hours).padStart(2, '0')}时${String(minutes).padStart(2, '0')}分`;
}

const MAX_WEEKLY_RECORDS = 12;
const WEEKLY_STATE_HASH_PATTERN = /^[0-9a-f]{8}$/i;

/**
 * Computes local ISO-8601 week key (`YYYY-Www`), rolling over every Monday at 00:00 local time.
 */
export function getWeeklyChallengeKey(now = new Date()): string {
  const utcDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = utcDate.getUTCDay() || 7; // Monday = 1 .. Sunday = 7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatTimeUntilNextWeeklyReset(now = new Date()): string {
  const dayNum = now.getDay() || 7; // Monday = 1 .. Sunday = 7
  const daysToNextMonday = 8 - dayNum;
  const nextMonday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysToNextMonday,
    0,
    0,
    0,
    0,
  );
  const remMinutes = Math.max(1, Math.ceil((nextMonday.getTime() - now.getTime()) / 60_000));
  const days = Math.floor(remMinutes / 1440);
  const hours = Math.floor((remMinutes % 1440) / 60);
  const minutes = remMinutes % 60;
  if (days > 0) {
    return `${days}天${String(hours).padStart(2, '0')}时`;
  }
  return `${String(hours).padStart(2, '0')}时${String(minutes).padStart(2, '0')}分`;
}

const LEGACY_WEEKLY_MUTATOR_POOL_SIZE = 6;
const LEGACY_CATALOG_HERO_COUNT = 16;
const LEGACY_CATALOG_RUNE_COUNT = 40;

function isCanonicalFullList<T>(list: unknown, canonical: readonly T[]): boolean {
  if (!Array.isArray(list) || list.length !== canonical.length) return false;
  for (let i = 0; i < canonical.length; i++) {
    if (list[i] !== canonical[i]) return false;
  }
  return true;
}

function isCanonicalFullOrLegacyPool<T>(
  list: unknown,
  canonical: readonly T[],
  minLegacyLen: number,
  allowLegacy: boolean,
): boolean {
  if (isCanonicalFullList(list, canonical)) return true;
  if (!allowLegacy || !Array.isArray(list)) return false;
  if (list.length < minLegacyLen || list.length > canonical.length) return false;
  for (let i = 0; i < list.length; i++) {
    if (list[i] !== canonical[i]) return false;
  }
  return true;
}

const HISTORICAL_WEEKLY_MUTATOR_POOL_SIZES = [LEGACY_WEEKLY_MUTATOR_POOL_SIZE, 8, 10, 12, 14, 16] as const;

/**
 * Reproduces the exact historical weekly mutator pair for a prior pool size (6, 8, 10, 12, 14, or 16)
 * so persisted weekly records & backups remain valid across additive mutator expansions.
 */
export function getLegacyWeeklyMutatorsForPoolSize(
  weekKey: string,
  poolSize: number,
): readonly [WeeklyMutatorId, WeeklyMutatorId] {
  let h = 0x811c9dc5;
  const input = `runeline-weekly-mut-${weekKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const seed = (h >>> 0) || 1;
  const rng = new SeededRng(seed);
  const picked = rng.shuffle(ALL_WEEKLY_MUTATOR_IDS.slice(0, poolSize)).slice(0, 2);
  const canonical = normalizeWeeklyMutators(picked);
  return [canonical[0]!, canonical[1]!];
}

/**
 * Reproduces the exact M11-3..M14-3 6-mutator weekly pair for historical persisted
 * records & backups created before Block 2A expanded ALL_WEEKLY_MUTATOR_IDS (6 -> 8).
 */
export function getLegacy6WeeklyMutators(
  weekKey: string,
): readonly [WeeklyMutatorId, WeeklyMutatorId] {
  return getLegacyWeeklyMutatorsForPoolSize(weekKey, LEGACY_WEEKLY_MUTATOR_POOL_SIZE);
}

function matchesMutatorPair(
  pair: unknown,
  expected: readonly [WeeklyMutatorId, WeeklyMutatorId],
): pair is readonly [WeeklyMutatorId, WeeklyMutatorId] {
  return (
    Array.isArray(pair) &&
    pair.length === 2 &&
    pair[0] === expected[0] &&
    pair[1] === expected[1]
  );
}

function isValidWeeklyMutatorPairForWeek(
  weekKey: string,
  pair: unknown,
  allowLegacyRuleset: boolean,
): pair is readonly [WeeklyMutatorId, WeeklyMutatorId] {
  const current = getWeeklyChallengeConfig(weekKey).mutators;
  if (matchesMutatorPair(pair, current)) return true;
  if (allowLegacyRuleset) {
    for (let i = 0; i < HISTORICAL_WEEKLY_MUTATOR_POOL_SIZES.length; i++) {
      const poolSize = HISTORICAL_WEEKLY_MUTATOR_POOL_SIZES[i]!;
      if (
        ALL_WEEKLY_MUTATOR_IDS.length > poolSize &&
        matchesMutatorPair(pair, getLegacyWeeklyMutatorsForPoolSize(weekKey, poolSize))
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * O(1) structural & ruleset guard shared by daily active-run saves and daily verification.
 * Mirrors `validateWeeklyReplayConfig` except daily runs forbid weekly mutators.
 */
export function validateDailyReplayConfig(
  dateKey: string,
  replay: unknown,
  opts?: { readonly allowLegacyRuleset?: boolean; readonly allowLegacyCatalogPool?: boolean },
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  const allowLegacyRuleset = Boolean(opts?.allowLegacyRuleset);
  const allowLegacyCatalogPool = Boolean(opts?.allowLegacyCatalogPool || allowLegacyRuleset);
  if (!DATE_KEY_PATTERN.test(dateKey)) {
    return { ok: false, error: '无效的每日挑战日期' };
  }
  if (!isValidReplayObject(replay)) {
    return { ok: false, error: '每日挑战回放数据结构无效' };
  }
  if (
    replay.options !== undefined &&
    (!replay.options || typeof replay.options !== 'object' || Array.isArray(replay.options))
  ) {
    return { ok: false, error: '每日挑战回放配置字段无效' };
  }
  const cfg = getDailyChallengeConfig(dateKey);
  if (replay.seed !== cfg.seed) {
    return { ok: false, error: `每日挑战种子不匹配（应为 #${cfg.seed}）` };
  }
  const opt = replay.options;
  const mapId = opt?.mapId ?? DEFAULT_MAP_ID;
  const validMap = allowLegacyRuleset ? isValidHistoricalDailyMapId(dateKey, mapId) : mapId === cfg.mapId;
  if (!validMap) {
    return { ok: false, error: '每日挑战山道地图与当日题面不符' };
  }
  const diffId = opt?.difficulty ?? DEFAULT_DIFFICULTY_ID;
  if (diffId !== DEFAULT_DIFFICULTY_ID) {
    return { ok: false, error: '每日挑战仅允许使用标准飞升层级' };
  }
  if (
    opt?.puzzleId !== undefined ||
    opt?.waveSet !== 'm1_full' ||
    opt?.enableDraft !== true ||
    opt?.enableRewards !== true ||
    (opt?.startWave !== undefined && opt.startWave !== 1) ||
    opt?.starterHeroes !== undefined ||
    opt?.starterRunes !== undefined ||
    opt?.bonusTagCounts !== undefined
  ) {
    return { ok: false, error: '每日挑战回放含非标准调试配置' };
  }
  if (
    !allowLegacyRuleset &&
    opt?.balanceVersion !== undefined &&
    opt.balanceVersion !== CURRENT_BALANCE_VERSION
  ) {
    return { ok: false, error: '每日挑战新成绩须在当前平衡版本下提交' };
  }
  if (opt.weeklyMutators !== undefined && opt.weeklyMutators.length > 0) {
    return { ok: false, error: '每日挑战不允许携带每周特殊规则' };
  }
  if (opt.featuredHeroes !== undefined || opt.featuredRunes !== undefined) {
    return { ok: false, error: '每日挑战不允许携带置顶卡池加权' };
  }
  if (
    opt.unlockedHeroes !== undefined &&
    !isCanonicalFullOrLegacyPool(
      opt.unlockedHeroes,
      ALL_HERO_IDS,
      LEGACY_CATALOG_HERO_COUNT,
      allowLegacyCatalogPool,
    )
  ) {
    return { ok: false, error: `每日挑战须使用全 ${ALL_HERO_IDS.length} 英雄标准顺序公平池` };
  }
  if (
    opt.unlockedRunes !== undefined &&
    !isCanonicalFullOrLegacyPool(
      opt.unlockedRunes,
      ALL_RUNE_IDS,
      LEGACY_CATALOG_RUNE_COUNT,
      allowLegacyCatalogPool,
    )
  ) {
    return { ok: false, error: `每日挑战须使用全 ${ALL_RUNE_IDS.length} 符文标准顺序公平池` };
  }
  return { ok: true };
}

/**
 * O(1) structural & ruleset guard shared by weekly submission verification,
 * persisted weekly best validation, and mid-run active save validation.
 */
export function validateWeeklyReplayConfig(
  weekKey: string,
  replay: unknown,
  opts?: { readonly allowLegacyRuleset?: boolean; readonly allowLegacyCatalogPool?: boolean },
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  const allowLegacyRuleset = Boolean(opts?.allowLegacyRuleset);
  const allowLegacyCatalogPool = Boolean(opts?.allowLegacyCatalogPool || allowLegacyRuleset);
  if (!WEEK_KEY_PATTERN.test(weekKey)) {
    return { ok: false, error: '无效的周赛周期编号' };
  }
  if (!isValidReplayObject(replay)) {
    return { ok: false, error: '周赛回放数据结构无效' };
  }
  if (
    replay.options !== undefined &&
    (!replay.options || typeof replay.options !== 'object' || Array.isArray(replay.options))
  ) {
    return { ok: false, error: '周赛回放配置字段无效' };
  }
  const cfg = getWeeklyChallengeConfig(weekKey);
  if (replay.seed !== cfg.seed) {
    return { ok: false, error: `周赛种子不匹配（应为 #${cfg.seed}）` };
  }
  const opt = replay.options;
  const mapId = opt?.mapId ?? DEFAULT_MAP_ID;
  const validMap = allowLegacyRuleset ? isValidHistoricalWeeklyMapId(weekKey, mapId) : mapId === cfg.mapId;
  if (!validMap) {
    return { ok: false, error: '周赛山道地图与本周官方题面不符' };
  }
  const diffId = opt?.difficulty ?? DEFAULT_DIFFICULTY_ID;
  if (diffId !== DEFAULT_DIFFICULTY_ID) {
    return { ok: false, error: '周赛仅允许使用标准飞升层级' };
  }
  if (
    opt?.puzzleId !== undefined ||
    opt?.waveSet !== 'm1_full' ||
    opt?.enableDraft !== true ||
    opt?.enableRewards !== true ||
    (opt?.startWave !== undefined && opt.startWave !== 1) ||
    opt?.starterHeroes !== undefined ||
    opt?.starterRunes !== undefined ||
    opt?.bonusTagCounts !== undefined
  ) {
    return { ok: false, error: '回放含非标准调试配置，不计入周赛最佳' };
  }
  if (
    !allowLegacyRuleset &&
    opt?.balanceVersion !== undefined &&
    opt.balanceVersion !== CURRENT_BALANCE_VERSION
  ) {
    return { ok: false, error: '周赛新成绩须在当前平衡版本下提交' };
  }
  if (!isValidWeeklyMutatorPairForWeek(weekKey, opt.weeklyMutators, allowLegacyRuleset)) {
    return { ok: false, error: '周赛特殊规则与本周官方题面不符' };
  }
  if (opt.featuredHeroes !== undefined || opt.featuredRunes !== undefined) {
    return { ok: false, error: '周赛不允许携带置顶卡池加权' };
  }
  if (
    opt.unlockedHeroes !== undefined &&
    !isCanonicalFullOrLegacyPool(
      opt.unlockedHeroes,
      ALL_HERO_IDS,
      LEGACY_CATALOG_HERO_COUNT,
      allowLegacyCatalogPool,
    )
  ) {
    return { ok: false, error: `周赛须使用全 ${ALL_HERO_IDS.length} 英雄标准顺序公平池` };
  }
  if (
    opt.unlockedRunes !== undefined &&
    !isCanonicalFullOrLegacyPool(
      opt.unlockedRunes,
      ALL_RUNE_IDS,
      LEGACY_CATALOG_RUNE_COUNT,
      allowLegacyCatalogPool,
    )
  ) {
    return { ok: false, error: `周赛须使用全 ${ALL_RUNE_IDS.length} 符文标准顺序公平池` };
  }
  return { ok: true };
}

export function getWeeklyChallengeStats(
  data: MetaProgressData,
  currentWeekKey: string,
): WeeklyChallengeStats {
  const records = data.weeklyRecords ?? {};
  const entries = Object.values(records)
    .filter((rec) => WEEK_KEY_PATTERN.test(rec.weekKey))
    .sort((a, b) => b.weekKey.localeCompare(a.weekKey));
  const currentRecord = hasOwn(records, currentWeekKey)
    ? (records[currentWeekKey] ?? null)
    : null;
  return {
    totalWeeksPlayed: entries.length,
    totalWeeksCleared: entries.filter((r) => r.victory).length,
    currentRecord,
    recentRecords: entries.slice(0, 6),
  };
}

/**
 * Re-executes the submitted replay at 60Hz and confirms it matches the official weekly
 * seed, map, fair full hero/rune pool, exact 2 rotating special rules, standard ruleset,
 * and expected stateHash before accepting any local Weekly Challenge best record.
 */
export function verifyWeeklyRunSubmission(
  weekKey: string,
  replay: SimReplay,
  stateHash: string,
): WeeklyVerifyResult {
  // Enforce current week's official rotating weekly mutator ruleset while allowing runs started prior to a
  // purely additive hero/rune catalog expansion (e.g. 40->44->48->52 runes) to finish and certify cleanly.
  const cfgCheck = validateWeeklyReplayConfig(weekKey, replay, { allowLegacyCatalogPool: true });
  if (!cfgCheck.ok) {
    return { ok: false, error: cfgCheck.error };
  }
  if (typeof stateHash !== 'string' || stateHash.trim().length === 0) {
    return { ok: false, error: '缺少回放校验哈希' };
  }

  const ver = RunelineSim.verifyReplay(replay, stateHash.trim());
  if (!ver.ok || !ver.hashMatched) {
    return { ok: false, error: ver.error ?? '60Hz 回放复核未通过' };
  }
  if (!ver.isStandardRules) {
    return { ok: false, error: '回放含非标准调试配置，不计入周赛最佳' };
  }
  if (ver.endlessMode) {
    return { ok: false, error: '无尽续战记录不覆盖周赛 30 波正赛最佳' };
  }
  if (ver.phase === 'draft' || replay.totalTicks <= 0) {
    return { ok: false, error: '尚未进入战斗（0 帧/点将阶段），不计入周赛最佳' };
  }
  if (ver.phase !== 'victory' && ver.phase !== 'defeat' && ver.wave <= 1) {
    return { ok: false, error: '仅支持完赛或至少通过第 1 波的周赛回放参与成绩认证' };
  }
  return { ok: true, verified: ver };
}

export function serializeReplayBundle(
  replay: SimReplay,
  stateHash: string,
  balanceVersion?: number,
): string {
  const innerBv = replay.options?.balanceVersion;
  if (innerBv !== undefined && !isValidBalanceVersion(innerBv)) {
    throw new RangeError(`Invalid replay options.balanceVersion: ${String(innerBv)}`);
  }
  if (balanceVersion !== undefined && !isValidBalanceVersion(balanceVersion)) {
    throw new RangeError(`Invalid replay balanceVersion: ${String(balanceVersion)}`);
  }
  const resolvedBv = balanceVersion ?? innerBv ?? CURRENT_BALANCE_VERSION;
  if (innerBv !== undefined && resolvedBv !== innerBv) {
    throw new RangeError(
      `Conflicting replay balanceVersion (${String(balanceVersion)}) vs options.balanceVersion (${innerBv})`,
    );
  }
  const bundle: ReplayBundle = {
    version: 1,
    balanceVersion: resolvedBv,
    stateHash,
    replay,
  };
  return JSON.stringify(bundle);
}

function attachBalanceVersionMeta(
  res: ReplayVerifyResult,
  balanceVersion: number,
): ReplayJsonVerifyResult {
  const resolved = resolveBalanceVersion(balanceVersion);
  const notice = formatBalanceVersionNotice(resolved);
  return {
    ...res,
    balanceVersion: resolved,
    balanceMismatch: notice !== null,
    ...(notice ? { balanceNotice: notice } : {}),
  };
}

const MAX_REPLAY_JSON_CHARS = 512_000;

export function parseAndVerifyReplayJson(
  rawJson: string,
  overrideExpectedHash?: string,
): ReplayJsonVerifyResult {
  try {
    if (typeof rawJson !== 'string' || rawJson.length > MAX_REPLAY_JSON_CHARS) {
      return {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        isStandardRules: false,
        error: '回放内容体积超出安全上限',
      };
    }
    const trimmed = rawJson.trim();
    if (isReplayShareCode(trimmed)) {
      const decoded = decodeReplayShareCode(trimmed);
      if (!decoded.ok) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          isStandardRules: false,
          error: decoded.error,
        };
      }
      const expected =
        overrideExpectedHash !== undefined ? overrideExpectedHash.trim() : decoded.bundle.stateHash;
      const decodedBv = decoded.bundle.balanceVersion ?? LEGACY_BALANCE_VERSION;
      return attachBalanceVersionMeta(
        RunelineSim.verifyReplay(decoded.bundle.replay, expected, decodedBv),
        decodedBv,
      );
    }

    const parsed = JSON.parse(trimmed) as Partial<ReplayBundle & SimReplay>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        error: '回放内容不是有效 JSON 对象',
      };
    }

    const isBundleShape =
      Object.prototype.hasOwnProperty.call(parsed, 'replay') ||
      parsed.version !== undefined;
    if (isBundleShape) {
      if (!parsed.replay || typeof parsed.replay !== 'object' || Array.isArray(parsed.replay)) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          error: '回放包缺少有效 replay 字段',
        };
      }
      if (parsed.balanceVersion !== undefined && !isValidBalanceVersion(parsed.balanceVersion)) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          error: '回放包平衡版本号无效',
        };
      }
      if (
        overrideExpectedHash === undefined &&
        (typeof parsed.stateHash !== 'string' ||
          parsed.stateHash.trim().length === 0 ||
          parsed.stateHash.length > 64)
      ) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          error: '回放包缺少非空 stateHash 校验摘要',
        };
      }
      const optRes = sanitizeReplayOptions(parsed.replay.options);
      if (!optRes.ok) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          isStandardRules: false,
          error: optRes.error,
        };
      }
      const cleanReplay: SimReplay = {
        seed: parsed.replay.seed,
        totalTicks: parsed.replay.totalTicks,
        commands: parsed.replay.commands,
        ...(optRes.options ? { options: optRes.options } : {}),
      };
      if (
        parsed.balanceVersion !== undefined &&
        optRes.options?.balanceVersion !== undefined &&
        parsed.balanceVersion !== optRes.options.balanceVersion
      ) {
        return {
          ok: false,
          stateHash: '',
          phase: 'prep',
          wave: 0,
          totalWaves: 0,
          baseHp: 0,
          victory: false,
          hashMatched: false,
          isStandardRules: false,
          error: '回放包与 options 中的平衡版本号不一致',
        };
      }
      const expected =
        overrideExpectedHash !== undefined ? overrideExpectedHash.trim() : parsed.stateHash!.trim();
      const bundleBv =
        parsed.balanceVersion ?? optRes.options?.balanceVersion ?? LEGACY_BALANCE_VERSION;
      return attachBalanceVersionMeta(
        RunelineSim.verifyReplay(cleanReplay, expected, bundleBv),
        bundleBv,
      );
    }

    // Raw SimReplay without ReplayBundle wrapper must provide an explicit expected hash
    if (overrideExpectedHash === undefined || overrideExpectedHash.trim().length === 0) {
      return {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        isStandardRules: false,
        error: '缺少 stateHash 校验摘要（请粘贴含 stateHash 的完整回放码）',
      };
    }
    const rawOptRes = sanitizeReplayOptions((parsed as Partial<SimReplay>).options);
    if (!rawOptRes.ok) {
      return {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        isStandardRules: false,
        error: rawOptRes.error,
      };
    }
    const cleanRawReplay: SimReplay = {
      seed: (parsed as SimReplay).seed,
      totalTicks: (parsed as SimReplay).totalTicks,
      commands: (parsed as SimReplay).commands,
      ...(rawOptRes.options ? { options: rawOptRes.options } : {}),
    };
    const rawVerify = RunelineSim.verifyReplay(cleanRawReplay, overrideExpectedHash.trim());
    return cleanRawReplay.options?.balanceVersion !== undefined
      ? attachBalanceVersionMeta(rawVerify, cleanRawReplay.options.balanceVersion)
      : rawVerify;
  } catch (err) {
    return {
      ok: false,
      stateHash: '',
      phase: 'prep',
      wave: 0,
      totalWaves: 0,
      baseHp: 0,
      victory: false,
      hashMatched: false,
      error: err instanceof Error ? `JSON 解析失败：${err.message}` : 'JSON 解析失败',
    };
  }
}

export const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TAG_SET = new Set<string>(ALL_TAGS);

function safeNonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function hasConsistentRecordBalanceVersion(
  topBv: number | undefined,
  innerBv: number | undefined,
): boolean {
  return topBv === undefined || innerBv === undefined || topBv === innerBv;
}

function normalizeRecordBalanceVersion(
  topBv: number | undefined,
  innerBv: number | undefined,
): number | undefined {
  if (topBv !== undefined && isValidBalanceVersion(topBv)) return topBv;
  if (innerBv !== undefined && isValidBalanceVersion(innerBv)) return innerBv;
  return undefined;
}

function isValidReplayObject(v: unknown): v is SimReplay {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Partial<SimReplay>;
  return (
    typeof r.seed === 'number' &&
    Number.isFinite(r.seed) &&
    typeof r.totalTicks === 'number' &&
    Number.isInteger(r.totalTicks) &&
    r.totalTicks >= 0 &&
    Array.isArray(r.commands) &&
    sanitizeReplayOptions(r.options).ok
  );
}

export function isValidRunRecord(r: unknown): r is RunRecord {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const rec = r as Partial<RunRecord>;
  return (
    typeof rec.id === 'string' &&
    rec.id.trim().length > 0 &&
    rec.id.length <= 128 &&
    typeof rec.timestamp === 'number' &&
    Number.isFinite(rec.timestamp) &&
    (rec.mode === 'standard' || rec.mode === 'daily' || rec.mode === 'weekly') &&
    (rec.dailyDate === undefined ||
      (typeof rec.dailyDate === 'string' && DATE_KEY_PATTERN.test(rec.dailyDate))) &&
    (rec.weeklyKey === undefined ||
      (typeof rec.weeklyKey === 'string' && WEEK_KEY_PATTERN.test(rec.weeklyKey))) &&
    (rec.weeklyMutators === undefined ||
      (Array.isArray(rec.weeklyMutators) &&
        rec.weeklyMutators.every((m: unknown) => isValidWeeklyMutatorId(m)))) &&
    (rec.endless === undefined || typeof rec.endless === 'boolean') &&
    (rec.endlessPacts === undefined ||
      (Array.isArray(rec.endlessPacts) &&
        rec.endlessPacts.length <= 64 &&
        rec.endlessPacts.every((p: unknown) => isValidEndlessPactId(p)))) &&
    (rec.mapId === undefined || isValidMapId(rec.mapId)) &&
    (rec.difficulty === undefined || isValidDifficultyId(rec.difficulty)) &&
    typeof rec.seed === 'number' &&
    Number.isFinite(rec.seed) &&
    typeof rec.victory === 'boolean' &&
    isNonNegInt(rec.waveReached) &&
    isNonNegInt(rec.totalWaves) &&
    rec.totalWaves >= 1 &&
    isNonNegInt(rec.baseHp) &&
    isNonNegInt(rec.enemiesKilled) &&
    isNonNegInt(rec.ultCasts) &&
    isNonNegInt(rec.perfectUlts) &&
    typeof rec.stateHash === 'string' &&
    rec.stateHash.trim().length > 0 &&
    rec.stateHash.length <= 64 &&
    (rec.balanceVersion === undefined || isValidBalanceVersion(rec.balanceVersion)) &&
    Array.isArray(rec.heroes) &&
    rec.heroes.every(
      (h: unknown) =>
        Boolean(h) &&
        typeof (h as RunCompHero).id === 'string' &&
        hasOwn(HERO_DEFS, (h as RunCompHero).id) &&
        ((h as RunCompHero).star === 1 ||
          (h as RunCompHero).star === 2 ||
          (h as RunCompHero).star === 3),
    ) &&
    Array.isArray(rec.runes) &&
    rec.runes.every(
      (rid: unknown) => typeof rid === 'string' && hasOwn(RUNE_DEFS, rid),
    ) &&
    Array.isArray(rec.synergies) &&
    rec.synergies.every(
      (s: unknown) =>
        Boolean(s) &&
        typeof (s as RunSynergyBadge).tag === 'string' &&
        VALID_TAG_SET.has((s as RunSynergyBadge).tag) &&
        ((s as RunSynergyBadge).tier === 2 ||
          (s as RunSynergyBadge).tier === 4 ||
          (s as RunSynergyBadge).tier === 6),
    ) &&
    isValidReplayObject(rec.replay) &&
    hasConsistentRecordBalanceVersion(rec.balanceVersion, rec.replay.options?.balanceVersion)
  );
}

export function isValidDailyRecord(key: string, v: unknown): v is DailyBestRecord {
  if (!DATE_KEY_PATTERN.test(key) || !v || typeof v !== 'object' || Array.isArray(v)) return false;
  const d = v as Partial<DailyBestRecord>;
  return (
    d.dateKey === key &&
    typeof d.seed === 'number' &&
    Number.isFinite(d.seed) &&
    d.seed === getDailyChallengeSeed(key) &&
    (d.mapId === undefined || isValidHistoricalDailyMapId(key, d.mapId)) &&
    typeof d.victory === 'boolean' &&
    isNonNegInt(d.totalWaves) &&
    d.totalWaves >= 1 &&
    isNonNegInt(d.waveReached) &&
    d.waveReached >= 1 &&
    d.waveReached <= d.totalWaves &&
    isNonNegInt(d.baseHp) &&
    isNonNegInt(d.perfectUlts) &&
    typeof d.stateHash === 'string' &&
    d.stateHash.trim().length > 0 &&
    d.stateHash.length <= 64 &&
    typeof d.updatedAt === 'number' &&
    Number.isFinite(d.updatedAt)
  );
}

function pruneDailyRecords(
  records: Readonly<Record<string, DailyBestRecord>>,
): Record<string, DailyBestRecord> {
  const keys = Object.keys(records)
    .filter((k) => DATE_KEY_PATTERN.test(k))
    .sort()
    .slice(-MAX_DAILY_RECORDS);
  const out: Record<string, DailyBestRecord> = Object.create(null);
  for (const k of keys) {
    const rec = records[k];
    if (rec) out[k] = rec;
  }
  return { ...out };
}

export function isValidWeeklyRecord(key: string, v: unknown): v is WeeklyBestRecord {
  if (!WEEK_KEY_PATTERN.test(key) || !v || typeof v !== 'object' || Array.isArray(v)) return false;
  const w = v as Partial<WeeklyBestRecord>;
  const cfg = getWeeklyChallengeConfig(key);
  if (!isValidWeeklyMutatorPairForWeek(key, w.mutators, true)) return false;
  const repMutators = w.replay?.options?.weeklyMutators;
  const repMapId = w.replay?.options?.mapId ?? DEFAULT_MAP_ID;
  return (
    w.weekKey === key &&
    typeof w.seed === 'number' &&
    Number.isFinite(w.seed) &&
    w.seed === cfg.seed &&
    isValidHistoricalWeeklyMapId(key, w.mapId) &&
    repMapId === w.mapId &&
    matchesMutatorPair(repMutators, w.mutators) &&
    typeof w.victory === 'boolean' &&
    typeof w.totalWaves === 'number' &&
    Number.isInteger(w.totalWaves) &&
    w.totalWaves > 0 &&
    typeof w.waveReached === 'number' &&
    Number.isInteger(w.waveReached) &&
    w.waveReached >= 1 &&
    w.waveReached <= w.totalWaves &&
    typeof w.baseHp === 'number' &&
    Number.isInteger(w.baseHp) &&
    w.baseHp >= 0 &&
    (w.victory || w.baseHp === 0) &&
    typeof w.perfectUlts === 'number' &&
    Number.isInteger(w.perfectUlts) &&
    w.perfectUlts >= 0 &&
    typeof w.stateHash === 'string' &&
    WEEKLY_STATE_HASH_PATTERN.test(w.stateHash) &&
    (w.balanceVersion === undefined || isValidBalanceVersion(w.balanceVersion)) &&
    w.verified === true &&
    typeof w.updatedAt === 'number' &&
    Number.isFinite(w.updatedAt) &&
    validateWeeklyReplayConfig(key, w.replay, { allowLegacyRuleset: true }).ok &&
    hasConsistentRecordBalanceVersion(w.balanceVersion, w.replay?.options?.balanceVersion)
  );
}

function pruneWeeklyRecords(
  records: Readonly<Record<string, WeeklyBestRecord>>,
  maxCount = MAX_WEEKLY_RECORDS,
): Record<string, WeeklyBestRecord> {
  const keys = Object.keys(records)
    .filter((k) => WEEK_KEY_PATTERN.test(k))
    .sort()
    .slice(-maxCount);
  const out: Record<string, WeeklyBestRecord> = Object.create(null);
  for (const k of keys) {
    const rec = records[k];
    if (rec) out[k] = rec;
  }
  return { ...out };
}

function isBetterWeeklyScore(
  next: WeeklyBestRecord,
  prev: WeeklyBestRecord | undefined,
): boolean {
  if (!prev) return true;
  if (next.victory !== prev.victory) return next.victory;
  if (next.waveReached !== prev.waveReached) return next.waveReached > prev.waveReached;
  if (next.baseHp !== prev.baseHp) return next.baseHp > prev.baseHp;
  return next.perfectUlts > prev.perfectUlts;
}

export function isValidPuzzleRecord(key: string, raw: unknown): raw is PuzzleBestRecord {
  if (!isValidPuzzleId(key) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return false;
  }
  const r = raw as Partial<PuzzleBestRecord>;
  const def = getPuzzleDef(key);
  if (!def) return false;
  if (
    r.puzzleId !== key ||
    typeof r.baseHp !== 'number' ||
    !Number.isInteger(r.baseHp) ||
    r.baseHp < 1 ||
    r.baseHp > def.baseHp ||
    r.maxBaseHp !== def.baseHp ||
    typeof r.perfectUlts !== 'number' ||
    !Number.isInteger(r.perfectUlts) ||
    r.perfectUlts < 0 ||
    typeof r.totalTicks !== 'number' ||
    !Number.isInteger(r.totalTicks) ||
    r.totalTicks < 0 ||
    typeof r.stateHash !== 'string' ||
    !WEEKLY_STATE_HASH_PATTERN.test(r.stateHash) ||
    (r.balanceVersion !== undefined && !isValidBalanceVersion(r.balanceVersion)) ||
    typeof r.updatedAt !== 'number' ||
    !Number.isFinite(r.updatedAt) ||
    !isValidReplayObject(r.replay) ||
    !hasConsistentRecordBalanceVersion(r.balanceVersion, r.replay.options?.balanceVersion) ||
    r.replay.seed !== def.seed ||
    r.replay.options?.puzzleId !== key ||
    r.replay.totalTicks !== r.totalTicks
  ) {
    return false;
  }
  return true;
}

function isBetterPuzzleScore(
  next: PuzzleBestRecord,
  prev: PuzzleBestRecord | undefined,
): boolean {
  if (!prev) return true;
  if (next.baseHp !== prev.baseHp) return next.baseHp > prev.baseHp;
  if (next.perfectUlts !== prev.perfectUlts) return next.perfectUlts > prev.perfectUlts;
  return next.totalTicks < prev.totalTicks;
}

function defaultMetaData(): MetaProgressData {
  return {
    version: 1,
    totalRuns: 0,
    victories: 0,
    bestWave: 0,
    bestEndlessWave: 0,
    bestEndlessByDifficulty: {},
    bestEndlessByMap: {},
    claimedEndlessMilestones: [],
    bestVictoryHp: 0,
    totalKills: 0,
    totalPerfectUlts: 0,
    totalBossInterrupts: 0,
    hasThreeStarHero: false,
    hasSixTierSynergy: false,
    hasFlawlessVictory: false,
    bestRunPerfectUlts: 0,
    bestRunPacts: 0,
    inkShards: STARTER_INK_SHARDS,
    unlockAllOverride: false,
    unlockedMilestones: [],
    manualUnlockedHeroes: [],
    pendingSpotlightHeroes: [],
    manualUnlockedRunes: [],
    pendingSpotlightRunes: [],
    pendingSpotlightDifficulties: [],
    clearedDifficulties: [],
    discoveredHeroes: [],
    discoveredRunes: [],
    discoveredEnemies: [],
    discoveredPacts: [],
    unlockedAchievements: [],
    completedPuzzles: [],
    puzzleRecords: {},
    recentRuns: [],
    dailyRecords: {},
    weeklyRecords: {},
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted environments
  }
  return null;
}

function isBetterDailyScore(next: DailyBestRecord, prev: DailyBestRecord | undefined): boolean {
  if (!prev) return true;
  if (next.victory !== prev.victory) return next.victory;
  if (next.waveReached !== prev.waveReached) return next.waveReached > prev.waveReached;
  if (next.baseHp !== prev.baseHp) return next.baseHp > prev.baseHp;
  return next.perfectUlts > prev.perfectUlts;
}

export class MetaProgressStore {
  private readonly storage: StorageLike | null;
  private data: MetaProgressData;
  private discoveredHeroSet = new Set<HeroId>();
  private discoveredRuneSet = new Set<RuneId>();
  private discoveredEnemySet = new Set<EnemyId>();
  private discoveredPactSet = new Set<EndlessPactId>();
  private unlockedAchievementSet = new Set<AchievementId>();
  private hasPendingRetroactiveAchievement = false;
  private cachedUnlockedForData: MetaProgressData | null = null;
  private cachedUnlockedHeroCount = 0;
  private cachedUnlockedRuneCount = 0;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.data = this.load();
    this.syncDiscoveryCaches();
  }

  private syncDiscoveryCaches(): void {
    this.discoveredHeroSet = new Set<HeroId>(this.data.discoveredHeroes);
    this.discoveredRuneSet = new Set<RuneId>(this.data.discoveredRunes);
    this.discoveredEnemySet = new Set<EnemyId>(this.data.discoveredEnemies);
    this.discoveredPactSet = new Set<EndlessPactId>(this.data.discoveredPacts);
    this.unlockedAchievementSet = new Set<AchievementId>(this.data.unlockedAchievements);
    this.hasPendingRetroactiveAchievement = evaluateAchievements(this.data).length > 0;
  }

  getData(): MetaProgressData {
    return this.data;
  }

  /**
   * Atomically replaces persisted meta progress with an already-validated backup payload.
   * Returns false without mutating memory or storage if the write fails (e.g. quota error).
   */
  replaceDataStrict(nextData: MetaProgressData): boolean {
    const serialized = JSON.stringify(nextData);
    if (this.storage) {
      try {
        this.storage.setItem(META_STORAGE_KEY, serialized);
      } catch {
        return false;
      }
    }
    this.data = nextData;
    this.syncDiscoveryCaches();
    return true;
  }

  getStorage(): StorageLike | null {
    return this.storage;
  }

  private getPermanentlyUnlockedHeroSet(): Set<HeroId> {
    const set = new Set<HeroId>(STARTER_UNLOCKED_HEROES);
    for (const mid of this.data.unlockedMilestones) {
      const def = MILESTONE_BY_ID[mid];
      if (!def) continue;
      for (const h of def.rewardHeroes) set.add(h);
    }
    for (const h of this.data.manualUnlockedHeroes) {
      if (LOCKED_HERO_SET.has(h)) set.add(h);
    }
    return set;
  }

  getUnlockedHeroes(): readonly HeroId[] {
    if (this.data.unlockAllOverride) return ALL_HERO_IDS;
    const set = this.getPermanentlyUnlockedHeroSet();
    return ALL_HERO_IDS.filter((id) => set.has(id));
  }

  private ensureUnlockedCountsCached(): void {
    if (this.cachedUnlockedForData === this.data) return;
    this.cachedUnlockedForData = this.data;
    if (this.data.unlockAllOverride) {
      this.cachedUnlockedHeroCount = ALL_HERO_IDS.length;
      this.cachedUnlockedRuneCount = ALL_RUNE_IDS.length;
    } else {
      this.cachedUnlockedHeroCount = this.getPermanentlyUnlockedHeroSet().size;
      this.cachedUnlockedRuneCount = this.getPermanentlyUnlockedRuneSet().size;
    }
  }

  getUnlockedHeroCount(): number {
    this.ensureUnlockedCountsCached();
    return this.cachedUnlockedHeroCount;
  }

  getUnlockedRuneCount(): number {
    this.ensureUnlockedCountsCached();
    return this.cachedUnlockedRuneCount;
  }

  isHeroPermanentlyUnlocked(heroId: HeroId): boolean {
    return this.getPermanentlyUnlockedHeroSet().has(heroId);
  }

  unlockHeroWithShards(heroId: HeroId): UnlockHeroResult {
    const cost = getHeroUnlockCost(heroId);
    if (!hasOwn(HERO_DEFS, heroId) || cost === null || !LOCKED_HERO_SET.has(heroId)) {
      return {
        ok: false,
        heroId,
        cost: 0,
        remainingShards: this.data.inkShards,
        reason: '该英雄无需墨晶解锁',
      };
    }
    if (this.isHeroPermanentlyUnlocked(heroId)) {
      return {
        ok: false,
        heroId,
        cost,
        remainingShards: this.data.inkShards,
        reason: '该英雄已永久解锁',
      };
    }
    if (this.data.inkShards < cost) {
      return {
        ok: false,
        heroId,
        cost,
        remainingShards: this.data.inkShards,
        reason: `墨晶不足（需要 ${cost}，当前 ${this.data.inkShards}）`,
      };
    }
    const nextShards = this.data.inkShards - cost;
    const nextManualSet = new Set<HeroId>(this.data.manualUnlockedHeroes);
    nextManualSet.add(heroId);
    const nextSpotlight = [
      heroId,
      ...this.data.pendingSpotlightHeroes.filter((id) => id !== heroId),
    ];
    this.data = {
      ...this.data,
      inkShards: nextShards,
      manualUnlockedHeroes: ALL_HERO_IDS.filter((id) => nextManualSet.has(id)),
      pendingSpotlightHeroes: nextSpotlight,
    };
    this.save();
    return {
      ok: true,
      heroId,
      cost,
      remainingShards: nextShards,
    };
  }

  getPendingSpotlightHeroes(): readonly HeroId[] {
    const permUnlocked = this.getPermanentlyUnlockedHeroSet();
    return this.data.pendingSpotlightHeroes.filter(
      (id) => LOCKED_HERO_SET.has(id) && permUnlocked.has(id),
    );
  }

  markSpotlightHeroesSeen(heroIds: readonly HeroId[]): void {
    if (heroIds.length === 0 || this.data.pendingSpotlightHeroes.length === 0) return;
    const seen = new Set<HeroId>(heroIds);
    const remaining = this.data.pendingSpotlightHeroes.filter((id) => !seen.has(id));
    if (remaining.length === this.data.pendingSpotlightHeroes.length) return;
    this.data = { ...this.data, pendingSpotlightHeroes: remaining };
    this.save();
  }

  private getPermanentlyUnlockedRuneSet(): Set<RuneId> {
    const set = new Set<RuneId>(STARTER_UNLOCKED_RUNES);
    for (const mid of this.data.unlockedMilestones) {
      const def = MILESTONE_BY_ID[mid];
      if (!def) continue;
      for (const r of def.rewardRunes) set.add(r);
    }
    for (const r of this.data.manualUnlockedRunes) {
      if (LOCKED_RUNE_SET.has(r)) set.add(r);
    }
    return set;
  }

  getUnlockedRunes(): readonly RuneId[] {
    if (this.data.unlockAllOverride) return ALL_RUNE_IDS;
    const set = this.getPermanentlyUnlockedRuneSet();
    return ALL_RUNE_IDS.filter((id) => set.has(id));
  }

  isRunePermanentlyUnlocked(runeId: RuneId): boolean {
    return this.getPermanentlyUnlockedRuneSet().has(runeId);
  }

  unlockRuneWithShards(runeId: RuneId): UnlockRuneResult {
    const cost = getRuneUnlockCost(runeId);
    if (!hasOwn(RUNE_DEFS, runeId) || cost === null || !LOCKED_RUNE_SET.has(runeId)) {
      return {
        ok: false,
        runeId,
        cost: 0,
        remainingShards: this.data.inkShards,
        reason: '该符文无需墨晶解锁',
      };
    }
    if (this.isRunePermanentlyUnlocked(runeId)) {
      return {
        ok: false,
        runeId,
        cost,
        remainingShards: this.data.inkShards,
        reason: '该符文已永久解锁',
      };
    }
    if (this.data.inkShards < cost) {
      return {
        ok: false,
        runeId,
        cost,
        remainingShards: this.data.inkShards,
        reason: `墨晶不足（需要 ${cost}，当前 ${this.data.inkShards}）`,
      };
    }
    const nextShards = this.data.inkShards - cost;
    const nextManualSet = new Set<RuneId>(this.data.manualUnlockedRunes);
    nextManualSet.add(runeId);
    const nextSpotlight = [
      runeId,
      ...this.data.pendingSpotlightRunes.filter((id) => id !== runeId),
    ];
    this.data = {
      ...this.data,
      inkShards: nextShards,
      manualUnlockedRunes: ALL_RUNE_IDS.filter((id) => nextManualSet.has(id)),
      pendingSpotlightRunes: nextSpotlight,
    };
    this.save();
    return {
      ok: true,
      runeId,
      cost,
      remainingShards: nextShards,
    };
  }

  getPendingSpotlightRunes(): readonly RuneId[] {
    const permUnlocked = this.getPermanentlyUnlockedRuneSet();
    return this.data.pendingSpotlightRunes.filter(
      (id) => LOCKED_RUNE_SET.has(id) && permUnlocked.has(id),
    );
  }

  markSpotlightRunesSeen(runeIds: readonly RuneId[]): void {
    if (runeIds.length === 0 || this.data.pendingSpotlightRunes.length === 0) return;
    const seen = new Set<RuneId>(runeIds);
    const remaining = this.data.pendingSpotlightRunes.filter((id) => !seen.has(id));
    if (remaining.length === this.data.pendingSpotlightRunes.length) return;
    this.data = { ...this.data, pendingSpotlightRunes: remaining };
    this.save();
  }

  getPendingSpotlightDifficulties(): readonly DifficultyId[] {
    if (this.data.unlockAllOverride) return [];
    return this.data.pendingSpotlightDifficulties.filter(
      (id) => id !== 'normal' && isDifficultyUnlocked(this.data, id),
    );
  }

  markSpotlightDifficultySeen(difficulty: DifficultyId): void {
    if (this.data.pendingSpotlightDifficulties.length === 0) return;
    const remaining = this.data.pendingSpotlightDifficulties.filter((id) => id !== difficulty);
    if (remaining.length === this.data.pendingSpotlightDifficulties.length) return;
    this.data = { ...this.data, pendingSpotlightDifficulties: remaining };
    this.save();
  }

  isMilestoneUnlocked(id: MilestoneId): boolean {
    return this.data.unlockedMilestones.includes(id);
  }

  getDailyRecord(dateKey: string): DailyBestRecord | null {
    return hasOwn(this.data.dailyRecords, dateKey) ? (this.data.dailyRecords[dateKey] ?? null) : null;
  }

  setUnlockAllOverride(enabled: boolean): void {
    if (this.data.unlockAllOverride === enabled) return;
    this.data = { ...this.data, unlockAllOverride: enabled };
    this.save();
  }

  resetProgress(): void {
    this.data = defaultMetaData();
    this.syncDiscoveryCaches();
    this.save();
  }

  recordLiveDiscovery(
    snapshot: SimSnapshot,
    events: readonly SimEvent[] = [],
    options?: LiveDiscoveryOptions,
  ): LiveDiscoveryOutcome {
    let newlyDiscoveredHeroes: HeroId[] | null = null;
    let hasThreeStarNow = this.data.hasThreeStarHero;
    for (let i = 0; i < snapshot.heroes.length; i++) {
      const h = snapshot.heroes[i]!;
      if (!this.discoveredHeroSet.has(h.id) && hasOwn(HERO_DEFS, h.id)) {
        this.discoveredHeroSet.add(h.id);
        (newlyDiscoveredHeroes ??= []).push(h.id);
      }
      if (h.star === 3) hasThreeStarNow = true;
    }
    for (let i = 0; i < snapshot.bench.length; i++) {
      const b = snapshot.bench[i]!;
      if (!this.discoveredHeroSet.has(b.id) && hasOwn(HERO_DEFS, b.id)) {
        this.discoveredHeroSet.add(b.id);
        (newlyDiscoveredHeroes ??= []).push(b.id);
      }
      if (b.star === 3) hasThreeStarNow = true;
    }

    let newlyDiscoveredRunes: RuneId[] | null = null;
    for (let i = 0; i < snapshot.runes.length; i++) {
      const r = snapshot.runes[i]!;
      if (!this.discoveredRuneSet.has(r) && hasOwn(RUNE_DEFS, r)) {
        this.discoveredRuneSet.add(r);
        (newlyDiscoveredRunes ??= []).push(r);
      }
    }

    let newlyDiscoveredEnemies: EnemyId[] | null = null;
    const shouldScanEnemies = options?.scanEnemies !== false;
    if (shouldScanEnemies && this.discoveredEnemySet.size < ALL_ENEMY_IDS.length) {
      for (let i = 0; i < snapshot.enemies.length; i++) {
        const eType = snapshot.enemies[i]!.type;
        if (!this.discoveredEnemySet.has(eType) && hasOwn(ENEMY_DEFS, eType)) {
          this.discoveredEnemySet.add(eType);
          (newlyDiscoveredEnemies ??= []).push(eType);
        }
      }
    }
    let bossInterruptDelta = 0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (ev.type === 'boss_interrupted') {
        bossInterruptDelta += 1;
      }
      if (
        (ev.type === 'enemy_killed' ||
          ev.type === 'enemy_leaked' ||
          ev.type === 'boss_skill' ||
          ev.type === 'boss_interrupted') &&
        this.discoveredEnemySet.size < ALL_ENEMY_IDS.length &&
        !this.discoveredEnemySet.has(ev.enemyType) &&
        hasOwn(ENEMY_DEFS, ev.enemyType)
      ) {
        this.discoveredEnemySet.add(ev.enemyType);
        (newlyDiscoveredEnemies ??= []).push(ev.enemyType);
      }
    }

    let newlyDiscoveredPacts: EndlessPactId[] | null = null;
    for (let i = 0; i < snapshot.endlessPacts.length; i++) {
      const p = snapshot.endlessPacts[i]!;
      if (!this.discoveredPactSet.has(p) && isValidEndlessPactId(p)) {
        this.discoveredPactSet.add(p);
        (newlyDiscoveredPacts ??= []).push(p);
      }
    }

    let hasSixSynergyNow = this.data.hasSixTierSynergy;
    if (!hasSixSynergyNow) {
      for (let i = 0; i < snapshot.synergies.length; i++) {
        if (snapshot.synergies[i]!.activeTier === 6) {
          hasSixSynergyNow = true;
          break;
        }
      }
    }

    const nextBestRunPacts = Math.max(this.data.bestRunPacts, snapshot.endlessPacts.length);
    const nextBossInterrupts = this.data.totalBossInterrupts + bossInterruptDelta;
    const baseStateChanged =
      newlyDiscoveredHeroes !== null ||
      newlyDiscoveredRunes !== null ||
      newlyDiscoveredEnemies !== null ||
      newlyDiscoveredPacts !== null ||
      bossInterruptDelta > 0 ||
      hasThreeStarNow !== this.data.hasThreeStarHero ||
      hasSixSynergyNow !== this.data.hasSixTierSynergy ||
      nextBestRunPacts !== this.data.bestRunPacts;

    const alreadyCountedPerfect = safeNonNegInt(options?.alreadyCountedPerfectUlts);
    const deltaRunPerfect = Math.max(0, snapshot.stats.perfectUlts - alreadyCountedPerfect);
    // RunelineSim advances `wave` BEFORE transitioning into 'reward' (and into wave 31 on enter_endless),
    // so cleared wave count is always `wave - 1` outside final 'victory'.
    const liveWaveCleared =
      snapshot.phase === 'victory' ? snapshot.totalWaves : Math.max(0, snapshot.wave - 1);
    const liveTotalPerfectUlts = this.data.totalPerfectUlts + deltaRunPerfect;
    const liveEndlessWave =
      snapshot.endlessMode && snapshot.wave > snapshot.totalWaves ? snapshot.wave : 0;

    // Zero-allocation fast path on no-op combat ticks: skip evaluateAchievements unless
    // state mutated or one of the live-only achievement thresholds is newly met.
    if (!baseStateChanged) {
      const mayUnlockLiveOnly =
        this.hasPendingRetroactiveAchievement ||
        (!this.unlockedAchievementSet.has('ach_first_blood') && liveWaveCleared >= 1) ||
        (!this.unlockedAchievementSet.has('ach_perfect_15_run') &&
          snapshot.stats.perfectUlts >= 15) ||
        (!this.unlockedAchievementSet.has('ach_perfect_100_total') &&
          liveTotalPerfectUlts >= 100) ||
        (!this.unlockedAchievementSet.has('ach_endless_40') && liveEndlessWave >= 40) ||
        (!this.unlockedAchievementSet.has('ach_endless_50') && liveEndlessWave >= 50) ||
        (!this.unlockedAchievementSet.has('ach_endless_twin_boss') && liveEndlessWave >= 51) ||
        (!this.unlockedAchievementSet.has('ach_endless_60') && liveEndlessWave >= 60) ||
        (!this.unlockedAchievementSet.has('ach_mirror_crossing_endless_40') &&
          snapshot.mapId === 'mirror_crossing' &&
          liveEndlessWave >= 40) ||
        (!this.unlockedAchievementSet.has('ach_all_maps_endless_40') &&
          liveEndlessWave >= 40 &&
          ALL_MAP_IDS.every(
            (m) => m === snapshot.mapId || (this.data.bestEndlessByMap?.[m] ?? 0) >= 40,
          ));
      if (!mayUnlockLiveOnly) {
        return EMPTY_LIVE_DISCOVERY;
      }
    }

    const candidateData: MetaProgressData = baseStateChanged
      ? {
          ...this.data,
          totalBossInterrupts: nextBossInterrupts,
          hasThreeStarHero: hasThreeStarNow,
          hasSixTierSynergy: hasSixSynergyNow,
          bestRunPacts: nextBestRunPacts,
          discoveredHeroes:
            newlyDiscoveredHeroes !== null
              ? ALL_HERO_IDS.filter((id) => this.discoveredHeroSet.has(id))
              : this.data.discoveredHeroes,
          discoveredRunes:
            newlyDiscoveredRunes !== null
              ? ALL_RUNE_IDS.filter((id) => this.discoveredRuneSet.has(id))
              : this.data.discoveredRunes,
          discoveredEnemies:
            newlyDiscoveredEnemies !== null
              ? ALL_ENEMY_IDS.filter((id) => this.discoveredEnemySet.has(id))
              : this.data.discoveredEnemies,
          discoveredPacts:
            newlyDiscoveredPacts !== null
              ? ALL_ENDLESS_PACT_IDS.filter((id) => this.discoveredPactSet.has(id))
              : this.data.discoveredPacts,
        }
      : this.data;

    const evalCtx: AchievementEvalContext = {
      liveWaveCleared,
      liveRunPerfectUlts: snapshot.stats.perfectUlts,
      liveTotalPerfectUlts,
      liveHasThreeStar: hasThreeStarNow,
      liveHasSixSynergy: hasSixSynergyNow,
      liveRunPactCount: snapshot.endlessPacts.length,
      liveEndlessWave,
      liveMapId: snapshot.mapId,
    };

    const newlyUnlockedAchievements = evaluateAchievements(candidateData, evalCtx);
    this.hasPendingRetroactiveAchievement = false;
    if (!baseStateChanged && newlyUnlockedAchievements.length === 0) {
      return EMPTY_LIVE_DISCOVERY;
    }

    const achievementShardsEarned = newlyUnlockedAchievements.reduce(
      (sum, a) => sum + a.shardReward,
      0,
    );
    for (const a of newlyUnlockedAchievements) this.unlockedAchievementSet.add(a.id);
    const nextBestRunPerfectUlts = newlyUnlockedAchievements.some(
      (a) => a.id === 'ach_perfect_15_run',
    )
      ? Math.max(candidateData.bestRunPerfectUlts, snapshot.stats.perfectUlts)
      : candidateData.bestRunPerfectUlts;

    this.data = {
      ...candidateData,
      bestRunPerfectUlts: nextBestRunPerfectUlts,
      inkShards: candidateData.inkShards + achievementShardsEarned,
      unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) =>
        this.unlockedAchievementSet.has(id),
      ),
    };
    this.save();

    return {
      newlyDiscoveredHeroes: newlyDiscoveredHeroes ?? EMPTY_LIVE_DISCOVERY.newlyDiscoveredHeroes,
      newlyDiscoveredRunes: newlyDiscoveredRunes ?? EMPTY_LIVE_DISCOVERY.newlyDiscoveredRunes,
      newlyDiscoveredEnemies: newlyDiscoveredEnemies ?? EMPTY_LIVE_DISCOVERY.newlyDiscoveredEnemies,
      newlyDiscoveredPacts: newlyDiscoveredPacts ?? EMPTY_LIVE_DISCOVERY.newlyDiscoveredPacts,
      newlyUnlockedAchievements,
      achievementShardsEarned,
      changed: true,
    };
  }

  recordCompletedRun(input: RecordRunInput): RecordRunOutcome {
    const snap = input.snapshot;
    const isEndlessRun = Boolean(snap.endlessMode);
    const campaignVictory = snap.phase === 'victory';
    const waveReached = campaignVictory ? snap.totalWaves : snap.wave;
    const campaignWave = Math.min(snap.totalWaves, waveReached);
    const timestamp = input.nowMs ?? Date.now();
    const base = input.continuationBase;
    const recordVictory = campaignVictory || (isEndlessRun && waveReached > snap.totalWaves);

    const activeSynergies: RunSynergyBadge[] = snap.synergies
      .filter((s) => s.activeTier > 0)
      .sort((a, b) => b.activeTier - a.activeTier || b.count - a.count)
      .map((s) => ({ tag: s.tag, tier: s.activeTier as 2 | 4 | 6 }));

    const nextTotalRuns = base ? this.data.totalRuns : this.data.totalRuns + 1;
    const record: RunRecord = {
      id: base ? `${base.recordId}-endless` : `${timestamp}-${snap.seed}-${nextTotalRuns}`,
      timestamp,
      mode: input.mode,
      ...(input.dailyDate ? { dailyDate: input.dailyDate } : {}),
      ...(input.weeklyKey ? { weeklyKey: input.weeklyKey } : {}),
      ...(snap.weeklyMutators.length > 0 ? { weeklyMutators: [...snap.weeklyMutators] } : {}),
      ...(isEndlessRun ? { endless: true } : {}),
      ...(isEndlessRun && snap.endlessPacts.length > 0
        ? { endlessPacts: [...snap.endlessPacts] }
        : {}),
      ...(snap.mapId !== DEFAULT_MAP_ID ? { mapId: snap.mapId } : {}),
      ...(snap.difficulty !== DEFAULT_DIFFICULTY_ID ? { difficulty: snap.difficulty } : {}),
      seed: snap.seed,
      victory: recordVictory,
      waveReached,
      totalWaves: snap.totalWaves,
      baseHp: snap.baseHp,
      enemiesKilled: snap.stats.enemiesKilled,
      ultCasts: snap.stats.ultCasts,
      perfectUlts: snap.stats.perfectUlts,
      heroes: snap.heroes.map((h) => ({ id: h.id, star: h.star })),
      runes: [...snap.runes],
      synergies: activeSynergies,
      stateHash: input.stateHash,
      balanceVersion: isValidBalanceVersion(input.replay.options?.balanceVersion)
        ? input.replay.options.balanceVersion
        : CURRENT_BALANCE_VERSION,
      replay: input.replay,
    };

    const prevBestWave = this.data.bestWave;
    const nextBestWave = Math.max(prevBestWave, campaignWave);
    const prevBestEndlessWave = this.data.bestEndlessWave;
    const nextBestEndlessWave =
      isEndlessRun && waveReached > snap.totalWaves
        ? Math.max(prevBestEndlessWave, waveReached)
        : prevBestEndlessWave;
    const nextBestEndlessByDifficulty: Partial<Record<DifficultyId, number>> = {
      ...this.data.bestEndlessByDifficulty,
    };
    const nextBestEndlessByMap: Partial<Record<MapId, number>> = {
      ...(this.data.bestEndlessByMap ?? {}),
    };
    let isNewBestEndlessMapWave = false;
    if (isEndlessRun && waveReached > snap.totalWaves) {
      const prevTierBest = nextBestEndlessByDifficulty[snap.difficulty] ?? 0;
      if (waveReached > prevTierBest) {
        nextBestEndlessByDifficulty[snap.difficulty] = waveReached;
      }
      const prevMapBest = nextBestEndlessByMap[snap.mapId] ?? 0;
      if (waveReached > prevMapBest) {
        nextBestEndlessByMap[snap.mapId] = waveReached;
        isNewBestEndlessMapWave = true;
      }
    }
    const existingEndlessMilestones = new Set<EndlessMilestoneId>(
      this.data.claimedEndlessMilestones ?? [],
    );
    const newlyClaimedEndlessMilestones: EndlessMilestoneDef[] = [];
    if (isEndlessRun && waveReached > snap.totalWaves) {
      for (const def of ENDLESS_MILESTONES) {
        if (!existingEndlessMilestones.has(def.id) && waveReached >= def.targetWave) {
          existingEndlessMilestones.add(def.id);
          newlyClaimedEndlessMilestones.push(def);
        }
      }
    }
    const endlessMilestoneShardsEarned = newlyClaimedEndlessMilestones.reduce(
      (sum, m) => sum + m.shardReward,
      0,
    );
    const deltaKills = base
      ? Math.max(0, snap.stats.enemiesKilled - base.enemiesKilled)
      : snap.stats.enemiesKilled;
    const deltaPerfectUlts = base
      ? Math.max(0, snap.stats.perfectUlts - base.perfectUlts)
      : snap.stats.perfectUlts;
    const nextTotalPerfectUlts = this.data.totalPerfectUlts + deltaPerfectUlts;
    const nextVictories = base ? this.data.victories : this.data.victories + (recordVictory ? 1 : 0);
    const nextBestVictoryHp =
      campaignVictory && !base
        ? Math.max(this.data.bestVictoryHp, snap.baseHp)
        : this.data.bestVictoryHp;

    const prevPermanentHeroes = this.getPermanentlyUnlockedHeroSet();
    const prevPermanentRunes = this.getPermanentlyUnlockedRuneSet();
    const existingMilestones = new Set<MilestoneId>(this.data.unlockedMilestones);
    const newlyUnlockedMilestones: MilestoneDef[] = [];
    const newlyUnlockedHeroes: HeroId[] = [];
    const newlyUnlockedRunes: RuneId[] = [];

    const clearedBoss5 = recordVictory || campaignWave >= 6;
    const checks: Readonly<Record<MilestoneId, boolean>> = {
      reach_wave_5: campaignWave >= 5,
      clear_boss_5: clearedBoss5,
      perfect_ults_10: nextTotalPerfectUlts >= 10,
      reach_wave_15: campaignWave >= 15,
      reach_wave_25: campaignWave >= 25,
      first_victory: nextVictories >= 1,
    };

    for (const def of META_MILESTONES) {
      if (!existingMilestones.has(def.id) && checks[def.id]) {
        existingMilestones.add(def.id);
        newlyUnlockedMilestones.push(def);
        for (const h of def.rewardHeroes) {
          if (!prevPermanentHeroes.has(h)) newlyUnlockedHeroes.push(h);
        }
        for (const r of def.rewardRunes) {
          if (!prevPermanentRunes.has(r)) newlyUnlockedRunes.push(r);
        }
      }
    }

    const ascShardMult = getAscensionShardMult(snap.difficulty);
    const inkShardsEarned = base
      ? Math.round(
          (computeEndlessWaveShards(Math.max(0, waveReached - snap.totalWaves)) +
            computePerfectUltShardBonus(deltaPerfectUlts, true)) *
            ascShardMult,
        )
      : Math.round(
          Math.max(
            20,
            campaignWave * 15 +
              computePerfectUltShardBonus(deltaPerfectUlts, false) +
              (campaignVictory ? 100 : 0),
          ) * ascShardMult,
        ) +
        newlyUnlockedMilestones.length * 30;
    const nextSpotlight = [
      ...newlyUnlockedHeroes,
      ...this.data.pendingSpotlightHeroes.filter((id) => !newlyUnlockedHeroes.includes(id)),
    ];
    const nextSpotlightRunes = [
      ...newlyUnlockedRunes,
      ...this.data.pendingSpotlightRunes.filter((id) => !newlyUnlockedRunes.includes(id)),
    ];

    const nextDailyRecords: Record<string, DailyBestRecord> = { ...this.data.dailyRecords };
    let isNewDailyBest = false;
    if (
      !isEndlessRun &&
      input.mode === 'daily' &&
      input.dailyDate &&
      DATE_KEY_PATTERN.test(input.dailyDate)
    ) {
      const dailyCfg = getDailyChallengeConfig(input.dailyDate);
      const repOpt = input.replay.options;
      const dailyMatchesRules =
        snap.seed === dailyCfg.seed &&
        input.replay.seed === dailyCfg.seed &&
        snap.mapId === dailyCfg.mapId &&
        (repOpt?.mapId ?? DEFAULT_MAP_ID) === dailyCfg.mapId &&
        snap.difficulty === DEFAULT_DIFFICULTY_ID &&
        (repOpt?.difficulty ?? DEFAULT_DIFFICULTY_ID) === DEFAULT_DIFFICULTY_ID &&
        snap.weeklyMutators.length === 0 &&
        (!repOpt?.weeklyMutators || repOpt.weeklyMutators.length === 0) &&
        snap.puzzleId === undefined &&
        repOpt?.puzzleId === undefined &&
        (repOpt?.balanceVersion === undefined || repOpt.balanceVersion === CURRENT_BALANCE_VERSION);
      if (dailyMatchesRules) {
        const candidate: DailyBestRecord = {
          dateKey: input.dailyDate,
          seed: snap.seed,
          mapId: snap.mapId,
          victory: campaignVictory,
          waveReached: campaignWave,
          totalWaves: snap.totalWaves,
          baseHp: snap.baseHp,
          perfectUlts: snap.stats.perfectUlts,
          stateHash: input.stateHash,
          updatedAt: timestamp,
        };
        if (isBetterDailyScore(candidate, nextDailyRecords[input.dailyDate])) {
          nextDailyRecords[input.dailyDate] = candidate;
          isNewDailyBest = true;
        }
      }
    }

    const nextWeeklyRecords: Record<string, WeeklyBestRecord> = { ...this.data.weeklyRecords };
    let isNewWeeklyBest = false;
    let weeklyVerified: boolean | undefined;
    let weeklyVerifyError: string | undefined;
    if (!isEndlessRun && input.mode === 'weekly') {
      const weekKey = input.weeklyKey ?? '';
      const check = verifyWeeklyRunSubmission(weekKey, input.replay, input.stateHash);
      if (check.ok && check.verified) {
        weeklyVerified = true;
        const cfg = getWeeklyChallengeConfig(weekKey);
        const ver = check.verified;
        const verifiedWave = ver.victory ? ver.totalWaves : Math.min(ver.totalWaves, ver.wave);
        const verifiedBaseHp = ver.victory ? ver.baseHp : 0;
        const candidate: WeeklyBestRecord = {
          weekKey,
          seed: cfg.seed,
          mapId: cfg.mapId,
          mutators: cfg.mutators,
          victory: ver.victory,
          waveReached: verifiedWave,
          totalWaves: ver.totalWaves,
          baseHp: verifiedBaseHp,
          perfectUlts: ver.perfectUlts ?? 0,
          stateHash: ver.stateHash,
          balanceVersion: CURRENT_BALANCE_VERSION,
          replay: input.replay,
          verified: true,
          updatedAt: timestamp,
        };
        if (isBetterWeeklyScore(candidate, nextWeeklyRecords[weekKey])) {
          nextWeeklyRecords[weekKey] = candidate;
          isNewWeeklyBest = true;
        }
      } else {
        weeklyVerified = false;
        weeklyVerifyError = check.error ?? '回放复核未通过';
      }
    }

    const wasInkUnlocked = isDifficultyUnlocked(this.data, 'ink_tribulation');
    const wasAbyssUnlocked = isDifficultyUnlocked(this.data, 'abyss_seal');

    const nextClearedSet = new Set<string>(this.data.clearedDifficulties);
    if (recordVictory && input.mode === 'standard') {
      nextClearedSet.add(`${snap.mapId}:${snap.difficulty}`);
    }
    const nextClearedList = [...nextClearedSet].sort();
    const nextClearedHasTier = (tier: DifficultyId): boolean =>
      nextClearedList.some((entry) => entry.endsWith(`:${tier}`));
    const newlyUnlockedDifficulty: DifficultyId | null =
      !wasAbyssUnlocked && nextClearedHasTier('ink_tribulation')
        ? 'abyss_seal'
        : !wasInkUnlocked && nextClearedHasTier('normal')
          ? 'ink_tribulation'
          : null;
    const nextSpotlightDifficulties = newlyUnlockedDifficulty
      ? [
          newlyUnlockedDifficulty,
          ...this.data.pendingSpotlightDifficulties.filter((id) => id !== newlyUnlockedDifficulty),
        ]
      : this.data.pendingSpotlightDifficulties;

    const baseRuns = base
      ? this.data.recentRuns.filter((r) => r.id !== base.recordId)
      : this.data.recentRuns;

    const nextDiscoveredHeroes = new Set<HeroId>(this.data.discoveredHeroes);
    for (const h of snap.heroes) {
      if (hasOwn(HERO_DEFS, h.id)) nextDiscoveredHeroes.add(h.id);
    }
    for (const b of snap.bench) {
      if (hasOwn(HERO_DEFS, b.id)) nextDiscoveredHeroes.add(b.id);
    }
    const nextDiscoveredRunes = new Set<RuneId>(this.data.discoveredRunes);
    for (const r of snap.runes) {
      if (hasOwn(RUNE_DEFS, r)) nextDiscoveredRunes.add(r);
    }
    const nextDiscoveredEnemies = new Set<EnemyId>(this.data.discoveredEnemies);
    for (const e of snap.enemies) {
      if (!nextDiscoveredEnemies.has(e.type) && hasOwn(ENEMY_DEFS, e.type)) {
        nextDiscoveredEnemies.add(e.type);
      }
    }
    let finishBossInterruptDelta = 0;
    if (input.events) {
      for (let i = 0; i < input.events.length; i++) {
        const ev = input.events[i]!;
        if (ev.type === 'boss_interrupted') {
          finishBossInterruptDelta += 1;
        }
        if (
          (ev.type === 'enemy_killed' ||
            ev.type === 'enemy_leaked' ||
            ev.type === 'boss_skill' ||
            ev.type === 'boss_interrupted') &&
          !nextDiscoveredEnemies.has(ev.enemyType) &&
          hasOwn(ENEMY_DEFS, ev.enemyType)
        ) {
          nextDiscoveredEnemies.add(ev.enemyType);
        }
      }
    }
    const nextDiscoveredPacts = new Set<EndlessPactId>(this.data.discoveredPacts);
    for (const p of snap.endlessPacts) {
      if (isValidEndlessPactId(p)) nextDiscoveredPacts.add(p);
    }

    const nextHasThreeStar =
      this.data.hasThreeStarHero ||
      snap.heroes.some((h) => h.star === 3) ||
      snap.bench.some((b) => b.star === 3);
    const nextHasSixSynergy =
      this.data.hasSixTierSynergy || snap.synergies.some((s) => s.activeTier === 6);
    const nextHasFlawless =
      this.data.hasFlawlessVictory ||
      (campaignVictory && !base && snap.maxBaseHp > 0 && snap.baseHp >= snap.maxBaseHp);
    const nextBestRunPerfectUlts = Math.max(this.data.bestRunPerfectUlts, snap.stats.perfectUlts);
    const nextBestRunPacts = Math.max(this.data.bestRunPacts, snap.endlessPacts.length);

    const candidateData: MetaProgressData = {
      version: 1,
      totalRuns: nextTotalRuns,
      victories: nextVictories,
      bestWave: nextBestWave,
      bestEndlessWave: nextBestEndlessWave,
      bestEndlessByDifficulty: nextBestEndlessByDifficulty,
      bestEndlessByMap: nextBestEndlessByMap,
      claimedEndlessMilestones: ALL_ENDLESS_MILESTONE_IDS.filter((id) =>
        existingEndlessMilestones.has(id),
      ),
      bestVictoryHp: nextBestVictoryHp,
      totalKills: this.data.totalKills + deltaKills,
      totalPerfectUlts: nextTotalPerfectUlts,
      totalBossInterrupts: this.data.totalBossInterrupts + finishBossInterruptDelta,
      hasThreeStarHero: nextHasThreeStar,
      hasSixTierSynergy: nextHasSixSynergy,
      hasFlawlessVictory: nextHasFlawless,
      bestRunPerfectUlts: nextBestRunPerfectUlts,
      bestRunPacts: nextBestRunPacts,
      inkShards: this.data.inkShards + inkShardsEarned + endlessMilestoneShardsEarned,
      unlockAllOverride: this.data.unlockAllOverride,
      unlockedMilestones: META_MILESTONES.map((m) => m.id).filter((id) => existingMilestones.has(id)),
      manualUnlockedHeroes: this.data.manualUnlockedHeroes,
      pendingSpotlightHeroes: nextSpotlight,
      manualUnlockedRunes: this.data.manualUnlockedRunes,
      pendingSpotlightRunes: nextSpotlightRunes,
      pendingSpotlightDifficulties: nextSpotlightDifficulties,
      clearedDifficulties: nextClearedList,
      discoveredHeroes: ALL_HERO_IDS.filter((id) => nextDiscoveredHeroes.has(id)),
      discoveredRunes: ALL_RUNE_IDS.filter((id) => nextDiscoveredRunes.has(id)),
      discoveredEnemies: ALL_ENEMY_IDS.filter((id) => nextDiscoveredEnemies.has(id)),
      discoveredPacts: ALL_ENDLESS_PACT_IDS.filter((id) => nextDiscoveredPacts.has(id)),
      unlockedAchievements: this.data.unlockedAchievements,
      completedPuzzles: this.data.completedPuzzles,
      puzzleRecords: this.data.puzzleRecords,
      recentRuns: [record, ...baseRuns].slice(0, MAX_RECENT_RUNS),
      dailyRecords: pruneDailyRecords(nextDailyRecords),
      weeklyRecords: pruneWeeklyRecords(nextWeeklyRecords),
    };

    const newlyUnlockedAchievements = evaluateAchievements(candidateData, {
      liveWaveCleared: recordVictory ? snap.totalWaves : Math.max(0, waveReached - 1),
    });
    const achievementShardsEarned = newlyUnlockedAchievements.reduce(
      (sum, a) => sum + a.shardReward,
      0,
    );
    const nextUnlockedAchievementSet = new Set<AchievementId>(candidateData.unlockedAchievements);
    for (const a of newlyUnlockedAchievements) nextUnlockedAchievementSet.add(a.id);

    this.data = {
      ...candidateData,
      inkShards: candidateData.inkShards + achievementShardsEarned,
      unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) =>
        nextUnlockedAchievementSet.has(id),
      ),
    };
    this.syncDiscoveryCaches();
    this.save();

    return {
      record,
      newlyUnlockedMilestones,
      newlyUnlockedHeroes,
      newlyUnlockedRunes,
      newlyUnlockedDifficulty,
      newlyUnlockedAchievements,
      ...(newlyClaimedEndlessMilestones.length > 0
        ? { newlyClaimedEndlessMilestones, endlessMilestoneShardsEarned }
        : { newlyClaimedEndlessMilestones: [], endlessMilestoneShardsEarned: 0 }),
      inkShardsEarned,
      achievementShardsEarned,
      isNewBestWave: nextBestWave > prevBestWave,
      isNewBestEndlessWave: nextBestEndlessWave > prevBestEndlessWave,
      isNewBestEndlessMapWave,
      isNewDailyBest,
      isNewWeeklyBest,
      ...(weeklyVerified !== undefined ? { weeklyVerified } : {}),
      ...(weeklyVerifyError ? { weeklyVerifyError } : {}),
    };
  }

  isPuzzleCompleted(puzzleId: PuzzleTrialId): boolean {
    return this.data.completedPuzzles.includes(puzzleId);
  }

  getCompletedPuzzleCount(): number {
    return this.data.completedPuzzles.length;
  }

  /**
   * Verifies a 60Hz deterministic puzzle victory replay before stamping the trial seal
   * and granting its one-time Ink-Shard reward. Never pollutes standard run/codex stats;
   * evaluates mastery achievements (e.g. ach_puzzle_half / ach_puzzle_master) upon verified clear.
   */
  recordPuzzleClear(
    puzzleId: PuzzleTrialId,
    replay: SimReplay,
    stateHash: string,
    nowMs = Date.now(),
  ): PuzzleClearOutcome {
    const totalPuzzles = ALL_PUZZLE_IDS.length;
    const completedCount = this.data.completedPuzzles.length;
    if (!isValidPuzzleId(puzzleId)) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: '无效的残局演武编号',
      };
    }
    const def = getPuzzleDef(puzzleId)!;
    if (!isValidReplayObject(replay) || replay.seed !== def.seed || replay.options?.puzzleId !== puzzleId) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: '残局回放题面或种子不匹配',
      };
    }
    if (typeof stateHash !== 'string' || stateHash.trim().length === 0) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: '缺少残局校验哈希',
      };
    }
    if (
      replay.options?.balanceVersion !== undefined &&
      replay.options.balanceVersion !== CURRENT_BALANCE_VERSION
    ) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: '残局新成绩须使用当前平衡版本校验',
      };
    }
    const ver = RunelineSim.verifyReplay(replay, stateHash.trim());
    if (!ver.ok || !ver.hashMatched) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: ver.error ?? '残局 60Hz 回放复核未通过',
      };
    }
    if (!ver.victory) {
      return {
        ok: false,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        completedCount,
        totalPuzzles,
        error: '残局尚未破阵通关，无法领取首通赏赐',
      };
    }
    const candidate: PuzzleBestRecord = {
      puzzleId,
      baseHp: Math.max(1, Math.min(def.baseHp, ver.baseHp)),
      maxBaseHp: def.baseHp,
      perfectUlts: Math.max(0, ver.perfectUlts ?? 0),
      totalTicks: replay.totalTicks,
      stateHash: ver.stateHash,
      balanceVersion: CURRENT_BALANCE_VERSION,
      replay: {
        seed: replay.seed,
        totalTicks: replay.totalTicks,
        commands: replay.commands.map((c) => ({ tick: c.tick, command: { ...c.command } })),
        options: { puzzleId },
      },
      updatedAt: Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now(),
    };
    const alreadyCleared = this.data.completedPuzzles.includes(puzzleId);
    const prevRecord = this.data.puzzleRecords[puzzleId];
    const isNewBest = isBetterPuzzleScore(candidate, prevRecord);
    if (alreadyCleared && !isNewBest) {
      const backfillAchievements = evaluateAchievements(this.data);
      this.hasPendingRetroactiveAchievement = false;
      if (backfillAchievements.length === 0) {
        return {
          ok: true,
          puzzleId,
          firstClear: false,
          isNewBest: false,
          shardsEarned: 0,
          completedCount,
          totalPuzzles,
          ...(prevRecord ? { record: prevRecord } : {}),
        };
      }
      const backfillShards = backfillAchievements.reduce((sum, a) => sum + a.shardReward, 0);
      for (const a of backfillAchievements) this.unlockedAchievementSet.add(a.id);
      this.data = {
        ...this.data,
        inkShards: this.data.inkShards + backfillShards,
        unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => this.unlockedAchievementSet.has(id)),
      };
      this.save();
      return {
        ok: true,
        puzzleId,
        firstClear: false,
        isNewBest: false,
        shardsEarned: 0,
        achievementShardsEarned: backfillShards,
        completedCount,
        totalPuzzles,
        newlyUnlockedAchievements: backfillAchievements,
        ...(prevRecord ? { record: prevRecord } : {}),
      };
    }
    const nextSet = new Set<PuzzleTrialId>(this.data.completedPuzzles);
    nextSet.add(puzzleId);
    const nextCompleted = ALL_PUZZLE_IDS.filter((id) => nextSet.has(id));
    const nextRecords: Partial<Record<PuzzleTrialId, PuzzleBestRecord>> = {
      ...this.data.puzzleRecords,
      ...(isNewBest ? { [puzzleId]: candidate } : {}),
    };
    const shardsEarned = alreadyCleared ? 0 : def.rewardShards;
    const candidateMeta: MetaProgressData = {
      ...this.data,
      inkShards: this.data.inkShards + shardsEarned,
      completedPuzzles: nextCompleted,
      puzzleRecords: nextRecords,
    };
    const newlyUnlockedAchievements = evaluateAchievements(candidateMeta);
    this.hasPendingRetroactiveAchievement = false;
    const achievementShardsEarned = newlyUnlockedAchievements.reduce(
      (sum, a) => sum + a.shardReward,
      0,
    );
    for (const a of newlyUnlockedAchievements) this.unlockedAchievementSet.add(a.id);
    this.data = {
      ...candidateMeta,
      inkShards: candidateMeta.inkShards + achievementShardsEarned,
      unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => this.unlockedAchievementSet.has(id)),
    };
    this.save();
    return {
      ok: true,
      puzzleId,
      firstClear: !alreadyCleared,
      isNewBest,
      shardsEarned,
      ...(achievementShardsEarned > 0 ? { achievementShardsEarned } : {}),
      completedCount: nextCompleted.length,
      totalPuzzles,
      ...(newlyUnlockedAchievements.length > 0 ? { newlyUnlockedAchievements } : {}),
      record: isNewBest ? candidate : prevRecord,
    };
  }

  private load(): MetaProgressData {
    if (!this.storage) return defaultMetaData();
    try {
      const raw = this.storage.getItem(META_STORAGE_KEY);
      if (!raw) return defaultMetaData();
      const parsed = JSON.parse(raw) as Partial<MetaProgressData>;
      if (!parsed || parsed.version !== 1) return defaultMetaData();

      const validMilestones = Array.isArray(parsed.unlockedMilestones)
        ? (parsed.unlockedMilestones.filter((id) => hasOwn(MILESTONE_BY_ID, id)) as MilestoneId[])
        : [];
      const uniqueMilestones = [...new Set(validMilestones)];
      const validManualHeroes = Array.isArray(parsed.manualUnlockedHeroes)
        ? [
            ...new Set(
              parsed.manualUnlockedHeroes.filter(
                (id): id is HeroId =>
                  typeof id === 'string' && hasOwn(HERO_DEFS, id) && LOCKED_HERO_SET.has(id as HeroId),
              ),
            ),
          ]
        : [];
      const permUnlockedSet = new Set<HeroId>(validManualHeroes);
      for (const mid of uniqueMilestones) {
        const def = MILESTONE_BY_ID[mid];
        if (!def) continue;
        for (const h of def.rewardHeroes) permUnlockedSet.add(h);
      }
      const validSpotlightHeroes = Array.isArray(parsed.pendingSpotlightHeroes)
        ? [
            ...new Set(
              parsed.pendingSpotlightHeroes.filter(
                (id): id is HeroId =>
                  typeof id === 'string' &&
                  hasOwn(HERO_DEFS, id) &&
                  LOCKED_HERO_SET.has(id as HeroId) &&
                  permUnlockedSet.has(id as HeroId),
              ),
            ),
          ]
        : [];
      const validManualRunes = Array.isArray(parsed.manualUnlockedRunes)
        ? [
            ...new Set(
              parsed.manualUnlockedRunes.filter(
                (id): id is RuneId =>
                  typeof id === 'string' && hasOwn(RUNE_DEFS, id) && LOCKED_RUNE_SET.has(id as RuneId),
              ),
            ),
          ]
        : [];
      const permUnlockedRuneSet = new Set<RuneId>(validManualRunes);
      for (const mid of uniqueMilestones) {
        const def = MILESTONE_BY_ID[mid];
        if (!def) continue;
        for (const r of def.rewardRunes) permUnlockedRuneSet.add(r);
      }
      const validSpotlightRunes = Array.isArray(parsed.pendingSpotlightRunes)
        ? [
            ...new Set(
              parsed.pendingSpotlightRunes.filter(
                (id): id is RuneId =>
                  typeof id === 'string' &&
                  hasOwn(RUNE_DEFS, id) &&
                  LOCKED_RUNE_SET.has(id as RuneId) &&
                  permUnlockedRuneSet.has(id as RuneId),
              ),
            ),
          ]
        : [];
      const hasExplicitClearedList = Array.isArray(parsed.clearedDifficulties);
      const validClearedDifficulties = hasExplicitClearedList
        ? parsed.clearedDifficulties.filter((entry): entry is string => {
            if (typeof entry !== 'string') return false;
            const parts = entry.split(':');
            return parts.length === 2 && isValidMapId(parts[0]) && isValidDifficultyId(parts[1]);
          })
        : [];
      const recentRuns: RunRecord[] = Array.isArray(parsed.recentRuns)
        ? parsed.recentRuns
            .filter(isValidRunRecord)
            .slice(0, MAX_RECENT_RUNS)
            .map((rec) => {
              const normalizedBv = normalizeRecordBalanceVersion(
                rec.balanceVersion,
                rec.replay.options?.balanceVersion,
              );
              return normalizedBv !== undefined && rec.balanceVersion !== normalizedBv
                ? { ...rec, balanceVersion: normalizedBv }
                : rec;
            })
        : [];

      const dailyRecords: Record<string, DailyBestRecord> = Object.create(null);
      if (parsed.dailyRecords && typeof parsed.dailyRecords === 'object') {
        for (const [k, v] of Object.entries(parsed.dailyRecords)) {
          if (isValidDailyRecord(k, v)) {
            dailyRecords[k] = {
              dateKey: v.dateKey,
              seed: v.seed,
              ...(v.mapId ? { mapId: v.mapId } : {}),
              victory: v.victory,
              waveReached: v.waveReached,
              totalWaves: v.totalWaves,
              baseHp: v.baseHp,
              perfectUlts: v.perfectUlts,
              stateHash: v.stateHash,
              updatedAt: v.updatedAt,
            };
          }
        }
      }

      const weeklyRecords: Record<string, WeeklyBestRecord> = Object.create(null);
      if (parsed.weeklyRecords && typeof parsed.weeklyRecords === 'object') {
        for (const [k, v] of Object.entries(parsed.weeklyRecords)) {
          if (isValidWeeklyRecord(k, v)) {
            const normalizedBv = normalizeRecordBalanceVersion(
              v.balanceVersion,
              v.replay.options?.balanceVersion,
            );
            weeklyRecords[k] = {
              weekKey: v.weekKey,
              seed: v.seed,
              mapId: v.mapId,
              mutators: [v.mutators[0], v.mutators[1]],
              victory: v.victory,
              waveReached: v.waveReached,
              totalWaves: v.totalWaves,
              baseHp: v.baseHp,
              perfectUlts: v.perfectUlts,
              stateHash: v.stateHash,
              ...(normalizedBv !== undefined ? { balanceVersion: normalizedBv } : {}),
              replay: v.replay,
              verified: true,
              updatedAt: v.updatedAt,
            };
          }
        }
      }

      const victories = safeNonNegInt(parsed.victories);
      // Migrate pre-M5 legacy saves (no clearedDifficulties key yet) that already had a standard victory
      const recentVictories = recentRuns.filter((r) => r.victory);
      const onlyDailyVictories =
        recentVictories.length > 0 &&
        recentVictories.length >= victories &&
        recentVictories.every((r) => r.mode === 'daily');
      if (!hasExplicitClearedList && victories > 0 && !onlyDailyVictories) {
        validClearedDifficulties.push(`${DEFAULT_MAP_ID}:${DEFAULT_DIFFICULTY_ID}`);
      }
      const sortedClearedDifficulties = [...new Set(validClearedDifficulties)].sort();
      const validSpotlightDifficulties = Array.isArray(parsed.pendingSpotlightDifficulties)
        ? [
            ...new Set(
              parsed.pendingSpotlightDifficulties.filter((id): id is DifficultyId => {
                if (!isValidDifficultyId(id) || id === 'normal') return false;
                const req = DIFFICULTY_DEFS[id].unlockRequiresTier;
                return req !== null && sortedClearedDifficulties.some((k) => k.endsWith(`:${req}`));
              }),
            ),
          ]
        : [];

      const rawBestEndless = safeNonNegInt(parsed.bestEndlessWave);
      const bestEndlessMap: Partial<Record<DifficultyId, number>> = Object.create(null);
      const hasExplicitTierEndless =
        Boolean(parsed.bestEndlessByDifficulty) &&
        typeof parsed.bestEndlessByDifficulty === 'object' &&
        !Array.isArray(parsed.bestEndlessByDifficulty);
      if (hasExplicitTierEndless) {
        for (const [k, v] of Object.entries(parsed.bestEndlessByDifficulty as Record<string, unknown>)) {
          if (!isValidDifficultyId(k)) continue;
          const n = safeNonNegInt(v);
          if (n > 30) bestEndlessMap[k] = n;
        }
      } else {
        // Legacy v1 save backfill from recentRuns + bestEndlessWave
        for (const run of recentRuns) {
          if (run.endless && run.waveReached > 30) {
            const tier = run.difficulty ?? DEFAULT_DIFFICULTY_ID;
            bestEndlessMap[tier] = Math.max(bestEndlessMap[tier] ?? 0, run.waveReached);
          }
        }
        if (rawBestEndless > 30) {
          const maxTierVal = Math.max(0, ...Object.values(bestEndlessMap).map((v) => v ?? 0));
          if (rawBestEndless > maxTierVal) {
            bestEndlessMap[DEFAULT_DIFFICULTY_ID] = Math.max(
              bestEndlessMap[DEFAULT_DIFFICULTY_ID] ?? 0,
              rawBestEndless,
            );
          }
        }
      }
      const bestEndlessByDifficulty: Readonly<Partial<Record<DifficultyId, number>>> = {
        ...bestEndlessMap,
      };
      const bestEndlessByMapAcc: Partial<Record<MapId, number>> = Object.create(null);
      const hasExplicitMapEndless =
        Boolean(parsed.bestEndlessByMap) &&
        typeof parsed.bestEndlessByMap === 'object' &&
        !Array.isArray(parsed.bestEndlessByMap);
      if (hasExplicitMapEndless) {
        for (const [k, v] of Object.entries(parsed.bestEndlessByMap as Record<string, unknown>)) {
          if (!isValidMapId(k)) continue;
          const n = safeNonNegInt(v);
          if (n > 30) bestEndlessByMapAcc[k] = n;
        }
      } else {
        for (const run of recentRuns) {
          if (run.endless && run.waveReached > 30) {
            const mId = run.mapId ?? DEFAULT_MAP_ID;
            bestEndlessByMapAcc[mId] = Math.max(bestEndlessByMapAcc[mId] ?? 0, run.waveReached);
          }
        }
        if (rawBestEndless > 30) {
          const maxMapVal = Math.max(0, ...Object.values(bestEndlessByMapAcc).map((v) => v ?? 0));
          if (rawBestEndless > maxMapVal) {
            bestEndlessByMapAcc[DEFAULT_MAP_ID] = Math.max(
              bestEndlessByMapAcc[DEFAULT_MAP_ID] ?? 0,
              rawBestEndless,
            );
          }
        }
      }
      const bestEndlessByMap: Readonly<Partial<Record<MapId, number>>> = {
        ...bestEndlessByMapAcc,
      };
      const claimedEndlessSet = new Set<EndlessMilestoneId>();
      if (Array.isArray(parsed.claimedEndlessMilestones)) {
        for (const id of parsed.claimedEndlessMilestones) {
          if (isValidEndlessMilestoneId(id)) claimedEndlessSet.add(id);
        }
      }
      const bestEndlessWave = Math.max(
        rawBestEndless > 30 ? rawBestEndless : 0,
        ...Object.values(bestEndlessByDifficulty).map((v) => v ?? 0),
        ...Object.values(bestEndlessByMap).map((v) => v ?? 0),
      );
      const bestWave = safeNonNegInt(parsed.bestWave);
      const totalPerfectUlts = safeNonNegInt(parsed.totalPerfectUlts);
      const bestVictoryHp = safeNonNegInt(parsed.bestVictoryHp);
      const hasExplicitShards =
        typeof parsed.inkShards === 'number' && Number.isFinite(parsed.inkShards);
      const inkShards = hasExplicitShards
        ? safeNonNegInt(parsed.inkShards)
        : STARTER_INK_SHARDS +
          bestWave * 15 +
          Math.min(MAX_LEGACY_BACKFILL_PERFECT_ULT_SHARDS, totalPerfectUlts * 5) +
          victories * 100;

      const discoveredHeroSet = new Set<HeroId>();
      if (Array.isArray(parsed.discoveredHeroes)) {
        for (const id of parsed.discoveredHeroes) {
          if (typeof id === 'string' && hasOwn(HERO_DEFS, id)) {
            discoveredHeroSet.add(id as HeroId);
          }
        }
      }
      const discoveredRuneSet = new Set<RuneId>();
      if (Array.isArray(parsed.discoveredRunes)) {
        for (const id of parsed.discoveredRunes) {
          if (typeof id === 'string' && hasOwn(RUNE_DEFS, id)) {
            discoveredRuneSet.add(id as RuneId);
          }
        }
      }
      let hasThreeStarHero = Boolean(parsed.hasThreeStarHero);
      let hasSixTierSynergy = Boolean(parsed.hasSixTierSynergy);
      let hasFlawlessVictory = Boolean(parsed.hasFlawlessVictory) || bestVictoryHp >= 20;
      let bestRunPerfectUlts = safeNonNegInt(parsed.bestRunPerfectUlts);
      for (const run of recentRuns) {
        for (const h of run.heroes) {
          discoveredHeroSet.add(h.id);
          if (h.star === 3) hasThreeStarHero = true;
        }
        for (const r of run.runes) {
          discoveredRuneSet.add(r);
        }
        if (run.synergies.some((s) => s.tier === 6)) hasSixTierSynergy = true;
        const runMaxHp = DIFFICULTY_DEFS[run.difficulty ?? DEFAULT_DIFFICULTY_ID].baseHp;
        if (run.victory && !run.endless && run.baseHp >= runMaxHp) hasFlawlessVictory = true;
        const runPerfect = safeNonNegInt(run.perfectUlts);
        if (runPerfect > bestRunPerfectUlts) bestRunPerfectUlts = runPerfect;
      }

      const discoveredEnemySet = new Set<EnemyId>();
      if (Array.isArray(parsed.discoveredEnemies)) {
        for (const id of parsed.discoveredEnemies) {
          if (typeof id === 'string' && hasOwn(ENEMY_DEFS, id)) {
            discoveredEnemySet.add(id as EnemyId);
          }
        }
      }
      const discoveredPactSet = new Set<EndlessPactId>();
      if (Array.isArray(parsed.discoveredPacts)) {
        for (const id of parsed.discoveredPacts) {
          if (isValidEndlessPactId(id)) {
            discoveredPactSet.add(id);
          }
        }
      }

      const hasExplicitAchievements = Array.isArray(parsed.unlockedAchievements);
      const validAchievementSet = new Set<AchievementId>();
      if (hasExplicitAchievements) {
        for (const id of parsed.unlockedAchievements as unknown[]) {
          if (isValidAchievementId(id)) validAchievementSet.add(id);
        }
      }
      const validUnlockedAchievements = hasExplicitAchievements
        ? ALL_ACHIEVEMENT_IDS.filter((id) => validAchievementSet.has(id))
        : [];

      const completedPuzzleSet = new Set<PuzzleTrialId>();
      if (Array.isArray(parsed.completedPuzzles)) {
        for (const id of parsed.completedPuzzles) {
          if (isValidPuzzleId(id)) completedPuzzleSet.add(id);
        }
      }
      const puzzleRecordsMap: Partial<Record<PuzzleTrialId, PuzzleBestRecord>> = Object.create(null);
      if (parsed.puzzleRecords && typeof parsed.puzzleRecords === 'object' && !Array.isArray(parsed.puzzleRecords)) {
        for (const [k, v] of Object.entries(parsed.puzzleRecords)) {
          if (isValidPuzzleId(k) && isValidPuzzleRecord(k, v)) {
            const normalizedBv = normalizeRecordBalanceVersion(
              v.balanceVersion,
              v.replay.options?.balanceVersion,
            );
            puzzleRecordsMap[k] = {
              puzzleId: v.puzzleId,
              baseHp: v.baseHp,
              maxBaseHp: v.maxBaseHp,
              perfectUlts: v.perfectUlts,
              totalTicks: v.totalTicks,
              stateHash: v.stateHash,
              ...(normalizedBv !== undefined ? { balanceVersion: normalizedBv } : {}),
              replay: v.replay,
              updatedAt: v.updatedAt,
            };
            completedPuzzleSet.add(k);
          }
        }
      }
      const validCompletedPuzzles = ALL_PUZZLE_IDS.filter((id) => completedPuzzleSet.has(id));
      const puzzleRecords: Readonly<Partial<Record<PuzzleTrialId, PuzzleBestRecord>>> = {
        ...puzzleRecordsMap,
      };

      const loaded: MetaProgressData = {
        version: 1,
        totalRuns: safeNonNegInt(parsed.totalRuns),
        victories,
        bestWave,
        bestEndlessWave,
        bestEndlessByDifficulty,
        bestEndlessByMap,
        claimedEndlessMilestones: ALL_ENDLESS_MILESTONE_IDS.filter((id) =>
          claimedEndlessSet.has(id),
        ),
        bestVictoryHp,
        totalKills: safeNonNegInt(parsed.totalKills),
        totalPerfectUlts,
        totalBossInterrupts: safeNonNegInt(parsed.totalBossInterrupts),
        hasThreeStarHero,
        hasSixTierSynergy,
        hasFlawlessVictory,
        bestRunPerfectUlts,
        bestRunPacts: safeNonNegInt(parsed.bestRunPacts),
        inkShards,
        unlockAllOverride: Boolean(parsed.unlockAllOverride),
        unlockedMilestones: uniqueMilestones,
        manualUnlockedHeroes: ALL_HERO_IDS.filter((id) => validManualHeroes.includes(id)),
        pendingSpotlightHeroes: validSpotlightHeroes,
        manualUnlockedRunes: ALL_RUNE_IDS.filter((id) => validManualRunes.includes(id)),
        pendingSpotlightRunes: validSpotlightRunes,
        pendingSpotlightDifficulties: validSpotlightDifficulties,
        clearedDifficulties: sortedClearedDifficulties,
        discoveredHeroes: ALL_HERO_IDS.filter((id) => discoveredHeroSet.has(id)),
        discoveredRunes: ALL_RUNE_IDS.filter((id) => discoveredRuneSet.has(id)),
        discoveredEnemies: ALL_ENEMY_IDS.filter((id) => discoveredEnemySet.has(id)),
        discoveredPacts: ALL_ENDLESS_PACT_IDS.filter((id) => discoveredPactSet.has(id)),
        unlockedAchievements: validUnlockedAchievements,
        completedPuzzles: validCompletedPuzzles,
        puzzleRecords,
        recentRuns,
        dailyRecords: pruneDailyRecords(dailyRecords),
        weeklyRecords: pruneWeeklyRecords(weeklyRecords),
      };

      // Silently backfill already-satisfied achievements when migrating pre-M10 saves (no shard mutation on load)
      if (!hasExplicitAchievements) {
        const backfilled = evaluateAchievements(loaded);
        if (backfilled.length > 0) {
          const idSet = new Set<AchievementId>(backfilled.map((a) => a.id));
          return {
            ...loaded,
            unlockedAchievements: ALL_ACHIEVEMENT_IDS.filter((id) => idSet.has(id)),
          };
        }
      }
      return loaded;
    } catch {
      return defaultMetaData();
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(META_STORAGE_KEY, JSON.stringify(this.data));
      return;
    } catch {
      // QuotaExceededError fallback: progressively trim oldest recentRuns so unlocked milestones & best stats are NEVER lost!
    }
    let runs = [...this.data.recentRuns];
    while (runs.length > 0) {
      runs = runs.slice(0, Math.floor(runs.length / 2));
      const trimmed: MetaProgressData = { ...this.data, recentRuns: runs };
      try {
        this.storage.setItem(META_STORAGE_KEY, JSON.stringify(trimmed));
        this.data = trimmed;
        return;
      } catch {
        // Keep trimming until it fits
      }
    }
    // Ultra-tight quota fallback: trim older weekly replays first, then drop transient queues
    let weeklyLimit = Object.keys(this.data.weeklyRecords).length;
    while (weeklyLimit > 1) {
      weeklyLimit = Math.max(1, Math.floor(weeklyLimit / 2));
      const trimmedWeekly: MetaProgressData = {
        ...this.data,
        recentRuns: [],
        weeklyRecords: pruneWeeklyRecords(this.data.weeklyRecords, weeklyLimit),
      };
      try {
        this.storage.setItem(META_STORAGE_KEY, JSON.stringify(trimmedWeekly));
        this.data = trimmedWeekly;
        return;
      } catch {
        // Keep trimming older weekly records
      }
    }
    const minimal: MetaProgressData = {
      ...this.data,
      recentRuns: [],
      weeklyRecords: pruneWeeklyRecords(this.data.weeklyRecords, 1),
      pendingSpotlightRunes: [],
      pendingSpotlightHeroes: [],
      pendingSpotlightDifficulties: [],
    };
    try {
      this.storage.setItem(META_STORAGE_KEY, JSON.stringify(minimal));
      this.data = minimal;
    } catch {
      // Final fallback without embedded weekly / puzzle replays (keeps completedPuzzles seals & inkShards!)
      const bare: MetaProgressData = { ...minimal, weeklyRecords: {}, puzzleRecords: {} };
      const compactBare: Record<string, unknown> = { ...bare };
      if (Object.keys(minimal.bestEndlessByMap ?? {}).length === 0) {
        delete compactBare.bestEndlessByMap;
      }
      if ((minimal.claimedEndlessMilestones ?? []).length === 0) {
        delete compactBare.claimedEndlessMilestones;
      }
      try {
        this.storage.setItem(META_STORAGE_KEY, JSON.stringify(compactBare));
        this.data = bare;
      } catch {
        // Storage completely unwritable
      }
    }
  }
}
