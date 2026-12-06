import { ALL_MAP_IDS } from '../map';
import { SeededRng } from '../rng';
import type { MapId, RuneColor, WeeklyMutatorId } from '../types';

export interface WeeklyMutatorDef {
  readonly id: WeeklyMutatorId;
  readonly name: string;
  readonly shortTag: string;
  readonly color: RuneColor;
  readonly desc: string;
  readonly counterHint: string;
}

export interface WeeklyChallengeConfig {
  readonly weekKey: string;
  readonly seed: number;
  readonly mapId: MapId;
  readonly mutators: readonly [WeeklyMutatorId, WeeklyMutatorId];
}

export const WEEK_KEY_PATTERN = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

export const ALL_WEEKLY_MUTATOR_IDS: readonly WeeklyMutatorId[] = [
  'mut_turbo_energy',
  'mut_glass_cannon',
  'mut_choke_mastery',
  'mut_overclock_boss',
  'mut_rich_reroll',
  'mut_horde_surge',
  'mut_resonance_surge',
  'mut_iron_vanguard',
  'mut_status_amplify',
  'mut_ascendant_stars',
  'mut_aftershock_pulse',
  'mut_bastion_fervor',
  'mut_overcharge_tide',
  'mut_ideal_resonance',
  'mut_chain_detonation',
  'mut_execution_window',
  'mut_crossfire_tempo',
  'mut_gate_crescendo',
];

