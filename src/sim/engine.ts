import { ENEMY_DEFS } from './data/enemies';
import { getHeroEffectiveRange, HERO_DEFS, STAR_MULTIPLIERS, STARTER_HERO_IDS } from './data/heroes';
import { computeSynergyBonuses } from './data/synergies';
import { M0_WAVES } from './data/waves';
import { getTerrainBonus, PATH_TOTAL_LENGTH, RUNE_SLOTS, samplePath } from './map';
import { SeededRng } from './rng';
import {
  ALL_TAGS,
  DT,
  type ActiveZoneState,
  type DamageSource,
  type EnemyId,
  type EnemyState,
  type GamePhase,
  type HeroId,
  type HeroStar,
  type HeroState,
  type ProjectileState,
  type RecordedCommand,
  type RuneColor,
  type RunelineSimOptions,
  type SimCommand,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
  type SynergyBonuses,
  type SynergyStatus,
  type Tag,
  type TerrainType,
  type ZoneKind,
} from './types';

const EPS = 1e-9;
const DEFAULT_SEED = 20261128;
const INITIAL_BASE_HP = 20;
const INITIAL_HERO_ENERGY = 28;
const CARRYOVER_ENERGY_MIN = 22;
const CARRYOVER_ENERGY_MAX = 55;
const MAX_BENCH_SIZE = 6;
const NEAR_GATE_DANGER_RATIO = 0.7;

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
const LINYAN_ULT_VULN_RATIO = 0.3;
const LINYAN_ULT_LINGER_SEC = 0.4;

const BURN_EVENT_INTERVAL_TICKS = 15;
const BURN_EXPLODE_RADIUS = 92;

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
  dangerRatio: number;
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  effectiveArmor: number;
  leakDamage: number;
  radius: number;
  basicSlowRatio: number;
  basicSlowTimer: number;
  frostSlowTimer: number;
  slowRatio: number;
  slowTimer: number;
  freezeTimer: number;
  basicBurnTimer: number;
  ultBurnTimer: number;
  burnDps: number;
  burnTimer: number;
  burnHeroId: HeroId;
  burnHeroInstanceId: number;
  burnEventAccum: number;
  burnEventTicks: number;
  armorBreakTimer: number;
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
}

interface SpawnEntry {
  readonly spawnTime: number;
  readonly enemyId: EnemyId;
  readonly hpScale: number;
  readonly order: number;
}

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

export class RunelineSim {
  readonly seed: number;
  private readonly options: RunelineSimOptions;
  private readonly rng: SeededRng;
  private tick = 0;
  private phase: GamePhase = 'prep';
  private wave = 1;
  private readonly totalWaves: number = M0_WAVES.length;
  private waveTime = 0;
  private baseHp = INITIAL_BASE_HP;
  private readonly maxBaseHp = INITIAL_BASE_HP;
  private gateShield = 0;

  private readonly slots: (HeroInternal | null)[] = RUNE_SLOTS.map(() => null);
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

  private enemies: EnemyInternal[] = [];
  private projectiles: ProjectileInternal[] = [];
  private zones: ActiveZoneInternal[] = [];

  private spawnQueue: SpawnEntry[] = [];
  private spawnCursor = 0;

  private nextHeroInstanceId = 1;
  private nextEnemyId = 1;
  private nextProjectileId = 1;
  private nextZoneId = 1;

  private readonly stats = {
    enemiesKilled: 0,
    enemiesLeaked: 0,
    totalDamage: 0,
    ultCasts: 0,
  };

  private readonly commandLog: RecordedCommand[] = [];
  private events: SimEvent[] = [];

  constructor(seed = DEFAULT_SEED, options: RunelineSimOptions = {}) {
    this.seed = seed >>> 0;
    this.options = {
      starterHeroes: options.starterHeroes ? [...options.starterHeroes] : undefined,
      bonusTagCounts: options.bonusTagCounts ? { ...options.bonusTagCounts } : undefined,
    };
    this.rng = new SeededRng(this.seed);

    if (options.bonusTagCounts) {
      for (const tag of ALL_TAGS) {
        this.bonusTagCounts[tag] = options.bonusTagCounts[tag] ?? 0;
      }
    }

    const starters = options.starterHeroes ?? STARTER_HERO_IDS;
    for (let i = 0; i < starters.length; i++) {
      this.recruitHero(starters[i]!);
    }

    this.recomputeSynergies();
  }

  /**
   * Adds a 1★ hero copy onto the first open board slot (or bench if full)
   * and performs automatic 3-of-a-kind cascading star merges (3×1★→2★, 3×2★→3★).
   */
  recruitHero(heroId: HeroId): RecruitResult {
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
      case 'swap_slot':
        return this.handleSwapSlot(command.fromSlot, command.toSlot);
      case 'deploy_bench':
        return this.handleDeployBench(command.benchIndex, command.slotIndex);
      case 'move_to_bench':
        return this.handleMoveToBench(command.slotIndex);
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

    return {
      seed: this.seed,
      tick: this.tick,
      phase: this.phase,
      wave: this.wave,
      totalWaves: this.totalWaves,
      waveTime: this.waveTime,
      pendingSpawns: Math.max(0, this.spawnQueue.length - this.spawnCursor),
      baseHp: this.baseHp,
      maxBaseHp: this.maxBaseHp,
      gateShield: this.gateShield,
      slots,
      heroes,
      bench: this.bench.map((b) => ({
        instanceId: b.instanceId,
        id: b.id,
        star: b.star,
      })),
      enemies: this.enemies.map((e) => this.cloneEnemy(e)),
      projectiles: this.projectiles.map((p) => this.cloneProjectile(p)),
      zones: this.zones.map((z) => this.cloneZone(z)),
      synergies: this.cachedSynergies.map((s) => ({ ...s })),
      synergyBonuses: { ...this.cachedBonuses },
      stats: { ...this.stats },
    };
  }

