import { SeededRng } from '../rng';
import type { EndlessAffixDef, EndlessAffixId, EndlessPactDef, EndlessPactId } from '../types';

export const ALL_ENDLESS_AFFIX_IDS: readonly EndlessAffixId[] = [
  'shield_tide',
  'frost_heart',
  'swift_ink',
  'shroud_mist',
  'spirit_surge',
  'lotus_symbiosis',
  'banner_vanguard',
  'resonance_flux',
];

export const ENDLESS_AFFIX_DEFS: Readonly<Record<EndlessAffixId, EndlessAffixDef>> = {
  shield_tide: {
    id: 'shield_tide',
    name: '玄盾潮',
    shortTag: '玄盾潮 · 全体+30%墨盾',
    counterHint: '留大招打破阵绝机碎盾，星/锋高频爆发最克制',
    desc: '本轮全部非召唤敌军入场额外获 +30% 最大生命墨盾（总上限 65%）；持盾期阻断普攻控场与影(6)斩杀',
  },
  frost_heart: {
    id: 'frost_heart',
    name: '冰心抗脉',
    shortTag: '冰心抗脉 · 控抗+35%/退抗+40%',
    counterHint: '切纯伤/灼烧/穿甲直伤，勿过度依赖控场与击退',
    desc: '本轮敌军控场韧性 +35%（上限 85%）且击退抗性 +40%（上限 100%），考验纯输出与爆发',
  },
  swift_ink: {
    id: 'swift_ink',
    name: '疾墨奔袭',
    shortTag: '疾墨奔袭 · 移速+22% / 血-10%',
    counterHint: '前段高台铺射程，及时放控场/击退拦住快怪',
    desc: '本轮敌军移速 +22% 但最大生命 -10%，节奏更急促，考验前段拦截与手操反应',
  },
  shroud_mist: {
    id: 'shroud_mist',
    name: '暗雾弥山',
    shortTag: '暗雾弥山 · 重甲后排潜行3.5s',
    counterHint: '备战席可临阵换影/反隐上场，或靠溅射/大招群伤破隐',
    desc: '本轮玄龟魅、招魂/医魅、爆炭魅与精英入场潜行 3.5 秒；任意范围伤害/大招可显形 1.6~3 秒',
  },
  spirit_surge: {
    id: 'spirit_surge',
    name: '聚灵狂潮',
    shortTag: '聚灵狂潮 · 击杀+3能 / 敌量+25%',
    counterHint: '爽快大招连发局！优先大范围 AoE，高飞升注意连招不冲突',
    desc: '每波敌群数量 +25%，且每击杀 1 名非召唤山魅为最近友军回复 +3 能量（1.5秒单人上限10能）',
  },
  lotus_symbiosis: {
    id: 'lotus_symbiosis',
    name: '医煞共生',
    shortTag: '医煞共生 · 医魅/首领每6s群疗5%',
    counterHint: '优先点杀医魅或以高伤灼烧/易伤连招速秒首领',
    desc: '战中每 6 秒，若场上存在青莲医魅或首领，全体敌军回复 5% 最大生命（首领回复 2%）',
  },
  banner_vanguard: {
    id: 'banner_vanguard',
    name: '战幡齐鸣',
    shortTag: '战幡齐鸣 · 增援幡角+7s鼓舞',
    counterHint: '先挂灼烧/冰封/易伤/破甲可封印 7s 鼓舞，优先断冲斩幡',
    desc: '每波额外增援 1 名墨幡魅与 2 名冲阵角魅；战中每 7 秒未挂异常状态的非召唤敌军获 1.8s 加速（+35%）与 +8% 墨盾（上限 65%）',
  },
  resonance_flux: {
    id: 'resonance_flux',
    name: '灵潮过载',
    shortTag: '灵潮过载 · 绝机+25%/+4能 · 散阵×0.75/红警-15%',
    counterHint: '高风险手操爽局！紧盯首领红警与绝机时机，严禁盲按过早大招',
    desc: '破阵绝机大招伤害再 +25% 且额外返 4 点能量；但过早散阵伤害再 ×0.75，首领红警蓄力时长缩短 15%',
  },
};

