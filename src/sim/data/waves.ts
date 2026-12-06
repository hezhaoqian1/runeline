import type { EnemyId, WaveDef, WaveSetId } from '../types';
import { ENEMY_DEFS } from './enemies';

export const M0_WAVES: readonly WaveDef[] = [
  {
    wave: 1,
    name: '山径初墨',
    groups: [
      { enemyId: 'ink_runner', count: 6, startTime: 0, interval: 1.15, hpScale: 1.0 },
      { enemyId: 'stone_brute', count: 1, startTime: 7.5, interval: 2.0, hpScale: 1.0 },
      { enemyId: 'ink_runner', count: 7, startTime: 10.5, interval: 0.85, hpScale: 1.0 },
      { enemyId: 'stone_brute', count: 2, startTime: 17.5, interval: 2.2, hpScale: 1.0 },
      { enemyId: 'ink_runner', count: 6, startTime: 22.0, interval: 0.55, hpScale: 1.0 },
    ],
  },
  {
    wave: 2,
    name: '墨潮涌涧',
    groups: [
      { enemyId: 'ink_runner', count: 8, startTime: 0, interval: 0.72, hpScale: 1.08 },
      { enemyId: 'stone_brute', count: 2, startTime: 6.0, interval: 2.1, hpScale: 1.1 },
      { enemyId: 'ink_runner', count: 8, startTime: 11.5, interval: 0.55, hpScale: 1.1 },
      { enemyId: 'stone_brute', count: 3, startTime: 17.0, interval: 1.8, hpScale: 1.15 },
      { enemyId: 'ink_runner', count: 6, startTime: 22.0, interval: 0.5, hpScale: 1.12 },
    ],
  },
  {
    wave: 3,
    name: '石甲压关',
    groups: [
      { enemyId: 'stone_brute', count: 2, startTime: 0, interval: 1.8, hpScale: 1.2 },
      { enemyId: 'ink_runner', count: 10, startTime: 1.5, interval: 0.48, hpScale: 1.2 },
      { enemyId: 'stone_brute', count: 3, startTime: 9.5, interval: 1.6, hpScale: 1.25 },
      { enemyId: 'ink_runner', count: 10, startTime: 12.0, interval: 0.42, hpScale: 1.22 },
      { enemyId: 'stone_brute', count: 3, startTime: 19.5, interval: 1.5, hpScale: 1.28 },
      { enemyId: 'ink_runner', count: 8, startTime: 23.0, interval: 0.38, hpScale: 1.24 },
    ],
  },
  {
    wave: 4,
    name: '骤墨奔崖',
    groups: [
      { enemyId: 'stone_brute', count: 3, startTime: 0, interval: 1.3, hpScale: 1.78 },
      { enemyId: 'ink_runner', count: 14, startTime: 0.8, interval: 0.28, hpScale: 1.72 },
      { enemyId: 'stone_brute', count: 4, startTime: 9.0, interval: 1.15, hpScale: 1.88 },
      { enemyId: 'ink_runner', count: 16, startTime: 10.2, interval: 0.25, hpScale: 1.78 },
      { enemyId: 'stone_brute', count: 4, startTime: 18.5, interval: 1.1, hpScale: 1.95 },
      { enemyId: 'ink_runner', count: 14, startTime: 21.0, interval: 0.24, hpScale: 1.82 },
    ],
  },
  {
    wave: 5,
    name: '青崖总攻',
    groups: [
      { enemyId: 'stone_brute', count: 5, startTime: 0, interval: 1.0, hpScale: 3.35 },
      { enemyId: 'ink_runner', count: 18, startTime: 0.7, interval: 0.2, hpScale: 3.1 },
      { enemyId: 'stone_brute', count: 6, startTime: 8.4, interval: 0.95, hpScale: 3.6 },
      { enemyId: 'ink_runner', count: 22, startTime: 10.0, interval: 0.18, hpScale: 3.25 },
      { enemyId: 'stone_brute', count: 6, startTime: 18.0, interval: 0.9, hpScale: 3.85 },
      { enemyId: 'ink_runner', count: 20, startTime: 19.0, interval: 0.18, hpScale: 3.35 },
    ],
  },
];

/**
 * 10-wave M1 Roguelike Trial calibrated for full draft + 3-choose-1 rewards
 * (6-8 deployed heroes, 2/4 synergies, 2★ merges, and 3-5 mutually-combining runes).
 */
