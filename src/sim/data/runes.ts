import type { RuneBonuses, RuneDef, RuneId, Tag } from '../types';

/**
 * Full 52 Original Runes across 4 categories (stat / mechanic / economy / synergy)
 * and 3 rarities (common 凡品 / rare 灵品 / epic 玄品).
 * Every rune wires directly into deterministic 60Hz combat, terrain mastery,
 * manual ult precision, tactical counterplay, build-around scaling, or 2/4/6 synergy thresholds (including 6 Synergy Emblems).
 * Indices 0..39 remain frozen for RL1/RL2-v2 wire compatibility; new runes append strictly at 40+.
 */
export const RUNE_DEFS: Readonly<Record<RuneId, RuneDef>> = {
  // ===== Core 12 Combo Runes =====
  rune_ult_tri_refund: {
    id: 'rune_ult_tri_refund',
    name: '三曜回潮符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '大招≥3敌返能保底28%',
    desc: '手动大招（非过早散阵）命中至少 3 名敌人时，自返能保底提至 28%（与绝机返能取高值）。',
    effects: { ultTriHitRefundRatio: 0.28 },
  },
  rune_perfect_echo: {
    id: 'rune_perfect_echo',
    name: '绝机回响符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '破阵绝机伤害额外 +18%',
    desc: '触发「破阵绝机」判定时，大招伤害倍率额外提升 18%。',
    effects: { perfectUltExtraMult: 0.18 },
  },
  rune_overcharge_amp: {
    id: 'rune_overcharge_amp',
    name: '蓄势待发符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '过量蓄势每10能大招 +6%',
    desc: '满能后继续蓄势，每多存 10 点能量令下次大招伤害额外 +6%（与泉眼涌流联动）。',
    effects: { overchargeAmpPer10: 0.06 },
  },
  rune_combo_chain: {
    id: 'rune_combo_chain',
    name: '连环阵印符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '破阵绝机令友军 +3 能量',
    desc: '任意英雄打出「破阵绝机」大招，使所有其他上阵友军回复 3 点能量。',
    effects: { perfectUltAllyEnergy: 3 },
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
    shortEffect: '隘口英雄溅射与大招+16%',
    desc: '站在「隘口」符位的英雄普攻溅射与大招伤害额外 +16%（与余波/燎原联动）。',
    effects: { chokeExtraAoe: 0.16 },
  },
  rune_spring_surge: {
    id: 'rune_spring_surge',
    name: '泉眼涌流符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '泉眼回能 +15% · 蓄势上限 +10',
    desc: '站在「泉眼」符位的英雄回能额外 +15%，全队蓄势上限 +10。',
    effects: { springExtraEnergy: 0.15, extraOvercharge: 10 },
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
    desc: '所有灼烧伤害 +28%，灼烧敌人阵亡时引爆周围（10%最大生命，基础上限55随波次成长）并传染灼烧。',
    effects: { burnDamageMult: 0.28, extraBurnExplodeRatio: 0.1 },
  },
  rune_shatter_chill: {
    id: 'rune_shatter_chill',
    name: '寒脆裂甲符',
    category: 'stat',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '控场+5% · 受控+4%伤/10%穿甲',
    desc: '减速/冰封时长 +5%，攻击受控目标额外 +4% 伤害与 10% 护甲穿透。',
    effects: { controlDurationMult: 0.05, vsControlledDamageMult: 0.04, vsControlledArmorPen: 0.1 },
  },
  rune_keen_blade: {
    id: 'rune_keen_blade',
    name: '破锋锐符',
    category: 'stat',
    rarity: 'common',
    color: 'gold',
    shortEffect: '攻速+8% · 暴击+8% · 穿甲+12%',
    desc: '全队攻击速度 +8%、暴击率 +8%、护甲穿透 +12%。',
    effects: { attackSpeedMult: 0.08, critChance: 0.08, armorPenetration: 0.12 },
  },
  rune_gate_bastion: {
    id: 'rune_gate_bastion',
    name: '镇岳血誓符',
    category: 'economy',
    rarity: 'common',
    color: 'gold',
    shortEffect: '修3血/+2重随 · 每波+2盾',
    desc: '立刻修复 3 点生命并 +2 重随；每波 +2 护盾，击退 +20%，敌近阵眼全队 +25% 伤。',
    effects: {
      waveStartShield: 2,
      maxGateShield: 2,
      knockbackMult: 0.2,
      nearGateDamageMult: 0.25,
      grantRerolls: 2,
      healBaseHp: 3,
    },
  },

  // ===== 6 Synergy Emblem Runes (enabling natural 6-tier unlocks on 5-hero tags) =====
  rune_emblem_flame: {
    id: 'rune_emblem_flame',
    name: '焚炎纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'vermilion',
    shortEffect: '焰羁绊 +1 · 灼烧伤害 +18%',
    desc: '视作额外拥有 1 名「焰」英雄，且全队灼烧伤害 +18%（助冲 6 阶焚天）。',
    effects: { bonusTag: '焰', burnDamageMult: 0.18 },
  },
  rune_emblem_frost: {
    id: 'rune_emblem_frost',
    name: '玄霜纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '霜羁绊 +1 · 控场时长 +8%',
    desc: '视作额外拥有 1 名「霜」英雄，且减速/冰封时长 +8%（助冲 6 阶极冬）。',
    effects: { bonusTag: '霜', controlDurationMult: 0.08 },
  },
  rune_emblem_blade: {
    id: 'rune_emblem_blade',
    name: '利锋纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'gold',
    shortEffect: '锋羁绊 +1 · 护甲穿透 +15%',
    desc: '视作额外拥有 1 名「锋」英雄，且全队护甲穿透 +15%（助冲 6 阶绝锋）。',
    effects: { bonusTag: '锋', armorPenetration: 0.15 },
  },
  rune_emblem_shield: {
    id: 'rune_emblem_shield',
    name: '镇岳纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'gold',
    shortEffect: '盾羁绊 +1 · 每波 +2 护盾',
    desc: '视作额外拥有 1 名「盾」英雄，且每波阵眼护盾与上限 +2（助冲 6 阶天垣）。',
    effects: { bonusTag: '盾', waveStartShield: 2, maxGateShield: 2 },
  },
  rune_emblem_star: {
    id: 'rune_emblem_star',
    name: '引星纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '星羁绊 +1 · 全队回能 +5%',
    desc: '视作额外拥有 1 名「星」英雄，且全队普攻与自然回能 +5%（助冲 6 阶周天）。',
    effects: { bonusTag: '星', energyGainMult: 0.05 },
  },
  rune_emblem_shadow: {
    id: 'rune_emblem_shadow',
    name: '暗影纹章符',
    category: 'synergy',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '影羁绊 +1 · 暴击率 +12%',
    desc: '视作额外拥有 1 名「影」英雄，且全队暴击率 +12%（助冲 6 阶断魄）。',
    effects: { bonusTag: '影', critChance: 0.12 },
  },

  // ===== 10 Stat & Build-Amplifier Runes =====
  rune_ink_weight: {
    id: 'rune_ink_weight',
    name: '重墨凝锋符',
    category: 'stat',
    rarity: 'common',
    color: 'gold',
    shortEffect: '全队普攻与技能伤害 +14%',
    desc: '浓墨压纸，全队造成的直接与范围伤害整体提升 14%。',
    effects: { globalDamageMult: 0.14 },
  },
  rune_rapid_brush: {
    id: 'rune_rapid_brush',
    name: '疾笔连书符',
    category: 'stat',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '全队攻击速度 +18%',
    desc: '落笔如飞，全队普攻频率提升 18%（同步加快普攻回能与叠层）。',
    effects: { attackSpeedMult: 0.18 },
  },
  rune_long_sight: {
    id: 'rune_long_sight',
    name: '望山远眸符',
    category: 'stat',
    rarity: 'common',
    color: 'gold',
    shortEffect: '全队射程 +14%',
    desc: '全队攻击射程扩大 14%，更早跨弯道覆盖入山关与中段山道。',
    effects: { globalRangeMult: 0.14 },
  },
  rune_wide_seal: {
    id: 'rune_wide_seal',
    name: '广域符阵符',
    category: 'stat',
    rarity: 'common',
    color: 'vermilion',
    shortEffect: '溅射与大招范围 +18%',
    desc: '所有普攻溅射与手动大招作用半径扩大 18%，更容易一次框住整波敌群。',
    effects: { aoeRadiusMult: 0.18 },
  },
  rune_pierce_stone: {
    id: 'rune_pierce_stone',
    name: '裂石穿岩符',
    category: 'stat',
    rarity: 'common',
    color: 'gold',
    shortEffect: '穿甲 +30% · 对重甲 +15%伤',
    desc: '全队护甲穿透 +30%，对自带护甲的石甲山魅额外造成 15% 伤害。',
    effects: { armorPenetration: 0.3, vsArmoredDamageMult: 0.15 },
  },
  rune_crit_edge: {
    id: 'rune_crit_edge',
    name: '绝影会心符',
    category: 'stat',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '暴击率 +18% · 暴伤 +35%',
    desc: '全队暴击率提升 18%，暴击倍率额外 +0.35（与锋/影暴击流强联动）。',
    effects: { critChance: 0.18, critDamageBonus: 0.35 },
  },
  rune_ult_power: {
    id: 'rune_ult_power',
    name: '千钧符威符',
    category: 'stat',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '全队大招伤害 +24%',
    desc: '所有手动大招基础威力提升 24%，与破阵绝机和蓄势待发乘算叠加。',
    effects: { ultDamageMult: 0.24 },
  },
  rune_star_resonance: {
    id: 'rune_star_resonance',
    name: '聚星升华符',
    category: 'stat',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '2★/3★ 英雄伤害额外 +22%',
    desc: '所有 2 星与 3 星英雄的普攻及技能伤害额外提升 22%，放大升星收益。',
    effects: { highStarDamageMult: 0.22 },
  },
  rune_cinder_oil: {
    id: 'rune_cinder_oil',
    name: '松烟火油符',
    category: 'stat',
    rarity: 'common',
    color: 'vermilion',
    shortEffect: '灼烧 +45% · 护甲穿透 +8%',
    desc: '松烟助燃，所有持续灼烧伤害提升 45%，并令全队获得 8% 护甲穿透。',
    effects: { burnDamageMult: 0.45, armorPenetration: 0.08 },
  },
  rune_deep_frost: {
    id: 'rune_deep_frost',
    name: '寒渊凝霜符',
    category: 'stat',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '控场 +12% · 受控 +8%伤',
    desc: '减速、冰封与冰印持续时间 +12%，且全队对受控敌人伤害 +8%。',
    effects: { controlDurationMult: 0.12, vsControlledDamageMult: 0.08 },
  },

  // ===== 8 Mechanic & Tactical Combo Runes =====
  rune_first_strike: {
    id: 'rune_first_strike',
    name: '先声夺人符',
    category: 'mechanic',
    rarity: 'common',
    color: 'gold',
    shortEffect: '≥75%血 +30%伤 · 穿甲 +10%',
    desc: '攻击血量不低于 75% 的山魅时伤害 +30%，且全队护甲穿透提升 10%。',
    effects: { vsHighHpDamageMult: 0.3, armorPenetration: 0.1 },
  },
  rune_mercy_cut: {
    id: 'rune_mercy_cut',
    name: '斩草除根符',
    category: 'mechanic',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '≤45%血 +36%伤 · 攻速 +8%',
    desc: '攻击半血以下（≤45%）目标时伤害 +36%，且全队攻击速度提升 8%。',
    effects: { vsLowHpDamageMult: 0.36, attackSpeedMult: 0.08 },
  },
  rune_execute_seal: {
    id: 'rune_execute_seal',
    name: '绝命断煞符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '直击斩杀 ≤7% 非首领山魅',
    desc: '英雄普攻与大招直击命中非首领敌人后，若目标剩余生命 ≤7% 则直接斩灭。',
    effects: { executeThreshold: 0.07 },
  },
  rune_ult_shield: {
    id: 'rune_ult_shield',
    name: '化劲筑垣符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '破阵绝机回 +1 护盾 · 上限 +2',
    desc: '每次打出「破阵绝机」大招，立刻为封山阵眼回复 1 点护盾，护盾上限 +2。',
    effects: { perfectUltShield: 1, maxGateShield: 2 },
  },
  rune_wave_charge: {
    id: 'rune_wave_charge',
    name: '蓄锋迎敌符',
    category: 'mechanic',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '开波全队额外 +18 能量',
    desc: '每波开启时所有上阵英雄额外获得 18 点起始能量，更快迎来首轮绝机。',
    effects: { waveStartEnergy: 18 },
  },
  rune_kill_siphon: {
    id: 'rune_kill_siphon',
    name: '汲墨蓄灵符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '击杀山魅回 +1.5 能量',
    desc: '英雄击杀非召唤山魅时额外回复 1.5 点能量（1.5 秒内最多触发 10 点）。',
    effects: { killEnergyBonus: 1.5 },
  },
  rune_choke_knock: {
    id: 'rune_choke_knock',
    name: '关隘震退符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '全队击退+25% · 隘口+14%伤',
    desc: '全队击退距离 +25%，且「隘口」符位英雄普攻溅射与大招伤害额外 +14%。',
    effects: { knockbackMult: 0.25, chokeExtraAoe: 0.14 },
  },
  rune_tri_terrain: {
    id: 'rune_tri_terrain',
    name: '三才共鸣符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'gold',
    shortEffect: '高台+12% 隘口+15% 泉眼+18%能',
    desc: '同时强化三类符位：高台伤害 +12%、隘口溅射与大招 +15%、泉眼回能 +18%。',
    effects: { highlandDamageBonus: 0.12, chokeExtraAoe: 0.15, springExtraEnergy: 0.18 },
  },

  // ===== 4 Economy & Utility Runes =====
  rune_scroll_reroll: {
    id: 'rune_scroll_reroll',
    name: '灵签改命符',
    category: 'economy',
    rarity: 'common',
    color: 'gold',
    shortEffect: '立刻 +4 重随 · 全队攻速 +8%',
    desc: '立刻获得 4 次三选一重随机会，且全队攻速提升 8%，更稳凑齐升星与 4/6 羁绊。',
    effects: { grantRerolls: 4, attackSpeedMult: 0.08 },
  },
  rune_jade_repair: {
    id: 'rune_jade_repair',
    name: '青玉补阵符',
    category: 'economy',
    rarity: 'common',
    color: 'cyan',
    shortEffect: '立刻修 3 血 · 每波 +1 护盾',
    desc: '立刻修复 3 点封山阵眼生命，且此后每波起始护盾与上限额外 +1。',
    effects: { healBaseHp: 3, waveStartShield: 1, maxGateShield: 1 },
  },
  rune_blood_pact: {
    id: 'rune_blood_pact',
    name: '背水玄符',
    category: 'economy',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '阵眼≤60%血全队 +30%伤 · +2重随',
    desc: '封山阵眼生命不高于 60% 时，全队伤害大幅提升 30%；并立刻获得 2 次重随。',
    effects: { lowGateHpDamageMult: 0.3, grantRerolls: 2 },
  },
  rune_vanguard_oath: {
    id: 'rune_vanguard_oath',
    name: '前锋铁誓符',
    category: 'economy',
    rarity: 'common',
    color: 'gold',
    shortEffect: '近阵眼+30%伤 · 修3血 · 每波+1盾',
    desc: '山魅逼近阵眼时全队 +30% 伤害；立刻修复 3 点生命，且每波起始护盾 +1。',
    effects: { nearGateDamageMult: 0.3, healBaseHp: 3, waveStartShield: 1, maxGateShield: 1 },
  },

  // ===== Block 4A: 4 Tactical Counter & Boss-Break Runes (indices 40..43) =====
  rune_sky_hunter: {
    id: 'rune_sky_hunter',
    name: '射雕御空符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '射程+8% · 对空+28% · 反隐+18%',
    desc: '全队攻击射程 +8%，对飞行目标伤害 +28%，对潜行、雾隐或已显形目标伤害 +18%（克制风纸蛾、隐雾魅与裂风墨鹏）。',
    effects: { globalRangeMult: 0.08, vsFlyingDamageMult: 0.28, vsStealthDamageMult: 0.18 },
  },
  rune_ink_breaker: {
    id: 'rune_ink_breaker',
    name: '破墨镇盾符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'gold',
    shortEffect: '对墨盾伤+45% · 护甲穿透+12%',
    desc: '全队普攻、溅射与手动大招对敌方墨盾的碎盾伤害额外 +45%（与大招绝机碎盾乘算），且全队护甲穿透 +12%。',
    effects: { shieldDamageBonus: 0.45, armorPenetration: 0.12 },
  },
  rune_debuff_surge: {
    id: 'rune_debuff_surge',
    name: '裂势追击符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'cyan',
    shortEffect: '对破甲/削甲/易伤目标 +14%伤',
    desc: '全队攻击处于破甲、削甲或易伤状态的目标时，伤害额外 +14%（放大起手连携与阵印收益）。',
    effects: { vsDebuffedDamageMult: 0.14 },
  },
  rune_boss_slayer: {
    id: 'rune_boss_slayer',
    name: '斩岳封山符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'vermilion',
    shortEffect: '对精英与关底首领 +20%伤',
    desc: '全队对赤纹巡山魁等精英与所有关底首领伤害额外 +20%（专攻第 13 波后重甲精英与第 30 波终战首领）。',
    effects: { vsBossEliteDamageMult: 0.2 },
  },

  // ===== Block 4B: 4 Build-Around Scaling & Synergy-Payoff Runes (indices 44..47) =====
  rune_shield_bulwark: {
    id: 'rune_shield_bulwark',
    name: '玄垣反震符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '阵眼持盾全队+10%伤 · 盾上限+2',
    desc: '封山阵眼保有护盾（≥1 点）时，全队造成伤害额外 +10%，且阵眼护盾上限永久 +2（与镇岳/青梭/赤罡强联动）。',
    effects: { shieldedDamageMult: 0.1, maxGateShield: 2 },
  },
  rune_burn_catalyst: {
    id: 'rune_burn_catalyst',
    name: '烬墨引燃符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '对灼烧目标全队直伤+9%',
    desc: '全队普攻与大招命中已灼烧目标时直接伤害额外 +9%（专注直伤追击，不与持续灼烧叠乘）。',
    effects: { vsBurningDamageMult: 0.09 },
  },
  rune_combo_tempo: {
    id: 'rune_combo_tempo',
    name: '连珠御气符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '对起手印记目标+16%伤 · 回能+6%',
    desc: '攻击带有大招起手印记的目标时全队伤害额外 +16%（放大绝机连携收割窗口），且全队普攻与自然回能 +6%。',
    effects: { vsUltSetupDamageMult: 0.16, energyGainMult: 0.06 },
  },
  rune_craft_ledger: {
    id: 'rune_craft_ledger',
    name: '百符秘录符',
    category: 'economy',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '每持1符+1.5%伤(上限+12%) · +1重随',
    desc: '立刻获得 1 次重随；你每持有 1 枚符文（含本符），全队直接与技能伤害额外 +1.5%（最高叠加至 +12%）。',
    effects: { damagePerRuneBonus: 0.015, grantRerolls: 1 },
  },

  // ===== Block 18: 4 Capstone Build-Defining Runes (indices 48..51, total 52 runes) =====
  rune_interrupt_surge: {
    id: 'rune_interrupt_surge',
    name: '断势回澜符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '首领破招全队+15能/3s易伤 · 精英暴+10%',
    desc: '每次打断关底首领红警蓄力，全队立刻回能 15 且令首领额外陷入 3.0 秒 25% 易伤（可起手）；全队对精英与首领暴击率 +10%。',
    effects: {
      bossInterruptTeamEnergy: 15,
      bossInterruptVulnSec: 3.0,
      vsBossEliteCritChance: 0.1,
    },
  },
  rune_mirror_harmony: {
    id: 'rune_mirror_harmony',
    name: '双契映灵符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'gold',
    shortEffect: '每条4/6阶羁绊 +6%伤/+4%攻速(上限3层)',
    desc: '场上每激活 1 条 4 阶或 6 阶羁绊，全队直接与技能伤害 +6%、攻速 +4%（最高计 3 条 = +18% 伤 / +12% 攻速）。',
    effects: {
      highSynergyDmgBonus: 0.06,
      highSynergyAtkSpdBonus: 0.04,
    },
  },
  rune_pierce_afterburn: {
    id: 'rune_pierce_afterburn',
    name: '裂甲追星符',
    category: 'mechanic',
    rarity: 'rare',
    color: 'vermilion',
    shortEffect: '单攻暴击再穿20%甲+碎18%当前盾 · 暴击+8%',
    desc: '全队暴击率 +8%；单体普攻（非溅射）触发暴击时额外穿透 20% 护甲，并对带墨盾目标额外击碎 18% 当前墨盾（保底破盾 12）。',
    effects: {
      critChance: 0.08,
      singleCritArmorPen: 0.2,
      singleCritShieldBreakRatio: 0.18,
    },
  },
  rune_echo_reservoir: {
    id: 'rune_echo_reservoir',
    name: '余韵蓄灵符',
    category: 'mechanic',
    rarity: 'epic',
    color: 'cyan',
    shortEffect: '绝机连携3s+16%速/+20%能 · 溢出+15',
    desc: '全队大招溢出充能上限 +15；打出无灵脉冲突的破阵绝机且触发连携或命中 ≥4 敌时，全队获 3.0 秒「余韵」：攻速 +16%、回能 +20%。',
    effects: {
      extraOvercharge: 15,
      perfectUltEchoBuffSec: 3.0,
    },
  },
};

