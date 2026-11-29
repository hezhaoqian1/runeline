import type { DifficultyId } from '../types';

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly name: string;
  readonly shortDesc: string;
  readonly enemyHpMult: number;
  readonly enemyArmorBonus: number;
  readonly enemySpeedMult: number;
  readonly bossTelegraphMult: number;
  readonly bossSkillEnergyDrain: number;
  readonly perfectUltBonusMult: number;
  readonly earlyUltDamageMult: number;
  readonly baseHp: number;
}

export const DEFAULT_DIFFICULTY_ID: DifficultyId = 'normal';

export const ALL_DIFFICULTY_IDS: readonly DifficultyId[] = [
  'normal',
  'ink_tribulation',
  'abyss_seal',
];

export const DIFFICULTY_DEFS: Readonly<Record<DifficultyId, DifficultyDef>> = {
  normal: {
    id: 'normal',
    name: '寻常',
    shortDesc: '标准守关 · 关隘20命',
    enemyHpMult: 1.0,
    enemyArmorBonus: 0,
    enemySpeedMult: 1.0,
    bossTelegraphMult: 1.0,
    bossSkillEnergyDrain: 0,
    perfectUltBonusMult: 0,
    earlyUltDamageMult: 1.0,
    baseHp: 20,
  },
  ink_tribulation: {
    id: 'ink_tribulation',
    name: '墨劫',
    shortDesc: '敌血+15%/甲+4/速+7% · 16命 · 读条0.96s未断吸8能 · 绝机+12%/早放无返',
    enemyHpMult: 1.15,
    enemyArmorBonus: 4,
    enemySpeedMult: 1.07,
    bossTelegraphMult: 0.8,
    bossSkillEnergyDrain: 8,
    perfectUltBonusMult: 0.12,
    earlyUltDamageMult: 0.78,
    baseHp: 16,
  },
  abyss_seal: {
    id: 'abyss_seal',
    name: '绝境',
    shortDesc: '敌血+24%/甲+7/速+12% · 14命 · 读条0.78s未断吸15能 · 绝机+25%/早放0.25×',
    enemyHpMult: 1.24,
    enemyArmorBonus: 7,
    enemySpeedMult: 1.12,
    bossTelegraphMult: 0.65,
    bossSkillEnergyDrain: 15,
    perfectUltBonusMult: 0.25,
    earlyUltDamageMult: 0.55,
    baseHp: 14,
  },
};

export function isValidDifficultyId(val: unknown): val is DifficultyId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_DEFS, val);
}

export function getDifficultyDef(id?: DifficultyId): DifficultyDef {
  return isValidDifficultyId(id) ? DIFFICULTY_DEFS[id] : DIFFICULTY_DEFS[DEFAULT_DIFFICULTY_ID];
}
