import type { DifficultyId } from '../types';

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly name: string;
  readonly shortDesc: string;
  readonly enemyHpMult: number;
  readonly enemyArmorBonus: number;
  readonly bossTelegraphMult: number;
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
    bossTelegraphMult: 1.0,
    perfectUltBonusMult: 0,
    earlyUltDamageMult: 1.0,
    baseHp: 20,
  },
  ink_tribulation: {
    id: 'ink_tribulation',
    name: '墨劫',
    shortDesc: '敌血+15% / 甲+4 · 18命 · 绝机增伤',
    enemyHpMult: 1.15,
    enemyArmorBonus: 4,
    bossTelegraphMult: 0.85,
    perfectUltBonusMult: 0.1,
    earlyUltDamageMult: 0.9,
    baseHp: 18,
  },
  abyss_seal: {
    id: 'abyss_seal',
    name: '绝境',
    shortDesc: '敌血+32% / 甲+8 · 15命 · 绝机高赏',
    enemyHpMult: 1.32,
    enemyArmorBonus: 8,
    bossTelegraphMult: 0.8,
    perfectUltBonusMult: 0.15,
    earlyUltDamageMult: 0.82,
    baseHp: 15,
  },
};

export function isValidDifficultyId(val: unknown): val is DifficultyId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_DEFS, val);
}

export function getDifficultyDef(id?: DifficultyId): DifficultyDef {
  return isValidDifficultyId(id) ? DIFFICULTY_DEFS[id] : DIFFICULTY_DEFS[DEFAULT_DIFFICULTY_ID];
}