export const ALL_ENDLESS_PACT_IDS: readonly EndlessPactId[] = [
  'pact_star_ascend',
  'pact_tag_imprint',
  'pact_overdrive_ult',
  'pact_gate_fortify',
  'pact_spirit_reforge',
  'pact_ember_frenzy',
  'pact_frost_shatter',
  'pact_terrain_resonance',
  'pact_dual_echo',
  'pact_blood_forge',
];

export const ENDLESS_PACT_DEFS: Readonly<Record<EndlessPactId, EndlessPactDef>> = {
  pact_star_ascend: {
    id: 'pact_star_ascend',
    name: '破界跃升',
    color: 'gold',
    headline: '主力英雄立刻 +1★（满星则全队伤 +22%）',
    subline: '代价：无尽敌军移速永久 +6% · 适合追 3★ 核心破后期血线',
  },
  pact_tag_imprint: {
    id: 'pact_tag_imprint',
    name: '灵脉拓印',
    color: 'cyan',
    headline: '最接近下一阶羁绊的标签永久 +1（全满则全队伤 +15%）',
    subline: '助冲双 6 阶或三 4 阶神阵，无副作用',
  },
  pact_overdrive_ult: {
    id: 'pact_overdrive_ult',
    name: '绝机超载',
    color: 'vermilion',
    headline: '破阵绝机伤害再 +35%，大招碎盾升至 2.2×',
    subline: '代价：过早散阵伤害再 ×0.75 · 高手手操收益极高',
  },
  pact_gate_fortify: {
    id: 'pact_gate_fortify',
    name: '固关修阵',
    color: 'gold',
    headline: '立刻回 5 点阵眼命，每波护盾 +2 / 上限 +4',
    subline: '稳住无尽容错底盘，扛住快怪与首领威压',
  },
  pact_spirit_reforge: {
    id: 'pact_spirit_reforge',
    name: '灵潮重铸',
    color: 'cyan',
    headline: '立刻获 +3 重随次数，全队回能速度永久 +15%',
    subline: '加速大招循环与换牌找关键符文',
  },
  pact_ember_frenzy: {
    id: 'pact_ember_frenzy',
    name: '焚血灵引',
    color: 'vermilion',
    headline: '全队暴击率 +14%，灼烧与易伤持续时间 +35%',
    subline: '代价：阵眼最大生命永久 -3（最低留 5）· 极限增伤冲高层输出',
  },
  pact_frost_shatter: {
    id: 'pact_frost_shatter',
    name: '镇煞玄镜',
    color: 'cyan',
    headline: '对受控与破甲目标伤害 +25%，首领破招返还 35% 能量',
    subline: '代价：无尽敌军护甲永久 +10 · 专克首领与高血精锐',
  },
  pact_terrain_resonance: {
    id: 'pact_terrain_resonance',
    name: '山河共鸣',
    color: 'gold',
    headline: '全队攻速 +15%，高台/隘口/泉眼地形加成再提升 50%',
    subline: '代价：无尽敌军最大生命永久 +10% · 阵型摆位高手稳赚不赔',
  },
  pact_dual_echo: {
    id: 'pact_dual_echo',
    name: '双绝回响',
    color: 'gold',
    headline: '破阵绝机命中≥3敌触发 32% 破甲余震（碎盾 1.5×）并返 8 能',
    subline: '代价：阵眼护盾上限永久 -1（最低留 1）· 专为高层无尽破厚甲群潮',
  },
  pact_blood_forge: {
    id: 'pact_blood_forge',
    name: '淬墨铸锋',
    color: 'vermilion',
    headline: '全队对精英与首领伤害 +28%，每次首领破招全队回 10 能并修阵 +1 命',
    subline: '代价：无尽非首领常规山魅血量永久 +12% · 专斩高层首领与双王压境',
  },
};

