import {
  ALL_DIFFICULTY_IDS,
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  MAP_DEFS,
  isValidMapId,
  type DifficultyId,
  type EndlessPactDef,
  type EndlessPactId,
  type EnemyDef,
  type EnemyId,
  type MapDef,
  type MapId,
} from '../sim';
import type { MetaProgressData } from './storage';

export interface EnemyCodexMeta {
  readonly firstWave: number;
  readonly firstWaveHint: string;
  readonly roleTag: string;
  readonly mechanicSummary: string;
  readonly counterTip: string;
}

export interface EnemyCodexEntry {
  readonly id: EnemyId;
  readonly def: EnemyDef;
  readonly meta: EnemyCodexMeta;
  readonly discovered: boolean;
  readonly isBoss: boolean;
  readonly discoverHint: string;
}

export interface PactCodexMeta {
  readonly unlockHint: string;
  readonly bestFor: string;
}

export interface PactCodexEntry {
  readonly id: EndlessPactId;
  readonly def: EndlessPactDef;
  readonly meta: PactCodexMeta;
  readonly discovered: boolean;
  readonly discoverHint: string;
}

export interface MapCodexMeta {
  readonly layoutStyle: string;
  readonly terrainFeature: string;
  readonly recommendedPlaystyle: string;
}

export interface MapCodexEntry {
  readonly id: MapId;
  readonly def: MapDef;
  readonly meta: MapCodexMeta;
  readonly cleared: boolean;
  readonly clearedTiers: readonly DifficultyId[];
  readonly bestEndlessWave: number;
}

export type AchievementCategory = 'campaign' | 'collection' | 'mastery' | 'endless';

export const ACHIEVEMENT_CATEGORY_LABELS: Readonly<Record<AchievementCategory, string>> = {
  campaign: '战役征途',
  collection: '收藏构筑',
  mastery: '手操精进',
  endless: '飞升无尽',
};

export type AchievementId =
  | 'ach_first_blood'
  | 'ach_clear_30'
  | 'ach_flawless_clear'
  | 'ach_all_maps_master'
  | 'ach_three_star'
  | 'ach_six_synergy'
  | 'ach_codex_half'
  | 'ach_bestiary_complete'
  | 'ach_hero_roster_12'
  | 'ach_hero_roster_all'
  | 'ach_rune_scholar_30'
  | 'ach_rune_master_all'
  | 'ach_perfect_15_run'
  | 'ach_boss_breaker'
  | 'ach_perfect_100_total'
  | 'ach_daily_clear'
  | 'ach_ascension_2'
  | 'ach_ascension_3'
  | 'ach_endless_40'
  | 'ach_pact_collector'
  | 'ach_puzzle_master'
  | 'ach_weekly_clear'
  | 'ach_endless_50'
  | 'ach_endless_twin_boss'
  | 'ach_mirror_crossing_clear'
  | 'ach_all_maps_ink'
  | 'ach_all_maps_abyss'
  | 'ach_endless_60'
  | 'ach_boss_breaker_25'
  | 'ach_codex_80'
  | 'ach_mirror_crossing_abyss'
  | 'ach_mirror_crossing_endless_40'
  | 'ach_weekly_veteran_3'
  | 'ach_rune_grandmaster_50'
  | 'ach_daily_veteran_3'
  | 'ach_codex_95'
  | 'ach_puzzle_half'
  | 'ach_all_maps_endless_40';

export interface AchievementDef {
  readonly id: AchievementId;
  readonly category: AchievementCategory;
  readonly title: string;
  readonly desc: string;
  readonly shardReward: number;
  readonly icon: string;
}

export interface AchievementCodexEntry {
  readonly def: AchievementDef;
  readonly unlocked: boolean;
  readonly progressText: string;
  readonly progressRatio: number;
}

export interface AchievementEvalContext {
  readonly liveWaveCleared?: number;
  readonly liveRunPerfectUlts?: number;
  readonly liveTotalPerfectUlts?: number;
  readonly liveHasThreeStar?: boolean;
  readonly liveHasSixSynergy?: boolean;
  readonly liveRunPactCount?: number;
  readonly liveEndlessWave?: number;
  readonly liveMapId?: MapId;
}

export interface CodexBucketCount {
  readonly discovered: number;
  readonly total: number;
}

export interface CodexProgressSummary {
  readonly heroes: CodexBucketCount;
  readonly runes: CodexBucketCount;
  readonly enemies: CodexBucketCount;
  readonly pacts: CodexBucketCount;
  readonly maps: CodexBucketCount;
  readonly totalDiscovered: number;
  readonly totalItems: number;
  readonly achievementsUnlocked: number;
  readonly achievementsTotal: number;
}

