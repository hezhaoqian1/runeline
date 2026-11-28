import { getTerrainBonus } from '../map';
import type { HeroDef, HeroId, TerrainType } from '../types';

export const HERO_DEFS: Readonly<Record<HeroId, HeroDef>> = {
  jinge: {
    id: 'jinge',
    name: '金戈',
    title: '镇关锐卫',
    tags: ['锋', '盾'],
    color: 'gold',
    silhouette: 'halberd',
    range: 235,
    damage: 34,
    attackInterval: 1.05,
    splashRadius: 0,
    projectileSpeed: 620,
    maxEnergy: 100,
    energyPerAttack: 15,
    passiveEnergyPerSec: 3.4,
    passiveName: '镇关',
    passiveDesc: '对有护甲或生命高于70%的目标造成 +35% 伤害',
    ultName: '裂石镇岳',
    ultDesc: '锁定最前方的山魅挥出金锋，造成165点无视护甲范围伤害、击退145并破甲4.5秒',
    ultRadius: 115,
  },
  chizhu: {
    id: 'chizhu',
    name: '赤烛',
    title: '焚符火使',
    tags: ['焰', '星'],
    color: 'vermilion',
    silhouette: 'lantern',
    range: 205,
    damage: 22,
    attackInterval: 1.05,
    splashRadius: 58,
    projectileSpeed: 460,
    maxEnergy: 100,
    energyPerAttack: 13,
    passiveEnergyPerSec: 3.4,
    passiveName: '余烬',
    passiveDesc: '攻击已灼烧的目标时额外回复 6 点能量',
    ultName: '焚径符阵',
    ultDesc: '在敌群最密处布下0.25秒示警火符，引爆造成140点范围伤害并附加24/秒灼烧（4秒）',
    ultRadius: 130,
  },
  linyan: {
    id: 'linyan',
    name: '凛砚',
    title: '玄霜墨师',
    tags: ['霜', '影'],
    color: 'cyan',
    silhouette: 'brush',
    range: 220,
    damage: 19,
    attackInterval: 0.9,
    splashRadius: 0,
    projectileSpeed: 540,
    maxEnergy: 100,
    energyPerAttack: 14,
    passiveEnergyPerSec: 3.5,
    passiveName: '凝墨',
    passiveDesc: '对减速或冰封目标造成 +25% 伤害',
    ultName: '玄冰封途',
    ultDesc: '冻结高威胁敌群1.3秒并造成55点范围伤害，留下3.8秒冰印（60%减速与+30%易伤）',
    ultRadius: 135,
  },
};

export const STARTER_HERO_IDS: readonly HeroId[] = ['jinge', 'chizhu', 'linyan'];

export function getHeroEffectiveRange(heroId: HeroId, terrain: TerrainType): number {
  return HERO_DEFS[heroId].range * getTerrainBonus(terrain).rangeMult;
}
