import type { PuzzleTrialDef, PuzzleTrialId } from '../types';

/**
 * 8 Curated Tactical Puzzle Trials (「残局演武」) covering every flagship mechanic of Runeline:
 * 1. Highland anti-air swap (风纸蛾)
 * 2. Frost -> Flame combo chain (✦连招绝机)
 * 3. 1.2s Boss red-telegraph interrupt (镇崖石王 · 墨劫飞升)
 * 4. Universal AoE stealth reveal with zero 影 heroes (隐雾魅)
 * 5. Map 4 Taiji Ink Spiral 4-choke double-lane swap (裂墨魁 + 招魂符师)
 * 6. Ascension 3 (3层·绝境) 3s resonance-shock exemption via combo chain (望星雪岭)
 * 7. 2.0x 破阵绝机 shield shatter vs healer escort (玄盾龟魅 + 青莲医魅)
 * 8. 2-wave finale: freeze-to-cancel 爆炭魅 death-haste + flying Boss 裂风墨鹏 interrupt
 *
 * Every trial is deterministically verified to:
 * - FAIL if played passively (no swaps / no manual ults)
 * - WIN cleanly with deliberate positioning + manual ult timing
 */
export const PUZZLE_TRIAL_DEFS: Readonly<Record<PuzzleTrialId, PuzzleTrialDef>> = {
  pz_01_highland_antiair: {
    id: 'pz_01_highland_antiair',
    index: 1,
    title: '高台截风',
    subtitle: '换位抢占高台射程，截杀免疫击退的飞蛾群',
    tagLabel: '高台防空',
    seed: 130101,
    mapId: 'qingya_trail',
    difficulty: 'normal',
    baseHp: 3,
    placements: [
      { slotIndex: 0, heroId: 'chizhu', star: 1, initialEnergy: 60 },
      { slotIndex: 7, heroId: 'xingren', star: 1, initialEnergy: 80 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 75 },
    ],
    starterRunes: ['rune_highland_crown'],
    waves: [
      {
        wave: 1,
        name: '疾风纸蛾',
        groups: [
          { enemyId: 'gale_moth', count: 16, startTime: 0.4, interval: 0.48, hpScale: 3.1 },
          { enemyId: 'ink_runner', count: 10, startTime: 1.6, interval: 0.55, hpScale: 2.1 },
        ],
      },
    ],
    objectiveText: '守住 3 点阵眼，全歼疾风纸蛾（不可漏过 ≥2 只飞蛾）',
    tacticalHint: '备战时把星刃换上 #1/#7 高台吃射程与高台冠冕，赤烛移去 #2 隘口，敌群聚拢后放星雨/冰封。',
    rewardShards: 20,
  },

  pz_02_frost_flame_combo: {
    id: 'pz_02_frost_flame_combo',
    index: 2,
    title: '冰火绝机',
    subtitle: '先霜封后焚阵，3 秒内引爆连招绝机融化重甲阵',
    tagLabel: '冰火连招',
    seed: 130202,
    mapId: 'qingya_trail',
    difficulty: 'normal',
    baseHp: 4,
    placements: [
      { slotIndex: 1, heroId: 'chizhu', star: 2, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'linyan', star: 2, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'yanzhui', star: 1, initialEnergy: 80 },
    ],
    starterRunes: ['rune_combo_chain', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '重甲铁潮',
        groups: [
          { enemyId: 'stone_brute', count: 8, startTime: 0.4, interval: 0.85, hpScale: 3.2 },
          { enemyId: 'ink_runner', count: 18, startTime: 1.0, interval: 0.35, hpScale: 2.4 },
        ],
      },
    ],
    objectiveText: '守住 4 点阵眼，用冰火连招瓦解高甲石甲魅编队',
    tacticalHint: '等敌群在中段汇拢，先按凛砚「玄冰封途」挂冰封易伤，3 秒内接赤烛「焚径符阵」打出连招绝机。',
    rewardShards: 25,
  },

  pz_03_boss_interrupt: {
    id: 'pz_03_boss_interrupt',
    index: 3,
    title: '红警破招',
    subtitle: '2层·墨劫下盯紧 0.96 秒红警读条，精准打断石王震山',
    tagLabel: '红警破招',
    seed: 130303,
    mapId: 'qingya_trail',
    difficulty: 'ink_tribulation',
    baseHp: 8,
    placements: [
      { slotIndex: 0, heroId: 'jinge', star: 2, initialEnergy: 85 },
      { slotIndex: 1, heroId: 'chizhu', star: 2, initialEnergy: 80 },
      { slotIndex: 2, heroId: 'linyan', star: 2, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'xuanpan', star: 1, initialEnergy: 75 },
    ],
    starterRunes: ['rune_pierce_stone'],
    waves: [
      {
        wave: 1,
        name: '石王压境',
        groups: [
          { enemyId: 'boss_w5_rocklord', count: 1, startTime: 0.5, interval: 1.0, hpScale: 1.6 },
          { enemyId: 'ink_runner', count: 10, startTime: 1.8, interval: 0.75, hpScale: 1.4 },
          { enemyId: 'stone_brute', count: 3, startTime: 5.5, interval: 1.8, hpScale: 1.35 },
        ],
      },
    ],
    objectiveText: '在 2层·墨劫难度下击破镇崖石王并守住阵眼',
    tacticalHint: '留至少 1 个满能大招！石王出现红警「石甲震山」0.96 秒读条时立即按大招破招强晕，阻止护盾与震门。',
    rewardShards: 25,
  },

  pz_04_aoe_stealth_reveal: {
    id: 'pz_04_aoe_stealth_reveal',
    index: 4,
    title: '焚阵破隐',
    subtitle: '零影系阵容如何克制潜行？靠溅射与范围大招全员破隐',
    tagLabel: '全员破隐',
    seed: 130404,
    mapId: 'youjian_ravine',
    difficulty: 'normal',
    baseHp: 4,
    placements: [
      { slotIndex: 0, heroId: 'chizhu', star: 2, initialEnergy: 90 },
      { slotIndex: 2, heroId: 'bingzhang', star: 1, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'jinge', star: 2, initialEnergy: 80 },
      { slotIndex: 4, heroId: 'hanfeng', star: 2, initialEnergy: 80 },
    ],
    starterRunes: ['rune_choke_furnace'],
    waves: [
      {
        wave: 1,
        name: '幽涧潜影',
        groups: [
          { enemyId: 'mist_shade', count: 8, startTime: 0.5, interval: 0.95, hpScale: 1.55 },
          { enemyId: 'ink_runner', count: 10, startTime: 0.8, interval: 0.65, hpScale: 1.25 },
        ],
      },
    ],
    objectiveText: '无影系英雄，用范围大招与溅射显形并歼灭全部隐雾魅',
    tacticalHint: '把赤烛换到 #2/#6 隘口覆盖双峡溅射，隐雾魅逼近时用冰嶂/赤烛大招群体破隐 3 秒，让金戈与寒锋集火收割。',
    rewardShards: 30,
  },

  pz_05_spiral_choke: {
    id: 'pz_05_spiral_choke',
    index: 5,
    title: '墨涡双斩',
    subtitle: '重构太极墨涡四隘口站位，双道夹击分裂魁与招魂师',
    tagLabel: '墨涡隘口',
    seed: 130505,
    mapId: 'ink_spiral',
    difficulty: 'normal',
    baseHp: 4,
    placements: [
      { slotIndex: 2, heroId: 'xingren', star: 2, initialEnergy: 80 },
      { slotIndex: 3, heroId: 'linyan', star: 2, initialEnergy: 85 },
      { slotIndex: 4, heroId: 'chiwei', star: 2, initialEnergy: 85 },
      { slotIndex: 5, heroId: 'chizhu', star: 2, initialEnergy: 85 },
    ],
    starterRunes: ['rune_choke_furnace', 'rune_highland_crown'],
    waves: [
      {
        wave: 1,
        name: '墨涡裂潮',
        groups: [
          { enemyId: 'ink_slime', count: 10, startTime: 0.5, interval: 0.78, hpScale: 2.95 },
          { enemyId: 'scroll_summoner', count: 5, startTime: 1.5, interval: 1.65, hpScale: 2.75 },
        ],
      },
    ],
    objectiveText: '调换墨涡高台与隘口站位，拦截全部分裂墨行魅与招魂符师',
    tacticalHint: '赤威与赤烛换入 #3/#4/#8 内圈隘口双线群伤，星刃换上 #7 高台跨圈点杀，凛砚回 #6 泉眼高频冻场。',
    rewardShards: 30,
  },

  pz_06_resonance_exempt: {
    id: 'pz_06_resonance_exempt',
    index: 6,
    title: '绝境连韵',
    subtitle: '3层·绝境 3 秒共鸣惩罚下，以先手挂状态触发连招豁免',
    tagLabel: '共鸣豁免',
    seed: 130606,
    mapId: 'star_summit',
    difficulty: 'abyss_seal',
    baseHp: 6,
    placements: [
      { slotIndex: 1, heroId: 'linyan', star: 2, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'jinge', star: 2, initialEnergy: 85 },
      { slotIndex: 3, heroId: 'chizhu', star: 2, initialEnergy: 95 },
      { slotIndex: 6, heroId: 'yexing', star: 2, initialEnergy: 85 },
    ],
    starterRunes: ['rune_perfect_echo', 'rune_combo_chain'],
    waves: [
      {
        wave: 1,
        name: '深渊巡山',
        groups: [
          { enemyId: 'elite_warden', count: 2, startTime: 0.6, interval: 3.2, hpScale: 1.5 },
          { enemyId: 'stone_brute', count: 4, startTime: 1.2, interval: 1.3, hpScale: 1.45 },
          { enemyId: 'gale_moth', count: 6, startTime: 3.0, interval: 0.95, hpScale: 1.35 },
        ],
      },
    ],
    objectiveText: '在 3层·绝境下规避共鸣冲突，歼灭巡山精英与飞蛾群',
    tacticalHint: '3 秒内直接连放两个非连招大招会触发共鸣减伤！先凛砚/夜星挂控或易伤，再接赤烛触发「连招豁免」，其余大招错峰 3 秒以上。',
    rewardShards: 35,
  },

  pz_07_shield_shatter: {
    id: 'pz_07_shield_shatter',
    index: 7,
    title: '破阵碎盾',
    subtitle: '聚敌触发 2.0× 破阵绝机碎盾，阻止青莲医魅续命龟阵',
    tagLabel: '绝机碎盾',
    seed: 130707,
    mapId: 'star_summit',
    difficulty: 'ink_tribulation',
    baseHp: 4,
    placements: [
      { slotIndex: 2, heroId: 'jinge', star: 2, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'chiwei', star: 2, initialEnergy: 90 },
      { slotIndex: 5, heroId: 'yingfeng', star: 2, initialEnergy: 90 },
      { slotIndex: 6, heroId: 'xuanpan', star: 2, initialEnergy: 85 },
    ],
    starterRunes: ['rune_ult_tri_refund', 'rune_pierce_stone'],
    waves: [
      {
        wave: 1,
        name: '玄盾莲阵',
        groups: [
          { enemyId: 'ward_turtle', count: 9, startTime: 0.5, interval: 0.82, hpScale: 3.7 },
          { enemyId: 'lotus_mender', count: 5, startTime: 1.2, interval: 1.35, hpScale: 3.3 },
        ],
      },
    ],
    objectiveText: '打出破阵绝机 2.0× 碎盾，一举击穿玄盾龟魅与青莲医魅',
    tacticalHint: '切忌过早散阵（仅 1.0× 且失去返能）！等龟魅与医魅聚满 ≥4 只后接玄磐→赤威/金戈破阵绝机，2.0× 碎盾兼触发三曜返能。',
    rewardShards: 35,
  },

  pz_08_ember_freeze: {
    id: 'pz_08_ember_freeze',
    index: 8,
    title: '冰封消爆',
    subtitle: '双波终试：先冰封消爆炭魅，再高台破招斩杀裂风墨鹏',
    tagLabel: '消爆斩首',
    seed: 130808,
    mapId: 'ink_spiral',
    difficulty: 'ink_tribulation',
    baseHp: 8,
    placements: [
      { slotIndex: 2, heroId: 'bingzhang', star: 2, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'jinge', star: 2, initialEnergy: 85 },
      { slotIndex: 5, heroId: 'linyan', star: 2, initialEnergy: 95 },
      { slotIndex: 6, heroId: 'xingren', star: 2, initialEnergy: 90 },
      { slotIndex: 7, heroId: 'chiwei', star: 2, initialEnergy: 90 },
    ],
    starterRunes: ['rune_shatter_chill', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '爆炭裂涡',
        groups: [
          { enemyId: 'ember_mite', count: 10, startTime: 0.5, interval: 0.72, hpScale: 1.7 },
          { enemyId: 'ink_slime', count: 5, startTime: 1.4, interval: 1.25, hpScale: 1.65 },
        ],
      },
      {
        wave: 2,
        name: '裂风墨鹏',
        groups: [
          { enemyId: 'boss_w15_frostgale', count: 1, startTime: 0.5, interval: 1.0, hpScale: 1.25 },
          { enemyId: 'ember_mite', count: 6, startTime: 2.2, interval: 1.15, hpScale: 1.55 },
          { enemyId: 'gale_moth', count: 6, startTime: 4.0, interval: 0.95, hpScale: 1.5 },
        ],
      },
    ],
    objectiveText: '连过两波！冰封消爆爆炭魅，并打断斩杀飞行首领裂风墨鹏',
    tacticalHint: '第 1 波用凛砚/冰嶂先冻结爆炭魅再收割阻止自爆加速；第 2 波盯紧裂风墨鹏「疾风掠径」红警破招，靠双高台星刃+金戈集火斩首。',
    rewardShards: 40,
  },
};

export const ALL_PUZZLE_IDS: readonly PuzzleTrialId[] = [
  'pz_01_highland_antiair',
  'pz_02_frost_flame_combo',
  'pz_03_boss_interrupt',
  'pz_04_aoe_stealth_reveal',
  'pz_05_spiral_choke',
  'pz_06_resonance_exempt',
  'pz_07_shield_shatter',
  'pz_08_ember_freeze',
];

export function isValidPuzzleId(val: unknown): val is PuzzleTrialId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(PUZZLE_TRIAL_DEFS, val);
}

export function getPuzzleDef(id: PuzzleTrialId | undefined): PuzzleTrialDef | undefined {
  return isValidPuzzleId(id) ? PUZZLE_TRIAL_DEFS[id] : undefined;
}
