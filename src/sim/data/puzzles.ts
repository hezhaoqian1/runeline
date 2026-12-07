import type { PuzzleTrialDef, PuzzleTrialId } from '../types';

/**
 * 34 Curated Tactical Puzzle Trials (「残局演武」) covering every flagship mechanic of Runeline:
 * 1. Highland anti-air swap (风纸蛾)
 * 2. Frost -> Flame combo chain (✦连招绝机)
 * 3. 1.2s Boss red-telegraph interrupt (镇崖石王 · 墨劫飞升)
 * 4. Universal AoE stealth reveal with zero 影 heroes (隐雾魅)
 * 5. Map 4 Taiji Ink Spiral 4-choke double-lane swap (裂墨魁 + 招魂符师)
 * 6. Ascension 3 (3层·绝境) 3s resonance-shock exemption via combo chain (望星雪岭)
 * 7. 2.0x 破阵绝机 shield shatter vs healer escort (玄盾龟魅 + 青莲医魅)
 * 8. 2-wave finale: freeze-to-cancel 爆炭魅 death-haste + flying Boss 裂风墨鹏 interrupt
 * 9. Horn Charger sprint-break into 25% vuln + shield-bulwark burn payoff (冲阵角魅 · 青崖山径)
 * 10. Banner Spirit freeze-pause + highland anti-air/stealth & ink-breaker shatter (墨幡魅 · 幽涧回廊 · 墨劫)
 * 11. Moxiao armor-ignore crescendo chained behind setup debuffs + combo tempo (墨箫连携 · 望星雪岭 · 墨劫)
 * 12. 2-wave 3-terrain Abyss Seal grand finale uniting all 4 new heroes vs both new spirits & 枯莲法相 (太极墨涡 · 绝境)
 * 13. Map 5 Mirror Crossing cross-bank Mirror Link swap + Bridge Rapids shield shatter (镜湖双渡 · 寻常)
 * 14. Ascension Map Leyline `leyline_tri_balance` activation + shielded bastion tempo (三才镇岳阵 · 青崖山径 · 墨劫)
 * 15. Ascension Map Leyline `leyline_highland_pierce` 3-highland armor-shred siege (孤峰裂甲势 · 望星雪岭 · 墨劫)
 * 16. Abyss Seal Twin-Boss staggered double-interrupt under `leyline_mirror_tide` + Bridge Rapids (双渡双王 · 镜湖双渡 · 绝境)
 * 17. Hero #21 `xuanshu` control-refund choke centerpiece under `leyline_spring_echo` (璇枢回潮 · 幽涧回廊 · 墨劫)
 * 18. `mut_aftershock_pulse` >=3-target shatter aftershock under `leyline_spiral_vortex` (墨涡震波 · 太极墨涡 · 墨劫)
 * 19. `mut_bastion_fervor` 8-stack gate-shield AS/crit payoff under `leyline_tri_balance` (玄盾激锋 · 青崖山径 · 墨劫)
 * 20. Abyss Seal finale uniting Map #5 `leyline_mirror_tide` + Bridge Rapids + dual mutators + `xuanshu` vs 青崖墨主 (镜枢绝震 · 镜湖双渡 · 绝境)
 * 21. Block 18 `rune_interrupt_surge` Twin-Boss (幽雾纸姬 + 枯莲法相) telegraph interrupt energy+vuln engine (望星雪岭 · 墨劫)
 * 22. Block 18 `rune_mirror_harmony` 3× 4-tier synergy cap + Map #5 double Mirror Link cross-bank surge (镜湖双渡 · 墨劫)
 * 23. Block 18 `rune_pierce_afterburn` single-target crit 20% armor pen + 18% shield shatter vs `mut_iron_vanguard` (青崖山径 · 墨劫)
 * 24. Block 18 `rune_echo_reservoir` + `rune_overcharge_amp` Map #5 Abyss Seal 3-link finale vs 焚山炭尊 (镜湖双渡 · 绝境)
 * 25. Block 20 `mut_overcharge_tide` × `leyline_spring_echo` 180-overcharge burst cascade (幽涧回廊 · 墨劫)
 * 26. Block 20 `mut_ideal_resonance` × Map #5 Mirror Link cross-bank ideal terrain sharing & mismatch rescue (镜湖双渡 · 墨劫)
 * 27. Block 20 `mut_overcharge_tide` × Map #5 `leyline_mirror_tide` + `rune_interrupt_surge` Twin-Boss battery engine (镜湖双渡 · 墨劫)
 * 28. Block 20 Abyss Seal dual-mutator (`mut_overcharge_tide` + `mut_ideal_resonance`) Map #5 3-link finale vs 青崖墨主 (镜湖双渡 · 绝境)
 * 29. Block 25 `mut_chain_detonation` × Map #5 Twin-Bridge inner 2-link burn/frost cascade & 1.35× true shatter (镜湖双渡 · 墨劫)
 * 30. Mirror Crossing Abyss Seal dual-vermilion trial: dual Block 25 vermilion mutators (`mut_chain_detonation` + `mut_execution_window`) × Map #5 3-link burn-crack & <=45% crit execute vs 青崖墨主 (镜湖双渡 · 绝境)
 * 31. Block 28 `mut_crossfire_tempo` × Star Summit `leyline_highland_pierce` 4.5s cross-hero perfect-ult relay & 0.25s `chizhu` telegraph sync vs 裂风墨鹏 (望星雪岭 · 墨劫)
 * 32. Block 28 `mut_gate_crescendo` × Youjian Ravine Abyss Seal `leyline_spring_echo` back-half >=60% ambush (1.50× shatter) & burn-exempt <42% chip vs 焚山炭尊 (幽涧回廊 · 绝境)
 * 33. Block 39 v14 `leyline_spring_echo` (+30% controlled/setup direct-hit shield shatter & Boss speed exemption) × `mut_aftershock_pulse` 5/5 frost-blade shield-shatter trial vs 裂风墨鹏 (幽涧回廊 · 墨劫)
 * 34. Block 39 Abyss Seal Twin-Boss (`枯莲法相` + `焚山炭尊`) interrupt reserve & combo-exempt resonance finale under Star Summit `leyline_highland_pierce` (望星雪岭 · 绝境)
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
          { enemyId: 'elite_warden', count: 2, startTime: 0.6, interval: 3.2, hpScale: 1.62 },
          { enemyId: 'stone_brute', count: 4, startTime: 1.2, interval: 1.3, hpScale: 1.56 },
          { enemyId: 'gale_moth', count: 6, startTime: 3.0, interval: 0.95, hpScale: 1.46 },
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

  pz_09_charge_breaker: {
    id: 'pz_09_charge_breaker',
    index: 9,
    title: '断冲伏击',
    subtitle: '重排隘口与泉眼，趁冲阵角魅加速冲锋瞬间冰退断冲打 25% 易伤',
    tagLabel: '断冲易伤',
    seed: 130909,
    mapId: 'qingya_trail',
    difficulty: 'normal',
    baseHp: 3,
    placements: [
      { slotIndex: 0, heroId: 'chigang', star: 1, initialEnergy: 75 },
      { slotIndex: 3, heroId: 'luodun', star: 1, initialEnergy: 80 },
      { slotIndex: 6, heroId: 'bingzhang', star: 1, initialEnergy: 80 },
    ],
    starterRunes: ['rune_shield_bulwark', 'rune_burn_catalyst'],
    waves: [
      {
        wave: 1,
        name: '角魅冲阵',
        groups: [
          { enemyId: 'horn_charger', count: 8, startTime: 0.4, interval: 1.25, hpScale: 8.0 },
          { enemyId: 'ink_runner', count: 14, startTime: 0.9, interval: 0.55, hpScale: 4.8 },
        ],
      },
    ],
    objectiveText: '守住 3 点阵眼，在冲阵角魅冲锋期击退/冰封断冲并借护盾反打全歼',
    tacticalHint: '备战把赤罡/冰嶂换上 #3/#6 泉眼，熔壁换入 #2 隘口；等角魅冲锋加速时用冰嶂或熔壁断冲挂 25% 易伤并筑盾，再接赤罡焚群吃满玄垣反震与烬墨引燃。',
    rewardShards: 35,
  },

  pz_10_banner_snipe: {
    id: 'pz_10_banner_snipe',
    index: 10,
    title: '斩幡破盾',
    subtitle: '2层·墨劫下换上双高台速斩墨幡魅，冰封断旗并借破墨镇盾清场',
    tagLabel: '断旗破盾',
    seed: 131010,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    placements: [
      { slotIndex: 1, heroId: 'xueya', star: 1, initialEnergy: 90 },
      { slotIndex: 2, heroId: 'xingren', star: 1, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'linyan', star: 1, initialEnergy: 95 },
      { slotIndex: 7, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_ink_breaker', 'rune_sky_hunter'],
    waves: [
      {
        wave: 1,
        name: '墨幡护阵',
        groups: [
          { enemyId: 'banner_spirit', count: 6, startTime: 0.5, interval: 1.4, hpScale: 12.0 },
          { enemyId: 'gale_moth', count: 15, startTime: 0.9, interval: 0.6, hpScale: 10.0 },
          { enemyId: 'mist_shade', count: 8, startTime: 1.8, interval: 1.0, hpScale: 9.5 },
        ],
      },
    ],
    objectiveText: '在 2层·墨劫下消除地形错配惩罚，遏制墨幡魅叠盾并歼灭飞蛾与潜影',
    tacticalHint: '备战必把雪鸦/星刃换上 #4/#8 高台，凛砚/青梭换去 #5/#1 泉眼；用凛砚冰封暂停墨幡计时，青梭起手后接星刃/雪鸦吃破墨镇盾与御空收割。',
    rewardShards: 35,
  },

  pz_11_moxiao_crescendo: {
    id: 'pz_11_moxiao_crescendo',
    index: 11,
    title: '墨箫绝响',
    subtitle: '先手挂破甲易伤印记，再以墨箫无视甲连携引爆连珠御气收割重甲',
    tagLabel: '断音连携',
    seed: 131111,
    mapId: 'star_summit',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    placements: [
      { slotIndex: 3, heroId: 'moxiao', star: 1, initialEnergy: 95 },
      { slotIndex: 4, heroId: 'jinge', star: 1, initialEnergy: 90 },
      { slotIndex: 2, heroId: 'moyu', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'yexing', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_combo_tempo', 'rune_debuff_surge'],
    waves: [
      {
        wave: 1,
        name: '铁甲断音',
        groups: [
          { enemyId: 'elite_warden', count: 3, startTime: 0.6, interval: 2.9, hpScale: 6.2 },
          { enemyId: 'stone_brute', count: 7, startTime: 1.0, interval: 1.05, hpScale: 8.1 },
          { enemyId: 'ward_turtle', count: 5, startTime: 2.4, interval: 1.35, hpScale: 7.6 },
        ],
      },
    ],
    objectiveText: '在 2层·墨劫下归位高台并严格先起手后收割，击穿巡山魁与铁甲龟阵',
    tacticalHint: '备战把墨箫/金戈换上 #3/#6 高台，墨御落 #4 隘口、夜星回 #7 泉眼；先按夜星/墨御/金戈挂破甲易伤起手印记，立刻接墨箫「裂甲断音」吃满连珠御气与裂势追击。',
    rewardShards: 40,
  },

  pz_12_dual_spirits_finale: {
    id: 'pz_12_dual_spirits_finale',
    index: 12,
    title: '双魅合围',
    subtitle: '3层·绝境终极双波：四位新将三地形归位，破盾断冲并斩杀枯莲法相',
    tagLabel: '双魅终试',
    seed: 131212,
    mapId: 'ink_spiral',
    difficulty: 'abyss_seal',
    baseHp: 6,
    placements: [
      { slotIndex: 1, heroId: 'moxiao', star: 2, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'xueya', star: 2, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'chigang', star: 2, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'luodun', star: 2, initialEnergy: 95 },
      { slotIndex: 6, heroId: 'qingsuo', star: 2, initialEnergy: 95 },
    ],
    starterRunes: ['rune_ink_breaker', 'rune_combo_tempo', 'rune_shield_bulwark'],
    waves: [
      {
        wave: 1,
        name: '旗角交锋',
        groups: [
          { enemyId: 'horn_charger', count: 5, startTime: 0.6, interval: 1.55, hpScale: 2.56 },
          { enemyId: 'banner_spirit', count: 3, startTime: 1.1, interval: 2.35, hpScale: 2.46 },
          { enemyId: 'ward_turtle', count: 4, startTime: 2.2, interval: 1.6, hpScale: 2.38 },
        ],
      },
      {
        wave: 2,
        name: '枯莲双魅',
        groups: [
          { enemyId: 'boss_w20_healer_king', count: 1, startTime: 0.6, interval: 1.0, hpScale: 1.06 },
          { enemyId: 'horn_charger', count: 3, startTime: 2.4, interval: 2.4, hpScale: 2.24 },
          { enemyId: 'banner_spirit', count: 2, startTime: 3.4, interval: 3.0, hpScale: 2.24 },
        ],
      },
    ],
    objectiveText: '3层·绝境连过两波！归位三地形、断冲破盾，并红警打断斩杀枯莲法相',
    tacticalHint: '备战把墨箫/雪鸦换上 #7/#5 高台、赤罡/青梭去 #6/#1 泉眼、熔壁守 #3 内圈隘口；第 1 波熔壁击退断冲再接赤罡焚盾，第 2 波留大招破枯莲红警并用青梭→墨箫连招豁免收割。',
    rewardShards: 50,
  },

  pz_13_mirror_crossing_link: {
    id: 'pz_13_mirror_crossing_link',
    index: 13,
    title: '双渡镜映',
    subtitle: '镜湖双渡首试：两步换位点亮双组跨岸镜映连结，破阵绝机碎穿双渡桥盾',
    tagLabel: '镜映破盾',
    seed: 131313,
    mapId: 'mirror_crossing',
    difficulty: 'normal',
    baseHp: 4,
    enableBridgeRapids: true,
    placements: [
      { slotIndex: 0, heroId: 'chizhu', star: 1, initialEnergy: 85 },
      { slotIndex: 1, heroId: 'yingfeng', star: 1, initialEnergy: 85 },
      { slotIndex: 3, heroId: 'shuangxing', star: 1, initialEnergy: 90 },
      { slotIndex: 7, heroId: 'linyan', star: 1, initialEnergy: 90 },
    ],
    starterRunes: ['rune_ult_tri_refund', 'rune_combo_chain', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '双渡急盾',
        groups: [
          { enemyId: 'ward_turtle', count: 10, startTime: 0.4, interval: 0.9, hpScale: 13.1 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.2, interval: 1.15, hpScale: 11.5 },
          { enemyId: 'gale_moth', count: 10, startTime: 1.8, interval: 0.72, hpScale: 7.8 },
        ],
      },
    ],
    objectiveText: '两步换位激活 #1↔#8「影」与 #2↔#7「星」两组镜映连结，借跨岸地形共享与冰火破阵绝机碎穿双渡桥盾',
    tacticalHint: '备战先换 #1↔#2 让影锋登高台与 #8 凛砚结成影·镜映，再把 #4 霜星换到 #7 泉眼与 #2 赤烛结成星·镜映双锁北桥；切忌散阵空大！等敌群初过中桥凝盾聚拢后，先霜星/凛砚冰封起手再接赤烛/影锋破阵绝机，吃满 2.0× 碎盾、三曜返能与对岸 +6 回能。',
    rewardShards: 40,
  },

  pz_14_tri_balance_bastion: {
    id: 'pz_14_tri_balance_bastion',
    index: 14,
    title: '三才镇岳',
    subtitle: '2层·墨劫激活青崖地脉「三才镇岳阵」，聚敌绝机叠盾反杀近关铁潮',
    tagLabel: '三才地脉',
    seed: 131414,
    mapId: 'qingya_trail',
    difficulty: 'ink_tribulation',
    baseHp: 4,
    enableMapLeyline: true,
    placements: [
      { slotIndex: 1, heroId: 'jinge', star: 1, initialEnergy: 85 },
      { slotIndex: 2, heroId: 'chiwei', star: 1, initialEnergy: 85 },
      { slotIndex: 4, heroId: 'xuanpan', star: 1, initialEnergy: 90 },
      { slotIndex: 5, heroId: 'qingsuo', star: 1, initialEnergy: 90 },
    ],
    starterRunes: ['rune_shield_bulwark', 'rune_ult_tri_refund'],
    waves: [
      {
        wave: 1,
        name: '镇岳铁潮',
        groups: [
          { enemyId: 'horn_charger', count: 6, startTime: 0.5, interval: 1.45, hpScale: 19.8 },
          { enemyId: 'ward_turtle', count: 6, startTime: 1.0, interval: 1.25, hpScale: 19.2 },
          { enemyId: 'stone_brute', count: 6, startTime: 2.0, interval: 1.2, hpScale: 19.8 },
        ],
      },
    ],
    objectiveText: '激活「三才镇岳阵」地脉并保持阵眼持盾增伤，在 2层·墨劫下全歼冲阵铁甲潮',
    tacticalHint: '开局高台无人且金戈错配隘口！备战把金戈移去 #1 高台、赤威移去 #2 隘口、玄磐回 #3 泉眼即可点亮三才阵；战斗中严防散阵，等敌聚拢后用青梭/玄磐破阵绝机叠盾触发持盾增伤与织盾引灵，击退断冲再接金戈/赤威横扫。',
    rewardShards: 40,
  },

  pz_15_highland_pierce_siege: {
    id: 'pz_15_highland_pierce_siege',
    index: 15,
    title: '孤峰裂甲',
    subtitle: '2层·墨劫雪岭地脉再 +4 护甲：三锋抢登望星高台，借孤峰裂甲势穿甲碎盾',
    tagLabel: '孤峰穿甲',
    seed: 131515,
    mapId: 'star_summit',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    placements: [
      { slotIndex: 3, heroId: 'yingfeng', star: 1, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'hanfeng', star: 1, initialEnergy: 90 },
      { slotIndex: 1, heroId: 'yanzhui', star: 1, initialEnergy: 90 },
      { slotIndex: 6, heroId: 'moyu', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_highland_crown', 'rune_pierce_stone'],
    waves: [
      {
        wave: 1,
        name: '雪岭重甲',
        groups: [
          { enemyId: 'elite_warden', count: 3, startTime: 0.5, interval: 3.1, hpScale: 7.5 },
          { enemyId: 'ward_turtle', count: 7, startTime: 0.9, interval: 1.15, hpScale: 10.3 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.8, interval: 1.15, hpScale: 10.6 },
        ],
      },
    ],
    objectiveText: '借望星雪岭「孤峰裂甲势」高台穿甲与碎盾，在 2层·墨劫地脉额外 +4 甲下歼灭重甲精英潮',
    tacticalHint: '开局三位单体锋核全陷隘口/泉眼吃不到孤峰穿甲！备战把影锋/寒锋/焰锥分别送上 #3/#6/#1 高台，墨御移去 #5 隘口；先放墨御「幽炉锁煞」群体破甲易伤，再错峰接三高台破阵绝机吃满 +28% 穿甲与 +45% 碎盾。',
    rewardShards: 45,
  },

  pz_16_mirror_twin_boss_finale: {
    id: 'pz_16_mirror_twin_boss_finale',
    index: 16,
    title: '双渡双王',
    subtitle: '3层·绝境镜湖双映终试：三步点亮三组镜映，双王错峰压境连环 0.78 秒红警破招',
    tagLabel: '双王镜映',
    seed: 131616,
    mapId: 'mirror_crossing',
    difficulty: 'abyss_seal',
    baseHp: 8,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    placements: [
      { slotIndex: 0, heroId: 'luodun', star: 1, initialEnergy: 90 },
      { slotIndex: 1, heroId: 'xueya', star: 1, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'xingren', star: 1, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'bingzhang', star: 1, initialEnergy: 95 },
      { slotIndex: 6, heroId: 'chigang', star: 1, initialEnergy: 90 },
      { slotIndex: 7, heroId: 'yexing', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_perfect_echo', 'rune_combo_chain', 'rune_sky_hunter'],
    waves: [
      {
        wave: 1,
        name: '双王渡镜',
        groups: [
          { enemyId: 'boss_w5_rocklord', count: 1, startTime: 0.6, interval: 1.0, hpScale: 5.4 },
          { enemyId: 'boss_w15_frostgale', count: 1, startTime: 7.5, interval: 1.0, hpScale: 3.15 },
          { enemyId: 'gale_moth', count: 8, startTime: 2.0, interval: 1.1, hpScale: 8.1 },
          { enemyId: 'ink_runner', count: 10, startTime: 3.2, interval: 0.9, hpScale: 8.1 },
        ],
      },
    ],
    objectiveText: '3层·绝境镜湖双映脉 + 双渡急澜下，激活全 3 组镜映并打断斩杀错峰登场的镇崖石王与裂风墨鹏',
    tacticalHint: '备战按 #1↔#2、#1↔#4、#4↔#5 三步归位，一口气激活星(#1↔#8)/焰盾(#2↔#7)/霜(#5↔#4)全三组镜映！战中始终留至少 1 个满能大招盯紧双王 0.78 秒红警破招，其余大招用夜星/冰嶂起手，再接雪鸦/星刃/熔壁/赤罡触发绝境连招豁免与对岸 +10 回能（熔壁灼烧亦可助赤罡增伤叠双盾）。',
    rewardShards: 55,
  },

  pz_17_xuanshu_spring_echo: {
    id: 'pz_17_xuanshu_spring_echo',
    index: 17,
    title: '璇枢回潮',
    subtitle: '幽涧回廊「幽泉回潮脉」× 第 21 英雄璇枢：冰控起手接璇玑落寒，穿甲碎盾返能连环收割',
    tagLabel: '璇枢回潮',
    seed: 131717,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    placements: [
      { slotIndex: 1, heroId: 'xueya', star: 1, initialEnergy: 80 },
      { slotIndex: 2, heroId: 'linyan', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'bingzhang', star: 1, initialEnergy: 95 },
      { slotIndex: 7, heroId: 'xuanshu', star: 1, initialEnergy: 85 },
    ],
    starterRunes: ['rune_shatter_chill', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '幽涧玄潮',
        groups: [
          { enemyId: 'ward_turtle', count: 8, startTime: 0.6, interval: 1.15, hpScale: 11.2 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.5, interval: 1.25, hpScale: 11.4 },
          { enemyId: 'gale_moth', count: 10, startTime: 2.2, interval: 0.9, hpScale: 10.9 },
        ],
      },
    ],
    objectiveText: '激活幽涧回廊「幽泉回潮脉」，由泉眼冰控起手、隘口璇枢「璇玑落寒」连环返能清灭重盾空陆混合潮',
    tacticalHint: '开局凛砚(#3)、冰嶂(#6)全陷隘口吃不到泉眼 +24% 回能与 +15% 控时，雪鸦(#2)困于隘口，璇枢(#8)更缩在末段高台！备战将凛砚移至 #1 泉眼、璇枢移至 #3 隘口、雪鸦移上 #4 高台、冰嶂移至 #5 泉眼；战中先放凛砚/冰嶂冰封起手，再立刻接璇枢「璇玑落寒」命中 ≥3 名受控敌触发免灵脉冲突、+35% 无视甲、+0.25 碎盾与返 18/友 5 能量！',
    rewardShards: 45,
  },

  pz_18_vortex_aftershock: {
    id: 'pz_18_vortex_aftershock',
    index: 18,
    title: '墨涡震波',
    subtitle: '太极墨涡「墨涡聚势流」×「绝机震波」规则：忍住早开，用 ≥3 敌破阵绝机引爆 30% 无视甲碎盾余震',
    tagLabel: '绝机震波',
    seed: 131818,
    mapId: 'ink_spiral',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    weeklyMutators: ['mut_aftershock_pulse'],
    placements: [
      { slotIndex: 0, heroId: 'chizhu', star: 1, initialEnergy: 85 },
      { slotIndex: 1, heroId: 'yexing', star: 1, initialEnergy: 95 },
      { slotIndex: 4, heroId: 'xuanshu', star: 1, initialEnergy: 85 },
      { slotIndex: 6, heroId: 'chiwei', star: 1, initialEnergy: 85 },
    ],
    starterRunes: ['rune_wide_seal', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '震盾墨涡',
        groups: [
          { enemyId: 'banner_spirit', count: 5, startTime: 0.5, interval: 2.2, hpScale: 5.6 },
          { enemyId: 'ward_turtle', count: 8, startTime: 0.9, interval: 1.15, hpScale: 5.5 },
          { enemyId: 'stone_brute', count: 7, startTime: 1.8, interval: 1.15, hpScale: 5.7 },
        ],
      },
    ],
    objectiveText: '在太极墨涡「墨涡聚势流」与奇局规则「绝机震波」下，借 ≥3 敌破阵绝机 30% 无视甲 1.5× 碎盾余震破除 8 秒周期叠盾潮',
    tacticalHint: '「绝机震波」每 8 秒为全体敌军补 10% 墨盾（上限 25%），早开/灵脉冲突大招完全无法触发 30% 无视甲碎盾余震！备战将赤烛(#1)移入 #3 内圈隘口、夜星(#2)移至 #6 泉眼、璇枢(#5)移入 #4 内圈隘口、赤威(#7)移入 #8 内圈隘口，三核吃满墨涡聚势流隘口 +15% 群伤/+12% 范围并构成双线交叉火力；战中先放夜星起手易伤，再错峰接璇枢/赤烛/赤威 ≥3 敌破阵绝机连爆余震！',
    rewardShards: 45,
  },

  pz_19_bastion_fervor_hold: {
    id: 'pz_19_bastion_fervor_hold',
    index: 19,
    title: '玄盾激锋',
    subtitle: '青崖「三才镇岳阵」×「玄盾激锋」规则：冲满 8 层阵眼护盾，换取全队 +28% 攻速与 +32% 暴击满血守关',
    tagLabel: '玄盾激锋',
    seed: 131919,
    mapId: 'qingya_trail',
    difficulty: 'ink_tribulation',
    baseHp: 4,
    enableMapLeyline: true,
    weeklyMutators: ['mut_bastion_fervor'],
    placements: [
      { slotIndex: 1, heroId: 'jinge', star: 1, initialEnergy: 80 },
      { slotIndex: 2, heroId: 'luodun', star: 1, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'chigang', star: 1, initialEnergy: 90 },
      { slotIndex: 5, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_ult_shield', 'rune_crit_edge'],
    waves: [
      {
        wave: 1,
        name: '玄盾铁潮',
        groups: [
          { enemyId: 'elite_warden', count: 3, startTime: 0.6, interval: 3.4, hpScale: 5.8 },
          { enemyId: 'horn_charger', count: 7, startTime: 1.0, interval: 1.35, hpScale: 6.6 },
          { enemyId: 'stone_brute', count: 6, startTime: 2.0, interval: 1.25, hpScale: 7.0 },
        ],
      },
    ],
    objectiveText: '在青崖「三才镇岳阵」与「玄盾激锋」下叠满 8 层阵眼护盾，靠 +28% 攻速 / +32% 暴击与近关增伤满血歼灭高血冲锋潮',
    tacticalHint: '「玄盾激锋」令敌血 +14% 且非首领漏关多扣 1 血，但每层阵眼护盾（最高计 8 层）赋全队 +3.5% 攻速与 +4% 暴击！备战将金戈(#2)移上 #1 高台、熔壁(#3)移入 #2 隘口、赤罡(#5)移至 #3 泉眼激活三才镇岳阵（护盾上限 8→10，轻松稳守 8 层满激锋）；先放青梭(#6)起手易伤叠盾，以熔壁/金戈击退断冲阵角魅并由熔壁灼烧接赤罡叠双盾冲满攻速暴击！',
    rewardShards: 45,
  },

  pz_20_xuanshu_abyss_finale: {
    id: 'pz_20_xuanshu_abyss_finale',
    index: 20,
    title: '镜枢绝震',
    subtitle: '3层·绝境终极试炼：镜湖双映脉 + 双渡急澜 + 绝机震波 + 玄盾激锋，全三组理想镜映迎战青崖墨主',
    tagLabel: '双规终试',
    seed: 132020,
    mapId: 'mirror_crossing',
    difficulty: 'abyss_seal',
    baseHp: 8,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_aftershock_pulse', 'mut_bastion_fervor'],
    placements: [
      { slotIndex: 1, heroId: 'luodun', star: 1, initialEnergy: 90 },
      { slotIndex: 2, heroId: 'xuanshu', star: 1, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'chigang', star: 1, initialEnergy: 90 },
      { slotIndex: 5, heroId: 'jinge', star: 1, initialEnergy: 85 },
      { slotIndex: 6, heroId: 'linyan', star: 1, initialEnergy: 95 },
      { slotIndex: 7, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_gate_bastion', 'rune_perfect_echo', 'rune_combo_chain'],
    waves: [
      {
        wave: 1,
        name: '镜枢墨主',
        groups: [
          { enemyId: 'boss_w30_ink_sovereign', count: 1, startTime: 0.8, interval: 1.0, hpScale: 1.08 },
          { enemyId: 'ward_turtle', count: 8, startTime: 1.2, interval: 1.35, hpScale: 9.0 },
          { enemyId: 'banner_spirit', count: 4, startTime: 2.4, interval: 2.8, hpScale: 9.0 },
          { enemyId: 'ink_runner', count: 12, startTime: 3.0, interval: 0.85, hpScale: 8.6 },
        ],
      },
    ],
    objectiveText: '3层·绝境镜湖双渡叠加「绝机震波 + 玄盾激锋」双规则，激活全 3 组镜映叠盾破震并打断斩杀青崖墨主',
    tacticalHint: '开局零镜映激活！备战依序 #6→#1（金戈登高台配对 #8 青梭）、#2→#6（熔壁驻隘口）、#3→#2（璇枢驻隘口配对 #7 凛砚）、#4→#3（赤罡驻泉眼配对 #6 熔壁），四步一步到位达成 6 人全理想地形 + 全 3 组镜映！战中留至少 1 满能大招盯紧青崖墨主 0.78 秒红警破招，其余由凛砚/青梭起手，接璇枢/金戈免冲突破阵绝机连爆 30% 碎盾余震，熔壁灼烧接赤罡叠满 8 层玄盾激锋！',
    rewardShards: 50,
  },

  pz_21_interrupt_surge_twin: {
    id: 'pz_21_interrupt_surge_twin',
    index: 21,
    title: '断势回澜',
    subtitle: '断势回澜符 × 孤峰裂甲势：三高台齐射并精准打断幽雾纸姬与枯莲法相双王红警，连环回能易伤反杀',
    tagLabel: '断势破招',
    seed: 132121,
    mapId: 'star_summit',
    difficulty: 'ink_tribulation',
    baseHp: 8,
    enableMapLeyline: true,
    placements: [
      { slotIndex: 3, heroId: 'jinge', star: 1, initialEnergy: 85 },
      { slotIndex: 4, heroId: 'moxiao', star: 1, initialEnergy: 85 },
      { slotIndex: 6, heroId: 'xingren', star: 1, initialEnergy: 80 },
      { slotIndex: 7, heroId: 'linyan', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_interrupt_surge', 'rune_combo_chain'],
    waves: [
      {
        wave: 1,
        name: '双王断势',
        groups: [
          { enemyId: 'boss_w10_mistqueen', count: 1, startTime: 0.7, interval: 1.0, hpScale: 1.85 },
          { enemyId: 'boss_w20_healer_king', count: 1, startTime: 7.5, interval: 1.0, hpScale: 1.55 },
          { enemyId: 'elite_warden', count: 3, startTime: 1.8, interval: 3.2, hpScale: 6.4 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.2, interval: 1.45, hpScale: 6.6 },
        ],
      },
    ],
    objectiveText: '激活望星雪岭「孤峰裂甲势」，借「断势回澜符」打断幽雾纸姬与枯莲法相红警读条，触发全队 +15 能与 3 秒易伤连招斩杀双王',
    tacticalHint: '开局三名远程核全困低位、凛砚(#8)反站高台！备战依序 #4→#1（金戈登高台）、#5→#3（墨箫登高台）、#7→#6（星刃登高台）、#8→#7（凛砚入泉眼）吃满孤峰裂甲势！战中务必留满能大招紧盯双王 0.96 秒红警——每次打断立刻触发「断势回澜符」全队 +15 能 + 3 秒 25% 起手易伤，无缝接墨箫/星刃连招绝机并享 +10% 首领暴击！',
    rewardShards: 45,
  },

  pz_22_mirror_harmony_tri: {
    id: 'pz_22_mirror_harmony_tri',
    index: 22,
    title: '双契映灵',
    subtitle: '双契映灵符 × 镜湖双映脉：霜(4)+锋(4)+影(4) 叠满 3 层增伤攻速，配双组跨岸镜映击穿急澜隐盾潮',
    tagLabel: '双契三绊',
    seed: 132222,
    mapId: 'mirror_crossing',
    difficulty: 'ink_tribulation',
    baseHp: 3,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    placements: [
      { slotIndex: 1, heroId: 'moxiao', star: 1, initialEnergy: 85 },
      { slotIndex: 2, heroId: 'hanfeng', star: 1, initialEnergy: 85 },
      { slotIndex: 4, heroId: 'linyan', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'yexing', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_mirror_harmony', 'rune_ink_breaker'],
    bonusTagCounts: { 霜: 2, 锋: 2, 影: 1 },
    waves: [
      {
        wave: 1,
        name: '三契急澜',
        groups: [
          { enemyId: 'ward_turtle', count: 8, startTime: 0.6, interval: 1.25, hpScale: 8.6 },
          { enemyId: 'mist_shade', count: 10, startTime: 1.2, interval: 1.05, hpScale: 8.2 },
          { enemyId: 'banner_spirit', count: 4, startTime: 2.2, interval: 2.8, hpScale: 8.4 },
          { enemyId: 'stone_brute', count: 6, startTime: 3.0, interval: 1.45, hpScale: 8.8 },
        ],
      },
    ],
    objectiveText: '发挥「双契映灵符」霜(4)/锋(4)/影(4) 满 3 层 +18%伤/+12%攻速，在镜湖双渡激活 2 组理想镜映零损剿灭急澜潜盾编队',
    tacticalHint: '开局零镜映且四人全错位！备战依序 #3→#1（寒锋登北高台）、#5→#8（凛砚入北泉眼，点亮 1↔8 霜镜映）、#2→#5（墨箫登南高台）、#6→#4（夜星入南泉眼，点亮 4↔5 影镜映），四步达成全理想地形 + 双镜映！战中先由凛砚/夜星在桥心挂冰封与易伤起手，再错峰接寒锋/墨箫破阵绝机触发镜映 +10 跨岸充能与 30% 碎盾！',
    rewardShards: 45,
  },

  pz_23_pierce_afterburn_shatter: {
    id: 'pz_23_pierce_afterburn_shatter',
    index: 23,
    title: '裂甲追星',
    subtitle: '裂甲追星符 × 三才镇岳阵 × 重甲铁壁：单体高暴击穿甲 + 18% 碎盾撕开铁壁重盾与镇崖石王',
    tagLabel: '裂甲碎盾',
    seed: 132323,
    mapId: 'qingya_trail',
    difficulty: 'ink_tribulation',
    baseHp: 4,
    enableMapLeyline: true,
    weeklyMutators: ['mut_iron_vanguard'],
    placements: [
      { slotIndex: 1, heroId: 'jinge', star: 1, initialEnergy: 85 },
      { slotIndex: 4, heroId: 'yingfeng', star: 1, initialEnergy: 85 },
      { slotIndex: 6, heroId: 'luodun', star: 1, initialEnergy: 90 },
      { slotIndex: 7, heroId: 'linyan', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_pierce_afterburn', 'rune_crit_edge', 'rune_keen_blade'],
    bonusTagCounts: { 影: 4 },
    waves: [
      {
        wave: 1,
        name: '铁壁石王',
        groups: [
          { enemyId: 'boss_w5_rocklord', count: 1, startTime: 0.8, interval: 1.0, hpScale: 2.85 },
          { enemyId: 'elite_warden', count: 4, startTime: 1.4, interval: 2.4, hpScale: 8.4 },
          { enemyId: 'ward_turtle', count: 7, startTime: 1.8, interval: 1.25, hpScale: 8.6 },
          { enemyId: 'stone_brute', count: 6, startTime: 3.0, interval: 1.3, hpScale: 8.8 },
        ],
      },
    ],
    objectiveText: '在青崖「三才镇岳阵」与「重甲铁壁」下激活三地形阵眼，靠单体高暴击英雄触发「裂甲追星符」+20% 穿甲与 18% 碎盾斩杀石王',
    tacticalHint: '开局泉眼空置导致「三才镇岳阵」未激活，且双高台核心陷于隘口！备战依序 #2→#1（金戈登高台）、#5→#4（影锋登高台）、#7→#2（熔壁驻隘口）、#8→#3（凛砚入泉眼），瞬间点亮三才镇岳阵！影(6)+暴击符令金戈/影锋/凛砚单体普攻达 74%~95% 高暴击并频触发「裂甲追星符」直削 18% 当前墨盾；战中留大招打断镇崖石王红警，凛砚起手接影锋/金戈绝机收割！',
    rewardShards: 50,
  },

  pz_24_echo_reservoir_crescendo: {
    id: 'pz_24_echo_reservoir_crescendo',
    index: 24,
    title: '余韵绝潮',
    subtitle: '3层·绝境终局：余韵蓄灵符 × 蓄势待发符 × 镜湖三镜映，连环破阵绝机迎战首次登场的焚山炭尊',
    tagLabel: '余韵蓄灵',
    seed: 132424,
    mapId: 'mirror_crossing',
    difficulty: 'abyss_seal',
    baseHp: 6,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    placements: [
      { slotIndex: 1, heroId: 'xuanshu', star: 1, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'chizhu', star: 1, initialEnergy: 95 },
      { slotIndex: 3, heroId: 'xingren', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 105 },
      { slotIndex: 6, heroId: 'chigang', star: 1, initialEnergy: 95 },
      { slotIndex: 7, heroId: 'qingsuo', star: 1, initialEnergy: 105 },
    ],
    starterRunes: ['rune_echo_reservoir', 'rune_overcharge_amp', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '炭尊绝潮',
        groups: [
          { enemyId: 'boss_w25_ember_titan', count: 1, startTime: 1.0, interval: 1.0, hpScale: 1.68 },
          { enemyId: 'ward_turtle', count: 8, startTime: 0.7, interval: 1.22, hpScale: 10.6 },
          { enemyId: 'banner_spirit', count: 4, startTime: 1.6, interval: 2.55, hpScale: 10.2 },
          { enemyId: 'ember_mite', count: 10, startTime: 2.2, interval: 0.9, hpScale: 10.0 },
          { enemyId: 'gale_moth', count: 10, startTime: 3.4, interval: 0.9, hpScale: 10.0 },
        ],
      },
    ],
    objectiveText: '3层·绝境镜湖双渡终试：三步换位激活全 3 组理想镜映，借「余韵蓄灵符 + 蓄势待发符」续航绝机潮并打断斩杀焚山炭尊',
    tacticalHint: '开局零镜映且四核错位！备战仅需三步：#4→#1（星刃登高台配对 #8 青梭激活星镜映）、#3↔#6（凛砚归泉眼）、#2↔#6（赤烛入北隘配对 #7 赤罡激活焰镜映，璇枢落南隘配对 #3 凛砚激活霜镜映），一步到位 6 人全理想地形 + 全 3 组镜映！战中善用「余韵蓄灵符」+15 蓄势上限过载蓄力，由凛砚/青梭起手接璇枢/赤烛（0.25s 延迟引爆同样触发余韵）/星刃连环破阵绝机，务必留大招打断焚山炭尊 0.78 秒「炭火夺灵」红警！',
    rewardShards: 55,
  },

  pz_25_overcharge_tide_spring: {
    id: 'pz_25_overcharge_tide_spring',
    index: 25,
    title: '百八蓄势',
    subtitle: '蓄势潮涌 × 幽泉回潮脉 × 蓄势待发符：180 蓄势上限叠加每 10 点 +14% 大招爆发，忍满过载一举清潮',
    tagLabel: '过载爆发',
    seed: 132525,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    weeklyMutators: ['mut_overcharge_tide'],
    placements: [
      { slotIndex: 1, heroId: 'yexing', star: 1, initialEnergy: 145 },
      { slotIndex: 3, heroId: 'linyan', star: 1, initialEnergy: 145 },
      { slotIndex: 5, heroId: 'xingren', star: 1, initialEnergy: 135 },
      { slotIndex: 6, heroId: 'chizhu', star: 1, initialEnergy: 135 },
    ],
    starterRunes: ['rune_overcharge_amp', 'rune_echo_reservoir'],
    waves: [
      {
        wave: 1,
        name: '幽涧蓄潮',
        groups: [
          { enemyId: 'ward_turtle', count: 8, startTime: 0.6, interval: 1.2, hpScale: 8.5 },
          { enemyId: 'stone_brute', count: 7, startTime: 1.4, interval: 1.25, hpScale: 8.8 },
          { enemyId: 'banner_spirit', count: 4, startTime: 2.0, interval: 2.5, hpScale: 8.3 },
          { enemyId: 'gale_moth', count: 10, startTime: 2.8, interval: 0.9, hpScale: 7.8 },
        ],
      },
    ],
    objectiveText: '在幽涧回廊「幽泉回潮脉」与「蓄势潮涌」下归位双泉眼与高隘核心，借 180 蓄势上限 + 每 10 蓄势 +14% 大招爆发全歼重甲盾潮',
    tacticalHint: '开局全员错位！备战依序 #2→#1（夜星入泉眼）、#4→#5（凛砚入泉眼）、#7→#3（赤烛入隘口）、#6→#4（星刃登高台），吃满幽泉回潮脉 +24% 泉眼回能抵消「蓄势潮涌」普攻回能 -15%！全队蓄势上限高达 180 且每 10 点蓄势叠加 +14% 大招伤害，先由高蓄势凛砚/夜星起手冰封易伤，再放赤烛/星刃过载破阵绝机并续余韵！',
    rewardShards: 45,
  },

  pz_26_mirror_ideal_rescue: {
    id: 'pz_26_mirror_ideal_rescue',
    index: 26,
    title: '跨岸救阵',
    subtitle: '地脉同调 × 镜湖双映脉：四步换位救出隘口错配核心，借跨岸镜映令 3 名高台核同享地脉同调暴击穿甲',
    tagLabel: '跨岸同调',
    seed: 132626,
    mapId: 'mirror_crossing',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_ideal_resonance'],
    placements: [
      { slotIndex: 1, heroId: 'jinge', star: 1, initialEnergy: 85 },
      { slotIndex: 2, heroId: 'xingren', star: 1, initialEnergy: 85 },
      { slotIndex: 3, heroId: 'moxiao', star: 1, initialEnergy: 85 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_pierce_afterburn', 'rune_combo_chain'],
    waves: [
      {
        wave: 1,
        name: '镜岸同调',
        groups: [
          { enemyId: 'elite_warden', count: 4, startTime: 0.8, interval: 2.6, hpScale: 4.8 },
          { enemyId: 'ward_turtle', count: 8, startTime: 1.0, interval: 1.25, hpScale: 5.2 },
          { enemyId: 'stone_brute', count: 7, startTime: 2.0, interval: 1.3, hpScale: 5.4 },
          { enemyId: 'gale_moth', count: 10, startTime: 2.8, interval: 0.9, hpScale: 4.8 },
        ],
      },
    ],
    objectiveText: '在镜湖双渡「地脉同调」下解救隘口错配的金戈与凛砚，激活 1↔8 锋镜映令星刃跨岸共享高台同调（+12%暴击/+15%穿甲/+10%回能）零损破阵',
    tacticalHint: '开局零镜映且金戈(#2)、凛砚(#6)均陷隘口触发「地脉同调」错配 -15% 减伤！备战依序 #2→#1（金戈登北高台）、#3→#8（星刃入北泉眼，激活 1↔8 锋镜映并跨岸继承高台触发绝配同调！）、#4→#5（墨箫登南高台）、#6→#4（凛砚脱险入南泉眼并激活 4↔5 影镜映），全队 4 人齐享地脉同调与裂甲追星破盾！',
    rewardShards: 50,
  },

  pz_27_mirror_overcharge_twin: {
    id: 'pz_27_mirror_overcharge_twin',
    index: 27,
    title: '双渡过载',
    subtitle: '蓄势潮涌 × 镜湖双映脉 × 断势回澜符：跨岸充能 + 首领破招回能双引擎强冲过载槽，击溃石王与墨鹏双王',
    tagLabel: '镜映蓄势',
    seed: 132727,
    mapId: 'mirror_crossing',
    difficulty: 'ink_tribulation',
    baseHp: 6,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_overcharge_tide'],
    placements: [
      { slotIndex: 1, heroId: 'xueya', star: 1, initialEnergy: 120 },
      { slotIndex: 2, heroId: 'chizhu', star: 1, initialEnergy: 120 },
      { slotIndex: 4, heroId: 'qingsuo', star: 1, initialEnergy: 130 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 130 },
    ],
    starterRunes: ['rune_interrupt_surge', 'rune_overcharge_amp'],
    waves: [
      {
        wave: 1,
        name: '双渡双王',
        groups: [
          { enemyId: 'boss_w5_rocklord', count: 1, startTime: 0.7, interval: 1.0, hpScale: 2.85 },
          { enemyId: 'boss_w15_frostgale', count: 1, startTime: 7.0, interval: 1.0, hpScale: 1.98 },
          { enemyId: 'ward_turtle', count: 7, startTime: 1.6, interval: 1.45, hpScale: 10.2 },
          { enemyId: 'gale_moth', count: 10, startTime: 2.4, interval: 0.95, hpScale: 10.0 },
        ],
      },
    ],
    objectiveText: '激活镜湖双渡 2 组理想镜映，借「镜映对岸 +10 能」与「断势回澜符 +15 团队能」驱动 165 蓄势过载大招双断斩杀镇崖石王与裂风墨鹏',
    tacticalHint: '开局零镜映且四人全错位！备战依序 #2→#1（雪鸦登北高台防空）、#6→#8（凛砚入北泉眼激活 1↔8 霜镜映）、#3→#2（赤烛入北隘口）、#5→#7（青梭入北泉眼激活 2↔7 星镜映）！战中留满能大招紧盯双王 0.96 秒红警——打断立刻触发「断势回澜符」+15 全队能并叠加镜映 +10 跨岸充能，把队友能量推入高蓄势区轰出超额过载大招！',
    rewardShards: 50,
  },

  pz_28_mirror_dual_resonance_finale: {
    id: 'pz_28_mirror_dual_resonance_finale',
    index: 28,
    title: '镜渊双律',
    subtitle: '3层·绝境镜湖收官终试：蓄势潮涌 + 地脉同调双奇局叠加三镜映与 180 蓄势槽，绝境斩杀青崖墨主',
    tagLabel: '双律镜渊',
    seed: 132828,
    mapId: 'mirror_crossing',
    difficulty: 'abyss_seal',
    baseHp: 6,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_overcharge_tide', 'mut_ideal_resonance'],
    placements: [
      { slotIndex: 1, heroId: 'xuanshu', star: 1, initialEnergy: 135 },
      { slotIndex: 2, heroId: 'chizhu', star: 1, initialEnergy: 135 },
      { slotIndex: 3, heroId: 'jinge', star: 1, initialEnergy: 135 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 145 },
      { slotIndex: 6, heroId: 'chigang', star: 1, initialEnergy: 135 },
      { slotIndex: 7, heroId: 'qingsuo', star: 1, initialEnergy: 145 },
    ],
    starterRunes: ['rune_echo_reservoir', 'rune_overcharge_amp'],
    waves: [
      {
        wave: 1,
        name: '双律墨主',
        groups: [
          { enemyId: 'boss_w30_ink_sovereign', count: 1, startTime: 0.9, interval: 1.0, hpScale: 1.25 },
          { enemyId: 'ward_turtle', count: 8, startTime: 0.7, interval: 1.25, hpScale: 10.6 },
          { enemyId: 'banner_spirit', count: 4, startTime: 1.8, interval: 2.6, hpScale: 10.2 },
          { enemyId: 'stone_brute', count: 7, startTime: 2.4, interval: 1.35, hpScale: 10.8 },
        ],
      },
    ],
    objectiveText: '3层·绝境镜湖双渡叠加「蓄势潮涌 + 地脉同调」双奇局，三步换位点亮全 3 组理想镜映并驾驭 180 蓄势过载打断斩杀青崖墨主',
    tacticalHint: '开局零镜映且凛砚(#6)陷隘口吃地脉错配减伤！备战仅需三步：#4→#1（金戈登高台配对 #8 青梭激活 1↔8 盾镜映）、#3↔#6（凛砚脱险归 #3 泉眼）、#2↔#6（赤烛入北隘配对 #7 赤罡激活 2↔7 焰镜映，璇枢落南隘配对 #3 凛砚激活 3↔6 霜镜映），6 人全享地脉同调与三镜映！战中善用 180 蓄势上限蓄力过载，务必留招打断青崖墨主 0.78 秒「墨潮覆岳」红警，凛砚/青梭起手接璇枢/赤烛/金戈连爆过载绝机！',
    rewardShards: 55,
  },

  pz_29_mirror_chain_detonation: {
    id: 'pz_29_mirror_chain_detonation',
    index: 29,
    title: '蚀爆双渡',
    subtitle: '蚀痕殉爆 × 镜湖双映脉：四步归位双渡桥内圈双镜映，借灼烧与霜缓引爆 16% 真伤 1.35× 碎盾连环殉潮',
    tagLabel: '双渡殉爆',
    seed: 132929,
    mapId: 'mirror_crossing',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_chain_detonation'],
    placements: [
      { slotIndex: 0, heroId: 'chizhu', star: 1, initialEnergy: 90 },
      { slotIndex: 3, heroId: 'shuangzhu', star: 1, initialEnergy: 90 },
      { slotIndex: 4, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_shatter_chill', 'rune_combo_chain'],
    waves: [
      {
        wave: 1,
        name: '双渡殉潮',
        groups: [
          { enemyId: 'elite_warden', count: 3, startTime: 1.0, interval: 3.2, hpScale: 8.2 },
          { enemyId: 'ward_turtle', count: 8, startTime: 0.6, interval: 1.15, hpScale: 10.2 },
          { enemyId: 'banner_spirit', count: 4, startTime: 1.4, interval: 2.3, hpScale: 9.8 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.8, interval: 1.3, hpScale: 10.4 },
          { enemyId: 'ink_runner', count: 16, startTime: 0.9, interval: 0.55, hpScale: 9.2 },
        ],
      },
    ],
    objectiveText: '在镜湖双渡「蚀痕殉爆」下四步归位双渡桥双镜映（2↔7 星 + 3↔6 霜），靠灼烧/霜缓引爆 16% 无视甲 1.35× 碎盾连环殉爆满血破潮',
    tacticalHint: '开局零镜映且四人全错位！备战依序 #1→#2（赤烛入北隘）、#5→#7（青梭入北泉激活 2↔7 星镜映）、#6→#3（凛砚入南泉）、#4→#6（霜烛入南隘激活 3↔6 霜镜映），4 人全占绝配并合围双渡桥！先放凛砚/青梭起手冰封护阵，待急澜敌群聚于双渡桥再接霜烛/赤烛绝机，靠挂满灼烧与霜缓的脆皮殉爆瞬间撕碎玄盾龟群！',
    rewardShards: 55,
  },

  pz_30_mirror_execution_grand_finale: {
    id: 'pz_30_mirror_execution_grand_finale',
    index: 30,
    title: '破壳封山',
    subtitle: '镜湖双渡 · 绝境双朱红终试：破壳斩势 + 蚀痕殉爆 × 镜湖三镜映，灼烧破壳 + 45% 斩杀暴击封山青崖墨主',
    tagLabel: '终章破壳',
    seed: 133030,
    mapId: 'mirror_crossing',
    difficulty: 'abyss_seal',
    baseHp: 6,
    enableMapLeyline: true,
    enableBridgeRapids: true,
    weeklyMutators: ['mut_chain_detonation', 'mut_execution_window'],
    placements: [
      { slotIndex: 1, heroId: 'shuangzhu', star: 1, initialEnergy: 100 },
      { slotIndex: 2, heroId: 'chizhu', star: 1, initialEnergy: 100 },
      { slotIndex: 3, heroId: 'jinge', star: 1, initialEnergy: 100 },
      { slotIndex: 5, heroId: 'linyan', star: 1, initialEnergy: 105 },
      { slotIndex: 6, heroId: 'yexing', star: 1, initialEnergy: 105 },
      { slotIndex: 7, heroId: 'qingsuo', star: 1, initialEnergy: 105 },
    ],
    starterRunes: ['rune_mercy_cut', 'rune_crit_edge'],
    waves: [
      {
        wave: 1,
        name: '破壳墨主',
        groups: [
          { enemyId: 'boss_w30_ink_sovereign', count: 1, startTime: 0.9, interval: 1.0, hpScale: 0.96 },
          { enemyId: 'ward_turtle', count: 8, startTime: 0.7, interval: 1.2, hpScale: 8.6 },
          { enemyId: 'banner_spirit', count: 4, startTime: 1.7, interval: 2.5, hpScale: 8.2 },
          { enemyId: 'stone_brute', count: 7, startTime: 2.2, interval: 1.3, hpScale: 8.8 },
          { enemyId: 'ink_runner', count: 14, startTime: 1.2, interval: 0.6, hpScale: 8.0 },
        ],
      },
    ],
    objectiveText: '镜湖双渡绝境双朱红终试：叠加「蚀痕殉爆 + 破壳斩势」双朱红奇局，三步点亮全 3 组理想镜映，灼烧压穿 70% 护壳后借 45% 斩杀暴击打断斩杀青崖墨主',
    tacticalHint: '开局零镜映且金戈(#4)、赤烛(#3)、凛砚(#6)均错位！备战三步即圆阵：#4→#1（金戈登高台配 #8 青梭激活 1↔8 盾镜映）、#3↔#6（凛砚归南泉）、#2↔#6（赤烛入北隘配 #7 夜星激活 2↔7 星镜映，霜烛落南隘配 #3 凛砚激活 3↔6 霜镜映）！前段靠赤烛/霜烛灼烧无视 70% 减伤压血并引爆杂兵「蚀痕殉爆」清盾，务必留招打断青崖墨主 0.78 秒红警，血线压入 45% 后由斩草除根符 + 破壳斩势高爆一举封山！',
    rewardShards: 65,
  },

  pz_31_crossfire_tempo_relay: {
    id: 'pz_31_crossfire_tempo_relay',
    index: 31,
    title: '连阵交锋',
    subtitle: '连阵交锋 × 孤峰裂甲势：四步归位雪岭中东高台防线，4.5 秒异将破阵绝机接力破盾并打断裂风墨鹏',
    tagLabel: '异将接力',
    seed: 133131,
    mapId: 'star_summit',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    weeklyMutators: ['mut_crossfire_tempo'],
    placements: [
      { slotIndex: 0, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
      { slotIndex: 1, heroId: 'chizhu', star: 1, initialEnergy: 95 },
      { slotIndex: 3, heroId: 'jinge', star: 1, initialEnergy: 95 },
      { slotIndex: 4, heroId: 'xingren', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_combo_chain', 'rune_perfect_echo'],
    waves: [
      {
        wave: 1,
        name: '雪岭交锋',
        groups: [
          { enemyId: 'boss_w15_frostgale', count: 1, startTime: 1.2, interval: 1.0, hpScale: 1.58 },
          { enemyId: 'ward_turtle', count: 6, startTime: 0.7, interval: 1.5, hpScale: 9.2 },
          { enemyId: 'gale_moth', count: 10, startTime: 1.0, interval: 0.9, hpScale: 8.6 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.6, interval: 1.5, hpScale: 9.6 },
          { enemyId: 'ink_runner', count: 14, startTime: 0.8, interval: 0.65, hpScale: 8.8 },
        ],
      },
    ],
    objectiveText: '在望星雪岭「连阵交锋」下四步归位 4/4 绝配防线，全程严禁非绝机断窗，靠 4.5 秒异将破阵绝机接力（+22%伤/返10能/3s+12%攻速）打断斩杀裂风墨鹏',
    tacticalHint: '开局全队 0/4 绝配，且金戈(#4)与星刃(#5)失位深陷隘口，直吃墨劫 -12% 税并失高台地脉！备战四步归位：#4→#3（金戈登高台）、#5→#6（星刃登东岭高台齐享孤峰裂甲势）、#1→#7（青梭归东泉易伤续航）、#2→#5（赤烛入东隘合围）！战中严禁乱按常规大招断窗——由青梭/金戈起手破阵绝机铺开 4.5 秒接力窗，4.5 秒内由另一主力续接破阵绝机（含赤烛 0.25 秒延迟落火）吃满 +22% 伤、+10 返能与全队 +12% 攻速，并留招打断裂风墨鹏红警！',
    rewardShards: 55,
  },

  pz_32_gate_crescendo_ambush: {
    id: 'pz_32_gate_crescendo_ambush',
    index: 32,
    title: '临关伏斩',
    subtitle: '临关绝斩 × 绝境幽涧：四步收缩至近关后段伏击防线，灼烧无视前段减伤破血，≥60% 路程 1.50× 碎盾伏斩焚山炭尊',
    tagLabel: '后段伏斩',
    seed: 133232,
    mapId: 'youjian_ravine',
    difficulty: 'abyss_seal',
    baseHp: 6,
    enableMapLeyline: true,
    weeklyMutators: ['mut_gate_crescendo'],
    placements: [
      { slotIndex: 0, heroId: 'luodun', star: 1, initialEnergy: 95 },
      { slotIndex: 1, heroId: 'jinge', star: 1, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'xuanpan', star: 1, initialEnergy: 95 },
      { slotIndex: 3, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
      { slotIndex: 4, heroId: 'chizhu', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_gate_bastion', 'rune_ink_breaker'],
    waves: [
      {
        wave: 1,
        name: '临关炭尊',
        groups: [
          { enemyId: 'boss_w25_ember_titan', count: 1, startTime: 1.0, interval: 1.0, hpScale: 1.08 },
          { enemyId: 'elite_warden', count: 2, startTime: 1.5, interval: 4.5, hpScale: 8.2 },
          { enemyId: 'ward_turtle', count: 7, startTime: 0.7, interval: 1.35, hpScale: 9.6 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.8, interval: 1.4, hpScale: 9.8 },
          { enemyId: 'ink_runner', count: 14, startTime: 0.9, interval: 0.6, hpScale: 8.8 },
        ],
      },
    ],
    objectiveText: '3层·绝境幽涧回廊「临关绝斩」下四步收缩至后段伏击阵（5/5 绝配），前段灼烧免减伤压血、忍住前段不开大，待敌军过 ≥60% 路程集火破盾并打断斩杀焚山炭尊',
    tacticalHint: '开局全队 0/5 绝配（金戈 #2 更失位深陷隘口吃绝境 -20% 税），且主力挤在前段 <42% 减伤区！备战四步收网：#1→#6（熔壁入后段隘口）、#2→#8（金戈脱险登后段高台）、#3↔#5（玄磐归中泉、赤烛守 #3 隘口用灼烧无视 -20% 减伤压血）、#4→#7（青梭归后泉享幽泉回潮脉）！战中切忌前段空大，务必把大招与碎盾留给 ≥60% 路程近关伏击区（+20% 直伤 × 1.25× 碎盾，合计 1.50× 碎盾），并严密打断焚山炭尊 0.78 秒「炭火夺灵」红警！',
    rewardShards: 65,
  },

  pz_33_v14_spring_shatter: {
    id: 'pz_33_v14_spring_shatter',
    index: 33,
    title: '幽泉碎盾',
    subtitle: 'v14 幽泉回潮脉 × 绝机震波：四步归位 5/5 绝配霜锋阵，先控后破吃满控场直伤 +30% 碎盾与 ≥3 敌震波余震',
    tagLabel: '控场碎盾',
    seed: 133333,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    baseHp: 5,
    enableMapLeyline: true,
    weeklyMutators: ['mut_aftershock_pulse'],
    placements: [
      { slotIndex: 0, heroId: 'hanfeng', star: 1, initialEnergy: 95 },
      { slotIndex: 1, heroId: 'shuangxing', star: 1, initialEnergy: 95 },
      { slotIndex: 2, heroId: 'linyan', star: 1, initialEnergy: 95 },
      { slotIndex: 3, heroId: 'xuanshu', star: 1, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'xingren', star: 2, initialEnergy: 95 },
    ],
    starterRunes: ['rune_debuff_surge', 'rune_ink_breaker'],
    waves: [
      {
        wave: 1,
        name: '幽泉盾潮',
        groups: [
          { enemyId: 'boss_w15_frostgale', count: 1, startTime: 1.0, interval: 1.0, hpScale: 2.33 },
          { enemyId: 'elite_warden', count: 2, startTime: 1.6, interval: 4.5, hpScale: 12.3 },
          { enemyId: 'ward_turtle', count: 7, startTime: 0.7, interval: 1.35, hpScale: 13.8 },
          { enemyId: 'stone_brute', count: 6, startTime: 1.8, interval: 1.4, hpScale: 14.1 },
          { enemyId: 'ink_runner', count: 14, startTime: 0.8, interval: 0.65, hpScale: 12.9 },
        ],
      },
    ],
    objectiveText: '幽涧回廊墨劫「幽泉回潮脉 + 绝机震波」下四步归位 5/5 绝配霜锋阵，先手大招穿盾挂减速/起手印记，吃满 v14 控场直伤 +30% 碎盾与 ≥3 敌震波余震，零漏怪斩杀裂风墨鹏',
    tacticalHint: '开局全队 0/5 绝配，且凛砚(#3)与 2★星刃(#6)失位深陷隘口吃墨劫 -12% 税！备战四步即成 5/5 绝配：#1↔#4（寒锋登中台、璇枢暂入 #1）、#1↔#3（璇枢归中隘、凛砚入前泉）、#2→#5（霜星归中泉）、#6→#8（2★星刃登后段高台）！记住普攻减速会被墨盾阻断——务必先放凛砚/霜星大招穿盾挂控与起手印记（或璇枢穿盾挂缓），再以璇枢/寒锋/星刃破阵绝机命中 ≥3 敌同时引爆 v14 幽泉 +30% 直伤碎盾与 1.5× 震波余震，并留招打断裂风墨鹏红警！',
    rewardShards: 55,
  },

  pz_34_abyss_twin_interrupt: {
    id: 'pz_34_abyss_twin_interrupt',
    index: 34,
    title: '双王留断',
    subtitle: '望星雪岭 3层·绝境双王终试：四步归位 5/5 绝配雪岭防线，留招分断枯莲法相与焚山炭尊红警并借免冲连招斩双王',
    tagLabel: '双王留断',
    seed: 133434,
    mapId: 'star_summit',
    difficulty: 'abyss_seal',
    baseHp: 5,
    enableMapLeyline: true,
    placements: [
      { slotIndex: 2, heroId: 'chizhu', star: 1, initialEnergy: 95 },
      { slotIndex: 3, heroId: 'jinge', star: 1, initialEnergy: 95 },
      { slotIndex: 4, heroId: 'xingren', star: 2, initialEnergy: 95 },
      { slotIndex: 5, heroId: 'qingsuo', star: 1, initialEnergy: 95 },
      { slotIndex: 7, heroId: 'linyan', star: 1, initialEnergy: 95 },
    ],
    starterRunes: ['rune_interrupt_surge', 'rune_highland_crown'],
    waves: [
      {
        wave: 1,
        name: '雪岭双王',
        groups: [
          { enemyId: 'boss_w20_healer_king', count: 1, startTime: 0.9, interval: 1.0, hpScale: 1.56 },
          { enemyId: 'boss_w25_ember_titan', count: 1, startTime: 4.5, interval: 1.0, hpScale: 1.23 },
          { enemyId: 'ward_turtle', count: 7, startTime: 0.7, interval: 1.25, hpScale: 16.88 },
          { enemyId: 'gale_moth', count: 16, startTime: 0.7, interval: 0.65, hpScale: 16.88 },
          { enemyId: 'ink_runner', count: 16, startTime: 1.0, interval: 0.55, hpScale: 15.63 },
        ],
      },
    ],
    objectiveText: '3层·绝境望星雪岭「孤峰裂甲势」双王压境终试：四步归位 5/5 绝配雪岭阵，时刻保留至少 1 枚断技大招分断枯莲法相（群疗）与焚山炭尊（夺灵）红警，靠「断势回澜符 + 免冲连招」零漏怪斩杀双王',
    tacticalHint: '开局全队 0/5 绝配，2★星刃(#5)与金戈(#4)双双深陷隘口直吃绝境 -20% 错配税并丢失孤峰裂甲势！备战四步归位：#3↔#5（赤烛入东隘、2★星刃登中岭高台）、#6→#2（青梭归西泉）、#4→#6（金戈登东岭高台）、#8→#7（凛砚归东泉）！战中严禁把最后一枚大招倾泻在杂兵上——双王在场时务必留 1 招防 0.78 秒红警，每成功断招即通过「断势回澜符」全队 +15 能并挂 25% 易伤，顺势以「起手→星刃/赤烛免冲连招」击溃双王！',
    rewardShards: 65,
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
  'pz_09_charge_breaker',
  'pz_10_banner_snipe',
  'pz_11_moxiao_crescendo',
  'pz_12_dual_spirits_finale',
  'pz_13_mirror_crossing_link',
  'pz_14_tri_balance_bastion',
  'pz_15_highland_pierce_siege',
  'pz_16_mirror_twin_boss_finale',
  'pz_17_xuanshu_spring_echo',
  'pz_18_vortex_aftershock',
  'pz_19_bastion_fervor_hold',
  'pz_20_xuanshu_abyss_finale',
  'pz_21_interrupt_surge_twin',
  'pz_22_mirror_harmony_tri',
  'pz_23_pierce_afterburn_shatter',
  'pz_24_echo_reservoir_crescendo',
  'pz_25_overcharge_tide_spring',
  'pz_26_mirror_ideal_rescue',
  'pz_27_mirror_overcharge_twin',
  'pz_28_mirror_dual_resonance_finale',
  'pz_29_mirror_chain_detonation',
  'pz_30_mirror_execution_grand_finale',
  'pz_31_crossfire_tempo_relay',
  'pz_32_gate_crescendo_ambush',
  'pz_33_v14_spring_shatter',
  'pz_34_abyss_twin_interrupt',
];

export function isValidPuzzleId(val: unknown): val is PuzzleTrialId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(PUZZLE_TRIAL_DEFS, val);
}

export function getPuzzleDef(id: PuzzleTrialId | undefined): PuzzleTrialDef | undefined {
  return isValidPuzzleId(id) ? PUZZLE_TRIAL_DEFS[id] : undefined;
}