export const WEEKLY_MUTATOR_DEFS: Readonly<Record<WeeklyMutatorId, WeeklyMutatorDef>> = {
  mut_turbo_energy: {
    id: 'mut_turbo_energy',
    name: '灵泉奔涌',
    shortTag: '回能+35% · 敌速+15%',
    color: 'cyan',
    desc: '全队回能效率 +35%，敌军移速 +15%',
    counterHint: '高频大招对拼快攻，建议配霜控或击退拖慢冲锋',
  },
  mut_glass_cannon: {
    id: 'mut_glass_cannon',
    name: '背水破釜',
    shortTag: '全伤+20% · 命盾减半',
    color: 'vermilion',
    desc: '全队所有攻击与技能伤害 +20%，但阵眼生命与护盾上限均减半（10 命）',
    counterHint: '高爆发低容错，优先高台防空与精准破阵绝机防止漏怪',
  },
  mut_choke_mastery: {
    id: 'mut_choke_mastery',
    name: '双倍地形',
    shortTag: '地形翻倍 · 敌血+18%',
    color: 'gold',
    desc: '高台(+50%射程)/隘口(+50%范围伤)/泉眼(+60%回能)地形加成翻倍，敌军血量 +18%',
    counterHint: '严格按绝配地形换位，双倍地形收益远高于常规对局',
  },
  mut_overclock_boss: {
    id: 'mut_overclock_boss',
    name: '首领狂潮',
    shortTag: '首领加速 · 断技返50%能',
    color: 'vermilion',
    desc: '首领护盾 +20% 且秘技冷却 -20%；破招打断返还 50% 能量并令首领 3s 易伤 +35%',
    counterHint: '首领波保留大招专抓红警破招，借返能与 35% 易伤反手集火',
  },
  mut_rich_reroll: {
    id: 'mut_rich_reroll',
    name: '天工重铸',
    shortTag: '重随+4 · 敌甲+12',
    color: 'gold',
    desc: '开局 +4 次三选一重随且每清 5 波再赠 +1 次，敌军全员护甲 +12',
    counterHint: '善用充裕重随快速凑出高阶羁绊，优先锋破甲或焰/霜无视护甲手段',
  },
  mut_horde_surge: {
    id: 'mut_horde_surge',
    name: '墨潮倍增',
    shortTag: '敌群+30% · 击杀+2能',
    color: 'cyan',
    desc: '常规敌群数量 +30% 且单体血量 -10%，击杀非召唤敌额外回 2 能量',
    counterHint: '隘口范围伤害与焰/影连环收割的大舞台，注意勿让残血杂兵漏网',
  },
  mut_resonance_surge: {
    id: 'mut_resonance_surge',
    name: '连携狂潮',
    shortTag: '连携/绝机+30% · 散阵-20%',
    color: 'cyan',
    desc: '大招命中起手连携或破阵绝机时伤害再 +30%，但过早散阵伤害额外 -20%',
    counterHint: '严禁乱按大招！耐心卡起手先手与破阵绝机窗口可打出极高爆发',
  },
  mut_iron_vanguard: {
    id: 'mut_iron_vanguard',
    name: '重甲铁壁',
    shortTag: '阵盾翻倍 · 敌盾+25%',
    color: 'gold',
    desc: '开局附赠 +3 阵眼护盾，每波起始护盾与护盾上限翻倍，但全部非召唤敌入场附带 25% 最大生命墨盾',
    counterHint: '护盾容错拉满但敌群变厚，优先靠破阵绝机碎盾与盾(4/6)持盾增伤推进',
  },
  mut_status_amplify: {
    id: 'mut_status_amplify',
    name: '蚀墨烈痕',
    shortTag: '灼烧+25%破防+40%直伤+10% · 敌血+6%抗控+15%',
    color: 'vermilion',
    desc: '所有灼烧伤害 +25%、破甲/易伤时长 +40% 且对破防目标直伤 +10%，但敌军血量 +6% 且控制抗性 +15%（上限 85%）',
    counterHint: '强化破甲易伤直伤追击与灼烧收割，同时敌军更耐打抗控，须靠裂势破防与绝机清线',
  },
  mut_ascendant_stars: {
    id: 'mut_ascendant_stars',
    name: '星芒齐辉',
    shortTag: '2★+好/绝大招+35%普攻+12%/速+10% · 敌血+10%速+6%',
    color: 'gold',
    desc: '2★/3★ 英雄非过早无冲撞大招 +35%、普攻/持续伤害 +12% 且攻速 +10%，但敌军血量 +10% 且移速 +6%',
    counterHint: '三选一优先追主力升星，高星核心须卡准绝机/好时机放招（过早散阵不享星芒增伤）',
  },
  mut_aftershock_pulse: {
    id: 'mut_aftershock_pulse',
    name: '绝机震波',
    shortTag: '绝机≥3敌30%真伤余震(1.5×碎盾) · 敌速+8%/8秒凝10%盾',
    color: 'cyan',
    desc: '破阵绝机（非冲突）命中 ≥3 敌时触发 30% 无视护甲震波余震（1.5× 碎盾），但全敌移速 +8% 且每 8 秒非召唤敌凝结 10% 最大生命墨盾（上限 25%）',
    counterHint: '严禁散阵空大！攒满聚怪或连招触发破阵绝机，以无视护甲余震与 1.5× 碎盾一键清盾',
  },
  mut_bastion_fervor: {
    id: 'mut_bastion_fervor',
    name: '玄盾激锋',
    shortTag: '每点阵盾+3.5%攻速/+4%暴击(上限8层) · 敌血+14%/漏伤+1',
    color: 'gold',
    desc: '每持有 1 点阵眼护盾，全队获得 +3.5% 攻速与 +4% 暴击率（至多计 8 点：+28% 攻速/+32% 暴击），但全敌血量 +14% 且非首领敌漏关伤害 +1',
    counterHint: '优先构筑盾系、护盾符文与筑盾英雄保持高额阵眼护盾，一旦失盾或漏怪代价陡增',
  },
  mut_overcharge_tide: {
    id: 'mut_overcharge_tide',
    name: '蓄势潮涌',
    shortTag: '蓄势上限+25·每10蓄势大招+8% · 敌血+12%/普攻回能-15%',
    color: 'cyan',
    desc: '全队蓄势上限 +25，且每持有 10 点蓄势（超过 100 的溢出能量）令大招伤害 +8%（可与蓄势待发符叠加）；但敌军血量 +12% 且英雄普攻回能 -15%',
    counterHint: '抢占泉眼与回能/蓄势符文，将能量蓄至 130~165+ 再卡破阵绝机释放，单发过载大招威力远超常规',
  },
  mut_ideal_resonance: {
    id: 'mut_ideal_resonance',
    name: '地脉同调',
    shortTag: '绝配地形+12%暴击/+15%穿甲/+10%回能 · 错配-15%伤/敌血+12%',
    color: 'gold',
    desc: '部署在绝配地形（含镜湖跨岸镜映共享绝配地形）的英雄获得 +12% 暴击率、+15% 护甲穿透与 +10% 回能；错配地形英雄直伤与大招 -15%，且全敌血量 +12%',
    counterHint: '备战严格按高台/隘口/泉眼绝配换位（镜湖双渡亦可借跨岸镜映触发同调），避开错配减伤惩罚',
  },
  mut_chain_detonation: {
    id: 'mut_chain_detonation',
    name: '蚀痕殉爆',
    shortTag: '带负面状态阵亡16%真伤殉爆(1.35×碎盾) · 敌血+8%/速+4%',
    color: 'vermilion',
    desc: '携带灼烧/减速/冰封/破甲/易伤的非召唤敌阵亡时，触发 110px 无视护甲殉爆（16% 最大生命，1.35× 碎盾，随波次封顶且至多连锁 1 代）；但全敌血量 +8% 且移速 +4%',
    counterHint: '高频铺开灼烧、霜缓、破甲或易伤并在隘口/双渡桥聚怪，靠连环真伤殉爆撕碎重盾群潮',
  },
  mut_execution_window: {
    id: 'mut_execution_window',
    name: '破壳斩势',
    shortTag: '≤45%血+28%(绝机再+25%)/暴+15% · 无盾≥70%-12%/敌血+6%',
    color: 'vermilion',
    desc: '对生命 ≤45% 目标的直伤与大招 +28%（非散阵常规/绝机大招再 +15%/+25%），普攻/溅射额外 +15% 暴击率（上限 95%）与 +25% 暴击伤害；对无盾且生命 ≥70% 目标直伤与大招 -12%（破阵绝机大招减为 -6%，墨盾与灼烧持续伤不受减伤），且全敌血量 +6%',
    counterHint: '前段善用灼烧持续伤或集火压穿无盾目标 70% 护壳，压入 45% 斩杀线后以高暴击与爆发大招一举清场',
  },
  mut_crossfire_tempo: {
    id: 'mut_crossfire_tempo',
    name: '连阵交锋',
    shortTag: '4.5秒异将接力绝机+22%/返10能/全队速+12% · 非绝机-15%断窗/回能-6%/敌血+14%速+5%',
    color: 'cyan',
    desc: '任意无冲撞破阵绝机开启 4.5 秒接力窗，另一英雄在窗内续打无冲撞破阵绝机即触发连阵交锋：伤害 +22%、返还 10 能量并令全队攻速 +12%（持续 3 秒）；非绝机或冲撞大招伤害 -15% 且立刻中断接力窗，全队回能速度 -6%，全敌血量 +14%、移速 +5%',
    counterHint: '严禁非绝机大招打断连环！先手打出破阵绝机铺窗，4.5 秒内由另一主力续接破阵绝机以返能反超回能税并吃满全队攻速',
  },
  mut_gate_crescendo: {
    id: 'mut_gate_crescendo',
    name: '临关绝斩',
    shortTag: '后段≥60%路程直伤+20%(1.25×碎盾) · 前段<42%-20%/敌血+15%速+6%',
    color: 'vermilion',
    desc: '敌军推进至近关后段（路程 ≥60%）时所受直伤与大招 +20% 且碎盾倍率 ×1.25（合计 1.50× 碎盾）；但入场前段（路程 <42%）所受直伤与大招 -20%（灼烧持续伤不受减伤），且全敌血量 +15%、移速 +6%',
    counterHint: '前段善用灼烧持续伤无视 -20% 减伤压血，避免过早击退或前段硬控把敌群拖死在 <42% 区；将爆发与碎盾大招留到近关后段（≥60% 路程）一举收割',
  },
};

