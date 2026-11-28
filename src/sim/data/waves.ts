import type { WaveDef, WaveSetId } from '../types';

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
      { enemyId: 'stone_brute', count: 6, startTime: 8.8, interval: 0.95, hpScale: 3.6 },
      { enemyId: 'ink_runner', count: 22, startTime: 10.0, interval: 0.18, hpScale: 3.25 },
      { enemyId: 'stone_brute', count: 6, startTime: 18.0, interval: 0.9, hpScale: 3.85 },
      { enemyId: 'ink_runner', count: 20, startTime: 19.8, interval: 0.18, hpScale: 3.35 },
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

export function getWaveSet(waveSet: WaveSetId = 'm0'): readonly WaveDef[] {
  return waveSet === 'm1_trial' ? M1_TRIAL_WAVES : M0_WAVES;
}