export const M1_TRIAL_WAVES: readonly WaveDef[] = [
  M0_WAVES[0]!,
  M0_WAVES[1]!,
  {
    wave: 3,
    name: '石甲压关',
    groups: [
      { enemyId: 'stone_brute', count: 3, startTime: 0, interval: 1.5, hpScale: 1.45 },
      { enemyId: 'ink_runner', count: 12, startTime: 1.2, interval: 0.42, hpScale: 1.4 },
      { enemyId: 'stone_brute', count: 4, startTime: 9.0, interval: 1.35, hpScale: 1.55 },
      { enemyId: 'ink_runner', count: 14, startTime: 11.0, interval: 0.36, hpScale: 1.45 },
      { enemyId: 'stone_brute', count: 4, startTime: 18.5, interval: 1.25, hpScale: 1.6 },
    ],
  },
  {
    wave: 4,
    name: '骤墨奔崖',
    groups: [
      { enemyId: 'stone_brute', count: 4, startTime: 0, interval: 1.15, hpScale: 2.2 },
      { enemyId: 'ink_runner', count: 16, startTime: 0.8, interval: 0.28, hpScale: 2.1 },
      { enemyId: 'stone_brute', count: 5, startTime: 8.5, interval: 1.05, hpScale: 2.4 },
      { enemyId: 'ink_runner', count: 18, startTime: 10.0, interval: 0.24, hpScale: 2.2 },
      { enemyId: 'stone_brute', count: 5, startTime: 18.0, interval: 0.95, hpScale: 2.55 },
    ],
  },
  {
    wave: 5,
    name: '重甲破隘',
    groups: [
      { enemyId: 'stone_brute', count: 7, startTime: 0, interval: 0.85, hpScale: 4.5 },
      { enemyId: 'ink_runner', count: 22, startTime: 0.5, interval: 0.2, hpScale: 4.1 },
      { enemyId: 'stone_brute', count: 8, startTime: 8.0, interval: 0.8, hpScale: 4.9 },
      { enemyId: 'ink_runner', count: 24, startTime: 9.2, interval: 0.18, hpScale: 4.3 },
      { enemyId: 'stone_brute', count: 8, startTime: 16.5, interval: 0.75, hpScale: 5.2 },
    ],
  },
  {
    wave: 6,
    name: '千墨漫山',
    groups: [
      { enemyId: 'stone_brute', count: 9, startTime: 0, interval: 0.65, hpScale: 10.5 },
      { enemyId: 'ink_runner', count: 28, startTime: 0.3, interval: 0.14, hpScale: 9.2 },
      { enemyId: 'stone_brute', count: 10, startTime: 6.2, interval: 0.6, hpScale: 11.5 },
      { enemyId: 'ink_runner', count: 30, startTime: 7.2, interval: 0.13, hpScale: 9.8 },
      { enemyId: 'stone_brute', count: 10, startTime: 12.6, interval: 0.56, hpScale: 12.4 },
    ],
  },
  {
    wave: 7,
    name: '玄崖合围',
    groups: [
      { enemyId: 'stone_brute', count: 10, startTime: 0, interval: 0.58, hpScale: 18.5 },
      { enemyId: 'ink_runner', count: 30, startTime: 0.3, interval: 0.13, hpScale: 16.0 },
      { enemyId: 'stone_brute', count: 11, startTime: 6.0, interval: 0.54, hpScale: 20.0 },
      { enemyId: 'ink_runner', count: 32, startTime: 7.0, interval: 0.12, hpScale: 17.2 },
      { enemyId: 'stone_brute', count: 11, startTime: 12.0, interval: 0.5, hpScale: 21.8 },
    ],
  },
  {
    wave: 8,
    name: '绝壁狂潮',
    groups: [
      { enemyId: 'stone_brute', count: 11, startTime: 0, interval: 0.52, hpScale: 30.0 },
      { enemyId: 'ink_runner', count: 32, startTime: 0.25, interval: 0.12, hpScale: 26.0 },
      { enemyId: 'stone_brute', count: 12, startTime: 5.6, interval: 0.48, hpScale: 33.0 },
      { enemyId: 'ink_runner', count: 34, startTime: 6.6, interval: 0.11, hpScale: 28.0 },
      { enemyId: 'stone_brute', count: 13, startTime: 11.4, interval: 0.45, hpScale: 36.0 },
    ],
  },
  {
    wave: 9,
    name: '山魅倾巢',
    groups: [
      { enemyId: 'stone_brute', count: 12, startTime: 0, interval: 0.48, hpScale: 46.0 },
      { enemyId: 'ink_runner', count: 34, startTime: 0.25, interval: 0.11, hpScale: 39.5 },
      { enemyId: 'stone_brute', count: 13, startTime: 5.4, interval: 0.44, hpScale: 50.5 },
      { enemyId: 'ink_runner', count: 36, startTime: 6.4, interval: 0.1, hpScale: 42.5 },
      { enemyId: 'stone_brute', count: 14, startTime: 11.0, interval: 0.42, hpScale: 55.0 },
    ],
  },
  {
    wave: 10,
    name: '青崖终战',
    groups: [
      { enemyId: 'stone_brute', count: 13, startTime: 0, interval: 0.44, hpScale: 68.0 },
      { enemyId: 'ink_runner', count: 36, startTime: 0.2, interval: 0.1, hpScale: 58.0 },
      { enemyId: 'stone_brute', count: 14, startTime: 5.2, interval: 0.42, hpScale: 74.0 },
      { enemyId: 'ink_runner', count: 38, startTime: 6.2, interval: 0.1, hpScale: 62.0 },
      { enemyId: 'stone_brute', count: 15, startTime: 10.6, interval: 0.38, hpScale: 80.0 },
    ],
  },
];