export const ENEMY_CODEX_META: Readonly<Record<EnemyId, EnemyCodexMeta>> = {
  ink_runner: {
    firstWave: 1,
    firstWaveHint: '第 1 波起出没',
    roleTag: '疾速先锋',
    mechanicSummary: '移速极快、成群冲锋，漏关虽仅扣 1 血但极易靠数量压垮后段防线。',
    counterTip: '在隘口放置范围溅射或减速英雄，一次群清成群墨行魅。',
  },
  stone_brute: {
    firstWave: 1,
    firstWaveHint: '第 1 波起出没',
    roleTag: '重甲肉盾',
    mechanicSummary: '48 点高护甲大幅减免普通物理伤害，移速虽慢但会吸收大量前排火力。',
    counterTip: '优先搭配锋/焰破甲、灼烧或星系直伤，避免纯低伤普攻刮痧。',
  },
  gale_moth: {
    firstWave: 3,
    firstWaveHint: '第 3 波起出没',
    roleTag: '飞行越障',
    mechanicSummary: '空中飞行且免疫击退，普通近战难以拦阻，常与地面重甲同步夹击。',
    counterTip: '高台位放置远程或霜/星系对空火力，提防风纸蛾成群穿线。',
  },
  mist_shade: {
    firstWave: 4,
    firstWaveHint: '第 4 波起出没',
    roleTag: '潜行偷袭',
    mechanicSummary: '自带潜行且移速高达 94，未显形前无法被常规普攻直接锁定，漏关扣 3 血。',
    counterTip: '凑出影(2)自动反隐，或用溅射、地面法阵与手动大招强制显形。',
  },
  scroll_summoner: {
    firstWave: 9,
    firstWaveHint: '第 9 波起出没',
    roleTag: '召唤增援',
    mechanicSummary: '每 5.5 秒召唤 2 名墨行魅（单怪上限 6 名），放任不管会滚雪球淹没阵线。',
    counterTip: '高台远程与爆发大招优先集火点杀，切勿拖入持久战。',
  },
  ink_slime: {
    firstWave: 7,
    firstWaveHint: '第 7 波起出没',
    roleTag: '亡语分裂',
    mechanicSummary: '被击杀时立刻分裂出 3 名墨行魅，单体点杀极易在阵眼附近瞬间漏怪。',
    counterTip: '在道中隘口提前用范围溅射或霜焰大招连同分裂体一并清空。',
  },
  lotus_mender: {
    firstWave: 8,
    firstWaveHint: '第 8 波起出没',
    roleTag: '范围治疗',
    mechanicSummary: '每 2.9 秒为 135px 内友军回复 14% 生命，与重甲/护盾怪同行时极难突破。',
    counterTip: '优先以大招或高台单点秒杀，避免敌群血线反复抬满。',
  },
  ward_turtle: {
    firstWave: 6,
    firstWaveHint: '第 6 波起出没',
    roleTag: '厚盾护体',
    mechanicSummary: '入场自带 55% 最大生命墨盾；持盾期抵御普攻控场与影(6)斩杀。',
    counterTip: '卡「破阵绝机」放手动大招享高额碎盾倍率，迅速撕开护盾再集火。',
  },
  ember_mite: {
    firstWave: 11,
    firstWaveHint: '第 11 波起出没',
    roleTag: '亡语自爆',
    mechanicSummary: '未冰封状态下被击杀会自爆，加速 120px 内敌军并抽取最近英雄 8 点能量。',
    counterTip: '先以霜系冰封再斩杀可完全免除自爆，或在高台远距离提前点清。',
  },
  elite_warden: {
    firstWave: 13,
    firstWaveHint: '第 13 波起出没',
    roleTag: '高甲精英',
    mechanicSummary: '55 护甲 + 30% 墨盾 + 45% 控场抗性与 50% 退抗，漏关重伤 4 点阵眼生命。',
    counterTip: '先破盾再挂破甲/易伤连招，留满能破阵绝机在密集段集中斩杀。',
  },
  boss_w5_rocklord: {
    firstWave: 5,
    firstWaveHint: '第 5 波关底首领',
    roleTag: '首领 · 厚盾净控',
    mechanicSummary: '技能「石甲震山」：为自身叠加 20% 墨盾并清除减速，高甲耐打。',
    counterTip: '见 1.2s 红警立刻按大招打断施法，破盾后趁易伤窗口集中灌伤。',
  },
  boss_w10_mistqueen: {
    firstWave: 10,
    firstWaveHint: '第 10 波关底首领',
    roleTag: '首领 · 隐身召魅',
    mechanicSummary: '自带潜行；技能「千纸召魅」重新隐身并召唤 4 名墨行魅干扰火力。',
    counterTip: '带影(2)反隐或留范围大招破隐兼断技，不让其反复隐身滚出怪群。',
  },
  boss_w15_frostgale: {
    firstWave: 15,
    firstWaveHint: '第 15 波关底首领',
    roleTag: '首领 · 飞行突进',
    mechanicSummary: '全程飞行且免疫击退；技能「疾风掠径」瞬间沿道前冲 90px 直逼阵眼。',
    counterTip: '高台布置主力对空输出，红警必断，否则两次突进就会逼近终点。',
  },
  boss_w20_healer_king: {
    firstWave: 20,
    firstWaveHint: '第 20 波关底首领',
    roleTag: '首领 · 群体回春',
    mechanicSummary: '技能「墨莲回春」为 180px 内至多 8 名友军回复 22% 生命并附加 20% 墨盾（自身仅回 3% 生命），拖战极难突破。',
    counterTip: '严守 1.2s 破招窗口打断回春与加盾，同时先清掉护卫青莲医魅。',
  },
  boss_w25_ember_titan: {
    firstWave: 25,
    firstWaveHint: '第 25 波关底首领',
    roleTag: '首领 · 夺灵召爆',
    mechanicSummary: '技能「炭火夺灵」抽取能量最高 2 名英雄各 15 能量，并召唤 2 名爆炭魅。',
    counterTip: '攒好至少 2 名满能英雄轮流破招，避免主力被抽空能量陷入断档。',
  },
  boss_w30_ink_sovereign: {
    firstWave: 30,
    firstWaveHint: '第 30 波终战首领',
    roleTag: '终战首领 · 三相',
    mechanicSummary: '技能「墨潮覆岳」三相轮转：叠盾 / 召墨行魅 / 突进 70px，且漏关一击破阵（20 伤）。',
    counterTip: '全员留绝机连招轮番破招，先清医魅与龟魅，压住三相节奏即可封山告捷。',
  },
  banner_spirit: {
    firstWave: 14,
    firstWaveHint: '第 14 波起出没',
    roleTag: '护阵旗手',
    mechanicSummary: '每 4.4 秒挥动墨幡，为 145px 内至多 4 名非首领友军附加 14% 墨盾（上限 30%）与 1.4 秒疾驰。',
    counterTip: '高台狙击优先速斩低甲墨幡魅，或以冰封定身断旗、用破阵绝机/破墨镇盾符集中碎盾。',
  },
  horn_charger: {
    firstWave: 12,
    firstWaveHint: '第 12 波起出没',
    roleTag: '蓄锋冲阵',
    mechanicSummary: '每 4.8 秒发起 2.2 秒高速冲锋，漏关扣 3 血；冲锋期受击退或冰封会立刻断冲并陷入 2.5 秒 25% 失衡易伤。',
    counterTip: '趁冲锋读秒用盾系击退或霜系冰封打断，接高台/星系爆发在失衡易伤期内迅速击杀。',
  },
};