const VALID_WEEKLY_MUTATOR_SET = new Set<string>(ALL_WEEKLY_MUTATOR_IDS);

export function isValidWeeklyMutatorId(value: unknown): value is WeeklyMutatorId {
  return typeof value === 'string' && VALID_WEEKLY_MUTATOR_SET.has(value);
}

export function normalizeWeeklyMutators(
  ids: readonly WeeklyMutatorId[] | undefined,
): WeeklyMutatorId[] {
  if (!ids || ids.length === 0) return [];
  const set = new Set<WeeklyMutatorId>();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (isValidWeeklyMutatorId(id)) set.add(id);
  }
  return ALL_WEEKLY_MUTATOR_IDS.filter((id) => set.has(id));
}

function hashWeeklyString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
}

export function getWeeklyChallengeSeed(weekKey: string): number {
  return hashWeeklyString(`runeline-weekly-${weekKey}`);
}

export function getWeeklyChallengeMapIdForPoolSize(weekKey: string, poolSize: number): MapId {
  const len = Math.max(1, Math.min(ALL_MAP_IDS.length, poolSize));
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (match) {
    const year = Number(match[1]);
    const week = Number(match[2]);
    // Sequential rotation guarantees consecutive weeks never repeat the same map
    const idx = ((year * 53 + week) % len + len) % len;
    return ALL_MAP_IDS[idx]!;
  }
  const idx = getWeeklyChallengeSeed(weekKey) % len;
  return ALL_MAP_IDS[idx]!;
}

export function getWeeklyChallengeMapId(weekKey: string): MapId {
  return getWeeklyChallengeMapIdForPoolSize(weekKey, ALL_MAP_IDS.length);
}

export function getWeeklyChallengeMutators(
  weekKey: string,
): readonly [WeeklyMutatorId, WeeklyMutatorId] {
  const seed = hashWeeklyString(`runeline-weekly-mut-${weekKey}`);
  const rng = new SeededRng(seed);
  const picked = rng.shuffle(ALL_WEEKLY_MUTATOR_IDS).slice(0, 2);
  const canonical = normalizeWeeklyMutators(picked);
  return [canonical[0]!, canonical[1]!];
}

export function getWeeklyChallengeConfig(weekKey: string): WeeklyChallengeConfig {
  return {
    weekKey,
    seed: getWeeklyChallengeSeed(weekKey),
    mapId: getWeeklyChallengeMapId(weekKey),
    mutators: getWeeklyChallengeMutators(weekKey),
  };
}