const FULL_WAVE_NAMES: readonly string[] = [
  '山径初墨',
  '墨潮涌涧',
  '纸蛾掠崖',
  '隐雾潜行',
  '首领·镇崖石王',
  '玄盾列阵',
  '裂墨翻涌',
  '青莲续脉',
  '招魂鬼幡',
  '首领·幽雾纸姬',
  '爆炭惊雷',
  '风雾夹击',
  '赤纹巡山',
  '莲盾合流',
  '首领·裂风墨鹏',
  '符师群起',
  '裂墨狂潮',
  '炭火连营',
  '玄甲压境',
  '首领·枯莲法相',
  '隐锋袭关',
  '双翼遮天',
  '巡山铁壁',
  '百魅齐驱',
  '首领·焚山炭尊',
  '绝壁黑潮',
  '千符召灾',
  '炭莲焚径',
  '山魅倾巢',
  '终战·青崖墨主',
];

const WAVE20_BASE_HP_SCALE = 0.92 * Math.pow(1.171, 19);
const LATE_WAVE_HP_GROWTH = 1.142;

function computeFullWaveHpScale(w: number): number {
  if (w <= 20) {
    return Number((0.92 * Math.pow(1.171, w - 1)).toFixed(2));
  }
  return Number((WAVE20_BASE_HP_SCALE * Math.pow(LATE_WAVE_HP_GROWTH, w - 20)).toFixed(2));
}

function computeLateWaveSpeedScale(w: number): number | undefined {
  if (w <= 20) return undefined;
  return Number(Math.min(1.5, 1 + (w - 20) * 0.05).toFixed(2));
}

function computeLateBossSpeedScale(w: number): number | undefined {
  if (w <= 20) return undefined;
  return Number(Math.min(1.06, 1 + (w - 20) * 0.006).toFixed(2));
}