  exportReplay(): SimReplay {
    const hasOptions =
      this.options.starterHeroes !== undefined || this.options.bonusTagCounts !== undefined;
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
              starterHeroes: this.options.starterHeroes
                ? [...this.options.starterHeroes]
                : undefined,
              bonusTagCounts: this.options.bonusTagCounts
                ? { ...this.options.bonusTagCounts }
                : undefined,
            },
          }
        : {}),
    };
  }

  static replay(replay: SimReplay): RunelineSim {
    if (!Number.isInteger(replay.totalTicks) || replay.totalTicks < 0) {
      throw new RangeError(`Invalid replay totalTicks: ${replay.totalTicks}`);
    }
    const ordered = [...replay.commands].sort((a, b) => a.tick - b.tick);
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i]!.tick;
      if (!Number.isInteger(t) || t < 0 || t > replay.totalTicks) {
        throw new RangeError(`Invalid replay command tick: ${t}`);
      }
    }

    const sim = new RunelineSim(replay.seed, replay.options);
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
    }

    return sim;
  }

  getStateHash(): string {
    let h = 0x811c9dc5;
    h = mixFnvInt(h, this.seed);
    h = mixFnvInt(h, this.tick);
    h = mixFnvStr(h, this.phase);
    h = mixFnvInt(h, this.wave);
    h = mixFnvInt(h, this.baseHp);
    h = mixFnvInt(h, this.gateShield);
    h = mixFnvInt(h, this.rng.getState());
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
    for (let i = 0; i < ALL_TAGS.length; i++) {
      h = mixFnvInt(h, this.bonusTagCounts[ALL_TAGS[i]!]);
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
      h = mixFnvFloat(h, e.hp);
      h = mixFnvFloat(h, e.maxHp);
      h = mixFnvFloat(h, e.basicSlowRatio);
      h = mixFnvFloat(h, e.basicSlowTimer);
      h = mixFnvFloat(h, e.frostSlowTimer);
      h = mixFnvFloat(h, e.slowRatio);
      h = mixFnvFloat(h, e.slowTimer);
      h = mixFnvFloat(h, e.freezeTimer);
      h = mixFnvFloat(h, e.basicBurnTimer);
      h = mixFnvFloat(h, e.ultBurnTimer);
      h = mixFnvFloat(h, e.burnDps);
      h = mixFnvFloat(h, e.burnTimer);
      h = mixFnvStr(h, e.burnHeroId);
      h = mixFnvInt(h, e.burnHeroInstanceId);
      h = mixFnvFloat(h, e.burnEventAccum);
      h = mixFnvInt(h, e.burnEventTicks);
      h = mixFnvFloat(h, e.armorBreakTimer);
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
    const slotDef = RUNE_SLOTS[slotIndex]!;
    const heroDef = HERO_DEFS[heroId];
    return {
      instanceId: existing ? existing.instanceId : this.nextHeroInstanceId++,
      id: heroId,
      star,
      slotIndex: slotDef.index,
      x: slotDef.x,
      y: slotDef.y,
      terrain: slotDef.terrain,
      effectiveRange: getHeroEffectiveRange(heroId, slotDef.terrain),
      energy: existing ? existing.energy : INITIAL_HERO_ENERGY,
      maxEnergy: heroDef.maxEnergy,
      attackCooldown: 0,
      attackCount: 0,
      facingAngle: -Math.PI / 2,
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

        // Prefer upgrading the earliest deployed board copy; otherwise the earliest bench copy
        let keepBoardSlot: number | null = null;
        let keepBenchIdx: number | null = null;
        let toRemove = 2;

        if (boardMatches.length > 0) {
          keepBoardSlot = boardMatches[0]!;
        } else {
          keepBenchIdx = benchMatches[0]!;
        }

        // Remove bench copies first (from back to preserve indices)
        for (let i = benchMatches.length - 1; i >= 0 && toRemove > 0; i--) {
          const idx = benchMatches[i]!;
          if (idx === keepBenchIdx) continue;
          this.bench.splice(idx, 1);
          if (keepBenchIdx !== null && idx < keepBenchIdx) {
            keepBenchIdx -= 1;
          }
          toRemove -= 1;
        }

        // Remove higher-indexed board copies if needed
        for (let i = boardMatches.length - 1; i >= 0 && toRemove > 0; i--) {
          const slotIdx = boardMatches[i]!;
          if (slotIdx === keepBoardSlot) continue;
          this.slots[slotIdx] = null;
          toRemove -= 1;
        }

        if (keepBoardSlot !== null) {
          const keeper = this.slots[keepBoardSlot]!;
          keeper.star = nextStar;
          highestStar = nextStar;
          targetSlot = keepBoardSlot;
          targetBench = null;
        } else if (keepBenchIdx !== null) {
          const keeper = this.bench[keepBenchIdx]!;
          keeper.star = nextStar;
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
      fromSlot >= RUNE_SLOTS.length ||
      toSlot < 0 ||
      toSlot >= RUNE_SLOTS.length ||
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
      slotIndex >= RUNE_SLOTS.length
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
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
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

  private handleStartWave(): boolean {
    if (this.phase !== 'prep') return false;
    const waveDef = M0_WAVES[this.wave - 1];
    if (!waveDef) return false;

    const queue: SpawnEntry[] = [];
    let order = 0;
    for (let g = 0; g < waveDef.groups.length; g++) {
      const group = waveDef.groups[g]!;
      for (let i = 0; i < group.count; i++) {
        queue.push({
          spawnTime: group.startTime + i * group.interval,
          enemyId: group.enemyId,
          hpScale: group.hpScale,
          order: order++,
        });
      }
    }
    queue.sort((a, b) => a.spawnTime - b.spawnTime || a.order - b.order);

    this.spawnQueue = queue;
    this.spawnCursor = 0;
    this.waveTime = 0;
    this.phase = 'wave';

    this.recomputeSynergies();
    if (this.cachedBonuses.waveStartShield > 0) {
      this.gateShield = Math.max(this.gateShield, this.cachedBonuses.waveStartShield);
    }

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        hero.attackCooldown = 0;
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

  private handleCastUlt(slotIndex: number): boolean {
    if (this.phase !== 'wave') return false;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
      return false;
    }
    const hero = this.slots[slotIndex];
    if (!hero || hero.energy + EPS < hero.maxEnergy) return false;
    if (this.enemies.length === 0) return false;

    hero.energy = 0;
    hero.ultCasts += 1;
    this.stats.ultCasts += 1;

    // 盾(4) synergy: casting ult grants gate shield up to cap without shrinking existing shield
    if (
      this.cachedBonuses.ultGateShieldGain > 0 &&
      this.cachedBonuses.maxGateShield > 0 &&
      this.gateShield < this.cachedBonuses.maxGateShield
    ) {
      this.gateShield = Math.min(
        this.cachedBonuses.maxGateShield,
        this.gateShield + this.cachedBonuses.ultGateShieldGain,
      );
    }

    // 星(4) synergy: casting ult grants energy to all OTHER allies
    if (this.cachedBonuses.ultAllyEnergyGrant > 0) {
      this.grantAlliesEnergy(hero.instanceId, this.cachedBonuses.ultAllyEnergyGrant);
    }

    this.executeHeroUlt(hero);
    this.pruneEnemies();

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'cast_ult', slotIndex },
    });
    this.checkWaveClear();
    return true;
  }

  private grantAlliesEnergy(excludeInstanceId: number, amount: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const ally = this.slots[i];
      if (ally && ally.instanceId !== excludeInstanceId) {
        this.addHeroEnergy(ally, amount);
      }
    }
  }

  private addGateShield(amount: number): void {
    const cap = Math.max(6, this.cachedBonuses.maxGateShield);
    if (this.gateShield < cap) {
      this.gateShield = Math.min(cap, this.gateShield + amount);
    }
  }

  private executeHeroUlt(hero: HeroInternal): void {
    const def = HERO_DEFS[hero.id];
    const bonus = getTerrainBonus(hero.terrain);
    const starMult = STAR_MULTIPLIERS[hero.star].ult;
    const ultScale = bonus.aoeDamageMult * starMult * this.cachedBonuses.ultDamageMult;
    const isFrostHero = def.tags.includes('霜');
    const radius = def.ultRadius * (isFrostHero ? this.cachedBonuses.frostUltRadiusMult : 1.0);
    const kbMult = this.cachedBonuses.knockbackMult;
    const ctrlMult = this.cachedBonuses.controlDurationMult;

    // Delayed telegraph fire ult for Chizhu
    if (hero.id === 'chizhu') {
      const target = this.selectClusterUltTarget(radius, false);
      if (!target) return;
      hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);
      this.emitUltCast(hero, target.x, target.y, radius);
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
        aoeDamageMult: ultScale,
      });
      return;
    }

    // Select center point cleanly based on hero archetype
    const prefersLeading =
      hero.id === 'jinge' ||
      hero.id === 'luodun' ||
      hero.id === 'hanfeng' ||
      hero.id === 'yingfeng' ||
      hero.id === 'xuanpan' ||
      hero.id === 'moyu';
    const target = prefersLeading
      ? this.selectLeadingEnemy()
      : this.selectClusterUltTarget(radius, isFrostHero);
    if (!target) return;

    const cx = target.x;
    const cy = target.y;
    const targetAngle = target.angle;
    hero.facingAngle = Math.atan2(cy - hero.y, cx - hero.x);
    this.emitUltCast(hero, cx, cy, radius);

    const rSq = radius * radius;
    let hitCount = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (distSq(enemy.x, enemy.y, cx, cy) > rSq) continue;
      hitCount += 1;

      switch (hero.id) {
        case 'jinge': {
          this.applyDamage(enemy, JINGE_ULT_DAMAGE * ultScale, hero.id, hero.instanceId, 'ult', true);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, JINGE_ULT_KNOCKBACK * kbMult);
            this.applyArmorBreak(enemy, JINGE_ULT_ARMOR_BREAK_SEC);
          }
          break;
        }
        case 'linyan': {
          this.applyDamage(enemy, LINYAN_ULT_DAMAGE * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            enemy.freezeTimer = Math.max(enemy.freezeTimer, LINYAN_ULT_FREEZE_SEC * ctrlMult);
            enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, LINYAN_ULT_LINGER_SEC);
            enemy.vulnRatio = Math.max(enemy.vulnRatio, LINYAN_ULT_VULN_RATIO);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'yanzhui': {
          // Deals burst + detonates remaining burn damage immediately
          const detonateBurn = enemy.burnTimer > 0 ? enemy.burnDps * enemy.burnTimer * 0.9 : 0;
          this.applyDamage(
            enemy,
            (125 * ultScale) + detonateBurn * this.cachedBonuses.burnDamageMult,
            hero.id,
            hero.instanceId,
            'ult',
            false,
          );
          if (enemy.hp > 0) {
            this.applyBurn(enemy, 'ult', 3.5, hero.id, hero.instanceId);
          }
          break;
        }
        case 'luodun': {
          this.applyDamage(enemy, 115 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 115 * kbMult);
            this.applyBurn(enemy, 'ult', 3.5, hero.id, hero.instanceId);
          }
          break;
        }
        case 'jinsha': {
          this.applyDamage(enemy, 135 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyBurn(enemy, 'ult', 3.5, hero.id, hero.instanceId);
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.25);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, 3.5);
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
            this.applyArmorBreak(enemy, 3.5);
          }
          break;
        }
        case 'bingzhang': {
          this.applyDamage(enemy, 85 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.knockbackEnemy(enemy, 100 * kbMult);
            enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.0 * ctrlMult);
            enemy.basicSlowRatio = Math.max(enemy.basicSlowRatio, 0.45);
            enemy.basicSlowTimer = Math.max(enemy.basicSlowTimer, 2.5 * ctrlMult);
            this.syncEnemyDerivedSlow(enemy);
          }
          break;
        }
        case 'shuangxing': {
          this.applyDamage(enemy, 80 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.2 * ctrlMult);
            enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, LINYAN_ULT_LINGER_SEC);
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.25);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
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
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.2);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, 3.5);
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
            this.applyArmorBreak(enemy, 4.0);
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.3);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, 4.0);
          }
          break;
        }
        case 'yexing': {
          this.applyDamage(enemy, 135 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.3);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, 3.5);
          }
          break;
        }
        case 'shuangzhu': {
          this.applyDamage(enemy, 130 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.0 * ctrlMult);
            this.applyBurn(enemy, 'ult', 3.5, hero.id, hero.instanceId);
          }
          break;
        }
        case 'chiwei': {
          this.applyDamage(enemy, 155 * ultScale, hero.id, hero.instanceId, 'ult', false);
          if (enemy.hp > 0) {
            this.applyArmorBreak(enemy, 3.5);
            this.applyBurn(enemy, 'ult', 3.5, hero.id, hero.instanceId);
          }
          break;
        }
      }
    }

    // Secondary hero-specific utility effects on ult cast
    if (hero.id === 'luodun' || hero.id === 'bingzhang') {
      this.addGateShield(2);
    } else if (hero.id === 'xuanpan') {
      this.addGateShield(2);
      this.grantAlliesEnergy(hero.instanceId, 20);
    } else if (hero.id === 'shuangxing') {
      this.grantAlliesEnergy(hero.instanceId, 10);
    }

    // Hero-specific ult refunds
    if (hero.id === 'xingren' && hitCount >= 4) {
      this.addHeroEnergy(hero, 25);
    } else if (hero.id === 'chiwei' && hitCount >= 3) {
      this.addHeroEnergy(hero, 25);
    }

    // 星(6) synergy refund on hitting >= 4 enemies
    if (this.cachedBonuses.ultMultiHitRefundRatio > 0 && hitCount >= 4) {
      this.addHeroEnergy(hero, hero.maxEnergy * this.cachedBonuses.ultMultiHitRefundRatio);
    }

    // Visual zone spawning
    if (hero.id === 'linyan' || hero.id === 'shuangxing' || hero.id === 'shuangzhu') {
      const dur = hero.id === 'linyan' ? LINYAN_ULT_ZONE_SEC : hero.id === 'shuangxing' ? 3.2 : 3.0;
      this.zones.push({
        id: this.nextZoneId++,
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
      });
    } else if (hero.id === 'moyu' || hero.id === 'yexing') {
      const dur = hero.id === 'moyu' ? 4.0 : 3.5;
      this.zones.push({
        id: this.nextZoneId++,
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
    });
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

  private knockbackEnemy(enemy: EnemyInternal, distance: number): void {
    enemy.progress = Math.max(0, enemy.progress - distance);
    const sample = samplePath(enemy.progress);
    enemy.x = sample.x;
    enemy.y = sample.y;
    enemy.angle = sample.angle;
    enemy.dangerRatio = PATH_TOTAL_LENGTH > 0 ? enemy.progress / PATH_TOTAL_LENGTH : 0;
  }

  private applyArmorBreak(enemy: EnemyInternal, duration: number): void {
    enemy.armorBreakTimer = Math.max(enemy.armorBreakTimer, duration);
    enemy.effectiveArmor = 0;
  }

  private stepOnce(): void {
    if (this.phase === 'victory' || this.phase === 'defeat') return;

    this.tick += 1;
    if (this.phase !== 'wave') return;

    this.processSpawns();
    this.waveTime += DT;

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
      this.spawnEnemy(entry.enemyId, entry.hpScale);
    }
  }

  private spawnEnemy(enemyId: EnemyId, hpScale: number): void {
    const def = ENEMY_DEFS[enemyId];
    const start = samplePath(0);
    const maxHp = Math.round(def.maxHp * hpScale);
    this.enemies.push({
      id: this.nextEnemyId++,
      type: enemyId,
      x: start.x,
      y: start.y,
      angle: start.angle,
      progress: 0,
      dangerRatio: 0,
      hp: maxHp,
      maxHp,
      speed: def.speed,
      armor: def.armor,
      effectiveArmor: def.armor,
      leakDamage: def.leakDamage,
      radius: def.radius,
      basicSlowRatio: 0,
      basicSlowTimer: 0,
      frostSlowTimer: 0,
      slowRatio: 0,
      slowTimer: 0,
      freezeTimer: 0,
      basicBurnTimer: 0,
      ultBurnTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      burnHeroId: 'chizhu',
      burnHeroInstanceId: 0,
      burnEventAccum: 0,
      burnEventTicks: 0,
      armorBreakTimer: 0,
      vulnRatio: 0,
      vulnTimer: 0,
      leaked: false,
    });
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

  private updateAuraZones(): void {
    if (this.zones.length === 0) return;
    const remainingZones: ActiveZoneInternal[] = [];

    for (let i = 0; i < this.zones.length; i++) {
      const zone = this.zones[i]!;
      if (zone.kind !== 'frost_seal' && zone.kind !== 'shadow_seal') {
        remainingZones.push(zone);
        continue;
      }

      const rSq = zone.radius * zone.radius;
      for (let j = 0; j < this.enemies.length; j++) {
        const enemy = this.enemies[j]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, zone.x, zone.y) <= rSq) {
          if (zone.kind === 'frost_seal') {
            enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, LINYAN_ULT_LINGER_SEC);
            enemy.vulnRatio = Math.max(enemy.vulnRatio, LINYAN_ULT_VULN_RATIO);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
            this.syncEnemyDerivedSlow(enemy);
          } else {
            enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.3);
            enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
            if (zone.heroId === 'moyu') {
              this.applyArmorBreak(enemy, LINYAN_ULT_LINGER_SEC);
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
    const rawDamage = CHIZHU_ULT_DAMAGE * zone.aoeDamageMult;
    let hitCount = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (distSq(enemy.x, enemy.y, zone.x, zone.y) <= rSq) {
        hitCount += 1;
        this.applyDamage(enemy, rawDamage, zone.heroId, zone.heroInstanceId, 'ult', false);
        if (enemy.hp > 0) {
          this.applyBurn(enemy, 'ult', CHIZHU_ULT_BURN_SEC, zone.heroId, zone.heroInstanceId);
        }
      }
    }

    // 星(6) synergy refund for delayed fire ult hitting >= 4 enemies
    if (this.cachedBonuses.ultMultiHitRefundRatio > 0 && hitCount >= 4) {
      const caster = this.findHeroByInstance(zone.heroInstanceId, zone.heroId);
      if (caster) {
        this.addHeroEnergy(caster, caster.maxEnergy * this.cachedBonuses.ultMultiHitRefundRatio);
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
    });
  }

  private updateEnemies(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;

      if (enemy.burnTimer > 0) {
        const tickDur = Math.min(DT, enemy.burnTimer);
        const burnRaw = enemy.burnDps * tickDur * this.cachedBonuses.burnDamageMult;
        const result = this.applyDamageCore(
          enemy,
          burnRaw,
          enemy.burnHeroId,
          enemy.burnHeroInstanceId,
          false,
          this.cachedBonuses.burnArmorIgnore,
          false,
        );
        enemy.burnEventAccum += result.finalDamage;
        enemy.burnEventTicks += 1;

        if (enemy.ultBurnTimer > 0) {
          enemy.ultBurnTimer = Math.max(0, enemy.ultBurnTimer - DT);
          if (enemy.ultBurnTimer <= EPS) enemy.ultBurnTimer = 0;
        }
        if (enemy.basicBurnTimer > 0) {
          enemy.basicBurnTimer = Math.max(0, enemy.basicBurnTimer - DT);
          if (enemy.basicBurnTimer <= EPS) enemy.basicBurnTimer = 0;
        }
        this.syncEnemyDerivedBurn(enemy);

        const diedFromBurn = result.killed;
        const shouldFlush =
          diedFromBurn || enemy.burnTimer === 0 || enemy.burnEventTicks >= BURN_EVENT_INTERVAL_TICKS;
        if (shouldFlush && enemy.burnEventAccum > 0) {
          this.events.push({
            type: 'damage',
            tick: this.tick,
            heroId: enemy.burnHeroId,
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            amount: enemy.burnEventAccum,
            source: 'burn',
            color: HERO_DEFS[enemy.burnHeroId].color,
          });
          enemy.burnEventAccum = 0;
          enemy.burnEventTicks = 0;
        }
        if (diedFromBurn) {
          this.onEnemyKilled(enemy, enemy.burnHeroId, enemy.burnHeroInstanceId, true);
          continue;
        }
      }

      if (enemy.freezeTimer <= 0) {
        const effectiveSpeed = enemy.speed * (1 - enemy.slowRatio);
        enemy.progress += effectiveSpeed * DT;
        if (enemy.progress >= PATH_TOTAL_LENGTH) {
          const exit = samplePath(PATH_TOTAL_LENGTH);
          enemy.x = exit.x;
          enemy.y = exit.y;
          enemy.angle = exit.angle;
          enemy.progress = PATH_TOTAL_LENGTH;
          enemy.dangerRatio = 1;
          enemy.leaked = true;

          let incomingLeak = enemy.leakDamage;
          if (this.cachedBonuses.halveLeakDamage) {
            incomingLeak = Math.max(1, Math.floor(incomingLeak / 2));
          }
          const absorbed = Math.min(this.gateShield, incomingLeak);
          this.gateShield -= absorbed;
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
          const sample = samplePath(enemy.progress);
          enemy.x = sample.x;
          enemy.y = sample.y;
          enemy.angle = sample.angle;
          enemy.dangerRatio = PATH_TOTAL_LENGTH > 0 ? enemy.progress / PATH_TOTAL_LENGTH : 0;
        }
      }

      if (enemy.freezeTimer > 0) {
        enemy.freezeTimer = Math.max(0, enemy.freezeTimer - DT);
        if (enemy.freezeTimer <= EPS) enemy.freezeTimer = 0;
      }
      if (enemy.basicSlowTimer > 0) {
        enemy.basicSlowTimer = Math.max(0, enemy.basicSlowTimer - DT);
        if (enemy.basicSlowTimer <= EPS) {
          enemy.basicSlowTimer = 0;
          enemy.basicSlowRatio = 0;
        }
      }
      if (enemy.frostSlowTimer > 0) {
        enemy.frostSlowTimer = Math.max(0, enemy.frostSlowTimer - DT);
        if (enemy.frostSlowTimer <= EPS) enemy.frostSlowTimer = 0;
      }
      if (enemy.armorBreakTimer > 0) {
        enemy.armorBreakTimer = Math.max(0, enemy.armorBreakTimer - DT);
        if (enemy.armorBreakTimer <= EPS) enemy.armorBreakTimer = 0;
      }
      if (enemy.vulnTimer > 0) {
        enemy.vulnTimer = Math.max(0, enemy.vulnTimer - DT);
        if (enemy.vulnTimer <= EPS) {
          enemy.vulnTimer = 0;
          enemy.vulnRatio = 0;
        }
      }

      enemy.effectiveArmor = enemy.armorBreakTimer > 0 ? 0 : enemy.armor;
      this.syncEnemyDerivedSlow(enemy);
    }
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

    this.projectiles = this.projectiles.filter((p) => !p.consumed);
  }

  private resolveProjectileImpact(proj: ProjectileInternal): void {
    const ctrlMult = this.cachedBonuses.controlDurationMult;
    const fourthBonus = proj.isFourthHit ? 1 + this.cachedBonuses.fourthHitBonusRatio : 1.0;

    if (proj.splashRadius > 0) {
      const rSq = proj.splashRadius * proj.splashRadius;
      const baseSplash = proj.damage * proj.aoeDamageMult * fourthBonus;
      let hitCount = 0;

      for (let i = 0; i < this.enemies.length; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, proj.x, proj.y) <= rSq) {
          hitCount += 1;
          const source: DamageSource = enemy.id === proj.targetId ? 'basic' : 'splash';
          let rawDamage = baseSplash;

          if (proj.heroId === 'jinsha' && enemy.burnTimer > 0 && enemy.hp < enemy.maxHp * 0.5) {
            rawDamage *= 1.35;
          } else if (
            proj.heroId === 'shuangzhu' &&
            enemy.burnTimer > 0 &&
            (enemy.slowTimer > 0 || enemy.freezeTimer > 0)
          ) {
            rawDamage *= 1.4;
          } else if (proj.heroId === 'chiwei' && enemy.effectiveArmor > 0) {
            rawDamage *= 1.2;
          }

          this.applyDamage(
            enemy,
            rawDamage,
            proj.heroId,
            proj.heroInstanceId,
            source,
            proj.ignoreArmor || proj.isFourthHit,
            true,
          );
          if (enemy.hp > 0) {
            this.applyHeroBasicOnHitEffects(proj, enemy, ctrlMult);
          }
        }
      }

      if (proj.heroId === 'yexing' && hitCount >= 2) {
        const caster = this.findHeroByInstance(proj.heroInstanceId, proj.heroId);
        if (caster) {
          this.addHeroEnergy(
            caster,
            3 * getTerrainBonus(caster.terrain).energyRateMult * this.cachedBonuses.energyRateMult,
          );
        }
      }
      return;
    }

    const target = this.findAliveEnemyById(proj.targetId);
    if (!target) return;

    let rawDamage = proj.damage * fourthBonus;
    let extraPen = 0;
    let extraCritChance = 0;
    let minCritMult = 0;

    if (proj.heroId === 'jinge') {
      const effectiveArmor = target.armorBreakTimer > 0 ? 0 : target.armor;
      if (effectiveArmor > 0 || target.hp > target.maxHp * JINGE_PASSIVE_HP_THRESHOLD) {
        rawDamage *= JINGE_PASSIVE_MULT;
      }
    } else if (proj.heroId === 'linyan') {
      if (target.slowTimer > 0 || target.freezeTimer > 0) {
        rawDamage *= LINYAN_PASSIVE_MULT;
      }
    } else if (proj.heroId === 'yanzhui') {
      if (target.burnTimer > 0) {
        rawDamage *= 1.2;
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
    }

    this.applyDamage(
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
    );

    if (target.hp > 0) {
      this.applyHeroBasicOnHitEffects(proj, target, ctrlMult);
    }
  }

  private applyHeroBasicOnHitEffects(
    proj: ProjectileInternal,
    enemy: EnemyInternal,
    ctrlMult: number,
  ): void {
    const id = proj.heroId;
    if (
      id === 'chizhu' ||
      id === 'yanzhui' ||
      id === 'luodun' ||
      id === 'jinsha' ||
      id === 'shuangzhu' ||
      id === 'chiwei'
    ) {
      this.applyBurn(enemy, 'basic', CHIZHU_BASIC_BURN_SEC, id, proj.heroInstanceId);
    }

    if (id === 'linyan') {
      this.applyBasicSlow(enemy, LINYAN_BASIC_SLOW_RATIO, LINYAN_BASIC_SLOW_SEC * ctrlMult);
    } else if (id === 'hanfeng' || id === 'shuangxing') {
      this.applyBasicSlow(enemy, 0.25, 1.8 * ctrlMult);
    } else if (id === 'bingzhang' || id === 'shuangzhu') {
      this.applyBasicSlow(enemy, 0.3, 1.8 * ctrlMult);
    } else if (id === 'xuanpan') {
      this.applyArmorBreak(enemy, 1.5);
    } else if (id === 'moyu') {
      enemy.vulnRatio = Math.max(enemy.vulnRatio, 0.15);
      enemy.vulnTimer = Math.max(enemy.vulnTimer, 2.5);
    }

    // 霜(4) synergy: 20% chance on basic hit to apply 0.5s brittle freeze
    if (this.cachedBonuses.basicBrittleChance > 0 && enemy.freezeTimer <= 0) {
      if (this.rng.next() < this.cachedBonuses.basicBrittleChance) {
        enemy.freezeTimer = Math.max(enemy.freezeTimer, 0.5 * ctrlMult);
      }
    }
  }

  private applyBasicSlow(enemy: EnemyInternal, ratio: number, duration: number): void {
    enemy.basicSlowRatio = Math.max(enemy.basicSlowRatio, ratio);
    enemy.basicSlowTimer = Math.max(enemy.basicSlowTimer, duration);
    this.syncEnemyDerivedSlow(enemy);
  }

  private updateHeroes(): void {
    const teamAtkSpeedMult = this.cachedBonuses.attackSpeedMult;
    const teamEnergyRateMult = this.cachedBonuses.energyRateMult;

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (!hero) continue;

      const def = HERO_DEFS[hero.id];
      const bonus = getTerrainBonus(hero.terrain);
      const starMult = STAR_MULTIPLIERS[hero.star];
      const totalEnergyRate = bonus.energyRateMult * teamEnergyRateMult;

      this.addHeroEnergy(hero, def.passiveEnergyPerSec * totalEnergyRate * DT);

      if (hero.attackCooldown > 0) {
        hero.attackCooldown = Math.max(0, hero.attackCooldown - DT);
        if (hero.attackCooldown <= EPS) hero.attackCooldown = 0;
      }

      if (hero.attackCooldown === 0) {
        const target = this.selectBasicAttackTarget(hero);
        if (target) {
          const effectiveInterval = def.attackInterval / (starMult.attackSpeed * teamAtkSpeedMult);
          hero.attackCooldown = effectiveInterval;
          hero.attackCount += 1;
          hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);

          const isStarArrow = hero.id === 'xingren' && hero.attackCount % 3 === 0;
          const isFourthHit =
            this.cachedBonuses.fourthHitBonusRatio > 0 && hero.attackCount % 4 === 0;
          const damage = def.damage * starMult.damage * (isStarArrow ? 1.45 : 1.0);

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
            splashRadius: def.splashRadius,
            aoeDamageMult: def.splashRadius > 0 ? bonus.aoeDamageMult : 1.0,
            ignoreArmor: isStarArrow,
            isFourthHit,
            consumed: false,
          });

          this.addHeroEnergy(hero, def.energyPerAttack * totalEnergyRate);
          if (hero.id === 'chizhu' && target.burnTimer > 0) {
            this.addHeroEnergy(hero, CHIZHU_PASSIVE_BONUS_ENERGY * totalEnergyRate);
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

    this.events.push({
      type: 'wave_cleared',
      tick: this.tick,
      wave: this.wave,
      baseHp: this.baseHp,
    });

    if (this.wave >= this.totalWaves) {
      this.phase = 'victory';
      this.events.push({
        type: 'game_over',
        tick: this.tick,
        victory: true,
        wave: this.wave,
        baseHp: this.baseHp,
      });
      return;
    }

    this.wave += 1;
    this.phase = 'prep';
    this.waveTime = 0;

    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        hero.energy = Math.max(CARRYOVER_ENERGY_MIN, Math.min(CARRYOVER_ENERGY_MAX, hero.energy));
        hero.attackCooldown = 0;
      }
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
  ): number {
    const wasBurning = enemy.burnTimer > 0;
    const isDirectHit = source !== 'burn' && source !== 'synergy';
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
    );
    if (result.finalDamage <= 0) return 0;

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

    if (result.killed) {
      this.onEnemyKilled(enemy, heroId, heroInstanceId, wasBurning);
    }

    return result.dealt;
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
  ): { dealt: number; finalDamage: number; killed: boolean; isCrit: boolean } {
    if (enemy.hp <= 0 || enemy.leaked || rawDamage <= 0) {
      return { dealt: 0, finalDamage: 0, killed: false, isCrit: false };
    }

    const syn = this.cachedBonuses;
    let dmg = rawDamage;

    // 霜(2) vs controlled target damage bonus
    const isControlled = enemy.slowTimer > 0 || enemy.freezeTimer > 0;
    if (isControlled && syn.vsControlledDamageMult > 1) {
      dmg *= syn.vsControlledDamageMult;
    }

    // 霜(6) brittle current-HP bonus damage on direct hits (excluded for DoT burn ticks)
    if (isControlled && syn.controlledHitCurrentHpRatio > 0 && isDirectHit) {
      dmg += enemy.hp * syn.controlledHitCurrentHpRatio;
    }

    // 盾(4/6) near-gate bonus damage
    if (enemy.dangerRatio >= NEAR_GATE_DANGER_RATIO && syn.nearGateDamageMult > 1) {
      dmg *= syn.nearGateDamageMult;
    }

    // 影(2) low-HP bonus damage
    if (enemy.hp < enemy.maxHp * 0.5 && syn.lowHpDamageMult > 1) {
      dmg *= syn.lowHpDamageMult;
    }

    // Critical strike (锋6 / 影4 / 影6 / 影锋 passive)
    let isCrit = false;
    const totalCritChance = Math.min(0.95, syn.critChance + extraCritChance);
    if (canCrit && totalCritChance > 0 && this.rng.next() < totalCritChance) {
      isCrit = true;
      dmg *= Math.max(syn.critMult, minCritMult);
    }

    // Armor mitigation with armor penetration
    const baseArmor = enemy.armorBreakTimer > 0 ? 0 : enemy.armor;
    const totalPen = Math.min(1, syn.armorPenetration + extraArmorPen);
    const effectiveArmor = baseArmor * (1 - totalPen);
    let finalDamage = ignoreArmor ? dmg : dmg * (100 / (100 + effectiveArmor));
    // Dynamic vulnerability including 霜(4) extra frozen vulnerability ONLY while frozen
    const dynamicVuln = enemy.vulnRatio + (enemy.freezeTimer > 0 ? syn.frozenExtraVuln : 0);
    finalDamage *= 1 + dynamicVuln;

    let dealt = Math.min(enemy.hp, finalDamage);
    enemy.hp -= dealt;

    // 影(6) execute threshold — credit executed HP into dealt & totals consistently
    if (enemy.hp > EPS && syn.executeThreshold > 0 && enemy.hp / enemy.maxHp <= syn.executeThreshold) {
      const execExtra = enemy.hp;
      enemy.hp = 0;
      dealt += execExtra;
      finalDamage += execExtra;
    }

    const hero = this.findHeroByInstance(heroInstanceId, heroId);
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

    // 影(4) synergy: kill grants energy to killer
    if (this.cachedBonuses.killEnergyGrant > 0) {
      const killer = this.findHeroByInstance(killerInstanceId, killerHeroId);
      if (killer) {
        this.addHeroEnergy(killer, this.cachedBonuses.killEnergyGrant);
      }
    }

    // 焰(4) synergy: burning enemies explode on death and spread burn
    if (wasBurning && this.cachedBonuses.burnDeathExplodeRatio > 0) {
      const explodeDmg = enemy.maxHp * this.cachedBonuses.burnDeathExplodeRatio;
      const rSq = BURN_EXPLODE_RADIUS * BURN_EXPLODE_RADIUS;
      for (let i = 0; i < this.enemies.length; i++) {
        const other = this.enemies[i]!;
        if (other.id === enemy.id || other.hp <= 0 || other.leaked) continue;
        if (distSq(other.x, other.y, enemy.x, enemy.y) <= rSq) {
          this.applyDamage(other, explodeDmg, killerHeroId, killerInstanceId, 'synergy', false);
          if (other.hp > 0) {
            this.applyBurn(other, 'basic', CHIZHU_BASIC_BURN_SEC, killerHeroId, killerInstanceId);
          }
        }
      }
    }
  }

  private applyBurn(
    enemy: EnemyInternal,
    layer: 'basic' | 'ult',
    duration: number,
    heroId: HeroId,
    heroInstanceId: number,
  ): void {
    if (layer === 'ult') {
      enemy.ultBurnTimer = Math.max(enemy.ultBurnTimer, duration);
      enemy.burnHeroId = heroId;
      enemy.burnHeroInstanceId = heroInstanceId;
    } else {
      enemy.basicBurnTimer = Math.max(enemy.basicBurnTimer, duration);
      if (enemy.ultBurnTimer <= 0) {
        enemy.burnHeroId = heroId;
        enemy.burnHeroInstanceId = heroInstanceId;
      }
    }
    this.syncEnemyDerivedBurn(enemy);
  }

  private syncEnemyDerivedBurn(enemy: EnemyInternal): void {
    if (enemy.ultBurnTimer > 0) {
      enemy.burnDps = CHIZHU_ULT_BURN_DPS;
      enemy.burnTimer = enemy.ultBurnTimer;
    } else if (enemy.basicBurnTimer > 0) {
      enemy.burnDps = CHIZHU_BASIC_BURN_DPS;
      enemy.burnTimer = enemy.basicBurnTimer;
    } else {
      enemy.burnDps = 0;
      enemy.burnTimer = 0;
    }
  }

  private syncEnemyDerivedSlow(enemy: EnemyInternal): void {
    if (enemy.frostSlowTimer > 0) {
      enemy.slowRatio = LINYAN_ULT_SLOW_RATIO;
      enemy.slowTimer = enemy.frostSlowTimer;
    } else if (enemy.basicSlowTimer > 0) {
      enemy.slowRatio = enemy.basicSlowRatio > 0 ? enemy.basicSlowRatio : LINYAN_BASIC_SLOW_RATIO;
      enemy.slowTimer = enemy.basicSlowTimer;
    } else {
      enemy.slowRatio = 0;
      enemy.slowTimer = 0;
    }
  }

  private selectBasicAttackTarget(hero: HeroInternal): EnemyInternal | null {
    const rSq = hero.effectiveRange * hero.effectiveRange;
    let best: EnemyInternal | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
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

  private selectClusterUltTarget(radius: number, weightByDanger: boolean): EnemyInternal | null {
    const alive: EnemyInternal[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp > 0 && !e.leaked) alive.push(e);
    }
    if (alive.length === 0) return null;

    // Cap candidate scan for 400-enemy 60fps performance while always keeping determinism
    const stride = alive.length > 64 ? Math.ceil(alive.length / 64) : 1;
    const rSq = radius * radius;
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
          score += weightByDanger ? 1 + 1.5 * other.dangerRatio : 1;
          progressSum += other.progress;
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

    return best;
  }

  private addHeroEnergy(hero: HeroInternal, amount: number): void {
    if (amount <= 0) return;
    hero.energy = Math.min(hero.maxEnergy, hero.energy + amount);
    if (hero.maxEnergy - hero.energy <= EPS) {
      hero.energy = hero.maxEnergy;
    }
  }

  private syncHeroSlotGeometry(hero: HeroInternal, slotIndex: number): void {
    const slotDef = RUNE_SLOTS[slotIndex]!;
    hero.slotIndex = slotDef.index;
    hero.x = slotDef.x;
    hero.y = slotDef.y;
    hero.terrain = slotDef.terrain;
    hero.effectiveRange = getHeroEffectiveRange(hero.id, slotDef.terrain);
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
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.id === id) {
        return enemy.hp > 0 && !enemy.leaked ? enemy : null;
      }
    }
    return null;
  }

  private pruneEnemies(): void {
    if (this.enemies.length === 0) return;
    let hasRemoved = false;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp <= 0 || e.leaked) {
        hasRemoved = true;
        break;
      }
    }
    if (hasRemoved) {
      this.enemies = this.enemies.filter((e) => e.hp > 0 && !e.leaked);
    }
  }

  private recomputeSynergies(): void {
    const uniqueHeroIds = new Set<HeroId>();
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) uniqueHeroIds.add(hero.id);
    }

    const counts: Record<Tag, number> = {
      焰: this.bonusTagCounts.焰,
      霜: this.bonusTagCounts.霜,
      锋: this.bonusTagCounts.锋,
      盾: this.bonusTagCounts.盾,
      星: this.bonusTagCounts.星,
      影: this.bonusTagCounts.影,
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
      speed: enemy.speed,
      armor: enemy.armor,
      effectiveArmor: enemy.effectiveArmor,
      leakDamage: enemy.leakDamage,
      radius: enemy.radius,
      slowRatio: enemy.slowRatio,
      slowTimer: enemy.slowTimer,
      freezeTimer: enemy.freezeTimer,
      burnDps: enemy.burnDps,
      burnTimer: enemy.burnTimer,
      armorBreakTimer: enemy.armorBreakTimer,
      vulnRatio: enemy.vulnRatio,
      vulnTimer: enemy.vulnTimer,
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
