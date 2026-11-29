import type { DifficultyId } from '../types';

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly tier: 1 | 2 | 3;
  readonly tierLabel: string;
  readonly name: string;
  readonly shortDesc: string;
  readonly unlockRequiresTier: DifficultyId | null;
  readonly unlockShortHint: string;
  readonly unlockConditionDesc: string;
  readonly enemyHpMult: number;
  readonly enemyArmorBonus: number;
  readonly bossTelegraphMult: number;
  readonly bossSkillGateShock: number;
  readonly ultResonanceWindowSec: number;
  readonly ultConflictDamageMult: number;
  readonly mismatchedTerrainDamageMult: number;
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
    tier: 1,
    tierLabel: '1层·寻常',
    name: '寻常',
    shortDesc: '标准守关 · 关隘20命',
    unlockRequiresTier: null,
    unlockShortHint: '初始开放',
    unlockConditionDesc: '初始开放，通关任意山道第 30 波即可解锁下一层',
    enemyHpMult: 1.0,
    enemyArmorBonus: 0,
    bossTelegraphMult: 1.0,
    bossSkillGateShock: 0,
    ultResonanceWindowSec: 0,
    ultConflictDamageMult: 1.0,
    mismatchedTerrainDamageMult: 1.0,
    perfectUltBonusMult: 0,
    earlyUltDamageMult: 1.0,
    baseHp: 20,
  },
  ink_tribulation: {
    id: 'ink_tribulation',
    tier: 2,
    tierLabel: '2层·墨劫',
    name: '墨劫',
    shortDesc: '敌血+15%/甲+4 · 17命 · 2秒灵脉震荡 · 未断震盾1/伤1命 · 失位-12%伤',
    unlockRequiresTier: 'normal',
    unlockShortHint: '通1层解锁',
    unlockConditionDesc: '通关任意山道「1层·寻常」第 30 波解锁',
    enemyHpMult: 1.15,
    enemyArmorBonus: 4,
    bossTelegraphMult: 0.8,
    bossSkillGateShock: 1,
    ultResonanceWindowSec: 2.0,
    ultConflictDamageMult: 0.6,
    mismatchedTerrainDamageMult: 0.88,
    perfectUltBonusMult: 0.1,
    earlyUltDamageMult: 0.78,
    baseHp: 17,
  },
  abyss_seal: {
    id: 'abyss_seal',
    tier: 3,
    tierLabel: '3层·绝境',
    name: '绝境',
    shortDesc: '敌血+24%/甲+7 · 14命 · 3秒灵脉震荡 · 未断震盾2/伤1命 · 失位-20%伤',
    unlockRequiresTier: 'ink_tribulation',
    unlockShortHint: '通2层解锁',
    unlockConditionDesc: '通关任意山道「2层·墨劫」第 30 波解锁',
    enemyHpMult: 1.24,
    enemyArmorBonus: 7,
    bossTelegraphMult: 0.65,
    bossSkillGateShock: 2,
    ultResonanceWindowSec: 3.0,
    ultConflictDamageMult: 0.45,
    mismatchedTerrainDamageMult: 0.8,
    perfectUltBonusMult: 0.15,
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