function buildFull30Waves(): readonly WaveDef[] {
  const waves: WaveDef[] = [];
  for (let w = 1; w <= 30; w++) {
    const name = FULL_WAVE_NAMES[w - 1] ?? `第${w}波`;
    // Smooth exponential HP curve calibrated for 30-wave roguelike scaling:
    // Waves 1..20 follow 1.171x/wave; Waves 21..30 trade raw HP sponge bloat (1.142x) for brisk march speed & tighter bursts
    const hp = computeFullWaveHpScale(w);
    const speedScale = computeLateWaveSpeedScale(w);
    const bossSpeedScale = computeLateBossSpeedScale(w);
    const speedOpt = speedScale !== undefined ? { speedScale } : {};
    const bossSpeedOpt = bossSpeedScale !== undefined ? { speedScale: bossSpeedScale } : {};
    const groups: {
      enemyId: EnemyId;
      count: number;
      startTime: number;
      interval: number;
      hpScale: number;
      speedScale?: number;
    }[] = [];

    if (w === 1) {
      groups.push(
        { enemyId: 'ink_runner', count: 6, startTime: 0, interval: 1.05, hpScale: 1.0 },
        { enemyId: 'stone_brute', count: 1, startTime: 6.5, interval: 2.0, hpScale: 1.0 },
        { enemyId: 'ink_runner', count: 7, startTime: 9.5, interval: 0.78, hpScale: 1.0 },
      );
    } else if (w === 2) {
      groups.push(
        { enemyId: 'ink_runner', count: 8, startTime: 0, interval: 0.7, hpScale: 1.08 },
        { enemyId: 'stone_brute', count: 2, startTime: 5.5, interval: 2.0, hpScale: 1.1 },
        { enemyId: 'ink_runner', count: 8, startTime: 10.5, interval: 0.55, hpScale: 1.1 },
      );
    } else if (w === 3) {
      // Introduces flying 风纸蛾
      groups.push(
        { enemyId: 'gale_moth', count: 6, startTime: 0, interval: 0.85, hpScale: hp },
        { enemyId: 'stone_brute', count: 2, startTime: 4.5, interval: 1.7, hpScale: hp },
        { enemyId: 'ink_runner', count: 10, startTime: 7.5, interval: 0.45, hpScale: hp },
        { enemyId: 'gale_moth', count: 5, startTime: 12.0, interval: 0.7, hpScale: hp },
      );
    } else if (w === 4) {
      // Introduces stealth 隐雾魅
      groups.push(
        { enemyId: 'mist_shade', count: 5, startTime: 0, interval: 1.0, hpScale: hp },
        { enemyId: 'stone_brute', count: 3, startTime: 4.5, interval: 1.5, hpScale: hp },
        { enemyId: 'ink_runner', count: 12, startTime: 7.0, interval: 0.38, hpScale: hp },
        { enemyId: 'mist_shade', count: 5, startTime: 11.5, interval: 0.85, hpScale: hp },
      );
    } else if (w === 5) {
      // Boss 1: 镇崖石王
      groups.push(
        { enemyId: 'ink_runner', count: 10, startTime: 0, interval: 0.4, hpScale: hp },
        { enemyId: 'boss_w5_rocklord', count: 1, startTime: 3.0, interval: 1.0, hpScale: 1.0 },
        { enemyId: 'stone_brute', count: 3, startTime: 5.5, interval: 1.5, hpScale: hp },
        { enemyId: 'gale_moth', count: 6, startTime: 9.0, interval: 0.65, hpScale: hp },
      );
    } else if (w === 10) {
      // Boss 2: 幽雾纸姬
      groups.push(
        { enemyId: 'mist_shade', count: 7, startTime: 0, interval: 0.65, hpScale: hp },
        { enemyId: 'boss_w10_mistqueen', count: 1, startTime: 2.5, interval: 1.0, hpScale: 1.25 },
        { enemyId: 'ward_turtle', count: 5, startTime: 5.0, interval: 1.1, hpScale: hp },
        { enemyId: 'lotus_mender', count: 3, startTime: 7.5, interval: 1.4, hpScale: hp },
        { enemyId: 'ink_slime', count: 5, startTime: 10.0, interval: 0.9, hpScale: hp },
      );
    } else if (w === 15) {
      // Boss 3: 裂风墨鹏
      groups.push(
        { enemyId: 'gale_moth', count: 12, startTime: 0, interval: 0.38, hpScale: hp },
        { enemyId: 'boss_w15_frostgale', count: 1, startTime: 2.5, interval: 1.0, hpScale: 1.65 },
        { enemyId: 'ember_mite', count: 8, startTime: 4.5, interval: 0.55, hpScale: hp },
        { enemyId: 'elite_warden', count: 3, startTime: 7.0, interval: 1.6, hpScale: hp },
        { enemyId: 'scroll_summoner', count: 4, startTime: 9.5, interval: 1.2, hpScale: hp },
      );
    } else if (w === 20) {
      // Boss 4: 枯莲法相
      groups.push(
        { enemyId: 'ward_turtle', count: 8, startTime: 0, interval: 0.65, hpScale: hp },
        { enemyId: 'lotus_mender', count: 5, startTime: 1.5, interval: 0.95, hpScale: hp },
        { enemyId: 'boss_w20_healer_king', count: 1, startTime: 3.0, interval: 1.0, hpScale: 2.25 },
        { enemyId: 'elite_warden', count: 5, startTime: 6.0, interval: 1.15, hpScale: hp },
        { enemyId: 'ink_slime', count: 8, startTime: 9.0, interval: 0.6, hpScale: hp },
      );
    } else if (w === 25) {
      // Boss 5: 焚山炭尊
      groups.push(
        { enemyId: 'ember_mite', count: 12, startTime: 0, interval: 0.32, hpScale: hp, ...speedOpt },
        { enemyId: 'mist_shade', count: 10, startTime: 1.0, interval: 0.38, hpScale: hp, ...speedOpt },
        { enemyId: 'boss_w25_ember_titan', count: 1, startTime: 2.2, interval: 1.0, hpScale: 3.15, ...bossSpeedOpt },
        { enemyId: 'elite_warden', count: 3, startTime: 4.2, interval: 0.85, hpScale: Number((hp * 0.74).toFixed(2)), ...speedOpt },
        { enemyId: 'scroll_summoner', count: 4, startTime: 6.5, interval: 0.8, hpScale: hp, ...speedOpt },
      );
    } else if (w === 30) {
      // Final Boss 6: 青崖墨主 (killable centerpiece with modest boss speed instead of a 190k-EHP warden wall + 63px/s sprint boss)
      const w30WardenHp = Number((hp * 0.52).toFixed(2));
      groups.push(
        { enemyId: 'elite_warden', count: 3, startTime: 0, interval: 0.78, hpScale: w30WardenHp, ...speedOpt },
        { enemyId: 'ward_turtle', count: 5, startTime: 0.8, interval: 0.5, hpScale: hp, ...speedOpt },
        { enemyId: 'boss_w30_ink_sovereign', count: 1, startTime: 2.2, interval: 1.0, hpScale: 3.2, ...bossSpeedOpt },
        { enemyId: 'lotus_mender', count: 4, startTime: 3.5, interval: 0.75, hpScale: hp, ...speedOpt },
        { enemyId: 'gale_moth', count: 14, startTime: 4.8, interval: 0.28, hpScale: hp, ...speedOpt },
        { enemyId: 'ember_mite', count: 12, startTime: 6.8, interval: 0.32, hpScale: hp, ...speedOpt },
      );
    } else {
      // Non-boss waves 6..29 progressively blend all 12 regular enemy archetypes
      const isLate = w >= 21;
      const swarmCount = Math.min(28, 8 + Math.floor(w * 0.75));
      const heavyCount = isLate ? Math.min(8, 3 + Math.floor(w * 0.24)) : Math.min(12, 3 + Math.floor(w * 0.32));
      const specCount = isLate ? Math.min(8, 3 + Math.floor(w * 0.2)) : Math.min(10, 3 + Math.floor(w * 0.25));

      const primarySpec: EnemyId =
        w === 6
          ? 'ward_turtle'
          : w === 7
            ? 'ink_slime'
            : w === 8
              ? 'lotus_mender'
              : w === 9
                ? 'scroll_summoner'
                : w === 11
                  ? 'ember_mite'
                  : w === 13
                    ? 'ward_turtle'
                    : (
                        [
                          'ward_turtle',
                          'ink_slime',
                          'lotus_mender',
                          'scroll_summoner',
                          'ember_mite',
                          'mist_shade',
                          'gale_moth',
                        ] as const
                      )[w % 7]!;

      const secondaryPool = [
        'lotus_mender',
        'ember_mite',
        'scroll_summoner',
        'ward_turtle',
        'ink_slime',
      ] as const;
      const lateSecondaryPool = [
        'lotus_mender',
        'ember_mite',
        'scroll_summoner',
        'ward_turtle',
        'ink_slime',
        'banner_spirit',
        'horn_charger',
      ] as const;
      const useLateNewSpirits = w >= 16 && w !== 28;
      let secondarySpec: EnemyId =
        w < 11
          ? w % 2 === 0
            ? 'gale_moth'
            : 'mist_shade'
          : w === 12
            ? 'horn_charger'
            : w === 14
              ? 'banner_spirit'
              : useLateNewSpirits
                ? lateSecondaryPool[(w + 2) % lateSecondaryPool.length]!
                : secondaryPool[(w + 2) % secondaryPool.length]!;
      // Guarantee distinct special archetypes per wave (prevents duplicate healer/splitter stacks)
      if (secondarySpec === primarySpec) {
        const activePool = useLateNewSpirits ? lateSecondaryPool : secondaryPool;
        secondarySpec = activePool[(w + 3) % activePool.length]!;
      }

      const capSpecCount = (id: EnemyId, raw: number): number =>
        id === 'lotus_mender'
          ? Math.min(4, raw)
          : id === 'scroll_summoner'
            ? Math.min(5, raw)
            : id === 'banner_spirit'
              ? Math.min(3, raw)
              : id === 'horn_charger'
                ? Math.min(5, raw)
                : raw;

      const heavyId: EnemyId = w >= 13 && w % 2 === 1 ? 'elite_warden' : 'stone_brute';
      const effectiveHeavyCount =
        heavyId === 'elite_warden'
          ? Math.min(5, 2 + Math.floor((w - 11) * 0.22))
          : heavyCount;
      const heavyHpScale =
        heavyId === 'elite_warden'
          ? Number((hp * (w >= 21 ? 0.74 : 0.85)).toFixed(2))
          : hp;
      const lateIntervalMult = isLate ? 0.8 : 1.0;
      groups.push(
        {
          enemyId: heavyId,
          count: effectiveHeavyCount,
          startTime: 0,
          interval: Number((Math.max(0.48, 1.25 - w * 0.025) * lateIntervalMult).toFixed(2)),
          hpScale: heavyHpScale,
          ...speedOpt,
        },
        {
          enemyId: 'ink_runner',
          count: swarmCount,
          startTime: 0.5,
          interval: Number((Math.max(0.14, 0.42 - w * 0.009) * lateIntervalMult).toFixed(2)),
          hpScale: Number((hp * 0.92).toFixed(2)),
          ...speedOpt,
        },
        {
          enemyId: primarySpec,
          count: capSpecCount(primarySpec, specCount),
          startTime: isLate ? 3.0 : 4.5,
          interval: Number((Math.max(0.45, 0.95 - w * 0.016) * lateIntervalMult).toFixed(2)),
          hpScale: hp,
          ...speedOpt,
        },
        {
          enemyId: secondarySpec,
          count: capSpecCount(secondarySpec, Math.max(3, specCount - 1)),
          startTime: isLate ? 5.5 : 8.5,
          interval: Number((Math.max(0.45, 0.95 - w * 0.015) * lateIntervalMult).toFixed(2)),
          hpScale: hp,
          ...speedOpt,
        },
      );
      if (w >= 14) {
        const useLateTertiary = w >= 17 && w !== 28;
        const tertiaryCandidates: readonly EnemyId[] = useLateTertiary
          ? ['elite_warden', 'mist_shade', 'gale_moth', 'ember_mite', 'horn_charger']
          : ['elite_warden', 'mist_shade', 'gale_moth', 'ember_mite'];
        const startIdx = useLateTertiary ? w % 5 : w % 3;
        let tertiarySpec: EnemyId = tertiaryCandidates[startIdx]!;
        for (let k = 0; k < tertiaryCandidates.length; k++) {
          const cand = tertiaryCandidates[(startIdx + k) % tertiaryCandidates.length]!;
          if (cand !== heavyId && cand !== primarySpec && cand !== secondarySpec) {
            tertiarySpec = cand;
            break;
          }
        }
        const tertiaryCount =
          tertiarySpec === 'elite_warden'
            ? Math.min(3, 1 + Math.floor((w - 14) / 6))
            : tertiarySpec === 'horn_charger'
              ? Math.min(4, 2 + Math.floor((w - 16) / 4))
              : isLate
                ? Math.min(8, 3 + Math.floor((w - 12) * 0.3))
                : Math.min(10, 3 + Math.floor((w - 12) * 0.4));
        const tertiaryHpScale =
          tertiarySpec === 'elite_warden'
            ? Number((hp * 0.76).toFixed(2))
            : Number((hp * 1.06).toFixed(2));
        groups.push({
          enemyId: tertiarySpec,
          count: tertiaryCount,
          startTime: isLate ? 7.5 : 11.5,
          interval: isLate ? 0.42 : 0.55,
          hpScale: tertiaryHpScale,
          ...speedOpt,
        });
      }
    }

    waves.push({ wave: w, name, groups });
  }
  return waves;
}

