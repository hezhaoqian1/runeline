import type { WaveDef } from '../types';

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
