import { ENEMY_DEFS } from './data/enemies';
import { getHeroEffectiveRange, HERO_DEFS, STARTER_HERO_IDS } from './data/heroes';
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
  type HeroState,
  type ProjectileState,
  type RecordedCommand,
  type RuneColor,
  type SimCommand,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
  type SynergyStatus,
  type Tag,
  type TerrainType,
  type ZoneKind,
} from './types';

const EPS = 1e-9;
const DEFAULT_SEED = 20261128;
const INITIAL_BASE_HP = 20;
const INITIAL_HERO_ENERGY = 35;
const CARRYOVER_ENERGY_MIN = 25;
const CARRYOVER_ENERGY_MAX = 60;

const JINGE_PASSIVE_MULT = 1.35;
const JINGE_PASSIVE_HP_THRESHOLD = 0.7;
const JINGE_ULT_DAMAGE = 165;
const JINGE_ULT_RADIUS = HERO_DEFS.jinge.ultRadius;
const JINGE_ULT_KNOCKBACK = 145;
const JINGE_ULT_ARMOR_BREAK_SEC = 4.5;
const JINGE_ULT_FLASH_SEC = 0.45;

const CHIZHU_BASIC_BURN_DPS = 10;
const CHIZHU_BASIC_BURN_SEC = 3.0;
const CHIZHU_PASSIVE_BONUS_ENERGY = 6;
const CHIZHU_ULT_TELEGRAPH_SEC = 0.25;
const CHIZHU_ULT_RADIUS = HERO_DEFS.chizhu.ultRadius;
const CHIZHU_ULT_DAMAGE = 140;
const CHIZHU_ULT_BURN_DPS = 24;
const CHIZHU_ULT_BURN_SEC = 4.0;

const LINYAN_BASIC_SLOW_RATIO = 0.35;
const LINYAN_BASIC_SLOW_SEC = 2.2;
const LINYAN_PASSIVE_MULT = 1.25;
const LINYAN_ULT_RADIUS = HERO_DEFS.linyan.ultRadius;
const LINYAN_ULT_DAMAGE = 55;
const LINYAN_ULT_FREEZE_SEC = 1.3;
const LINYAN_ULT_ZONE_SEC = 3.8;
const LINYAN_ULT_SLOW_RATIO = 0.6;
const LINYAN_ULT_VULN_RATIO = 0.3;
const LINYAN_ULT_LINGER_SEC = 0.4;

const BURN_EVENT_INTERVAL_TICKS = 15;

interface HeroInternal {
  id: HeroId;
  slotIndex: number;
  x: number;
  y: number;
  terrain: TerrainType;
  effectiveRange: number;
  energy: number;
  maxEnergy: number;
  attackCooldown: number;
  facingAngle: number;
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
  consumed: boolean;
}

interface ActiveZoneInternal {
  id: number;
  kind: ZoneKind;
  heroId: HeroId;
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
  private readonly rng: SeededRng;
  private tick = 0;
  private phase: GamePhase = 'prep';
  private wave = 1;
  private readonly totalWaves: number = M0_WAVES.length;
  private waveTime = 0;
  private baseHp = INITIAL_BASE_HP;
  private readonly maxBaseHp = INITIAL_BASE_HP;

  private readonly slots: (HeroInternal | null)[] = RUNE_SLOTS.map(() => null);
  private enemies: EnemyInternal[] = [];
  private projectiles: ProjectileInternal[] = [];
  private zones: ActiveZoneInternal[] = [];

  private spawnQueue: SpawnEntry[] = [];
  private spawnCursor = 0;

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