export const M1_FULL_WAVES: readonly WaveDef[] = buildFull30Waves();

const ENDLESS_WAVE_TITLES = [
  '无尽余潮·余墨',
  '无尽余潮·裂岩',
  '无尽余潮·玄雾',
  '无尽余潮·焚风',
  '无尽余潮·霜绝',
  '无尽余潮·百魅',
] as const;

const ENDLESS_BOSS_CYCLE: readonly EnemyId[] = [
  'boss_w5_rocklord',
  'boss_w10_mistqueen',
  'boss_w15_frostgale',
  'boss_w20_healer_king',
  'boss_w25_ember_titan',
  'boss_w30_ink_sovereign',
];

const ENDLESS_SPEC_POOL: readonly EnemyId[] = [
  'ward_turtle',
  'mist_shade',
  'gale_moth',
  'ink_slime',
  'ember_mite',
  'lotus_mender',
  'scroll_summoner',
  'banner_spirit',
  'horn_charger',
];

const WAVE30_BASE_HP_SCALE = computeFullWaveHpScale(30);
const WAVE30_BOSS_BASE_HP = Math.max(
  ENEMY_DEFS.boss_w30_ink_sovereign.maxHp * 3.8,
  Math.ceil(ENEMY_DEFS.elite_warden.maxHp * WAVE30_BASE_HP_SCALE * 1.2),
);