export const PACT_CODEX_META: Readonly<Record<EndlessPactId, PactCodexMeta>> = {
  pact_star_ascend: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '主力 2★ 冲 3★ 或全队满星时追极速破血，需注意敌速 +6% 的防线容错。',
  },
  pact_tag_imprint: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '无副作用万能强化：冲刺双 6 阶神阵，或满阶后稳拿全队 +15% 伤害。',
  },
  pact_overdrive_ult: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '玄盾潮轮次与手操达人首选，绝机 +35% 伤与 2.2× 碎盾大幅提速清场。',
  },
  pact_gate_fortify: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '阵眼残血或高飞升冲高层保命神器，立刻回 5 血并永久抬高每波护盾底盘。',
  },
  pact_spirit_reforge: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '重随耗尽或依赖高频大招连发时首选，+3 重随加全队 +15% 回能提速循环。',
  },
  pact_ember_frenzy: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '焰/影灼烧暴击阵容或阵眼血量充裕时首选，以 -3 上限换取全队暴击与持续增伤。',
  },
  pact_frost_shatter: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '霜控、破甲队与首领破招高手首选，对受控/破甲 +25% 伤且破招再返 35% 能量。',
  },
  pact_terrain_resonance: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '全员绝配地形阵型首选，全队攻速 +15% 且高台/隘口/泉眼地形收益再涨 50%。',
  },
  pact_dual_echo: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '高层无尽破厚甲群潮的手操核心，绝机命中≥3敌触发 32% 破甲余震并返 8 能。',
  },
  pact_blood_forge: {
    unlockHint: '无尽第 35/40/45+ 波首领战后三选一点亮',
    bestFor: '冲刺第 50 波双王压境与高层首领海首选，对精英/首领 +28% 伤且破招全队回能修阵。',
  },
};