  constructor(seed = DEFAULT_SEED) {
    this.seed = seed >>> 0;
    this.rng = new SeededRng(this.seed);

    for (let i = 0; i < STARTER_HERO_IDS.length; i++) {
      const heroId = STARTER_HERO_IDS[i]!;
      const slotDef = RUNE_SLOTS[i]!;
      const heroDef = HERO_DEFS[heroId];
      this.slots[i] = {
        id: heroId,
        slotIndex: slotDef.index,
        x: slotDef.x,
        y: slotDef.y,
        terrain: slotDef.terrain,
        effectiveRange: getHeroEffectiveRange(heroId, slotDef.terrain),
        energy: INITIAL_HERO_ENERGY,
        maxEnergy: heroDef.maxEnergy,
        attackCooldown: 0,
        facingAngle: -Math.PI / 2,
        totalDamage: 0,
        kills: 0,
        ultCasts: 0,
      };
    }
  }

  issueCommand(command: SimCommand): boolean {
    switch (command.type) {
      case 'swap_slot':
        return this.handleSwapSlot(command.fromSlot, command.toSlot);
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
      if (h) {
        heroes.push(h);
      }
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
      slots,
      heroes,
      enemies: this.enemies.map((e) => this.cloneEnemy(e)),
      projectiles: this.projectiles.map((p) => this.cloneProjectile(p)),
      zones: this.zones.map((z) => this.cloneZone(z)),
      synergies: this.computeSynergies(),
      stats: { ...this.stats },
    };
  }

