import type { RuneBonuses, RuneDef, RuneId } from '../types';

/**
 * First 12 Core Combo Runes (foundation of the 40-rune pool) across 3 rarities (凡品/灵品/玄品).
 * Every rune forms cross-combos with terrain slots (高台/隘口/泉眼), manual ult timing (绝机/蓄势),
 * and the 6 synergy archetypes (焰/霜/锋/盾/星/影).
 */
export const RUNE_DEFS: Readonly<Record<RuneId, RuneDef>> = {
  rune_ult_tri_refund: {
    id: 'rune_ult_tri_refund',
    name: '三曜回潮符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '大招命中≥3敌返50%能',
    desc: '手动大招命中至少 3 名敌人时，立刻返还 50% 能量（与绝机/连环联动）。',
    effects: { ultTriHitRefundRatio: 0.5 },
  },
  rune_perfect_echo: {
    id: 'rune_perfect_echo',
    name: '绝机回响符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '破阵绝机伤害额外 +30%',
    desc: '触发「破阵绝机」判定时，大招伤害倍率额外提升 30%。',
    effects: { perfectUltExtraMult: 0.3 },
  },
  rune_overcharge_amp: {
    id: 'rune_overcharge_amp',
    name: '蓄势待发符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '过量蓄势每10能大招 +10%',
    desc: '满能后继续蓄势，每多存 10 点能量令下次大招伤害额外 +10%（与泉眼涌流联动）。',
    effects: { overchargeAmpPer10: 0.1 },
  },
  rune_combo_chain: {
    id: 'rune_combo_chain',
    name: '连环阵印符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '破阵绝机令友军 +10 能量',
    desc: '任意英雄打出「破阵绝机」大招，使所有其他上阵友军回复 10 点能量。',
    effects: { perfectUltAllyEnergy: 10 },
  },
  rune_highland_crown: {
    id: 'rune_highland_crown',
    name: '高台瞰岳符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '高台英雄 +20%伤 +12%射程',
    desc: '站在「高台」符位的英雄额外获得 +20% 伤害与 +12% 射程。',
    effects: { highlandDamageBonus: 0.2, highlandExtraRange: 0.12 },
  },
  rune_choke_furnace: {
    id: 'rune_choke_furnace',
    name: '隘口焚炉符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '隘口英雄范围与大招 +25%',
    desc: '站在「隘口」符位的英雄溅射与大招伤害额外 +25%（与余波/燎原联动）。',
    effects: { chokeExtraAoe: 0.25 },
  },
  rune_spring_surge: {
    id: 'rune_spring_surge',
    name: '泉眼涌流符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '泉眼回能 +25% · 蓄势上限 +15',
    desc: '站在「泉眼」符位的英雄回能额外 +25%，全队蓄势上限 +15。',
    effects: { springExtraEnergy: 0.25, extraOvercharge: 15 },
  },
  rune_splash_edge: {
    id: 'rune_splash_edge',
    name: '墨澜余波符',
    category: 'stat',
    rarity: 'common',
    color: 'vermilion',
    shortEffect: '溅射副目标 60%→85% · 范围 +14%',
    desc: '普攻溅射副目标系数提升至 85%，所有溅射与大招范围扩大 14%。',
    effects: { splashSecondaryBonus: 0.25, aoeRadiusMult: 0.14 },
  },
  rune_burn_spread: {
    id: 'rune_burn_spread',
    name: '燎原纸符',
    category: 'mechanic',
    rarity: 'common',
    color: 'vermilion',
    shortEffect: '灼烧 +28% · 阵亡引爆 10% 生命',
    desc: '所有灼烧伤害 +28%，灼烧敌人阵亡时引爆周围（10%最大生命，上限55）并传染灼烧。',
    effects: { burnDamageMult: 0.28, extraBurnExplodeRatio: 0.1 },
  },
  rune_shatter_chill: {
    id: 'rune_shatter_chill',
    name: '寒脆裂甲符',
    category: 'stat',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '控场+20% · 受控+16%伤/20%穿甲',
    desc: '减速/冰封时长 +20%，攻击受控目标额外 +16% 伤害与 20% 护甲穿透。',
    effects: { controlDurationMult: 0.2, vsControlledDamageMult: 0.16, vsControlledArmorPen: 0.2 },
  },
  rune_keen_blade: {
    id: 'rune_keen_blade',
    name: '破锋锐符',
    category: 'stat',
    rarity: 'common',
    color: 'gold',
    shortEffect: '攻速+14% · 暴击+14% · 穿甲+20%',
    desc: '全队攻击速度 +14%、暴击率 +14%、护甲穿透 +20%。',
    effects: { attackSpeedMult: 0.14, critChance: 0.14, armorPenetration: 0.2 },
  },
  rune_gate_bastion: {
    id: 'rune_gate_bastion',
    name: '镇岳血誓符',
    category: 'economy',
    rarity: 'common',
    color: 'gold',
    shortEffect: '每波+2盾 · 击退+30% · +2重随',
    desc: '每波 +2 护盾，击退 +30%，敌近阵眼全队 +25% 伤；立刻 +2 重随并修复 3 点生命。',
    effects: {
      waveStartShield: 2,
      maxGateShield: 2,
      knockbackMult: 0.3,
      nearGateDamageMult: 0.25,
      grantRerolls: 2,
      healBaseHp: 3,
    },
  },
};