export const ALL_RUNE_IDS: readonly RuneId[] = Object.keys(RUNE_DEFS) as RuneId[];

function emptyTagCounts(): Record<Tag, number> {
  return { 焰: 0, 霜: 0, 锋: 0, 盾: 0, 星: 0, 影: 0 };
}

export function createEmptyRuneBonuses(): RuneBonuses {
  return {
    attackSpeedMult: 1.0,
    burnDamageMult: 1.0,
    controlDurationMult: 1.0,
    waveStartShield: 0,
    maxGateShield: 0,
    critChance: 0,
    critDamageBonus: 0,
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
    bonusTagCounts: emptyTagCounts(),
    globalDamageMult: 1.0,
    globalRangeMult: 1.0,
    ultDamageMult: 1.0,
    energyGainMult: 1.0,
    vsArmoredDamageMult: 1.0,
    vsHighHpDamageMult: 1.0,
    vsLowHpDamageMult: 1.0,
    highStarDamageMult: 1.0,
    executeThreshold: 0,
    perfectUltShield: 0,
    waveStartEnergy: 0,
    killEnergyBonus: 0,
    lowGateHpDamageMult: 1.0,
    vsFlyingDamageMult: 1.0,
    vsStealthDamageMult: 1.0,
    shieldDamageBonus: 0,
    vsDebuffedDamageMult: 1.0,
    vsBossEliteDamageMult: 1.0,
    shieldedDamageMult: 1.0,
    vsBurningDamageMult: 1.0,
    vsUltSetupDamageMult: 1.0,
    runeCountDamageMult: 1.0,
    bossInterruptTeamEnergy: 0,
    bossInterruptVulnSec: 0,
    vsBossEliteCritChance: 0,
    highSynergyDmgBonus: 0,
    highSynergyAtkSpdBonus: 0,
    singleCritArmorPen: 0,
    singleCritShieldBreakRatio: 0,
    perfectUltEchoBuffSec: 0,
  };
}