export function isValidEndlessAffixId(val: unknown): val is EndlessAffixId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(ENDLESS_AFFIX_DEFS, val);
}

export function isValidEndlessPactId(val: unknown): val is EndlessPactId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(ENDLESS_PACT_DEFS, val);
}

/**
 * Returns true on every 10th deep Endless wave starting at Wave 50 (W50, W60, W70...),
 * where two distinct Bosses march staggered onto the field ("双王压境").
 */
export function isEndlessTwinBossWave(wave: number): boolean {
  return Number.isFinite(wave) && wave >= 50 && Math.floor(wave) % 10 === 0;
}

export interface EndlessPhaseInfo {
  readonly tier: 1 | 2 | 3;
  readonly label: string;
  readonly desc: string;
}

export function getEndlessPhaseInfo(wave: number): EndlessPhaseInfo {
  const safeWave = Number.isFinite(wave) ? Math.floor(wave) : 31;
  if (safeWave >= 50) {
    return {
      tier: 3,
      label: '墨渊双王',
      desc: '双词缀叠压 · 每 10 波双首领联袂压境（破局赠 +1 重随与 +1 阵命）',
    };
  }
  if (safeWave >= 41) {
    return {
      tier: 2,
      label: '双劫交叠',
      desc: '每 5 波同时激活 2 条环境词缀，第 50 波起开启双王压境',
    };
  }
  return {
    tier: 1,
    label: '初入余潮',
    desc: '每 5 波轮换 1 条环境词缀，击破首领三选一奇策',
  };
}

/**
 * Deterministic 5-wave Endless cycle affix picker:
 * - Waves 31..40 (cycles 0..1): 1 affix per 5-wave cycle
 * - Waves 41+    (cycles 2+):   2 distinct affixes per 5-wave cycle
 * Never repeats the exact previous cycle's primary affix.
 */
export function getEndlessCycleAffixes(seed: number, wave: number): readonly EndlessAffixId[] {
  if (!Number.isFinite(wave) || wave < 31) return [];
  const safeWave = Math.min(10000, Math.floor(wave));
  const cycleIndex = Math.floor((safeWave - 31) / 5);
  const count = safeWave >= 41 ? 2 : 1;

  let prevPrimary: EndlessAffixId | null = null;
  let picked: EndlessAffixId[] = [];
  for (let c = 0; c <= cycleIndex; c++) {
    const rng = new SeededRng(((seed ^ 0x454e444c) + Math.imul(c + 1, 2654435761)) >>> 0);
    const pool = rng.shuffle(ALL_ENDLESS_AFFIX_IDS);
    let primary = pool[0]!;
    let secondary = pool[1]!;
    if (prevPrimary !== null && primary === prevPrimary) {
      primary = pool[1]!;
      secondary = pool[2]!;
    }
    prevPrimary = primary;
    if (c === cycleIndex) {
      picked = count === 2 ? [primary, secondary] : [primary];
    }
  }
  return picked;
}

export function getEndlessCycleRange(wave: number): { readonly startWave: number; readonly endWave: number } {
  const safeWave = Number.isFinite(wave) ? Math.max(31, Math.min(10000, Math.floor(wave))) : 31;
  const cycleIndex = Math.floor((safeWave - 31) / 5);
  const startWave = 31 + cycleIndex * 5;
  return { startWave, endWave: startWave + 4 };
}

export function getNextEndlessCyclePreview(
  seed: number,
  currentWave: number,
): { readonly startWave: number; readonly endWave: number; readonly affixes: readonly EndlessAffixId[] } {
  const safeWave = Number.isFinite(currentWave) ? Math.min(10000, Math.floor(currentWave)) : 30;
  const nextStart =
    safeWave < 31 ? 31 : 31 + (Math.floor((safeWave - 31) / 5) + 1) * 5;
  return {
    startWave: nextStart,
    endWave: nextStart + 4,
    affixes: getEndlessCycleAffixes(seed, nextStart),
  };
}