export const MAP_CODEX_META: Readonly<Record<MapId, MapCodexMeta>> = {
  qingya_trail: {
    layoutStyle: '横向三折古道 · 经典均衡阵',
    terrainFeature: '高台/隘口/泉眼均衡分布（3/3/2），飞升激活「三才镇岳阵」鼓励三地形全覆与绝机叠盾守关。',
    recommendedPlaystyle: '新手入门与镇岳守关、均衡混搭阵容最佳试炼场。',
  },
  youjian_ravine: {
    layoutStyle: '四岛竖峡回廊 · 多泉快转阵',
    terrainFeature:
      '三处泉眼贯通双廊回折（2/3/3），飞升「幽泉回潮脉」强化泉眼回能、控场时长、受控/起手增伤与直伤碎盾（峡风 +4% 移速豁免首领）。',
    recommendedPlaystyle: '玄霜控杀、绝机连环与高频双大招循环阵容表现极佳。',
  },
  star_summit: {
    layoutStyle: '双峰星脊雪岭 · 制高狙击阵',
    terrainFeature: '全游最多四座高台俯瞰双峰折道（4/2/2），飞升「孤峰裂甲势」赐予高台穿甲、直伤、攻速与碎盾加成。',
    recommendedPlaystyle: '利锋高台、影系远程暴击与防空破盾点杀体系主场。',
  },
  ink_spiral: {
    layoutStyle: '向心太极墨涡 · 双线交叉阵',
    terrainFeature: '自东北顺时针盘旋入中心阵眼，坐拥四处内圈隘口（2/4/2），飞升「墨涡聚势流」强化隘口群伤、范围与击退。',
    recommendedPlaystyle: '焰系爆燃、重盾溅射与强击退聚怪体系火力全开。',
  },
  mirror_crossing: {
    layoutStyle: '八字双环渡桥 · 跨岸镜映阵',
    terrainFeature: '敌军两次正交穿越中心双渡桥，首张 4 泉眼山道（2/2/4）；全难阶常驻「镜映连结」（两岸对称槽 1↔8、2↔7、3↔6、4↔5 放同羁绊不同名英雄共享 50% 地形加成，破阵绝机为对岸回 6 能）与「双渡急澜」（敌军过双渡桥加速 28% 且初过凝 14% 墨盾，飞升地脉赐镜映直伤/暴击/碎盾与 +10 能）。',
    recommendedPlaystyle: '任意流派围绕同系双核成对布局皆可跨岸共享地形加成，配合控场阻滞急澜并用破阵绝机碎盾连发。',
  },
};

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // Campaign (4)
  {
    id: 'ach_first_blood',
    category: 'campaign',
    title: '初试锋芒',
    desc: '成功击退第 1 波山魅（闯过第 1 波）',
    shardReward: 25,
    icon: '锋',
  },
  {
    id: 'ach_clear_30',
    category: 'campaign',
    title: '青崖问道',
    desc: '通关第 30 波完整战役',
    shardReward: 40,
    icon: '山',
  },
  {
    id: 'ach_flawless_clear',
    category: 'campaign',
    title: '金汤不破',
    desc: '阵眼满血通关第 30 波完整战役',
    shardReward: 60,
    icon: '固',
  },
  {
    id: 'ach_all_maps_master',
    category: 'campaign',
    title: '山河踏遍',
    desc: `全部 ${ALL_MAP_IDS.length} 张山道各至少通关 1 次`,
    shardReward: 80,
    icon: '图',
  },

  // Collection & Build (8)
  {
    id: 'ach_three_star',
    category: 'collection',
    title: '三星登峰',
    desc: '单局合出任意 1 名 3★ 英雄',
    shardReward: 35,
    icon: '星',
  },
  {
    id: 'ach_six_synergy',
    category: 'collection',
    title: '六脉贯通',
    desc: '单局激活任意 1 项 6 阶羁绊',
    shardReward: 45,
    icon: '脉',
  },
  {
    id: 'ach_codex_half',
    category: 'collection',
    title: '墨卷过半',
    desc: '全图鉴累计点亮达到 40 项（英雄/符文/敌怪/奇策）',
    shardReward: 40,
    icon: '卷',
  },
  {
    id: 'ach_bestiary_complete',
    category: 'collection',
    title: '百魅尽览',
    desc: `点亮全部 ${ALL_ENEMY_IDS.length} 种山魅与关底首领图鉴`,
    shardReward: 50,
    icon: '魅',
  },
  {
    id: 'ach_hero_roster_12',
    category: 'collection',
    title: '群英聚阵',
    desc: '英雄图鉴累计点亮达到 12 名名将',
    shardReward: 45,
    icon: '将',
  },
  {
    id: 'ach_hero_roster_all',
    category: 'collection',
    title: '名将尽览',
    desc: `点亮全部 ${ALL_HERO_IDS.length} 名英雄图鉴`,
    shardReward: 60,
    icon: '谱',
  },
  {
    id: 'ach_rune_scholar_30',
    category: 'collection',
    title: '符卷通幽',
    desc: '符文图鉴累计点亮达到 30 枚',
    shardReward: 50,
    icon: '符',
  },
  {
    id: 'ach_rune_master_all',
    category: 'collection',
    title: '万符通玄',
    desc: '符文图鉴累计点亮达到 40 枚',
    shardReward: 60,
    icon: '篆',
  },

  // Mastery (4)
  {
    id: 'ach_perfect_15_run',
    category: 'mastery',
    title: '绝机连珠',
    desc: '单局触发至少 15 次「破阵绝机」',
    shardReward: 40,
    icon: '绝',
  },
  {
    id: 'ach_boss_breaker',
    category: 'mastery',
    title: '断势破招',
    desc: '累计用手动大招打断首领红警技能 5 次',
    shardReward: 35,
    icon: '破',
  },
  {
    id: 'ach_perfect_100_total',
    category: 'mastery',
    title: '百发绝机',
    desc: '累计触发 100 次「破阵绝机」',
    shardReward: 50,
    icon: '百',
  },
  {
    id: 'ach_daily_clear',
    category: 'mastery',
    title: '日课圆满',
    desc: '通关任意 1 次「每日挑战」第 30 波',
    shardReward: 45,
    icon: '日',
  },

  // Ascension & Endless (4)
  {
    id: 'ach_ascension_2',
    category: 'endless',
    title: '渡墨劫',
    desc: '通关任意山道飞升 2 层「墨劫」',
    shardReward: 60,
    icon: '劫',
  },
  {
    id: 'ach_ascension_3',
    category: 'endless',
    title: '破绝境',
    desc: '通关任意山道飞升 3 层「绝境」',
    shardReward: 80,
    icon: '境',
  },
  {
    id: 'ach_endless_40',
    category: 'endless',
    title: '余潮四十',
    desc: '无尽余潮模式抵达第 40 波',
    shardReward: 50,
    icon: '潮',
  },
  {
    id: 'ach_pact_collector',
    category: 'endless',
    title: '奇策宗师',
    desc: '单局选用 2 项无尽奇策，或累计点亮 3 种不同奇策',
    shardReward: 50,
    icon: '策',
  },
  {
    id: 'ach_puzzle_master',
    category: 'mastery',
    title: '残局破阵',
    desc: `通关全部 ${ALL_PUZZLE_IDS.length} 关「残局演武」战术解谜`,
    shardReward: 60,
    icon: '局',
  },
  {
    id: 'ach_weekly_clear',
    category: 'mastery',
    title: '周赛封山',
    desc: '通关任意 1 次「每周挑战」第 30 波',
    shardReward: 50,
    icon: '周',
  },
  {
    id: 'ach_endless_50',
    category: 'endless',
    title: '墨渊五十',
    desc: '无尽余潮模式抵达第 50 波',
    shardReward: 70,
    icon: '渊',
  },
  {
    id: 'ach_endless_twin_boss',
    category: 'endless',
    title: '双王镇渊',
    desc: '在无尽余潮中击破第 50 波「双王压境」（进入第 51 波）',
    shardReward: 60,
    icon: '王',
  },
  {
    id: 'ach_mirror_crossing_clear',
    category: 'campaign',
    title: '双渡映月',
    desc: '通关第 5 山道「镜湖双渡」第 30 波完整战役',
    shardReward: 50,
    icon: '镜',
  },
  // Block 16: 5 Endgame Prestige Achievements (25 -> 30)
  {
    id: 'ach_all_maps_ink',
    category: 'endless',
    title: '五岭渡劫',
    desc: `通关全部 ${ALL_MAP_IDS.length} 张山道的 2 层·墨劫第 30 波`,
    shardReward: 80,
    icon: '渡',
  },
  {
    id: 'ach_all_maps_abyss',
    category: 'endless',
    title: '五岳绝顶',
    desc: `通关全部 ${ALL_MAP_IDS.length} 张山道的 3 层·绝境第 30 波`,
    shardReward: 120,
    icon: '顶',
  },
  {
    id: 'ach_endless_60',
    category: 'endless',
    title: '无尽六十',
    desc: '无尽余潮模式抵达第 60 波墨渊绝潮',
    shardReward: 90,
    icon: '极',
  },
  {
    id: 'ach_boss_breaker_25',
    category: 'mastery',
    title: '断锋二十五',
    desc: '累计打断关底首领红警蓄力 25 次',
    shardReward: 60,
    icon: '断',
  },
  {
    id: 'ach_codex_80',
    category: 'collection',
    title: '山海大成',
    desc: '全图鉴（英雄/符文/山魅/奇策）累计点亮 80 项',
    shardReward: 80,
    icon: '典',
  },
  // Block 27: 4 Balanced Map #5 & Mastery Hall Achievements (30 -> 34, 1720 -> 2000 ink shards)
  {
    id: 'ach_mirror_crossing_abyss',
    category: 'campaign',
    title: '镜湖破绝',
    desc: '通关第 5 山道「镜湖双渡」3 层·绝境第 30 波',
    shardReward: 80,
    icon: '湖',
  },
  {
    id: 'ach_mirror_crossing_endless_40',
    category: 'endless',
    title: '双渡余潮',
    desc: '在第 5 山道「镜湖双渡」无尽余潮抵达第 40 波',
    shardReward: 60,
    icon: '澜',
  },
  {
    id: 'ach_weekly_veteran_3',
    category: 'mastery',
    title: '三周封山',
    desc: '累计通关 3 个不同周次的「每周挑战」第 30 波',
    shardReward: 70,
    icon: '勋',
  },
  {
    id: 'ach_rune_grandmaster_50',
    category: 'collection',
    title: '半百符尊',
    desc: '符文图鉴累计点亮达到 50 枚',
    shardReward: 70,
    icon: '尊',
  },
  // Block 31: 4 Balanced Mid-Journey & Endgame Mastery Achievements (34 -> 38, 2000 -> 2300 ink shards)
  {
    id: 'ach_daily_veteran_3',
    category: 'campaign',
    title: '日课三捷',
    desc: '累计通关 3 个不同日期的「每日挑战」第 30 波',
    shardReward: 60,
    icon: '捷',
  },
  {
    id: 'ach_codex_95',
    category: 'collection',
    title: '山海通览',
    desc: '全图鉴（英雄/符文/山魅/奇策）累计点亮 95 项',
    shardReward: 90,
    icon: '览',
  },
  {
    id: 'ach_puzzle_half',
    category: 'mastery',
    title: '演武过半',
    desc: '通关任意 16 关「残局演武」战术解谜',
    shardReward: 50,
    icon: '阵',
  },
  {
    id: 'ach_all_maps_endless_40',
    category: 'endless',
    title: '五岭余潮',
    desc: `全部 ${ALL_MAP_IDS.length} 张山道均在无尽余潮抵达第 40 波`,
    shardReward: 100,
    icon: '巅',
  },
];

