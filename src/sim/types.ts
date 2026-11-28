export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

export const ALL_TAGS = ['焰', '霜', '锋', '盾', '星', '影'] as const;
export type Tag = (typeof ALL_TAGS)[number];

export type RuneColor = 'cyan' | 'gold' | 'vermilion';
export type TerrainType = 'highland' | 'choke' | 'spring';
export type HeroId = 'chizhu' | 'linyan' | 'jinge';
export type HeroSilhouette = 'halberd' | 'lantern' | 'brush';
export type EnemyId = 'ink_runner' | 'stone_brute';
export type GamePhase = 'prep' | 'wave' | 'victory' | 'defeat';
export type DamageSource = 'basic' | 'splash' | 'burn' | 'ult';
export type ZoneKind = 'gold_slash_flash' | 'ult_telegraph_fire' | 'frost_seal';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface PathSample {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

export interface TerrainBonus {
  readonly rangeMult: number;
  readonly aoeDamageMult: number;
  readonly energyRateMult: number;
  readonly label: string;
  readonly desc: string;
}

export interface RuneSlotDef {
  readonly index: number;
  readonly hotkey: number;
  readonly x: number;
  readonly y: number;
  readonly terrain: TerrainType;
  readonly label: string;
}

export interface HeroDef {
  readonly id: HeroId;
  readonly name: string;
  readonly title: string;
  readonly tags: readonly [Tag, Tag];
  readonly color: RuneColor;
  readonly silhouette: HeroSilhouette;
  readonly range: number;
  readonly damage: number;
  readonly attackInterval: number;
  readonly splashRadius: number;
  readonly projectileSpeed: number;
  readonly maxEnergy: number;
  readonly energyPerAttack: number;
  readonly passiveEnergyPerSec: number;
  readonly passiveName: string;
  readonly passiveDesc: string;
  readonly ultName: string;
  readonly ultDesc: string;
  readonly ultRadius: number;
}

export interface EnemyDef {
  readonly id: EnemyId;
  readonly name: string;
  readonly maxHp: number;
  readonly speed: number;
  readonly armor: number;
  readonly leakDamage: number;
  readonly radius: number;
}

export interface WaveSpawnGroup {
  readonly enemyId: EnemyId;
  readonly count: number;
  readonly startTime: number;
  readonly interval: number;
  readonly hpScale: number;
}

export interface WaveDef {
  readonly wave: number;
  readonly name: string;
  readonly groups: readonly WaveSpawnGroup[];
}

export type SimCommand =
  | { readonly type: 'start_wave' }
  | { readonly type: 'swap_slot'; readonly fromSlot: number; readonly toSlot: number }
  | { readonly type: 'cast_ult'; readonly slotIndex: number };

export interface RecordedCommand {
  readonly tick: number;
  readonly command: SimCommand;
}

export interface SimReplay {
  readonly seed: number;
  readonly totalTicks: number;
  readonly commands: readonly RecordedCommand[];
}

export type SimEvent =
  | {
      readonly type: 'attack';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly slotIndex: number;
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly targetX: number;
      readonly targetY: number;
      readonly color: RuneColor;
    }
  | {
      readonly type: 'damage';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: number;
      readonly source: DamageSource;
      readonly color: RuneColor;
    }
  | {
      readonly type: 'ult_cast';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly slotIndex: number;
      readonly x: number;
      readonly y: number;
      readonly targetX: number;
      readonly targetY: number;
      readonly radius: number;
      readonly color: RuneColor;
      readonly ultName: string;
    }
  | {
      readonly type: 'ult_impact';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly hitCount: number;
      readonly color: RuneColor;
    }
  | {
      readonly type: 'enemy_killed';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly killerHeroId: HeroId;
    }
  | {
      readonly type: 'enemy_leaked';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly damage: number;
      readonly remainingHp: number;
    }
  | {
      readonly type: 'wave_started';
      readonly tick: number;
      readonly wave: number;
      readonly totalWaves: number;
      readonly name: string;
    }
  | {
      readonly type: 'wave_cleared';
      readonly tick: number;
      readonly wave: number;
      readonly baseHp: number;
    }
  | {
      readonly type: 'game_over';
      readonly tick: number;
      readonly victory: boolean;
      readonly wave: number;
      readonly baseHp: number;
    };

export interface HeroState {
  readonly id: HeroId;
  readonly slotIndex: number;
  readonly x: number;
  readonly y: number;
  readonly terrain: TerrainType;
  readonly effectiveRange: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly attackCooldown: number;
  readonly facingAngle: number;
  readonly totalDamage: number;
  readonly kills: number;
  readonly ultCasts: number;
}

export interface EnemyState {
  readonly id: number;
  readonly type: EnemyId;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly progress: number;
  readonly dangerRatio: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly armor: number;
  readonly effectiveArmor: number;
  readonly leakDamage: number;
  readonly radius: number;
  readonly slowRatio: number;
  readonly slowTimer: number;
  readonly freezeTimer: number;
  readonly burnDps: number;
  readonly burnTimer: number;
  readonly armorBreakTimer: number;
  readonly vulnRatio: number;
  readonly vulnTimer: number;
}

export interface ProjectileState {
  readonly id: number;
  readonly heroId: HeroId;
  readonly slotIndex: number;
  readonly color: RuneColor;
  readonly x: number;
  readonly y: number;
  readonly targetId: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly speed: number;
  readonly damage: number;
  readonly splashRadius: number;
  readonly aoeDamageMult: number;
}

export interface ActiveZoneState {
  readonly id: number;
  readonly kind: ZoneKind;
  readonly heroId: HeroId;
  readonly color: RuneColor;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly radius: number;
  readonly remaining: number;
  readonly duration: number;
}

export interface SynergyStatus {
  readonly tag: Tag;
  readonly count: number;
  readonly activeTier: 0 | 2 | 4 | 6;
  readonly nextTier: 2 | 4 | 6 | null;
}

export interface SimStats {
  readonly enemiesKilled: number;
  readonly enemiesLeaked: number;
  readonly totalDamage: number;
  readonly ultCasts: number;
}

export interface SimSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly phase: GamePhase;
  readonly wave: number;
  readonly totalWaves: number;
  readonly waveTime: number;
  readonly pendingSpawns: number;
  readonly baseHp: number;
  readonly maxBaseHp: number;
  readonly slots: readonly (HeroState | null)[];
  readonly heroes: readonly HeroState[];
  readonly enemies: readonly EnemyState[];
  readonly projectiles: readonly ProjectileState[];
  readonly zones: readonly ActiveZoneState[];
  readonly synergies: readonly SynergyStatus[];
  readonly stats: SimStats;
}