/**
 * Deterministic procedural wave generator for post-30 Endless Mode (Waves 31+).
 * Continues smoothly from Wave 30 HP scaling (+13.5%/wave) with rotating normalized Bosses every 5 waves
 * and staggered Twin-Boss Sovereign waves ("无尽双王") every 10 waves starting at Wave 50.
 */
export function generateEndlessWave(wave: number): WaveDef {
  const safeWave = Math.max(31, Math.floor(wave));
  const extra = Math.min(120, safeWave - 30);
  const growth = Math.pow(1.135, extra);
  const hp = Number((WAVE30_BASE_HP_SCALE * growth).toFixed(2));
  const eliteHp = Number((hp * 0.8).toFixed(2));
  const specHp = Number((hp * 0.92).toFixed(2));
  const endlessSpeed = Number(Math.min(1.62, 1.46 + extra * 0.008).toFixed(2));
  const endlessBossSpeed = Number(Math.min(1.22, 1.06 + extra * 0.006).toFixed(2));
  const groups: {
    enemyId: EnemyId;
    count: number;
    startTime: number;
    interval: number;
    hpScale: number;
    speedScale?: number;
  }[] = [];

  if (safeWave % 5 === 0) {
    const bossIdx = (Math.floor(safeWave / 5) - 7) % ENDLESS_BOSS_CYCLE.length;
    const normIdx = (bossIdx + ENDLESS_BOSS_CYCLE.length) % ENDLESS_BOSS_CYCLE.length;
    const bossId = ENDLESS_BOSS_CYCLE[normIdx]!;
    const bossDef = ENEMY_DEFS[bossId];
    const isTwinBoss = safeWave >= 50 && safeWave % 10 === 0;
    const primaryScaleFactor = isTwinBoss ? 0.76 : 1.0;
    const bossHpScale = Number(
      ((WAVE30_BOSS_BASE_HP * growth * primaryScaleFactor) / bossDef.maxHp).toFixed(2),
    );
    const subBossId = isTwinBoss
      ? ENDLESS_BOSS_CYCLE[(normIdx + 2) % ENDLESS_BOSS_CYCLE.length]!
      : null;
    const subBossDef = subBossId ? ENEMY_DEFS[subBossId] : null;
    const escortA = ENDLESS_SPEC_POOL[safeWave % ENDLESS_SPEC_POOL.length]!;
    const escortB = ENDLESS_SPEC_POOL[(safeWave + 3) % ENDLESS_SPEC_POOL.length]!;
    const capBossSpec = (id: EnemyId, raw: number): number =>
      id === 'lotus_mender'
        ? Math.min(4, raw)
        : id === 'scroll_summoner'
          ? Math.min(5, raw)
          : id === 'banner_spirit'
            ? Math.min(3, raw)
            : id === 'horn_charger'
              ? Math.min(5, raw)
              : raw;

    groups.push(
      {
        enemyId: 'elite_warden',
        count: Math.min(9, 3 + Math.floor(extra / 4)),
        startTime: 0,
        interval: 0.8,
        hpScale: eliteHp,
        speedScale: endlessSpeed,
      },
      {
        enemyId: bossId,
        count: 1,
        startTime: isTwinBoss ? 2.0 : 2.5,
        interval: 1.0,
        hpScale: bossHpScale,
        speedScale: endlessBossSpeed,
      },
    );
    if (isTwinBoss && subBossId && subBossDef) {
      const subBossHpScale = Number(
        ((WAVE30_BOSS_BASE_HP * growth * 0.46) / subBossDef.maxHp).toFixed(2),
      );
      groups.push({
        enemyId: subBossId,
        count: 1,
        startTime: 8.5,
        interval: 1.0,
        hpScale: subBossHpScale,
        speedScale: Number((endlessBossSpeed * 0.96).toFixed(2)),
      });
    }
    groups.push(
      {
        enemyId: escortA,
        count: capBossSpec(escortA, Math.min(isTwinBoss ? 8 : 9, 5 + Math.floor(extra / 5))),
        startTime: 4.0,
        interval: 0.5,
        hpScale: specHp,
        speedScale: endlessSpeed,
      },
      {
        enemyId: escortB,
        count: capBossSpec(escortB, Math.min(isTwinBoss ? 7 : 8, 4 + Math.floor(extra / 5))),
        startTime: 7.5,
        interval: 0.52,
        hpScale: specHp,
        speedScale: endlessSpeed,
      },
      {
        enemyId: 'ink_runner',
        count: Math.min(isTwinBoss ? 22 : 26, 16 + Math.floor(extra / 3)),
        startTime: 9.5,
        interval: 0.18,
        hpScale: Number((hp * 0.86).toFixed(2)),
        speedScale: endlessSpeed,
      },
    );
    return {
      wave: safeWave,
      name:
        isTwinBoss && subBossDef
          ? `无尽双王·${bossDef.name}×${subBossDef.name}`
          : `无尽首领·${bossDef.name}`,
      groups,
    };
  }

  const specA = ENDLESS_SPEC_POOL[safeWave % ENDLESS_SPEC_POOL.length]!;
  const specB = ENDLESS_SPEC_POOL[(safeWave + 2) % ENDLESS_SPEC_POOL.length]!;
  const specC = ENDLESS_SPEC_POOL[(safeWave + 4) % ENDLESS_SPEC_POOL.length]!;
  const capSpec = (id: EnemyId, raw: number): number =>
    id === 'lotus_mender'
      ? Math.min(4, raw)
      : id === 'scroll_summoner'
        ? Math.min(5, raw)
        : id === 'banner_spirit'
          ? Math.min(3, raw)
          : id === 'horn_charger'
            ? Math.min(5, raw)
            : raw;

  groups.push(
    {
      enemyId: 'elite_warden',
      count: Math.min(10, 4 + Math.floor(extra / 3)),
      startTime: 0,
      interval: 0.78,
      hpScale: eliteHp,
      speedScale: endlessSpeed,
    },
    {
      enemyId: 'ink_runner',
      count: Math.min(28, 16 + Math.floor(extra / 2)),
      startTime: 0.5,
      interval: 0.2,
      hpScale: Number((hp * 0.86).toFixed(2)),
      speedScale: endlessSpeed,
    },
    {
      enemyId: specA,
      count: capSpec(specA, Math.min(10, 5 + Math.floor(extra / 4))),
      startTime: 4.0,
      interval: 0.52,
      hpScale: specHp,
      speedScale: endlessSpeed,
    },
    {
      enemyId: specB,
      count: capSpec(specB, Math.min(9, 4 + Math.floor(extra / 4))),
      startTime: 7.5,
      interval: 0.54,
      hpScale: specHp,
      speedScale: endlessSpeed,
    },
    {
      enemyId: specC,
      count: capSpec(specC, Math.min(8, 3 + Math.floor(extra / 5))),
      startTime: 10.5,
      interval: 0.56,
      hpScale: Number((hp * 0.96).toFixed(2)),
      speedScale: endlessSpeed,
    },
  );

  const title = ENDLESS_WAVE_TITLES[(safeWave - 31) % ENDLESS_WAVE_TITLES.length]!;
  return { wave: safeWave, name: title, groups };
}