export const ALL_ACHIEVEMENT_IDS: readonly AchievementId[] = ACHIEVEMENTS.map((a) => a.id);

export const ACHIEVEMENT_BY_ID: Readonly<Record<AchievementId, AchievementDef>> =
  Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a])) as Readonly<
    Record<AchievementId, AchievementDef>
  >;

export function isValidAchievementId(val: unknown): val is AchievementId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(ACHIEVEMENT_BY_ID, val);
}

function getClearedMapSet(data: MetaProgressData): Set<MapId> {
  const set = new Set<MapId>();
  for (const key of data.clearedDifficulties) {
    const colon = key.indexOf(':');
    if (colon <= 0) continue;
    const mapId = key.slice(0, colon);
    if (isValidMapId(mapId)) set.add(mapId);
  }
  return set;
}

export function getCodexProgressSummary(data: MetaProgressData): CodexProgressSummary {
  const heroesDiscovered = data.discoveredHeroes.length;
  const runesDiscovered = data.discoveredRunes.length;
  const enemiesDiscovered = data.discoveredEnemies.length;
  const pactsDiscovered = data.discoveredPacts.length;

  const heroesTotal = ALL_HERO_IDS.length;
  const runesTotal = ALL_RUNE_IDS.length;
  const enemiesTotal = ALL_ENEMY_IDS.length;
  const pactsTotal = ALL_ENDLESS_PACT_IDS.length;
  const clearedMaps = getClearedMapSet(data);

  return {
    heroes: { discovered: heroesDiscovered, total: heroesTotal },
    runes: { discovered: runesDiscovered, total: runesTotal },
    enemies: { discovered: enemiesDiscovered, total: enemiesTotal },
    pacts: { discovered: pactsDiscovered, total: pactsTotal },
    maps: { discovered: clearedMaps.size, total: ALL_MAP_IDS.length },
    totalDiscovered: heroesDiscovered + runesDiscovered + enemiesDiscovered + pactsDiscovered,
    totalItems: heroesTotal + runesTotal + enemiesTotal + pactsTotal,
    achievementsUnlocked: data.unlockedAchievements.length,
    achievementsTotal: ACHIEVEMENTS.length,
  };
}

export function getMapCodexEntries(data: MetaProgressData): MapCodexEntry[] {
  const clearedKeys = new Set<string>(data.clearedDifficulties);
  const byMapEndless = data.bestEndlessByMap ?? {};
  return ALL_MAP_IDS.map((id) => {
    const clearedTiers = ALL_DIFFICULTY_IDS.filter((d) => clearedKeys.has(`${id}:${d}`));
    return {
      id,
      def: MAP_DEFS[id],
      meta: MAP_CODEX_META[id],
      cleared: clearedTiers.length > 0,
      clearedTiers,
      bestEndlessWave: byMapEndless[id] ?? 0,
    };
  });
}

export function getEnemyCodexEntries(data: MetaProgressData): EnemyCodexEntry[] {
  const discoveredSet = new Set<EnemyId>(data.discoveredEnemies);
  return ALL_ENEMY_IDS.map((id) => {
    const def = ENEMY_DEFS[id];
    const meta = ENEMY_CODEX_META[id];
    const discovered = discoveredSet.has(id);
    return {
      id,
      def,
      meta,
      discovered,
      isBoss: Boolean(def.isBoss),
      discoverHint: discovered
        ? `已点亮 · ${meta.firstWaveHint}`
        : `${meta.firstWaveHint} · 战中遭遇或击败 1 次点亮`,
    };
  });
}

