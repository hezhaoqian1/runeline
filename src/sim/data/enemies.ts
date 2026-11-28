import type { EnemyDef, EnemyId } from '../types';

export const ENEMY_DEFS: Readonly<Record<EnemyId, EnemyDef>> = {
  ink_runner: {
    id: 'ink_runner',
    name: '墨行魅',
    maxHp: 56,
    speed: 92,
    armor: 0,
    leakDamage: 1,
    radius: 11,
  },
  stone_brute: {
    id: 'stone_brute',
    name: '石甲魅',
    maxHp: 250,
    speed: 46,
    armor: 48,
    leakDamage: 3,
    radius: 17,
  },
};
