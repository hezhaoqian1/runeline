import type { SynergyBonuses, SynergyDef, SynergyStatus, Tag } from '../types';

export const SYNERGY_DEFS: Readonly<Record<Tag, SynergyDef>> = {
  焰: {
    tag: '焰',
    name: '焚炎',
    color: 'vermilion',
    tiers: [
      { tier: 2, label: '余火', desc: '灼烧伤害 +35%' },
      { tier: 4, label: '爆燃', desc: '灼烧目标阵亡时引爆周围（14%最大生命，基础上限75随波次成长）并传染灼烧' },
      { tier: 6, label: '焚天', desc: '灼烧伤害 +110% 且无视 50% 护甲' },
    ],
  },
  霜: {
    tag: '霜',
    name: '玄霜',
    color: 'cyan',
    tiers: [
      { tier: 2, label: '凝寒', desc: '减速/冰封/冰印时长 +20%，对受控目标伤害 +15%' },
      { tier: 4, label: '脆冰', desc: '冰封额外 +15% 易伤，普攻主目标 6% 概率定身 0.5秒（3秒冷却）' },
      { tier: 6, label: '极冬', desc: '寒霜大招范围 +18%，受控目标受直击附加 0.6% 当前生命碎冰伤（基础上限16随波次成长）' },
    ],
  },
  锋: {
    tag: '锋',
    name: '利锋',
    color: 'gold',
    tiers: [
      { tier: 2, label: '疾刃', desc: '全队攻速 +15%，护甲穿透 +25%' },
      { tier: 4, label: '连斩', desc: '每第 4 次普攻对主目标造成 190% 无视护甲打击，单攻时顺劈周围最多 3 敌（65%）' },
      { tier: 6, label: '绝锋', desc: '全队攻速 +45%，穿甲 +50%，暴击 +30%，单攻暴击顺劈周围 3 敌（35%）' },
    ],
  },
  盾: {
    tag: '盾',
    name: '镇岳',
    color: 'gold',
    tiers: [
      { tier: 2, label: '磐阵', desc: '每波获 3 点阵眼护盾，击退距离 +25%' },
      { tier: 4, label: '固关', desc: '每次放大招回 1 点护盾（上限 6），敌近阵眼受全队 +25% 伤害' },
      { tier: 6, label: '天垣', desc: '每波获 6 点护盾（上限 10），近阵眼 +50% 伤害且漏怪扣血减半' },
    ],
  },
  星: {
    tag: '星',
    name: '星衍',
    color: 'cyan',
    tiers: [
      { tier: 2, label: '引灵', desc: '全队回能速度 +18%' },
      { tier: 4, label: '共鸣', desc: '任意非散阵大招后，其他友军回复 4 点能量（2秒内上限10）' },
      { tier: 6, label: '周天', desc: '全队回能 +25%，绝机大招伤害 +30%（常规 +12%），命中≥4敌返还 18% 能量（常规减半）' },
    ],
  },
  影: {
    tag: '影',
    name: '墨影',
    color: 'cyan',
    tiers: [
      { tier: 2, label: '洞微', desc: '全队隐身侦测，对半血以下目标伤害 +20%' },
      { tier: 4, label: '追魂', desc: '全队暴击率 +20%（1.6×），击杀为攻击者回复 5 能量（短时上限10）' },
      { tier: 6, label: '断魄', desc: '全队暴击率 +40%（1.85×），直击令生命低于 18% 的非首领目标直接斩杀' },
    ],
  },
};

export function computeSynergyBonuses(synergies: readonly SynergyStatus[]): SynergyBonuses {
  const tierOf = (tag: Tag): 0 | 2 | 4 | 6 => synergies.find((s) => s.tag === tag)?.activeTier ?? 0;

  const fire = tierOf('焰');
  const frost = tierOf('霜');
  const blade = tierOf('锋');
  const shield = tierOf('盾');
  const star = tierOf('星');
  const shadow = tierOf('影');

  const critChance =
    (blade >= 6 ? 0.3 : 0) + (shadow >= 6 ? 0.4 : shadow >= 4 ? 0.2 : 0);
  const critMult = shadow >= 6 ? 1.85 : shadow >= 4 ? 1.6 : 1.5;

  return {
    // 焰
    burnDamageMult: fire >= 6 ? 2.1 : fire >= 2 ? 1.35 : 1.0,
    burnDeathExplodeRatio: fire >= 4 ? 0.14 : 0,
    burnArmorIgnore: fire >= 6 ? 0.5 : 0,
    // 霜
    controlDurationMult: frost >= 2 ? 1.2 : 1.0,
    vsControlledDamageMult: frost >= 2 ? 1.15 : 1.0,
    frozenExtraVuln: frost >= 4 ? 0.15 : 0,
    basicBrittleChance: frost >= 4 ? 0.06 : 0,
    frostUltRadiusMult: frost >= 6 ? 1.18 : 1.0,
    controlledHitCurrentHpRatio: frost >= 6 ? 0.006 : 0,
    // 锋
    attackSpeedMult: blade >= 6 ? 1.45 : blade >= 2 ? 1.15 : 1.0,
    armorPenetration: blade >= 6 ? 0.5 : blade >= 2 ? 0.25 : 0,
    fourthHitBonusRatio: blade >= 4 ? 0.9 : 0,
    critCleaveRatio: blade >= 6 ? 0.35 : 0,
    critChance,
    critMult,
    // 盾
    waveStartShield: shield >= 6 ? 6 : shield >= 2 ? 3 : 0,
    knockbackMult: shield >= 2 ? 1.25 : 1.0,
    ultGateShieldGain: shield >= 4 ? 1 : 0,
    maxGateShield: shield >= 6 ? 10 : shield >= 4 ? 6 : shield >= 2 ? 3 : 0,
    nearGateDamageMult: shield >= 6 ? 1.5 : shield >= 4 ? 1.25 : 1.0,
    halveLeakDamage: shield >= 6,
    // 星
    energyRateMult: star >= 6 ? 1.25 : star >= 2 ? 1.18 : 1.0,
    ultAllyEnergyGrant: star >= 4 ? 4 : 0,
    ultDamageMult: star >= 6 ? 1.3 : 1.0,
    ultMultiHitRefundRatio: star >= 6 ? 0.18 : 0,
    // 影
    teamStealthDetect: shadow >= 2,
    lowHpDamageMult: shadow >= 2 ? 1.2 : 1.0,
    killEnergyGrant: shadow >= 4 ? 5 : 0,
    executeThreshold: shadow >= 6 ? 0.18 : 0,
  };
}