export function getPactCodexEntries(data: MetaProgressData): PactCodexEntry[] {
  const discoveredSet = new Set<EndlessPactId>(data.discoveredPacts);
  const progressGap =
    data.victories === 0
      ? `需先通关第 30 波（当前最高第 ${Math.min(30, data.bestWave)}/30 波），再击破无尽第 35/40/45+ 波首领选用点亮`
      : data.bestEndlessWave < 35
        ? `已通关正战，击破无尽第 35/40/45+ 波首领后三选一选用点亮（当前无尽最高第 ${Math.max(30, data.bestEndlessWave)} 波）`
        : '无尽第 35/40/45+ 波首领战后三选一选用 1 次点亮';
  return ALL_ENDLESS_PACT_IDS.map((id) => {
    const discovered = discoveredSet.has(id);
    return {
      id,
      def: ENDLESS_PACT_DEFS[id],
      meta: PACT_CODEX_META[id],
      discovered,
      discoverHint: discovered ? '已点亮 · 无尽奇策' : progressGap,
    };
  });
}

export function evaluateAchievements(
  data: MetaProgressData,
  ctx?: AchievementEvalContext,
): AchievementDef[] {
  const existing = new Set<AchievementId>(data.unlockedAchievements);
  const summary = getCodexProgressSummary(data);
  const clearedMaps = getClearedMapSet(data);
  const clearedDiffKeys = new Set<string>(data.clearedDifficulties);
  const dailyVictoryCount = Object.values(data.dailyRecords).filter((r) => r.victory).length;
  const hasDailyVictory = dailyVictoryCount >= 1;
  const weeklyVictoryCount = Object.values(data.weeklyRecords).filter((r) => r.victory).length;
  const hasWeeklyVictory = weeklyVictoryCount >= 1;
  const mirrorEndlessBest = Math.max(
    data.bestEndlessByMap?.mirror_crossing ?? 0,
    ctx?.liveMapId === 'mirror_crossing' ? (ctx?.liveEndlessWave ?? 0) : 0,
  );

  const checks: Readonly<Record<AchievementId, boolean>> = {
    ach_first_blood: data.bestWave >= 2 || data.victories >= 1 || (ctx?.liveWaveCleared ?? 0) >= 1,
    ach_clear_30: data.victories >= 1,
    ach_flawless_clear: data.hasFlawlessVictory || data.bestVictoryHp >= 20,
    ach_all_maps_master: ALL_MAP_IDS.every((m) => clearedMaps.has(m)),
    ach_three_star: data.hasThreeStarHero || Boolean(ctx?.liveHasThreeStar),
    ach_six_synergy: data.hasSixTierSynergy || Boolean(ctx?.liveHasSixSynergy),
    ach_codex_half: summary.totalDiscovered >= 40,
    ach_bestiary_complete: summary.enemies.discovered >= ALL_ENEMY_IDS.length,
    ach_hero_roster_12: summary.heroes.discovered >= 12,
    ach_hero_roster_all: summary.heroes.discovered >= ALL_HERO_IDS.length,
    ach_rune_scholar_30: summary.runes.discovered >= 30,
    ach_rune_master_all: summary.runes.discovered >= 40,
    ach_perfect_15_run: Math.max(data.bestRunPerfectUlts, ctx?.liveRunPerfectUlts ?? 0) >= 15,
    ach_boss_breaker: data.totalBossInterrupts >= 5,
    ach_perfect_100_total: Math.max(data.totalPerfectUlts, ctx?.liveTotalPerfectUlts ?? 0) >= 100,
    ach_daily_clear: hasDailyVictory,
    ach_ascension_2: data.clearedDifficulties.some((k) => k.endsWith(':ink_tribulation')),
    ach_ascension_3: data.clearedDifficulties.some((k) => k.endsWith(':abyss_seal')),
    ach_endless_40: Math.max(data.bestEndlessWave, ctx?.liveEndlessWave ?? 0) >= 40,
    ach_pact_collector:
      Math.max(data.bestRunPacts, ctx?.liveRunPactCount ?? 0) >= 2 ||
      summary.pacts.discovered >= 3,
    ach_puzzle_master: data.completedPuzzles.length >= ALL_PUZZLE_IDS.length,
    ach_weekly_clear: hasWeeklyVictory,
    ach_endless_50: Math.max(data.bestEndlessWave, ctx?.liveEndlessWave ?? 0) >= 50,
    ach_endless_twin_boss: Math.max(data.bestEndlessWave, ctx?.liveEndlessWave ?? 0) >= 51,
    ach_mirror_crossing_clear: clearedMaps.has('mirror_crossing'),
    ach_all_maps_ink: ALL_MAP_IDS.every((m) => clearedDiffKeys.has(`${m}:ink_tribulation`)),
    ach_all_maps_abyss: ALL_MAP_IDS.every((m) => clearedDiffKeys.has(`${m}:abyss_seal`)),
    ach_endless_60: Math.max(data.bestEndlessWave, ctx?.liveEndlessWave ?? 0) >= 60,
    ach_boss_breaker_25: data.totalBossInterrupts >= 25,
    ach_codex_80: summary.totalDiscovered >= 80,
    ach_mirror_crossing_abyss: clearedDiffKeys.has('mirror_crossing:abyss_seal'),
    ach_mirror_crossing_endless_40: mirrorEndlessBest >= 40,
    ach_weekly_veteran_3: weeklyVictoryCount >= 3,
    ach_rune_grandmaster_50: summary.runes.discovered >= 50,
    ach_daily_veteran_3: dailyVictoryCount >= 3,
    ach_codex_95: summary.totalDiscovered >= 95,
    ach_puzzle_half: data.completedPuzzles.length >= 16,
    ach_all_maps_endless_40: ALL_MAP_IDS.every(
      (m) =>
        Math.max(
          data.bestEndlessByMap?.[m] ?? 0,
          ctx?.liveMapId === m ? (ctx?.liveEndlessWave ?? 0) : 0,
        ) >= 40,
    ),
  };

  return ACHIEVEMENTS.filter((def) => !existing.has(def.id) && checks[def.id]);
}

