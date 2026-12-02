import type { AscensionAffixDef, AscensionAffixId, DifficultyId } from '../types';

export const ASCENSION_AFFIX_DEFS: Readonly<Record<AscensionAffixId, AscensionAffixDef>> = {
  shielded_vanguard: {
    id: 'shielded_vanguard',
    name: '墨盾护体',
    shortTag: '墨盾护体 · 绝机2×碎盾',
    counterHint: '补星/锋高频破盾，破阵绝机享 2.0× 碎盾伤',
    desc: '精英、重甲、招魂/医魅与首领入场获 +18%~19% 最大生命墨盾（上限 50%~52%）；持盾期阻断普攻控场与影(6)斩杀，手动大招 1.5× / 破阵绝机 2.0× 碎盾伤',
  },
  frost_resilience: {
    id: 'frost_resilience',
    name: '寒韧抗控',
    shortTag: '寒韧抗控 · 防永冻',
    counterHint: '霜系宜混搭焰/锋/盾，勿纯冰慢磨',
    desc: '敌军具基础控场韧性（2层≥18% / 3层≥20%，首领上限 85%），且 6 秒内重复冰封时长减半（首领破招打断不受影响）',
  },
  veiled_raiders: {
    id: 'veiled_raiders',
    name: '暗雾潜行',
    shortTag: '暗雾潜行 · 群伤/反隐破隐',
    counterHint: '影(2)/反隐站前排最稳；任意溅射/群伤/大招皆可显形 1.6~3s',
    desc: '每波首只招魂/医魅/爆炭魅与全部非首领精英入场潜行 1.8s，首领未断技给周身续隐 2.5s；任意范围伤害/大招命中可使其显形 1.6~3s',
  },
  deathward_pulse: {
    id: 'deathward_pulse',
    name: '亡语传盾',
    shortTag: '亡语传盾 · 挂状态封盾',
    counterHint: '先挂灼烧/冰封/易伤再击杀即可封印亡语',
    desc: '精英或初始带盾山魅阵亡时，若未处于灼烧/冰封/易伤且非状态大招斩杀，为 95px 内至多 2 友军传 5% 墨盾（单怪限受 1 次）',
  },
};

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly tier: 1 | 2 | 3;
  readonly tierLabel: string;
  readonly name: string;
  readonly shortDesc: string;
  readonly unlockRequiresTier: DifficultyId | null;
  readonly unlockShortHint: string;
  readonly unlockConditionDesc: string;
  readonly affixes: readonly AscensionAffixId[];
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
  readonly vanguardShieldRatio: number;
  readonly vanguardShieldCap: number;
  readonly ccResistFloor: number;
  readonly ccResistExtraForResistant: number;
  readonly repeatFreezeWindowSec: number;
  readonly veiledStealthSec: number;
  readonly bossSkillVeilSec: number;
  readonly deathwardShieldRatio: number;
  readonly deathwardRadius: number;
  readonly deathwardMaxTargets: number;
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
    affixes: [],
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
    vanguardShieldRatio: 0,
    vanguardShieldCap: 0,
    ccResistFloor: 0,
    ccResistExtraForResistant: 0,
    repeatFreezeWindowSec: 4.0,
    veiledStealthSec: 0,
    bossSkillVeilSec: 0,
    deathwardShieldRatio: 0,
    deathwardRadius: 0,
    deathwardMaxTargets: 0,
  },
  ink_tribulation: {
    id: 'ink_tribulation',
    tier: 2,
    tierLabel: '2层·墨劫',
    name: '墨劫',
    shortDesc: '敌血+8%/甲+4 · 17命 · 墨盾护体 · 寒韧抗控 · 2秒震荡 · 未断震盾1/伤1命 · 失位-12%',
    unlockRequiresTier: 'normal',
    unlockShortHint: '通1层解锁',
    unlockConditionDesc: '通关任意山道「1层·寻常」第 30 波解锁',
    affixes: ['shielded_vanguard', 'frost_resilience'],
    enemyHpMult: 1.08,
    enemyArmorBonus: 4,
    bossTelegraphMult: 0.8,
    bossSkillGateShock: 1,
    ultResonanceWindowSec: 2.0,
    ultConflictDamageMult: 0.6,
    mismatchedTerrainDamageMult: 0.88,
    perfectUltBonusMult: 0.1,
    earlyUltDamageMult: 0.78,
    baseHp: 17,
    vanguardShieldRatio: 0.18,
    vanguardShieldCap: 0.5,
    ccResistFloor: 0.18,
    ccResistExtraForResistant: 0.05,
    repeatFreezeWindowSec: 6.0,
    veiledStealthSec: 0,
    bossSkillVeilSec: 0,
    deathwardShieldRatio: 0,
    deathwardRadius: 0,
    deathwardMaxTargets: 0,
  },
  abyss_seal: {
    id: 'abyss_seal',
    tier: 3,
    tierLabel: '3层·绝境',
    name: '绝境',
    shortDesc: '敌血+9%/甲+5 · 14命 · 绝机+45% · 墨盾+寒韧+暗雾潜行+亡语传盾 · 3秒震荡 · 未断震盾2/伤1命 · 失位-20%',
    unlockRequiresTier: 'ink_tribulation',
    unlockShortHint: '通2层解锁',
    unlockConditionDesc: '通关任意山道「2层·墨劫」第 30 波解锁',
    affixes: ['shielded_vanguard', 'frost_resilience', 'veiled_raiders', 'deathward_pulse'],
    enemyHpMult: 1.09,
    enemyArmorBonus: 5,
    bossTelegraphMult: 0.65,
    bossSkillGateShock: 2,
    ultResonanceWindowSec: 3.0,
    ultConflictDamageMult: 0.45,
    mismatchedTerrainDamageMult: 0.8,
    perfectUltBonusMult: 0.45,
    earlyUltDamageMult: 0.55,
    baseHp: 14,
    vanguardShieldRatio: 0.19,
    vanguardShieldCap: 0.52,
    ccResistFloor: 0.2,
    ccResistExtraForResistant: 0.05,
    repeatFreezeWindowSec: 6.0,
    veiledStealthSec: 1.8,
    bossSkillVeilSec: 2.5,
    deathwardShieldRatio: 0.05,
    deathwardRadius: 95,
    deathwardMaxTargets: 2,
  },
};

export function isValidDifficultyId(val: unknown): val is DifficultyId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_DEFS, val);
}

export function getDifficultyDef(id?: DifficultyId): DifficultyDef {
  return isValidDifficultyId(id) ? DIFFICULTY_DEFS[id] : DIFFICULTY_DEFS[DEFAULT_DIFFICULTY_ID];
}