  exportReplay(): SimReplay {
    return {
      seed: this.seed,
      totalTicks: this.tick,
      commands: this.commandLog.map((entry) => ({
        tick: entry.tick,
        command: { ...entry.command },
      })),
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

    const sim = new RunelineSim(replay.seed);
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
    h = mixFnvInt(h, this.rng.getState());
    h = mixFnvFloat(h, this.waveTime);
    h = mixFnvInt(h, this.spawnCursor);
    h = mixFnvInt(h, this.nextEnemyId);
    h = mixFnvInt(h, this.nextProjectileId);
    h = mixFnvInt(h, this.nextZoneId);
    h = mixFnvInt(h, this.stats.enemiesKilled);
    h = mixFnvInt(h, this.stats.enemiesLeaked);
    h = mixFnvFloat(h, this.stats.totalDamage);
    h = mixFnvInt(h, this.stats.ultCasts);

    h = mixFnvInt(h, this.slots.length);
    for (let i = 0; i < this.slots.length; i++) {
      h = mixFnvInt(h, i);
      const hero = this.slots[i];
      if (!hero) {
        h = mixFnvInt(h, 0);
      } else {
        h = mixFnvStr(h, hero.id);
        h = mixFnvFloat(h, hero.energy);
        h = mixFnvFloat(h, hero.attackCooldown);
        h = mixFnvFloat(h, hero.facingAngle);
        h = mixFnvFloat(h, hero.totalDamage);
        h = mixFnvInt(h, hero.kills);
        h = mixFnvInt(h, hero.ultCasts);
      }
    }

    h = mixFnvInt(h, this.enemies.length);
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      h = mixFnvInt(h, e.id);
      h = mixFnvStr(h, e.type);
      h = mixFnvFloat(h, e.progress);
      h = mixFnvFloat(h, e.hp);
      h = mixFnvFloat(h, e.basicSlowTimer);
      h = mixFnvFloat(h, e.frostSlowTimer);
      h = mixFnvFloat(h, e.slowRatio);
      h = mixFnvFloat(h, e.slowTimer);
      h = mixFnvFloat(h, e.freezeTimer);
      h = mixFnvFloat(h, e.basicBurnTimer);
      h = mixFnvFloat(h, e.ultBurnTimer);
      h = mixFnvFloat(h, e.burnDps);
      h = mixFnvFloat(h, e.burnTimer);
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
      h = mixFnvFloat(h, p.x);
      h = mixFnvFloat(h, p.y);
      h = mixFnvInt(h, p.targetId);
      h = mixFnvFloat(h, p.targetX);
      h = mixFnvFloat(h, p.targetY);
      h = mixFnvFloat(h, p.damage);
      h = mixFnvFloat(h, p.aoeDamageMult);
    }

    h = mixFnvInt(h, this.zones.length);
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i]!;
      h = mixFnvInt(h, z.id);
      h = mixFnvStr(h, z.kind);
      h = mixFnvFloat(h, z.x);
      h = mixFnvFloat(h, z.y);
      h = mixFnvFloat(h, z.radius);
      h = mixFnvFloat(h, z.remaining);
      h = mixFnvFloat(h, z.aoeDamageMult);
    }

    return (h >>> 0).toString(16).padStart(8, '0');
  }

  private handleSwapSlot(fromSlot: number, toSlot: number): boolean {
    if (this.phase !== 'prep') {
      return false;
    }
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
    if (!fromHero && !toHero) {
      return false;
    }

    this.slots[fromSlot] = toHero;
    this.slots[toSlot] = fromHero;

    if (fromHero) {
      this.syncHeroSlotGeometry(fromHero, toSlot);
    }
    if (toHero) {
      this.syncHeroSlotGeometry(toHero, fromSlot);
    }

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'swap_slot', fromSlot, toSlot },
    });
    return true;
  }

  private handleStartWave(): boolean {
    if (this.phase !== 'prep') {
      return false;
    }
    const waveDef = M0_WAVES[this.wave - 1];
    if (!waveDef) {
      return false;
    }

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
    if (this.phase !== 'wave') {
      return false;
    }
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
      return false;
    }
    const hero = this.slots[slotIndex];
    if (!hero || hero.energy + EPS < hero.maxEnergy) {
      return false;
    }
    if (this.enemies.length === 0) {
      return false;
    }

    hero.energy = 0;
    hero.ultCasts += 1;
    this.stats.ultCasts += 1;

    this.executeHeroUlt(hero);
    this.pruneEnemies();

    this.commandLog.push({
      tick: this.tick,
      command: { type: 'cast_ult', slotIndex },
    });
    this.checkWaveClear();
    return true;
  }

  private executeHeroUlt(hero: HeroInternal): void {
    const def = HERO_DEFS[hero.id];
    const bonus = getTerrainBonus(hero.terrain);

    if (hero.id === 'jinge') {
      const leader = this.selectLeadingEnemy();
      if (!leader) return;

      const cx = leader.x;
      const cy = leader.y;
      const slashAngle = leader.angle;
      hero.facingAngle = Math.atan2(cy - hero.y, cx - hero.x);

      this.events.push({
        type: 'ult_cast',
        tick: this.tick,
        heroId: hero.id,
        slotIndex: hero.slotIndex,
        x: hero.x,
        y: hero.y,
        targetX: cx,
        targetY: cy,
        radius: JINGE_ULT_RADIUS,
        color: def.color,
        ultName: def.ultName,
      });

      const rSq = JINGE_ULT_RADIUS * JINGE_ULT_RADIUS;
      const rawDamage = JINGE_ULT_DAMAGE * bonus.aoeDamageMult;
      let hitCount = 0;

      for (let i = 0; i < this.enemies.length; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, cx, cy) <= rSq) {
          hitCount += 1;
          this.applyDamage(enemy, rawDamage, hero.id, 'ult', true);
          if (enemy.hp > 0) {
            enemy.progress = Math.max(0, enemy.progress - JINGE_ULT_KNOCKBACK);
            const sample = samplePath(enemy.progress);
            enemy.x = sample.x;
            enemy.y = sample.y;
            enemy.angle = sample.angle;
            enemy.dangerRatio = PATH_TOTAL_LENGTH > 0 ? enemy.progress / PATH_TOTAL_LENGTH : 0;
            enemy.armorBreakTimer = Math.max(enemy.armorBreakTimer, JINGE_ULT_ARMOR_BREAK_SEC);
            enemy.effectiveArmor = 0;
          }
        }
      }

      this.zones.push({
        id: this.nextZoneId++,
        kind: 'gold_slash_flash',
        heroId: hero.id,
        color: def.color,
        x: cx,
        y: cy,
        angle: slashAngle,
        radius: JINGE_ULT_RADIUS,
        remaining: JINGE_ULT_FLASH_SEC,
        duration: JINGE_ULT_FLASH_SEC,
        aoeDamageMult: bonus.aoeDamageMult,
      });

      this.events.push({
        type: 'ult_impact',
        tick: this.tick,
        heroId: hero.id,
        x: cx,
        y: cy,
        radius: JINGE_ULT_RADIUS,
        hitCount,
        color: def.color,
      });
      return;
    }

    if (hero.id === 'chizhu') {
      const target = this.selectChizhuUltTarget();
      if (!target) return;

      const cx = target.x;
      const cy = target.y;
      hero.facingAngle = Math.atan2(cy - hero.y, cx - hero.x);

      this.events.push({
        type: 'ult_cast',
        tick: this.tick,
        heroId: hero.id,
        slotIndex: hero.slotIndex,
        x: hero.x,
        y: hero.y,
        targetX: cx,
        targetY: cy,
        radius: CHIZHU_ULT_RADIUS,
        color: def.color,
        ultName: def.ultName,
      });

      this.zones.push({
        id: this.nextZoneId++,
        kind: 'ult_telegraph_fire',
        heroId: hero.id,
        color: def.color,
        x: cx,
        y: cy,
        angle: 0,
        radius: CHIZHU_ULT_RADIUS,
        remaining: CHIZHU_ULT_TELEGRAPH_SEC,
        duration: CHIZHU_ULT_TELEGRAPH_SEC,
        aoeDamageMult: bonus.aoeDamageMult,
      });
      return;
    }

    // linyan: 玄冰封途
    const target = this.selectLinyanUltTarget();
    if (!target) return;

    const cx = target.x;
    const cy = target.y;
    hero.facingAngle = Math.atan2(cy - hero.y, cx - hero.x);

    this.events.push({
      type: 'ult_cast',
      tick: this.tick,
      heroId: hero.id,
      slotIndex: hero.slotIndex,
      x: hero.x,
      y: hero.y,
      targetX: cx,
      targetY: cy,
      radius: LINYAN_ULT_RADIUS,
      color: def.color,
      ultName: def.ultName,
    });

    const rSq = LINYAN_ULT_RADIUS * LINYAN_ULT_RADIUS;
    const rawDamage = LINYAN_ULT_DAMAGE * bonus.aoeDamageMult;
    let hitCount = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;
      if (enemy.hp <= 0 || enemy.leaked) continue;
      if (distSq(enemy.x, enemy.y, cx, cy) <= rSq) {
        hitCount += 1;
        this.applyDamage(enemy, rawDamage, hero.id, 'ult', false);
        if (enemy.hp > 0) {
          enemy.freezeTimer = Math.max(enemy.freezeTimer, LINYAN_ULT_FREEZE_SEC);
          enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, LINYAN_ULT_LINGER_SEC);
          enemy.vulnRatio = Math.max(enemy.vulnRatio, LINYAN_ULT_VULN_RATIO);
          enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
          this.syncEnemyDerivedSlow(enemy);
        }
      }
    }

    this.zones.push({
      id: this.nextZoneId++,
      kind: 'frost_seal',
      heroId: hero.id,
      color: def.color,
      x: cx,
      y: cy,
      angle: 0,
      radius: LINYAN_ULT_RADIUS,
      remaining: LINYAN_ULT_ZONE_SEC,
      duration: LINYAN_ULT_ZONE_SEC,
      aoeDamageMult: bonus.aoeDamageMult,
    });

    this.events.push({
      type: 'ult_impact',
      tick: this.tick,
      heroId: hero.id,
      x: cx,
      y: cy,
      radius: LINYAN_ULT_RADIUS,
      hitCount,
      color: def.color,
    });
  }

  private stepOnce(): void {
    if (this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }

    this.tick += 1;
    if (this.phase !== 'wave') {
      return;
    }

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

    this.updateFrostZones();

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
      if (zone.kind === 'frost_seal') {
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

  private updateFrostZones(): void {
    if (this.zones.length === 0) return;
    const remainingZones: ActiveZoneInternal[] = [];

    for (let i = 0; i < this.zones.length; i++) {
      const zone = this.zones[i]!;
      if (zone.kind !== 'frost_seal') {
        remainingZones.push(zone);
        continue;
      }

      const rSq = zone.radius * zone.radius;
      for (let j = 0; j < this.enemies.length; j++) {
        const enemy = this.enemies[j]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, zone.x, zone.y) <= rSq) {
          enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, LINYAN_ULT_LINGER_SEC);
          enemy.vulnRatio = Math.max(enemy.vulnRatio, LINYAN_ULT_VULN_RATIO);
          enemy.vulnTimer = Math.max(enemy.vulnTimer, LINYAN_ULT_LINGER_SEC);
          this.syncEnemyDerivedSlow(enemy);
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
        this.applyDamage(enemy, rawDamage, zone.heroId, 'ult', false);
        if (enemy.hp > 0) {
          this.applyBurn(enemy, 'ult', CHIZHU_ULT_BURN_SEC, zone.heroId);
        }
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
        const burnRaw = enemy.burnDps * tickDur;
        const result = this.applyDamageCore(enemy, burnRaw, enemy.burnHeroId, false);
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
          this.emitEnemyKilled(enemy, enemy.burnHeroId);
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

          this.baseHp = Math.max(0, this.baseHp - enemy.leakDamage);
          this.stats.enemiesLeaked += 1;
          this.events.push({
            type: 'enemy_leaked',
            tick: this.tick,
            enemyId: enemy.id,
            enemyType: enemy.type,
            x: exit.x,
            y: exit.y,
            damage: enemy.leakDamage,
            remainingHp: this.baseHp,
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
        if (enemy.basicSlowTimer <= EPS) enemy.basicSlowTimer = 0;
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
    if (proj.splashRadius > 0) {
      const rSq = proj.splashRadius * proj.splashRadius;
      const rawDamage = proj.damage * proj.aoeDamageMult;
      for (let i = 0; i < this.enemies.length; i++) {
        const enemy = this.enemies[i]!;
        if (enemy.hp <= 0 || enemy.leaked) continue;
        if (distSq(enemy.x, enemy.y, proj.x, proj.y) <= rSq) {
          const source: DamageSource = enemy.id === proj.targetId ? 'basic' : 'splash';
          this.applyDamage(enemy, rawDamage, proj.heroId, source, false);
          if (enemy.hp > 0 && proj.heroId === 'chizhu') {
            this.applyBurn(enemy, 'basic', CHIZHU_BASIC_BURN_SEC, proj.heroId);
          }
        }
      }
      return;
    }

    const target = this.findAliveEnemyById(proj.targetId);
    if (!target) return;

    let rawDamage = proj.damage;
    if (proj.heroId === 'jinge') {
      const effectiveArmor = target.armorBreakTimer > 0 ? 0 : target.armor;
      if (effectiveArmor > 0 || target.hp > target.maxHp * JINGE_PASSIVE_HP_THRESHOLD) {
        rawDamage *= JINGE_PASSIVE_MULT;
      }
    } else if (proj.heroId === 'linyan') {
      if (target.slowTimer > 0 || target.freezeTimer > 0) {
        rawDamage *= LINYAN_PASSIVE_MULT;
      }
    }

    this.applyDamage(target, rawDamage, proj.heroId, 'basic', false);

    if (proj.heroId === 'linyan' && target.hp > 0) {
      target.basicSlowTimer = Math.max(target.basicSlowTimer, LINYAN_BASIC_SLOW_SEC);
      this.syncEnemyDerivedSlow(target);
    }
  }

  private updateHeroes(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (!hero) continue;

      const def = HERO_DEFS[hero.id];
      const bonus = getTerrainBonus(hero.terrain);

      this.addHeroEnergy(hero, def.passiveEnergyPerSec * bonus.energyRateMult * DT);

      if (hero.attackCooldown > 0) {
        hero.attackCooldown = Math.max(0, hero.attackCooldown - DT);
        if (hero.attackCooldown <= EPS) hero.attackCooldown = 0;
      }

      if (hero.attackCooldown === 0) {
        const target = this.selectBasicAttackTarget(hero);
        if (target) {
          hero.attackCooldown = def.attackInterval;
          hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);

          this.projectiles.push({
            id: this.nextProjectileId++,
            heroId: hero.id,
            slotIndex: hero.slotIndex,
            color: def.color,
            x: hero.x,
            y: hero.y,
            targetId: target.id,
            targetX: target.x,
            targetY: target.y,
            speed: def.projectileSpeed,
            damage: def.damage,
            splashRadius: def.splashRadius,
            aoeDamageMult: def.splashRadius > 0 ? bonus.aoeDamageMult : 1.0,
            consumed: false,
          });

          this.addHeroEnergy(hero, def.energyPerAttack * bonus.energyRateMult);
          if (hero.id === 'chizhu' && target.burnTimer > 0) {
            this.addHeroEnergy(hero, CHIZHU_PASSIVE_BONUS_ENERGY * bonus.energyRateMult);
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
    source: DamageSource,
    ignoreArmor: boolean,
  ): number {
    const result = this.applyDamageCore(enemy, rawDamage, heroId, ignoreArmor);
    if (result.finalDamage <= 0) {
      return 0;
    }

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
    });

    if (result.killed) {
      this.emitEnemyKilled(enemy, heroId);
    }

    return result.dealt;
  }

  private applyDamageCore(
    enemy: EnemyInternal,
    rawDamage: number,
    heroId: HeroId,
    ignoreArmor: boolean,
  ): { dealt: number; finalDamage: number; killed: boolean } {
    if (enemy.hp <= 0 || enemy.leaked || rawDamage <= 0) {
      return { dealt: 0, finalDamage: 0, killed: false };
    }

    const effectiveArmor = enemy.armorBreakTimer > 0 ? 0 : enemy.armor;
    let finalDamage = ignoreArmor ? rawDamage : rawDamage * (100 / (100 + effectiveArmor));
    finalDamage *= 1 + enemy.vulnRatio;

    const dealt = Math.min(enemy.hp, finalDamage);
    enemy.hp -= dealt;

    const hero = this.findHeroById(heroId);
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

    return { dealt, finalDamage, killed };
  }

  private emitEnemyKilled(enemy: EnemyInternal, killerHeroId: HeroId): void {
    this.events.push({
      type: 'enemy_killed',
      tick: this.tick,
      enemyId: enemy.id,
      enemyType: enemy.type,
      x: enemy.x,
      y: enemy.y,
      killerHeroId,
    });
  }

  private applyBurn(enemy: EnemyInternal, layer: 'basic' | 'ult', duration: number, heroId: HeroId): void {
    if (layer === 'ult') {
      enemy.ultBurnTimer = Math.max(enemy.ultBurnTimer, duration);
      enemy.burnHeroId = heroId;
    } else {
      enemy.basicBurnTimer = Math.max(enemy.basicBurnTimer, duration);
      if (enemy.ultBurnTimer <= 0) {
        enemy.burnHeroId = heroId;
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
      enemy.slowRatio = LINYAN_BASIC_SLOW_RATIO;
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
        if (!best || enemy.progress > best.progress || (enemy.progress === best.progress && enemy.id < best.id)) {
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
      if (!best || enemy.progress > best.progress || (enemy.progress === best.progress && enemy.id < best.id)) {
        best = enemy;
      }
    }
    return best;
  }

  private selectChizhuUltTarget(): EnemyInternal | null {
    const rSq = CHIZHU_ULT_RADIUS * CHIZHU_ULT_RADIUS;
    let best: EnemyInternal | null = null;
    let bestCount = -1;
    let bestProgressSum = -1;

    for (let i = 0; i < this.enemies.length; i++) {
      const cand = this.enemies[i]!;
      if (cand.hp <= 0 || cand.leaked) continue;

      let count = 0;
      let progressSum = 0;
      for (let j = 0; j < this.enemies.length; j++) {
        const other = this.enemies[j]!;
        if (other.hp <= 0 || other.leaked) continue;
        if (distSq(cand.x, cand.y, other.x, other.y) <= rSq) {
          count += 1;
          progressSum += other.progress;
        }
      }

      const better =
        !best ||
        count > bestCount ||
        (count === bestCount && progressSum > bestProgressSum + EPS) ||
        (count === bestCount && Math.abs(progressSum - bestProgressSum) <= EPS && cand.progress > best.progress) ||
        (count === bestCount &&
          Math.abs(progressSum - bestProgressSum) <= EPS &&
          cand.progress === best.progress &&
          cand.id < best.id);

      if (better) {
        best = cand;
        bestCount = count;
        bestProgressSum = progressSum;
      }
    }

    return best;
  }

  private selectLinyanUltTarget(): EnemyInternal | null {
    const rSq = LINYAN_ULT_RADIUS * LINYAN_ULT_RADIUS;
    let best: EnemyInternal | null = null;
    let bestScore = -1;

    for (let i = 0; i < this.enemies.length; i++) {
      const cand = this.enemies[i]!;
      if (cand.hp <= 0 || cand.leaked) continue;

      let score = 0;
      for (let j = 0; j < this.enemies.length; j++) {
        const other = this.enemies[j]!;
        if (other.hp <= 0 || other.leaked) continue;
        if (distSq(cand.x, cand.y, other.x, other.y) <= rSq) {
          score += 1 + 1.5 * other.dangerRatio;
        }
      }

      const better =
        !best ||
        score > bestScore + EPS ||
        (Math.abs(score - bestScore) <= EPS && cand.progress > best.progress) ||
        (Math.abs(score - bestScore) <= EPS && cand.progress === best.progress && cand.id < best.id);

      if (better) {
        best = cand;
        bestScore = score;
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

  private findHeroById(heroId: HeroId): HeroInternal | null {
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero && hero.id === heroId) {
        return hero;
      }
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

  private computeSynergies(): SynergyStatus[] {
    const uniqueHeroIds = new Set<HeroId>();
    for (let i = 0; i < this.slots.length; i++) {
      const hero = this.slots[i];
      if (hero) {
        uniqueHeroIds.add(hero.id);
      }
    }

    const counts: Record<Tag, number> = {
      焰: 0,
      霜: 0,
      锋: 0,
      盾: 0,
      星: 0,
      影: 0,
    };

    for (const heroId of uniqueHeroIds) {
      const tags = HERO_DEFS[heroId].tags;
      counts[tags[0]] += 1;
      counts[tags[1]] += 1;
    }

    return ALL_TAGS.map((tag) => {
      const count = counts[tag];
      const activeTier: 0 | 2 | 4 | 6 = count >= 6 ? 6 : count >= 4 ? 4 : count >= 2 ? 2 : 0;
      const nextTier: 2 | 4 | 6 | null = count >= 6 ? null : count >= 4 ? 6 : count >= 2 ? 4 : 2;
      return { tag, count, activeTier, nextTier };
    });
  }

  private cloneHero(hero: HeroInternal): HeroState {
    return {
      id: hero.id,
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
