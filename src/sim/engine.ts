import {
  DEFAULT_DIFFICULTY_ID,
  getDifficultyDef,
  isValidDifficultyId,
  type DifficultyDef,
} from './data/difficulty';
import {
  ALL_ENDLESS_PACT_IDS,
  ENDLESS_PACT_DEFS,
  getEndlessCycleAffixes,
  getNextEndlessCyclePreview,
  isEndlessTwinBossWave,
  isValidEndlessPactId,
} from './data/endless';
import { ENEMY_DEFS } from './data/enemies';
import {
  ALL_HERO_IDS,
  computeProjectedHeroRange,
  getHeroTerrainFit,
  HERO_DEFS,
  STAR_MULTIPLIERS,
  STARTER_HERO_IDS,
} from './data/heroes';
import { ALL_RUNE_IDS, computeRuneBonuses, createEmptyRuneBonuses, RUNE_DEFS } from './data/runes';
import { getPuzzleDef, isValidPuzzleId } from './data/puzzles';
import { computeSynergyBonuses, SYNERGY_DEFS } from './data/synergies';
import { generateEndlessWave, getWaveSet } from './data/waves';
import {
  ALL_WEEKLY_MUTATOR_IDS,
  isValidWeeklyMutatorId,
  normalizeWeeklyMutators,
} from './data/weekly';
import {
  DEFAULT_MAP_ID,
  getMapDef,
  getMapMirrorPartnerSlot,
  getTerrainBonus,
  isValidMapId,
  LEAK_DANGER_RATIO,
  sampleMapPath,
  sampleMapPathInto,
  type MapDef,
} from './map';
import { SeededRng } from './rng';
import {
  ALL_TAGS,
  DT,
  SIM_DEFAULT_BALANCE_VERSION,
  SIM_MAX_BALANCE_VERSION,
  TICK_RATE,
  type ActiveZoneState,
  type DamageSource,
  type EndlessAffixId,
  type EndlessPactId,
  type EnemyId,
  type EnemyState,
  type GamePhase,
  type HeroId,
  type HeroStar,
  type HeroState,
  type MapLeylineId,
  type ProjectileState,
  type PuzzleTrialId,
  type RecordedCommand,
  type ReplayVerifyResult,
  type RewardChoice,
  type RuneBonuses,
  type RuneColor,
  type RuneId,
  type RunelineSimOptions,
  type SimCommand,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
  type SynergyBonuses,
  type SynergyDeltaPreview,
  type SynergyStatus,
  type Tag,
  type TerrainBonus,
  type TerrainType,
  type UltPreview,
  type UltTimingGrade,
  type WaveDef,
  type WeeklyMutatorId,
  type ZoneKind,
} from './types';

const EPS = 1e-9;
const DEFAULT_SEED = 20261128;
const INITIAL_HERO_ENERGY = 28;
const CARRYOVER_ENERGY_MIN = 22;
const CARRYOVER_ENERGY_MAX = 55;
const MAX_BENCH_SIZE = 6;
const NEAR_GATE_DANGER_RATIO = LEAK_DANGER_RATIO;
const KNOCKBACK_DECAY_WINDOW_SEC = 5.0;
const KNOCKBACK_DECAY_FACTORS = [1.0, 0.5, 0.25, 0.0] as const;
const MAX_KNOCKBACK_RETREAT_PX = 240;
const MAX_KNOCKBACK_MULT = 1.65;
const MAX_CONTROL_DURATION_MULT = 1.75;

const JINGE_PASSIVE_MULT = 1.35;
const JINGE_PASSIVE_HP_THRESHOLD = 0.7;
const JINGE_ULT_DAMAGE = 170;
const JINGE_ULT_KNOCKBACK = 145;
const JINGE_ULT_ARMOR_BREAK_SEC = 4.5;
const JINGE_ULT_FLASH_SEC = 0.45;

const CHIZHU_BASIC_BURN_DPS = 10;
const CHIZHU_BASIC_BURN_SEC = 3.0;
const CHIZHU_PASSIVE_BONUS_ENERGY = 3;
const CHIZHU_ULT_TELEGRAPH_SEC = 0.25;
const CHIZHU_ULT_DAMAGE = 145;
const CHIZHU_ULT_BURN_DPS = 26;
const CHIZHU_ULT_BURN_SEC = 4.0;

const LINYAN_BASIC_SLOW_RATIO = 0.35;
const LINYAN_BASIC_SLOW_SEC = 2.2;
const LINYAN_PASSIVE_MULT = 1.25;
const LINYAN_ULT_DAMAGE = 60;
const LINYAN_ULT_FREEZE_SEC = 1.3;
const LINYAN_ULT_ZONE_SEC = 3.8;
const LINYAN_ULT_SLOW_RATIO = 0.6;
const FROST_SEAL_MINOR_SLOW_RATIO = 0.3;
const LINYAN_ULT_VULN_RATIO = 0.3;
const LINYAN_ULT_LINGER_SEC = 0.4;

const BURN_EVENT_INTERVAL_TICKS = 15;
const BURN_MAX_HP_BASE_CAP_DPS = 24;
const BURN_EXPLODE_RADIUS = 92;
const BURN_EXPLODE_CAP = 75;
const RUNE_BURN_EXPLODE_CAP = 55;
const COMBINED_BURN_EXPLODE_CAP = 110;
const MAX_BURN_EXPLOSIONS_PER_TICK = 16;
const MUT_CHAIN_DETONATION_RADIUS = 110;
const MUT_CHAIN_DETONATION_RATIO = 0.16;
const MUT_CHAIN_DETONATION_CAP = 95;
const MUT_CHAIN_DETONATION_SHIELD_MULT = 1.35;
const MUT_CROSSFIRE_WINDOW_SEC = 4.5;
const MUT_CROSSFIRE_ULT_DMG_MULT = 1.22;
const MUT_CROSSFIRE_NON_RELAY_MULT = 0.85;
const MUT_CROSSFIRE_REFUND = 10;
const MUT_CROSSFIRE_AS_BUFF_SEC = 3.0;
const MUT_CROSSFIRE_AS_MULT = 1.12;
const MUT_CROSSFIRE_ENERGY_RATE_MULT = 0.94;
const MUT_GATE_CRESCENDO_INNER_RATIO = 0.6;
const MUT_GATE_CRESCENDO_OUTER_RATIO = 0.42;
const MUT_GATE_CRESCENDO_INNER_MULT = 1.2;
const MUT_GATE_CRESCENDO_OUTER_MULT = 0.8;
const MUT_GATE_CRESCENDO_INNER_SHIELD_MULT = 1.25;
const BLADE_FOURTH_CLEAVE_RADIUS = 92;
const BLADE_FOURTH_CLEAVE_RATIO = 0.7;
const BLADE_CRIT_CLEAVE_RADIUS = 84;
const BLADE_CLEAVE_MAX_TARGETS = 3;
const SPLASH_SECONDARY_MULT = 0.6;
const ALLY_ULT_ENERGY_WINDOW_SEC = 2.0;
const ALLY_ULT_ENERGY_WINDOW_CAP = 10;
const KILL_ENERGY_WINDOW_SEC = 1.5;
const KILL_ENERGY_WINDOW_CAP = 10;
const MAX_ULT_SELF_REFUND = 45;
const MAX_POST_CAST_ENERGY_WITH_REFUND = 65;
const MAX_POST_REFUND_HARD_CAP = MAX_POST_CAST_ENERGY_WITH_REFUND + KILL_ENERGY_WINDOW_CAP;
const OVERCHARGE_BONUS = 40;
const OVERCHARGE_RATE_MULT = 0.8;
const INITIAL_REROLLS = 2;
const DRAFT_POOL_SIZE = 5;
const DRAFT_PICKS_NEEDED = 3;
const MAX_FEATURED_RUNES = 3;
const ULT_PERFECT_DAMAGE_MULT = 1.5;
const ULT_GOOD_DAMAGE_MULT = 1.0;
const ULT_PERFECT_CONTROL_MULT = 1.25;
const ULT_PERFECT_REFUND = 22;
const ULT_EARLY_DAMAGE_MULT = 0.45;
const ULT_EARLY_CONTROL_MULT = 0.65;
const BRITTLE_FREEZE_COOLDOWN_SEC = 3.0;
const FROST_CURRENT_HP_BONUS_CAP = 16;
const MAX_ACTIVE_ENEMIES = 400;
const MAX_VERIFY_REPLAY_TICKS = TICK_RATE * 7200; // 2 hours @ 60Hz DoS guard for untrusted replay JSON
const MAX_VERIFY_REPLAY_COMMANDS = 20_000;

function hasOwnKey(obj: object, key: unknown): boolean {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
}
const BOSS_TELEGRAPH_SEC = 1.2;
const BOSS_INTERRUPT_STUN_SEC = 1.0;
const ULT_REVEAL_SEC = 3.0;
const AOE_REVEAL_SEC = 1.6;
const BOSS_VEIL_RADIUS = 160;
const MAX_EFFECTIVE_CC_RESIST = 0.85;
const STEALTH_PASSIVE_DAMAGE_MULT = 0.55;
const EMBER_HASTE_SEC = 2.5;
const EMBER_HASTE_BONUS = 0.35;
const EMBER_DRAIN_RANGE = 160;
const EMBER_DRAIN_ENERGY = 8;

const VANGUARD_SHIELD_ENEMIES: ReadonlySet<EnemyId> = new Set([
  'stone_brute',
  'scroll_summoner',
  'lotus_mender',
  'elite_warden',
]);
const VEILED_FIRST_ENEMIES: ReadonlySet<EnemyId> = new Set([
  'scroll_summoner',
  'lotus_mender',
  'ember_mite',
]);
const STATUS_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'chizhu',
  'linyan',
  'luodun',
  'jinsha',
  'bingzhang',
  'shuangxing',
  'yingfeng',
  'moyu',
  'yexing',
  'shuangzhu',
  'chiwei',
  'qingsuo',
  'chigang',
]);

interface HeroInternal {
  instanceId: number;
  id: HeroId;
  star: HeroStar;
  slotIndex: number;
  x: number;
  y: number;
  terrain: TerrainType;
  effectiveRange: number;
  energy: number;
  maxEnergy: number;
  attackCooldown: number;
  attackCount: number;
  facingAngle: number;
  allyEnergyWindowTimer: number;
  allyEnergyWindowGained: number;
  killEnergyWindowTimer: number;
  killEnergyWindowGained: number;
  totalDamage: number;
  kills: number;
  ultCasts: number;
}

interface BenchHeroInternal {
  instanceId: number;
  id: HeroId;
  star: HeroStar;
  energy: number;
  totalDamage: number;
  kills: number;
  ultCasts: number;
}

interface EnemyInternal {
  id: number;
  type: EnemyId;
  x: number;
  y: number;
  angle: number;
  progress: number;
  maxProgress: number;
  dangerRatio: number;
  hp: number;
  maxHp: number;
  hpScale: number;
  shield: number;
  maxShield: number;
  speed: number;
  armor: number;
  effectiveArmor: number;
  leakDamage: number;
  radius: number;
  isFlying: boolean;
  stealthActive: boolean;
  veiledStealthTimer: number;
  revealedTimer: number;
  isElite: boolean;
  isBoss: boolean;
  isSummon: boolean;
  spawnedWithShield: boolean;
  deathwardReceived: boolean;
  bridgeShieldApplied?: boolean;
  ccResist: number;
  kbResist: number;
  hasteTimer: number;
  summonTimer: number;
  summonedCount: number;
  healTimer: number;
  bannerTimer: number;
  chargeTimer: number;
  bossSkillTimer: number;
  bossTelegraphTimer: number;
  bossSkillPhase: number;
  basicSlowRatio: number;
  basicSlowTimer: number;
  secondarySlowRatio: number;
  secondarySlowTimer: number;
  ultSlowRatio: number;
  ultSlowTimer: number;
  frostSlowRatio: number;
  frostSlowTimer: number;
  slowRatio: number;
  slowTimer: number;
  freezeTimer: number;
  repeatFreezeWindowTimer: number;
  brittleCooldown: number;
  knockbackResistTimer: number;
  knockbackStacks: number;
  basicBurnDps: number;
  basicBurnTimer: number;
  basicBurnHeroId: HeroId;
  basicBurnHeroInstanceId: number;
  secondaryBasicBurnDps: number;
  secondaryBasicBurnTimer: number;
  secondaryBasicBurnHeroId: HeroId;
  secondaryBasicBurnHeroInstanceId: number;
  ultBurnDps: number;
  ultBurnTimer: number;
  ultBurnTimingScale: number;
  ultBurnHeroId: HeroId;
  ultBurnHeroInstanceId: number;
  secondaryUltBurnDps: number;
  secondaryUltBurnTimer: number;
  secondaryUltBurnTimingScale: number;
  secondaryUltBurnHeroId: HeroId;
  secondaryUltBurnHeroInstanceId: number;
  burnDps: number;
  burnTimer: number;
  burnHeroId: HeroId;
  burnHeroInstanceId: number;
  burnEventAccum: number;
  burnEventTicks: number;
  armorBreakTimer: number;
  basicArmorShredRatio: number;
  basicArmorShredTimer: number;
  ultSetupTimer: number;
  ultSetupSourceZoneId: number;
  basicVulnRatio: number;
  basicVulnTimer: number;
  secondaryVulnRatio: number;
  secondaryVulnTimer: number;
  auraVulnRatio: number;
  auraVulnTimer: number;
  vulnRatio: number;
  vulnTimer: number;
  leaked: boolean;
}

interface ProjectileInternal {
  id: number;
  heroId: HeroId;
  heroInstanceId: number;
  slotIndex: number;
  color: RuneColor;
  x: number;
  y: number;
  targetId: number;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  splashRadius: number;
  aoeDamageMult: number;
  starBurnMult: number;
  ignoreArmor: boolean;
  isFourthHit: boolean;
  consumed: boolean;
}

interface ActiveZoneInternal {
  id: number;
  kind: ZoneKind;
  heroId: HeroId;
  heroInstanceId: number;
  color: RuneColor;
  x: number;
  y: number;
  angle: number;
  radius: number;
  remaining: number;
  duration: number;
  aoeDamageMult: number;
  vulnRatio: number;
  slowRatio?: number;
  starBurnMult: number;
  overchargeMult?: number;
  postCastEnergyBase?: number;
  resonanceActive?: boolean;
  resonanceComboUsed?: boolean;
  reservedResonanceCombo?: boolean;
  canSetup?: boolean;
  consumedSetupEnemyIds?: Set<number>;
}

interface BurnExplosionItem {
  readonly x: number;
  readonly y: number;
  readonly maxHp: number;
  readonly hpScale: number;
  readonly isBoss: boolean;
  readonly killerHeroId: HeroId;
  readonly killerInstanceId: number;
  readonly generation: number;
  readonly maxVictimEnemyId?: number;
}

interface SpawnEntry {
  readonly spawnTime: number;
  readonly enemyId: EnemyId;
  readonly hpScale: number;
  readonly speedScale: number;
  readonly order: number;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type MutableSimSnapshot = Omit<Mutable<SimSnapshot>, 'stats'> & {
  stats: Mutable<SimSnapshot['stats']>;
};

export interface RecruitResult {
  readonly mergedTo: HeroStar | null;
  readonly slotIndex: number | null;
  readonly benchIndex: number | null;
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function mixFnvInt(hash: number, value: number): number {
  let h = hash;
  const v = value | 0;
  h ^= v & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 16) & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 24) & 0xff;
  h = Math.imul(h, 0x01000193);
  return h;
}

function mixFnvFloat(hash: number, value: number): number {
  return mixFnvInt(hash, Math.round(value * 1000));
}

function mixFnvStr(hash: number, str: string): number {
  let h = hash;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h;
}

function isValidSimBalanceVersion(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 1 &&
    v <= SIM_MAX_BALANCE_VERSION
  );
}

export class RunelineSim {
  readonly seed: number;
  private readonly options: RunelineSimOptions;
  private readonly balanceVersion: number;
  private readonly mapDef: MapDef;
  private readonly difficultyDef: DifficultyDef;
  private readonly puzzleId: PuzzleTrialId | undefined;
  private readonly puzzleEnableMapLeyline: boolean;
  private readonly puzzleEnableBridgeRapids: boolean;
  private readonly weeklyMutators: readonly WeeklyMutatorId[];
  private readonly weeklyMutatorSet: ReadonlySet<WeeklyMutatorId>;
  private readonly heroPool: readonly HeroId[];
  private readonly runePool: readonly RuneId[];
  private readonly offeredFeaturedRunes = new Set<RuneId>();
  private readonly rng: SeededRng;
  private readonly rewardRng: SeededRng;
  private tick = 0;
  private phase: GamePhase = 'prep';
  private wave = 1;
  private readonly waves: readonly WaveDef[];
  private readonly totalWaves: number;
  private endlessMode = false;
  private activeEndlessAffixes: readonly EndlessAffixId[] = [];
  private cachedNextEndlessAffixes: readonly EndlessAffixId[] = [];
  private readonly endlessPactHistory: EndlessPactId[] = [];
  private endlessGlobalDamageMult = 1;
  private endlessEnemySpeedMult = 1;
  private endlessPerfectUltBonus = 0;
  private endlessEarlyUltPenaltyMult = 1;
  private endlessUltShatterMin = 0;
  private endlessGateShieldCapBonus = 0;
  private endlessWaveStartShieldBonus = 0;
  private endlessEnergyRateBonus = 0;
  private endlessEmberFrenzyStacks = 0;
  private endlessFrostShatterStacks = 0;
  private endlessTerrainResonanceStacks = 0;
  private endlessDualEchoStacks = 0;
  private endlessBloodForgeStacks = 0;
  private endlessSymbiosisTimer = 0;
  private endlessRallyTimer = 0;
  private mutAftershockShieldTimer = 0;
  private echoReservoirTimer = 0;
  private waveTime = 0;
  private baseHp: number;
  private maxBaseHp: number;
  private gateShield = 0;
  private ironVanguardOpeningPending = false;
  private ultResonanceTimer = 0;
  private ultResonanceComboUsed = false;
  private normalComboPayoffCooldown = 0;
  private leakHalfCarry = 0;
  private readonly clusterAliveScratch: EnemyInternal[] = [];

  private readonly slots: (HeroInternal | null)[];
  private readonly bench: BenchHeroInternal[] = [];
  private readonly bonusTagCounts: Record<Tag, number> = {
    焰: 0,
    霜: 0,
    锋: 0,
    盾: 0,
    星: 0,
    影: 0,
  };
  private cachedSynergies: SynergyStatus[] = [];
  private cachedBonuses: SynergyBonuses = computeSynergyBonuses([]);
  private readonly ownedRunes: RuneId[] = [];
  private cachedRuneBonuses: RuneBonuses = createEmptyRuneBonuses();
  private rerolls = INITIAL_REROLLS;
  private draftCandidates: HeroId[] = [];
  private draftPicked: HeroId[] = [];
  private rewardChoices: RewardChoice[] = [];
  private readonly enableRewards: boolean;

  private enemies: EnemyInternal[] = [];
  private readonly enemyById = new Map<number, EnemyInternal>();
  private projectiles: ProjectileInternal[] = [];
  private zones: ActiveZoneInternal[] = [];
  private currentBurnExplosionGen = -1;
  private burnExplosionsThisTick = 0;
  private pendingBurnExplosions: BurnExplosionItem[] = [];
  private currentMutDetonationGen = -1;
  private pendingMutDetonations: BurnExplosionItem[] = [];
  // Read-only per-tick cache for previewUlt() cluster scans (never serialized, hashed, or used by handleCastUlt)
  private previewClusterCacheTick = -1;
  private previewClusterCacheEnemyCount = -1;
  private previewClusterCacheUltCasts = -1;
  private readonly previewClusterCache = new Map<string, EnemyInternal | null>();
  // Zero-alloc reusable render snapshot pool for 60Hz wave frames (never serialized, hashed, or read by sim logic)
  private readonly renderHeroPool: Mutable<HeroState>[] = [];
  private readonly renderSlots: (HeroState | null)[] = [];
  private readonly renderHeroes: HeroState[] = [];
  private readonly renderEnemyPool: Mutable<EnemyState>[] = [];
  private readonly renderEnemies: EnemyState[] = [];
  private readonly renderProjPool: Mutable<ProjectileState>[] = [];
  private readonly renderProjectiles: ProjectileState[] = [];
  private readonly renderZonePool: Mutable<ActiveZoneState>[] = [];
  private readonly renderZones: ActiveZoneState[] = [];
  private renderWaveSnap: MutableSimSnapshot | null = null;

  private spawnQueue: SpawnEntry[] = [];
  private spawnCursor = 0;
  private readonly waveVeiledFirstSeen = new Set<EnemyId>();

  private nextHeroInstanceId = 1;
  private nextEnemyId = 1;
  private nextProjectileId = 1;
  private nextZoneId = 1;
  private currentWaveRegularHpScale = 1;
  private ultGateShieldGainedThisCast = 0;
  private activeUltShieldShatterMult = 1.5;
  private activeUltCanSetup = false;
  private activeUltTimingGrade: UltTimingGrade | null = null;
  private activeUltConsumedSetup = false;
  private activeUltTargetEnemyId = -1;
  private activeUltTargetBaseDmg = 0;
  private mutCrossfireWindowTimer = 0;
  private mutCrossfireLastHeroId: HeroId | null = null;
  private mutCrossfireAsBuffTimer = 0;
  private suppressDamageEvents = false;
  private suppressedDamageAccum = 0;
  private suppressedDamageFirstEnemyId = -1;
  private suppressedDamageAnyCrit = false;

  private readonly stats = {
    enemiesKilled: 0,
    enemiesLeaked: 0,
    totalDamage: 0,
    ultCasts: 0,
    perfectUlts: 0,
    earlyUlts: 0,
  };

  private readonly commandLog: RecordedCommand[] = [];
  private events: SimEvent[] = [];

  constructor(seed = DEFAULT_SEED, options: RunelineSimOptions = {}) {
    this.seed = seed >>> 0;
    const normalizedHeroes =
      options.unlockedHeroes !== undefined
        ? [...new Set(options.unlockedHeroes.filter((id) => hasOwnKey(HERO_DEFS, id)))]
        : undefined;
    const normalizedRunes =
      options.unlockedRunes !== undefined
        ? [...new Set(options.unlockedRunes.filter((id) => hasOwnKey(RUNE_DEFS, id)))]
        : undefined;
    const effectiveHeroPool =
      normalizedHeroes && normalizedHeroes.length >= DRAFT_POOL_SIZE
        ? normalizedHeroes
        : ALL_HERO_IDS;
    const effectiveRunePool =
      normalizedRunes && normalizedRunes.length > 0 ? normalizedRunes : ALL_RUNE_IDS;
    const heroPoolSet = new Set<HeroId>(effectiveHeroPool);
    const normalizedFeatured =
      options.featuredHeroes !== undefined
        ? [
            ...new Set(
              options.featuredHeroes.filter((id) => hasOwnKey(HERO_DEFS, id) && heroPoolSet.has(id)),
            ),
          ].slice(0, DRAFT_POOL_SIZE)
        : undefined;
    const runePoolSet = new Set<RuneId>(effectiveRunePool);
    const normalizedFeaturedRunes =
      options.featuredRunes !== undefined
        ? [
            ...new Set(
              options.featuredRunes.filter((id) => hasOwnKey(RUNE_DEFS, id) && runePoolSet.has(id)),
            ),
          ].slice(0, MAX_FEATURED_RUNES)
        : undefined;

    const puzzleDef = isValidPuzzleId(options.puzzleId)
      ? getPuzzleDef(options.puzzleId)
      : undefined;
    this.puzzleId = puzzleDef?.id;
    const normalizedBalanceVersion = isValidSimBalanceVersion(options.balanceVersion)
      ? options.balanceVersion
      : undefined;
    this.balanceVersion = normalizedBalanceVersion ?? SIM_DEFAULT_BALANCE_VERSION;
    this.puzzleEnableMapLeyline = puzzleDef?.enableMapLeyline === true;
    this.puzzleEnableBridgeRapids = puzzleDef?.enableBridgeRapids === true;

    this.mapDef = getMapDef(puzzleDef ? puzzleDef.mapId : options.mapId);
    this.difficultyDef = getDifficultyDef(puzzleDef ? puzzleDef.difficulty : options.difficulty);
    const normalizedWeeklyMutators = normalizeWeeklyMutators(
      puzzleDef ? puzzleDef.weeklyMutators : options.weeklyMutators,
    );
    this.weeklyMutators = normalizedWeeklyMutators;
    this.weeklyMutatorSet = new Set<WeeklyMutatorId>(normalizedWeeklyMutators);
    const initialBaseHp = puzzleDef
      ? puzzleDef.baseHp
      : this.hasWeeklyMutator('mut_glass_cannon')
        ? Math.max(1, Math.floor(this.difficultyDef.baseHp / 2))
        : this.difficultyDef.baseHp;
    this.baseHp = initialBaseHp;
    this.maxBaseHp = initialBaseHp;
    if (!puzzleDef && this.hasWeeklyMutator('mut_rich_reroll')) {
      this.rerolls += 4;
    }
    this.slots = this.mapDef.slots.map(() => null);
    this.heroPool = puzzleDef ? ALL_HERO_IDS : effectiveHeroPool;
    this.runePool = puzzleDef ? ALL_RUNE_IDS : effectiveRunePool;
    this.options = puzzleDef
      ? {
          puzzleId: puzzleDef.id,
          ...(normalizedBalanceVersion !== undefined
            ? { balanceVersion: normalizedBalanceVersion }
            : {}),
        }
      : {
          starterHeroes: options.starterHeroes ? [...options.starterHeroes] : undefined,
          starterRunes: options.starterRunes ? [...options.starterRunes] : undefined,
          unlockedHeroes:
            normalizedHeroes && normalizedHeroes.length >= DRAFT_POOL_SIZE
              ? [...normalizedHeroes]
              : undefined,
          unlockedRunes:
            normalizedRunes && normalizedRunes.length > 0 ? [...normalizedRunes] : undefined,
          featuredHeroes:
            normalizedFeatured && normalizedFeatured.length > 0
              ? [...normalizedFeatured]
              : undefined,
          featuredRunes:
            normalizedFeaturedRunes && normalizedFeaturedRunes.length > 0
              ? [...normalizedFeaturedRunes]
              : undefined,
          bonusTagCounts: options.bonusTagCounts ? { ...options.bonusTagCounts } : undefined,
          enableDraft: options.enableDraft,
          enableRewards: options.enableRewards,
          waveSet: options.waveSet,
          mapId: isValidMapId(options.mapId) ? options.mapId : undefined,
          difficulty: isValidDifficultyId(options.difficulty) ? options.difficulty : undefined,
          startWave: options.startWave,
          weeklyMutators:
            normalizedWeeklyMutators.length > 0 ? [...normalizedWeeklyMutators] : undefined,
          ...(normalizedBalanceVersion !== undefined
            ? { balanceVersion: normalizedBalanceVersion }
            : {}),
        };
    this.waves = puzzleDef ? puzzleDef.waves : getWaveSet(options.waveSet);
    this.totalWaves = this.waves.length;
    if (!puzzleDef && options.startWave !== undefined && Number.isInteger(options.startWave)) {
      this.wave = Math.max(1, Math.min(this.totalWaves, options.startWave));
    }
    this.enableRewards = puzzleDef ? false : Boolean(options.enableRewards);
    this.rng = new SeededRng(this.seed);
    this.rewardRng = new SeededRng((this.seed ^ 0x5bf03635) >>> 0);

    const effectiveBonusTags = puzzleDef ? puzzleDef.bonusTagCounts : options.bonusTagCounts;
    if (effectiveBonusTags) {
      for (const tag of ALL_TAGS) {
        this.bonusTagCounts[tag] = effectiveBonusTags[tag] ?? 0;
      }
    }

    const effectiveStarterRunes = puzzleDef ? puzzleDef.starterRunes : options.starterRunes;
    if (effectiveStarterRunes) {
      for (let i = 0; i < effectiveStarterRunes.length; i++) {
        this.applyRuneInternal(effectiveStarterRunes[i]!, false);
      }
    }

    if (puzzleDef) {
      for (let i = 0; i < puzzleDef.placements.length; i++) {
        const placement = puzzleDef.placements[i]!;
        if (
          placement.slotIndex < 0 ||
          placement.slotIndex >= this.slots.length ||
          this.slots[placement.slotIndex] !== null ||
          !hasOwnKey(HERO_DEFS, placement.heroId)
        ) {
          continue;
        }
        const hero = this.createBoardHero(
          placement.heroId,
          placement.star ?? 1,
          placement.slotIndex,
        );
        if (placement.initialEnergy !== undefined) {
          hero.energy = Math.max(0, Math.min(this.getMaxOvercharge(hero), placement.initialEnergy));
        }
        this.slots[placement.slotIndex] = hero;
      }
      if (puzzleDef.benchHeroes) {
        for (let i = 0; i < puzzleDef.benchHeroes.length && this.bench.length < MAX_BENCH_SIZE; i++) {
          const benchDef = puzzleDef.benchHeroes[i]!;
          if (!hasOwnKey(HERO_DEFS, benchDef.heroId)) continue;
          this.bench.push({
            instanceId: this.nextHeroInstanceId++,
            id: benchDef.heroId,
            star: benchDef.star ?? 1,
            energy: INITIAL_HERO_ENERGY,
            totalDamage: 0,
            kills: 0,
            ultCasts: 0,
          });
        }
      }
    } else if (options.enableDraft) {
      this.phase = 'draft';
      if (this.options.featuredHeroes && this.options.featuredHeroes.length > 0) {
        const featuredSet = new Set<HeroId>(this.options.featuredHeroes);
        const restPool = this.heroPool.filter((id) => !featuredSet.has(id));
        this.draftCandidates = [
          ...this.options.featuredHeroes,
          ...this.rewardRng.shuffle(restPool),
        ].slice(0, DRAFT_POOL_SIZE);
      } else {
        this.draftCandidates = this.rewardRng.shuffle(this.heroPool).slice(0, DRAFT_POOL_SIZE);
      }
      this.draftPicked = [];
    } else {
      const starters = options.starterHeroes ?? STARTER_HERO_IDS;
      for (let i = 0; i < starters.length; i++) {
        this.placeHeroAndMerge(starters[i]!);
      }
    }

    this.recomputeSynergies();
    this.syncEndlessAffixCache();
    if (!puzzleDef && this.hasWeeklyMutator('mut_iron_vanguard')) {
      const openingCap = this.getEffectiveMaxGateShield(true);
      this.gateShield = Math.min(openingCap, 3);
      this.ironVanguardOpeningPending = true;
    }
  }

  private syncEndlessAffixCache(): void {
    this.activeEndlessAffixes =
      this.endlessMode && this.wave >= 31 ? getEndlessCycleAffixes(this.seed, this.wave) : [];
    this.cachedNextEndlessAffixes =
      this.endlessMode || (this.options.waveSet === 'm1_full' && this.wave >= this.totalWaves)
        ? getNextEndlessCyclePreview(this.seed, this.wave).affixes
        : [];
  }

  private applyRuneInternal(runeId: RuneId, emitEvent: boolean): boolean {
    if (this.ownedRunes.includes(runeId)) return false;
    if (!hasOwnKey(RUNE_DEFS, runeId)) return false;
    const def = RUNE_DEFS[runeId];
    this.ownedRunes.push(runeId);
    this.cachedRuneBonuses = computeRuneBonuses(this.ownedRunes);

    if (def.effects.grantRerolls) {
      this.rerolls += def.effects.grantRerolls;
    }
    if (def.effects.healBaseHp) {
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + def.effects.healBaseHp);
    }

    if (def.effects.bonusTag) {
      this.recomputeSynergies();
    }

    // Refresh range for deployed heroes if highlandExtraRange or globalRangeMult changed
    this.refreshDeployedHeroRanges();

    if (emitEvent) {
      this.events.push({
        type: 'rune_acquired',
        tick: this.tick,
        runeId,
        name: def.name,
      });
    }
    return true;
  }

  private refreshDeployedHeroRanges(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const h = this.slots[i];
      if (h) {
        h.effectiveRange = this.computeEffectiveRange(h.id, h.terrain, h.slotIndex);
      }
    }
  }

  private getMirrorLinkedPartner(slotIndex: number): HeroInternal | null {
    if (this.mapDef.id !== 'mirror_crossing') return null;
    const partnerSlot = getMapMirrorPartnerSlot(this.mapDef.id, slotIndex);
    if (partnerSlot === null) return null;
    const hero = this.slots[slotIndex];
    const partner = this.slots[partnerSlot];
    if (!hero || !partner || hero.id === partner.id) return null;
    const tagsA = HERO_DEFS[hero.id].tags;
    const tagsB = HERO_DEFS[partner.id].tags;
    return tagsA[0] === tagsB[0] || tagsA[0] === tagsB[1] || tagsA[1] === tagsB[0] || tagsA[1] === tagsB[1]
      ? partner
      : null;
  }

  private getMirrorLinkedSlotList(): number[] {
    const linked: number[] = [];
    for (let i = 0; i < this.slots.length; i++) {
      if (this.getMirrorLinkedPartner(i) !== null) {
        linked.push(i);
      }
    }
    return linked;
  }

  private getEffectiveTerrainBonusForSlot(slotIndex: number, terrain: TerrainType): TerrainBonus {
    const base = this.getEffectiveTerrainBonus(terrain);
    if (this.mapDef.id !== 'mirror_crossing') return base;
    const partner = this.getMirrorLinkedPartner(slotIndex);
    if (!partner || partner.terrain === terrain) return base;
    const pBonus = this.getEffectiveTerrainBonus(partner.terrain);
    return {
      ...base,
      rangeMult: base.rangeMult + (pBonus.rangeMult - 1) * 0.5,
      aoeDamageMult: base.aoeDamageMult + (pBonus.aoeDamageMult - 1) * 0.5,
      energyRateMult: base.energyRateMult + (pBonus.energyRateMult - 1) * 0.5,
    };
  }

  private hasWeeklyMutator(id: WeeklyMutatorId): boolean {
    return this.weeklyMutatorSet.size > 0 && this.weeklyMutatorSet.has(id);
  }

  private hasAscensionMapLeyline(id?: MapLeylineId): boolean {
    if (this.difficultyDef.tier < 2) return false;
    if (this.puzzleId !== undefined && !this.puzzleEnableMapLeyline) return false;
    return id === undefined || this.mapDef.ascensionLeyline.id === id;
  }

  private isPuzzleWaveTwinBoss(): boolean {
    if (this.puzzleId === undefined) return false;
    const waveDef = this.waves[this.wave - 1];
    if (!waveDef) return false;
    let bossCount = 0;
    for (let i = 0; i < waveDef.groups.length; i++) {
      const g = waveDef.groups[i]!;
      if (ENEMY_DEFS[g.enemyId].isBoss) {
        bossCount += g.count;
        if (bossCount >= 2) return true;
      }
    }
    return false;
  }

  private isTriBalanceLeylineActive(): boolean {
    if (!this.hasAscensionMapLeyline('leyline_tri_balance')) return false;
    let hasHighland = false;
    let hasChoke = false;
    let hasSpring = false;
    for (let i = 0; i < this.slots.length; i++) {
      const h = this.slots[i];
      if (!h) continue;
      if (getHeroTerrainFit(h.id, h.terrain).fit === 'neutral') continue;
      if (h.terrain === 'highland') hasHighland = true;
      else if (h.terrain === 'choke') hasChoke = true;
      else if (h.terrain === 'spring') hasSpring = true;
    }
    return hasHighland && hasChoke && hasSpring;
  }

  private getEffectiveTerrainBonus(terrain: TerrainType): TerrainBonus {
    return getTerrainBonus(terrain, this.weeklyMutators, this.endlessTerrainResonanceStacks * 0.5);
  }

  private computeEffectiveRange(heroId: HeroId, terrain: TerrainType, slotIndex?: number): number {
    const partner =
      slotIndex !== undefined && this.mapDef.id === 'mirror_crossing'
        ? this.getMirrorLinkedPartner(slotIndex)
        : null;
    const mirrorSharedHighland = Boolean(partner && partner.terrain === 'highland' && terrain !== 'highland');
    return computeProjectedHeroRange(
      heroId,
      terrain,
      this.cachedRuneBonuses,
      this.weeklyMutators,
      this.endlessTerrainResonanceStacks * 0.5,
      mirrorSharedHighland,
    );
  }

  private scaleGateShieldForMutators(amount: number): number {
    if (amount <= 0) return 0;
    let scaled = amount;
    if (this.hasWeeklyMutator('mut_iron_vanguard')) {
      scaled *= 2;
    }
    if (this.hasWeeklyMutator('mut_glass_cannon')) {
      scaled = Math.floor(scaled / 2);
    }
    return scaled;
  }

  private getEffectiveMaxGateShield(includeUltBaseFloor = false): number {
    const triCapBonus = this.isTriBalanceLeylineActive() ? 2 : 0;
    const rawCap =
      (includeUltBaseFloor
        ? Math.max(4, this.cachedBonuses.maxGateShield)
        : this.cachedBonuses.maxGateShield) +
      this.cachedRuneBonuses.maxGateShield +
      this.endlessGateShieldCapBonus +
      triCapBonus;
    if (rawCap <= 0) return 0;
    const afterEchoPenalty =
      this.endlessDualEchoStacks > 0 ? Math.max(1, rawCap - this.endlessDualEchoStacks) : rawCap;
    return Math.max(1, this.scaleGateShieldForMutators(afterEchoPenalty));
  }

  private computeBossInterruptRefundBonus(maxEnergy: number): number {
    const overclockBonus = this.hasWeeklyMutator('mut_overclock_boss') ? maxEnergy * 0.5 : 0;
    const pactBonus =
      this.endlessFrostShatterStacks > 0 ? maxEnergy * 0.35 * this.endlessFrostShatterStacks : 0;
    const runeTeamBonus = this.cachedRuneBonuses.bossInterruptTeamEnergy;
    const bloodForgeBonus = Math.min(20, 10 * this.endlessBloodForgeStacks);
    return overclockBonus + pactBonus + runeTeamBonus + bloodForgeBonus;
  }

  private getMaxOvercharge(hero: HeroInternal): number {
    const mutOverchargeBonus = this.hasWeeklyMutator('mut_overcharge_tide') ? 25 : 0;
    return (
      hero.maxEnergy + OVERCHARGE_BONUS + this.cachedRuneBonuses.extraOvercharge + mutOverchargeBonus
    );
  }

  private getEffectiveOverchargeAmpPer10(): number {
    return (
      this.cachedRuneBonuses.overchargeAmpPer10 +
      (this.hasWeeklyMutator('mut_overcharge_tide') ? 0.08 : 0)
    );
  }

  private isHeroIdealResonant(hero: HeroInternal): boolean {
    if (getHeroTerrainFit(hero.id, hero.terrain).fit === 'ideal') return true;
    const partner = this.getMirrorLinkedPartner(hero.slotIndex);
    return partner !== null && getHeroTerrainFit(hero.id, partner.terrain).fit === 'ideal';
  }

  /**
   * Adds a 1★ hero copy during prep phase onto the first open board slot (or bench if full),
   * performs automatic 3-of-a-kind cascading star merges (3×1★→2★, 3×2★→3★),
   * and logs the command for bit-exact deterministic replay.
   */
  recruitHero(heroId: HeroId): RecruitResult {
    return this.handleRecruitHero(heroId);
  }

  private handleRecruitHero(heroId: HeroId): RecruitResult {
    if (
      this.phase !== 'prep' ||
      this.options.enableDraft ||
      this.puzzleId !== undefined ||
      !hasOwnKey(HERO_DEFS, heroId) ||
      !this.heroPool.includes(heroId)
    ) {
      return { mergedTo: null, slotIndex: null, benchIndex: null };
    }
    const result = this.placeHeroAndMerge(heroId);
    if (result.mergedTo !== null || result.slotIndex !== null || result.benchIndex !== null) {
      this.commandLog.push({
        tick: this.tick,
        command: { type: 'recruit_hero', heroId },
      });
    }
    return result;
  }

  private placeHeroAndMerge(heroId: HeroId): RecruitResult {
    const emptySlot = this.slots.findIndex((s) => s === null);
    let placedSlot: number | null = null;
    let placedBench: number | null = null;

    if (emptySlot >= 0) {
      this.slots[emptySlot] = this.createBoardHero(heroId, 1, emptySlot);
      placedSlot = emptySlot;
    } else if (this.bench.length < MAX_BENCH_SIZE) {
      this.bench.push({
        instanceId: this.nextHeroInstanceId++,
        id: heroId,
        star: 1,
        energy: INITIAL_HERO_ENERGY,
        totalDamage: 0,
        kills: 0,
        ultCasts: 0,
      });
      placedBench = this.bench.length - 1;
    } else {
      // Check if adding a virtual 3rd copy triggers an immediate merge even when bench is full
      const canMergeOneStar = this.countHeroCopies(heroId, 1) >= 2;
      if (!canMergeOneStar) {
        return { mergedTo: null, slotIndex: null, benchIndex: null };
      }
      this.bench.push({
        instanceId: this.nextHeroInstanceId++,
        id: heroId,
        star: 1,
        energy: INITIAL_HERO_ENERGY,
        totalDamage: 0,
        kills: 0,
        ultCasts: 0,
      });
      placedBench = this.bench.length - 1;
    }

    const merged = this.resolveStarMerges(heroId);
    this.recomputeSynergies();

    if (merged.mergedTo !== null) {
      return merged;
    }
    return {
      mergedTo: null,
      slotIndex: placedSlot,
      benchIndex: placedBench,
    };
  }

  issueCommand(command: SimCommand): boolean {
    switch (command.type) {
      case 'pick_draft_hero':
        return this.handlePickDraftHero(command.heroId);
      case 'swap_slot':
        return this.handleSwapSlot(command.fromSlot, command.toSlot);
      case 'deploy_bench':
        return this.handleDeployBench(command.benchIndex, command.slotIndex);
      case 'move_to_bench':
        return this.handleMoveToBench(command.slotIndex);
      case 'recruit_hero': {
        const res = this.handleRecruitHero(command.heroId);
        return res.mergedTo !== null || res.slotIndex !== null || res.benchIndex !== null;
      }
      case 'pick_reward':
        return this.handlePickReward(command.choiceIndex);
      case 'reroll_reward':
        return this.handleRerollReward();
      case 'skip_reward':
        return this.handleSkipReward();
      case 'enter_endless':
        return this.handleEnterEndless();
      case 'start_wave':
        return this.handleStartWave();
      case 'cast_ult':
        return this.handleCastUlt(command.slotIndex);
    }
  }

  step(ticks = 1): void {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new RangeError(`Invalid step tick count: ${ticks}`);
    }
    for (let i = 0; i < ticks; i++) {
      this.stepOnce();
    }
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) {
      return [];
    }
    const drained = this.events;
    this.events = [];
    return drained;
  }

  getSnapshot(): SimSnapshot {
    const slots: (HeroState | null)[] = this.slots.map((h) => (h ? this.cloneHero(h) : null));
    const heroes: HeroState[] = [];
    for (let i = 0; i < slots.length; i++) {
      const h = slots[i];
      if (h) heroes.push(h);
    }

    let anyLeakDanger = false;
    let anyBossTelegraph = false;
    let activeBoss: EnemyState | null = null;
    const enemies = this.enemies.map((e) => {
      if (e.dangerRatio >= LEAK_DANGER_RATIO) anyLeakDanger = true;
      if (e.bossTelegraphTimer > 0) anyBossTelegraph = true;
      const cloned = this.cloneEnemy(e);
      if (cloned.isBoss) {
        if (
          activeBoss === null ||
          (cloned.bossTelegraphTimer > 0 && activeBoss.bossTelegraphTimer <= 0) ||
          ((cloned.bossTelegraphTimer > 0) === (activeBoss.bossTelegraphTimer > 0) &&
            (cloned.dangerRatio > activeBoss.dangerRatio ||
              (cloned.dangerRatio === activeBoss.dangerRatio && cloned.id < activeBoss.id)))
        ) {
          activeBoss = cloned;
        }
      }
      return cloned;
    });

    return {
      seed: this.seed,
      tick: this.tick,
      mapId: this.mapDef.id,
      difficulty: this.difficultyDef.id,
      ...(this.hasAscensionMapLeyline() ? { activeMapLeyline: this.mapDef.ascensionLeyline } : {}),
      ...(this.hasAscensionMapLeyline('leyline_tri_balance')
        ? { triBalanceLeylineActive: this.isTriBalanceLeylineActive() }
        : {}),
      ...(this.mapDef.id === 'mirror_crossing'
        ? { mirrorLinkedSlots: this.getMirrorLinkedSlotList() }
        : {}),
      ...(this.puzzleId !== undefined ? { puzzleId: this.puzzleId } : {}),
      phase: this.phase,
      wave: this.wave,
      totalWaves: this.totalWaves,
      endlessMode: this.endlessMode,
      ...((this.endlessMode && isEndlessTwinBossWave(this.wave)) || this.isPuzzleWaveTwinBoss()
        ? { isTwinBossWave: true }
        : {}),
      endlessAffixes: [...this.activeEndlessAffixes],
      nextEndlessAffixes: [...this.cachedNextEndlessAffixes],
      endlessPacts: [...this.endlessPactHistory],
      weeklyMutators: [...this.weeklyMutators],
      waveTime: this.waveTime,
      pendingSpawns: Math.max(0, this.spawnQueue.length - this.spawnCursor),
      baseHp: this.baseHp,
      maxBaseHp: this.maxBaseHp,
      gateShield: this.gateShield,
      ultResonanceTimer: this.ultResonanceTimer,
      ultResonanceComboUsed: this.ultResonanceComboUsed,
      ...(this.hasWeeklyMutator('mut_crossfire_tempo')
        ? {
            mutCrossfireWindowTimer: this.mutCrossfireWindowTimer,
            mutCrossfireLastHeroId: this.mutCrossfireLastHeroId,
            mutCrossfireAsBuffTimer: this.mutCrossfireAsBuffTimer,
          }
        : {}),
      anyLeakDanger,
      anyBossTelegraph,
      activeBoss,
      slots,
      heroes,
      bench: this.bench.map((b) => ({
        instanceId: b.instanceId,
        id: b.id,
        star: b.star,
        totalDamage: b.totalDamage,
        kills: b.kills,
        ultCasts: b.ultCasts,
      })),
      enemies,
      projectiles: this.projectiles.map((p) => this.cloneProjectile(p)),
      zones: this.zones.map((z) => this.cloneZone(z)),
      synergies: this.cachedSynergies.map((s) => ({ ...s })),
      synergyBonuses: { ...this.cachedBonuses },
      runes: [...this.ownedRunes],
      runeBonuses: {
        ...this.cachedRuneBonuses,
        bonusTagCounts: { ...this.cachedRuneBonuses.bonusTagCounts },
      },
      rerolls: this.rerolls,
      draft:
        this.phase === 'draft'
          ? {
              candidates: [...this.draftCandidates],
              picked: [...this.draftPicked],
              picksNeeded: DRAFT_PICKS_NEEDED,
            }
          : null,
      rewardChoices: this.rewardChoices.map((c) => ({
        ...c,
        synergyDeltas: c.synergyDeltas.map((d) => ({ ...d })),
      })),
      stats: { ...this.stats },
    };
  }

  /**
   * Zero-allocation pooled snapshot view for 60Hz active-wave rendering.
   * Delegates to immutable `getSnapshot()` whenever `phase !== 'wave'`.
   * Callers MUST treat the returned object and its nested arrays/elements as ephemeral read-only views
   * valid until the next `getRenderSnapshot()` call.
   */
  getRenderSnapshot(): SimSnapshot {
    if (this.phase !== 'wave') {
      return this.getSnapshot();
    }

    const slotCount = this.slots.length;
    this.renderSlots.length = slotCount;
    this.renderHeroes.length = 0;
    let heroPoolIdx = 0;
    for (let i = 0; i < slotCount; i++) {
      const h = this.slots[i];
      if (!h) {
        this.renderSlots[i] = null;
      } else {
        let pooled = this.renderHeroPool[heroPoolIdx];
        if (!pooled) {
          pooled = {
            instanceId: h.instanceId,
            id: h.id,
            star: h.star,
            slotIndex: h.slotIndex,
            x: h.x,
            y: h.y,
            terrain: h.terrain,
            effectiveRange: h.effectiveRange,
            energy: h.energy,
            maxEnergy: h.maxEnergy,
            maxOvercharge: this.getMaxOvercharge(h),
            attackCooldown: h.attackCooldown,
            facingAngle: h.facingAngle,
            totalDamage: h.totalDamage,
            kills: h.kills,
            ultCasts: h.ultCasts,
          };
          this.renderHeroPool[heroPoolIdx] = pooled;
        } else {
          pooled.instanceId = h.instanceId;
          pooled.id = h.id;
          pooled.star = h.star;
          pooled.slotIndex = h.slotIndex;
          pooled.x = h.x;
          pooled.y = h.y;
          pooled.terrain = h.terrain;
          pooled.effectiveRange = h.effectiveRange;
          pooled.energy = h.energy;
          pooled.maxEnergy = h.maxEnergy;
          pooled.maxOvercharge = this.getMaxOvercharge(h);
          pooled.attackCooldown = h.attackCooldown;
          pooled.facingAngle = h.facingAngle;
          pooled.totalDamage = h.totalDamage;
          pooled.kills = h.kills;
          pooled.ultCasts = h.ultCasts;
        }
        heroPoolIdx += 1;
        this.renderSlots[i] = pooled;
        this.renderHeroes.push(pooled);
      }
    }

    let anyLeakDanger = false;
    let anyBossTelegraph = false;
    let activeBoss: EnemyState | null = null;
    const deathwardActive = this.difficultyDef.deathwardShieldRatio > 0;
    const enemyCount = this.enemies.length;
    this.renderEnemies.length = enemyCount;
    for (let i = 0; i < enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.dangerRatio >= LEAK_DANGER_RATIO) anyLeakDanger = true;
      if (e.bossTelegraphTimer > 0) anyBossTelegraph = true;
      const isStealth = this.isEnemyStealthed(e);
      const bossSkillName = ENEMY_DEFS[e.type].bossSkillName ?? '';
      const hasDeathward = deathwardActive && !e.isSummon && (e.isElite || e.spawnedWithShield);
      let pooled = this.renderEnemyPool[i];
      if (!pooled) {
        pooled = {
          id: e.id,
          type: e.type,
          x: e.x,
          y: e.y,
          angle: e.angle,
          progress: e.progress,
          dangerRatio: e.dangerRatio,
          hp: e.hp,
          maxHp: e.maxHp,
          shield: e.shield,
          maxShield: e.maxShield,
          speed: e.speed,
          armor: e.armor,
          effectiveArmor: e.effectiveArmor,
          leakDamage: e.leakDamage,
          radius: e.radius,
          isFlying: e.isFlying,
          isStealth,
          revealedTimer: e.revealedTimer,
          isElite: e.isElite,
          isBoss: e.isBoss,
          isSummon: e.isSummon,
          hasteTimer: e.hasteTimer,
          bossTelegraphTimer: e.bossTelegraphTimer,
          bossSkillName,
          slowRatio: e.slowRatio,
          slowTimer: e.slowTimer,
          freezeTimer: e.freezeTimer,
          burnDps: e.burnDps,
          burnTimer: e.burnTimer,
          armorBreakTimer: e.armorBreakTimer,
          vulnRatio: e.vulnRatio,
          vulnTimer: e.vulnTimer,
          ultSetupTimer: e.ultSetupTimer,
          ccResist: e.ccResist,
          veiledTimer: e.veiledStealthTimer,
          hasDeathward,
        };
        this.renderEnemyPool[i] = pooled;
      } else {
        pooled.id = e.id;
        pooled.type = e.type;
        pooled.x = e.x;
        pooled.y = e.y;
        pooled.angle = e.angle;
        pooled.progress = e.progress;
        pooled.dangerRatio = e.dangerRatio;
        pooled.hp = e.hp;
        pooled.maxHp = e.maxHp;
        pooled.shield = e.shield;
        pooled.maxShield = e.maxShield;
        pooled.speed = e.speed;
        pooled.armor = e.armor;
        pooled.effectiveArmor = e.effectiveArmor;
        pooled.leakDamage = e.leakDamage;
        pooled.radius = e.radius;
        pooled.isFlying = e.isFlying;
        pooled.isStealth = isStealth;
        pooled.revealedTimer = e.revealedTimer;
        pooled.isElite = e.isElite;
        pooled.isBoss = e.isBoss;
        pooled.isSummon = e.isSummon;
        pooled.hasteTimer = e.hasteTimer;
        pooled.bossTelegraphTimer = e.bossTelegraphTimer;
        pooled.bossSkillName = bossSkillName;
        pooled.slowRatio = e.slowRatio;
        pooled.slowTimer = e.slowTimer;
        pooled.freezeTimer = e.freezeTimer;
        pooled.burnDps = e.burnDps;
        pooled.burnTimer = e.burnTimer;
        pooled.armorBreakTimer = e.armorBreakTimer;
        pooled.vulnRatio = e.vulnRatio;
        pooled.vulnTimer = e.vulnTimer;
        pooled.ultSetupTimer = e.ultSetupTimer;
        pooled.ccResist = e.ccResist;
        pooled.veiledTimer = e.veiledStealthTimer;
        pooled.hasDeathward = hasDeathward;
      }
      if (pooled.isBoss) {
        if (
          activeBoss === null ||
          (pooled.bossTelegraphTimer > 0 && activeBoss.bossTelegraphTimer <= 0) ||
          ((pooled.bossTelegraphTimer > 0) === (activeBoss.bossTelegraphTimer > 0) &&
            (pooled.dangerRatio > activeBoss.dangerRatio ||
              (pooled.dangerRatio === activeBoss.dangerRatio && pooled.id < activeBoss.id)))
        ) {
          activeBoss = pooled;
        }
      }
      this.renderEnemies[i] = pooled;
    }

    const projCount = this.projectiles.length;
    this.renderProjectiles.length = projCount;
    for (let i = 0; i < projCount; i++) {
      const p = this.projectiles[i]!;
      let pooled = this.renderProjPool[i];
      if (!pooled) {
        pooled = {
          id: p.id,
          heroId: p.heroId,
          heroInstanceId: p.heroInstanceId,
          slotIndex: p.slotIndex,
          color: p.color,
          x: p.x,
          y: p.y,
          targetId: p.targetId,
          targetX: p.targetX,
          targetY: p.targetY,
          speed: p.speed,
          damage: p.damage,
          splashRadius: p.splashRadius,
          aoeDamageMult: p.aoeDamageMult,
        };
        this.renderProjPool[i] = pooled;
      } else {
        pooled.id = p.id;
        pooled.heroId = p.heroId;
        pooled.heroInstanceId = p.heroInstanceId;
        pooled.slotIndex = p.slotIndex;
        pooled.color = p.color;
        pooled.x = p.x;
        pooled.y = p.y;
        pooled.targetId = p.targetId;
        pooled.targetX = p.targetX;
        pooled.targetY = p.targetY;
        pooled.speed = p.speed;
        pooled.damage = p.damage;
        pooled.splashRadius = p.splashRadius;
        pooled.aoeDamageMult = p.aoeDamageMult;
      }
      this.renderProjectiles[i] = pooled;
    }

    const zoneCount = this.zones.length;
    this.renderZones.length = zoneCount;
    for (let i = 0; i < zoneCount; i++) {
      const z = this.zones[i]!;
      let pooled = this.renderZonePool[i];
      if (!pooled) {
        pooled = {
          id: z.id,
          kind: z.kind,
          heroId: z.heroId,
          color: z.color,
          x: z.x,
          y: z.y,
          angle: z.angle,
          radius: z.radius,
          remaining: z.remaining,
          duration: z.duration,
        };
        this.renderZonePool[i] = pooled;
      } else {
        pooled.id = z.id;
        pooled.kind = z.kind;
        pooled.heroId = z.heroId;
        pooled.color = z.color;
        pooled.x = z.x;
        pooled.y = z.y;
        pooled.angle = z.angle;
        pooled.radius = z.radius;
        pooled.remaining = z.remaining;
        pooled.duration = z.duration;
      }
      this.renderZones[i] = pooled;
    }

    let snap = this.renderWaveSnap;
    if (snap === null || snap.wave !== this.wave) {
      snap = {
        seed: this.seed,
        tick: this.tick,
        mapId: this.mapDef.id,
        difficulty: this.difficultyDef.id,
        ...(this.hasAscensionMapLeyline() ? { activeMapLeyline: this.mapDef.ascensionLeyline } : {}),
        ...(this.hasAscensionMapLeyline('leyline_tri_balance')
          ? { triBalanceLeylineActive: this.isTriBalanceLeylineActive() }
          : {}),
        ...(this.mapDef.id === 'mirror_crossing'
          ? { mirrorLinkedSlots: this.getMirrorLinkedSlotList() }
          : {}),
        ...(this.puzzleId !== undefined ? { puzzleId: this.puzzleId } : {}),
        phase: 'wave',
        wave: this.wave,
        totalWaves: this.totalWaves,
        endlessMode: this.endlessMode,
        ...((this.endlessMode && isEndlessTwinBossWave(this.wave)) || this.isPuzzleWaveTwinBoss()
          ? { isTwinBossWave: true }
          : {}),
        endlessAffixes: [...this.activeEndlessAffixes],
        nextEndlessAffixes: [...this.cachedNextEndlessAffixes],
        endlessPacts: [...this.endlessPactHistory],
        weeklyMutators: [...this.weeklyMutators],
        waveTime: this.waveTime,
        pendingSpawns: Math.max(0, this.spawnQueue.length - this.spawnCursor),
        baseHp: this.baseHp,
        maxBaseHp: this.maxBaseHp,
        gateShield: this.gateShield,
        ultResonanceTimer: this.ultResonanceTimer,
        ultResonanceComboUsed: this.ultResonanceComboUsed,
        ...(this.hasWeeklyMutator('mut_crossfire_tempo')
          ? {
              mutCrossfireWindowTimer: this.mutCrossfireWindowTimer,
              mutCrossfireLastHeroId: this.mutCrossfireLastHeroId,
              mutCrossfireAsBuffTimer: this.mutCrossfireAsBuffTimer,
            }
          : {}),
        anyLeakDanger,
        anyBossTelegraph,
        activeBoss,
        slots: this.renderSlots,
        heroes: this.renderHeroes,
        bench: this.bench.map((b) => ({
          instanceId: b.instanceId,
          id: b.id,
          star: b.star,
          totalDamage: b.totalDamage,
          kills: b.kills,
          ultCasts: b.ultCasts,
        })),
        enemies: this.renderEnemies,
        projectiles: this.renderProjectiles,
        zones: this.renderZones,
        synergies: this.cachedSynergies.map((s) => ({ ...s })),
        synergyBonuses: { ...this.cachedBonuses },
        runes: [...this.ownedRunes],
        runeBonuses: {
          ...this.cachedRuneBonuses,
          bonusTagCounts: { ...this.cachedRuneBonuses.bonusTagCounts },
        },
        rerolls: this.rerolls,
        draft: null,
        rewardChoices: [],
        stats: { ...this.stats },
      };
      this.renderWaveSnap = snap;
    } else {
      snap.tick = this.tick;
      snap.totalWaves = this.totalWaves;
      snap.waveTime = this.waveTime;
      snap.pendingSpawns = Math.max(0, this.spawnQueue.length - this.spawnCursor);
      snap.baseHp = this.baseHp;
      snap.maxBaseHp = this.maxBaseHp;
      snap.gateShield = this.gateShield;
      snap.ultResonanceTimer = this.ultResonanceTimer;
      snap.ultResonanceComboUsed = this.ultResonanceComboUsed;
      if (this.hasWeeklyMutator('mut_crossfire_tempo')) {
        snap.mutCrossfireWindowTimer = this.mutCrossfireWindowTimer;
        snap.mutCrossfireLastHeroId = this.mutCrossfireLastHeroId;
        snap.mutCrossfireAsBuffTimer = this.mutCrossfireAsBuffTimer;
      }
      snap.anyLeakDanger = anyLeakDanger;
      snap.anyBossTelegraph = anyBossTelegraph;
      snap.activeBoss = activeBoss;
      snap.rerolls = this.rerolls;
      snap.stats.enemiesKilled = this.stats.enemiesKilled;
      snap.stats.enemiesLeaked = this.stats.enemiesLeaked;
      snap.stats.totalDamage = this.stats.totalDamage;
      snap.stats.ultCasts = this.stats.ultCasts;
      snap.stats.perfectUlts = this.stats.perfectUlts;
      snap.stats.earlyUlts = this.stats.earlyUlts;
    }
    return snap;
  }

  exportReplay(): SimReplay {
    const hasOptions =
      this.options.starterHeroes !== undefined ||
      this.options.starterRunes !== undefined ||
      this.options.unlockedHeroes !== undefined ||
      this.options.unlockedRunes !== undefined ||
      this.options.featuredHeroes !== undefined ||
      this.options.featuredRunes !== undefined ||
      this.options.bonusTagCounts !== undefined ||
      this.options.enableDraft !== undefined ||
      this.options.enableRewards !== undefined ||
      this.options.waveSet !== undefined ||
      this.options.mapId !== undefined ||
      this.options.difficulty !== undefined ||
      this.options.startWave !== undefined ||
      (this.options.weeklyMutators !== undefined && this.options.weeklyMutators.length > 0) ||
      this.options.puzzleId !== undefined ||
      this.options.balanceVersion !== undefined;
    return {
      seed: this.seed,
      totalTicks: this.tick,
      commands: this.commandLog.map((entry) => ({
        tick: entry.tick,
        command: { ...entry.command },
      })),
      ...(hasOptions
        ? {
            options: {
              ...(this.options.starterHeroes ? { starterHeroes: [...this.options.starterHeroes] } : {}),
              ...(this.options.starterRunes ? { starterRunes: [...this.options.starterRunes] } : {}),
              ...(this.options.unlockedHeroes
                ? { unlockedHeroes: [...this.options.unlockedHeroes] }
                : {}),
              ...(this.options.unlockedRunes ? { unlockedRunes: [...this.options.unlockedRunes] } : {}),
              ...(this.options.featuredHeroes
                ? { featuredHeroes: [...this.options.featuredHeroes] }
                : {}),
              ...(this.options.featuredRunes
                ? { featuredRunes: [...this.options.featuredRunes] }
                : {}),
              ...(this.options.bonusTagCounts ? { bonusTagCounts: { ...this.options.bonusTagCounts } } : {}),
              ...(this.options.enableDraft !== undefined ? { enableDraft: this.options.enableDraft } : {}),
              ...(this.options.enableRewards !== undefined ? { enableRewards: this.options.enableRewards } : {}),
              ...(this.options.waveSet !== undefined ? { waveSet: this.options.waveSet } : {}),
              ...(this.options.mapId !== undefined ? { mapId: this.options.mapId } : {}),
              ...(this.options.difficulty !== undefined ? { difficulty: this.options.difficulty } : {}),
              ...(this.options.startWave !== undefined ? { startWave: this.options.startWave } : {}),
              ...(this.options.weeklyMutators && this.options.weeklyMutators.length > 0
                ? { weeklyMutators: [...this.options.weeklyMutators] }
                : {}),
              ...(this.options.puzzleId !== undefined ? { puzzleId: this.options.puzzleId } : {}),
              ...(this.options.balanceVersion !== undefined
                ? { balanceVersion: this.options.balanceVersion }
                : {}),
            },
          }
        : {}),
    };
  }

  static validateReplayPayload(replay: SimReplay): string | null {
    if (
      !replay ||
      typeof replay !== 'object' ||
      typeof replay.seed !== 'number' ||
      !Number.isFinite(replay.seed) ||
      !Number.isInteger(replay.totalTicks) ||
      replay.totalTicks < 0 ||
      !Array.isArray(replay.commands)
    ) {
      return '回放数据结构不完整';
    }
    if (replay.totalTicks > MAX_VERIFY_REPLAY_TICKS) {
      return `回放时长超限（最大允许 ${MAX_VERIFY_REPLAY_TICKS} ticks）`;
    }
    if (replay.commands.length > MAX_VERIFY_REPLAY_COMMANDS) {
      return `回放命令数超限（最大允许 ${MAX_VERIFY_REPLAY_COMMANDS} 条）`;
    }
    if (replay.options !== undefined) {
      if (!replay.options || typeof replay.options !== 'object' || Array.isArray(replay.options)) {
        return '回放配置 options 字段格式无效';
      }
      const opt = replay.options;
      if (opt.balanceVersion !== undefined && !isValidSimBalanceVersion(opt.balanceVersion)) {
        return '回放配置中含非法平衡版本号';
      }
      if (opt.puzzleId !== undefined) {
        if (!isValidPuzzleId(opt.puzzleId)) {
          return '回放配置中含无效的残局编号';
        }
        if (
          opt.mapId !== undefined ||
          opt.difficulty !== undefined ||
          opt.waveSet !== undefined ||
          opt.enableDraft !== undefined ||
          opt.enableRewards !== undefined ||
          opt.startWave !== undefined ||
          opt.starterHeroes !== undefined ||
          opt.starterRunes !== undefined ||
          opt.unlockedHeroes !== undefined ||
          opt.unlockedRunes !== undefined ||
          opt.featuredHeroes !== undefined ||
          opt.featuredRunes !== undefined ||
          opt.bonusTagCounts !== undefined ||
          opt.weeklyMutators !== undefined
        ) {
          return '残局回放不允许附带额外规则覆盖字段';
        }
      }
      if (
        (opt.unlockedHeroes !== undefined && !Array.isArray(opt.unlockedHeroes)) ||
        (opt.unlockedRunes !== undefined && !Array.isArray(opt.unlockedRunes)) ||
        (opt.starterHeroes !== undefined &&
          (!Array.isArray(opt.starterHeroes) ||
            !opt.starterHeroes.every((id) => hasOwnKey(HERO_DEFS, id)))) ||
        (opt.starterRunes !== undefined &&
          (!Array.isArray(opt.starterRunes) ||
            !opt.starterRunes.every((id) => hasOwnKey(RUNE_DEFS, id)))) ||
        (opt.mapId !== undefined && !isValidMapId(opt.mapId)) ||
        (opt.difficulty !== undefined && !isValidDifficultyId(opt.difficulty))
      ) {
        return '回放配置中含非法英雄、符文、山道或难度标识';
      }
      if (opt.weeklyMutators !== undefined) {
        if (
          !Array.isArray(opt.weeklyMutators) ||
          opt.weeklyMutators.length === 0 ||
          opt.weeklyMutators.length > ALL_WEEKLY_MUTATOR_IDS.length ||
          !opt.weeklyMutators.every((id) => isValidWeeklyMutatorId(id)) ||
          new Set(opt.weeklyMutators).size !== opt.weeklyMutators.length
        ) {
          return '回放配置中含非法或重复的每周规则标识';
        }
      }
      if (opt.featuredHeroes !== undefined) {
        if (
          !Array.isArray(opt.featuredHeroes) ||
          opt.featuredHeroes.length === 0 ||
          opt.featuredHeroes.length > DRAFT_POOL_SIZE ||
          !opt.featuredHeroes.every((id) => hasOwnKey(HERO_DEFS, id)) ||
          new Set(opt.featuredHeroes).size !== opt.featuredHeroes.length
        ) {
          return '回放配置中含非法或重复的置顶英雄列表';
        }
        if (Array.isArray(opt.unlockedHeroes)) {
          const validPool = [
            ...new Set(opt.unlockedHeroes.filter((id) => hasOwnKey(HERO_DEFS, id))),
          ];
          if (validPool.length >= DRAFT_POOL_SIZE) {
            const poolSet = new Set<HeroId>(validPool);
            if (!opt.featuredHeroes.every((id) => poolSet.has(id))) {
              return '回放配置中含未解锁的置顶英雄';
            }
          }
        }
      }
      if (opt.featuredRunes !== undefined) {
        if (
          !Array.isArray(opt.featuredRunes) ||
          opt.featuredRunes.length === 0 ||
          opt.featuredRunes.length > MAX_FEATURED_RUNES ||
          !opt.featuredRunes.every((id) => hasOwnKey(RUNE_DEFS, id)) ||
          new Set(opt.featuredRunes).size !== opt.featuredRunes.length
        ) {
          return '回放配置中含非法或重复的置顶符文列表';
        }
        if (Array.isArray(opt.unlockedRunes)) {
          const validRunePool = [
            ...new Set(opt.unlockedRunes.filter((id) => hasOwnKey(RUNE_DEFS, id))),
          ];
          if (validRunePool.length > 0) {
            const runeSet = new Set<RuneId>(validRunePool);
            if (!opt.featuredRunes.every((id) => runeSet.has(id))) {
              return '回放配置中含未解锁的置顶符文';
            }
          }
        }
      }
    }
    for (let i = 0; i < replay.commands.length; i++) {
      const entry = replay.commands[i];
      if (
        !entry ||
        typeof entry !== 'object' ||
        !Number.isInteger(entry.tick) ||
        entry.tick < 0 ||
        entry.tick > replay.totalTicks ||
        !entry.command ||
        typeof entry.command !== 'object'
      ) {
        return `第 ${i + 1} 条回放命令格式无效`;
      }
      const cmd = entry.command as Record<string, unknown>;
      let cmdValid = false;
      switch (cmd.type) {
        case 'start_wave':
        case 'reroll_reward':
        case 'skip_reward':
        case 'enter_endless':
          cmdValid = true;
          break;
        case 'pick_draft_hero':
        case 'recruit_hero':
          cmdValid = typeof cmd.heroId === 'string' && hasOwnKey(HERO_DEFS, cmd.heroId);
          break;
        case 'swap_slot':
          cmdValid =
            Number.isInteger(cmd.fromSlot) &&
            (cmd.fromSlot as number) >= 0 &&
            Number.isInteger(cmd.toSlot) &&
            (cmd.toSlot as number) >= 0;
          break;
        case 'deploy_bench':
          cmdValid =
            Number.isInteger(cmd.benchIndex) &&
            (cmd.benchIndex as number) >= 0 &&
            Number.isInteger(cmd.slotIndex) &&
            (cmd.slotIndex as number) >= 0;
          break;
        case 'move_to_bench':
        case 'cast_ult':
          cmdValid = Number.isInteger(cmd.slotIndex) && (cmd.slotIndex as number) >= 0;
          break;
        case 'pick_reward':
          cmdValid = Number.isInteger(cmd.choiceIndex) && (cmd.choiceIndex as number) >= 0;
          break;
        default:
          cmdValid = false;
      }
      if (!cmdValid) {
        return `第 ${i + 1} 条回放命令类型或参数无效`;
      }
    }
    return null;
  }

  static restoreFromReplay(
    replay: SimReplay,
    expectedHash: string,
    balanceVersion?: number,
  ):
    | { readonly ok: true; readonly sim: RunelineSim; readonly stateHash: string }
    | { readonly ok: false; readonly error: string } {
    try {
      const validationErr = RunelineSim.validateReplayPayload(replay);
      if (validationErr) return { ok: false, error: validationErr };
      if (balanceVersion !== undefined && !isValidSimBalanceVersion(balanceVersion)) {
        return { ok: false, error: '存档平衡版本号无效' };
      }
      if (typeof expectedHash !== 'string' || expectedHash.length === 0) {
        return { ok: false, error: '存档校验哈希缺失' };
      }
      const sim = RunelineSim.replay(replay, balanceVersion);
      const stateHash = sim.getStateHash();
      if (stateHash !== expectedHash) {
        return {
          ok: false,
          error: `存档校验哈希不匹配（期望 ${expectedHash}，实得 ${stateHash}）`,
        };
      }
      return { ok: true, sim, stateHash };
    } catch {
      return { ok: false, error: '存档恢复异常（数据格式不合法）' };
    }
  }

  static verifyReplay(
    replay: SimReplay,
    expectedHash?: string,
    balanceVersion?: number,
  ): ReplayVerifyResult {
    const fail = (error: string): ReplayVerifyResult => ({
      ok: false,
      stateHash: '',
      phase: 'prep',
      wave: 0,
      totalWaves: 0,
      baseHp: 0,
      victory: false,
      hashMatched: false,
      isStandardRules: false,
      error,
    });
    try {
      const validationErr = RunelineSim.validateReplayPayload(replay);
      if (validationErr) return fail(validationErr);
      if (balanceVersion !== undefined && !isValidSimBalanceVersion(balanceVersion)) {
        return fail('回放平衡版本号无效');
      }

      const sim = RunelineSim.replay(replay, balanceVersion);
      const stateHash = sim.getStateHash();
      const snap = sim.getSnapshot();
      const opt = replay.options;
      const isStandardRules =
        opt?.puzzleId === undefined &&
        Boolean(opt?.enableDraft) &&
        Boolean(opt?.enableRewards) &&
        opt?.waveSet === 'm1_full' &&
        (opt?.startWave === undefined || opt.startWave === 1) &&
        opt?.starterHeroes === undefined &&
        opt?.starterRunes === undefined &&
        opt?.bonusTagCounts === undefined;
      const hashMatched = expectedHash === undefined ? true : expectedHash.length > 0 && stateHash === expectedHash;
      return {
        ok: hashMatched,
        stateHash,
        phase: snap.phase,
        wave: snap.wave,
        totalWaves: snap.totalWaves,
        baseHp: snap.baseHp,
        perfectUlts: snap.stats.perfectUlts,
        victory: snap.phase === 'victory',
        endlessMode: snap.endlessMode,
        hashMatched,
        isStandardRules,
        ...(hashMatched ? {} : { error: `校验哈希不匹配（期望 ${expectedHash || '空'}，实得 ${stateHash}）` }),
      };
    } catch {
      return fail('回放执行异常（数据格式不合法）');
    }
  }

  static replay(replay: SimReplay, balanceVersion?: number): RunelineSim {
    if (!Number.isInteger(replay.totalTicks) || replay.totalTicks < 0) {
      throw new RangeError(`Invalid replay totalTicks: ${replay.totalTicks}`);
    }
    if (balanceVersion !== undefined && !isValidSimBalanceVersion(balanceVersion)) {
      throw new RangeError(`Invalid replay balanceVersion: ${String(balanceVersion)}`);
    }
    const ordered = [...replay.commands].sort((a, b) => a.tick - b.tick);
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i]!.tick;
      if (!Number.isInteger(t) || t < 0 || t > replay.totalTicks) {
        throw new RangeError(`Invalid replay command tick: ${t}`);
      }
    }

    const effectiveBv = balanceVersion ?? replay.options?.balanceVersion;
    const simOpts: RunelineSimOptions | undefined =
      effectiveBv !== undefined ? { ...replay.options, balanceVersion: effectiveBv } : replay.options;
    const sim = new RunelineSim(replay.seed, simOpts);
    let cursor = 0;

    while (cursor < ordered.length && ordered[cursor]!.tick === 0) {
      sim.issueCommand(ordered[cursor]!.command);
      cursor += 1;
    }

    for (let targetTick = 1; targetTick <= replay.totalTicks; targetTick++) {
      sim.step(1);
      while (cursor < ordered.length && ordered[cursor]!.tick === targetTick) {
        sim.issueCommand(ordered[cursor]!.command);
        cursor += 1;
      }
      if (targetTick % 300 === 0) {
        sim.drainEvents();
      }
    }
    sim.drainEvents();

    return sim;
  }

  getBalanceVersion(): number {
    return this.balanceVersion;
  }

  private isV14SpringEchoRules(): boolean {
    return this.balanceVersion >= 14;
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  getTick(): number {
    return this.tick;
  }

  getStateHash(): string {
    let h = 0x811c9dc5;
    h = mixFnvInt(h, this.seed);
    h = mixFnvInt(h, this.tick);
    h = mixFnvStr(h, this.phase);
    h = mixFnvInt(h, this.wave);
    h = mixFnvInt(h, this.totalWaves);
    if (this.endlessMode) {
      h = mixFnvInt(h, 0x454e444c);
      h = mixFnvInt(h, this.activeEndlessAffixes.length);
      for (let i = 0; i < this.activeEndlessAffixes.length; i++) {
        h = mixFnvStr(h, this.activeEndlessAffixes[i]!);
      }
      h = mixFnvInt(h, this.endlessPactHistory.length);
      for (let i = 0; i < this.endlessPactHistory.length; i++) {
        h = mixFnvStr(h, this.endlessPactHistory[i]!);
      }
      h = mixFnvFloat(h, this.endlessGlobalDamageMult);
      h = mixFnvFloat(h, this.endlessEnemySpeedMult);
      h = mixFnvFloat(h, this.endlessPerfectUltBonus);
      h = mixFnvFloat(h, this.endlessEarlyUltPenaltyMult);
      h = mixFnvFloat(h, this.endlessUltShatterMin);
      h = mixFnvInt(h, this.endlessGateShieldCapBonus);
      h = mixFnvInt(h, this.endlessWaveStartShieldBonus);
      h = mixFnvFloat(h, this.endlessEnergyRateBonus);
      h = mixFnvFloat(h, this.endlessSymbiosisTimer);
      if (this.endlessEmberFrenzyStacks > 0) {
        h = mixFnvInt(h, 0x454d4252);
        h = mixFnvInt(h, this.endlessEmberFrenzyStacks);
        h = mixFnvInt(h, this.maxBaseHp);
      }
      if (this.endlessFrostShatterStacks > 0) {
        h = mixFnvInt(h, 0x46525348);
        h = mixFnvInt(h, this.endlessFrostShatterStacks);
      }
      if (this.endlessTerrainResonanceStacks > 0) {
        h = mixFnvInt(h, 0x54455252);
        h = mixFnvInt(h, this.endlessTerrainResonanceStacks);
      }
      if (this.endlessDualEchoStacks > 0) {
        h = mixFnvInt(h, 0x4455414c);
        h = mixFnvInt(h, this.endlessDualEchoStacks);
      }
      if (this.endlessBloodForgeStacks > 0) {
        h = mixFnvInt(h, 0x424c4446);
        h = mixFnvInt(h, this.endlessBloodForgeStacks);
      }
      if (this.endlessRallyTimer > 0) {
        h = mixFnvInt(h, 0x52414c59);
        h = mixFnvFloat(h, this.endlessRallyTimer);
      }
    }
    if (this.mapDef.id !== DEFAULT_MAP_ID) {
      h = mixFnvStr(h, this.mapDef.id);
    }
    if (this.difficultyDef.id !== DEFAULT_DIFFICULTY_ID) {
      h = mixFnvStr(h, this.difficultyDef.id);
    }
    if (this.puzzleId !== undefined) {
      h = mixFnvInt(h, 0x50555a4c);
      h = mixFnvStr(h, this.puzzleId);
    }
    if (this.weeklyMutators.length > 0) {
      h = mixFnvInt(h, 0x574b4d55);
      h = mixFnvInt(h, this.weeklyMutators.length);
      for (let i = 0; i < this.weeklyMutators.length; i++) {
        h = mixFnvStr(h, this.weeklyMutators[i]!);
      }
      if (this.mutAftershockShieldTimer > 0) {
        h = mixFnvInt(h, 0x4d53484c);
        h = mixFnvFloat(h, this.mutAftershockShieldTimer);
      }
      if (this.mutCrossfireWindowTimer > 0) {
        h = mixFnvInt(h, 0x4d434657);
        h = mixFnvFloat(h, this.mutCrossfireWindowTimer);
        if (this.mutCrossfireLastHeroId !== null) {
          h = mixFnvStr(h, this.mutCrossfireLastHeroId);
        }
      }
      if (this.mutCrossfireAsBuffTimer > 0) {
        h = mixFnvInt(h, 0x4d434641);
        h = mixFnvFloat(h, this.mutCrossfireAsBuffTimer);
      }
    }
    if (this.echoReservoirTimer > 0) {
      h = mixFnvInt(h, 0x4543484f);
      h = mixFnvFloat(h, this.echoReservoirTimer);
    }
    if (this.waveVeiledFirstSeen.size > 0) {
      h = mixFnvInt(h, 0x5646534e);
      const sortedSeen = [...this.waveVeiledFirstSeen].sort();
      for (let i = 0; i < sortedSeen.length; i++) {
        h = mixFnvStr(h, sortedSeen[i]!);
      }
    }
    h = mixFnvStr(h, this.options.waveSet ?? 'm0');
    h = mixFnvInt(h, this.baseHp);
    h = mixFnvInt(h, this.gateShield);
    if (this.ironVanguardOpeningPending) {
      h = mixFnvInt(h, 0x4952564e);
    }
    if (this.ultResonanceTimer > 0) {
      h = mixFnvFloat(h, this.ultResonanceTimer);
    }
    if (this.ultResonanceComboUsed) {
      h = mixFnvInt(h, 1);
    }
    if (this.normalComboPayoffCooldown > 0) {
      h = mixFnvInt(h, 0x434d42);
      h = mixFnvFloat(h, this.normalComboPayoffCooldown);
    }
    h = mixFnvInt(h, this.leakHalfCarry);
    h = mixFnvInt(h, this.rng.getState());
    h = mixFnvInt(h, this.rewardRng.getState());
    h = mixFnvFloat(h, this.waveTime);
    h = mixFnvInt(h, this.spawnCursor);
    h = mixFnvInt(h, this.nextHeroInstanceId);
    h = mixFnvInt(h, this.nextEnemyId);
    h = mixFnvInt(h, this.nextProjectileId);
    h = mixFnvInt(h, this.nextZoneId);
    h = mixFnvInt(h, this.stats.enemiesKilled);
    h = mixFnvInt(h, this.stats.enemiesLeaked);
    h = mixFnvFloat(h, this.stats.totalDamage);
    h = mixFnvInt(h, this.stats.ultCasts);
    h = mixFnvInt(h, this.stats.perfectUlts);
    h = mixFnvInt(h, this.stats.earlyUlts);
    for (let i = 0; i < ALL_TAGS.length; i++) {
      h = mixFnvInt(h, this.bonusTagCounts[ALL_TAGS[i]!]);
    }
    h = mixFnvInt(h, this.rerolls);
    h = mixFnvInt(h, this.ownedRunes.length);
    for (let i = 0; i < this.ownedRunes.length; i++) {
      h = mixFnvStr(h, this.ownedRunes[i]!);
    }
    h = mixFnvInt(h, this.draftCandidates.length);
    for (let i = 0; i < this.draftCandidates.length; i++) {
      h = mixFnvStr(h, this.draftCandidates[i]!);
    }
    if (this.options.unlockedHeroes !== undefined) {
      h = mixFnvInt(h, this.options.unlockedHeroes.length);
      for (let i = 0; i < this.options.unlockedHeroes.length; i++) {
        h = mixFnvStr(h, this.options.unlockedHeroes[i]!);
      }
    }
    if (this.options.unlockedRunes !== undefined) {
      h = mixFnvInt(h, this.options.unlockedRunes.length);
      for (let i = 0; i < this.options.unlockedRunes.length; i++) {
        h = mixFnvStr(h, this.options.unlockedRunes[i]!);
      }
    }
    if (this.options.featuredHeroes !== undefined) {
      h = mixFnvInt(h, this.options.featuredHeroes.length);
      for (let i = 0; i < this.options.featuredHeroes.length; i++) {
        h = mixFnvStr(h, this.options.featuredHeroes[i]!);
      }
    }
    if (this.options.featuredRunes !== undefined) {
      h = mixFnvInt(h, 0x52554e45);
      h = mixFnvInt(h, this.options.featuredRunes.length);
      for (let i = 0; i < this.options.featuredRunes.length; i++) {
        const id = this.options.featuredRunes[i]!;
        h = mixFnvStr(h, id);
        h = mixFnvInt(h, this.offeredFeaturedRunes.has(id) ? 1 : 0);
      }
    }
    h = mixFnvInt(h, this.draftPicked.length);
    for (let i = 0; i < this.draftPicked.length; i++) {
      h = mixFnvStr(h, this.draftPicked[i]!);
    }
    h = mixFnvInt(h, this.rewardChoices.length);
    for (let i = 0; i < this.rewardChoices.length; i++) {
      const c = this.rewardChoices[i]!;
      h = mixFnvStr(h, c.kind);
      h = mixFnvStr(h, c.runeId ?? c.heroId ?? c.pactId ?? '');
    }

    h = mixFnvInt(h, this.slots.length);
    for (let i = 0; i < this.slots.length; i++) {
      h = mixFnvInt(h, i);
      const hero = this.slots[i];
      if (!hero) {
        h = mixFnvInt(h, 0);
      } else {
        h = mixFnvInt(h, hero.instanceId);
        h = mixFnvStr(h, hero.id);
        h = mixFnvInt(h, hero.star);
        h = mixFnvFloat(h, hero.energy);
        h = mixFnvFloat(h, hero.attackCooldown);
        h = mixFnvInt(h, hero.attackCount);
        h = mixFnvFloat(h, hero.facingAngle);
        h = mixFnvFloat(h, hero.allyEnergyWindowTimer);
        h = mixFnvFloat(h, hero.allyEnergyWindowGained);
        h = mixFnvFloat(h, hero.killEnergyWindowTimer);
        h = mixFnvFloat(h, hero.killEnergyWindowGained);
        h = mixFnvFloat(h, hero.totalDamage);
        h = mixFnvInt(h, hero.kills);
        h = mixFnvInt(h, hero.ultCasts);
      }
    }

    h = mixFnvInt(h, this.bench.length);
    for (let i = 0; i < this.bench.length; i++) {
      const b = this.bench[i]!;
      h = mixFnvInt(h, b.instanceId);
      h = mixFnvStr(h, b.id);
      h = mixFnvInt(h, b.star);
      h = mixFnvFloat(h, b.energy);
      h = mixFnvFloat(h, b.totalDamage);
      h = mixFnvInt(h, b.kills);
      h = mixFnvInt(h, b.ultCasts);
    }

    h = mixFnvInt(h, this.enemies.length);
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      h = mixFnvInt(h, e.id);
      h = mixFnvStr(h, e.type);
      h = mixFnvFloat(h, e.progress);
      if (e.maxProgress > e.progress + EPS) {
        h = mixFnvInt(h, 0x4d505247);
        h = mixFnvFloat(h, e.maxProgress);
      }
      h = mixFnvFloat(h, e.hp);
      h = mixFnvFloat(h, e.maxHp);
      h = mixFnvFloat(h, e.shield);
      h = mixFnvFloat(h, e.maxShield);
      if (e.speed !== ENEMY_DEFS[e.type].speed) {
        h = mixFnvInt(h, 0x535044);
        h = mixFnvFloat(h, e.speed);
      }
      h = mixFnvInt(h, e.stealthActive ? 1 : 0);
      if (e.veiledStealthTimer > 0) {
        h = mixFnvInt(h, 0x5645494c);
        h = mixFnvFloat(h, e.veiledStealthTimer);
      }
      h = mixFnvFloat(h, e.revealedTimer);
      if (e.deathwardReceived) {
        h = mixFnvInt(h, 0x44575244);
      }
      if (e.bridgeShieldApplied) {
        h = mixFnvInt(h, 0x42524447);
      }
      h = mixFnvFloat(h, e.hasteTimer);
      h = mixFnvFloat(h, e.summonTimer);
      h = mixFnvInt(h, e.summonedCount);
      h = mixFnvFloat(h, e.healTimer);
      if (e.bannerTimer > 0) {
        h = mixFnvInt(h, 0x424e5254);
        h = mixFnvFloat(h, e.bannerTimer);
      }
      if (e.chargeTimer > 0) {
        h = mixFnvInt(h, 0x43485247);
        h = mixFnvFloat(h, e.chargeTimer);
      }
      h = mixFnvFloat(h, e.bossSkillTimer);
      h = mixFnvFloat(h, e.bossTelegraphTimer);
      h = mixFnvInt(h, e.bossSkillPhase);
      h = mixFnvFloat(h, e.basicSlowRatio);
      h = mixFnvFloat(h, e.basicSlowTimer);
      h = mixFnvFloat(h, e.secondarySlowRatio);
      h = mixFnvFloat(h, e.secondarySlowTimer);
      h = mixFnvFloat(h, e.ultSlowRatio);
      h = mixFnvFloat(h, e.ultSlowTimer);
      h = mixFnvFloat(h, e.frostSlowTimer);
      if (e.frostSlowTimer > 0) {
        h = mixFnvFloat(h, e.frostSlowRatio);
      }
      h = mixFnvFloat(h, e.slowRatio);
      h = mixFnvFloat(h, e.slowTimer);
      h = mixFnvFloat(h, e.freezeTimer);
      if (e.repeatFreezeWindowTimer > 0) {
        h = mixFnvInt(h, 0x46525a57);
        h = mixFnvFloat(h, e.repeatFreezeWindowTimer);
      }
      h = mixFnvFloat(h, e.brittleCooldown);
      h = mixFnvFloat(h, e.knockbackResistTimer);
      h = mixFnvInt(h, e.knockbackStacks);
      h = mixFnvFloat(h, e.basicBurnDps);
      h = mixFnvFloat(h, e.basicBurnTimer);
      h = mixFnvFloat(h, e.secondaryBasicBurnDps);
      h = mixFnvFloat(h, e.secondaryBasicBurnTimer);
      h = mixFnvFloat(h, e.ultBurnDps);
      h = mixFnvFloat(h, e.ultBurnTimer);
      if (e.ultBurnTimingScale !== 1) {
        h = mixFnvInt(h, 0x55425453);
        h = mixFnvFloat(h, e.ultBurnTimingScale);
      }
      h = mixFnvFloat(h, e.secondaryUltBurnDps);
      h = mixFnvFloat(h, e.secondaryUltBurnTimer);
      if (e.secondaryUltBurnTimingScale !== 1) {
        h = mixFnvInt(h, 0x53425453);
        h = mixFnvFloat(h, e.secondaryUltBurnTimingScale);
      }
      h = mixFnvFloat(h, e.burnDps);
      h = mixFnvFloat(h, e.burnTimer);
      h = mixFnvStr(h, e.burnHeroId);
      h = mixFnvInt(h, e.burnHeroInstanceId);
      h = mixFnvFloat(h, e.burnEventAccum);
      h = mixFnvInt(h, e.burnEventTicks);
      h = mixFnvFloat(h, e.armorBreakTimer);
      if (e.basicArmorShredTimer > 0) {
        h = mixFnvFloat(h, e.basicArmorShredRatio);
        h = mixFnvFloat(h, e.basicArmorShredTimer);
      }
      h = mixFnvFloat(h, e.ultSetupTimer);
      if (e.ultSetupSourceZoneId > 0) {
        h = mixFnvInt(h, 0x45535a49);
        h = mixFnvInt(h, e.ultSetupSourceZoneId);
      }
      h = mixFnvFloat(h, e.basicVulnRatio);
      h = mixFnvFloat(h, e.basicVulnTimer);
      h = mixFnvFloat(h, e.secondaryVulnRatio);
      h = mixFnvFloat(h, e.secondaryVulnTimer);
      h = mixFnvFloat(h, e.auraVulnRatio);
      h = mixFnvFloat(h, e.auraVulnTimer);
      h = mixFnvFloat(h, e.vulnRatio);
      h = mixFnvFloat(h, e.vulnTimer);
    }

    h = mixFnvInt(h, this.projectiles.length);
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]!;
      h = mixFnvInt(h, p.id);
      h = mixFnvStr(h, p.heroId);
      h = mixFnvInt(h, p.heroInstanceId);
      h = mixFnvFloat(h, p.x);
      h = mixFnvFloat(h, p.y);
      h = mixFnvInt(h, p.targetId);
      h = mixFnvFloat(h, p.targetX);
      h = mixFnvFloat(h, p.targetY);
      h = mixFnvFloat(h, p.damage);
      h = mixFnvFloat(h, p.splashRadius);
      h = mixFnvFloat(h, p.aoeDamageMult);
      h = mixFnvFloat(h, p.starBurnMult);
      h = mixFnvInt(h, p.ignoreArmor ? 1 : 0);
      h = mixFnvInt(h, p.isFourthHit ? 1 : 0);
    }

    h = mixFnvInt(h, this.zones.length);
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i]!;
      h = mixFnvInt(h, z.id);
      h = mixFnvStr(h, z.kind);
      h = mixFnvStr(h, z.heroId);
      h = mixFnvInt(h, z.heroInstanceId);
      h = mixFnvFloat(h, z.x);
      h = mixFnvFloat(h, z.y);
      h = mixFnvFloat(h, z.angle);
      h = mixFnvFloat(h, z.radius);
      h = mixFnvFloat(h, z.remaining);
      h = mixFnvFloat(h, z.duration);
      h = mixFnvFloat(h, z.aoeDamageMult);
      h = mixFnvFloat(h, z.vulnRatio);
      h = mixFnvFloat(h, z.starBurnMult);
      if (z.resonanceActive) {
        h = mixFnvInt(h, 1);
      }
      if (z.resonanceComboUsed) {
        h = mixFnvInt(h, 2);
      }
      if (z.reservedResonanceCombo) {
        h = mixFnvInt(h, 0x5a5252);
      }
      if (z.postCastEnergyBase !== undefined && z.postCastEnergyBase > 0) {
        h = mixFnvInt(h, 3);
        h = mixFnvFloat(h, z.postCastEnergyBase);
      }
      if (z.overchargeMult !== undefined && z.overchargeMult > 1) {
        h = mixFnvInt(h, 0x5a4f43);
        h = mixFnvFloat(h, z.overchargeMult);
      }
      if (z.canSetup !== undefined) {
        h = mixFnvInt(h, 0x5a4353);
        h = mixFnvInt(h, z.canSetup ? 1 : 0);
      }
      if (z.slowRatio !== undefined) {
        h = mixFnvInt(h, 0x5a534c);
        h = mixFnvFloat(h, z.slowRatio);
      }
      if (z.consumedSetupEnemyIds && z.consumedSetupEnemyIds.size > 0) {
        h = mixFnvInt(h, 0x5a4345);
        h = mixFnvInt(h, z.consumedSetupEnemyIds.size);
        for (const eid of z.consumedSetupEnemyIds) {
          h = mixFnvInt(h, eid);
        }
      }
    }

    return (h >>> 0).toString(16).padStart(8, '0');
  }

  private createBoardHero(
    heroId: HeroId,
    star: HeroStar,
    slotIndex: number,
    existing?: {
      readonly instanceId: number;
      readonly energy: number;
      readonly totalDamage: number;
      readonly kills: number;
      readonly ultCasts: number;
    },
  ): HeroInternal {
    const slotDef = this.mapDef.slots[slotIndex]!;
    const heroDef = HERO_DEFS[heroId];
    return {
      instanceId: existing ? existing.instanceId : this.nextHeroInstanceId++,
      id: heroId,
      star,
      slotIndex: slotDef.index,
      x: slotDef.x,
      y: slotDef.y,
      terrain: slotDef.terrain,
      effectiveRange: this.computeEffectiveRange(heroId, slotDef.terrain, slotIndex),
      energy: existing ? existing.energy : INITIAL_HERO_ENERGY,
      maxEnergy: heroDef.maxEnergy,
      attackCooldown: 0,
      attackCount: 0,
      facingAngle: -Math.PI / 2,
      allyEnergyWindowTimer: 0,
      allyEnergyWindowGained: 0,
      killEnergyWindowTimer: 0,
      killEnergyWindowGained: 0,
      totalDamage: existing ? existing.totalDamage : 0,
      kills: existing ? existing.kills : 0,
      ultCasts: existing ? existing.ultCasts : 0,
    };
  }

  private countHeroCopies(heroId: HeroId, star: HeroStar): number {
    let count = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const h = this.slots[i];
      if (h && h.id === heroId && h.star === star) count += 1;
    }
    for (let i = 0; i < this.bench.length; i++) {
      const b = this.bench[i]!;
      if (b.id === heroId && b.star === star) count += 1;
    }
    return count;
  }

  private resolveStarMerges(heroId: HeroId): RecruitResult {
    let highestStar: HeroStar | null = null;
    let targetSlot: number | null = null;
    let targetBench: number | null = null;

    for (const star of [1, 2] as const) {
      while (this.countHeroCopies(heroId, star) >= 3) {
        const nextStar = (star + 1) as HeroStar;
        const boardMatches: number[] = [];
        for (let i = 0; i < this.slots.length; i++) {
          const h = this.slots[i];
          if (h && h.id === heroId && h.star === star) boardMatches.push(i);
        }
        const benchMatches: number[] = [];
        for (let i = 0; i < this.bench.length; i++) {
          const b = this.bench[i]!;
          if (b.id === heroId && b.star === star) benchMatches.push(i);
        }

        // Prefer keeping the veteran deployed board copy (smallest instanceId); otherwise earliest bench copy
        let keepBoardSlot: number | null = null;
        let keepBenchIdx: number | null = null;
        let toRemove = 2;

        if (boardMatches.length > 0) {
          let bestSlot = boardMatches[0]!;
          let bestId = this.slots[bestSlot]!.instanceId;
          for (let i = 1; i < boardMatches.length; i++) {
            const slotIdx = boardMatches[i]!;
            const id = this.slots[slotIdx]!.instanceId;
            if (id < bestId) {
              bestId = id;
              bestSlot = slotIdx;
            }
          }
          keepBoardSlot = bestSlot;
        } else {
          let bestBench = benchMatches[0]!;
          let bestId = this.bench[bestBench]!.instanceId;
          for (let i = 1; i < benchMatches.length; i++) {
            const bIdx = benchMatches[i]!;
            const id = this.bench[bIdx]!.instanceId;
            if (id < bestId) {
              bestId = id;
              bestBench = bIdx;
            }
          }
          keepBenchIdx = bestBench;
        }

        let absorbedDamage = 0;
        let absorbedKills = 0;
        let absorbedUlts = 0;
        let maxCopyEnergy = 0;

        // Remove bench copies first (from back to preserve indices)
        for (let i = benchMatches.length - 1; i >= 0 && toRemove > 0; i--) {
          const idx = benchMatches[i]!;
          if (idx === keepBenchIdx) continue;
          const removed = this.bench[idx]!;
          absorbedDamage += removed.totalDamage;
          absorbedKills += removed.kills;
          absorbedUlts += removed.ultCasts;
          maxCopyEnergy = Math.max(maxCopyEnergy, removed.energy);
          this.bench.splice(idx, 1);
          if (keepBenchIdx !== null && idx < keepBenchIdx) {
            keepBenchIdx -= 1;
          }
          toRemove -= 1;
        }

        // Remove newer board copies if needed
        for (let i = boardMatches.length - 1; i >= 0 && toRemove > 0; i--) {
          const slotIdx = boardMatches[i]!;
          if (slotIdx === keepBoardSlot) continue;
          const removed = this.slots[slotIdx]!;
          absorbedDamage += removed.totalDamage;
          absorbedKills += removed.kills;
          absorbedUlts += removed.ultCasts;
          maxCopyEnergy = Math.max(maxCopyEnergy, removed.energy);
          this.slots[slotIdx] = null;
          toRemove -= 1;
        }

        if (keepBoardSlot !== null) {
          const keeper = this.slots[keepBoardSlot]!;
          keeper.star = nextStar;
          keeper.energy = Math.max(keeper.energy, maxCopyEnergy);
          keeper.totalDamage += absorbedDamage;
          keeper.kills += absorbedKills;
          keeper.ultCasts += absorbedUlts;
          highestStar = nextStar;
          targetSlot = keepBoardSlot;
          targetBench = null;
        } else if (keepBenchIdx !== null) {
          const keeper = this.bench[keepBenchIdx]!;
          keeper.star = nextStar;
          keeper.energy = Math.max(keeper.energy, maxCopyEnergy);
          keeper.totalDamage += absorbedDamage;
          keeper.kills += absorbedKills;
          keeper.ultCasts += absorbedUlts;
          highestStar = nextStar;
          targetSlot = null;
          targetBench = keepBenchIdx;
        }

        this.events.push({
          type: 'hero_starred_up',
          tick: this.tick,
          heroId,
          newStar: nextStar,
          slotIndex: targetSlot,
        });
      }
    }

    return { mergedTo: highestStar, slotIndex: targetSlot, benchIndex: targetBench };
  }

  private handleSwapSlot(fromSlot: number, toSlot: number): boolean {
    if (this.phase !== 'prep') return false;
    if (
      !Number.isInteger(fromSlot) ||
      !Number.isInteger(toSlot) ||
      fromSlot < 0 ||
      fromSlot >= this.mapDef.slots.length ||
      toSlot < 0 ||
      toSlot >= this.mapDef.slots.length ||
      fromSlot === toSlot
    ) {
      return false;
    }

    const fromHero = this.slots[fromSlot] ?? null;
    const toHero = this.slots[toSlot] ?? null;
    if (!fromHero && !toHero) return false;

    this.slots[fromSlot] = toHero;
    this.slots[toSlot] = fromHero;

    if (fromHero) this.syncHeroSlotGeometry(fromHero, toSlot);
    if (toHero) this.syncHeroSlotGeometry(toHero, fromSlot);
    if (this.mapDef.id === 'mirror_crossing') {
      this.refreshDeployedHeroRanges();
    }

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'swap_slot', fromSlot, toSlot },
    });
    return true;
  }

  private handleDeployBench(benchIndex: number, slotIndex: number): boolean {
    if (this.phase !== 'prep') return false;
    if (
      !Number.isInteger(benchIndex) ||
      !Number.isInteger(slotIndex) ||
      benchIndex < 0 ||
      benchIndex >= this.bench.length ||
      slotIndex < 0 ||
      slotIndex >= this.mapDef.slots.length
    ) {
      return false;
    }

    const benchHero = this.bench[benchIndex]!;
    const existing = this.slots[slotIndex] ?? null;

    this.slots[slotIndex] = this.createBoardHero(benchHero.id, benchHero.star, slotIndex, {
      instanceId: benchHero.instanceId,
      energy: benchHero.energy,
      totalDamage: benchHero.totalDamage,
      kills: benchHero.kills,
      ultCasts: benchHero.ultCasts,
    });

    if (existing) {
      this.bench[benchIndex] = {
        instanceId: existing.instanceId,
        id: existing.id,
        star: existing.star,
        energy: existing.energy,
        totalDamage: existing.totalDamage,
        kills: existing.kills,
        ultCasts: existing.ultCasts,
      };
    } else {
      this.bench.splice(benchIndex, 1);
    }

    this.recomputeSynergies();
    this.commandLog.push({
      tick: this.tick,
      command: { type: 'deploy_bench', benchIndex, slotIndex },
    });
    return true;
  }

  private handleMoveToBench(slotIndex: number): boolean {
    if (this.phase !== 'prep') return false;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= this.mapDef.slots.length) {
      return false;
    }
    const hero = this.slots[slotIndex];
    if (!hero || this.bench.length >= MAX_BENCH_SIZE) return false;

    const deployedCount = this.slots.reduce((acc, s) => acc + (s ? 1 : 0), 0);
    if (deployedCount <= 1) return false;

    this.slots[slotIndex] = null;
    this.bench.push({
      instanceId: hero.instanceId,
      id: hero.id,
      star: hero.star,
      energy: hero.energy,
      totalDamage: hero.totalDamage,
      kills: hero.kills,
      ultCasts: hero.ultCasts,
    });
    this.recomputeSynergies();

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'move_to_bench', slotIndex },
    });
    return true;
  }

  private handlePickDraftHero(heroId: HeroId): boolean {
    if (this.phase !== 'draft') return false;
    if (!this.draftCandidates.includes(heroId) || this.draftPicked.includes(heroId)) {
      return false;
    }

    this.draftPicked.push(heroId);
    this.placeHeroAndMerge(heroId);

    if (this.draftPicked.length >= DRAFT_PICKS_NEEDED) {
      this.phase = 'prep';
      this.draftCandidates = [];
      this.draftPicked = [];
    }

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'pick_draft_hero', heroId },
    });
    return true;
  }

  private handlePickReward(choiceIndex: number): boolean {
    if (this.phase !== 'reward') return false;
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= this.rewardChoices.length) {
      return false;
    }

    const choice = this.rewardChoices[choiceIndex]!;
    if (choice.kind === 'rune' && choice.runeId) {
      if (!this.applyRuneInternal(choice.runeId, true)) return false;
    } else if (choice.kind === 'hero' && choice.heroId) {
      const res = this.placeHeroAndMerge(choice.heroId);
      if (res.mergedTo === null && res.slotIndex === null && res.benchIndex === null) {
        return false;
      }
    } else if (choice.kind === 'pact' && choice.pactId) {
      if (!this.applyEndlessPact(choice.pactId)) return false;
    } else {
      return false;
    }

    this.rewardChoices = [];
    this.phase = 'prep';
    this.commandLog.push({
      tick: this.tick,
      command: { type: 'pick_reward', choiceIndex },
    });
    return true;
  }

  private handleRerollReward(): boolean {
    if (this.phase !== 'reward' || this.rerolls <= 0) return false;
    const prevHeroes = new Set<HeroId>();
    const prevRunes = new Set<RuneId>();
    const prevPacts = new Set<EndlessPactId>();
    for (let i = 0; i < this.rewardChoices.length; i++) {
      const c = this.rewardChoices[i]!;
      if (c.heroId) prevHeroes.add(c.heroId);
      if (c.runeId) prevRunes.add(c.runeId);
      if (c.pactId) prevPacts.add(c.pactId);
    }
    this.rerolls -= 1;
    this.generateRewardChoices(prevHeroes, prevRunes, prevPacts);
    this.commandLog.push({
      tick: this.tick,
      command: { type: 'reroll_reward' },
    });
    return true;
  }

  private handleSkipReward(): boolean {
    if (this.phase !== 'reward') return false;
    this.rewardChoices = [];
    this.phase = 'prep';
    this.commandLog.push({
      tick: this.tick,
      command: { type: 'skip_reward' },
    });
    return true;
  }

  private canRecruitHero(heroId: HeroId): boolean {
    return (
      this.slots.some((s) => s === null) ||
      this.bench.length < MAX_BENCH_SIZE ||
      this.countHeroCopies(heroId, 1) >= 2
    );
  }

  private hasEndlessAffix(id: EndlessAffixId): boolean {
    return this.activeEndlessAffixes.includes(id);
  }

  private pickBestImprintTag(): Tag | null {
    let bestTag: Tag | null = null;
    let bestMissing = Infinity;
    let bestCount = -1;
    for (let i = 0; i < ALL_TAGS.length; i++) {
      const tag = ALL_TAGS[i]!;
      const st = this.cachedSynergies.find((s) => s.tag === tag);
      const count = st?.count ?? 0;
      const nextTier = st?.nextTier ?? null;
      if (nextTier === null) continue;
      const missing = Math.max(1, nextTier - count);
      // Prefer active tags (count > 0) closest to their next tier; tie-break by highest count then ALL_TAGS order
      const effMissing = count > 0 ? missing : missing + 10;
      if (effMissing < bestMissing || (effMissing === bestMissing && count > bestCount)) {
        bestMissing = effMissing;
        bestCount = count;
        bestTag = tag;
      }
    }
    return bestTag;
  }

  private pickBestStarAscendHero(): HeroInternal | null {
    let best: HeroInternal | null = null;
    for (let i = 0; i < this.slots.length; i++) {
      const h = this.slots[i];
      if (!h || h.star >= 3) continue;
      if (
        !best ||
        h.totalDamage > best.totalDamage ||
        (h.totalDamage === best.totalDamage && h.star > best.star) ||
        (h.totalDamage === best.totalDamage && h.star === best.star && h.slotIndex < best.slotIndex)
      ) {
        best = h;
      }
    }
    return best;
  }

  private buildEndlessPactChoice(index: number, pactId: EndlessPactId): RewardChoice {
    const def = ENDLESS_PACT_DEFS[pactId];
    let headline = def.headline;
    let willStarUp: HeroStar | null = null;
    const synergyDeltas: SynergyDeltaPreview[] = [];

    if (pactId === 'pact_star_ascend') {
      const target = this.pickBestStarAscendHero();
      if (target) {
        const directStar = (target.star + 1) as HeroStar;
        const cascadesTo3 = target.star === 1 && this.countHeroCopies(target.id, 2) >= 2;
        willStarUp = cascadesTo3 ? 3 : directStar;
        headline = cascadesTo3
          ? `${HERO_DEFS[target.id].name} 1★ → 2★ 并合星 3★`
          : `${HERO_DEFS[target.id].name} 立刻 ${target.star}★ → ${directStar}★`;
      } else {
        headline = '全员满星转化：全队伤害永久 +22%';
      }
    } else if (pactId === 'pact_tag_imprint') {
      const tag = this.pickBestImprintTag();
      if (tag === null) {
        headline = '六脉皆满转化：全队伤害永久 +15%';
      } else {
        const status = this.cachedSynergies.find((s) => s.tag === tag);
        const fromCount = status?.count ?? 0;
        const toCount = fromCount + 1;
        const fromTier: 0 | 2 | 4 | 6 = status?.activeTier ?? 0;
        const toTier: 0 | 2 | 4 | 6 = toCount >= 6 ? 6 : toCount >= 4 ? 4 : toCount >= 2 ? 2 : 0;
        const activatesTier: 0 | 2 | 4 | 6 = toTier > fromTier ? toTier : 0;
        const nextTarget = toCount >= 6 ? 6 : toCount >= 4 ? 6 : toCount >= 2 ? 4 : 2;
        synergyDeltas.push({
          tag,
          fromCount,
          toCount,
          activatesTier,
          missingForNext: Math.max(0, nextTarget - toCount),
        });
        headline =
          activatesTier > 0
            ? `「${tag}」标签 +1 · 立刻激活 ${tag}(${activatesTier})「${SYNERGY_DEFS[tag].tiers.find((t) => t.tier === activatesTier)?.label ?? ''}」`
            : `「${tag}」标签永久 +1（${fromCount} → ${toCount}）`;
      }
    }

    return {
      index,
      kind: 'pact',
      pactId,
      title: def.name,
      badge: '无尽奇策',
      color: def.color,
      headline,
      subline: def.subline,
      willStarUp,
      synergyDeltas,
    };
  }

  private applyEndlessPact(pactId: EndlessPactId): boolean {
    if (!isValidEndlessPactId(pactId)) return false;
    this.endlessPactHistory.push(pactId);
    switch (pactId) {
      case 'pact_star_ascend': {
        const target = this.pickBestStarAscendHero();
        if (target) {
          target.star = (target.star + 1) as HeroStar;
          this.events.push({
            type: 'hero_starred_up',
            tick: this.tick,
            heroId: target.id,
            newStar: target.star,
            slotIndex: target.slotIndex,
          });
          const merged = this.resolveStarMerges(target.id);
          if (merged.mergedTo !== null) {
            this.recomputeSynergies();
          }
        } else {
          this.endlessGlobalDamageMult = Number((this.endlessGlobalDamageMult * 1.22).toFixed(4));
        }
        this.endlessEnemySpeedMult = Number((this.endlessEnemySpeedMult * 1.06).toFixed(4));
        break;
      }
      case 'pact_tag_imprint': {
        const tag = this.pickBestImprintTag();
        if (tag !== null) {
          this.bonusTagCounts[tag] += 1;
          this.recomputeSynergies();
        } else {
          this.endlessGlobalDamageMult = Number((this.endlessGlobalDamageMult * 1.15).toFixed(4));
        }
        break;
      }
      case 'pact_overdrive_ult': {
        this.endlessPerfectUltBonus = Number((this.endlessPerfectUltBonus + 0.35).toFixed(4));
        this.endlessEarlyUltPenaltyMult = Number((this.endlessEarlyUltPenaltyMult * 0.75).toFixed(4));
        this.endlessUltShatterMin = Math.max(this.endlessUltShatterMin, 2.2);
        break;
      }
      case 'pact_gate_fortify': {
        this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 5);
        this.endlessWaveStartShieldBonus += 2;
        this.endlessGateShieldCapBonus += 4;
        break;
      }
      case 'pact_spirit_reforge': {
        this.rerolls += 3;
        this.endlessEnergyRateBonus = Number((this.endlessEnergyRateBonus + 0.15).toFixed(4));
        break;
      }
      case 'pact_ember_frenzy': {
        this.endlessEmberFrenzyStacks += 1;
        if (this.maxBaseHp > 5) {
          this.maxBaseHp = Math.max(5, this.maxBaseHp - 3);
        }
        this.baseHp = Math.min(this.baseHp, this.maxBaseHp);
        break;
      }
      case 'pact_frost_shatter': {
        this.endlessFrostShatterStacks += 1;
        break;
      }
      case 'pact_terrain_resonance': {
        this.endlessTerrainResonanceStacks += 1;
        this.refreshDeployedHeroRanges();
        break;
      }
      case 'pact_dual_echo': {
        this.endlessDualEchoStacks += 1;
        const capAfter = this.getEffectiveMaxGateShield(true);
        if (capAfter > 0 && this.gateShield > capAfter) {
          this.gateShield = capAfter;
        }
        break;
      }
      case 'pact_blood_forge': {
        this.endlessBloodForgeStacks += 1;
        break;
      }
    }
    return true;
  }

  private generateRewardChoices(
    deprioritizeHeroes?: ReadonlySet<HeroId>,
    deprioritizeRunes?: ReadonlySet<RuneId>,
    deprioritizePacts?: ReadonlySet<EndlessPactId>,
  ): void {
    // Endless Boss clear (Waves 35, 40, 45...): offer 3 distinct Endless Pacts (无尽奇策)
    if (this.endlessMode && this.wave >= 36 && (this.wave - 1) % 5 === 0) {
      // Exclude pact_ember_frenzy once maxBaseHp hits the floor (5) so players cannot stack it with zero HP drawback
      const pactPool =
        this.maxBaseHp <= 5
          ? ALL_ENDLESS_PACT_IDS.filter((id) => id !== 'pact_ember_frenzy')
          : ALL_ENDLESS_PACT_IDS;
      let shuffledPacts = this.rewardRng.shuffle(pactPool);
      if (deprioritizePacts && deprioritizePacts.size > 0) {
        shuffledPacts = [...shuffledPacts].sort(
          (a, b) => (deprioritizePacts.has(a) ? 1 : 0) - (deprioritizePacts.has(b) ? 1 : 0),
        );
      }
      this.rewardChoices = shuffledPacts
        .slice(0, 3)
        .map((pactId, idx) => this.buildEndlessPactChoice(idx, pactId));
      return;
    }

    const choices: RewardChoice[] = [];
    const availableRunes = this.runePool.filter((id) => !this.ownedRunes.includes(id));
    let shuffledRunes = this.rewardRng.shuffle(availableRunes);
    if (deprioritizeRunes && deprioritizeRunes.size > 0) {
      shuffledRunes.sort(
        (a, b) => (deprioritizeRunes.has(a) ? 1 : 0) - (deprioritizeRunes.has(b) ? 1 : 0),
      );
    }
    const featuredRunes = this.options.featuredRunes;
    if (featuredRunes && featuredRunes.length > 0) {
      const availableSet = new Set<RuneId>(availableRunes);
      const pendingFeatured = featuredRunes.filter(
        (id) =>
          availableSet.has(id) &&
          !this.offeredFeaturedRunes.has(id) &&
          !deprioritizeRunes?.has(id),
      );
      if (pendingFeatured.length > 0) {
        const pendingSet = new Set<RuneId>(pendingFeatured);
        shuffledRunes = [
          ...pendingFeatured,
          ...shuffledRunes.filter((id) => !pendingSet.has(id)),
        ];
      }
    }
    const shuffledHeroes = this.rewardRng.shuffle(this.heroPool);

    const deployedCount = this.slots.reduce((acc, s) => acc + (s ? 1 : 0), 0);
    // Offer 2 heroes + 1 rune on even waves while squad has <6 deployed; otherwise 1 hero + 2 runes
    const wantHeroes = deployedCount < 6 && this.wave % 2 === 0 ? 2 : 1;
    const pickedHeroIds = new Set<HeroId>();
    const pickedRuneIds = new Set<RuneId>();

    // Precompute priority scores once (deprioritizing just-rerolled heroes so reroll produces fresh picks)
    const heroScores = new Map<HeroId, number>();
    for (let i = 0; i < shuffledHeroes.length; i++) {
      const id = shuffledHeroes[i]!;
      const copies1 = this.countHeroCopies(id, 1);
      let s = 1;
      if (copies1 === 2) s = 4;
      else if (this.previewHeroSynergyDeltas(id).some((d) => d.activatesTier > 0)) s = 3;
      else if (copies1 === 1) s = 2;
      if (deprioritizeHeroes?.has(id)) s -= 10;
      heroScores.set(id, s);
    }
    const rankedHeroes = [...shuffledHeroes].sort(
      (a, b) => (heroScores.get(b) ?? 0) - (heroScores.get(a) ?? 0),
    );

    for (let i = 0; i < rankedHeroes.length && choices.length < wantHeroes; i++) {
      const heroId = rankedHeroes[i]!;
      if (pickedHeroIds.has(heroId) || !this.canRecruitHero(heroId)) continue;
      pickedHeroIds.add(heroId);
      choices.push(this.buildHeroRewardChoice(choices.length, heroId));
    }

    for (let i = 0; i < shuffledRunes.length && choices.length < 3; i++) {
      const runeId = shuffledRunes[i]!;
      if (pickedRuneIds.has(runeId)) continue;
      pickedRuneIds.add(runeId);
      if (featuredRunes?.includes(runeId)) {
        this.offeredFeaturedRunes.add(runeId);
      }
      choices.push(this.buildRuneRewardChoice(choices.length, runeId));
    }

    // Backfill with recruitable heroes if fewer than 3 choices remain
    for (let i = 0; i < rankedHeroes.length && choices.length < 3; i++) {
      const heroId = rankedHeroes[i]!;
      if (pickedHeroIds.has(heroId) || !this.canRecruitHero(heroId)) continue;
      pickedHeroIds.add(heroId);
      choices.push(this.buildHeroRewardChoice(choices.length, heroId));
    }

    this.rewardChoices = choices;
  }

  private previewHeroSynergyDeltas(heroId: HeroId): SynergyDeltaPreview[] {
    const alreadyDeployed = this.slots.some((h) => h && h.id === heroId);
    const hasEmptyBoardSlot = this.slots.some((s) => s === null);
    const def = HERO_DEFS[heroId];
    return def.tags.map((tag) => {
      const status = this.cachedSynergies.find((s) => s.tag === tag);
      const fromCount = status?.count ?? 0;
      const toCount = !alreadyDeployed && hasEmptyBoardSlot ? fromCount + 1 : fromCount;
      const fromTier: 0 | 2 | 4 | 6 = status?.activeTier ?? 0;
      const toTier: 0 | 2 | 4 | 6 = toCount >= 6 ? 6 : toCount >= 4 ? 4 : toCount >= 2 ? 2 : 0;
      const activatesTier: 0 | 2 | 4 | 6 = toTier > fromTier ? toTier : 0;
      const nextTarget = toCount >= 6 ? 6 : toCount >= 4 ? 6 : toCount >= 2 ? 4 : 2;
      return {
        tag,
        fromCount,
        toCount,
        activatesTier,
        missingForNext: Math.max(0, nextTarget - toCount),
      };
    });
  }

  private buildHeroRewardChoice(index: number, heroId: HeroId): RewardChoice {
    const def = HERO_DEFS[heroId];
    const copies1 = this.countHeroCopies(heroId, 1);
    const copies2 = this.countHeroCopies(heroId, 2);
    const willStarUp: HeroStar | null =
      copies1 >= 2 ? (copies2 >= 2 ? 3 : 2) : null;
    const synergyDeltas = this.previewHeroSynergyDeltas(heroId);
    const activated = synergyDeltas.find((d) => d.activatesTier > 0);

    let badge = '招募英雄';
    let headline = `${def.tags.join(' / ')} · 大招「${def.ultName}」`;
    if (willStarUp !== null) {
      const m = STAR_MULTIPLIERS[willStarUp];
      badge = `★ 升至${willStarUp}星`;
      headline = `${willStarUp}★：普攻+${Math.round((m.damage - 1) * 100)}% · 大招+${Math.round((m.ult - 1) * 100)}% · 攻速+${Math.round((m.attackSpeed - 1) * 100)}%`;
    } else if (activated) {
      const tierInfo = SYNERGY_DEFS[activated.tag].tiers.find((t) => t.tier === activated.activatesTier);
      badge = `激活 ${activated.tag}(${activated.activatesTier})`;
      headline = `启「${tierInfo?.label ?? ''}」：${tierInfo?.desc ?? ''}`;
    } else if (copies1 === 1) {
      badge = copies2 >= 2 ? '差1升3星' : '差1升2星';
      headline =
        copies2 >= 2
          ? `选后 2/3 · 再来 1 张连合 3★（+130%普攻）`
          : `选后 2/3 · 再来 1 张合 2★（+55%普攻）`;
    } else if (copies2 >= 1) {
      badge = '已有2★';
      headline = `已有 2★ · 续攒 3★（+130%普攻）`;
    } else {
      const advancing = synergyDeltas
        .filter((d) => d.toCount > d.fromCount && d.missingForNext > 0)
        .sort((a, b) => a.missingForNext - b.missingForNext)[0];
      if (advancing) {
        headline = `${advancing.tag} ${advancing.fromCount}→${advancing.toCount}（差${advancing.missingForNext}）· ${def.ultName}`;
      }
    }

    return {
      index,
      kind: 'hero',
      heroId,
      title: def.name,
      badge,
      color: def.color,
      headline,
      subline: def.passiveDesc,
      willStarUp,
      synergyDeltas,
    };
  }

  private buildRuneRewardChoice(index: number, runeId: RuneId): RewardChoice {
    const def = RUNE_DEFS[runeId];
    let badge = def.rarity === 'epic' ? '玄品符文' : def.rarity === 'rare' ? '灵品符文' : '凡品符文';
    let headline = def.shortEffect;
    const synergyDeltas: SynergyDeltaPreview[] = [];

    if (def.effects.bonusTag) {
      const tag = def.effects.bonusTag;
      const status = this.cachedSynergies.find((s) => s.tag === tag);
      const fromCount = status?.count ?? 0;
      const toCount = fromCount + 1;
      const fromTier: 0 | 2 | 4 | 6 = status?.activeTier ?? 0;
      const toTier: 0 | 2 | 4 | 6 = toCount >= 6 ? 6 : toCount >= 4 ? 4 : toCount >= 2 ? 2 : 0;
      const activatesTier: 0 | 2 | 4 | 6 = toTier > fromTier ? toTier : 0;
      const nextTarget = toCount >= 6 ? 6 : toCount >= 4 ? 6 : toCount >= 2 ? 4 : 2;
      synergyDeltas.push({
        tag,
        fromCount,
        toCount,
        activatesTier,
        missingForNext: Math.max(0, nextTarget - toCount),
      });
      if (activatesTier > 0) {
        const tierInfo = SYNERGY_DEFS[tag].tiers.find((t) => t.tier === activatesTier);
        badge = `激活 ${tag}(${activatesTier})`;
        headline = `${def.shortEffect} · 启「${tierInfo?.label ?? ''}」：${tierInfo?.desc ?? ''}`;
      }
    }

    return {
      index,
      kind: 'rune',
      runeId,
      title: def.name,
      badge,
      color: def.color,
      headline,
      subline: def.desc,
      willStarUp: null,
      synergyDeltas,
    };
  }

  private getCurrentWaveDef(): WaveDef | undefined {
    if (this.wave >= 1 && this.wave <= this.waves.length) {
      return this.waves[this.wave - 1];
    }
    if (this.endlessMode && this.options.waveSet === 'm1_full' && this.wave > this.waves.length) {
      return generateEndlessWave(this.wave);
    }
    return undefined;
  }

  private handleEnterEndless(): boolean {
    if (
      this.phase !== 'victory' ||
      this.endlessMode ||
      this.puzzleId !== undefined ||
      this.options.waveSet !== 'm1_full'
    ) {
      return false;
    }
    if (this.hasWeeklyMutator('mut_rich_reroll') && this.wave % 5 === 0) {
      this.rerolls += 1;
    }
    this.endlessMode = true;
    this.wave += 1;
    this.syncEndlessAffixCache();
    this.waveTime = 0;

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        hero.energy = Math.max(CARRYOVER_ENERGY_MIN, Math.min(CARRYOVER_ENERGY_MAX, hero.energy));
        hero.attackCooldown = 0;
      }
    }

    if (this.enableRewards) {
      this.generateRewardChoices();
      this.phase = this.rewardChoices.length > 0 ? 'reward' : 'prep';
    } else {
      this.phase = 'prep';
    }

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'enter_endless' },
    });
    return true;
  }

  private handleStartWave(): boolean {
    if (this.phase !== 'prep') return false;
    const waveDef = this.getCurrentWaveDef();
    if (!waveDef) return false;

    this.syncEndlessAffixCache();
    const surgeActive = this.hasEndlessAffix('spirit_surge');
    const weeklyHordeActive = this.hasWeeklyMutator('mut_horde_surge');
    const queue: SpawnEntry[] = [];
    let order = 0;
    let regularHpScale = 0;
    let totalQueued = 0;
    for (let g = 0; g < waveDef.groups.length; g++) {
      const group = waveDef.groups[g]!;
      const isBossGroup = Boolean(ENEMY_DEFS[group.enemyId].isBoss);
      if (!isBossGroup) {
        regularHpScale = Math.max(regularHpScale, group.hpScale);
      }
      const remainingCap = Math.max(0, 260 - totalQueued);
      const countMult = (surgeActive ? 1.25 : 1) * (weeklyHordeActive ? 1.3 : 1);
      const boostedCount = group.count > 0 ? Math.max(1, Math.round(group.count * countMult)) : 0;
      const groupCount =
        (surgeActive || weeklyHordeActive) && !isBossGroup
          ? Math.min(remainingCap, boostedCount)
          : group.count;
      const groupInterval =
        (surgeActive || weeklyHordeActive) && !isBossGroup && groupCount > group.count && groupCount > 0
          ? (group.interval * group.count) / groupCount
          : group.interval;
      for (let i = 0; i < groupCount; i++) {
        queue.push({
          spawnTime: group.startTime + i * groupInterval,
          enemyId: group.enemyId,
          hpScale: group.hpScale,
          speedScale: group.speedScale ?? 1,
          order: order++,
        });
        totalQueued += 1;
      }
    }
    if (this.hasEndlessAffix('banner_vanguard')) {
      const vanguardHpScale = regularHpScale > 0 ? regularHpScale : 1;
      const vanguardSpeedScale = waveDef.groups[0]?.speedScale ?? 1;
      if (totalQueued < 260) {
        queue.push({
          spawnTime: 2.8,
          enemyId: 'banner_spirit',
          hpScale: vanguardHpScale,
          speedScale: vanguardSpeedScale,
          order: order++,
        });
        totalQueued += 1;
      }
      for (let i = 0; i < 2 && totalQueued < 260; i++) {
        queue.push({
          spawnTime: 5.0 + i * 2.8,
          enemyId: 'horn_charger',
          hpScale: vanguardHpScale,
          speedScale: vanguardSpeedScale,
          order: order++,
        });
        totalQueued += 1;
      }
    }
    queue.sort((a, b) => a.spawnTime - b.spawnTime || a.order - b.order);

    this.currentWaveRegularHpScale = regularHpScale > 0 ? regularHpScale : 1;
    this.spawnQueue = queue;
    this.spawnCursor = 0;
    this.waveVeiledFirstSeen.clear();
    this.endlessSymbiosisTimer = this.hasEndlessAffix('lotus_symbiosis') ? 6.0 : 0;
    this.endlessRallyTimer = this.hasEndlessAffix('banner_vanguard') ? 7.0 : 0;
    this.mutAftershockShieldTimer = this.hasWeeklyMutator('mut_aftershock_pulse') ? 8.0 : 0;
    this.echoReservoirTimer = 0;
    this.mutCrossfireWindowTimer = 0;
    this.mutCrossfireLastHeroId = null;
    this.mutCrossfireAsBuffTimer = 0;
    this.waveTime = 0;
    this.phase = 'wave';
    this.renderWaveSnap = null;

    this.recomputeSynergies();
    this.ultResonanceTimer = 0;
    this.ultResonanceComboUsed = false;
    this.normalComboPayoffCooldown = 0;
    const waveShield = this.scaleGateShieldForMutators(
      this.cachedBonuses.waveStartShield +
        this.cachedRuneBonuses.waveStartShield +
        this.endlessWaveStartShieldBonus,
    );
    if (this.ironVanguardOpeningPending) {
      this.ironVanguardOpeningPending = false;
      const openingCap = this.getEffectiveMaxGateShield(true);
      this.gateShield = Math.min(openingCap, Math.max(this.gateShield, waveShield));
    } else {
      this.gateShield =
        this.endlessDualEchoStacks > 0 && waveShield > 0
          ? Math.min(this.getEffectiveMaxGateShield(true), waveShield)
          : waveShield;
    }

    const waveStartEnergy = this.cachedRuneBonuses.waveStartEnergy;
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        if (waveStartEnergy > 0) {
          hero.energy = Math.max(
            hero.energy,
            Math.min(hero.maxEnergy - 1, hero.energy + waveStartEnergy),
          );
        }
        hero.attackCooldown = 0;
        hero.allyEnergyWindowTimer = 0;
        hero.allyEnergyWindowGained = 0;
        hero.killEnergyWindowTimer = 0;
        hero.killEnergyWindowGained = 0;
      }
    }

    this.events.push({
      type: 'wave_started',
      tick: this.tick,
      wave: this.wave,
      totalWaves: this.totalWaves,
      name: waveDef.name,
    });
    this.commandLog.push({
      tick: this.tick,
      command: { type: 'start_wave' },
    });
    return true;
  }

  private computeUltSelfRefund(
    heroId: HeroId,
    hitCount: number,
    gradeRefund: number,
    maxEnergy: number,
    grade: UltTimingGrade,
    xuanshuControlledBonus = false,
  ): number {
    // Premature 过早散阵 casts forfeit ALL self-refunds (including 三曜回潮符) across all difficulties
    // so mindless early spam cannot out-cycle deliberate 破阵绝机 timing.
    if (grade === 'early') return 0;
    let selfRefund = gradeRefund;
    if (heroId === 'xingren' && hitCount >= 4) {
      selfRefund += 25;
    } else if (heroId === 'chiwei' && hitCount >= 3) {
      selfRefund += 20;
    } else if (heroId === 'xuanshu' && xuanshuControlledBonus) {
      selfRefund += 18;
    }
    if (this.cachedBonuses.ultMultiHitRefundRatio > 0 && hitCount >= 4) {
      const starRefundMult = grade === 'perfect' ? 1.0 : 0.5;
      selfRefund += maxEnergy * this.cachedBonuses.ultMultiHitRefundRatio * starRefundMult;
    }
    if (this.cachedRuneBonuses.ultTriHitRefundRatio > 0 && hitCount >= 3) {
      selfRefund = Math.max(selfRefund, maxEnergy * this.cachedRuneBonuses.ultTriHitRefundRatio);
    }
    if (grade === 'perfect' && hitCount >= 3 && this.endlessDualEchoStacks > 0) {
      selfRefund += Math.min(14, 8 * this.endlessDualEchoStacks);
    }
    const maxAllowedRefund =
      this.cachedRuneBonuses.ultTriHitRefundRatio > 0 && hitCount >= 3
        ? Math.max(MAX_ULT_SELF_REFUND, maxEnergy * this.cachedRuneBonuses.ultTriHitRefundRatio)
        : MAX_ULT_SELF_REFUND;
    return Math.min(maxAllowedRefund, selfRefund);
  }

  private getPostCastRefundCaps(hero: HeroInternal): {
    baseCap: number;
    refundCap: number;
    hardCap: number;
  } {
    const overchargeBuffer = Math.max(OVERCHARGE_BONUS, this.getMaxOvercharge(hero) - hero.maxEnergy);
    // Preserve standard (40) and legacy rune_spring_surge (50) anti-loop ceilings (65 / 75) bit-identically;
    // expand proportionally once mut_overcharge_tide (65) / rune_echo_reservoir (55..90) pushes buffer past 50
    // so holding for high-overcharge 破阵绝机 never deletes stored energy or zeros refunds.
    if (overchargeBuffer <= OVERCHARGE_BONUS + 10) {
      return {
        baseCap: MAX_POST_CAST_ENERGY_WITH_REFUND,
        refundCap: MAX_POST_CAST_ENERGY_WITH_REFUND,
        hardCap: MAX_POST_REFUND_HARD_CAP,
      };
    }
    const baseCap = Math.min(82, Math.max(MAX_POST_CAST_ENERGY_WITH_REFUND, overchargeBuffer));
    const refundCap = Math.min(88, Math.max(baseCap + 8, overchargeBuffer + 25));
    const hardCap = Math.min(94, Math.max(MAX_POST_REFUND_HARD_CAP, refundCap + 6));
    return { baseCap, refundCap, hardCap };
  }

  private applyPostCastRefund(
    hero: HeroInternal,
    rawRefund: number,
    postCastEnergyBase?: number,
    isBossInterrupt = false,
  ): number {
    if (rawRefund <= 0) return 0;
    const caps = this.getPostCastRefundCaps(hero);
    const effectivePostCap = isBossInterrupt ? caps.hardCap : caps.refundCap;
    const baseEnergy =
      postCastEnergyBase !== undefined
        ? Math.min(effectivePostCap, postCastEnergyBase)
        : hero.energy;
    const room = Math.max(0, effectivePostCap - baseEnergy);
    const hardRoom = Math.max(0, caps.hardCap - hero.energy);
    const actual = Math.min(rawRefund, room, hardRoom);
    if (actual > 0) {
      this.addHeroEnergy(hero, actual, false);
    }
    return actual;
  }

  /**
   * Pure read-only preview of where a hero's manual ult will land right now and its timing grade
   * (破阵绝机 / 常规施放 / 过早散阵), without mutating state or consuming RNG.
   */
  previewUlt(slotIndex: number): UltPreview | null {
    if (this.phase !== 'wave' || this.enemies.length === 0) return null;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= this.mapDef.slots.length) {
      return null;
    }
    const hero = this.slots[slotIndex];
    if (!hero) return null;

    const def = HERO_DEFS[hero.id];
    const isFrostHero = def.tags.includes('霜');
    const spiralRadiusMult =
      hero.terrain === 'choke' && this.hasAscensionMapLeyline('leyline_spiral_vortex') ? 1.12 : 1.0;
    const radius =
      def.ultRadius *
      (isFrostHero ? this.cachedBonuses.frostUltRadiusMult : 1.0) *
      this.cachedRuneBonuses.aoeRadiusMult *
      spiralRadiusMult;
    const target = this.selectUltTargetForHero(hero.id, radius, isFrostHero, true);
    if (!target) return null;

    const evalRes = this.evaluateUltArea(
      hero.id,
      target.x,
      target.y,
      radius,
      this.ultResonanceTimer > 0,
      this.ultResonanceComboUsed,
      true,
    );
    const canSetup = evalRes.grade !== 'early' && !evalRes.ultConflict;
    const overchargeAmt = Math.max(0, hero.energy - hero.maxEnergy);
    const overchargeMult = canSetup
      ? 1 + (overchargeAmt / 10) * this.getEffectiveOverchargeAmpPer10()
      : 1.0;
    const starUltMult = this.computeStarUltDamageMult(evalRes);
    const isTriPerfectPreview =
      evalRes.grade === 'perfect' && canSetup && this.isTriBalanceLeylineActive();
    const triUltMult = isTriPerfectPreview ? 1.12 : 1.0;
    const isPerfectCleanPreview = evalRes.grade === 'perfect' && !evalRes.ultConflict;
    const minCrossfireSec = hero.id === 'chizhu' ? CHIZHU_ULT_TELEGRAPH_SEC + EPS : 0;
    const isCrossfirePreview = this.isCrossfireRelayReadyFor(
      hero.id,
      isPerfectCleanPreview,
      minCrossfireSec,
    );
    const crossfireUltMult = isCrossfirePreview
      ? MUT_CROSSFIRE_ULT_DMG_MULT
      : this.hasWeeklyMutator('mut_crossfire_tempo') && !isPerfectCleanPreview
        ? MUT_CROSSFIRE_NON_RELAY_MULT
        : 1.0;
    const crossfireRefund = isCrossfirePreview ? MUT_CROSSFIRE_REFUND : 0;
    const baseRawRefund = this.computeUltSelfRefund(
      hero.id,
      evalRes.effectiveHitCount,
      evalRes.refundEnergy,
      hero.maxEnergy,
      evalRes.grade,
      evalRes.controlledHits >= 3 || evalRes.hitControlledBoss,
    );
    const bossInterruptRefund = evalRes.hasBossTelegraph
      ? this.computeBossInterruptRefundBonus(hero.maxEnergy)
      : 0;
    const rawRefund = baseRawRefund + crossfireRefund + bossInterruptRefund;
    const caps = this.getPostCastRefundCaps(hero);
    const postCastCap = evalRes.hasBossTelegraph ? caps.hardCap : caps.refundCap;
    const postCastBase = canSetup ? Math.min(caps.baseCap, overchargeAmt) : 0;
    const refundEnergy = Math.min(rawRefund, Math.max(0, postCastCap - postCastBase));
    return {
      slotIndex: hero.slotIndex,
      heroId: hero.id,
      x: target.x,
      y: target.y,
      radius,
      hitCount: evalRes.hitCount,
      effectiveHitCount: evalRes.effectiveHitCount,
      comboCount: evalRes.comboCount,
      effectiveComboCount: evalRes.effectiveComboCount,
      maxDangerRatio: evalRes.maxDangerRatio,
      grade: evalRes.grade,
      damageMult:
        evalRes.damageMult * starUltMult * overchargeMult * triUltMult * crossfireUltMult,
      refundEnergy,
      label: evalRes.label,
      ...(evalRes.ultConflict ? { ultConflict: true } : {}),
      ...(evalRes.hasBossTelegraph ? { willInterruptBoss: true } : {}),
      ...(isCrossfirePreview ? { crossfireRelay: true } : {}),
    };
  }

  private isCrossfireRelayReadyFor(
    heroId: HeroId,
    isPerfectClean: boolean,
    minWindowSec = 0,
  ): boolean {
    return (
      isPerfectClean &&
      this.hasWeeklyMutator('mut_crossfire_tempo') &&
      this.mutCrossfireWindowTimer > minWindowSec &&
      this.mutCrossfireLastHeroId !== null &&
      this.mutCrossfireLastHeroId !== heroId
    );
  }

  private consumeCrossfireUltState(
    heroId: HeroId,
    canSetup: boolean,
    grade: UltTimingGrade,
  ): boolean {
    if (!this.hasWeeklyMutator('mut_crossfire_tempo')) return false;
    const isPerfectClean = grade === 'perfect' && canSetup;
    if (!isPerfectClean) {
      this.mutCrossfireWindowTimer = 0;
      this.mutCrossfireLastHeroId = null;
      return false;
    }
    const triggered =
      this.mutCrossfireWindowTimer > 0 &&
      this.mutCrossfireLastHeroId !== null &&
      this.mutCrossfireLastHeroId !== heroId;
    if (triggered) {
      this.mutCrossfireAsBuffTimer = Math.max(
        this.mutCrossfireAsBuffTimer,
        MUT_CROSSFIRE_AS_BUFF_SEC,
      );
    }
    this.mutCrossfireWindowTimer = MUT_CROSSFIRE_WINDOW_SEC;
    this.mutCrossfireLastHeroId = heroId;
    return triggered;
  }

  private addUltGateShield(amount: number): void {
    const remainingBudget = Math.max(0, 2 - this.ultGateShieldGainedThisCast);
    const grant = Math.min(amount, remainingBudget);
    if (grant <= 0) return;
    const before = this.gateShield;
    this.addGateShield(grant);
    this.ultGateShieldGainedThisCast += Math.max(0, this.gateShield - before);
  }

  private grantUltTeamUtility(heroInstanceId: number, allowShield = true, allowAllyEnergy = true): void {
    const shieldCap = this.getEffectiveMaxGateShield(false);
    if (allowShield && this.cachedBonuses.ultGateShieldGain > 0 && shieldCap > 0 && this.gateShield < shieldCap) {
      const remainingBudget = Math.max(0, 2 - this.ultGateShieldGainedThisCast);
      const grant = Math.min(this.cachedBonuses.ultGateShieldGain, remainingBudget, shieldCap - this.gateShield);
      if (grant > 0) {
        this.gateShield += grant;
        this.ultGateShieldGainedThisCast += grant;
      }
    }
    if (allowAllyEnergy && this.cachedBonuses.ultAllyEnergyGrant > 0) {
      this.grantAlliesEnergy(heroInstanceId, this.cachedBonuses.ultAllyEnergyGrant);
    }
  }

  private handleCastUlt(slotIndex: number): boolean {
    if (this.phase !== 'wave') return false;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= this.mapDef.slots.length) {
      return false;
    }
    const hero = this.slots[slotIndex];
    if (!hero || hero.energy + EPS < hero.maxEnergy) return false;
    if (this.enemies.length === 0) return false;

    const overchargeAmt = Math.max(0, hero.energy - hero.maxEnergy);
    const overchargeMult = 1 + (overchargeAmt / 10) * this.getEffectiveOverchargeAmpPer10();

    // Spend 100 energy while preserving stored overcharge earned by holding for a better window
    const caps = this.getPostCastRefundCaps(hero);
    const postCastEnergyBase = Math.min(caps.baseCap, Math.max(0, hero.energy - hero.maxEnergy));
    hero.energy = postCastEnergyBase;
    hero.ultCasts += 1;
    this.stats.ultCasts += 1;
    this.ultGateShieldGainedThisCast = 0;

    const resonanceActive = this.ultResonanceTimer > 0;
    const resonanceComboUsed = this.ultResonanceComboUsed;
    const usedCombo = this.executeHeroUlt(
      hero,
      overchargeMult,
      resonanceActive,
      resonanceComboUsed,
      postCastEnergyBase,
    );
    if (this.difficultyDef.ultResonanceWindowSec > 0) {
      this.ultResonanceTimer = this.difficultyDef.ultResonanceWindowSec;
      if (!resonanceActive) {
        this.ultResonanceComboUsed = false;
      } else if (usedCombo) {
        this.ultResonanceComboUsed = true;
      }
    }
    this.pruneEnemies();

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'cast_ult', slotIndex },
    });
    this.checkWaveClear();
    return true;
  }

  private grantAlliesEnergy(excludeInstanceId: number, amount: number): void {
    if (amount <= 0) return;
    for (let i = 0; i < this.slots.length; i++) {
      const ally = this.slots[i];
      if (ally && ally.instanceId !== excludeInstanceId) {
        this.grantCappedAllyEnergy(ally, amount);
      }
    }
  }

  private grantCappedAllyEnergy(hero: HeroInternal, rawAmount: number, extraWindowCap = 0): void {
    const overCap = this.getMaxOvercharge(hero);
    if (rawAmount <= 0 || hero.energy + EPS >= overCap) return;
    if (hero.allyEnergyWindowTimer <= 0) {
      hero.allyEnergyWindowTimer = ALLY_ULT_ENERGY_WINDOW_SEC;
      hero.allyEnergyWindowGained = 0;
    }
    const effectiveCap = ALLY_ULT_ENERGY_WINDOW_CAP + Math.max(0, extraWindowCap);
    const remainingCap = Math.max(0, effectiveCap - hero.allyEnergyWindowGained);
    const grant = Math.min(rawAmount, remainingCap);
    if (grant > 0) {
      const before = hero.energy;
      this.addHeroEnergy(hero, grant, true);
      hero.allyEnergyWindowGained += Math.max(0, hero.energy - before);
    }
  }

  private grantCappedKillEnergy(hero: HeroInternal, rawAmount: number): void {
    const overCap = this.getMaxOvercharge(hero);
    if (rawAmount <= 0 || hero.energy + EPS >= overCap) return;
    if (hero.killEnergyWindowTimer <= 0) {
      hero.killEnergyWindowTimer = KILL_ENERGY_WINDOW_SEC;
      hero.killEnergyWindowGained = 0;
    }
    const remainingCap = Math.max(0, KILL_ENERGY_WINDOW_CAP - hero.killEnergyWindowGained);
    const grant = Math.min(rawAmount, remainingCap);
    if (grant > 0) {
      const before = hero.energy;
      this.addHeroEnergy(hero, grant, true);
      hero.killEnergyWindowGained += Math.max(0, hero.energy - before);
    }
  }

  private addGateShield(amount: number): void {
    const cap = this.getEffectiveMaxGateShield(true);
    if (this.gateShield < cap) {
      this.gateShield = Math.min(cap, this.gateShield + amount);
    }
  }

  private isLeadingUltHero(heroId: HeroId): boolean {
    return (
      heroId === 'jinge' ||
      heroId === 'luodun' ||
      heroId === 'hanfeng' ||
      heroId === 'yingfeng' ||
      heroId === 'xuanpan' ||
      heroId === 'moyu' ||
      heroId === 'xueya' ||
      heroId === 'moxiao'
    );
  }

  private selectUltTargetForHero(
    heroId: HeroId,
    radius: number,
    isFrostHero: boolean,
    usePreviewCache = false,
  ): EnemyInternal | null {
    // Prioritize any boss currently in its red telegraph (for chizhu's 0.25s fuse, only if telegraph can still be hit in time!)
    const minTelegraphSec = heroId === 'chizhu' ? CHIZHU_ULT_TELEGRAPH_SEC + EPS : 0;
    let telegraphBoss: EnemyInternal | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp > 0 && !e.leaked && e.bossTelegraphTimer > minTelegraphSec) {
        if (
          !telegraphBoss ||
          e.progress > telegraphBoss.progress ||
          (e.progress === telegraphBoss.progress && e.id < telegraphBoss.id)
        ) {
          telegraphBoss = e;
        }
      }
    }
    if (telegraphBoss) {
      return telegraphBoss;
    }

    if (heroId === 'chizhu') {
      return this.selectClusterUltTarget(radius, false, minTelegraphSec, usePreviewCache);
    }
    return this.isLeadingUltHero(heroId)
      ? this.selectLeadingEnemy()
      : this.selectClusterUltTarget(radius, isFrostHero, 0, usePreviewCache);
  }

  private evaluateUltArea(
    heroId: HeroId,
    cx: number,
    cy: number,
    radius: number,
    resonanceActive = false,
    resonanceComboUsed = false,
    isPreDetonation = false,
  ): {
    hitCount: number;
    effectiveHitCount: number;
    comboCount: number;
    effectiveComboCount: number;
    maxDangerRatio: number;
    hasArmored: boolean;
    hasBoss: boolean;
    hasBossCombo: boolean;
    hasBossTelegraph: boolean;
    controlledHits: number;
    hitControlledBoss: boolean;
    usedResonanceCombo: boolean;
    grade: UltTimingGrade;
    damageMult: number;
    controlMult: number;
    refundEnergy: number;
    label: string;
    ultConflict: boolean;
  } {
    const rSq = radius * radius;
    const minTelegraphSec = heroId === 'chizhu' && isPreDetonation ? CHIZHU_ULT_TELEGRAPH_SEC + EPS : 0;
    let hitCount = 0;
    let effectiveHitCount = 0;
    let comboCount = 0;
    let effectiveComboCount = 0;
    let maxDangerRatio = 0;
    let hasArmored = false;
    let hasElite = false;
    let hasBoss = false;
    let hasBossCombo = false;
    let hasBossTelegraph = false;
    let controlledHits = 0;
    let hitControlledBoss = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (distSq(enemy.x, enemy.y, cx, cy) > rSq) continue;
      const weight = enemy.isSummon ? 0.5 : 1.0;
      hitCount += 1;
      effectiveHitCount += weight;
      if (enemy.dangerRatio > maxDangerRatio) maxDangerRatio = enemy.dangerRatio;
      // Key off genuine heavy armor (>=40), elite, or boss status so light-armor trash (ember_mite 6 / mist_shade 8)
      // cannot grant leading-style heroes free single-target 破阵绝机.
      if (ENEMY_DEFS[enemy.type].armor >= 40 || enemy.isElite || enemy.isBoss) hasArmored = true;
      if (enemy.isElite) hasElite = true;
      if (enemy.isBoss) hasBoss = true;
      if (enemy.bossTelegraphTimer > minTelegraphSec) hasBossTelegraph = true;
      if (enemy.slowTimer > 0 || enemy.freezeTimer > 0) {
        controlledHits += 1;
        if (enemy.isBoss) hitControlledBoss = true;
      }
      // True combo setup requires a prior team ULT setup debuff (ult freeze / ult armor-break / ult vuln), not passive basic debuffs;
      // for chizhu's 0.25s delayed fire ult, require setup to still be active at detonation!
      if (enemy.ultSetupTimer > minTelegraphSec) {
        comboCount += 1;
        effectiveComboCount += weight;
        if (enemy.isBoss) hasBossCombo = true;
      }
    }

    // On normal difficulty (no Ascension resonance conflict), pace combo-triggered 破阵绝机 to 1 payoff per 2.2s rhythm
    // so blindly mashing 6-8 ults in 0.1s cannot farm 1,500+ free combo perfects; boss interrupts & natural cluster/clutch perfects stay unaffected.
    const comboPayoffReady =
      this.difficultyDef.ultResonanceWindowSec > 0 || this.normalComboPayoffCooldown <= EPS;
    const rawComboCount = comboPayoffReady ? effectiveComboCount : 0;
    const rawHasBossCombo = comboPayoffReady && hasBossCombo;
    const visibleComboCount = comboPayoffReady ? comboCount : 0;

    const leadingStyle = this.isLeadingUltHero(heroId);
    const isControlUlt =
      heroId === 'linyan' || heroId === 'bingzhang' || heroId === 'shuangxing' || heroId === 'shuangzhu';
    let grade: UltTimingGrade = 'good';

    if (hasBossTelegraph) {
      grade = 'perfect';
    } else if (leadingStyle) {
      if (
        maxDangerRatio >= LEAK_DANGER_RATIO ||
        (maxDangerRatio >= 0.58 && (effectiveHitCount >= 2 || hasBoss || hasArmored)) ||
        (effectiveHitCount >= 2 && rawComboCount >= 2 && maxDangerRatio >= 0.28) ||
        (rawHasBossCombo && maxDangerRatio >= 0.28) ||
        (hasArmored && maxDangerRatio >= 0.48)
      ) {
        grade = 'perfect';
      } else if (
        rawComboCount < 1 &&
        ((maxDangerRatio < 0.45 && effectiveHitCount <= 4) ||
          (maxDangerRatio < 0.52 && effectiveHitCount <= 2))
      ) {
        grade = 'early';
      }
    } else if (isControlUlt) {
      if (
        (effectiveHitCount >= 5 && maxDangerRatio >= 0.42) ||
        (effectiveHitCount >= 3 && maxDangerRatio >= 0.58) ||
        (effectiveHitCount >= 3 && rawComboCount >= 2 && maxDangerRatio >= 0.28) ||
        ((hasBoss || hasElite) && maxDangerRatio >= LEAK_DANGER_RATIO)
      ) {
        grade = 'perfect';
      } else if (rawComboCount < 1 && maxDangerRatio < 0.4 && effectiveHitCount <= 4) {
        grade = 'early';
      }
    } else {
      if (
        (effectiveHitCount >= 3 && rawComboCount >= 2 && maxDangerRatio >= 0.28) ||
        (effectiveHitCount >= 6 && maxDangerRatio >= 0.48) ||
        (effectiveHitCount >= 3 && maxDangerRatio >= 0.62) ||
        (hasBoss && maxDangerRatio >= 0.78) ||
        (rawHasBossCombo && maxDangerRatio >= 0.28)
      ) {
        grade = 'perfect';
      } else if (rawComboCount < 1 && maxDangerRatio < 0.45 && effectiveHitCount <= 4) {
        grade = 'early';
      }
    }

    const baseEarlyMult =
      this.difficultyDef.earlyUltDamageMult === 1
        ? ULT_EARLY_DAMAGE_MULT
        : ULT_EARLY_DAMAGE_MULT * this.difficultyDef.earlyUltDamageMult;
    const rawEarlyMult =
      this.endlessEarlyUltPenaltyMult === 1
        ? baseEarlyMult
        : baseEarlyMult * this.endlessEarlyUltPenaltyMult;
    const hasResonanceSurge = this.hasWeeklyMutator('mut_resonance_surge');
    const hasResonanceFlux = this.hasEndlessAffix('resonance_flux');
    const earlyDamageMult =
      rawEarlyMult * (hasResonanceSurge ? 0.8 : 1) * (hasResonanceFlux ? 0.75 : 1);

    // Ascension Resonance Shock (灵脉震荡): blindly overlapping non-combo, non-interrupt ults inside the
    // shock window triggers 灵脉冲突 (steep damage cut & 0 refund); at most 1 non-control payoff follow-up
    // (>=2 or setup Boss) per resonance window and any boss interrupt are exempt (blocks control->control chains)!
    const comboExempt = !isControlUlt && (effectiveComboCount >= 2 || hasBossCombo) && !resonanceComboUsed;
    const ultConflict =
      resonanceActive &&
      this.difficultyDef.ultConflictDamageMult < 1 &&
      !hasBossTelegraph &&
      !comboExempt;
    const usedResonanceCombo =
      resonanceActive &&
      this.difficultyDef.ultConflictDamageMult < 1 &&
      !hasBossTelegraph &&
      comboExempt;
    if (ultConflict) {
      const conflictDamageMult =
        grade === 'early'
          ? Math.min(this.difficultyDef.ultConflictDamageMult, earlyDamageMult)
          : this.difficultyDef.ultConflictDamageMult;
      return {
        hitCount,
        effectiveHitCount,
        comboCount,
        effectiveComboCount,
        maxDangerRatio,
        hasArmored,
        hasBoss,
        hasBossCombo: false,
        hasBossTelegraph,
        controlledHits,
        hitControlledBoss,
        usedResonanceCombo: false,
        grade: 'early',
        damageMult: conflictDamageMult,
        controlMult: ULT_EARLY_CONTROL_MULT,
        refundEnergy: 0,
        label: '灵脉冲突',
        ultConflict: true,
      };
    }

    if (grade === 'perfect') {
      const basePerfectMult =
        ULT_PERFECT_DAMAGE_MULT +
        this.cachedRuneBonuses.perfectUltExtraMult +
        this.endlessPerfectUltBonus +
        (hasResonanceFlux ? 0.25 : 0);
      const preSurgeMult =
        this.difficultyDef.perfectUltBonusMult === 0
          ? basePerfectMult
          : basePerfectMult + this.difficultyDef.perfectUltBonusMult;
      const damageMult = hasResonanceSurge ? preSurgeMult * 1.3 : preSurgeMult;
      return {
        hitCount,
        effectiveHitCount,
        comboCount: visibleComboCount,
        effectiveComboCount: rawComboCount,
        maxDangerRatio,
        hasArmored,
        hasBoss,
        hasBossCombo: rawHasBossCombo,
        hasBossTelegraph,
        controlledHits,
        hitControlledBoss,
        usedResonanceCombo,
        grade,
        damageMult,
        controlMult: ULT_PERFECT_CONTROL_MULT,
        refundEnergy: ULT_PERFECT_REFUND + (hasResonanceFlux ? 4 : 0),
        label: '破阵绝机',
        ultConflict: false,
      };
    }
    if (grade === 'early') {
      return {
        hitCount,
        effectiveHitCount,
        comboCount: visibleComboCount,
        effectiveComboCount: rawComboCount,
        maxDangerRatio,
        hasArmored,
        hasBoss,
        hasBossCombo: rawHasBossCombo,
        hasBossTelegraph,
        controlledHits,
        hitControlledBoss,
        usedResonanceCombo,
        grade,
        damageMult: earlyDamageMult,
        controlMult: ULT_EARLY_CONTROL_MULT,
        refundEnergy: 0,
        label: '过早散阵',
        ultConflict: false,
      };
    }
    return {
      hitCount,
      effectiveHitCount,
      comboCount: visibleComboCount,
      effectiveComboCount: rawComboCount,
      maxDangerRatio,
      hasArmored,
      hasBoss,
      hasBossCombo: rawHasBossCombo,
      hasBossTelegraph,
      controlledHits,
      hitControlledBoss,
      usedResonanceCombo,
      grade,
      damageMult:
        hasResonanceSurge && visibleComboCount > 0 ? ULT_GOOD_DAMAGE_MULT * 1.3 : ULT_GOOD_DAMAGE_MULT,
      controlMult: 1.0,
      refundEnergy: 0,
      label: '常规施放',
      ultConflict: false,
    };
  }

  private computeStarUltDamageMult(evalRes: {
    readonly grade: UltTimingGrade;
    readonly ultConflict: boolean;
  }): number {
    if (this.cachedBonuses.ultDamageMult <= 1) return 1.0;
    if (evalRes.grade === 'perfect' && !evalRes.ultConflict) {
      return this.cachedBonuses.ultDamageMult;
    }
    if (evalRes.grade === 'early' || evalRes.ultConflict) {
      return 1.0;
    }
    return 1.1;
  }

  private computeBaseShieldShatterMult(evalRes: {
    readonly grade: UltTimingGrade;
    readonly ultConflict: boolean;
  }): number {
    if (evalRes.grade === 'perfect' && !evalRes.ultConflict) return 2.0;
    if (evalRes.grade === 'early' || evalRes.ultConflict) return 1.0;
    return 1.5;
  }

  private executeHeroUlt(
    hero: HeroInternal,
    overchargeMult = 1.0,
    resonanceActive = false,
    resonanceComboUsed = false,
    postCastEnergyBase?: number,
  ): boolean {
    const def = HERO_DEFS[hero.id];
    const bonus = this.getEffectiveTerrainBonusForSlot(hero.slotIndex, hero.terrain);
    const rBonus = this.cachedRuneBonuses;
    const starMult = STAR_MULTIPLIERS[hero.star].ult;
    const starBurnMult = STAR_MULTIPLIERS[hero.star].burn;
    const spiralChokeActive =
      hero.terrain === 'choke' && this.hasAscensionMapLeyline('leyline_spiral_vortex');
    const terrainAoeMult =
      hero.terrain === 'choke'
        ? bonus.aoeDamageMult + rBonus.chokeExtraAoe + (spiralChokeActive ? 0.15 : 0)
        : bonus.aoeDamageMult;
    const highlandMult = hero.terrain === 'highland' ? 1 + rBonus.highlandDamageBonus : 1.0;
    const baseUltScale =
      terrainAoeMult *
      highlandMult *
      starMult *
      rBonus.ultDamageMult;
    const isFrostHero = def.tags.includes('霜');
    const radius =
      def.ultRadius *
      (isFrostHero ? this.cachedBonuses.frostUltRadiusMult : 1.0) *
      rBonus.aoeRadiusMult *
      (spiralChokeActive ? 1.12 : 1.0);
    const baseKbMult = Math.min(
      MAX_KNOCKBACK_MULT,
      this.cachedBonuses.knockbackMult * rBonus.knockbackMult * (spiralChokeActive ? 1.25 : 1.0),
    );
    const springCtrlBonus =
      hero.terrain === 'spring' && this.hasAscensionMapLeyline('leyline_spring_echo') ? 1.15 : 1.0;
    const baseCtrlMult = Math.min(
      MAX_CONTROL_DURATION_MULT,
      this.cachedBonuses.controlDurationMult * rBonus.controlDurationMult * springCtrlBonus,
    );

    // Delayed telegraph fire ult for Chizhu (timing grade evaluated at detonation!)
    if (hero.id === 'chizhu') {
      const target = this.selectUltTargetForHero(hero.id, radius, false);
      if (!target) return false;
      hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);
      this.emitUltCast(hero, target.x, target.y, radius);
      const previewEval = this.evaluateUltArea(
        hero.id,
        target.x,
        target.y,
        radius,
        resonanceActive,
        resonanceComboUsed,
        true,
      );
      this.zones.push({
        id: this.nextZoneId++,
        kind: 'ult_telegraph_fire',
        heroId: hero.id,
        heroInstanceId: hero.instanceId,
        color: def.color,
        x: target.x,
        y: target.y,
        angle: 0,
        radius,
        remaining: CHIZHU_ULT_TELEGRAPH_SEC,
        duration: CHIZHU_ULT_TELEGRAPH_SEC,
        aoeDamageMult: baseUltScale,
        vulnRatio: 0,
        starBurnMult,
        ...(overchargeMult > 1 ? { overchargeMult } : {}),
        postCastEnergyBase,
        ...(resonanceActive ? { resonanceActive: true } : {}),
        ...(resonanceComboUsed ? { resonanceComboUsed: true } : {}),
        ...(previewEval.usedResonanceCombo ? { reservedResonanceCombo: true } : {}),
      });
      return previewEval.usedResonanceCombo;
    }

    const target = this.selectUltTargetForHero(hero.id, radius, isFrostHero);
    if (!target) return false;

    const cx = target.x;
    const cy = target.y;
    const targetAngle = target.angle;
    hero.facingAngle = Math.atan2(cy - hero.y, cx - hero.x);
    this.emitUltCast(hero, cx, cy, radius);

    const evalRes = this.evaluateUltArea(
      hero.id,
      cx,
      cy,
      radius,
      resonanceActive,
      resonanceComboUsed,
      false,
    );
    if (evalRes.grade === 'perfect') this.stats.perfectUlts += 1;
    else if (evalRes.grade === 'early') this.stats.earlyUlts += 1;
    if (
      this.difficultyDef.ultResonanceWindowSec === 0 &&
      evalRes.grade === 'perfect' &&
      (evalRes.effectiveComboCount >= 2 || evalRes.hasBossCombo) &&
      !evalRes.hasBossTelegraph &&
      this.normalComboPayoffCooldown <= EPS
    ) {
      this.normalComboPayoffCooldown = 2.2;
    }

    const starUltMult = this.computeStarUltDamageMult(evalRes);
    // Block early/conflicted ults from planting ultSetupTimer across ALL difficulties (stops spam_ult fake combo chains),
    // while keeping M0/M1 normal-tier debuff durations & burn DPS deterministic (Ascension tiers additionally scale them by timing).
    const isAscension = this.difficultyDef.ultConflictDamageMult < 1;
    const canSetup = evalRes.grade !== 'early' && !evalRes.ultConflict;
    // Mis-timed (early / conflicted) casts forfeit overcharge amp AND retained overcharge energy
    const effectiveOverchargeMult = canSetup ? overchargeMult : 1.0;
    const effectivePostCastEnergyBase = canSetup ? postCastEnergyBase : 0;
    if (!canSetup && (postCastEnergyBase ?? 0) > 0) {
      hero.energy = 0;
    }
    const crossfireRelay = this.consumeCrossfireUltState(hero.id, canSetup, evalRes.grade);
    const crossfireUltMult = crossfireRelay
      ? MUT_CROSSFIRE_ULT_DMG_MULT
      : this.hasWeeklyMutator('mut_crossfire_tempo') && !(evalRes.grade === 'perfect' && canSetup)
        ? MUT_CROSSFIRE_NON_RELAY_MULT
        : 1.0;
    const triUltMult =
      evalRes.grade === 'perfect' && canSetup && this.isTriBalanceLeylineActive() ? 1.12 : 1.0;
    const ultScale =
      baseUltScale *
      effectiveOverchargeMult *
      starUltMult *
      evalRes.damageMult *
      triUltMult *
      crossfireUltMult;
    const kbMult = baseKbMult * evalRes.controlMult;
    const ctrlMult = baseCtrlMult * evalRes.controlMult;
    const debuffCtrlMult = isAscension
      ? evalRes.controlMult
      : this.weeklyMutators.length > 0 && evalRes.grade === 'early'
        ? 0.7
        : 1.0;
    const ultBurnTimingMult = isAscension
      ? evalRes.damageMult
      : this.weeklyMutators.length > 0 && evalRes.grade === 'early'
        ? 0.65
        : 1.0;

    const rSq = radius * radius;
    let hitCount = 0;

    // One combo payoff per setup: when a non-setup burst ult detonates a combo mark (>=2 effective enemies or setup Boss), consume ultSetupTimer on hit enemies
    // so blindly mashing 6-8 ults on the same frame cannot harvest 7 free 破阵绝机s from a single setup cast.
    const consumesSetupCombo =
      (evalRes.effectiveComboCount >= 2 || evalRes.hasBossCombo) &&
      !evalRes.ultConflict &&
      (hero.id === 'xingren' ||
        hero.id === 'yingfeng' ||
        hero.id === 'yanzhui' ||
        hero.id === 'luodun' ||
        hero.id === 'xuanpan' ||
        hero.id === 'chiwei' ||
        hero.id === 'xueya' ||
        hero.id === 'moxiao' ||
        hero.id === 'chigang' ||
        hero.id === 'xuanshu');

    // Snapshot count so split-on-death spawns (e.g. ink_slime -> ink_runner) aren't hit by the same ult
    const initialEnemyCount = this.enemies.length;
    const prevShieldShatterMult = this.activeUltShieldShatterMult;
    const prevUltCanSetup = this.activeUltCanSetup;
    const prevUltTimingGrade = this.activeUltTimingGrade;
    const prevUltConsumedSetup = this.activeUltConsumedSetup;
    const prevUltTargetEnemyId = this.activeUltTargetEnemyId;
    const prevUltTargetBaseDmg = this.activeUltTargetBaseDmg;
    this.activeUltCanSetup = canSetup;
    this.activeUltTimingGrade = evalRes.grade;
    this.activeUltConsumedSetup = false;
    this.activeUltTargetEnemyId = -1;
    this.activeUltTargetBaseDmg = 0;
    const baseShatterMult = this.computeBaseShieldShatterMult(evalRes);
    const xuanshuShatterBonus = hero.id === 'xuanshu' && canSetup ? 0.25 : 0;
    this.activeUltShieldShatterMult =
      (canSetup && this.endlessUltShatterMin > baseShatterMult
        ? this.endlessUltShatterMin
        : baseShatterMult) + xuanshuShatterBonus;
    const aggregateEvents = initialEnemyCount > 48;
    if (aggregateEvents) {
      this.suppressDamageEvents = true;
      this.suppressedDamageAccum = 0;
      this.suppressedDamageFirstEnemyId = -1;
      this.suppressedDamageAnyCrit = false;
    }
    let interruptedBossTelegraph = false;
    const shouldTrackDualEcho =
      this.getPerfectUltAftershockRatio() > 0 && evalRes.grade === 'perfect' && !evalRes.ultConflict;
    const dualEchoEntries: { enemy: EnemyInternal; ultBaseDmg: number }[] = [];
    let chigangBurningHits = 0;
    let chigangHitBurningBoss = false;
    let chigangPreBurningIds: Set<number> | null = null;
    // Snapshot pre-cast burning targets before the damage loop so intra-ult 焰(4) burn-spread explosions never create array-order dependence
    if (hero.id === 'chigang') {
      chigangPreBurningIds = new Set<number>();
      for (let i = 0; i < initialEnemyCount; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked || enemy.burnTimer <= 0) continue;
        if (distSq(enemy.x, enemy.y, cx, cy) > rSq) continue;
        chigangPreBurningIds.add(enemy.id);
        chigangBurningHits += 1;
        if (enemy.isBoss) chigangHitBurningBoss = true;
      }
    }
    let xuanshuControlledHits = 0;
    let xuanshuHitControlledBoss = false;
    let xuanshuPreControlledIds: Set<number> | null = null;
    // Snapshot pre-cast controlled targets before the damage loop so intra-ult slow never creates array-order dependence
    if (hero.id === 'xuanshu') {
      xuanshuPreControlledIds = new Set<number>();
      for (let i = 0; i < initialEnemyCount; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked || (enemy.slowTimer <= 0 && enemy.freezeTimer <= 0)) continue;
        if (distSq(enemy.x, enemy.y, cx, cy) > rSq) continue;
        xuanshuPreControlledIds.add(enemy.id);
        xuanshuControlledHits += 1;
        if (enemy.isBoss) xuanshuHitControlledBoss = true;
      }
    }
    const auraSealZoneId =
      hero.id === 'linyan' ||
      hero.id === 'shuangxing' ||
      hero.id === 'shuangzhu' ||
      hero.id === 'moyu' ||
      hero.id === 'yexing'
        ? this.nextZoneId++
        : 0;
    try {
    for (let i = 0; i < initialEnemyCount; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (distSq(enemy.x, enemy.y, cx, cy) > rSq) continue;
      hitCount += 1;
      const hadUltSetupBeforeConsume = enemy.ultSetupTimer > 0;
      if (consumesSetupCombo && hadUltSetupBeforeConsume) {
        enemy.ultSetupTimer = 0;
        this.markAuraSetupConsumedForEnemy(enemy);
      }
      this.activeUltConsumedSetup = consumesSetupCombo && hadUltSetupBeforeConsume;
      // Manual ults reveal stealthed enemies and interrupt red-telegraphed boss skills!
      this.revealStealthOnHit(enemy, ULT_REVEAL_SEC);
      if (enemy.bossTelegraphTimer > 0) {
        this.interruptBossTelegraph(enemy, hero.id, hero.instanceId, !interruptedBossTelegraph);
        interruptedBossTelegraph = true;
      }
      this.activeUltTargetEnemyId = shouldTrackDualEcho ? enemy.id : -1;
      this.activeUltTargetBaseDmg = 0;

      switch (hero.id) {
        case 'jinge': {
          this.applyDamage(enemy, JINGE_ULT_DAMAGE * ultScale, hero.id, hero.instanceId, 'ult', true);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, JINGE_ULT_KNOCKBACK * kbMult);
            this.applyArmorBreak(enemy, JINGE_ULT_ARMOR_BREAK_SEC * debuffCtrlMult, canSetup);
          }
          break;
        }
        case 'linyan': {
          this.applyDamage(enemy, LINYAN_ULT_DAMAGE * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyFreeze(enemy, LINYAN_ULT_FREEZE_SEC * ctrlMult, false, canSetup, auraSealZoneId);
            // Ground frost_seal skips flying enemies; grant flyers direct half-zone frost linger so frost ults work vs flying bosses
            const baseLinger = enemy.isFlying ? LINYAN_ULT_ZONE_SEC * 0.5 * debuffCtrlMult : LINYAN_ULT_LINGER_SEC;
            const frostLinger = baseLinger * baseCtrlMult * (1 - enemy.ccResist);
            if (frostLinger > 0) {
              this.applyFrostSlow(enemy, LINYAN_ULT_SLOW_RATIO, frostLinger);
            }
            this.applyAuraVuln(enemy, LINYAN_ULT_VULN_RATIO, baseLinger * baseCtrlMult, canSetup, auraSealZoneId);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'yanzhui': {
          // Deals burst + detonates remaining burn damage immediately (keeps burn active on kill for 焰(4))
          // Normalize already-baked Ascension ultBurnTimingScale so detonation scales with evalRes.damageMult at most ONCE (no evalRes.damageMult^2),
          // cap detonated burn duration at 4.5s, and exclude secondary detonation from Dual Echo aftershock tracking.
          const effectiveBurnTimer = Math.min(enemy.burnTimer, 4.5);
          const activeBurnIsUlt =
            enemy.ultBurnTimer > 0 &&
            enemy.ultBurnDps >= (enemy.basicBurnTimer > 0 ? enemy.basicBurnDps : 0);
          const bakedTimingScale = activeBurnIsUlt ? Math.max(1, enemy.ultBurnTimingScale) : 1.0;
          const detonateBurn = enemy.burnTimer > 0 ? enemy.burnDps * effectiveBurnTimer * 0.9 : 0;
          this.applyDamage(enemy, 125 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (detonateBurn > 0 && enemy.hp > 0) {
            const statusBurnMult = this.hasWeeklyMutator('mut_status_amplify') ? 1.25 : 1.0;
            const detonateTimingMult = evalRes.damageMult / bakedTimingScale;
            const savedTargetId = this.activeUltTargetEnemyId;
            this.activeUltTargetEnemyId = -1;
            try {
              this.applyDamage(
                enemy,
                detonateBurn *
                  this.cachedBonuses.burnDamageMult *
                  rBonus.burnDamageMult *
                  statusBurnMult *
                  detonateTimingMult,
                hero.id,
                hero.instanceId,
                'ult',
                false,
                false,
                this.cachedBonuses.burnArmorIgnore,
                0,
                0,
                false,
                false,
              );
            } finally {
              this.activeUltTargetEnemyId = savedTargetId;
            }
          }
          if (enemy.hp > 0) {
            enemy.basicBurnTimer = 0;
            enemy.basicBurnDps = 0;
            enemy.secondaryBasicBurnTimer = 0;
            enemy.secondaryBasicBurnDps = 0;
            enemy.ultBurnTimer = 0;
            enemy.ultBurnDps = 0;
            enemy.ultBurnTimingScale = 1;
            enemy.secondaryUltBurnTimer = 0;
            enemy.secondaryUltBurnDps = 0;
            enemy.secondaryUltBurnTimingScale = 1;
            this.syncEnemyDerivedBurn(enemy);
            if (canSetup) {
              this.applyBurn(
                enemy,
                'ult',
                3.5,
                hero.id,
                hero.instanceId,
                starBurnMult,
                ultBurnTimingMult,
              );
            }
          }
          break;
        }
        case 'luodun': {
          this.applyDamage(enemy, 115 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 115 * kbMult);
            this.applyBurn(
              enemy,
              'ult',
              3.5,
              hero.id,
              hero.instanceId,
              starBurnMult,
              ultBurnTimingMult,
            );
          }
          break;
        }
        case 'jinsha': {
          this.applyDamage(enemy, 135 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyBurn(
              enemy,
              'ult',
              3.5,
              hero.id,
              hero.instanceId,
              starBurnMult,
              ultBurnTimingMult,
            );
            this.applyBasicVuln(enemy, 0.25, 3.5 * debuffCtrlMult, canSetup);
          }
          break;
        }
        case 'hanfeng': {
          const controlledBonus = enemy.slowTimer > 0 || enemy.freezeTimer > 0 ? 1.45 : 1.0;
          this.applyDamage(
            enemy,
            130 * ultScale * controlledBonus,
            hero.id,
            hero.instanceId,
            'ult',
            false,
          );
          if (enemy.hp > 0) {
            this.applyArmorBreak(enemy, 3.5 * debuffCtrlMult, canSetup);
          }
          break;
        }
        case 'bingzhang': {
          this.applyDamage(enemy, 85 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 100 * kbMult);
            this.applyFreeze(enemy, 1.0 * ctrlMult, false, canSetup);
            this.applyUltSlow(enemy, 0.35, 2.0 * ctrlMult * (1 - enemy.ccResist));
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'shuangxing': {
          this.applyDamage(enemy, 80 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyFreeze(enemy, 1.2 * ctrlMult, false, canSetup, auraSealZoneId);
            const baseLinger = enemy.isFlying ? 1.6 * debuffCtrlMult : LINYAN_ULT_LINGER_SEC;
            const frostLinger = baseLinger * baseCtrlMult * (1 - enemy.ccResist);
            if (frostLinger > 0) {
              this.applyFrostSlow(enemy, FROST_SEAL_MINOR_SLOW_RATIO, frostLinger);
            }
            this.applyAuraVuln(enemy, 0.2, baseLinger * baseCtrlMult, canSetup, auraSealZoneId);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'xingren': {
          this.applyDamage(enemy, 150 * ultScale, hero.id, hero.instanceId, 'ult', false);
          break;
        }
        case 'yingfeng': {
          this.applyDamage(enemy, 195 * ultScale, hero.id, hero.instanceId, 'ult', true);
          if (enemy.hp > 0) {
            this.applyBasicVuln(enemy, 0.2, 3.5 * debuffCtrlMult, canSetup && !consumesSetupCombo);
          }
          break;
        }
        case 'xuanpan': {
          this.applyDamage(enemy, 105 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 110 * kbMult);
          }
          break;
        }
        case 'moyu': {
          this.applyDamage(enemy, 95 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 85 * kbMult);
            this.applyArmorBreak(enemy, 4.0 * debuffCtrlMult, canSetup, auraSealZoneId);
            this.applyAuraVuln(enemy, 0.3, 4.0 * debuffCtrlMult, canSetup, auraSealZoneId);
          }
          break;
        }
        case 'yexing': {
          this.applyDamage(enemy, 135 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyAuraVuln(enemy, 0.3, 3.5 * debuffCtrlMult, canSetup, auraSealZoneId);
          }
          break;
        }
        case 'shuangzhu': {
          this.applyDamage(enemy, 110 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyFreeze(enemy, 1.0 * ctrlMult, false, canSetup, auraSealZoneId);
            if (enemy.isFlying) {
              const flyerSlow = 1.5 * debuffCtrlMult * baseCtrlMult * (1 - enemy.ccResist);
              if (flyerSlow > 0) {
                this.applyFrostSlow(enemy, FROST_SEAL_MINOR_SLOW_RATIO, flyerSlow);
                this.syncEnemyDerivedSlow(enemy);
              }
            }
            this.applyBurn(
              enemy,
              'ult',
              3.5,
              hero.id,
              hero.instanceId,
              starBurnMult,
              ultBurnTimingMult,
            );
          }
          break;
        }
        case 'chiwei': {
          this.applyDamage(enemy, 140 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyArmorBreak(enemy, 3.5 * debuffCtrlMult, canSetup && !consumesSetupCombo);
            this.applyBurn(
              enemy,
              'ult',
              3.5,
              hero.id,
              hero.instanceId,
              starBurnMult,
              ultBurnTimingMult,
            );
          }
          break;
        }
        case 'qingsuo': {
          this.applyDamage(enemy, 120 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyAuraVuln(enemy, 0.25, 3.2 * debuffCtrlMult, canSetup);
          }
          break;
        }
        case 'xueya': {
          const isAirOrStealth =
            enemy.isFlying ||
            enemy.stealthActive ||
            enemy.veiledStealthTimer > 0 ||
            enemy.revealedTimer > 0;
          const mult = isAirOrStealth ? 1.3 : 1.0;
          this.applyDamage(enemy, 155 * mult * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            const slowDur = 2.5 * debuffCtrlMult * baseCtrlMult * (1 - enemy.ccResist);
            this.applyUltSlow(enemy, 0.25, slowDur);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'moxiao': {
          const debuffed = enemy.armorBreakTimer > 0 || enemy.vulnTimer > 0;
          const mult = debuffed ? 1.25 : 1.0;
          this.applyDamage(enemy, 145 * mult * ultScale, hero.id, hero.instanceId, 'ult', true);
          if (enemy.hp > 0) {
            this.applyArmorBreak(enemy, 3.5 * debuffCtrlMult, canSetup && !consumesSetupCombo);
          }
          break;
        }
        case 'chigang': {
          const burnBonusMult = canSetup && chigangPreBurningIds?.has(enemy.id) ? 1.25 : 1.0;
          this.applyDamage(enemy, 120 * burnBonusMult * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyBurn(
              enemy,
              'ult',
              4.0,
              hero.id,
              hero.instanceId,
              starBurnMult,
              ultBurnTimingMult,
            );
          }
          break;
        }
        case 'xuanshu': {
          const isPreControlled = canSetup && xuanshuPreControlledIds?.has(enemy.id) === true;
          const ctrlBonusMult = isPreControlled ? 1.35 : 1.0;
          this.applyDamage(
            enemy,
            145 * ctrlBonusMult * ultScale,
            hero.id,
            hero.instanceId,
            'ult',
            isPreControlled,
          );
          if (enemy.hp > 0) {
            const slowDur = 2.5 * ctrlMult * (1 - enemy.ccResist);
            this.applyUltSlow(enemy, 0.35, slowDur);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
      }
      if (shouldTrackDualEcho && this.activeUltTargetBaseDmg > EPS && enemy.hp > 0 && !enemy.leaked) {
        dualEchoEntries.push({ enemy, ultBaseDmg: this.activeUltTargetBaseDmg });
      }
      this.activeUltTargetEnemyId = -1;
      this.activeUltTargetBaseDmg = 0;
      this.activeUltConsumedSetup = false;
    }
    if (shouldTrackDualEcho && evalRes.effectiveHitCount >= 3 && dualEchoEntries.length > 0) {
      this.triggerDualEchoAftershock(hero.id, hero.instanceId, dualEchoEntries);
    }
    } finally {
      this.activeUltShieldShatterMult = prevShieldShatterMult;
      this.activeUltCanSetup = prevUltCanSetup;
      this.activeUltTimingGrade = prevUltTimingGrade;
      this.activeUltConsumedSetup = prevUltConsumedSetup;
      this.activeUltTargetEnemyId = prevUltTargetEnemyId;
      this.activeUltTargetBaseDmg = prevUltTargetBaseDmg;
      if (aggregateEvents) {
        this.suppressDamageEvents = false;
        if (this.suppressedDamageAccum > 0 && this.suppressedDamageFirstEnemyId >= 0) {
          this.events.push({
            type: 'damage',
            tick: this.tick,
            heroId: hero.id,
            enemyId: this.suppressedDamageFirstEnemyId,
            x: cx,
            y: cy,
            amount: this.suppressedDamageAccum,
            source: 'ult',
            color: def.color,
            ...(this.suppressedDamageAnyCrit ? { isCrit: true } : {}),
          });
        }
      }
    }

    // Unified utility discipline across all difficulties: gate shield & 星(4) ally-energy grants on non-early/non-conflict timing (cap +2 shield/cast)
    if (canSetup) {
      this.grantUltTeamUtility(hero.instanceId, true, true);
      if (hero.id === 'luodun' || hero.id === 'bingzhang') {
        this.addUltGateShield(1);
      } else if (hero.id === 'xuanpan') {
        this.addUltGateShield(1);
        this.grantAlliesEnergy(hero.instanceId, 8);
      } else if (hero.id === 'shuangxing') {
        this.grantAlliesEnergy(hero.instanceId, 4);
      } else if (hero.id === 'qingsuo') {
        this.addUltGateShield(1);
        this.grantAlliesEnergy(hero.instanceId, 4);
      } else if (hero.id === 'chigang') {
        this.addUltGateShield(chigangBurningHits >= 3 || chigangHitBurningBoss ? 2 : 1);
      } else if (hero.id === 'xuanshu' && (xuanshuControlledHits >= 3 || xuanshuHitControlledBoss)) {
        this.grantAlliesEnergy(hero.instanceId, 5);
      }
      // 镜湖双渡「镜映连结」：破阵绝机为对岸搭档充能 (+6 能；飞升地脉 +10 能，保留 +4 上限增量防被星4/充能将抵消)
      if (evalRes.grade === 'perfect') {
        const mirrorPartner = this.getMirrorLinkedPartner(hero.slotIndex);
        if (mirrorPartner) {
          const hasMirrorTide = this.hasAscensionMapLeyline('leyline_mirror_tide');
          const mirrorEnergy = hasMirrorTide ? 10 : 6;
          this.grantCappedAllyEnergy(mirrorPartner, mirrorEnergy, hasMirrorTide ? 4 : 0);
        }
        if (
          rBonus.perfectUltEchoBuffSec > 0 &&
          (evalRes.effectiveHitCount >= 4 || evalRes.comboCount > 0)
        ) {
          this.echoReservoirTimer = Math.max(this.echoReservoirTimer, rBonus.perfectUltEchoBuffSec);
        }
      }
    }

    // 连环阵印符、化劲筑垣符与青崖三才镇岳阵: perfect ult grants ally energy / gate shield (respects +2/cast cap)
    if (evalRes.grade === 'perfect') {
      if (rBonus.perfectUltAllyEnergy > 0) {
        this.grantAlliesEnergy(hero.instanceId, rBonus.perfectUltAllyEnergy);
      }
      const perfectShieldGain =
        rBonus.perfectUltShield + (canSetup && this.isTriBalanceLeylineActive() ? 1 : 0);
      if (perfectShieldGain > 0) {
        this.addUltGateShield(perfectShieldGain);
      }
    }

    // Combined hero-specific, timing-grade, 三曜回潮符, 星(6), & mut_overclock_boss self-refund capped for anti-loop safety
    const baseRawRefund = this.computeUltSelfRefund(
      hero.id,
      evalRes.effectiveHitCount,
      evalRes.refundEnergy,
      hero.maxEnergy,
      evalRes.grade,
      xuanshuControlledHits >= 3 || xuanshuHitControlledBoss,
    );
    const crossfireRefundBonus = crossfireRelay ? MUT_CROSSFIRE_REFUND : 0;
    const bossRefundBonus = interruptedBossTelegraph
      ? this.computeBossInterruptRefundBonus(hero.maxEnergy)
      : 0;
    const actualRefund = this.applyPostCastRefund(
      hero,
      baseRawRefund + crossfireRefundBonus + bossRefundBonus,
      effectivePostCastEnergyBase,
      interruptedBossTelegraph,
    );

    // Visual zone spawning (scales with timing grade: 绝机 extends seal, 散阵 shortens seal)
    if (hero.id === 'linyan' || hero.id === 'shuangxing' || hero.id === 'shuangzhu') {
      const baseDur =
        hero.id === 'linyan' ? LINYAN_ULT_ZONE_SEC : hero.id === 'shuangxing' ? 3.2 : 3.0;
      const dur = baseDur * ctrlMult;
      const zoneVuln =
        hero.id === 'linyan' ? LINYAN_ULT_VULN_RATIO : hero.id === 'shuangxing' ? 0.2 : 0;
      const zoneSlow = hero.id === 'linyan' ? LINYAN_ULT_SLOW_RATIO : FROST_SEAL_MINOR_SLOW_RATIO;
      this.zones.push({
        id: auraSealZoneId,
        kind: 'frost_seal',
        heroId: hero.id,
        heroInstanceId: hero.instanceId,
        color: def.color,
        x: cx,
        y: cy,
        angle: 0,
        radius,
        remaining: dur,
        duration: dur,
        aoeDamageMult: ultScale,
        vulnRatio: zoneVuln,
        slowRatio: zoneSlow,
        starBurnMult,
        canSetup,
      });
    } else if (hero.id === 'moyu' || hero.id === 'yexing') {
      const dur = (hero.id === 'moyu' ? 4.0 : 3.5) * evalRes.controlMult;
      this.zones.push({
        id: auraSealZoneId,
        kind: 'shadow_seal',
        heroId: hero.id,
        heroInstanceId: hero.instanceId,
        color: def.color,
        x: cx,
        y: cy,
        angle: 0,
        radius,
        remaining: dur,
        duration: dur,
        aoeDamageMult: ultScale,
        vulnRatio: 0.3,
        starBurnMult,
        canSetup,
      });
    } else {
      this.zones.push({
        id: this.nextZoneId++,
        kind: 'gold_slash_flash',
        heroId: hero.id,
        heroInstanceId: hero.instanceId,
        color: def.color,
        x: cx,
        y: cy,
        angle: targetAngle,
        radius,
        remaining: JINGE_ULT_FLASH_SEC,
        duration: JINGE_ULT_FLASH_SEC,
        aoeDamageMult: ultScale,
        vulnRatio: 0,
        starBurnMult,
      });
    }

    this.events.push({
      type: 'ult_impact',
      tick: this.tick,
      heroId: hero.id,
      x: cx,
      y: cy,
      radius,
      hitCount,
      color: def.color,
      timingGrade: evalRes.grade,
      energyRefund: actualRefund,
      ...(evalRes.ultConflict ? { ultConflict: true } : {}),
    });
    return evalRes.usedResonanceCombo;
  }

  private emitUltCast(hero: HeroInternal, targetX: number, targetY: number, radius: number): void {
    const def = HERO_DEFS[hero.id];
    this.events.push({
      type: 'ult_cast',
      tick: this.tick,
      heroId: hero.id,
      slotIndex: hero.slotIndex,
      x: hero.x,
      y: hero.y,
      targetX,
      targetY,
      radius,
      color: def.color,
      ultName: def.ultName,
    });
  }

  private revealStealthOnHit(enemy: EnemyInternal, durationSec: number): void {
    if (enemy.stealthActive || enemy.veiledStealthTimer > 0) {
      enemy.revealedTimer = Math.max(enemy.revealedTimer, durationSec);
    }
  }

  private applyFreeze(
    enemy: EnemyInternal,
    duration: number,
    ignoreResist = false,
    isUltSetup = false,
    sourceZoneId = 0,
  ): void {
    let eff = ignoreResist ? duration : duration * (1 - enemy.ccResist);
    if (!ignoreResist && this.difficultyDef.repeatFreezeWindowSec > 0 && enemy.repeatFreezeWindowTimer > 0) {
      eff *= 0.5;
    }
    if (eff > 0) {
      enemy.freezeTimer = Math.max(enemy.freezeTimer, eff);
      if (!ignoreResist && this.difficultyDef.repeatFreezeWindowSec > 0) {
        enemy.repeatFreezeWindowTimer = this.difficultyDef.repeatFreezeWindowSec;
      }
      if (isUltSetup) {
        if (sourceZoneId > 0) {
          enemy.ultSetupSourceZoneId = sourceZoneId;
        } else if (eff >= enemy.ultSetupTimer - EPS) {
          enemy.ultSetupSourceZoneId = 0;
        }
        enemy.ultSetupTimer = Math.max(enemy.ultSetupTimer, eff);
      }
      this.breakHornChargeIfActive(enemy);
    }
  }

  private getPerfectUltAftershockRatio(): number {
    const pactRatio =
      this.endlessDualEchoStacks > 0
        ? Math.min(0.8, 0.32 + (this.endlessDualEchoStacks - 1) * 0.24)
        : 0;
    const mutRatio = this.hasWeeklyMutator('mut_aftershock_pulse') ? 0.3 : 0;
    return Math.min(1.0, pactRatio + mutRatio);
  }

  private triggerDualEchoAftershock(
    heroId: HeroId,
    heroInstanceId: number,
    entries: readonly { enemy: EnemyInternal; ultBaseDmg: number }[],
  ): void {
    const echoRatio = this.getPerfectUltAftershockRatio();
    if (echoRatio <= 0) return;
    for (let i = 0; i < entries.length; i++) {
      const { enemy, ultBaseDmg } = entries[i]!;
      if (enemy.hp <= 0 || enemy.leaked || ultBaseDmg <= EPS) continue;
      const dynamicVuln =
        enemy.vulnRatio + (enemy.freezeTimer > 0 ? this.cachedBonuses.frozenExtraVuln : 0);
      const rawEcho = (ultBaseDmg * echoRatio) / (1 + dynamicVuln);
      this.applyDamageDetailed(
        enemy,
        rawEcho,
        heroId,
        heroInstanceId,
        'synergy',
        true,
        false,
        0,
        0,
        0,
        false,
        false,
        1.5,
      );
    }
  }

  private interruptBossTelegraph(
    enemy: EnemyInternal,
    heroId: HeroId,
    casterInstanceId: number,
    grantTeamEnergy: boolean,
  ): void {
    const def = ENEMY_DEFS[enemy.type];
    const baseCd = def.bossSkillInterval ?? 7.0;
    enemy.bossTelegraphTimer = 0;
    enemy.bossSkillTimer = this.hasWeeklyMutator('mut_overclock_boss') ? baseCd * 0.8 : baseCd;
    this.applyFreeze(enemy, BOSS_INTERRUPT_STUN_SEC, true, true);
    if (this.hasWeeklyMutator('mut_overclock_boss')) {
      this.applyAuraVuln(enemy, 0.35, 3.0, true);
    }
    const rBonus = this.cachedRuneBonuses;
    if (rBonus.bossInterruptVulnSec > 0) {
      this.applyAuraVuln(enemy, 0.25, rBonus.bossInterruptVulnSec, true);
    }
    if (grantTeamEnergy && rBonus.bossInterruptTeamEnergy > 0) {
      // Non-caster allies receive the team pulse here; caster's own gain routes through capped applyPostCastRefund (<100)
      for (let i = 0; i < this.slots.length; i++) {
        const h = this.slots[i];
        if (h && h.instanceId !== casterInstanceId) {
          this.addHeroEnergy(h, rBonus.bossInterruptTeamEnergy, true);
        }
      }
    }
    if (grantTeamEnergy && this.endlessBloodForgeStacks > 0) {
      // Gate both baseHp heal and ally energy pulse once per cast (prevents Twin-Boss double-heal) and cap ally pulse
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + this.endlessBloodForgeStacks);
      const teamEnergyGain = Math.min(20, 10 * this.endlessBloodForgeStacks);
      for (let i = 0; i < this.slots.length; i++) {
        const h = this.slots[i];
        if (h && h.instanceId !== casterInstanceId) {
          this.addHeroEnergy(h, teamEnergyGain, true);
        }
      }
    }
    this.events.push({
      type: 'boss_interrupted',
      tick: this.tick,
      enemyId: enemy.id,
      enemyType: enemy.type,
      heroId,
      x: enemy.x,
      y: enemy.y,
      skillName: def.bossSkillName ?? '首领秘技',
    });
  }

  private knockbackEnemy(enemy: EnemyInternal, distance: number): void {
    if (enemy.isFlying || enemy.kbResist >= 1) return;
    const stackIdx = Math.min(enemy.knockbackStacks, KNOCKBACK_DECAY_FACTORS.length - 1);
    const factor = KNOCKBACK_DECAY_FACTORS[stackIdx]! * (1 - enemy.kbResist);
    if (factor <= EPS) return;
    enemy.knockbackStacks = Math.min(KNOCKBACK_DECAY_FACTORS.length - 1, enemy.knockbackStacks + 1);
    enemy.knockbackResistTimer = KNOCKBACK_DECAY_WINDOW_SEC;
    this.breakHornChargeIfActive(enemy);

    // Bound cumulative retreat behind the enemy's high-water mark so repeated 5s-cycle knockbacks
    // cannot shove armored tanks back into the spawn corner out of mid-lane range (anti-stall).
    const retreatFloor = Math.min(
      enemy.progress,
      Math.max(0, enemy.maxProgress - MAX_KNOCKBACK_RETREAT_PX),
    );
    enemy.progress = Math.max(retreatFloor, enemy.progress - distance * factor);
    sampleMapPathInto(this.mapDef.id, enemy.progress, enemy);
    enemy.dangerRatio = this.mapDef.totalLength > 0 ? enemy.progress / this.mapDef.totalLength : 0;
  }

  private breakHornChargeIfActive(enemy: EnemyInternal): void {
    if (enemy.type !== 'horn_charger' || enemy.hasteTimer <= 0) return;
    enemy.hasteTimer = 0;
    enemy.chargeTimer = ENEMY_DEFS.horn_charger.chargeInterval ?? 4.8;
    // Shattering a live charge exposes the charger to 2.5s of 25% vulnerability (non-setup debuff)
    this.applyAuraVuln(enemy, 0.25, 2.5, false);
  }

  private syncEnemyEffectiveArmor(enemy: EnemyInternal): void {
    if (enemy.armorBreakTimer > 0) {
      enemy.effectiveArmor = 0;
    } else if (enemy.basicArmorShredTimer > 0) {
      enemy.effectiveArmor = enemy.armor * (1 - enemy.basicArmorShredRatio);
    } else {
      enemy.effectiveArmor = enemy.armor;
    }
  }

  private applyBasicArmorShred(enemy: EnemyInternal, ratio: number, duration: number): void {
    const effDuration = duration * (1 - enemy.ccResist);
    if (effDuration <= EPS) return;
    if (enemy.basicArmorShredTimer <= 0 || ratio > enemy.basicArmorShredRatio + EPS) {
      enemy.basicArmorShredRatio = ratio;
      enemy.basicArmorShredTimer = effDuration;
    } else if (Math.abs(ratio - enemy.basicArmorShredRatio) <= EPS) {
      enemy.basicArmorShredTimer = Math.max(enemy.basicArmorShredTimer, effDuration);
    }
    this.syncEnemyEffectiveArmor(enemy);
  }

  private applyArmorBreak(
    enemy: EnemyInternal,
    duration: number,
    isUltSetup = false,
    sourceZoneId = 0,
  ): void {
    const effDuration = this.hasWeeklyMutator('mut_status_amplify') ? duration * 1.4 : duration;
    enemy.armorBreakTimer = Math.max(enemy.armorBreakTimer, effDuration);
    if (isUltSetup) {
      if (sourceZoneId > 0) {
        enemy.ultSetupSourceZoneId = sourceZoneId;
      } else if (effDuration >= enemy.ultSetupTimer - EPS) {
        enemy.ultSetupSourceZoneId = 0;
      }
      enemy.ultSetupTimer = Math.max(enemy.ultSetupTimer, effDuration);
    }
    this.syncEnemyEffectiveArmor(enemy);
  }

  private stepOnce(): void {
    if (this.phase === 'victory' || this.phase === 'defeat') return;

    this.tick += 1;
    this.burnExplosionsThisTick = 0;
    if (this.phase !== 'wave') return;

    this.processSpawns();
    this.waveTime += DT;
    if (this.ultResonanceTimer > 0) {
      this.ultResonanceTimer = Math.max(0, this.ultResonanceTimer - DT);
      if (this.ultResonanceTimer <= EPS) {
        this.ultResonanceTimer = 0;
        this.ultResonanceComboUsed = false;
      }
    }
    if (this.normalComboPayoffCooldown > 0) {
      this.normalComboPayoffCooldown = Math.max(0, this.normalComboPayoffCooldown - DT);
      if (this.normalComboPayoffCooldown <= EPS) {
        this.normalComboPayoffCooldown = 0;
      }
    }
    if (this.echoReservoirTimer > 0) {
      this.echoReservoirTimer = Math.max(0, this.echoReservoirTimer - DT);
      if (this.echoReservoirTimer <= EPS) {
        this.echoReservoirTimer = 0;
      }
    }
    if (this.mutCrossfireWindowTimer > 0) {
      this.mutCrossfireWindowTimer = Math.max(0, this.mutCrossfireWindowTimer - DT);
      if (this.mutCrossfireWindowTimer <= EPS) {
        this.mutCrossfireWindowTimer = 0;
        this.mutCrossfireLastHeroId = null;
      }
    }
    if (this.mutCrossfireAsBuffTimer > 0) {
      this.mutCrossfireAsBuffTimer = Math.max(0, this.mutCrossfireAsBuffTimer - DT);
      if (this.mutCrossfireAsBuffTimer <= EPS) {
        this.mutCrossfireAsBuffTimer = 0;
      }
    }

    this.updateTimedZones();
    this.pruneEnemies();

    this.updateEnemies();
    this.pruneEnemies();
    if (this.baseHp <= 0) {
      this.phase = 'defeat';
      this.events.push({
        type: 'game_over',
        tick: this.tick,
        victory: false,
        wave: this.wave,
        baseHp: 0,
      });
      return;
    }

    this.updateAuraZones();

    this.updateProjectiles();
    this.pruneEnemies();

    this.updateHeroes();

    this.checkWaveClear();
  }

  private processSpawns(): void {
    while (
      this.spawnCursor < this.spawnQueue.length &&
      this.spawnQueue[this.spawnCursor]!.spawnTime <= this.waveTime + EPS
    ) {
      const entry = this.spawnQueue[this.spawnCursor]!;
      this.spawnCursor += 1;
      this.spawnEnemy(entry.enemyId, entry.hpScale, 0, false, entry.speedScale);
    }
  }

  private spawnEnemy(
    enemyId: EnemyId,
    hpScale: number,
    initialProgress = 0,
    isSummon = false,
    speedScale = 1,
  ): void {
    if (isSummon && this.enemies.length >= MAX_ACTIVE_ENEMIES) return;
    const def = ENEMY_DEFS[enemyId];
    const totalLen = this.mapDef.totalLength;
    const progress = Math.max(0, Math.min(totalLen - 12, initialProgress));
    const start = sampleMapPath(this.mapDef.id, progress);
    let rawHp =
      this.difficultyDef.enemyHpMult === 1
        ? def.maxHp * hpScale
        : def.maxHp * hpScale * this.difficultyDef.enemyHpMult;
    if (this.hasEndlessAffix('swift_ink')) {
      rawHp *= 0.9;
    }
    if (this.hasWeeklyMutator('mut_choke_mastery')) {
      rawHp *= 1.18;
    }
    if (!def.isBoss && this.hasWeeklyMutator('mut_horde_surge')) {
      rawHp *= 0.9;
    }
    if (this.hasWeeklyMutator('mut_status_amplify')) {
      rawHp *= 1.06;
    }
    if (this.hasWeeklyMutator('mut_ascendant_stars')) {
      rawHp *= 1.1;
    }
    if (this.hasWeeklyMutator('mut_bastion_fervor')) {
      rawHp *= 1.14;
    }
    if (this.hasWeeklyMutator('mut_overcharge_tide')) {
      rawHp *= 1.12;
    }
    if (this.hasWeeklyMutator('mut_ideal_resonance')) {
      rawHp *= 1.12;
    }
    if (this.hasWeeklyMutator('mut_chain_detonation')) {
      rawHp *= 1.08;
    }
    if (this.hasWeeklyMutator('mut_execution_window')) {
      rawHp *= 1.06;
    }
    if (this.hasWeeklyMutator('mut_crossfire_tempo')) {
      rawHp *= 1.14;
    }
    if (this.hasWeeklyMutator('mut_gate_crescendo')) {
      rawHp *= 1.15;
    }
    if (!def.isBoss && this.hasAscensionMapLeyline('leyline_spiral_vortex')) {
      rawHp *= 1.06;
    }
    if (this.endlessMode && this.endlessTerrainResonanceStacks > 0) {
      rawHp *= 1 + 0.1 * this.endlessTerrainResonanceStacks;
    }
    if (this.endlessMode && !def.isBoss && !def.isElite && this.endlessBloodForgeStacks > 0) {
      rawHp *= 1 + 0.12 * this.endlessBloodForgeStacks;
    }
    const maxHp = Math.max(1, Math.round(rawHp));
    let shieldRatio = def.shieldRatio ?? 0;
    if (
      !isSummon &&
      this.difficultyDef.vanguardShieldRatio > 0 &&
      (def.isBoss || def.isElite || VANGUARD_SHIELD_ENEMIES.has(enemyId))
    ) {
      shieldRatio = Math.min(
        this.difficultyDef.vanguardShieldCap,
        shieldRatio + this.difficultyDef.vanguardShieldRatio,
      );
    }
    const hasNativeOrVanguardShield = shieldRatio > 0 && !isSummon;
    if (!isSummon && this.hasEndlessAffix('shield_tide')) {
      shieldRatio = Math.min(0.65, shieldRatio + 0.3);
    }
    if (!isSummon && this.hasWeeklyMutator('mut_iron_vanguard')) {
      shieldRatio = Math.min(0.75, shieldRatio + 0.25);
    }
    if (def.isBoss && this.hasWeeklyMutator('mut_overclock_boss')) {
      shieldRatio = Math.min(0.85, shieldRatio + 0.2);
    }
    const maxShield = shieldRatio > 0 ? Math.round(maxHp * shieldRatio) : 0;
    const preWeeklyArmor =
      this.difficultyDef.enemyArmorBonus > 0
        ? def.armor + this.difficultyDef.enemyArmorBonus
        : def.armor;
    const endlessArmorBonus =
      this.endlessMode && this.endlessFrostShatterStacks > 0
        ? this.endlessFrostShatterStacks * 10
        : 0;
    const leylineArmorBonus = this.hasAscensionMapLeyline('leyline_highland_pierce') ? 4 : 0;
    const baseArmor =
      (this.hasWeeklyMutator('mut_rich_reroll')
        ? preWeeklyArmor < 56
          ? Math.min(56, preWeeklyArmor + 12)
          : preWeeklyArmor
        : preWeeklyArmor) +
      endlessArmorBonus +
      leylineArmorBonus;
    let ccResist = def.ccResist ?? 0;
    if (this.difficultyDef.ccResistFloor > 0) {
      ccResist =
        ccResist > 0
          ? Math.min(MAX_EFFECTIVE_CC_RESIST, ccResist + this.difficultyDef.ccResistExtraForResistant)
          : this.difficultyDef.ccResistFloor;
    }
    let kbResist = def.kbResist ?? 0;
    if (this.hasEndlessAffix('frost_heart')) {
      ccResist = Math.min(MAX_EFFECTIVE_CC_RESIST, ccResist + 0.35);
      kbResist = Math.min(1.0, kbResist + 0.4);
    }
    if (this.hasWeeklyMutator('mut_status_amplify')) {
      ccResist = Math.min(MAX_EFFECTIVE_CC_RESIST, ccResist + 0.15);
    }
    let veiledStealthTimer = 0;
    if (!isSummon && !def.isBoss && this.difficultyDef.veiledStealthSec > 0) {
      if (def.isElite) {
        veiledStealthTimer = this.difficultyDef.veiledStealthSec;
      } else if (VEILED_FIRST_ENEMIES.has(enemyId) && !this.waveVeiledFirstSeen.has(enemyId)) {
        this.waveVeiledFirstSeen.add(enemyId);
        veiledStealthTimer = this.difficultyDef.veiledStealthSec;
      }
    }
    if (
      !isSummon &&
      !def.isBoss &&
      this.hasEndlessAffix('shroud_mist') &&
      (def.isElite || enemyId === 'ward_turtle' || enemyId === 'stone_brute' || VEILED_FIRST_ENEMIES.has(enemyId))
    ) {
      veiledStealthTimer = Math.max(veiledStealthTimer, 3.5);
    }
    const swiftMult = this.hasEndlessAffix('swift_ink') ? 1.22 : 1;
    const weeklySpeedMult =
      (this.hasWeeklyMutator('mut_turbo_energy') ? 1.15 : 1) *
      (this.hasWeeklyMutator('mut_ascendant_stars') ? 1.06 : 1) *
      (this.hasWeeklyMutator('mut_aftershock_pulse') ? 1.08 : 1) *
      (this.hasWeeklyMutator('mut_chain_detonation') ? 1.04 : 1) *
      (this.hasWeeklyMutator('mut_crossfire_tempo') ? 1.05 : 1) *
      (this.hasWeeklyMutator('mut_gate_crescendo') ? 1.06 : 1);
    const leylineSpeedMult =
      this.hasAscensionMapLeyline('leyline_spring_echo') &&
      (!this.isV14SpringEchoRules() || !def.isBoss)
        ? 1.04
        : this.hasAscensionMapLeyline('leyline_mirror_tide')
          ? 1.04
          : 1;
    const totalSpeedMult =
      speedScale * swiftMult * weeklySpeedMult * leylineSpeedMult * this.endlessEnemySpeedMult;
    const enemy: EnemyInternal = {
      id: this.nextEnemyId++,
      type: enemyId,
      x: start.x,
      y: start.y,
      angle: start.angle,
      progress,
      maxProgress: progress,
      dangerRatio: totalLen > 0 ? progress / totalLen : 0,
      hp: maxHp,
      maxHp,
      hpScale,
      shield: maxShield,
      maxShield,
      speed: totalSpeedMult === 1 ? def.speed : def.speed * totalSpeedMult,
      armor: baseArmor,
      effectiveArmor: baseArmor,
      leakDamage:
        !def.isBoss && this.hasWeeklyMutator('mut_bastion_fervor')
          ? def.leakDamage + 1
          : def.leakDamage,
      radius: def.radius,
      isFlying: Boolean(def.isFlying),
      stealthActive: Boolean(def.isStealth),
      veiledStealthTimer,
      revealedTimer: 0,
      isElite: Boolean(def.isElite),
      isBoss: Boolean(def.isBoss),
      isSummon,
      spawnedWithShield: hasNativeOrVanguardShield,
      deathwardReceived: false,
      ccResist,
      kbResist,
      hasteTimer: 0,
      summonTimer: def.summonInterval ? def.summonInterval * 0.65 : 0,
      summonedCount: 0,
      healTimer: def.healInterval ? def.healInterval * 0.65 : 0,
      bannerTimer: def.bannerInterval ? def.bannerInterval * 0.65 : 0,
      chargeTimer: def.chargeInterval ? def.chargeInterval * 0.65 : 0,
      bossSkillTimer: def.bossSkillInterval
        ? def.bossSkillInterval * 0.65 * (this.hasWeeklyMutator('mut_overclock_boss') ? 0.8 : 1)
        : 0,
      bossTelegraphTimer: 0,
      bossSkillPhase: 0,
      basicSlowRatio: 0,
      basicSlowTimer: 0,
      secondarySlowRatio: 0,
      secondarySlowTimer: 0,
      ultSlowRatio: 0,
      ultSlowTimer: 0,
      frostSlowRatio: 0,
      frostSlowTimer: 0,
      slowRatio: 0,
      slowTimer: 0,
      freezeTimer: 0,
      repeatFreezeWindowTimer: 0,
      brittleCooldown: 0,
      knockbackResistTimer: 0,
      knockbackStacks: 0,
      basicBurnDps: 0,
      basicBurnTimer: 0,
      basicBurnHeroId: 'chizhu',
      basicBurnHeroInstanceId: 0,
      secondaryBasicBurnDps: 0,
      secondaryBasicBurnTimer: 0,
      secondaryBasicBurnHeroId: 'chizhu',
      secondaryBasicBurnHeroInstanceId: 0,
      ultBurnDps: 0,
      ultBurnTimer: 0,
      ultBurnTimingScale: 1,
      ultBurnHeroId: 'chizhu',
      ultBurnHeroInstanceId: 0,
      secondaryUltBurnDps: 0,
      secondaryUltBurnTimer: 0,
      secondaryUltBurnTimingScale: 1,
      secondaryUltBurnHeroId: 'chizhu',
      secondaryUltBurnHeroInstanceId: 0,
      burnDps: 0,
      burnTimer: 0,
      burnHeroId: 'chizhu',
      burnHeroInstanceId: 0,
      burnEventAccum: 0,
      burnEventTicks: 0,
      armorBreakTimer: 0,
      basicArmorShredRatio: 0,
      basicArmorShredTimer: 0,
      ultSetupTimer: 0,
      ultSetupSourceZoneId: 0,
      basicVulnRatio: 0,
      basicVulnTimer: 0,
      secondaryVulnRatio: 0,
      secondaryVulnTimer: 0,
      auraVulnRatio: 0,
      auraVulnTimer: 0,
      vulnRatio: 0,
      vulnTimer: 0,
      leaked: false,
    };
    this.enemies.push(enemy);
    this.enemyById.set(enemy.id, enemy);
  }

  private updateTimedZones(): void {
    if (this.zones.length === 0) return;
    const remainingZones: ActiveZoneInternal[] = [];

    for (let i = 0; i < this.zones.length; i++) {
      const zone = this.zones[i]!;
      if (zone.kind === 'frost_seal' || zone.kind === 'shadow_seal') {
        remainingZones.push(zone);
        continue;
      }

      zone.remaining -= DT;
      if (zone.remaining <= EPS) {
        if (zone.kind === 'ult_telegraph_fire') {
          this.detonateFireUlt(zone);
        }
      } else {
        remainingZones.push(zone);
      }
    }

    this.zones = remainingZones;
  }

  private markAuraSetupConsumedForEnemy(enemy: EnemyInternal): void {
    const sourceZoneId = enemy.ultSetupSourceZoneId;
    enemy.ultSetupSourceZoneId = 0;
    for (let z = 0; z < this.zones.length; z++) {
      const zone = this.zones[z]!;
      if (!zone.canSetup) continue;
      if (zone.kind !== 'frost_seal' && zone.kind !== 'shadow_seal') continue;
      if (
        zone.id !== sourceZoneId &&
        distSq(enemy.x, enemy.y, zone.x, zone.y) > zone.radius * zone.radius
      ) {
        continue;
      }
      if (!zone.consumedSetupEnemyIds) {
        zone.consumedSetupEnemyIds = new Set<number>();
      }
      zone.consumedSetupEnemyIds.add(enemy.id);
    }
  }

  private updateAuraZones(): void {
    if (this.zones.length === 0) return;
    const remainingZones: ActiveZoneInternal[] = [];

    for (let i = 0; i < this.zones.length; i++) {
      const zone = this.zones[i]!;
      if (zone.kind !== 'frost_seal' && zone.kind !== 'shadow_seal') {
        remainingZones.push(zone);
        continue;
      }

      const ctrlMult = Math.min(
        MAX_CONTROL_DURATION_MULT,
        this.cachedBonuses.controlDurationMult * this.cachedRuneBonuses.controlDurationMult,
      );
      const rSq = zone.radius * zone.radius;
      for (let j = 0; j < this.enemies.length; j++) {
        const enemy = this.enemies[j]!;
        if (enemy.hp <= 0 || enemy.leaked || enemy.isFlying) continue;
        if (distSq(enemy.x, enemy.y, zone.x, zone.y) <= rSq) {
          this.revealStealthOnHit(enemy, AOE_REVEAL_SEC);
          const auraSetsCombo =
            Boolean(zone.canSetup) && !zone.consumedSetupEnemyIds?.has(enemy.id);
          if (zone.kind === 'frost_seal') {
            const linger = LINYAN_ULT_LINGER_SEC * ctrlMult * (1 - enemy.ccResist);
            if (linger > 0) {
              this.applyFrostSlow(enemy, zone.slowRatio ?? LINYAN_ULT_SLOW_RATIO, linger);
            }
            if (zone.vulnRatio > 0) {
              this.applyAuraVuln(enemy, zone.vulnRatio, LINYAN_ULT_LINGER_SEC * ctrlMult, auraSetsCombo, zone.id);
            } else if (auraSetsCombo) {
              enemy.ultSetupSourceZoneId = zone.id;
              enemy.ultSetupTimer = Math.max(enemy.ultSetupTimer, LINYAN_ULT_LINGER_SEC * ctrlMult);
            }
            this.syncEnemyDerivedSlow(enemy);
          } else {
            if (zone.vulnRatio > 0) {
              this.applyAuraVuln(enemy, zone.vulnRatio, LINYAN_ULT_LINGER_SEC, auraSetsCombo, zone.id);
            }
            if (zone.heroId === 'moyu') {
              this.applyArmorBreak(enemy, LINYAN_ULT_LINGER_SEC, auraSetsCombo, zone.id);
            }
          }
        }
      }

      zone.remaining -= DT;
      if (zone.remaining > EPS) {
        remainingZones.push(zone);
      }
    }

    this.zones = remainingZones;
  }

  private detonateFireUlt(zone: ActiveZoneInternal): void {
    const rSq = zone.radius * zone.radius;
    const effectiveResonanceComboUsed =
      Boolean(zone.resonanceComboUsed) ||
      (!zone.reservedResonanceCombo && Boolean(zone.resonanceActive) && this.ultResonanceComboUsed);
    const evalRes = this.evaluateUltArea(
      zone.heroId,
      zone.x,
      zone.y,
      zone.radius,
      Boolean(zone.resonanceActive),
      effectiveResonanceComboUsed,
      false,
    );
    if (evalRes.grade === 'perfect') this.stats.perfectUlts += 1;
    else if (evalRes.grade === 'early') this.stats.earlyUlts += 1;
    if (
      this.difficultyDef.ultResonanceWindowSec === 0 &&
      evalRes.grade === 'perfect' &&
      (evalRes.effectiveComboCount >= 2 || evalRes.hasBossCombo) &&
      !evalRes.hasBossTelegraph &&
      this.normalComboPayoffCooldown <= EPS
    ) {
      this.normalComboPayoffCooldown = 2.2;
    }
    if (evalRes.usedResonanceCombo && this.ultResonanceTimer > 0) {
      this.ultResonanceComboUsed = true;
    }

    // Unified utility discipline across all difficulties: grant 盾(4)/星(4) utility for chizhu only on non-early/non-conflict detonations
    this.ultGateShieldGainedThisCast = 0;
    const canSetup = evalRes.grade !== 'early' && !evalRes.ultConflict;
    if (canSetup) {
      this.grantUltTeamUtility(zone.heroInstanceId, true, true);
    }

    const starUltMult = this.computeStarUltDamageMult(evalRes);
    const effectiveOverchargeMult = canSetup ? (zone.overchargeMult ?? 1.0) : 1.0;
    const effectivePostCastEnergyBase = canSetup ? zone.postCastEnergyBase : 0;
    if (!canSetup && (zone.postCastEnergyBase ?? 0) > 0) {
      const caster = this.findHeroByInstance(zone.heroInstanceId, zone.heroId);
      if (caster) {
        caster.energy = Math.max(0, caster.energy - zone.postCastEnergyBase!);
      }
    }
    const crossfireRelay = this.consumeCrossfireUltState(zone.heroId, canSetup, evalRes.grade);
    const crossfireUltMult = crossfireRelay
      ? MUT_CROSSFIRE_ULT_DMG_MULT
      : this.hasWeeklyMutator('mut_crossfire_tempo') && !(evalRes.grade === 'perfect' && canSetup)
        ? MUT_CROSSFIRE_NON_RELAY_MULT
        : 1.0;
    const triUltMult =
      evalRes.grade === 'perfect' && canSetup && this.isTriBalanceLeylineActive() ? 1.12 : 1.0;
    const rawDamage =
      CHIZHU_ULT_DAMAGE *
      zone.aoeDamageMult *
      effectiveOverchargeMult *
      starUltMult *
      evalRes.damageMult *
      triUltMult *
      crossfireUltMult;
    let hitCount = 0;

    const consumesSetupCombo =
      (evalRes.effectiveComboCount >= 2 || evalRes.hasBossCombo) && !evalRes.ultConflict;
    const initialEnemyCount = this.enemies.length;
    const prevShieldShatterMult = this.activeUltShieldShatterMult;
    const prevUltCanSetup = this.activeUltCanSetup;
    const prevUltTimingGrade = this.activeUltTimingGrade;
    const prevUltConsumedSetup = this.activeUltConsumedSetup;
    const prevUltTargetEnemyId = this.activeUltTargetEnemyId;
    const prevUltTargetBaseDmg = this.activeUltTargetBaseDmg;
    this.activeUltCanSetup = canSetup;
    this.activeUltTimingGrade = evalRes.grade;
    this.activeUltConsumedSetup = false;
    this.activeUltTargetEnemyId = -1;
    this.activeUltTargetBaseDmg = 0;
    const baseShatterMult = this.computeBaseShieldShatterMult(evalRes);
    this.activeUltShieldShatterMult =
      canSetup && this.endlessUltShatterMin > baseShatterMult
        ? this.endlessUltShatterMin
        : baseShatterMult;
    const aggregateEvents = initialEnemyCount > 48;
    if (aggregateEvents) {
      this.suppressDamageEvents = true;
      this.suppressedDamageAccum = 0;
      this.suppressedDamageFirstEnemyId = -1;
      this.suppressedDamageAnyCrit = false;
    }
    let interruptedBossTelegraph = false;
    const shouldTrackDualEcho =
      this.getPerfectUltAftershockRatio() > 0 && evalRes.grade === 'perfect' && !evalRes.ultConflict;
    const dualEchoEntries: { enemy: EnemyInternal; ultBaseDmg: number }[] = [];
    try {
      for (let i = 0; i < initialEnemyCount; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, zone.x, zone.y) <= rSq) {
          hitCount += 1;
          const hadUltSetupBeforeConsume = enemy.ultSetupTimer > 0;
          if (consumesSetupCombo && hadUltSetupBeforeConsume) {
            enemy.ultSetupTimer = 0;
            this.markAuraSetupConsumedForEnemy(enemy);
          }
          this.activeUltConsumedSetup = consumesSetupCombo && hadUltSetupBeforeConsume;
          this.revealStealthOnHit(enemy, ULT_REVEAL_SEC);
          if (enemy.bossTelegraphTimer > 0) {
            this.interruptBossTelegraph(enemy, zone.heroId, zone.heroInstanceId, !interruptedBossTelegraph);
            interruptedBossTelegraph = true;
          }
          this.activeUltTargetEnemyId = shouldTrackDualEcho ? enemy.id : -1;
          this.activeUltTargetBaseDmg = 0;
          this.applyDamage(enemy, rawDamage, zone.heroId, zone.heroInstanceId, 'ult', false);
          if (shouldTrackDualEcho && this.activeUltTargetBaseDmg > EPS && enemy.hp > 0 && !enemy.leaked) {
            dualEchoEntries.push({ enemy, ultBaseDmg: this.activeUltTargetBaseDmg });
          }
          this.activeUltTargetEnemyId = -1;
          this.activeUltTargetBaseDmg = 0;
          this.activeUltConsumedSetup = false;
          if (enemy.hp > 0) {
            const burnTimingMult =
              this.difficultyDef.ultConflictDamageMult < 1
                ? evalRes.damageMult
                : this.weeklyMutators.length > 0 && evalRes.grade === 'early'
                  ? 0.65
                  : 1.0;
            this.applyBurn(
              enemy,
              'ult',
              CHIZHU_ULT_BURN_SEC,
              zone.heroId,
              zone.heroInstanceId,
              zone.starBurnMult,
              burnTimingMult,
            );
          }
        }
      }
      if (shouldTrackDualEcho && evalRes.effectiveHitCount >= 3 && dualEchoEntries.length > 0) {
        this.triggerDualEchoAftershock(zone.heroId, zone.heroInstanceId, dualEchoEntries);
      }
    } finally {
      this.activeUltShieldShatterMult = prevShieldShatterMult;
      this.activeUltCanSetup = prevUltCanSetup;
      this.activeUltTimingGrade = prevUltTimingGrade;
      this.activeUltConsumedSetup = prevUltConsumedSetup;
      this.activeUltTargetEnemyId = prevUltTargetEnemyId;
      this.activeUltTargetBaseDmg = prevUltTargetBaseDmg;
      if (aggregateEvents) {
        this.suppressDamageEvents = false;
        if (this.suppressedDamageAccum > 0 && this.suppressedDamageFirstEnemyId >= 0) {
          this.events.push({
            type: 'damage',
            tick: this.tick,
            heroId: zone.heroId,
            enemyId: this.suppressedDamageFirstEnemyId,
            x: zone.x,
            y: zone.y,
            amount: this.suppressedDamageAccum,
            source: 'ult',
            color: zone.color,
            ...(this.suppressedDamageAnyCrit ? { isCrit: true } : {}),
          });
        }
      }
    }

    // 连环阵印符、化劲筑垣符、余韵蓄灵符与青崖三才镇岳阵 for delayed fire ult perfect timing
    if (canSetup && evalRes.grade === 'perfect') {
      if (this.mapDef.id === 'mirror_crossing') {
        const caster = this.findHeroByInstance(zone.heroInstanceId, zone.heroId);
        const mirrorPartner = caster ? this.getMirrorLinkedPartner(caster.slotIndex) : null;
        if (mirrorPartner) {
          const hasMirrorTide = this.hasAscensionMapLeyline('leyline_mirror_tide');
          const mirrorEnergy = hasMirrorTide ? 10 : 6;
          this.grantCappedAllyEnergy(mirrorPartner, mirrorEnergy, hasMirrorTide ? 4 : 0);
        }
      }
      if (
        this.cachedRuneBonuses.perfectUltEchoBuffSec > 0 &&
        (evalRes.effectiveHitCount >= 4 || evalRes.comboCount > 0)
      ) {
        this.echoReservoirTimer = Math.max(
          this.echoReservoirTimer,
          this.cachedRuneBonuses.perfectUltEchoBuffSec,
        );
      }
    }
    if (evalRes.grade === 'perfect') {
      if (this.cachedRuneBonuses.perfectUltAllyEnergy > 0) {
        this.grantAlliesEnergy(zone.heroInstanceId, this.cachedRuneBonuses.perfectUltAllyEnergy);
      }
      const perfectShieldGain =
        this.cachedRuneBonuses.perfectUltShield +
        (canSetup && this.isTriBalanceLeylineActive() ? 1 : 0);
      if (perfectShieldGain > 0) {
        this.addUltGateShield(perfectShieldGain);
      }
    }

    // Timing grade, 三曜回潮符, 星(6), & mut_overclock_boss synergy refund for delayed fire ult (capped)
    const baseRawRefund = this.computeUltSelfRefund(
      zone.heroId,
      evalRes.effectiveHitCount,
      evalRes.refundEnergy,
      HERO_DEFS[zone.heroId].maxEnergy,
      evalRes.grade,
    );
    const crossfireRefundBonus = crossfireRelay ? MUT_CROSSFIRE_REFUND : 0;
    const bossRefundBonus = interruptedBossTelegraph
      ? this.computeBossInterruptRefundBonus(HERO_DEFS[zone.heroId].maxEnergy)
      : 0;
    const totalRawRefund = baseRawRefund + crossfireRefundBonus + bossRefundBonus;
    let actualRefund = 0;
    if (totalRawRefund > 0) {
      const caster = this.findHeroByInstance(zone.heroInstanceId, zone.heroId);
      if (caster) {
        actualRefund = this.applyPostCastRefund(
          caster,
          totalRawRefund,
          effectivePostCastEnergyBase,
          interruptedBossTelegraph,
        );
      }
    }

    this.events.push({
      type: 'ult_impact',
      tick: this.tick,
      heroId: zone.heroId,
      x: zone.x,
      y: zone.y,
      radius: zone.radius,
      hitCount,
      color: zone.color,
      timingGrade: evalRes.grade,
      energyRefund: actualRefund,
      ...(evalRes.ultConflict ? { ultConflict: true } : {}),
    });
  }

  private updateEnemies(): void {
    const initialCount = this.enemies.length;
    // Endless Affix: 医煞共生 (lotus_symbiosis) — every 6s if any lotus_mender or Boss is alive, heal all living foes (+5% / Boss +2%)
    if (this.endlessSymbiosisTimer > 0) {
      this.endlessSymbiosisTimer -= DT;
      if (this.endlessSymbiosisTimer <= EPS) {
        this.endlessSymbiosisTimer = 6.0;
        let hasAnchor = false;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i]!;
          if (e.hp > 0 && !e.leaked && (e.type === 'lotus_mender' || e.isBoss)) {
            hasAnchor = true;
            break;
          }
        }
        if (hasAnchor) {
          for (let i = 0; i < this.enemies.length; i++) {
            const ally = this.enemies[i]!;
            if (ally.hp <= 0 || ally.leaked) continue;
            const ratio = ally.isBoss ? 0.02 : 0.05;
            ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * ratio);
          }
        }
      }
    }

    // Endless Affix: 战幡齐鸣 (banner_vanguard) — every 7s grant unmarked non-summon foes 1.8s haste (+35%) & +8% shield (cap 65%)
    if (this.endlessRallyTimer > 0) {
      this.endlessRallyTimer -= DT;
      if (this.endlessRallyTimer <= EPS) {
        this.endlessRallyTimer = 7.0;
        for (let i = 0; i < this.enemies.length; i++) {
          const ally = this.enemies[i]!;
          if (ally.hp <= 0 || ally.leaked || ally.isSummon) continue;
          const isStatusMarked =
            ally.burnTimer > 0 ||
            ally.freezeTimer > 0 ||
            ally.vulnTimer > 0 ||
            ally.armorBreakTimer > 0 ||
            ally.basicArmorShredTimer > 0;
          if (isStatusMarked) continue;
          ally.hasteTimer = Math.max(ally.hasteTimer, 1.8);
          const shieldCap = Math.round(ally.maxHp * 0.65);
          const gain = Math.round(ally.maxHp * 0.08);
          if (gain > 0 && ally.shield < shieldCap) {
            ally.shield = Math.min(shieldCap, ally.shield + gain);
            ally.maxShield = Math.max(ally.maxShield, ally.shield);
          }
        }
      }
    }

    // Weekly Mutator: 绝机震波 (mut_aftershock_pulse) — every 8s grant non-summon foes +10% shield (cap 25%)
    if (this.mutAftershockShieldTimer > 0) {
      this.mutAftershockShieldTimer -= DT;
      if (this.mutAftershockShieldTimer <= EPS) {
        this.mutAftershockShieldTimer = 8.0;
        for (let i = 0; i < this.enemies.length; i++) {
          const ally = this.enemies[i]!;
          if (ally.hp <= 0 || ally.leaked || ally.isSummon) continue;
          const shieldCap = Math.round(ally.maxHp * 0.25);
          const gain = Math.round(ally.maxHp * 0.1);
          if (gain > 0 && ally.shield < shieldCap) {
            ally.shield = Math.min(shieldCap, ally.shield + gain);
            ally.maxShield = Math.max(ally.maxShield, ally.shield);
          }
        }
      }
    }

    const capBurnEvents = initialCount > 48;
    let burnEventsEmitted = 0;
    for (let i = 0; i < initialCount; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;

      if (enemy.burnTimer > 0) {
        const tickBurnHeroId = enemy.burnHeroId;
        const tickBurnHeroInstanceId = enemy.burnHeroInstanceId;
        const tickDur = Math.min(DT, enemy.burnTimer);
        let burnRaw =
          enemy.burnDps *
          tickDur *
          this.cachedBonuses.burnDamageMult *
          this.cachedRuneBonuses.burnDamageMult;
        if (this.hasWeeklyMutator('mut_status_amplify')) {
          burnRaw *= 1.25;
        }
        if (this.cachedBonuses.burnMaxHpDpsRatio > 0) {
          const effectiveScale = enemy.isBoss
            ? Math.max(enemy.hpScale, enemy.maxHp / 250)
            : enemy.hpScale;
          const searingCapDps =
            BURN_MAX_HP_BASE_CAP_DPS * Math.max(1, Math.pow(effectiveScale, 0.72) * 0.45);
          const searingDps = Math.min(
            searingCapDps,
            enemy.maxHp * this.cachedBonuses.burnMaxHpDpsRatio,
          );
          burnRaw += searingDps * tickDur;
        }
        const burnShieldMult =
          enemy.ultSetupTimer > 0 && this.cachedBonuses.burnMaxHpDpsRatio > 0
            ? this.cachedBonuses.burnArmorIgnore > 0
              ? 1.75
              : 1.45
            : 1.0;
        const result = this.applyDamageCore(
          enemy,
          burnRaw,
          tickBurnHeroId,
          tickBurnHeroInstanceId,
          false,
          this.cachedBonuses.burnArmorIgnore,
          false,
          0,
          0,
          false,
          false,
          false,
          burnShieldMult,
        );
        enemy.burnEventAccum += result.finalDamage;
        enemy.burnEventTicks += 1;

        if (enemy.ultBurnTimer > 0) {
          enemy.ultBurnTimer = Math.max(0, enemy.ultBurnTimer - DT);
          if (enemy.ultBurnTimer <= EPS) {
            enemy.ultBurnTimer = 0;
            enemy.ultBurnDps = 0;
            enemy.ultBurnTimingScale = 1;
          }
        }
        if (enemy.secondaryUltBurnTimer > 0) {
          enemy.secondaryUltBurnTimer = Math.max(0, enemy.secondaryUltBurnTimer - DT);
          if (enemy.secondaryUltBurnTimer <= EPS) {
            enemy.secondaryUltBurnTimer = 0;
            enemy.secondaryUltBurnDps = 0;
            enemy.secondaryUltBurnTimingScale = 1;
          }
        }
        if (enemy.ultBurnTimer <= 0 && enemy.secondaryUltBurnTimer > 0) {
          enemy.ultBurnDps = enemy.secondaryUltBurnDps;
          enemy.ultBurnTimer = enemy.secondaryUltBurnTimer;
          enemy.ultBurnTimingScale = enemy.secondaryUltBurnTimingScale;
          enemy.ultBurnHeroId = enemy.secondaryUltBurnHeroId;
          enemy.ultBurnHeroInstanceId = enemy.secondaryUltBurnHeroInstanceId;
          enemy.secondaryUltBurnDps = 0;
          enemy.secondaryUltBurnTimer = 0;
          enemy.secondaryUltBurnTimingScale = 1;
        }
        if (enemy.basicBurnTimer > 0) {
          enemy.basicBurnTimer = Math.max(0, enemy.basicBurnTimer - DT);
          if (enemy.basicBurnTimer <= EPS) {
            enemy.basicBurnTimer = 0;
            enemy.basicBurnDps = 0;
          }
        }
        if (enemy.secondaryBasicBurnTimer > 0) {
          enemy.secondaryBasicBurnTimer = Math.max(0, enemy.secondaryBasicBurnTimer - DT);
          if (enemy.secondaryBasicBurnTimer <= EPS) {
            enemy.secondaryBasicBurnTimer = 0;
            enemy.secondaryBasicBurnDps = 0;
          }
        }
        if (enemy.basicBurnTimer <= 0 && enemy.secondaryBasicBurnTimer > 0) {
          enemy.basicBurnDps = enemy.secondaryBasicBurnDps;
          enemy.basicBurnTimer = enemy.secondaryBasicBurnTimer;
          enemy.basicBurnHeroId = enemy.secondaryBasicBurnHeroId;
          enemy.basicBurnHeroInstanceId = enemy.secondaryBasicBurnHeroInstanceId;
          enemy.secondaryBasicBurnDps = 0;
          enemy.secondaryBasicBurnTimer = 0;
        }
        this.syncEnemyDerivedBurn(enemy);

        const diedFromBurn = result.killed;
        const shouldFlush =
          diedFromBurn || enemy.burnTimer === 0 || enemy.burnEventTicks >= BURN_EVENT_INTERVAL_TICKS;
        if (shouldFlush && enemy.burnEventAccum > 0) {
          if (!capBurnEvents || burnEventsEmitted < 4) {
            burnEventsEmitted += 1;
            this.events.push({
              type: 'damage',
              tick: this.tick,
              heroId: tickBurnHeroId,
              enemyId: enemy.id,
              x: enemy.x,
              y: enemy.y,
              amount: enemy.burnEventAccum,
              source: 'burn',
              color: HERO_DEFS[tickBurnHeroId].color,
            });
          }
          enemy.burnEventAccum = 0;
          enemy.burnEventTicks = 0;
        }
        if (diedFromBurn) {
          this.onEnemyKilled(enemy, tickBurnHeroId, tickBurnHeroInstanceId, true, true);
          continue;
        }
      }

      if (enemy.freezeTimer <= 0) {
        const hasteBonus = enemy.hasteTimer > 0 ? EMBER_HASTE_BONUS : 0;
        const eliteRageBonus = enemy.isElite && enemy.hp < enemy.maxHp * 0.5 ? 0.25 : 0;
        const unshieldedGateRush =
          this.gateShield === 0 &&
          enemy.dangerRatio >= NEAR_GATE_DANGER_RATIO &&
          this.hasAscensionMapLeyline('leyline_tri_balance')
            ? 0.12
            : 0;
        const bridgeRapidBonus =
          this.mapDef.id === 'mirror_crossing' &&
          (this.puzzleId === undefined || this.puzzleEnableBridgeRapids) &&
          ((enemy.dangerRatio >= 0.18 && enemy.dangerRatio <= 0.28) ||
            (enemy.dangerRatio >= 0.68 && enemy.dangerRatio <= 0.78))
            ? 0.28
            : 0;
        const effectiveSpeed =
          enemy.speed *
          (1 + hasteBonus + eliteRageBonus + unshieldedGateRush + bridgeRapidBonus) *
          (1 - enemy.slowRatio);
        enemy.progress += effectiveSpeed * DT;
        if (enemy.progress > enemy.maxProgress) {
          enemy.maxProgress = enemy.progress;
        }
        const totalLen = this.mapDef.totalLength;
        if (enemy.progress >= totalLen) {
          const exit = sampleMapPath(this.mapDef.id, totalLen);
          enemy.x = exit.x;
          enemy.y = exit.y;
          enemy.angle = exit.angle;
          enemy.progress = totalLen;
          enemy.dangerRatio = 1;
          enemy.leaked = true;

          let incomingLeak = enemy.leakDamage;
          // Bosses pierce 盾(6) half-leak reduction; seal-breaker Final Bosses (leakDamage >= maxBaseHp) shatter all gateShield
          // so Wave 30 MUST be won by killing the Boss rather than shield-tanking a 98%-HP leak.
          if (this.cachedBonuses.halveLeakDamage && !enemy.isBoss) {
            const totalHalf = incomingLeak + this.leakHalfCarry;
            incomingLeak = Math.floor(totalHalf / 2);
            this.leakHalfCarry = totalHalf % 2;
          }
          const isSealBreakerBoss = enemy.isBoss && enemy.leakDamage >= this.difficultyDef.baseHp;
          const maxShieldAbsorb = isSealBreakerBoss
            ? 0
            : enemy.isBoss
              ? Math.min(3, this.gateShield)
              : this.gateShield;
          const absorbed = Math.min(maxShieldAbsorb, incomingLeak);
          if (isSealBreakerBoss) {
            this.gateShield = 0;
          } else {
            this.gateShield -= absorbed;
          }
          const hpLoss = incomingLeak - absorbed;
          this.baseHp = Math.max(0, this.baseHp - hpLoss);
          this.stats.enemiesLeaked += 1;

          this.events.push({
            type: 'enemy_leaked',
            tick: this.tick,
            enemyId: enemy.id,
            enemyType: enemy.type,
            x: exit.x,
            y: exit.y,
            damage: hpLoss,
            remainingHp: this.baseHp,
            remainingShield: this.gateShield,
          });
          continue;
        } else {
          sampleMapPathInto(this.mapDef.id, enemy.progress, enemy);
          enemy.dangerRatio = totalLen > 0 ? enemy.progress / totalLen : 0;
          // 镜湖双渡固有地形「双渡急澜」：非召唤敌初过中心双渡桥(>=20%路程)凝结 +14% 最大生命墨盾
          if (
            !enemy.isSummon &&
            !enemy.bridgeShieldApplied &&
            enemy.dangerRatio >= 0.2 &&
            this.mapDef.id === 'mirror_crossing' &&
            (this.puzzleId === undefined || this.puzzleEnableBridgeRapids)
          ) {
            enemy.bridgeShieldApplied = true;
            // Calibrate Map #5 bridge shield on campaign/endless Tier-3 abyss_seal (0.08 vs 0.14 on normal/ink/puzzles)
            const bridgeShieldRatio =
              this.puzzleId === undefined && this.difficultyDef.id === 'abyss_seal' ? 0.08 : 0.14;
            const bridgeShieldGain = Math.round(enemy.maxHp * bridgeShieldRatio);
            const shieldCap = Math.round(enemy.maxHp * 0.65);
            if (bridgeShieldGain > 0 && enemy.shield < shieldCap) {
              enemy.shield = Math.min(shieldCap, enemy.shield + bridgeShieldGain);
              enemy.maxShield = Math.max(enemy.maxShield, enemy.shield);
            }
          }
        }
      }

      if (enemy.freezeTimer > 0) {
        enemy.freezeTimer = Math.max(0, enemy.freezeTimer - DT);
        if (enemy.freezeTimer <= EPS) enemy.freezeTimer = 0;
      }
      if (enemy.repeatFreezeWindowTimer > 0) {
        enemy.repeatFreezeWindowTimer = Math.max(0, enemy.repeatFreezeWindowTimer - DT);
        if (enemy.repeatFreezeWindowTimer <= EPS) enemy.repeatFreezeWindowTimer = 0;
      }
      if (enemy.brittleCooldown > 0) {
        enemy.brittleCooldown = Math.max(0, enemy.brittleCooldown - DT);
        if (enemy.brittleCooldown <= EPS) enemy.brittleCooldown = 0;
      }
      if (enemy.knockbackResistTimer > 0) {
        enemy.knockbackResistTimer = Math.max(0, enemy.knockbackResistTimer - DT);
        if (enemy.knockbackResistTimer <= EPS) {
          enemy.knockbackResistTimer = 0;
          enemy.knockbackStacks = 0;
        }
      }
      if (enemy.basicSlowTimer > 0) {
        enemy.basicSlowTimer = Math.max(0, enemy.basicSlowTimer - DT);
        if (enemy.basicSlowTimer <= EPS) {
          enemy.basicSlowTimer = 0;
          enemy.basicSlowRatio = 0;
        }
      }
      if (enemy.secondarySlowTimer > 0) {
        enemy.secondarySlowTimer = Math.max(0, enemy.secondarySlowTimer - DT);
        if (enemy.secondarySlowTimer <= EPS) {
          enemy.secondarySlowTimer = 0;
          enemy.secondarySlowRatio = 0;
        }
      }
      if (enemy.basicSlowTimer <= 0 && enemy.secondarySlowTimer > 0) {
        enemy.basicSlowRatio = enemy.secondarySlowRatio;
        enemy.basicSlowTimer = enemy.secondarySlowTimer;
        enemy.secondarySlowRatio = 0;
        enemy.secondarySlowTimer = 0;
      }
      if (enemy.ultSlowTimer > 0) {
        enemy.ultSlowTimer = Math.max(0, enemy.ultSlowTimer - DT);
        if (enemy.ultSlowTimer <= EPS) {
          enemy.ultSlowTimer = 0;
          enemy.ultSlowRatio = 0;
        }
      }
      if (enemy.frostSlowTimer > 0) {
        enemy.frostSlowTimer = Math.max(0, enemy.frostSlowTimer - DT);
        if (enemy.frostSlowTimer <= EPS) {
          enemy.frostSlowTimer = 0;
          enemy.frostSlowRatio = 0;
        }
      }
      if (enemy.armorBreakTimer > 0) {
        enemy.armorBreakTimer = Math.max(0, enemy.armorBreakTimer - DT);
        if (enemy.armorBreakTimer <= EPS) enemy.armorBreakTimer = 0;
      }
      if (enemy.basicArmorShredTimer > 0) {
        enemy.basicArmorShredTimer = Math.max(0, enemy.basicArmorShredTimer - DT);
        if (enemy.basicArmorShredTimer <= EPS) {
          enemy.basicArmorShredTimer = 0;
          enemy.basicArmorShredRatio = 0;
        }
      }
      if (enemy.ultSetupTimer > 0) {
        enemy.ultSetupTimer = Math.max(0, enemy.ultSetupTimer - DT);
        if (enemy.ultSetupTimer <= EPS) {
          enemy.ultSetupTimer = 0;
          enemy.ultSetupSourceZoneId = 0;
        }
      }
      if (enemy.basicVulnTimer > 0) {
        enemy.basicVulnTimer = Math.max(0, enemy.basicVulnTimer - DT);
        if (enemy.basicVulnTimer <= EPS) {
          enemy.basicVulnTimer = 0;
          enemy.basicVulnRatio = 0;
        }
      }
      if (enemy.secondaryVulnTimer > 0) {
        enemy.secondaryVulnTimer = Math.max(0, enemy.secondaryVulnTimer - DT);
        if (enemy.secondaryVulnTimer <= EPS) {
          enemy.secondaryVulnTimer = 0;
          enemy.secondaryVulnRatio = 0;
        }
      }
      if (enemy.basicVulnTimer <= 0 && enemy.secondaryVulnTimer > 0) {
        enemy.basicVulnRatio = enemy.secondaryVulnRatio;
        enemy.basicVulnTimer = enemy.secondaryVulnTimer;
        enemy.secondaryVulnRatio = 0;
        enemy.secondaryVulnTimer = 0;
      }
      if (enemy.auraVulnTimer > 0) {
        enemy.auraVulnTimer = Math.max(0, enemy.auraVulnTimer - DT);
        if (enemy.auraVulnTimer <= EPS) {
          enemy.auraVulnTimer = 0;
          enemy.auraVulnRatio = 0;
        }
      }

      if (enemy.veiledStealthTimer > 0) {
        enemy.veiledStealthTimer = Math.max(0, enemy.veiledStealthTimer - DT);
        if (enemy.veiledStealthTimer <= EPS) enemy.veiledStealthTimer = 0;
      }
      if (enemy.revealedTimer > 0) {
        enemy.revealedTimer = Math.max(0, enemy.revealedTimer - DT);
        if (enemy.revealedTimer <= EPS) enemy.revealedTimer = 0;
      }
      if (enemy.hasteTimer > 0) {
        enemy.hasteTimer = Math.max(0, enemy.hasteTimer - DT);
        if (enemy.hasteTimer <= EPS) enemy.hasteTimer = 0;
      }

      // Archetype periodic abilities (paused while frozen)
      if (enemy.freezeTimer <= 0) {
        const def = ENEMY_DEFS[enemy.type];
        if (
          def.summonInterval &&
          def.summonCount &&
          def.maxSummons &&
          enemy.summonedCount < def.maxSummons
        ) {
          enemy.summonTimer -= DT;
          if (enemy.summonTimer <= EPS) {
            enemy.summonTimer = def.summonInterval;
            const remaining = Math.min(def.summonCount, def.maxSummons - enemy.summonedCount);
            for (let s = 0; s < remaining; s++) {
              this.spawnEnemy(
                'ink_runner',
                enemy.hpScale * 0.45,
                Math.max(0, enemy.progress - 18 - s * 14),
                true,
              );
              enemy.summonedCount += 1;
            }
          }
        }

        if (def.healInterval && def.healRadius && def.healRatio) {
          enemy.healTimer -= DT;
          if (enemy.healTimer <= EPS) {
            enemy.healTimer = def.healInterval;
            this.performEnemyHeal(enemy, def.healRadius, def.healRatio, 5);
          }
        }

        if (def.bannerInterval && def.bannerRadius && def.bannerShieldRatio) {
          enemy.bannerTimer -= DT;
          if (enemy.bannerTimer <= EPS) {
            enemy.bannerTimer = def.bannerInterval;
            this.performBannerPulse(
              enemy,
              def.bannerRadius,
              def.bannerShieldRatio,
              def.bannerHasteSec ?? 1.4,
              4,
            );
          }
        }

        if (def.chargeInterval && def.chargeDuration && enemy.hasteTimer <= 0) {
          enemy.chargeTimer -= DT;
          if (enemy.chargeTimer <= EPS) {
            enemy.chargeTimer = def.chargeInterval;
            enemy.hasteTimer = Math.max(enemy.hasteTimer, def.chargeDuration);
          }
        }

        if (enemy.isBoss && def.bossSkillInterval) {
          if (enemy.bossTelegraphTimer > 0) {
            enemy.bossTelegraphTimer -= DT;
            if (enemy.bossTelegraphTimer <= EPS) {
              enemy.bossTelegraphTimer = 0;
              enemy.bossSkillTimer = this.hasWeeklyMutator('mut_overclock_boss')
                ? def.bossSkillInterval * 0.8
                : def.bossSkillInterval;
              this.executeBossSkill(enemy);
            }
          } else {
            enemy.bossSkillTimer -= DT;
            if (enemy.bossSkillTimer <= EPS) {
              const baseTelegraph =
                this.difficultyDef.bossTelegraphMult === 1
                  ? BOSS_TELEGRAPH_SEC
                  : BOSS_TELEGRAPH_SEC * this.difficultyDef.bossTelegraphMult;
              enemy.bossTelegraphTimer = this.hasEndlessAffix('resonance_flux')
                ? baseTelegraph * 0.85
                : baseTelegraph;
            }
          }
        }
      }

      this.syncEnemyEffectiveArmor(enemy);
      this.syncEnemyDerivedSlow(enemy);
      this.syncEnemyDerivedVuln(enemy);
    }
  }

  private performEnemyHeal(
    caster: EnemyInternal,
    radius: number,
    ratio: number,
    maxTargets: number,
    grantShieldRatio = 0,
  ): void {
    const rSq = radius * radius;
    let healed = 0;
    for (let i = 0; i < this.enemies.length && healed < maxTargets; i++) {
      const ally = this.enemies[i]!;
      if (ally.hp <= 0 || ally.leaked) continue;
      // Regular healers cannot heal themselves or other healers (prevents immortal healer loops)
      if (!caster.isBoss && (ally.id === caster.id || ally.type === 'lotus_mender')) continue;
      if (distSq(caster.x, caster.y, ally.x, ally.y) > rSq) continue;
      if (ally.hp < ally.maxHp || grantShieldRatio > 0) {
        const effRatio = ally.isBoss ? Math.min(0.03, ratio) : ratio;
        ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * effRatio);
        if (grantShieldRatio > 0 && !ally.isBoss) {
          const addSh = Math.round(ally.maxHp * grantShieldRatio);
          ally.shield = Math.min(Math.max(ally.maxShield, addSh), ally.shield + addSh);
          ally.maxShield = Math.max(ally.maxShield, ally.shield);
        }
        healed += 1;
      }
    }
  }

  private performBannerPulse(
    caster: EnemyInternal,
    radius: number,
    shieldRatio: number,
    hasteSec: number,
    maxTargets: number,
  ): void {
    const rSq = radius * radius;
    let buffed = 0;
    for (let i = 0; i < this.enemies.length && buffed < maxTargets; i++) {
      const ally = this.enemies[i]!;
      if (ally.hp <= 0 || ally.leaked) continue;
      // Never buff self, other banner spirits, or Bosses (prevents infinite banner loops & Boss shield bloat)
      if (ally.id === caster.id || ally.type === 'banner_spirit' || ally.isBoss) continue;
      if (distSq(caster.x, caster.y, ally.x, ally.y) > rSq) continue;
      const addSh = Math.round(ally.maxHp * shieldRatio);
      const maxShieldCap = Math.max(ally.maxShield, Math.round(ally.maxHp * 0.3));
      ally.shield = Math.min(maxShieldCap, ally.shield + addSh);
      ally.maxShield = Math.max(ally.maxShield, ally.shield);
      ally.hasteTimer = Math.max(ally.hasteTimer, hasteSec);
      buffed += 1;
    }
  }

  private executeBossSkill(boss: EnemyInternal): void {
    const def = ENEMY_DEFS[boss.type];
    const skillName = def.bossSkillName ?? '首领秘技';
    switch (boss.type) {
      case 'boss_w5_rocklord': {
        const addShield = Math.round(boss.maxHp * 0.2);
        boss.shield = Math.max(boss.shield, Math.min(Math.round(boss.maxHp * 0.4), boss.shield + addShield));
        boss.maxShield = Math.max(boss.maxShield, boss.shield);
        boss.basicSlowTimer = 0;
        boss.basicSlowRatio = 0;
        boss.secondarySlowTimer = 0;
        boss.secondarySlowRatio = 0;
        boss.ultSlowTimer = 0;
        boss.ultSlowRatio = 0;
        boss.frostSlowTimer = 0;
        boss.frostSlowRatio = 0;
        this.syncEnemyDerivedSlow(boss);
        break;
      }
      case 'boss_w10_mistqueen': {
        boss.stealthActive = true;
        boss.revealedTimer = 0;
        const summonScale = Math.max(boss.hpScale, this.currentWaveRegularHpScale) * 0.55;
        for (let s = 0; s < 4; s++) {
          this.spawnEnemy('ink_runner', summonScale, Math.max(0, boss.progress - 16 - s * 14), true);
        }
        break;
      }
      case 'boss_w15_frostgale': {
        const totalLen = this.mapDef.totalLength;
        boss.progress = Math.max(boss.progress, Math.min(totalLen - 24, boss.progress + 90));
        sampleMapPathInto(this.mapDef.id, boss.progress, boss);
        boss.dangerRatio = totalLen > 0 ? boss.progress / totalLen : 0;
        break;
      }
      case 'boss_w20_healer_king': {
        this.performEnemyHeal(boss, 180, 0.22, 8, 0.2);
        break;
      }
      case 'boss_w25_ember_titan': {
        const deployed = this.slots
          .filter((h): h is HeroInternal => h !== null)
          .sort((a, b) => b.energy - a.energy || a.slotIndex - b.slotIndex);
        for (let i = 0; i < Math.min(2, deployed.length); i++) {
          deployed[i]!.energy = Math.max(0, deployed[i]!.energy - 15);
        }
        const emberScale = Math.max(boss.hpScale, this.currentWaveRegularHpScale) * 0.55;
        for (let s = 0; s < 2; s++) {
          this.spawnEnemy('ember_mite', emberScale, Math.max(0, boss.progress - 18 - s * 16), true);
        }
        break;
      }
      case 'boss_w30_ink_sovereign': {
        const phase = boss.bossSkillPhase % 3;
        boss.bossSkillPhase += 1;
        if (phase === 0) {
          const addShield = Math.round(boss.maxHp * 0.18);
          boss.shield = Math.max(boss.shield, Math.min(Math.round(boss.maxHp * 0.45), boss.shield + addShield));
          boss.maxShield = Math.max(boss.maxShield, boss.shield);
        } else if (phase === 1) {
          const runnerScale = Math.max(boss.hpScale, this.currentWaveRegularHpScale) * 0.6;
          for (let s = 0; s < 3; s++) {
            this.spawnEnemy('ink_runner', runnerScale, Math.max(0, boss.progress - 18 - s * 14), true);
          }
        } else {
          const totalLen = this.mapDef.totalLength;
          boss.progress = Math.max(boss.progress, Math.min(totalLen - 24, boss.progress + 70));
          sampleMapPathInto(this.mapDef.id, boss.progress, boss);
          boss.dangerRatio = totalLen > 0 ? boss.progress / totalLen : 0;
        }
        break;
      }
      default:
        break;
    }

    // Ascension Boss Gate Shock (首领威压): uninterrupted boss skills shatter gate shields;
    // if gateShield < shock, remaining shield shatters AND spills 1 direct baseHp crack (prevents 1-shield face-tanking).
    let gateShieldShock = 0;
    let gateHpShock = 0;
    if (this.difficultyDef.bossSkillGateShock > 0) {
      const shock = this.difficultyDef.bossSkillGateShock;
      if (this.gateShield >= shock) {
        this.gateShield -= shock;
        gateShieldShock = shock;
      } else {
        gateShieldShock = this.gateShield;
        this.gateShield = 0;
        if (this.baseHp > 0) {
          this.baseHp = Math.max(0, this.baseHp - 1);
          gateHpShock = 1;
        }
      }
    }

    if (this.difficultyDef.bossSkillVeilSec > 0) {
      const rSq = BOSS_VEIL_RADIUS * BOSS_VEIL_RADIUS;
      for (let i = 0; i < this.enemies.length; i++) {
        const ally = this.enemies[i]!;
        if (ally.id === boss.id || ally.isBoss || ally.hp <= 0 || ally.leaked) continue;
        if (distSq(boss.x, boss.y, ally.x, ally.y) <= rSq) {
          ally.veiledStealthTimer = Math.max(ally.veiledStealthTimer, this.difficultyDef.bossSkillVeilSec);
        }
      }
    }

    this.events.push({
      type: 'boss_skill',
      tick: this.tick,
      enemyId: boss.id,
      enemyType: boss.type,
      x: boss.x,
      y: boss.y,
      skillName,
      ...(gateShieldShock > 0 ? { gateShieldShock } : {}),
      ...(gateHpShock > 0 ? { gateHpShock } : {}),
    });
  }

  private updateProjectiles(): void {
    if (this.projectiles.length === 0) return;

    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i]!;
      const target = this.findAliveEnemyById(proj.targetId);
      if (target) {
        proj.targetX = target.x;
        proj.targetY = target.y;
      }

      const dx = proj.targetX - proj.x;
      const dy = proj.targetY - proj.y;
      const dist = Math.hypot(dx, dy);
      const stepDist = proj.speed * DT;

      if (dist <= stepDist + EPS) {
        proj.x = proj.targetX;
        proj.y = proj.targetY;
        proj.consumed = true;
        this.resolveProjectileImpact(proj);
      } else {
        const ratio = stepDist / dist;
        proj.x += dx * ratio;
        proj.y += dy * ratio;
      }
    }

    let write = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]!;
      if (!p.consumed) {
        this.projectiles[write++] = p;
      }
    }
    this.projectiles.length = write;
  }

  private resolveProjectileImpact(proj: ProjectileInternal): void {
    const ctrlMult = Math.min(
      MAX_CONTROL_DURATION_MULT,
      this.cachedBonuses.controlDurationMult * this.cachedRuneBonuses.controlDurationMult,
    );
    const fourthBonus = proj.isFourthHit ? 1 + this.cachedBonuses.fourthHitBonusRatio : 1.0;
    const secondaryMult = Math.min(
      1.0,
      SPLASH_SECONDARY_MULT + this.cachedRuneBonuses.splashSecondaryBonus,
    );

    if (proj.splashRadius > 0) {
      const rSq = proj.splashRadius * proj.splashRadius;
      const baseAoeDamage = proj.damage * proj.aoeDamageMult;
      let hitCount = 0;

      // If primary target died mid-flight while a primary-gated synergy (锋4 fourth-hit or 霜4 brittle) is active,
      // promote nearest living enemy in splash radius so 锋(4) & 霜(4) synergy procs never whiff on splash heroes;
      // for regular splash shots when primary died mid-flight, keep 60% secondary scaling on bystanders (no free +67% auto DPS buff)
      // while promoting 1 target's event source to 'basic' so impact VFX still play cleanly.
      const initialEnemyCount = this.enemies.length;
      let effectivePrimaryId = proj.targetId;
      let promotePrimaryDamage = false;
      // Fast O(1) lookup via enemyById skips the fallback linear scan on ~85% of splash impacts where primary is alive in range
      const directPrimary = this.findAliveEnemyById(proj.targetId);
      if (directPrimary !== null && distSq(directPrimary.x, directPrimary.y, proj.x, proj.y) <= rSq) {
        promotePrimaryDamage = true;
      } else {
        let fallbackId = -1;
        let fallbackDistSq = Infinity;
        for (let i = 0; i < initialEnemyCount; i++) {
          const enemy = this.enemies[i]!;
          if (enemy.hp <= 0 || enemy.leaked) continue;
          const dSq = distSq(enemy.x, enemy.y, proj.x, proj.y);
          if (dSq > rSq) continue;
          if (
            dSq < fallbackDistSq - EPS ||
            (Math.abs(dSq - fallbackDistSq) <= EPS && (fallbackId < 0 || enemy.id < fallbackId))
          ) {
            fallbackDistSq = dSq;
            fallbackId = enemy.id;
          }
        }
        if (fallbackId >= 0) {
          effectivePrimaryId = fallbackId;
          // Only 锋(4) 4th-hit promotes bystander raw damage; 霜(4) brittle eligibility uses isPrimary below without +66.7% phantom DPS
          promotePrimaryDamage = proj.isFourthHit;
        } else {
          promotePrimaryDamage = true;
        }
      }

      const aggregateSplashEvents = initialEnemyCount > 48;
      let splashAccum = 0;
      let splashFirstEnemyId = -1;
      let splashAnyCrit = false;
      for (let i = 0; i < initialEnemyCount; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, proj.x, proj.y) <= rSq) {
          hitCount += 1;
          const isPrimary = enemy.id === effectivePrimaryId;
          const isFullPrimary = isPrimary && promotePrimaryDamage;
          const source: DamageSource = isPrimary ? 'basic' : 'splash';
          // Primary target receives full damage + 锋(4) fourth-hit boost; secondary splash scales by 60% (+rune)
          let rawDamage = isFullPrimary ? baseAoeDamage * fourthBonus : baseAoeDamage * secondaryMult;

          let splashExtraPen = 0;
          if (proj.heroId === 'jinsha' && enemy.burnTimer > 0 && enemy.hp < enemy.maxHp * 0.5) {
            rawDamage *= 1.35;
          } else if (
            proj.heroId === 'shuangzhu' &&
            enemy.burnTimer > 0 &&
            (enemy.slowTimer > 0 || enemy.freezeTimer > 0)
          ) {
            rawDamage *= 1.4;
          } else if (proj.heroId === 'chiwei' && ENEMY_DEFS[enemy.type].armor > 0) {
            rawDamage *= 1.2;
          } else if (proj.heroId === 'qingsuo' && this.gateShield > 0 && enemy.shield > 0) {
            rawDamage *= 1.25;
          } else if (
            proj.heroId === 'xuanshu' &&
            (enemy.slowTimer > 0 || enemy.freezeTimer > 0 || enemy.shield > 0)
          ) {
            rawDamage *= 1.28;
            splashExtraPen = 0.35;
          }

          if (aggregateSplashEvents && !isPrimary) {
            this.suppressDamageEvents = true;
            this.suppressedDamageAccum = 0;
            this.suppressedDamageFirstEnemyId = -1;
            this.suppressedDamageAnyCrit = false;
            try {
              this.applyDamage(
                enemy,
                rawDamage,
                proj.heroId,
                proj.heroInstanceId,
                source,
                proj.ignoreArmor,
                true,
                splashExtraPen,
              );
              splashAccum += this.suppressedDamageAccum;
              if (splashFirstEnemyId < 0 && this.suppressedDamageFirstEnemyId >= 0) {
                splashFirstEnemyId = this.suppressedDamageFirstEnemyId;
              }
              if (this.suppressedDamageAnyCrit) {
                splashAnyCrit = true;
              }
            } finally {
              this.suppressDamageEvents = false;
            }
          } else {
            this.applyDamage(
              enemy,
              rawDamage,
              proj.heroId,
              proj.heroInstanceId,
              source,
              proj.ignoreArmor || (isPrimary && proj.isFourthHit),
              true,
              splashExtraPen,
              0,
              0,
              isPrimary && proj.isFourthHit,
            );
          }
          if (enemy.hp > 0) {
            // Splash projectile fallback primary also counts as AoE for universal stealth reveal & 霜(4) brittle eligibility
            if (isPrimary) {
              this.revealStealthOnHit(enemy, AOE_REVEAL_SEC);
            }
            this.applyHeroBasicOnHitEffects(proj, enemy, ctrlMult, isPrimary);
          }
        }
      }
      if (aggregateSplashEvents && splashAccum > 0 && splashFirstEnemyId >= 0) {
        this.events.push({
          type: 'damage',
          tick: this.tick,
          heroId: proj.heroId,
          enemyId: splashFirstEnemyId,
          x: proj.x,
          y: proj.y,
          amount: splashAccum,
          source: 'splash',
          color: proj.color,
          ...(splashAnyCrit ? { isCrit: true } : {}),
        });
      }

      if (proj.heroId === 'yexing' && hitCount >= 2) {
        const caster = this.findHeroByInstance(proj.heroInstanceId, proj.heroId);
        if (caster) {
          const casterBonus = this.getEffectiveTerrainBonusForSlot(caster.slotIndex, caster.terrain);
          const springLeylineBonus = this.hasAscensionMapLeyline('leyline_spring_echo') ? 0.24 : 0;
          const terrainEnergy =
            caster.terrain === 'spring'
              ? casterBonus.energyRateMult + this.cachedRuneBonuses.springExtraEnergy + springLeylineBonus
              : casterBonus.energyRateMult;
          const weeklyEnergyMult =
            (this.hasWeeklyMutator('mut_turbo_energy') ? 1.35 : 1) *
            (this.hasWeeklyMutator('mut_crossfire_tempo') ? MUT_CROSSFIRE_ENERGY_RATE_MULT : 1);
          const echoEnergyMult = this.echoReservoirTimer > 0 ? 1.2 : 1;
          const idealResEnergyMult =
            this.hasWeeklyMutator('mut_ideal_resonance') && this.isHeroIdealResonant(caster)
              ? 1.1
              : 1;
          this.addHeroEnergy(
            caster,
            1.5 *
              terrainEnergy *
              this.cachedBonuses.energyRateMult *
              this.cachedRuneBonuses.energyGainMult *
              (1 + this.endlessEnergyRateBonus) *
              weeklyEnergyMult *
              echoEnergyMult *
              idealResEnergyMult,
            true,
          );
        }
      } else if (proj.heroId === 'qingsuo' && hitCount > 0 && this.gateShield > 0) {
        const caster = this.findHeroByInstance(proj.heroInstanceId, proj.heroId);
        if (caster) {
          const casterBonus = this.getEffectiveTerrainBonusForSlot(caster.slotIndex, caster.terrain);
          const springLeylineBonus = this.hasAscensionMapLeyline('leyline_spring_echo') ? 0.24 : 0;
          const terrainEnergy =
            caster.terrain === 'spring'
              ? casterBonus.energyRateMult + this.cachedRuneBonuses.springExtraEnergy + springLeylineBonus
              : casterBonus.energyRateMult;
          const weeklyEnergyMult =
            (this.hasWeeklyMutator('mut_turbo_energy') ? 1.35 : 1) *
            (this.hasWeeklyMutator('mut_crossfire_tempo') ? MUT_CROSSFIRE_ENERGY_RATE_MULT : 1);
          const echoEnergyMult = this.echoReservoirTimer > 0 ? 1.2 : 1;
          const idealResEnergyMult =
            this.hasWeeklyMutator('mut_ideal_resonance') && this.isHeroIdealResonant(caster)
              ? 1.1
              : 1;
          this.addHeroEnergy(
            caster,
            1.8 *
              terrainEnergy *
              this.cachedBonuses.energyRateMult *
              this.cachedRuneBonuses.energyGainMult *
              (1 + this.endlessEnergyRateBonus) *
              weeklyEnergyMult *
              echoEnergyMult *
              idealResEnergyMult,
            true,
          );
        }
      }
      return;
    }

    let target = this.findAliveEnemyById(proj.targetId);
    if (!target) {
      // Gate 75px mid-flight overkill retarget on active 锋(4)+ or 影(4)+ so mid/late precision comps
      // keep 锋(4)/星刃/影 basic procs on dense packs without inflating starter 0-synergy spam_ult DPS
      const allowOverkillRetarget =
        this.cachedBonuses.fourthHitBonusRatio > 0 || this.cachedBonuses.killEnergyGrant > 0;
      if (!allowOverkillRetarget) return;
      const canDetectStealth =
        HERO_DEFS[proj.heroId].canDetectStealth || this.cachedBonuses.teamStealthDetect;
      const retargetRSq = 75 * 75;
      let bestDistSq = retargetRSq + 1;
      for (let i = 0; i < this.enemies.length; i++) {
        const cand = this.enemies[i]!;
        if (cand.hp <= 0 || cand.leaked) continue;
        if (this.isEnemyStealthed(cand) && !canDetectStealth) continue;
        const d2 = distSq(proj.x, proj.y, cand.x, cand.y);
        if (
          d2 <= retargetRSq &&
          (d2 < bestDistSq - EPS ||
            (Math.abs(d2 - bestDistSq) <= EPS && (!target || cand.progress > target.progress)))
        ) {
          bestDistSq = d2;
          target = cand;
        }
      }
      if (!target) return;
    }

    let rawDamage = proj.damage * fourthBonus;
    let extraPen = 0;
    let extraCritChance = 0;
    let minCritMult = 0;

    if (proj.heroId === 'jinge') {
      if (ENEMY_DEFS[target.type].armor > 0 || target.hp > target.maxHp * JINGE_PASSIVE_HP_THRESHOLD) {
        rawDamage *= JINGE_PASSIVE_MULT;
      }
    } else if (proj.heroId === 'linyan') {
      if (target.slowTimer > 0 || target.freezeTimer > 0) {
        rawDamage *= LINYAN_PASSIVE_MULT;
      }
    } else if (proj.heroId === 'yanzhui') {
      if (target.burnTimer > 0) {
        rawDamage *= 1.25;
      }
    } else if (proj.heroId === 'hanfeng') {
      if (target.slowTimer > 0 || target.freezeTimer > 0) {
        extraPen = 0.4;
      }
    } else if (proj.heroId === 'yingfeng') {
      extraCritChance = 0.25;
      minCritMult = 1.6;
      if (target.hp < target.maxHp * 0.5) {
        rawDamage *= 1.2;
      }
    } else if (proj.heroId === 'xueya') {
      if (target.isFlying || target.slowTimer > 0 || target.freezeTimer > 0) {
        rawDamage *= 1.3;
      }
    } else if (proj.heroId === 'moxiao') {
      extraPen = 0.3;
      if (target.armorBreakTimer > 0 || target.vulnTimer > 0) {
        extraCritChance = 0.2;
        minCritMult = 1.6;
      }
    } else if (proj.heroId === 'chigang') {
      if (target.dangerRatio >= 0.55) {
        rawDamage *= 1.35;
      }
    }

    const hitResult = this.applyDamageDetailed(
      target,
      rawDamage,
      proj.heroId,
      proj.heroInstanceId,
      'basic',
      proj.ignoreArmor || proj.isFourthHit,
      true,
      extraPen,
      extraCritChance,
      minCritMult,
      proj.isFourthHit,
    );

    if (target.hp > 0) {
      this.applyHeroBasicOnHitEffects(proj, target, ctrlMult, true);
    }

    // 锋(4) fourth-hit armor-ignoring cleave & 锋(6) single-target crit cleave (keeps blade_highland competitive vs late swarms)
    if (proj.isFourthHit) {
      this.applyBladeCleave(
        target.id,
        target.x,
        target.y,
        BLADE_FOURTH_CLEAVE_RADIUS * this.cachedRuneBonuses.aoeRadiusMult,
        rawDamage * BLADE_FOURTH_CLEAVE_RATIO,
        proj.heroId,
        proj.heroInstanceId,
        true,
        extraPen,
      );
    } else if (hitResult.isCrit && this.cachedBonuses.critCleaveRatio > 0) {
      this.applyBladeCleave(
        target.id,
        target.x,
        target.y,
        BLADE_CRIT_CLEAVE_RADIUS * this.cachedRuneBonuses.aoeRadiusMult,
        rawDamage * this.cachedBonuses.critCleaveRatio,
        proj.heroId,
        proj.heroInstanceId,
        false,
        extraPen,
      );
    }
  }

  private applyBladeCleave(
    primaryEnemyId: number,
    cx: number,
    cy: number,
    radius: number,
    cleaveDamage: number,
    heroId: HeroId,
    heroInstanceId: number,
    ignoreArmor: boolean,
    extraPen: number,
  ): void {
    const rSq = radius * radius;
    const initialCount = this.enemies.length;
    let cleaved = 0;
    for (let i = 0; i < initialCount && cleaved < BLADE_CLEAVE_MAX_TARGETS; i++) {
      const other = this.enemies[i]!;
      if (other.id === primaryEnemyId || other.hp <= 0 || other.leaked) continue;
      if (distSq(other.x, other.y, cx, cy) <= rSq) {
        cleaved += 1;
        this.applyDamage(
          other,
          cleaveDamage,
          heroId,
          heroInstanceId,
          'splash',
          ignoreArmor,
          false,
          extraPen,
        );
      }
    }
  }

  private applyHeroBasicOnHitEffects(
    proj: ProjectileInternal,
    enemy: EnemyInternal,
    ctrlMult: number,
    isPrimary: boolean,
  ): void {
    const id = proj.heroId;
    if (
      id === 'chizhu' ||
      id === 'yanzhui' ||
      id === 'luodun' ||
      id === 'jinsha' ||
      id === 'shuangzhu' ||
      id === 'chiwei' ||
      id === 'chigang'
    ) {
      this.applyBurn(enemy, 'basic', CHIZHU_BASIC_BURN_SEC, id, proj.heroInstanceId, proj.starBurnMult);
    }

    // Barrier shield blocks basic slow & brittle freeze until shattered
    if (enemy.shield <= 0) {
      if (id === 'linyan') {
        this.applyBasicSlow(enemy, LINYAN_BASIC_SLOW_RATIO, LINYAN_BASIC_SLOW_SEC * ctrlMult);
      } else if (id === 'hanfeng' || id === 'shuangxing') {
        this.applyBasicSlow(enemy, 0.25, 1.8 * ctrlMult);
      } else if (id === 'bingzhang' || id === 'shuangzhu') {
        this.applyBasicSlow(enemy, 0.3, 1.8 * ctrlMult);
      } else if (id === 'xueya' && enemy.isFlying) {
        this.applyBasicSlow(enemy, 0.2, 1.5 * ctrlMult);
      } else if (id === 'xuanshu') {
        this.applyBasicSlow(enemy, 0.22, 1.6 * ctrlMult);
      }
    }
    if (id === 'xuanpan' && enemy.shield <= 0) {
      this.applyBasicArmorShred(enemy, 0.3, 1.5);
    } else if (id === 'moyu') {
      this.applyBasicVuln(enemy, 0.15, 2.5);
    }

    // 霜(4) synergy: basicBrittleChance (4%) on primary basic hit to apply 0.5s brittle freeze (3s per-enemy cooldown)
    if (
      isPrimary &&
      enemy.shield <= 0 &&
      this.cachedBonuses.basicBrittleChance > 0 &&
      enemy.freezeTimer <= 0 &&
      enemy.brittleCooldown <= 0
    ) {
      if (this.rng.next() < this.cachedBonuses.basicBrittleChance) {
        this.applyFreeze(enemy, 0.5 * ctrlMult);
        enemy.brittleCooldown = BRITTLE_FREEZE_COOLDOWN_SEC;
      }
    }
  }

  private applyBasicSlow(enemy: EnemyInternal, ratio: number, duration: number): void {
    const effDuration = duration * (1 - enemy.ccResist);
    if (effDuration <= EPS) return;
    if (enemy.basicSlowTimer <= 0) {
      enemy.basicSlowRatio = ratio;
      enemy.basicSlowTimer = effDuration;
    } else if (Math.abs(ratio - enemy.basicSlowRatio) <= EPS) {
      enemy.basicSlowTimer = Math.max(enemy.basicSlowTimer, effDuration);
    } else if (ratio > enemy.basicSlowRatio) {
      // Demote weaker current basic slow into secondary slot without extending stronger slow's timer
      if (enemy.secondarySlowTimer <= 0 || enemy.basicSlowRatio > enemy.secondarySlowRatio + EPS) {
        enemy.secondarySlowRatio = enemy.basicSlowRatio;
        enemy.secondarySlowTimer = enemy.basicSlowTimer;
      } else if (Math.abs(enemy.basicSlowRatio - enemy.secondarySlowRatio) <= EPS) {
        enemy.secondarySlowTimer = Math.max(enemy.secondarySlowTimer, enemy.basicSlowTimer);
      }
      enemy.basicSlowRatio = ratio;
      enemy.basicSlowTimer = effDuration;
    } else {
      // Weaker incoming slow only refreshes secondary slot; never extends stronger basicSlow
      if (enemy.secondarySlowTimer <= 0 || ratio > enemy.secondarySlowRatio + EPS) {
        enemy.secondarySlowRatio = ratio;
        enemy.secondarySlowTimer = effDuration;
      } else if (Math.abs(ratio - enemy.secondarySlowRatio) <= EPS) {
        enemy.secondarySlowTimer = Math.max(enemy.secondarySlowTimer, effDuration);
      }
    }
    this.syncEnemyDerivedSlow(enemy);
  }

  private getEmberFrenzyDurationMult(): number {
    return this.endlessEmberFrenzyStacks > 0
      ? 1 + Math.min(1.05, this.endlessEmberFrenzyStacks * 0.35)
      : 1;
  }

  private applyBasicVuln(
    enemy: EnemyInternal,
    ratio: number,
    duration: number,
    isUltSetup = false,
  ): void {
    let effDuration = duration * this.getEmberFrenzyDurationMult();
    if (this.hasWeeklyMutator('mut_status_amplify')) {
      effDuration *= 1.4;
    }
    if (enemy.basicVulnTimer <= 0) {
      enemy.basicVulnRatio = ratio;
      enemy.basicVulnTimer = effDuration;
    } else if (Math.abs(ratio - enemy.basicVulnRatio) <= EPS) {
      enemy.basicVulnTimer = Math.max(enemy.basicVulnTimer, effDuration);
    } else if (ratio > enemy.basicVulnRatio) {
      if (enemy.secondaryVulnTimer <= 0 || enemy.basicVulnRatio > enemy.secondaryVulnRatio + EPS) {
        enemy.secondaryVulnRatio = enemy.basicVulnRatio;
        enemy.secondaryVulnTimer = enemy.basicVulnTimer;
      } else if (Math.abs(enemy.basicVulnRatio - enemy.secondaryVulnRatio) <= EPS) {
        enemy.secondaryVulnTimer = Math.max(enemy.secondaryVulnTimer, enemy.basicVulnTimer);
      }
      enemy.basicVulnRatio = ratio;
      enemy.basicVulnTimer = effDuration;
    } else {
      if (enemy.secondaryVulnTimer <= 0 || ratio > enemy.secondaryVulnRatio + EPS) {
        enemy.secondaryVulnRatio = ratio;
        enemy.secondaryVulnTimer = effDuration;
      } else if (Math.abs(ratio - enemy.secondaryVulnRatio) <= EPS) {
        enemy.secondaryVulnTimer = Math.max(enemy.secondaryVulnTimer, effDuration);
      }
    }
    if (isUltSetup) {
      if (effDuration >= enemy.ultSetupTimer - EPS) {
        enemy.ultSetupSourceZoneId = 0;
      }
      enemy.ultSetupTimer = Math.max(enemy.ultSetupTimer, effDuration);
    }
    this.syncEnemyDerivedVuln(enemy);
  }

  private applyAuraVuln(
    enemy: EnemyInternal,
    ratio: number,
    duration: number,
    isUltSetup = false,
    sourceZoneId = 0,
  ): void {
    let effDuration = duration * this.getEmberFrenzyDurationMult();
    if (this.hasWeeklyMutator('mut_status_amplify')) {
      effDuration *= 1.4;
    }
    if (enemy.auraVulnTimer <= 0 || ratio > enemy.auraVulnRatio + EPS) {
      enemy.auraVulnRatio = ratio;
      enemy.auraVulnTimer = effDuration;
    } else if (Math.abs(ratio - enemy.auraVulnRatio) <= EPS) {
      enemy.auraVulnTimer = Math.max(enemy.auraVulnTimer, effDuration);
    }
    if (isUltSetup) {
      if (sourceZoneId > 0) {
        enemy.ultSetupSourceZoneId = sourceZoneId;
      } else if (effDuration >= enemy.ultSetupTimer - EPS) {
        enemy.ultSetupSourceZoneId = 0;
      }
      enemy.ultSetupTimer = Math.max(enemy.ultSetupTimer, effDuration);
    }
    this.syncEnemyDerivedVuln(enemy);
  }

  private getHighTierSynergyStacks(): number {
    let count = 0;
    for (let i = 0; i < this.cachedSynergies.length; i++) {
      if (this.cachedSynergies[i]!.activeTier >= 4) count += 1;
    }
    return Math.min(3, count);
  }

  private updateHeroes(): void {
    const rBonus = this.cachedRuneBonuses;
    const terrainResonanceAtkSpeed =
      this.endlessTerrainResonanceStacks > 0 ? 1 + this.endlessTerrainResonanceStacks * 0.15 : 1;
    const highSynStacks =
      rBonus.highSynergyAtkSpdBonus > 0 ? this.getHighTierSynergyStacks() : 0;
    const highSynAtkSpeed =
      highSynStacks > 0 ? 1 + highSynStacks * rBonus.highSynergyAtkSpdBonus : 1;
    const echoAtkSpeed = this.echoReservoirTimer > 0 ? 1.16 : 1;
    const crossfireAtkSpeed = this.mutCrossfireAsBuffTimer > 0 ? MUT_CROSSFIRE_AS_MULT : 1;
    const teamAtkSpeedMult =
      this.cachedBonuses.attackSpeedMult *
      rBonus.attackSpeedMult *
      terrainResonanceAtkSpeed *
      highSynAtkSpeed *
      echoAtkSpeed *
      crossfireAtkSpeed;
    const weeklyEnergyMult =
      (this.hasWeeklyMutator('mut_turbo_energy') ? 1.35 : 1) *
      (this.hasWeeklyMutator('mut_crossfire_tempo') ? MUT_CROSSFIRE_ENERGY_RATE_MULT : 1);
    const echoEnergyMult = this.echoReservoirTimer > 0 ? 1.2 : 1;
    const teamEnergyRateMult =
      this.cachedBonuses.energyRateMult *
      rBonus.energyGainMult *
      (1 + this.endlessEnergyRateBonus) *
      weeklyEnergyMult *
      echoEnergyMult;

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (!hero) continue;

      const def = HERO_DEFS[hero.id];
      const bonus = this.getEffectiveTerrainBonusForSlot(hero.slotIndex, hero.terrain);
      const starMult = STAR_MULTIPLIERS[hero.star];
      const springLeylineBonus = this.hasAscensionMapLeyline('leyline_spring_echo') ? 0.24 : 0;
      const terrainEnergyMult =
        hero.terrain === 'spring'
          ? bonus.energyRateMult + rBonus.springExtraEnergy + springLeylineBonus
          : bonus.energyRateMult;
      const idealResEnergyMult =
        this.hasWeeklyMutator('mut_ideal_resonance') && this.isHeroIdealResonant(hero) ? 1.1 : 1;
      const totalEnergyRate = terrainEnergyMult * teamEnergyRateMult * idealResEnergyMult;

      this.addHeroEnergy(hero, def.passiveEnergyPerSec * totalEnergyRate * DT, true);

      if (hero.allyEnergyWindowTimer > 0) {
        hero.allyEnergyWindowTimer = Math.max(0, hero.allyEnergyWindowTimer - DT);
        if (hero.allyEnergyWindowTimer <= EPS) {
          hero.allyEnergyWindowTimer = 0;
          hero.allyEnergyWindowGained = 0;
        }
      }
      if (hero.killEnergyWindowTimer > 0) {
        hero.killEnergyWindowTimer = Math.max(0, hero.killEnergyWindowTimer - DT);
        if (hero.killEnergyWindowTimer <= EPS) {
          hero.killEnergyWindowTimer = 0;
          hero.killEnergyWindowGained = 0;
        }
      }

      if (hero.attackCooldown > 0) {
        hero.attackCooldown = Math.max(0, hero.attackCooldown - DT);
        if (hero.attackCooldown <= EPS) hero.attackCooldown = 0;
      }

      if (hero.attackCooldown === 0) {
        const target = this.selectBasicAttackTarget(hero);
        if (target) {
          const starAtkSpeed =
            hero.star >= 2 && this.hasWeeklyMutator('mut_ascendant_stars')
              ? starMult.attackSpeed * 1.1
              : starMult.attackSpeed;
          const highlandLeylineAtkSpeed =
            hero.terrain === 'highland' && this.hasAscensionMapLeyline('leyline_highland_pierce')
              ? 1.12
              : 1.0;
          const bastionFervorAtkSpeed =
            this.hasWeeklyMutator('mut_bastion_fervor') && this.gateShield > 0
              ? 1 + Math.min(8, this.gateShield) * 0.035
              : 1.0;
          const effectiveInterval =
            def.attackInterval /
            (starAtkSpeed * teamAtkSpeedMult * highlandLeylineAtkSpeed * bastionFervorAtkSpeed);
          hero.attackCooldown = effectiveInterval;
          hero.attackCount += 1;
          hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);

          const isStarArrow = hero.id === 'xingren' && hero.attackCount % 3 === 0;
          const isFourthHit =
            this.cachedBonuses.fourthHitBonusRatio > 0 && hero.attackCount % 4 === 0;
          const highlandMult = hero.terrain === 'highland' ? 1 + rBonus.highlandDamageBonus : 1.0;
          const damage = def.damage * starMult.damage * highlandMult * (isStarArrow ? 1.45 : 1.0);
          const splashRadius = def.splashRadius > 0 ? def.splashRadius * rBonus.aoeRadiusMult : 0;
          const spiralChokeBonus =
            hero.terrain === 'choke' && this.hasAscensionMapLeyline('leyline_spiral_vortex')
              ? 0.15
              : 0;
          const chokeMult =
            hero.terrain === 'choke'
              ? bonus.aoeDamageMult + rBonus.chokeExtraAoe + spiralChokeBonus
              : bonus.aoeDamageMult;

          this.projectiles.push({
            id: this.nextProjectileId++,
            heroId: hero.id,
            heroInstanceId: hero.instanceId,
            slotIndex: hero.slotIndex,
            color: def.color,
            x: hero.x,
            y: hero.y,
            targetId: target.id,
            targetX: target.x,
            targetY: target.y,
            speed: def.projectileSpeed,
            damage,
            splashRadius,
            aoeDamageMult: def.splashRadius > 0 ? chokeMult : 1.0,
            starBurnMult: starMult.burn,
            ignoreArmor: isStarArrow,
            isFourthHit,
            consumed: false,
          });

          const basicEnergyMutMult = this.hasWeeklyMutator('mut_overcharge_tide') ? 0.85 : 1;
          this.addHeroEnergy(hero, def.energyPerAttack * totalEnergyRate * basicEnergyMutMult, true);
          if (hero.id === 'chizhu' && target.burnTimer > 0) {
            this.addHeroEnergy(hero, CHIZHU_PASSIVE_BONUS_ENERGY * totalEnergyRate, true);
          }

          this.events.push({
            type: 'attack',
            tick: this.tick,
            heroId: hero.id,
            slotIndex: hero.slotIndex,
            targetId: target.id,
            x: hero.x,
            y: hero.y,
            targetX: target.x,
            targetY: target.y,
            color: def.color,
          });
        }
      }
    }
  }

  private checkWaveClear(): void {
    if (this.spawnCursor < this.spawnQueue.length || this.enemies.length > 0 || this.baseHp <= 0) {
      return;
    }

    this.projectiles = [];
    this.zones = [];
    this.ultResonanceTimer = 0;
    this.ultResonanceComboUsed = false;
    this.normalComboPayoffCooldown = 0;
    this.endlessSymbiosisTimer = 0;
    this.endlessRallyTimer = 0;
    this.mutAftershockShieldTimer = 0;
    this.echoReservoirTimer = 0;
    this.mutCrossfireWindowTimer = 0;
    this.mutCrossfireLastHeroId = null;
    this.mutCrossfireAsBuffTimer = 0;

    this.events.push({
      type: 'wave_cleared',
      tick: this.tick,
      wave: this.wave,
      baseHp: this.baseHp,
    });

    if (!this.endlessMode && this.wave >= this.totalWaves) {
      this.phase = 'victory';
      this.syncEndlessAffixCache();
      this.events.push({
        type: 'game_over',
        tick: this.tick,
        victory: true,
        wave: this.wave,
        baseHp: this.baseHp,
      });
      return;
    }

    if (this.hasWeeklyMutator('mut_rich_reroll') && this.wave % 5 === 0) {
      this.rerolls += 1;
    }
    // Deep Endless Twin-Boss Sovereign clear bonus (W50, W60, W70...): +1 reroll & +1 gate HP
    if (this.endlessMode && isEndlessTwinBossWave(this.wave)) {
      this.rerolls += 1;
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 1);
    }

    this.wave += 1;
    this.syncEndlessAffixCache();
    this.waveTime = 0;

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        hero.energy = Math.max(CARRYOVER_ENERGY_MIN, Math.min(CARRYOVER_ENERGY_MAX, hero.energy));
        hero.attackCooldown = 0;
      }
    }

    if (this.enableRewards) {
      this.generateRewardChoices();
      this.phase = this.rewardChoices.length > 0 ? 'reward' : 'prep';
    } else {
      this.phase = 'prep';
    }
  }

  private applyDamage(
    enemy: EnemyInternal,
    rawDamage: number,
    heroId: HeroId,
    heroInstanceId: number,
    source: DamageSource,
    ignoreArmor: boolean,
    canCrit = false,
    extraArmorPen = 0,
    extraCritChance = 0,
    minCritMult = 0,
    isFourthHit = false,
    isDirectHitOverride?: boolean,
  ): number {
    return this.applyDamageDetailed(
      enemy,
      rawDamage,
      heroId,
      heroInstanceId,
      source,
      ignoreArmor,
      canCrit,
      extraArmorPen,
      extraCritChance,
      minCritMult,
      isFourthHit,
      isDirectHitOverride,
    ).dealt;
  }

  private applyDamageDetailed(
    enemy: EnemyInternal,
    rawDamage: number,
    heroId: HeroId,
    heroInstanceId: number,
    source: DamageSource,
    ignoreArmor: boolean,
    canCrit = false,
    extraArmorPen = 0,
    extraCritChance = 0,
    minCritMult = 0,
    isFourthHit = false,
    isDirectHitOverride?: boolean,
    shieldMultOverride?: number,
  ): { dealt: number; isCrit: boolean } {
    const wasBurning = enemy.burnTimer > 0;
    const deathwardSealed =
      wasBurning ||
      enemy.freezeTimer > 0 ||
      enemy.vulnTimer > 0 ||
      (source === 'ult' &&
        (STATUS_ULT_HERO_IDS.has(heroId) || (heroId === 'yanzhui' && this.activeUltCanSetup)));
    const isDirectHit = isDirectHitOverride ?? (source !== 'burn' && source !== 'synergy');
    const extraShieldMult =
      shieldMultOverride ??
      (enemy.ultSetupTimer > 0 && isFourthHit && this.cachedBonuses.fourthHitBonusRatio > 0
        ? 1.6
        : 1.0);
    const result = this.applyDamageCore(
      enemy,
      rawDamage,
      heroId,
      heroInstanceId,
      ignoreArmor,
      extraArmorPen,
      canCrit,
      extraCritChance,
      minCritMult,
      isDirectHit,
      source === 'ult',
      source === 'synergy',
      extraShieldMult,
    );
    if (result.finalDamage <= 0) return { dealt: 0, isCrit: false };

    // Universal AoE reveal: any splash/cleave/ult damage breaks stealth briefly so non-Shadow builds always have counterplay
    if (source === 'ult') {
      this.revealStealthOnHit(enemy, ULT_REVEAL_SEC);
    } else if (source === 'splash') {
      this.revealStealthOnHit(enemy, AOE_REVEAL_SEC);
    }

    if (this.suppressDamageEvents) {
      this.suppressedDamageAccum += result.finalDamage;
      if (this.suppressedDamageFirstEnemyId < 0) {
        this.suppressedDamageFirstEnemyId = enemy.id;
      }
      if (result.isCrit) {
        this.suppressedDamageAnyCrit = true;
      }
    } else {
      this.events.push({
        type: 'damage',
        tick: this.tick,
        heroId,
        enemyId: enemy.id,
        x: enemy.x,
        y: enemy.y,
        amount: result.finalDamage,
        source,
        color: HERO_DEFS[heroId].color,
        ...(result.isCrit ? { isCrit: true } : {}),
      });
    }

    if (result.killed) {
      this.onEnemyKilled(enemy, heroId, heroInstanceId, wasBurning, deathwardSealed);
    }

    return { dealt: result.dealt, isCrit: result.isCrit };
  }

  private applyDamageCore(
    enemy: EnemyInternal,
    rawDamage: number,
    heroId: HeroId,
    heroInstanceId: number,
    ignoreArmor: boolean,
    extraArmorPen = 0,
    canCrit = false,
    extraCritChance = 0,
    minCritMult = 0,
    isDirectHit = false,
    isUltSource = false,
    skipBonusStacks = false,
    extraShieldMult = 1.0,
  ): { dealt: number; finalDamage: number; killed: boolean; isCrit: boolean } {
    if (enemy.hp <= 0 || enemy.leaked || rawDamage <= 0) {
      return { dealt: 0, finalDamage: 0, killed: false, isCrit: false };
    }

    const syn = this.cachedBonuses;
    const rBonus = this.cachedRuneBonuses;
    const hero = this.findHeroByInstance(heroInstanceId, heroId);
    let dmg = rawDamage;

    // Unrevealed stealth enemies resist passive AoE/splash/burn damage (-45%) unless struck by a detector or ult
    if (
      this.isEnemyStealthed(enemy) &&
      !isUltSource &&
      !(hero && (HERO_DEFS[hero.id].canDetectStealth || this.cachedBonuses.teamStealthDetect))
    ) {
      dmg *= STEALTH_PASSIVE_DAMAGE_MULT;
    }

    const isControlled = enemy.slowTimer > 0 || enemy.freezeTimer > 0;
    let isCrit = false;

    if (!skipBonusStacks) {
      // Ascension terrain mastery enforcement: heroes parked on mismatched (neutral) terrain suffer damage penalty
      if (
        this.difficultyDef.mismatchedTerrainDamageMult < 1 &&
        hero &&
        getHeroTerrainFit(hero.id, hero.terrain).fit === 'neutral'
      ) {
        dmg *= this.difficultyDef.mismatchedTerrainDamageMult;
      }
      if (
        isDirectHit &&
        this.hasWeeklyMutator('mut_ideal_resonance') &&
        hero &&
        !this.isHeroIdealResonant(hero) &&
        getHeroTerrainFit(hero.id, hero.terrain).fit === 'neutral'
      ) {
        dmg *= 0.85;
      }

      // Anti-air highland advantage: Highland heroes deal +25% damage vs flying enemies
      if (enemy.isFlying && hero && hero.terrain === 'highland') {
        dmg *= 1.25;
      }

      // 重墨凝锋符 + 百符秘录符 (direct) + Endless Pact global damage bonus (direct/ult/burn)
      if (isDirectHit && rBonus.globalDamageMult > 1) {
        dmg *= rBonus.globalDamageMult;
      }
      if (isDirectHit && rBonus.runeCountDamageMult > 1) {
        dmg *= rBonus.runeCountDamageMult;
      }
      if (isDirectHit && rBonus.highSynergyDmgBonus > 0) {
        const highSynStacks = this.getHighTierSynergyStacks();
        if (highSynStacks > 0) {
          dmg *= 1 + highSynStacks * rBonus.highSynergyDmgBonus;
        }
      }
      if (this.endlessGlobalDamageMult > 1) {
        dmg *= this.endlessGlobalDamageMult;
      }
      if (this.hasWeeklyMutator('mut_glass_cannon')) {
        dmg *= 1.2;
      }

      // 聚星升华符 + 星芒齐辉周赛 2★/3★ bonus damage
      // 星芒齐辉: 2★/3★ 非过早无冲撞大招 +35%、普攻/溅射/灼烧 +12%；过早散阵/冲撞大招不享增伤，守护手操技能差
      if (hero && hero.star >= 2 && rBonus.highStarDamageMult > 1) {
        dmg *= rBonus.highStarDamageMult;
      }
      if (hero && hero.star >= 2 && this.hasWeeklyMutator('mut_ascendant_stars')) {
        if (isUltSource) {
          if (isDirectHit && this.activeUltCanSetup) {
            dmg *= 1.35;
          }
        } else {
          dmg *= 1.12;
        }
      }

      // 飞升层山径地脉专属加成 (Ascension tier >= 2, non-puzzle)
      if (this.hasAscensionMapLeyline()) {
        if (this.isTriBalanceLeylineActive() && this.gateShield > 0 && isDirectHit) {
          dmg *= enemy.dangerRatio >= NEAR_GATE_DANGER_RATIO ? 1.16 : 1.08;
        }
        if (
          this.hasAscensionMapLeyline('leyline_spring_echo') &&
          (isControlled || enemy.ultSetupTimer > 0 || (isUltSource && this.activeUltConsumedSetup))
        ) {
          dmg *= 1.22;
        }
        if (
          isDirectHit &&
          hero &&
          hero.terrain === 'highland' &&
          this.hasAscensionMapLeyline('leyline_highland_pierce')
        ) {
          dmg *= 1.2;
        }
        if (
          isDirectHit &&
          hero &&
          this.hasAscensionMapLeyline('leyline_mirror_tide') &&
          this.getMirrorLinkedPartner(hero.slotIndex) !== null
        ) {
          dmg *= 1.18;
        }
      }

      // 裂石穿岩符 bonus damage vs naturally armored enemies
      const enemyDef = ENEMY_DEFS[enemy.type];
      if (enemyDef.armor > 0 && rBonus.vsArmoredDamageMult > 1) {
        dmg *= rBonus.vsArmoredDamageMult;
      }

      // 射雕御空符 bonus damage vs flying (+28%) and stealth/veiled/revealed (+18%) targets
      if (enemy.isFlying && rBonus.vsFlyingDamageMult > 1) {
        dmg *= rBonus.vsFlyingDamageMult;
      }
      if (
        rBonus.vsStealthDamageMult > 1 &&
        (enemy.stealthActive || enemy.veiledStealthTimer > 0 || enemy.revealedTimer > 0)
      ) {
        dmg *= rBonus.vsStealthDamageMult;
      }

      // 裂势追击符 + 蚀墨烈痕周赛 bonus damage vs armor-broken, shredded, or vulnerable targets
      if (enemy.armorBreakTimer > 0 || enemy.basicArmorShredTimer > 0 || enemy.vulnTimer > 0) {
        if (rBonus.vsDebuffedDamageMult > 1) {
          dmg *= rBonus.vsDebuffedDamageMult;
        }
        if (isDirectHit && this.hasWeeklyMutator('mut_status_amplify')) {
          dmg *= 1.1;
        }
      }

      // 斩岳封山符 & 无尽奇策·淬墨铸锋 bonus damage vs elites & bosses
      if (rBonus.vsBossEliteDamageMult > 1 && (enemy.isBoss || enemy.isElite)) {
        dmg *= rBonus.vsBossEliteDamageMult;
      }
      if (this.endlessBloodForgeStacks > 0 && (enemy.isBoss || enemy.isElite)) {
        dmg *= 1 + 0.28 * this.endlessBloodForgeStacks;
      }

      // 先声夺人符 (>=75% HP) & 斩草除根符 (<=45% HP)
      const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
      if (hpRatio >= 0.75 && rBonus.vsHighHpDamageMult > 1) {
        dmg *= rBonus.vsHighHpDamageMult;
      }
      if (hpRatio <= 0.45 && rBonus.vsLowHpDamageMult > 1) {
        dmg *= rBonus.vsLowHpDamageMult;
      }

      // 每周奇局·破壳斩势 (mut_execution_window): direct/ult hits +28% vs <=45% HP (plus +25% perfect / +15% good non-conflict ult payoff);
      // opening shell (-12%; -6% on perfect non-conflict ults) is applied AFTER 霜(6) brittle strictly on unshielded >=70% HP targets
      const hasExecWindowMut = isDirectHit && this.hasWeeklyMutator('mut_execution_window');
      if (hasExecWindowMut && hpRatio <= 0.45) {
        dmg *= 1.28;
        if (isUltSource && this.activeUltCanSetup) {
          dmg *= this.activeUltTimingGrade === 'perfect' ? 1.25 : 1.15;
        }
      }

      // 背水玄符 low gate HP (<=60% maxBaseHp: 12 on 寻常 / 10 on 墨劫 / 8 on 绝境) team damage bonus
      if (this.baseHp <= Math.round(this.maxBaseHp * 0.6) && rBonus.lowGateHpDamageMult > 1) {
        dmg *= rBonus.lowGateHpDamageMult;
      }

      // 霜(2) + 寒脆裂甲符 / 寒渊凝霜符 vs controlled target damage bonus
      const ctrlDmgMult = syn.vsControlledDamageMult * rBonus.vsControlledDamageMult;
      if (isControlled && ctrlDmgMult > 1) {
        dmg *= ctrlDmgMult;
      }

      // 无尽奇策·镇煞玄镜 (pact_frost_shatter): +25%/stack vs slowed, frozen, armor-broken, or shredded targets
      if (
        this.endlessFrostShatterStacks > 0 &&
        (isControlled || enemy.armorBreakTimer > 0 || enemy.basicArmorShredTimer > 0)
      ) {
        dmg *= 1 + 0.25 * this.endlessFrostShatterStacks;
      }

      // 焰(4/6) + 烬墨引燃符 direct hit damage bonus against burning targets
      const burnDirectMult = syn.vsBurningDamageMult * rBonus.vsBurningDamageMult;
      if (enemy.burnTimer > 0 && isDirectHit && burnDirectMult > 1) {
        dmg *= burnDirectMult;
      }

      // 连珠御气符 bonus damage against ult-setup marked targets (including payoff ult consuming the mark)
      if (
        rBonus.vsUltSetupDamageMult > 1 &&
        (enemy.ultSetupTimer > 0 || (isUltSource && this.activeUltConsumedSetup))
      ) {
        dmg *= rBonus.vsUltSetupDamageMult;
      }

      // 盾(4/6) + 玄垣反震符 team damage bonus while gate shield holds
      const shieldedMult = syn.shieldedTeamDamageMult * rBonus.shieldedDamageMult;
      if (this.gateShield > 0 && shieldedMult > 1) {
        dmg *= shieldedMult;
      }

      // 盾(4/6) + 镇岳血誓符 / 前锋铁誓符 near-gate bonus damage
      const gateMult = syn.nearGateDamageMult * rBonus.nearGateDamageMult;
      if (enemy.dangerRatio >= NEAR_GATE_DANGER_RATIO && gateMult > 1) {
        dmg *= gateMult;
      }

      // 影(2) low-HP bonus damage; 影(6) adds +30% execution direct/ult damage vs <=30% HP Bosses (or shielded low-HP mobs)
      if (enemy.hp < enemy.maxHp * 0.5 && syn.lowHpDamageMult > 1) {
        dmg *= syn.lowHpDamageMult;
      }
      if (
        isDirectHit &&
        syn.executeThreshold > 0 &&
        ((enemy.isBoss && hpRatio <= 0.3) ||
          (!enemy.isBoss && enemy.shield > 0 && hpRatio <= syn.executeThreshold))
      ) {
        dmg *= 1.3;
      }

      // Critical strike (锋6 / 影4 / 影6 / 影锋 passive / 破锋锐符 / 绝影会心符 / 暗影纹章符 / 焚血灵引 / 镜湖双映脉)
      const pactCritBonus =
        this.endlessEmberFrenzyStacks > 0 ? this.endlessEmberFrenzyStacks * 0.14 : 0;
      const mirrorLeylineCrit =
        hero &&
        this.hasAscensionMapLeyline('leyline_mirror_tide') &&
        this.getMirrorLinkedPartner(hero.slotIndex) !== null
          ? 0.12
          : 0;
      const bastionFervorCrit =
        this.hasWeeklyMutator('mut_bastion_fervor') && this.gateShield > 0
          ? Math.min(8, this.gateShield) * 0.04
          : 0;
      const bossEliteRuneCrit =
        (enemy.isBoss || enemy.isElite) && rBonus.vsBossEliteCritChance > 0
          ? rBonus.vsBossEliteCritChance
          : 0;
      const idealResCrit =
        hero && this.hasWeeklyMutator('mut_ideal_resonance') && this.isHeroIdealResonant(hero)
          ? 0.12
          : 0;
      const execWindowCrit = hasExecWindowMut && hpRatio <= 0.45 ? 0.15 : 0;
      const totalCritChance = Math.min(
        0.95,
        syn.critChance +
          rBonus.critChance +
          extraCritChance +
          pactCritBonus +
          mirrorLeylineCrit +
          bastionFervorCrit +
          bossEliteRuneCrit +
          idealResCrit +
          execWindowCrit,
      );
      if (canCrit && totalCritChance > 0 && this.rng.next() < totalCritChance) {
        isCrit = true;
        const execWindowCritDmg = hasExecWindowMut && hpRatio <= 0.45 ? 0.25 : 0;
        dmg *= Math.max(syn.critMult, minCritMult) + rBonus.critDamageBonus + execWindowCritDmg;
      }

      // 霜(6) brittle current-HP bonus damage added AFTER crit/multipliers, scaling sublinearly with wave hpScale
      // Bosses bake wave HP into ENEMY_DEFS.maxHp with smaller hpScale (1.0..5.6); normalize by maxHp/250 so bosses aren't throttled below trash mobs
      if (isControlled && syn.controlledHitCurrentHpRatio > 0 && isDirectHit) {
        const effectiveScale = enemy.isBoss
          ? Math.max(enemy.hpScale, enemy.maxHp / 250)
          : enemy.hpScale;
        const scaledFrostCap =
          FROST_CURRENT_HP_BONUS_CAP * Math.max(1, Math.pow(effectiveScale, 0.72) * 0.45);
        dmg += Math.min(scaledFrostCap, enemy.hp * syn.controlledHitCurrentHpRatio);
      }

      // 每周奇局·破壳斩势 (mut_execution_window): -12% opening shell (-6% on perfect non-conflict ults) vs unshielded >=70% HP enemies
      // Applied AFTER 霜(6) brittle so frost cannot bypass the shell, while enemy shields & burn DoT are exempt
      if (hasExecWindowMut && enemy.shield <= 0 && hpRatio >= 0.7) {
        dmg *=
          isUltSource && this.activeUltCanSetup && this.activeUltTimingGrade === 'perfect'
            ? 0.94
            : 0.88;
      }

      // 每周奇局·临关绝斩 (mut_gate_crescendo): direct/ult +20% in inner kill-zone (>=60% path), -20% in outer entry (<42% path);
      // applied AFTER 霜(6) brittle so frost obeys both bands cleanly, while burn DoT is exempt
      if (isDirectHit && this.hasWeeklyMutator('mut_gate_crescendo')) {
        if (enemy.dangerRatio >= MUT_GATE_CRESCENDO_INNER_RATIO) {
          dmg *= MUT_GATE_CRESCENDO_INNER_MULT;
        } else if (enemy.dangerRatio < MUT_GATE_CRESCENDO_OUTER_RATIO) {
          dmg *= MUT_GATE_CRESCENDO_OUTER_MULT;
        }
      }
    }

    // Armor mitigation with armor penetration
    const baseArmor =
      enemy.armorBreakTimer > 0
        ? 0
        : enemy.basicArmorShredTimer > 0
          ? enemy.armor * (1 - enemy.basicArmorShredRatio)
          : enemy.armor;
    const controlledPen = isControlled ? rBonus.vsControlledArmorPen : 0;
    const leylineHighlandPen =
      isDirectHit &&
      hero &&
      hero.terrain === 'highland' &&
      this.hasAscensionMapLeyline('leyline_highland_pierce')
        ? 0.28
        : 0;
    const isSingleTargetBasic =
      isDirectHit &&
      !isUltSource &&
      !skipBonusStacks &&
      hero !== null &&
      HERO_DEFS[hero.id].splashRadius === 0;
    const singleCritPen = isCrit && isSingleTargetBasic ? rBonus.singleCritArmorPen : 0;
    const idealResPen =
      isDirectHit &&
      hero &&
      this.hasWeeklyMutator('mut_ideal_resonance') &&
      this.isHeroIdealResonant(hero)
        ? 0.15
        : 0;
    const totalPen = Math.min(
      1,
      syn.armorPenetration +
        rBonus.armorPenetration +
        controlledPen +
        extraArmorPen +
        leylineHighlandPen +
        singleCritPen +
        idealResPen,
    );
    const effectiveArmor = baseArmor * (1 - totalPen);
    let finalDamage = ignoreArmor ? dmg : dmg * (100 / (100 + effectiveArmor));
    // Dynamic vulnerability including 霜(4) extra frozen vulnerability ONLY while frozen
    const dynamicVuln = enemy.vulnRatio + (enemy.freezeTimer > 0 ? syn.frozenExtraVuln : 0);
    finalDamage *= 1 + dynamicVuln;
    // Capture direct post-mitigation, pre-shatter ult damage for Dual Echo / Aftershock Pulse (excludes shieldFactor & collateral explosions)
    if (isUltSource && enemy.id === this.activeUltTargetEnemyId) {
      this.activeUltTargetBaseDmg += finalDamage;
    }

    let dealt = 0;
    let remainingDmg = finalDamage;
    // Enemy barrier shield absorbs damage before HP; manual ults deal 1.5x shatter damage (2.0x on Ascension 破阵绝机, 1.0x on early/conflict!)
    // 裂甲追星符: single-target basic crits strip 18% current shield (min 12) before remaining damage hits shield/HP
    if (
      enemy.shield > 0 &&
      remainingDmg > 0 &&
      isCrit &&
      isSingleTargetBasic &&
      rBonus.singleCritShieldBreakRatio > 0
    ) {
      const extraBreak = Math.min(
        enemy.shield,
        Math.max(12, enemy.shield * rBonus.singleCritShieldBreakRatio),
      );
      enemy.shield -= extraBreak;
      if (enemy.shield <= EPS) enemy.shield = 0;
      dealt += extraBreak;
      finalDamage += extraBreak;
    }
    // 破墨镇盾符 (rune_ink_breaker) & 望星雪岭高台地脉 multiplicatively amplify direct/splash/ult shield shatter
    if (enemy.shield > 0 && remainingDmg > 0) {
      const baseShieldFactor = isUltSource ? this.activeUltShieldShatterMult : extraShieldMult;
      const runeShatterMult = isDirectHit && rBonus.shieldDamageBonus > 0 ? 1 + rBonus.shieldDamageBonus : 1;
      const leylineHighlandShatter =
        isDirectHit &&
        hero &&
        hero.terrain === 'highland' &&
        this.hasAscensionMapLeyline('leyline_highland_pierce')
          ? 1.45
          : 1;
      const leylineMirrorShatter =
        isDirectHit &&
        hero &&
        this.hasAscensionMapLeyline('leyline_mirror_tide') &&
        this.getMirrorLinkedPartner(hero.slotIndex) !== null
          ? 1.3
          : 1;
      const leylineSpringShatter =
        isDirectHit &&
        this.isV14SpringEchoRules() &&
        this.hasAscensionMapLeyline('leyline_spring_echo') &&
        (isControlled || enemy.ultSetupTimer > 0 || (isUltSource && this.activeUltConsumedSetup))
          ? 1.3
          : 1;
      const mutGateShatter =
        isDirectHit &&
        this.hasWeeklyMutator('mut_gate_crescendo') &&
        enemy.dangerRatio >= MUT_GATE_CRESCENDO_INNER_RATIO
          ? MUT_GATE_CRESCENDO_INNER_SHIELD_MULT
          : 1;
      const shieldFactor =
        baseShieldFactor *
        runeShatterMult *
        leylineHighlandShatter *
        leylineMirrorShatter *
        leylineSpringShatter *
        mutGateShatter;
      const effectiveShieldDmg = remainingDmg * shieldFactor;
      if (effectiveShieldDmg <= enemy.shield) {
        enemy.shield -= effectiveShieldDmg;
        if (enemy.shield <= EPS) enemy.shield = 0;
        dealt += effectiveShieldDmg;
        remainingDmg = 0;
      } else {
        const consumedShield = enemy.shield;
        enemy.shield = 0;
        dealt += consumedShield;
        remainingDmg -= consumedShield / shieldFactor;
      }
    }

    const hpDealt = Math.min(enemy.hp, remainingDmg);
    enemy.hp -= hpDealt;
    dealt += hpDealt;

    // 影(6) + 绝命断煞符 execute threshold — strictly on direct hits against unshielded non-boss enemies
    const execThreshold = Math.max(syn.executeThreshold, rBonus.executeThreshold);
    if (
      isDirectHit &&
      !enemy.isBoss &&
      enemy.shield <= 0 &&
      enemy.hp > EPS &&
      execThreshold > 0 &&
      enemy.hp / enemy.maxHp <= execThreshold
    ) {
      const execExtra = enemy.hp;
      enemy.hp = 0;
      dealt += execExtra;
      finalDamage += execExtra;
    }

    if (hero) {
      hero.totalDamage += dealt;
    }
    this.stats.totalDamage += dealt;

    let killed = false;
    if (enemy.hp <= EPS) {
      enemy.hp = 0;
      killed = true;
      if (hero) {
        hero.kills += 1;
      }
      this.stats.enemiesKilled += 1;
    }

    return { dealt, finalDamage, killed, isCrit };
  }

  private onEnemyKilled(
    enemy: EnemyInternal,
    killerHeroId: HeroId,
    killerInstanceId: number,
    wasBurning: boolean,
    deathwardSealed = false,
  ): void {
    this.events.push({
      type: 'enemy_killed',
      tick: this.tick,
      enemyId: enemy.id,
      enemyType: enemy.type,
      x: enemy.x,
      y: enemy.y,
      killerHeroId,
    });

    // Ascension 3 Deathward Pulse (亡语传盾): unmarked elites & natively-shielded foes pass a barrier per difficultyDef.deathwardShieldRatio / deathwardMaxTargets
    if (
      !deathwardSealed &&
      !enemy.isSummon &&
      this.difficultyDef.deathwardShieldRatio > 0 &&
      (enemy.isElite || enemy.spawnedWithShield)
    ) {
      const rSq = this.difficultyDef.deathwardRadius * this.difficultyDef.deathwardRadius;
      const maxTargets = this.difficultyDef.deathwardMaxTargets;
      if (maxTargets > 0) {
        let best1: EnemyInternal | null = null;
        let best1DSq = Infinity;
        let best2: EnemyInternal | null = null;
        let best2DSq = Infinity;
        for (let i = 0; i < this.enemies.length; i++) {
          const other = this.enemies[i]!;
          if (other.id === enemy.id || other.hp <= 0 || other.leaked || other.deathwardReceived) continue;
          const dSq = distSq(enemy.x, enemy.y, other.x, other.y);
          if (dSq > rSq) continue;
          if (
            best1 === null ||
            dSq < best1DSq ||
            (dSq === best1DSq && other.id < best1.id)
          ) {
            best2 = best1;
            best2DSq = best1DSq;
            best1 = other;
            best1DSq = dSq;
          } else if (
            maxTargets >= 2 &&
            (best2 === null || dSq < best2DSq || (dSq === best2DSq && other.id < best2.id))
          ) {
            best2 = other;
            best2DSq = dSq;
          }
        }
        let shieldedCount = 0;
        for (let k = 0; k < 2; k++) {
          const ally = k === 0 ? best1 : maxTargets >= 2 ? best2 : null;
          if (!ally) continue;
          const addShield = Math.max(1, Math.round(ally.maxHp * this.difficultyDef.deathwardShieldRatio));
          const cap = Math.round(ally.maxHp * 0.65);
          const nextShield = Math.min(Math.max(ally.maxShield, cap), ally.shield + addShield);
          if (nextShield > ally.shield) {
            ally.shield = nextShield;
            ally.maxShield = Math.max(ally.maxShield, ally.shield);
            ally.deathwardReceived = true;
            shieldedCount += 1;
          }
        }
        if (shieldedCount > 0) {
          this.events.push({
            type: 'deathward_pulse',
            tick: this.tick,
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            radius: this.difficultyDef.deathwardRadius,
            shieldedCount,
          });
        }
      }
    }

    // Snapshot nextEnemyId before ink_slime splits so mut_chain_detonation never detonates newborn tick-0 splitlings
    const preSplitNextEnemyId = this.nextEnemyId;

    // Splitter (裂墨魁): spawns splitCount agile ink_runners on death
    const killedDef = ENEMY_DEFS[enemy.type];
    if (killedDef.splitCount && killedDef.splitCount > 0 && !enemy.isSummon) {
      const center = (killedDef.splitCount - 1) / 2;
      for (let s = 0; s < killedDef.splitCount; s++) {
        const offset = (s - center) * 16;
        this.spawnEnemy(
          'ink_runner',
          enemy.hpScale * 0.65,
          Math.max(0, enemy.progress + offset),
          true,
        );
      }
    }

    // Exploder (爆炭魅): hastes nearby enemies & drains 8 energy from closest hero (prevented if frozen!)
    if (killedDef.explodeRadius && killedDef.explodeRadius > 0 && enemy.freezeTimer <= 0) {
      const exSq = killedDef.explodeRadius * killedDef.explodeRadius;
      for (let i = 0; i < this.enemies.length; i++) {
        const other = this.enemies[i]!;
        if (other.id === enemy.id || other.hp <= 0 || other.leaked) continue;
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= exSq) {
          other.hasteTimer = Math.max(other.hasteTimer, EMBER_HASTE_SEC);
        }
      }
      let closestHero: HeroInternal | null = null;
      let bestDistSq = EMBER_DRAIN_RANGE * EMBER_DRAIN_RANGE;
      for (let i = 0; i < this.slots.length; i++) {
        const h = this.slots[i];
        if (!h) continue;
        const dSq = distSq(enemy.x, enemy.y, h.x, h.y);
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          closestHero = h;
        }
      }
      if (closestHero) {
        closestHero.energy = Math.max(0, closestHero.energy - EMBER_DRAIN_ENERGY);
      }
    }

    // Endless Affix: 聚灵狂潮 (spirit_surge) — non-summon kills grant +3 energy to nearest deployed hero
    if (!enemy.isSummon && this.hasEndlessAffix('spirit_surge')) {
      let closestHero: HeroInternal | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.slots.length; i++) {
        const h = this.slots[i];
        if (!h) continue;
        const dSq = distSq(enemy.x, enemy.y, h.x, h.y);
        if (dSq < bestDistSq - EPS) {
          bestDistSq = dSq;
          closestHero = h;
        }
      }
      if (closestHero) {
        this.grantCappedKillEnergy(closestHero, 3);
      }
    }

    // 影(4) + 汲墨蓄灵符 + 每周「墨潮倍增」: kill grants energy to killer (regular enemies only; capped per short window)
    const totalKillEnergy =
      this.cachedBonuses.killEnergyGrant +
      this.cachedRuneBonuses.killEnergyBonus +
      (this.hasWeeklyMutator('mut_horde_surge') ? 2 : 0);
    if (totalKillEnergy > 0 && !enemy.isSummon) {
      const killer = this.findHeroByInstance(killerInstanceId, killerHeroId);
      if (killer) {
        this.grantCappedKillEnergy(killer, totalKillEnergy);
      }
    }

    // 焰(4) + 燎原纸符 synergy: burning enemies explode iteratively (capped damage, max 1 chain gen, max 16/tick)
    const hasSynergyBurnExplode = this.cachedBonuses.burnDeathExplodeRatio > 0;
    const hasRuneBurnExplode = this.cachedRuneBonuses.extraBurnExplodeRatio > 0;
    const burnExplodeRatio =
      this.cachedBonuses.burnDeathExplodeRatio + this.cachedRuneBonuses.extraBurnExplodeRatio;
    const burnExplodeCap =
      hasSynergyBurnExplode && hasRuneBurnExplode
        ? COMBINED_BURN_EXPLODE_CAP
        : hasSynergyBurnExplode
          ? BURN_EXPLODE_CAP
          : RUNE_BURN_EXPLODE_CAP;
    // Unified death-explosion queue: 焰(4)/燎原纸符 & mut_chain_detonation share one 16/tick budget,
    // capture generation once at entry, prevent same-corpse double Gen-0 stacking, and drain without cross-queue re-entrancy.
    const entryGen = Math.max(this.currentBurnExplosionGen, this.currentMutDetonationGen) + 1;
    let triggeredBurnExplode = false;
    if (
      wasBurning &&
      burnExplodeRatio > 0 &&
      entryGen <= 1 &&
      this.burnExplosionsThisTick < MAX_BURN_EXPLOSIONS_PER_TICK
    ) {
      triggeredBurnExplode = true;
      this.pendingBurnExplosions.push({
        x: enemy.x,
        y: enemy.y,
        maxHp: enemy.maxHp,
        hpScale: enemy.hpScale,
        isBoss: enemy.isBoss,
        killerHeroId,
        killerInstanceId,
        generation: entryGen,
      });
    }

    // 每周奇局·蚀痕殉爆 (mut_chain_detonation): debuffed non-summon deaths trigger armor-ignoring 16% maxHp AoE (1.35x vs shields, max 1 chain gen)
    const hadMutDetonationDebuff =
      wasBurning ||
      enemy.burnTimer > 0 ||
      enemy.slowTimer > 0 ||
      enemy.freezeTimer > 0 ||
      enemy.armorBreakTimer > 0 ||
      enemy.basicArmorShredTimer > 0 ||
      enemy.vulnTimer > 0;
    const nextMutGen = triggeredBurnExplode ? entryGen + 1 : entryGen;
    if (
      !enemy.isSummon &&
      this.hasWeeklyMutator('mut_chain_detonation') &&
      hadMutDetonationDebuff &&
      nextMutGen <= 1 &&
      this.burnExplosionsThisTick < MAX_BURN_EXPLOSIONS_PER_TICK
    ) {
      this.pendingMutDetonations.push({
        x: enemy.x,
        y: enemy.y,
        maxHp: enemy.maxHp,
        hpScale: enemy.hpScale,
        isBoss: enemy.isBoss,
        killerHeroId,
        killerInstanceId,
        generation: nextMutGen,
        maxVictimEnemyId: preSplitNextEnemyId,
      });
    }

    if (
      this.currentBurnExplosionGen === -1 &&
      this.currentMutDetonationGen === -1 &&
      (this.pendingBurnExplosions.length > 0 || this.pendingMutDetonations.length > 0)
    ) {
      try {
        let burnCursor = 0;
        let mutCursor = 0;
        const burnRSq = BURN_EXPLODE_RADIUS * BURN_EXPLODE_RADIUS;
        const mutRSq = MUT_CHAIN_DETONATION_RADIUS * MUT_CHAIN_DETONATION_RADIUS;
        while (
          (burnCursor < this.pendingBurnExplosions.length ||
            mutCursor < this.pendingMutDetonations.length) &&
          this.burnExplosionsThisTick < MAX_BURN_EXPLOSIONS_PER_TICK
        ) {
          if (burnCursor < this.pendingBurnExplosions.length) {
            const item = this.pendingBurnExplosions[burnCursor++]!;
            this.currentBurnExplosionGen = item.generation;
            this.currentMutDetonationGen = -1;
            this.burnExplosionsThisTick += 1;
            const genMult = item.generation === 0 ? 1.0 : 0.5;
            // Sub-linear cap growth with boss maxHp/250 normalization (matches 霜(6) M6-1) so bosses never detonate weaker than trash mobs
            const effectiveScale = item.isBoss
              ? Math.max(item.hpScale, item.maxHp / 250)
              : item.hpScale;
            const scaledCap = burnExplodeCap * Math.max(1, Math.pow(effectiveScale, 0.72) * 0.42);
            const explodeDmg =
              Math.min(scaledCap, item.maxHp * burnExplodeRatio) * genMult;
            const killerHero = this.findHeroByInstance(item.killerInstanceId, item.killerHeroId);
            const burnScale = killerHero ? STAR_MULTIPLIERS[killerHero.star].burn : 1.0;

            let explosionTotalDmg = 0;
            let firstVictimId = -1;
            const initialEnemyCount = this.enemies.length;
            for (let i = 0; i < initialEnemyCount; i++) {
              const other = this.enemies[i]!;
              if (other.hp <= 0 || other.leaked) continue;
              if (distSq(other.x, other.y, item.x, item.y) <= burnRSq) {
                const otherWasBurning = other.burnTimer > 0;
                const res = this.applyDamageCore(
                  other,
                  explodeDmg,
                  item.killerHeroId,
                  item.killerInstanceId,
                  false,
                  0,
                  false,
                  0,
                  0,
                  false,
                  false,
                  true,
                );
                if (res.finalDamage > 0) {
                  this.revealStealthOnHit(other, AOE_REVEAL_SEC);
                  explosionTotalDmg += res.finalDamage;
                  if (firstVictimId < 0) firstVictimId = other.id;
                }
                if (res.killed) {
                  this.onEnemyKilled(other, item.killerHeroId, item.killerInstanceId, otherWasBurning, true);
                } else if (other.hp > 0) {
                  this.applyBurn(
                    other,
                    'basic',
                    CHIZHU_BASIC_BURN_SEC,
                    item.killerHeroId,
                    item.killerInstanceId,
                    burnScale,
                  );
                }
              }
            }
            // Emit 1 aggregated synergy damage event per detonation (prevents 1,800+ events/tick floods on 400-enemy swarms)
            if (explosionTotalDmg > 0 && firstVictimId >= 0) {
              this.events.push({
                type: 'damage',
                tick: this.tick,
                heroId: item.killerHeroId,
                enemyId: firstVictimId,
                x: item.x,
                y: item.y,
                amount: explosionTotalDmg,
                source: 'synergy',
                color: HERO_DEFS[item.killerHeroId].color,
              });
            }
          } else {
            const item = this.pendingMutDetonations[mutCursor++]!;
            this.currentBurnExplosionGen = -1;
            this.currentMutDetonationGen = item.generation;
            this.burnExplosionsThisTick += 1;
            const genMult = item.generation === 0 ? 1.0 : 0.5;
            const effectiveScale = item.isBoss
              ? Math.max(item.hpScale, item.maxHp / 250)
              : item.hpScale;
            const scaledCap =
              MUT_CHAIN_DETONATION_CAP * Math.max(1, Math.pow(effectiveScale, 0.72) * 0.42);
            const explodeDmg =
              Math.min(scaledCap, item.maxHp * MUT_CHAIN_DETONATION_RATIO) * genMult;

            let explosionTotalDmg = 0;
            let firstVictimId = -1;
            const initialEnemyCount = this.enemies.length;
            for (let i = 0; i < initialEnemyCount; i++) {
              const other = this.enemies[i]!;
              if (other.hp <= 0 || other.leaked) continue;
              if (item.maxVictimEnemyId !== undefined && other.id >= item.maxVictimEnemyId) continue;
              if (distSq(other.x, other.y, item.x, item.y) <= mutRSq) {
                const otherWasBurning = other.burnTimer > 0;
                const otherDeathwardSealed =
                  otherWasBurning || other.freezeTimer > 0 || other.vulnTimer > 0;
                const res = this.applyDamageCore(
                  other,
                  explodeDmg,
                  item.killerHeroId,
                  item.killerInstanceId,
                  true,
                  0,
                  false,
                  0,
                  0,
                  false,
                  false,
                  true,
                  MUT_CHAIN_DETONATION_SHIELD_MULT,
                );
                if (res.finalDamage > 0) {
                  this.revealStealthOnHit(other, AOE_REVEAL_SEC);
                  explosionTotalDmg += res.finalDamage;
                  if (firstVictimId < 0) firstVictimId = other.id;
                }
                if (res.killed) {
                  this.onEnemyKilled(
                    other,
                    item.killerHeroId,
                    item.killerInstanceId,
                    otherWasBurning,
                    otherDeathwardSealed,
                  );
                }
              }
            }
            if (explosionTotalDmg > 0 && firstVictimId >= 0) {
              this.events.push({
                type: 'damage',
                tick: this.tick,
                heroId: item.killerHeroId,
                enemyId: firstVictimId,
                x: item.x,
                y: item.y,
                amount: explosionTotalDmg,
                source: 'synergy',
                color: HERO_DEFS[item.killerHeroId].color,
              });
            }
          }
        }
      } finally {
        this.pendingBurnExplosions.length = 0;
        this.pendingMutDetonations.length = 0;
        this.currentBurnExplosionGen = -1;
        this.currentMutDetonationGen = -1;
      }
    }
  }

  private applyBurn(
    enemy: EnemyInternal,
    layer: 'basic' | 'ult',
    duration: number,
    heroId: HeroId,
    heroInstanceId: number,
    starBurnMult = 1.0,
    timingScale = 1.0,
  ): void {
    const effDuration = duration * this.getEmberFrenzyDurationMult();
    if (layer === 'ult') {
      const dps = CHIZHU_ULT_BURN_DPS * starBurnMult * timingScale;
      if (enemy.ultBurnTimer <= 0) {
        enemy.ultBurnDps = dps;
        enemy.ultBurnTimer = effDuration;
        enemy.ultBurnTimingScale = timingScale;
        enemy.ultBurnHeroId = heroId;
        enemy.ultBurnHeroInstanceId = heroInstanceId;
      } else if (Math.abs(dps - enemy.ultBurnDps) <= EPS) {
        enemy.ultBurnTimer = Math.max(enemy.ultBurnTimer, effDuration);
        enemy.ultBurnTimingScale = Math.max(enemy.ultBurnTimingScale, timingScale);
        enemy.ultBurnHeroId = heroId;
        enemy.ultBurnHeroInstanceId = heroInstanceId;
      } else if (dps > enemy.ultBurnDps) {
        if (enemy.secondaryUltBurnTimer <= 0 || enemy.ultBurnDps > enemy.secondaryUltBurnDps + EPS) {
          enemy.secondaryUltBurnDps = enemy.ultBurnDps;
          enemy.secondaryUltBurnTimer = enemy.ultBurnTimer;
          enemy.secondaryUltBurnTimingScale = enemy.ultBurnTimingScale;
          enemy.secondaryUltBurnHeroId = enemy.ultBurnHeroId;
          enemy.secondaryUltBurnHeroInstanceId = enemy.ultBurnHeroInstanceId;
        } else if (Math.abs(enemy.ultBurnDps - enemy.secondaryUltBurnDps) <= EPS) {
          enemy.secondaryUltBurnTimer = Math.max(enemy.secondaryUltBurnTimer, enemy.ultBurnTimer);
          enemy.secondaryUltBurnTimingScale = Math.max(
            enemy.secondaryUltBurnTimingScale,
            enemy.ultBurnTimingScale,
          );
        }
        enemy.ultBurnDps = dps;
        enemy.ultBurnTimer = effDuration;
        enemy.ultBurnTimingScale = timingScale;
        enemy.ultBurnHeroId = heroId;
        enemy.ultBurnHeroInstanceId = heroInstanceId;
      } else {
        if (enemy.secondaryUltBurnTimer <= 0 || dps > enemy.secondaryUltBurnDps + EPS) {
          enemy.secondaryUltBurnDps = dps;
          enemy.secondaryUltBurnTimer = effDuration;
          enemy.secondaryUltBurnTimingScale = timingScale;
          enemy.secondaryUltBurnHeroId = heroId;
          enemy.secondaryUltBurnHeroInstanceId = heroInstanceId;
        } else if (Math.abs(dps - enemy.secondaryUltBurnDps) <= EPS) {
          enemy.secondaryUltBurnTimer = Math.max(enemy.secondaryUltBurnTimer, effDuration);
          enemy.secondaryUltBurnTimingScale = Math.max(enemy.secondaryUltBurnTimingScale, timingScale);
          enemy.secondaryUltBurnHeroId = heroId;
          enemy.secondaryUltBurnHeroInstanceId = heroInstanceId;
        }
      }
    } else {
      const dps = CHIZHU_BASIC_BURN_DPS * starBurnMult;
      if (enemy.basicBurnTimer <= 0) {
        enemy.basicBurnDps = dps;
        enemy.basicBurnTimer = effDuration;
        enemy.basicBurnHeroId = heroId;
        enemy.basicBurnHeroInstanceId = heroInstanceId;
      } else if (Math.abs(dps - enemy.basicBurnDps) <= EPS) {
        enemy.basicBurnTimer = Math.max(enemy.basicBurnTimer, effDuration);
        enemy.basicBurnHeroId = heroId;
        enemy.basicBurnHeroInstanceId = heroInstanceId;
      } else if (dps > enemy.basicBurnDps) {
        if (enemy.secondaryBasicBurnTimer <= 0 || enemy.basicBurnDps > enemy.secondaryBasicBurnDps + EPS) {
          enemy.secondaryBasicBurnDps = enemy.basicBurnDps;
          enemy.secondaryBasicBurnTimer = enemy.basicBurnTimer;
          enemy.secondaryBasicBurnHeroId = enemy.basicBurnHeroId;
          enemy.secondaryBasicBurnHeroInstanceId = enemy.basicBurnHeroInstanceId;
        } else if (Math.abs(enemy.basicBurnDps - enemy.secondaryBasicBurnDps) <= EPS) {
          enemy.secondaryBasicBurnTimer = Math.max(enemy.secondaryBasicBurnTimer, enemy.basicBurnTimer);
        }
        enemy.basicBurnDps = dps;
        enemy.basicBurnTimer = effDuration;
        enemy.basicBurnHeroId = heroId;
        enemy.basicBurnHeroInstanceId = heroInstanceId;
      } else {
        if (enemy.secondaryBasicBurnTimer <= 0 || dps > enemy.secondaryBasicBurnDps + EPS) {
          enemy.secondaryBasicBurnDps = dps;
          enemy.secondaryBasicBurnTimer = effDuration;
          enemy.secondaryBasicBurnHeroId = heroId;
          enemy.secondaryBasicBurnHeroInstanceId = heroInstanceId;
        } else if (Math.abs(dps - enemy.secondaryBasicBurnDps) <= EPS) {
          enemy.secondaryBasicBurnTimer = Math.max(enemy.secondaryBasicBurnTimer, effDuration);
          enemy.secondaryBasicBurnHeroId = heroId;
          enemy.secondaryBasicBurnHeroInstanceId = heroInstanceId;
        }
      }
    }
    this.syncEnemyDerivedBurn(enemy);
  }

  private syncEnemyDerivedBurn(enemy: EnemyInternal): void {
    const ultActive = enemy.ultBurnTimer > 0 ? enemy.ultBurnDps : 0;
    const basicActive = enemy.basicBurnTimer > 0 ? enemy.basicBurnDps : 0;
    if (ultActive > 0 && ultActive >= basicActive) {
      enemy.burnDps = ultActive;
      enemy.burnTimer = enemy.ultBurnTimer;
      enemy.burnHeroId = enemy.ultBurnHeroId;
      enemy.burnHeroInstanceId = enemy.ultBurnHeroInstanceId;
    } else if (basicActive > 0) {
      enemy.burnDps = basicActive;
      enemy.burnTimer = enemy.basicBurnTimer;
      enemy.burnHeroId = enemy.basicBurnHeroId;
      enemy.burnHeroInstanceId = enemy.basicBurnHeroInstanceId;
    } else {
      enemy.burnDps = 0;
      enemy.burnTimer = 0;
    }
  }

  private applyFrostSlow(enemy: EnemyInternal, ratio: number, duration: number): void {
    if (duration <= EPS || ratio <= EPS) return;
    if (enemy.frostSlowTimer <= 0 || ratio > enemy.frostSlowRatio + EPS) {
      enemy.frostSlowRatio = ratio;
      enemy.frostSlowTimer = duration;
    } else if (Math.abs(ratio - enemy.frostSlowRatio) <= EPS) {
      enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, duration);
    }
  }

  private applyUltSlow(enemy: EnemyInternal, ratio: number, duration: number): void {
    if (duration <= EPS || ratio <= EPS) return;
    if (enemy.ultSlowTimer <= 0 || ratio > enemy.ultSlowRatio + EPS) {
      enemy.ultSlowRatio = ratio;
      enemy.ultSlowTimer = duration;
    } else if (Math.abs(ratio - enemy.ultSlowRatio) <= EPS) {
      enemy.ultSlowTimer = Math.max(enemy.ultSlowTimer, duration);
    }
  }

  private syncEnemyDerivedSlow(enemy: EnemyInternal): void {
    let bestRatio = 0;
    let bestTimer = 0;
    if (enemy.frostSlowTimer > 0 && enemy.frostSlowRatio > bestRatio) {
      bestRatio = enemy.frostSlowRatio;
      bestTimer = enemy.frostSlowTimer;
    }
    if (enemy.ultSlowTimer > 0) {
      if (enemy.ultSlowRatio > bestRatio + EPS) {
        bestRatio = enemy.ultSlowRatio;
        bestTimer = enemy.ultSlowTimer;
      } else if (Math.abs(enemy.ultSlowRatio - bestRatio) <= EPS && enemy.ultSlowTimer > bestTimer) {
        bestTimer = enemy.ultSlowTimer;
      }
    }
    if (enemy.basicSlowTimer > 0) {
      if (enemy.basicSlowRatio > bestRatio + EPS) {
        bestRatio = enemy.basicSlowRatio;
        bestTimer = enemy.basicSlowTimer;
      } else if (Math.abs(enemy.basicSlowRatio - bestRatio) <= EPS && enemy.basicSlowTimer > bestTimer) {
        bestTimer = enemy.basicSlowTimer;
      }
    }
    // Boss ccResist also dampens slow magnitude (not just duration, which ground frost_seals refresh every tick)
    if (enemy.isBoss && bestRatio > 0 && enemy.ccResist > 0) {
      bestRatio *= Math.max(0.42, 1 - enemy.ccResist * 0.65);
    }
    enemy.slowRatio = bestRatio;
    enemy.slowTimer = bestTimer;
  }

  private syncEnemyDerivedVuln(enemy: EnemyInternal): void {
    const auraActive = enemy.auraVulnTimer > 0 ? enemy.auraVulnRatio : 0;
    const basicActive = enemy.basicVulnTimer > 0 ? enemy.basicVulnRatio : 0;
    if (auraActive > 0 && auraActive >= basicActive) {
      enemy.vulnRatio = auraActive;
      enemy.vulnTimer = enemy.auraVulnTimer;
    } else if (basicActive > 0) {
      enemy.vulnRatio = basicActive;
      enemy.vulnTimer = enemy.basicVulnTimer;
    } else {
      enemy.vulnRatio = 0;
      enemy.vulnTimer = 0;
    }
  }

  private isEnemyStealthed(enemy: EnemyInternal): boolean {
    return (enemy.stealthActive || enemy.veiledStealthTimer > 0) && enemy.revealedTimer <= 0;
  }

  private canHeroTargetEnemy(hero: HeroInternal, enemy: EnemyInternal): boolean {
    if (!this.isEnemyStealthed(enemy)) return true;
    return HERO_DEFS[hero.id].canDetectStealth || this.cachedBonuses.teamStealthDetect;
  }

  private selectBasicAttackTarget(hero: HeroInternal): EnemyInternal | null {
    const rSq = hero.effectiveRange * hero.effectiveRange;
    let best: EnemyInternal | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (!this.canHeroTargetEnemy(hero, enemy)) continue;
      if (distSq(hero.x, hero.y, enemy.x, enemy.y) <= rSq) {
        if (
          !best ||
          enemy.progress > best.progress ||
          (enemy.progress === best.progress && enemy.id < best.id)
        ) {
          best = enemy;
        }
      }
    }
    return best;
  }

  private selectLeadingEnemy(): EnemyInternal | null {
    let best: EnemyInternal | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (
        !best ||
        enemy.progress > best.progress ||
        (enemy.progress === best.progress && enemy.id < best.id)
      ) {
        best = enemy;
      }
    }
    return best;
  }

  private selectClusterUltTarget(
    radius: number,
    weightByDanger: boolean,
    minSetupSec = 0,
    usePreviewCache = false,
  ): EnemyInternal | null {
    let previewCacheKey = '';
    if (usePreviewCache) {
      if (
        this.previewClusterCacheTick !== this.tick ||
        this.previewClusterCacheEnemyCount !== this.enemies.length ||
        this.previewClusterCacheUltCasts !== this.stats.ultCasts
      ) {
        this.previewClusterCache.clear();
        this.previewClusterCacheTick = this.tick;
        this.previewClusterCacheEnemyCount = this.enemies.length;
        this.previewClusterCacheUltCasts = this.stats.ultCasts;
      }
      const resFlag = this.ultResonanceTimer > 0 && !this.ultResonanceComboUsed ? 1 : 0;
      previewCacheKey = `${Math.round(radius * 10)}|${weightByDanger ? 1 : 0}|${minSetupSec}|${resFlag}`;
      if (this.previewClusterCache.has(previewCacheKey)) {
        return this.previewClusterCache.get(previewCacheKey) ?? null;
      }
    }

    const alive = this.clusterAliveScratch;
    alive.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp > 0 && !e.leaked) alive.push(e);
    }
    if (alive.length === 0) {
      if (usePreviewCache) this.previewClusterCache.set(previewCacheKey, null);
      return null;
    }

    // Cap candidate scan for 400-enemy 60fps performance while always keeping determinism
    const stride = alive.length > 64 ? Math.ceil(alive.length / 64) : 1;
    const rSq = radius * radius;
    const resonanceSetupBonus =
      this.ultResonanceTimer > 0 && !this.ultResonanceComboUsed ? 2.2 : 0;
    let best: EnemyInternal | null = null;
    let bestScore = -1;
    let bestProgressSum = -1;

    for (let i = 0; i < alive.length; i += stride) {
      const cand = alive[i]!;
      let score = 0;
      let progressSum = 0;

      for (let j = 0; j < alive.length; j++) {
        const other = alive[j]!;
        if (distSq(cand.x, cand.y, other.x, other.y) <= rSq) {
          const w = other.isSummon ? 0.5 : 1.0;
          const baseScore = weightByDanger ? w * (1 + 1.5 * other.dangerRatio) : w;
          const setupMult = other.ultSetupTimer > minSetupSec ? 1 + resonanceSetupBonus : 1.0;
          score += baseScore * setupMult;
          progressSum += other.progress * w;
        }
      }

      const better =
        !best ||
        score > bestScore + EPS ||
        (Math.abs(score - bestScore) <= EPS && progressSum > bestProgressSum + EPS) ||
        (Math.abs(score - bestScore) <= EPS &&
          Math.abs(progressSum - bestProgressSum) <= EPS &&
          cand.progress > best.progress) ||
        (Math.abs(score - bestScore) <= EPS &&
          Math.abs(progressSum - bestProgressSum) <= EPS &&
          cand.progress === best.progress &&
          cand.id < best.id);

      if (better) {
        best = cand;
        bestScore = score;
        bestProgressSum = progressSum;
      }
    }

    alive.length = 0;
    if (usePreviewCache) this.previewClusterCache.set(previewCacheKey, best);
    return best;
  }

  private addHeroEnergy(hero: HeroInternal, amount: number, allowOvercharge = false): void {
    if (amount <= 0) return;
    if (!allowOvercharge) {
      if (hero.energy >= hero.maxEnergy) return;
      hero.energy = Math.min(hero.maxEnergy, hero.energy + amount);
      if (hero.maxEnergy - hero.energy <= EPS) {
        hero.energy = hero.maxEnergy;
      }
      return;
    }

    const overCap = this.getMaxOvercharge(hero);
    if (hero.energy < hero.maxEnergy) {
      const toFull = hero.maxEnergy - hero.energy;
      if (amount <= toFull) {
        hero.energy += amount;
      } else {
        const excess = amount - toFull;
        hero.energy = Math.min(overCap, hero.maxEnergy + excess * OVERCHARGE_RATE_MULT);
      }
    } else {
      hero.energy = Math.min(overCap, hero.energy + amount * OVERCHARGE_RATE_MULT);
    }
    if (Math.abs(hero.maxEnergy - hero.energy) <= EPS) {
      hero.energy = hero.maxEnergy;
    }
  }

  private syncHeroSlotGeometry(hero: HeroInternal, slotIndex: number): void {
    const slotDef = this.mapDef.slots[slotIndex]!;
    hero.slotIndex = slotDef.index;
    hero.x = slotDef.x;
    hero.y = slotDef.y;
    hero.terrain = slotDef.terrain;
    hero.effectiveRange = this.computeEffectiveRange(hero.id, slotDef.terrain, slotIndex);
  }

  private findHeroByInstance(instanceId: number, fallbackHeroId: HeroId): HeroInternal | null {
    if (instanceId > 0) {
      for (let i = 0; i < this.slots.length; i++) {
        const h = this.slots[i];
        if (h && h.instanceId === instanceId) return h;
      }
    }
    for (let i = 0; i < this.slots.length; i++) {
      const h = this.slots[i];
      if (h && h.id === fallbackHeroId) return h;
    }
    return null;
  }

  private findAliveEnemyById(id: number): EnemyInternal | null {
    const enemy = this.enemyById.get(id);
    return enemy && enemy.hp > 0 && !enemy.leaked ? enemy : null;
  }

  private pruneEnemies(): void {
    if (this.enemies.length === 0) return;
    let write = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp > 0 && !e.leaked) {
        this.enemies[write++] = e;
      } else {
        this.enemyById.delete(e.id);
      }
    }
    this.enemies.length = write;
  }

  private recomputeSynergies(): void {
    const uniqueHeroIds = new Set<HeroId>();
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) uniqueHeroIds.add(hero.id);
    }

    const runeTags = this.cachedRuneBonuses.bonusTagCounts;
    const counts: Record<Tag, number> = {
      焰: this.bonusTagCounts.焰 + runeTags.焰,
      霜: this.bonusTagCounts.霜 + runeTags.霜,
      锋: this.bonusTagCounts.锋 + runeTags.锋,
      盾: this.bonusTagCounts.盾 + runeTags.盾,
      星: this.bonusTagCounts.星 + runeTags.星,
      影: this.bonusTagCounts.影 + runeTags.影,
    };

    for (const heroId of uniqueHeroIds) {
      const tags = HERO_DEFS[heroId].tags;
      counts[tags[0]] += 1;
      counts[tags[1]] += 1;
    }

    this.cachedSynergies = ALL_TAGS.map((tag) => {
      const count = counts[tag];
      const activeTier: 0 | 2 | 4 | 6 = count >= 6 ? 6 : count >= 4 ? 4 : count >= 2 ? 2 : 0;
      const nextTier: 2 | 4 | 6 | null = count >= 6 ? null : count >= 4 ? 6 : count >= 2 ? 4 : 2;
      return { tag, count, activeTier, nextTier };
    });
    this.cachedBonuses = computeSynergyBonuses(this.cachedSynergies);
    this.renderWaveSnap = null;
    if (this.mapDef.id === 'mirror_crossing') {
      this.refreshDeployedHeroRanges();
    }
  }

  private cloneHero(hero: HeroInternal): HeroState {
    return {
      instanceId: hero.instanceId,
      id: hero.id,
      star: hero.star,
      slotIndex: hero.slotIndex,
      x: hero.x,
      y: hero.y,
      terrain: hero.terrain,
      effectiveRange: hero.effectiveRange,
      energy: hero.energy,
      maxEnergy: hero.maxEnergy,
      maxOvercharge: this.getMaxOvercharge(hero),
      attackCooldown: hero.attackCooldown,
      facingAngle: hero.facingAngle,
      totalDamage: hero.totalDamage,
      kills: hero.kills,
      ultCasts: hero.ultCasts,
    };
  }

  private cloneEnemy(enemy: EnemyInternal): EnemyState {
    return {
      id: enemy.id,
      type: enemy.type,
      x: enemy.x,
      y: enemy.y,
      angle: enemy.angle,
      progress: enemy.progress,
      dangerRatio: enemy.dangerRatio,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      shield: enemy.shield,
      maxShield: enemy.maxShield,
      speed: enemy.speed,
      armor: enemy.armor,
      effectiveArmor: enemy.effectiveArmor,
      leakDamage: enemy.leakDamage,
      radius: enemy.radius,
      isFlying: enemy.isFlying,
      isStealth: this.isEnemyStealthed(enemy),
      revealedTimer: enemy.revealedTimer,
      isElite: enemy.isElite,
      isBoss: enemy.isBoss,
      isSummon: enemy.isSummon,
      hasteTimer: enemy.hasteTimer,
      bossTelegraphTimer: enemy.bossTelegraphTimer,
      bossSkillName: ENEMY_DEFS[enemy.type].bossSkillName ?? '',
      slowRatio: enemy.slowRatio,
      slowTimer: enemy.slowTimer,
      freezeTimer: enemy.freezeTimer,
      burnDps: enemy.burnDps,
      burnTimer: enemy.burnTimer,
      armorBreakTimer: enemy.armorBreakTimer,
      vulnRatio: enemy.vulnRatio,
      vulnTimer: enemy.vulnTimer,
      ultSetupTimer: enemy.ultSetupTimer,
      ccResist: enemy.ccResist,
      veiledTimer: enemy.veiledStealthTimer,
      hasDeathward:
        this.difficultyDef.deathwardShieldRatio > 0 &&
        !enemy.isSummon &&
        (enemy.isElite || enemy.spawnedWithShield),
    };
  }

  private cloneProjectile(proj: ProjectileInternal): ProjectileState {
    return {
      id: proj.id,
      heroId: proj.heroId,
      heroInstanceId: proj.heroInstanceId,
      slotIndex: proj.slotIndex,
      color: proj.color,
      x: proj.x,
      y: proj.y,
      targetId: proj.targetId,
      targetX: proj.targetX,
      targetY: proj.targetY,
      speed: proj.speed,
      damage: proj.damage,
      splashRadius: proj.splashRadius,
      aoeDamageMult: proj.aoeDamageMult,
    };
  }

  private cloneZone(zone: ActiveZoneInternal): ActiveZoneState {
    return {
      id: zone.id,
      kind: zone.kind,
      heroId: zone.heroId,
      color: zone.color,
      x: zone.x,
      y: zone.y,
      angle: zone.angle,
      radius: zone.radius,
      remaining: zone.remaining,
      duration: zone.duration,
    };
  }
}