function computeAchievementProgress(
  id: AchievementId,
  data: MetaProgressData,
  unlocked: boolean,
  summary: CodexProgressSummary,
  clearedMaps: Set<MapId>,
  pendingRetroactive = false,
): { readonly text: string; readonly ratio: number } {
  if (unlocked) {
    return { text: '已达成', ratio: 1 };
  }
  if (pendingRetroactive) {
    return { text: '条件已满 · 进局或完赛自动领奖', ratio: 1 };
  }
  switch (id) {
    case 'ach_first_blood':
      return { text: '击退第 1 波山魅即可达成', ratio: 0 };
    case 'ach_clear_30': {
      const cur = Math.min(30, data.bestWave);
      return { text: `最高抵达第 ${cur} / 30 波`, ratio: Math.min(0.95, cur / 30) };
    }
    case 'ach_flawless_clear':
      return data.bestVictoryHp > 0
        ? {
            text: `最高通关血量 ${data.bestVictoryHp}（待满血通关）`,
            ratio: Math.min(0.95, data.bestVictoryHp / 20),
          }
        : { text: '待阵眼满血通关第 30 波', ratio: 0 };
    case 'ach_all_maps_master': {
      const count = ALL_MAP_IDS.filter((m) => clearedMaps.has(m)).length;
      return {
        text: `已通关 ${count} / ${ALL_MAP_IDS.length} 张山道`,
        ratio: ALL_MAP_IDS.length > 0 ? count / ALL_MAP_IDS.length : 0,
      };
    }
    case 'ach_three_star':
      return { text: '同英雄集齐 9 名自动合成 3★', ratio: 0 };
    case 'ach_six_synergy':
      return { text: '同标签英雄 + 纹章符文凑满 6 层', ratio: 0 };
    case 'ach_codex_half': {
      const cur = Math.min(40, summary.totalDiscovered);
      return { text: `全图鉴点亮 ${cur} / 40 项`, ratio: cur / 40 };
    }
    case 'ach_bestiary_complete': {
      const cur = summary.enemies.discovered;
      const total = summary.enemies.total;
      return { text: `已点亮 ${cur} / ${total} 种山魅`, ratio: total > 0 ? cur / total : 0 };
    }
    case 'ach_hero_roster_12': {
      const cur = Math.min(12, summary.heroes.discovered);
      return { text: `已点亮 ${cur} / 12 名名将`, ratio: cur / 12 };
    }
    case 'ach_hero_roster_all': {
      const cur = summary.heroes.discovered;
      const total = summary.heroes.total;
      return { text: `已点亮 ${cur} / ${total} 名英雄`, ratio: total > 0 ? cur / total : 0 };
    }
    case 'ach_rune_scholar_30': {
      const cur = Math.min(30, summary.runes.discovered);
      return { text: `已点亮 ${cur} / 30 枚符文`, ratio: cur / 30 };
    }
    case 'ach_rune_master_all': {
      const cur = Math.min(40, summary.runes.discovered);
      return { text: `已点亮 ${cur} / 40 枚符文`, ratio: cur / 40 };
    }
    case 'ach_perfect_15_run': {
      const cur = Math.min(15, data.bestRunPerfectUlts);
      return { text: `单局最高 ${cur} / 15 次`, ratio: cur / 15 };
    }
    case 'ach_boss_breaker': {
      const cur = Math.min(5, data.totalBossInterrupts);
      return { text: `累计破招 ${cur} / 5 次`, ratio: cur / 5 };
    }
    case 'ach_perfect_100_total': {
      const cur = Math.min(100, data.totalPerfectUlts);
      return { text: `累计绝机 ${cur} / 100 次`, ratio: cur / 100 };
    }
    case 'ach_daily_clear':
      return { text: '在每日挑战中通关第 30 波', ratio: 0 };
    case 'ach_ascension_2':
      return { text: '通关任意山道 2 层·墨劫', ratio: 0 };
    case 'ach_ascension_3':
      return { text: '通关任意山道 3 层·绝境', ratio: 0 };
    case 'ach_endless_40': {
      const cur = data.bestEndlessWave >= 31 ? Math.min(40, data.bestEndlessWave) : 0;
      return cur > 0
        ? { text: `无尽最高第 ${cur} / 40 波`, ratio: Math.min(0.95, (cur - 30) / 10) }
        : { text: '通关第 30 波后挑战无尽第 40 波', ratio: 0 };
    }
    case 'ach_pact_collector': {
      const curPacts = Math.min(3, summary.pacts.discovered);
      const curRun = Math.min(2, data.bestRunPacts);
      return {
        text: `累计奇策 ${curPacts} / 3 种 · 单局最高 ${curRun} / 2`,
        ratio: Math.max(curPacts / 3, curRun / 2),
      };
    }
    case 'ach_puzzle_master': {
      const cur = Math.min(ALL_PUZZLE_IDS.length, data.completedPuzzles.length);
      return {
        text: `已破阵 ${cur} / ${ALL_PUZZLE_IDS.length} 关`,
        ratio: ALL_PUZZLE_IDS.length > 0 ? cur / ALL_PUZZLE_IDS.length : 0,
      };
    }
    case 'ach_weekly_clear':
      return { text: '在每周挑战中通关第 30 波', ratio: 0 };
    case 'ach_endless_50': {
      const cur = data.bestEndlessWave >= 31 ? Math.min(50, data.bestEndlessWave) : 0;
      return cur > 0
        ? { text: `无尽最高第 ${cur} / 50 波`, ratio: Math.min(0.95, (cur - 30) / 20) }
        : { text: '通关第 30 波后挑战无尽第 50 波', ratio: 0 };
    }
    case 'ach_endless_twin_boss': {
      const cur = data.bestEndlessWave >= 31 ? Math.min(50, data.bestEndlessWave) : 0;
      return cur > 0
        ? { text: `无尽最高第 ${cur} 波（待破第 50 波双王）`, ratio: Math.min(0.95, (cur - 30) / 21) }
        : { text: '击破无尽第 50 波双王压境即可达成', ratio: 0 };
    }
    case 'ach_mirror_crossing_clear':
      return { text: '在「镜湖双渡」通关第 30 波即可达成', ratio: 0 };
    case 'ach_all_maps_ink': {
      const keys = new Set(data.clearedDifficulties);
      const count = ALL_MAP_IDS.filter((m) => keys.has(`${m}:ink_tribulation`)).length;
      return {
        text: `已渡墨劫 ${count} / ${ALL_MAP_IDS.length} 张山道`,
        ratio: ALL_MAP_IDS.length > 0 ? count / ALL_MAP_IDS.length : 0,
      };
    }
    case 'ach_all_maps_abyss': {
      const keys = new Set(data.clearedDifficulties);
      const count = ALL_MAP_IDS.filter((m) => keys.has(`${m}:abyss_seal`)).length;
      return {
        text: `已破绝境 ${count} / ${ALL_MAP_IDS.length} 张山道`,
        ratio: ALL_MAP_IDS.length > 0 ? count / ALL_MAP_IDS.length : 0,
      };
    }
    case 'ach_endless_60': {
      const cur = data.bestEndlessWave >= 31 ? Math.min(60, data.bestEndlessWave) : 0;
      return cur > 0
        ? { text: `无尽最高第 ${cur} / 60 波`, ratio: Math.min(0.95, (cur - 30) / 30) }
        : { text: '通关第 30 波后挑战无尽第 60 波', ratio: 0 };
    }
    case 'ach_boss_breaker_25': {
      const cur = Math.min(25, data.totalBossInterrupts);
      return { text: `累计破招 ${cur} / 25 次`, ratio: cur / 25 };
    }
    case 'ach_codex_80': {
      const cur = Math.min(80, summary.totalDiscovered);
      return { text: `全图鉴点亮 ${cur} / 80 项`, ratio: cur / 80 };
    }
    case 'ach_mirror_crossing_abyss': {
      const keys = new Set(data.clearedDifficulties);
      if (keys.has('mirror_crossing:ink_tribulation')) {
        return { text: '已渡镜湖墨劫 · 待破 3 层·绝境', ratio: 0.66 };
      }
      if (keys.has('mirror_crossing:normal')) {
        return { text: '已通镜湖寻常 · 待破 3 层·绝境', ratio: 0.33 };
      }
      return { text: '在「镜湖双渡」通关 3 层·绝境即可达成', ratio: 0 };
    }
    case 'ach_mirror_crossing_endless_40': {
      const raw = data.bestEndlessByMap?.mirror_crossing ?? 0;
      const cur = raw >= 31 ? Math.min(40, raw) : 0;
      return cur > 0
        ? { text: `镜湖无尽最高第 ${cur} / 40 波`, ratio: Math.min(0.95, (cur - 30) / 10) }
        : { text: '在「镜湖双渡」无尽余潮抵达第 40 波', ratio: 0 };
    }
    case 'ach_weekly_veteran_3': {
      const cur = Math.min(3, Object.values(data.weeklyRecords).filter((r) => r.victory).length);
      return { text: `已通关 ${cur} / 3 周每周挑战`, ratio: cur / 3 };
    }
    case 'ach_rune_grandmaster_50': {
      const cur = Math.min(50, summary.runes.discovered);
      return { text: `已点亮 ${cur} / 50 枚符文`, ratio: cur / 50 };
    }
    case 'ach_daily_veteran_3': {
      const cur = Math.min(3, Object.values(data.dailyRecords).filter((r) => r.victory).length);
      return { text: `已通关 ${cur} / 3 期每日挑战`, ratio: cur / 3 };
    }
    case 'ach_codex_95': {
      const cur = Math.min(95, summary.totalDiscovered);
      return { text: `全图鉴点亮 ${cur} / 95 项`, ratio: cur / 95 };
    }
    case 'ach_puzzle_half': {
      const cur = Math.min(16, data.completedPuzzles.length);
      return { text: `已破阵 ${cur} / 16 关`, ratio: cur / 16 };
    }
    case 'ach_all_maps_endless_40': {
      const byMap = data.bestEndlessByMap ?? {};
      const count = ALL_MAP_IDS.filter((m) => (byMap[m] ?? 0) >= 40).length;
      return {
        text: `已达无尽 40 波：${count} / ${ALL_MAP_IDS.length} 张山道`,
        ratio: ALL_MAP_IDS.length > 0 ? count / ALL_MAP_IDS.length : 0,
      };
    }
  }
}

export function getAchievementCodexEntries(data: MetaProgressData): AchievementCodexEntry[] {
  const unlockedSet = new Set<AchievementId>(data.unlockedAchievements);
  const pendingRetroSet = new Set<AchievementId>(evaluateAchievements(data).map((a) => a.id));
  const summary = getCodexProgressSummary(data);
  const clearedMaps = getClearedMapSet(data);
  return ACHIEVEMENTS.map((def) => {
    const unlocked = unlockedSet.has(def.id);
    const prog = computeAchievementProgress(
      def.id,
      data,
      unlocked,
      summary,
      clearedMaps,
      !unlocked && pendingRetroSet.has(def.id),
    );
    return {
      def,
      unlocked,
      progressText: prog.text,
      progressRatio: prog.ratio,
    };
  });
}