export const ALL_RUNE_IDS: readonly RuneId[] = Object.keys(RUNE_DEFS) as RuneId[];

export function createEmptyRuneBonuses(): RuneBonuses {
  return {
    attackSpeedMult: 1.0,
    burnDamageMult: 1.0,
    controlDurationMult: 1.0,
    waveStartShield: 0,
    maxGateShield: 0,
    critChance: 0,
    armorPenetration: 0,
    aoeRadiusMult: 1.0,
    ultTriHitRefundRatio: 0,
    perfectUltExtraMult: 0,
    highlandDamageBonus: 0,
    highlandExtraRange: 0,
    chokeExtraAoe: 0,
    springExtraEnergy: 0,
    extraOvercharge: 0,
    vsControlledDamageMult: 1.0,
    vsControlledArmorPen: 0,
    extraBurnExplodeRatio: 0,
    knockbackMult: 1.0,
    overchargeAmpPer10: 0,
    perfectUltAllyEnergy: 0,
    splashSecondaryBonus: 0,
    nearGateDamageMult: 1.0,
  };
}

export function computeRuneBonuses(ownedRunes: readonly RuneId[]): RuneBonuses {
  let attackSpeedMult = 1.0;
  let burnDamageMult = 1.0;
  let controlDurationMult = 1.0;
  let waveStartShield = 0;
  let maxGateShield = 0;
  let critChance = 0;
  let armorPenetration = 0;
  let aoeRadiusMult = 1.0;
  let ultTriHitRefundRatio = 0;
  let perfectUltExtraMult = 0;
  let highlandDamageBonus = 0;
  let highlandExtraRange = 0;
  let chokeExtraAoe = 0;
  let springExtraEnergy = 0;
  let extraOvercharge = 0;
  let vsControlledDamageMult = 1.0;
  let vsControlledArmorPen = 0;
  let extraBurnExplodeRatio = 0;
  let knockbackMult = 1.0;
  let overchargeAmpPer10 = 0;
  let perfectUltAllyEnergy = 0;
  let splashSecondaryBonus = 0;
  let nearGateDamageMult = 1.0;

  for (let i = 0; i < ownedRunes.length; i++) {
    const e = RUNE_DEFS[ownedRunes[i]!].effects;
    if (e.attackSpeedMult) attackSpeedMult += e.attackSpeedMult;
    if (e.burnDamageMult) burnDamageMult += e.burnDamageMult;
    if (e.controlDurationMult) controlDurationMult += e.controlDurationMult;
    if (e.waveStartShield) waveStartShield += e.waveStartShield;
    if (e.maxGateShield) maxGateShield += e.maxGateShield;
    if (e.critChance) critChance += e.critChance;
    if (e.armorPenetration) armorPenetration += e.armorPenetration;
    if (e.aoeRadiusMult) aoeRadiusMult += e.aoeRadiusMult;
    if (e.ultTriHitRefundRatio) {
      ultTriHitRefundRatio = Math.max(ultTriHitRefundRatio, e.ultTriHitRefundRatio);
    }
    if (e.perfectUltExtraMult) perfectUltExtraMult += e.perfectUltExtraMult;
    if (e.highlandDamageBonus) highlandDamageBonus += e.highlandDamageBonus;
    if (e.highlandExtraRange) highlandExtraRange += e.highlandExtraRange;
    if (e.chokeExtraAoe) chokeExtraAoe += e.chokeExtraAoe;
    if (e.springExtraEnergy) springExtraEnergy += e.springExtraEnergy;
    if (e.extraOvercharge) extraOvercharge += e.extraOvercharge;
    if (e.vsControlledDamageMult) vsControlledDamageMult += e.vsControlledDamageMult;
    if (e.vsControlledArmorPen) vsControlledArmorPen += e.vsControlledArmorPen;
    if (e.extraBurnExplodeRatio) extraBurnExplodeRatio += e.extraBurnExplodeRatio;
    if (e.knockbackMult) knockbackMult += e.knockbackMult;
    if (e.overchargeAmpPer10) overchargeAmpPer10 += e.overchargeAmpPer10;
    if (e.perfectUltAllyEnergy) perfectUltAllyEnergy += e.perfectUltAllyEnergy;
    if (e.splashSecondaryBonus) splashSecondaryBonus += e.splashSecondaryBonus;
    if (e.nearGateDamageMult) nearGateDamageMult += e.nearGateDamageMult;
  }

  return {
    attackSpeedMult,
    burnDamageMult,
    controlDurationMult,
    waveStartShield,
    maxGateShield,
    critChance,
    armorPenetration,
    aoeRadiusMult,
    ultTriHitRefundRatio,
    perfectUltExtraMult,
    highlandDamageBonus,
    highlandExtraRange,
    chokeExtraAoe,
    springExtraEnergy,
    extraOvercharge,
    vsControlledDamageMult,
    vsControlledArmorPen,
    extraBurnExplodeRatio,
    knockbackMult,
    overchargeAmpPer10,
    perfectUltAllyEnergy,
    splashSecondaryBonus,
    nearGateDamageMult,
  };
}