export function computeRuneBonuses(ownedRunes: readonly RuneId[]): RuneBonuses {
  let attackSpeedMult = 1.0;
  let burnDamageMult = 1.0;
  let controlDurationMult = 1.0;
  let waveStartShield = 0;
  let maxGateShield = 0;
  let critChance = 0;
  let critDamageBonus = 0;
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
  const bonusTagCounts = emptyTagCounts();
  let globalDamageMult = 1.0;
  let globalRangeMult = 1.0;
  let ultDamageMult = 1.0;
  let energyGainMult = 1.0;
  let vsArmoredDamageMult = 1.0;
  let vsHighHpDamageMult = 1.0;
  let vsLowHpDamageMult = 1.0;
  let highStarDamageMult = 1.0;
  let executeThreshold = 0;
  let perfectUltShield = 0;
  let waveStartEnergy = 0;
  let killEnergyBonus = 0;
  let lowGateHpDamageMult = 1.0;
  let vsFlyingDamageMult = 1.0;
  let vsStealthDamageMult = 1.0;
  let shieldDamageBonus = 0;
  let vsDebuffedDamageMult = 1.0;
  let vsBossEliteDamageMult = 1.0;
  let shieldedDamageMult = 1.0;
  let vsBurningDamageMult = 1.0;
  let vsUltSetupDamageMult = 1.0;
  let damagePerRuneBonus = 0;
  let bossInterruptTeamEnergy = 0;
  let bossInterruptVulnSec = 0;
  let vsBossEliteCritChance = 0;
  let highSynergyDmgBonus = 0;
  let highSynergyAtkSpdBonus = 0;
  let singleCritArmorPen = 0;
  let singleCritShieldBreakRatio = 0;
  let perfectUltEchoBuffSec = 0;

  for (let i = 0; i < ownedRunes.length; i++) {
    const e = RUNE_DEFS[ownedRunes[i]!].effects;
    if (e.attackSpeedMult) attackSpeedMult += e.attackSpeedMult;
    if (e.burnDamageMult) burnDamageMult += e.burnDamageMult;
    if (e.controlDurationMult) controlDurationMult += e.controlDurationMult;
    if (e.waveStartShield) waveStartShield += e.waveStartShield;
    if (e.maxGateShield) maxGateShield += e.maxGateShield;
    if (e.critChance) critChance += e.critChance;
    if (e.critDamageBonus) critDamageBonus += e.critDamageBonus;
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
    if (e.bonusTag) bonusTagCounts[e.bonusTag] += 1;
    if (e.globalDamageMult) globalDamageMult += e.globalDamageMult;
    if (e.globalRangeMult) globalRangeMult += e.globalRangeMult;
    if (e.ultDamageMult) ultDamageMult += e.ultDamageMult;
    if (e.energyGainMult) energyGainMult += e.energyGainMult;
    if (e.vsArmoredDamageMult) vsArmoredDamageMult += e.vsArmoredDamageMult;
    if (e.vsHighHpDamageMult) vsHighHpDamageMult += e.vsHighHpDamageMult;
    if (e.vsLowHpDamageMult) vsLowHpDamageMult += e.vsLowHpDamageMult;
    if (e.highStarDamageMult) highStarDamageMult += e.highStarDamageMult;
    if (e.executeThreshold) executeThreshold = Math.max(executeThreshold, e.executeThreshold);
    if (e.perfectUltShield) perfectUltShield += e.perfectUltShield;
    if (e.waveStartEnergy) waveStartEnergy += e.waveStartEnergy;
    if (e.killEnergyBonus) killEnergyBonus += e.killEnergyBonus;
    if (e.lowGateHpDamageMult) lowGateHpDamageMult += e.lowGateHpDamageMult;
    if (e.vsFlyingDamageMult) vsFlyingDamageMult += e.vsFlyingDamageMult;
    if (e.vsStealthDamageMult) vsStealthDamageMult += e.vsStealthDamageMult;
    if (e.shieldDamageBonus) shieldDamageBonus += e.shieldDamageBonus;
    if (e.vsDebuffedDamageMult) vsDebuffedDamageMult += e.vsDebuffedDamageMult;
    if (e.vsBossEliteDamageMult) vsBossEliteDamageMult += e.vsBossEliteDamageMult;
    if (e.shieldedDamageMult) shieldedDamageMult += e.shieldedDamageMult;
    if (e.vsBurningDamageMult) vsBurningDamageMult += e.vsBurningDamageMult;
    if (e.vsUltSetupDamageMult) vsUltSetupDamageMult += e.vsUltSetupDamageMult;
    if (e.damagePerRuneBonus) damagePerRuneBonus += e.damagePerRuneBonus;
    if (e.bossInterruptTeamEnergy) bossInterruptTeamEnergy += e.bossInterruptTeamEnergy;
    if (e.bossInterruptVulnSec) bossInterruptVulnSec = Math.max(bossInterruptVulnSec, e.bossInterruptVulnSec);
    if (e.vsBossEliteCritChance) vsBossEliteCritChance += e.vsBossEliteCritChance;
    if (e.highSynergyDmgBonus) highSynergyDmgBonus += e.highSynergyDmgBonus;
    if (e.highSynergyAtkSpdBonus) highSynergyAtkSpdBonus += e.highSynergyAtkSpdBonus;
    if (e.singleCritArmorPen) singleCritArmorPen += e.singleCritArmorPen;
    if (e.singleCritShieldBreakRatio) {
      singleCritShieldBreakRatio = Math.max(singleCritShieldBreakRatio, e.singleCritShieldBreakRatio);
    }
    if (e.perfectUltEchoBuffSec) {
      perfectUltEchoBuffSec = Math.max(perfectUltEchoBuffSec, e.perfectUltEchoBuffSec);
    }
  }

  const runeCountDamageMult =
    damagePerRuneBonus > 0 ? 1 + Math.min(0.12, damagePerRuneBonus * ownedRunes.length) : 1.0;

  return {
    attackSpeedMult,
    burnDamageMult,
    controlDurationMult,
    waveStartShield,
    maxGateShield,
    critChance,
    critDamageBonus,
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
    bonusTagCounts,
    globalDamageMult,
    globalRangeMult,
    ultDamageMult,
    energyGainMult,
    vsArmoredDamageMult,
    vsHighHpDamageMult,
    vsLowHpDamageMult,
    highStarDamageMult,
    executeThreshold,
    perfectUltShield,
    waveStartEnergy,
    killEnergyBonus,
    lowGateHpDamageMult,
    vsFlyingDamageMult,
    vsStealthDamageMult,
    shieldDamageBonus,
    vsDebuffedDamageMult,
    vsBossEliteDamageMult,
    shieldedDamageMult,
    vsBurningDamageMult,
    vsUltSetupDamageMult,
    runeCountDamageMult,
    bossInterruptTeamEnergy,
    bossInterruptVulnSec,
    vsBossEliteCritChance,
    highSynergyDmgBonus,
    highSynergyAtkSpdBonus,
    singleCritArmorPen,
    singleCritShieldBreakRatio,
    perfectUltEchoBuffSec,
  };
}