/**
 * Deterministic 400+ simultaneous-enemy stress wave used strictly for 60fps performance verification
 * (marked non-standard in verifyReplay and excluded from meta persistence).
 */
export const STRESS_400_WAVES: readonly WaveDef[] = [
  {
    wave: 1,
    name: '四百墨潮压测',
    groups: [
      { enemyId: 'ink_runner', count: 240, startTime: 0, interval: 0.006, hpScale: 12.0 },
      { enemyId: 'stone_brute', count: 60, startTime: 0.05, interval: 0.025, hpScale: 8.0 },
      { enemyId: 'gale_moth', count: 40, startTime: 0.1, interval: 0.035, hpScale: 10.0 },
      { enemyId: 'mist_shade', count: 40, startTime: 0.15, interval: 0.035, hpScale: 10.0 },
      { enemyId: 'ward_turtle', count: 40, startTime: 0.2, interval: 0.035, hpScale: 8.0 },
    ],
  },
];

export function getWaveSet(waveSet: WaveSetId = 'm0'): readonly WaveDef[] {
  if (waveSet === 'm1_full') return M1_FULL_WAVES;
  if (waveSet === 'm1_trial') return M1_TRIAL_WAVES;
  if (waveSet === 'stress_400') return STRESS_400_WAVES;
  return M0_WAVES;
}

export function getWaveDef(waveSet: WaveSetId, wave: number): WaveDef | undefined {
  const waves = getWaveSet(waveSet);
  if (wave >= 1 && wave <= waves.length) {
    return waves[wave - 1];
  }
  if (waveSet === 'm1_full' && wave > waves.length) {
    return generateEndlessWave(wave);
  }
  return undefined;
}
