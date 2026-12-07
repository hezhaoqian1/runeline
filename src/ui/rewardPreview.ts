import {
  ENDLESS_AFFIX_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  SYNERGY_DEFS,
  WEEKLY_MUTATOR_DEFS,
  generateEndlessWave,
  getDifficultyDef,
  getEndlessCycleRange,
  getHeroTerrainFit,
  getMapDef,
  getMapMirrorPartnerSlot,
  getPuzzleDef,
  getTerrainBonus,
  getWaveDef,
  isValidEndlessAffixId,
  isValidWeeklyMutatorId,
  type DifficultyId,
  type EndlessAffixId,
  type EndlessPactId,
  type HeroId,
  type MapId,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
  type Tag,
  type TerrainType,
  type WaveDef,
  type WeeklyMutatorId,
} from '../sim';
import {
  CHARGE_SHATTER_ULT_HERO_IDS,
  computeEffectiveOverchargeAmpPer10,
  getTriBalanceStatus,
  isSlotIdealResonant,
} from './tacticalFeedback';

export interface RewardImpactPill {
  readonly text: string;
  readonly tone: 'good' | 'neutral' | 'warn';
}

export interface RewardDeltaChip {
  readonly label: string;
  readonly kind: 'activated' | 'progress' | 'note';
}

export interface RewardContextPill {
  readonly text: string;
  readonly tone: 'normal' | 'good' | 'warn' | 'boss';
}

export interface RewardCardMeta {
  readonly badgeText: string;
  readonly badgeKind: 'star' | 'syn' | 'normal';
  readonly isDoubleSynergy: boolean;
  readonly tags: readonly Tag[];
  readonly roleLabel: string;
  readonly ultShort: string;
}

export interface RewardCardDisplay {
  readonly headline: string;
  readonly tierBonusLine: string;
  readonly caveatLine: string;
  readonly fitTag: { readonly label: string; readonly tone: 'spike' | 'good' | 'neutral' | 'warn' };
}

const BURN_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'chizhu',
  'yanzhui',
  'luodun',
  'jinsha',
  'shuangzhu',
  'chiwei',
  'chigang',
]);

const FROST_CONTROL_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'linyan',
  'hanfeng',
  'bingzhang',
  'shuangxing',
  'shuangzhu',
  'xueya',
  'xuanshu',
]);

const KNOCKBACK_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'jinge',
  'luodun',
  'bingzhang',
  'xuanpan',
  'moyu',
]);

const DEBUFF_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'jinge',
  'linyan',
  'jinsha',
  'hanfeng',
  'shuangxing',
  'yingfeng',
  'xuanpan',
  'moyu',
  'yexing',
  'chiwei',
  'qingsuo',
  'moxiao',
]);

const SHIELD_PROVIDER_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'luodun',
  'bingzhang',
  'xuanpan',
  'qingsuo',
  'chigang',
]);

// Heroes whose splash basic attacks continuously spread burn/slow/armor-break/vuln across packs
const SPLASH_STATUS_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'luodun',
  'bingzhang',
  'shuangxing',
  'xuanpan',
  'moyu',
  'shuangzhu',
  'chiwei',
  'xuanshu',
]);

const CONDITIONAL_SETUP_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'yingfeng',
  'chiwei',
  'moxiao',
]);

const SETUP_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'jinge',
  'linyan',
  'jinsha',
  'hanfeng',
  'bingzhang',
  'shuangxing',
  'moyu',
  'yexing',
  'shuangzhu',
  'qingsuo',
  'yingfeng',
  'chiwei',
  'moxiao',
]);

const VANGUARD_SHIELD_ENEMY_IDS: ReadonlySet<string> = new Set([
  'stone_brute',
  'scroll_summoner',
  'lotus_mender',
  'elite_warden',
]);

const VEILED_FIRST_ENEMY_IDS: ReadonlySet<string> = new Set([
  'scroll_summoner',
  'lotus_mender',
  'ember_mite',
]);

const HERO_CARD_SUMMARY: Readonly<Record<HeroId, { readonly role: string; readonly ultShort: string }>> = {
  jinge: { role: '破甲先手', ultShort: '大招「裂石镇岳」· 170无视甲+击退+破甲4.5s（起手）' },
  chizhu: { role: '溅射灼烧', ultShort: '大招「焚径符阵」· 0.25s示警爆燃145+4s强灼烧' },
  linyan: { role: '冰控先手', ultShort: '大招「玄冰封途」· 1.3s群冰+3.8s冰印易伤（起手）' },
  yanzhui: { role: '引爆灼烧', ultShort: '大招「流火贯径」· 125群伤+引爆剩余灼烧' },
  luodun: { role: '击退护阵', ultShort: '大招「赤岩阻道」· 115群伤+击退+灼烧+1点护盾' },
  jinsha: { role: '破隐易伤', ultShort: '大招「焚影纸阵」· 135群伤+灼烧+3.5s易伤25%（起手）' },
  hanfeng: { role: '冰刃破甲', ultShort: '大招「碎冰十斩」· 130群伤(受控+45%)+破甲3.5s（起手）' },
  bingzhang: { role: '强控护盾', ultShort: '大招「寒钟镇岳」· 1.0s群冰+击退+1点护盾（起手）' },
  shuangxing: { role: '控场充能', ultShort: '大招「镜霜回潮」· 1.2s群冰+3.2s冰印+友军回能4（起手）' },
  xingren: { role: '群伤连发', ultShort: '大招「天星箭雨」· 150大范围箭雨，中≥4敌返25能' },
  yingfeng: { role: '破隐单点', ultShort: '大招「追影七绝」· 195无视甲爆发+易伤20%（先手可起手）' },
  xuanpan: { role: '击退充能', ultShort: '大招「磐鼓齐鸣」· 105群伤+击退+友军回能8+1盾' },
  moyu: { role: '破甲易伤', ultShort: '大招「幽炉锁煞」· 95群伤+击退+4.0s易伤破甲阵（起手）' },
  yexing: { role: '暗影易伤', ultShort: '大招「星陨暗潮」· 135群伤+3.5s易伤30%影印（起手）' },
  shuangzhu: { role: '冰火双控', ultShort: '大招「冰火封途」· 110群伤+1.0s群冰+灼烧+3s冰印（起手）' },
  chiwei: { role: '溅射破甲', ultShort: '大招「焚岳横扫」· 140破甲3.5s+灼烧，中≥3敌返20能（先手可起手）' },
  qingsuo: { role: '织盾充能', ultShort: '大招「星盾织幕」· 120群伤+3.2s易伤25%+1盾+友军回能4（起手）' },
  xueya: { role: '对空反隐', ultShort: '大招「霜羽掠影」· 155领跑群伤(对空/隐+30%)+2.5s轻减速' },
  moxiao: { role: '破甲暴击', ultShort: '大招「裂甲断音」· 145无视甲(破甲/易伤+25%)+3.5s破甲（先手可起手）' },
  chigang: { role: '守关双盾', ultShort: '大招「赤鼎焚疆」· 120群伤(已灼烧+25%)+4s灼烧，焚群筑2盾' },
  xuanshu: { role: '霜星收割', ultShort: '大招「璇玑落寒」· 145群伤(受控+35%无视甲/碎盾+0.25)+减速，控群返18+友5能' },
};

const HERO_CONCISE_PASSIVE: Readonly<Record<HeroId, string>> = {
  jinge: '被动：对带甲或≥70%血目标 +35%伤',
  chizhu: '被动：溅射普攻；打灼烧敌额外回 3 能',
  linyan: '被动：可反隐；对减速/冰封目标 +25%伤',
  yanzhui: '被动：普攻附灼烧，对灼烧目标 +25%伤',
  luodun: '被动：宽幅溅射普攻并点燃周围山魅',
  jinsha: '被动：可反隐；对半血下灼烧敌 +35%伤',
  hanfeng: '被动：普攻减速25%，对受控目标无视40%甲',
  bingzhang: '被动：宽幅音波溅射减速30%（1.8s）',
  shuangxing: '被动：溅射普攻减速25%',
  xingren: '被动：超远射程；每第3箭 +45%无视甲星伤',
  yingfeng: '被动：可反隐；自带25%暴击且对低血增伤',
  xuanpan: '被动：溅射鼓浪削甲30%（1.5s）',
  moyu: '被动：可反隐；溅射普攻附15%易伤（2.5s）',
  yexing: '被动：可反隐；溅射命中多敌额外回 1.5 能',
  shuangzhu: '被动：普攻兼施灼烧+减速，双状态目标 +40%伤',
  chiwei: '被动：火戟溅射附灼烧，对带甲敌 +20%伤',
  qingsuo: '被动：持盾时普攻 +1.8 能并对墨盾敌 +25%伤',
  xueya: '被动：可反隐；对空/受控 +30%伤，对空附20%减速',
  moxiao: '被动：可反隐；普攻穿甲30%，打破防敌+20%暴击',
  chigang: '被动：普攻附灼烧；对近阵眼(≥55%)敌 +35%伤',
  xuanshu: '被动：溅射减速；受控/带盾敌+28%伤穿35%甲',
};

const CONCISE_SYNERGY_TIER_BONUS: Readonly<Record<Tag, Readonly<Record<2 | 4 | 6, string>>>> = {
  焰: {
    2: '焰(2) 余火：灼烧伤害 +35%',
    4: '焰(4) 爆燃：灼烧直击+5% · 阵亡14%引爆传染',
    6: '焰(6) 焚天：灼烧+110%/无视50%甲 · 直击+12%',
  },
  霜: {
    2: '霜(2) 凝寒：控场时长+14% · 受控+15%伤',
    4: '霜(4) 脆冰：冰封+15%易伤 · 普攻4%定身',
    6: '霜(6) 极冬：霜大招范围+18% · 直击附碎冰伤',
  },
  锋: {
    2: '锋(2) 疾刃：全队攻速+15% · 穿甲+25%',
    4: '锋(4) 连斩：第4击190%真伤 · 顺劈3敌',
    6: '锋(6) 绝锋：攻速+45%/穿甲+50%/暴击+30%',
  },
  盾: {
    2: '盾(2) 磐阵：每波+3盾 · 击退+25%',
    4: '盾(4) 固关：大招回1盾(上限6) · 持盾+5%伤',
    6: '盾(6) 天垣：每波6盾(上限10) · 持盾+15%伤/漏怪减半',
  },
  星: {
    2: '星(2) 引灵：全队回能速度 +18%',
    4: '星(4) 共鸣：非散阵大招为友军回4能',
    6: '星(6) 周天：回能+25% · 绝机+35% · ≥4敌返18%能',
  },
  影: {
    2: '影(2) 洞微：全队反隐 · 半血以下+20%伤',
    4: '影(4) 追魂：全队暴击+20% · 击杀回5能',
    6: '影(6) 断魄：全队暴击+40%(1.85×) · ≤18%斩杀 · 首领≤30%斩伤+30%',
  },
};

function formatConciseSynergyTierBonus(tag: Tag, tier: 2 | 4 | 6): string {
  return CONCISE_SYNERGY_TIER_BONUS[tag][tier];
}

function formatHeroNameList(heroIds: readonly HeroId[]): string {
  if (heroIds.length === 0) return '';
  const uniqueNames: string[] = [];
  for (let i = 0; i < heroIds.length; i++) {
    const name = HERO_DEFS[heroIds[i]!].name;
    if (!uniqueNames.includes(name)) uniqueNames.push(name);
  }
  if (uniqueNames.length <= 3) return `（${uniqueNames.join('、')}）`;
  return `（${uniqueNames.slice(0, 2).join('、')}等${uniqueNames.length}人）`;
}

function getRuneCategoryLabel(runeId: RuneId): string {
  const def = RUNE_DEFS[runeId];
  const eff = def.effects;
  if (eff.bonusTag) return '羁绊纹章';
  if (
    runeId === 'rune_tri_terrain' ||
    eff.highlandDamageBonus ||
    eff.highlandExtraRange ||
    eff.chokeExtraAoe ||
    eff.springExtraEnergy
  ) {
    return '地形强化';
  }
  if (
    eff.ultTriHitRefundRatio ||
    eff.perfectUltExtraMult ||
    eff.overchargeAmpPer10 ||
    eff.perfectUltAllyEnergy ||
    eff.perfectUltShield ||
    eff.waveStartEnergy ||
    eff.ultDamageMult ||
    eff.vsUltSetupDamageMult ||
    eff.perfectUltEchoBuffSec ||
    eff.bossInterruptTeamEnergy ||
    eff.killEnergyBonus
  ) {
    return '大招连携';
  }
  if (
    eff.vsFlyingDamageMult ||
    eff.vsStealthDamageMult ||
    eff.shieldDamageBonus ||
    eff.vsDebuffedDamageMult ||
    eff.vsBossEliteDamageMult ||
    eff.singleCritArmorPen ||
    eff.vsArmoredDamageMult
  ) {
    return '战术克制';
  }
  if (eff.shieldedDamageMult) {
    return '战力增幅';
  }
  if (def.category === 'economy' || eff.healBaseHp || eff.grantRerolls || eff.waveStartShield || eff.maxGateShield) {
    return '续航经济';
  }
  return '战力增幅';
}

function getUpcomingWaveDef(snapshot: SimSnapshot): WaveDef | undefined {
  if (snapshot.puzzleId) {
    return getPuzzleDef(snapshot.puzzleId)?.waves[snapshot.wave - 1];
  }
  if (snapshot.endlessMode && snapshot.wave > snapshot.totalWaves) {
    return generateEndlessWave(snapshot.wave);
  }
  const waveSetId =
    snapshot.totalWaves > 10
      ? 'm1_full'
      : snapshot.totalWaves > 5
        ? 'm1_trial'
        : snapshot.totalWaves === 1
          ? 'stress_400'
          : 'm0';
  return getWaveDef(waveSetId, snapshot.wave);
}

interface UpcomingWaveThreats {
  readonly hasBoss: boolean;
  readonly hasElite: boolean;
  readonly hasFlying: boolean;
  readonly hasStealth: boolean;
  readonly hasShield: boolean;
  readonly hasHeavyArmor: boolean;
  readonly hasCharger: boolean;
  readonly hasBanner: boolean;
}

function analyzeUpcomingWaveThreats(snapshot: SimSnapshot): UpcomingWaveThreats {
  const nextWave = getUpcomingWaveDef(snapshot);
  const diffDef = getDifficultyDef(snapshot.difficulty);
  let hasBoss = false;
  let hasElite = false;
  let hasFlying = false;
  let hasStealth = false;
  let hasShield = false;
  let hasHeavyArmor = false;
  let hasCharger = false;
  let hasBanner = false;
  let hasVeiledCandidate = false;
  let hasVanguardShieldCandidate = false;

  if (nextWave) {
    for (let i = 0; i < nextWave.groups.length; i++) {
      const g = nextWave.groups[i]!;
      const d = ENEMY_DEFS[g.enemyId];
      if (d.isBoss) hasBoss = true;
      if (d.isElite) hasElite = true;
      if (d.isFlying) hasFlying = true;
      if (d.isStealth) hasStealth = true;
      if ((d.shieldRatio ?? 0) > 0 || (d.bannerShieldRatio ?? 0) > 0) hasShield = true;
      if (d.armor >= 40 || d.isBoss || g.enemyId === 'elite_warden') hasHeavyArmor = true;
      if (g.enemyId === 'horn_charger') hasCharger = true;
      if (g.enemyId === 'banner_spirit') hasBanner = true;
      if (d.isElite || VEILED_FIRST_ENEMY_IDS.has(g.enemyId)) hasVeiledCandidate = true;
      if (d.isBoss || d.isElite || VANGUARD_SHIELD_ENEMY_IDS.has(g.enemyId)) {
        hasVanguardShieldCandidate = true;
      }
    }
  }

  if (
    (diffDef.veiledStealthSec > 0 && hasVeiledCandidate) ||
    (diffDef.bossSkillVeilSec > 0 && hasBoss) ||
    (snapshot.endlessMode && snapshot.endlessAffixes.includes('shroud_mist'))
  ) {
    hasStealth = true;
  }

  const endlessBannerVanguard =
    snapshot.endlessMode && snapshot.endlessAffixes.includes('banner_vanguard');
  const mirrorBridgeShield =
    snapshot.mapId === 'mirror_crossing' &&
    (snapshot.puzzleId === undefined || getPuzzleDef(snapshot.puzzleId)?.enableBridgeRapids === true);
  if (
    (diffDef.vanguardShieldRatio > 0 && hasVanguardShieldCandidate) ||
    snapshot.weeklyMutators.includes('mut_iron_vanguard') ||
    snapshot.weeklyMutators.includes('mut_aftershock_pulse') ||
    mirrorBridgeShield ||
    (hasBoss && snapshot.weeklyMutators.includes('mut_overclock_boss')) ||
    snapshot.endlessAffixes.includes('shield_tide') ||
    endlessBannerVanguard
  ) {
    hasShield = true;
  }
  if (endlessBannerVanguard) {
    hasBanner = true;
    hasCharger = true;
  }

  return {
    hasBoss,
    hasElite,
    hasFlying,
    hasStealth,
    hasShield,
    hasHeavyArmor,
    hasCharger,
    hasBanner,
  };
}

function computeTeamAttackSpeedMult(snapshot: SimSnapshot, extraRuneAtkSpd = 0): number {
  let terrainResStacks = 0;
  for (let i = 0; i < snapshot.endlessPacts.length; i++) {
    if (snapshot.endlessPacts[i] === 'pact_terrain_resonance') terrainResStacks += 1;
  }
  const terrainResAtkSpd = terrainResStacks > 0 ? 1 + terrainResStacks * 0.15 : 1;
  const bastionFervorAtkSpd =
    snapshot.weeklyMutators.includes('mut_bastion_fervor') && snapshot.gateShield > 0
      ? 1 + Math.min(8, snapshot.gateShield) * 0.035
      : 1;
  let highSynCount = 0;
  for (let i = 0; i < snapshot.synergies.length; i++) {
    if (snapshot.synergies[i]!.activeTier >= 4) highSynCount += 1;
  }
  const highSynAtkSpd =
    snapshot.runeBonuses.highSynergyAtkSpdBonus > 0 && highSynCount > 0
      ? 1 + Math.min(3, highSynCount) * snapshot.runeBonuses.highSynergyAtkSpdBonus
      : 1;
  return (
    snapshot.synergyBonuses.attackSpeedMult *
    (snapshot.runeBonuses.attackSpeedMult + extraRuneAtkSpd) *
    terrainResAtkSpd *
    bastionFervorAtkSpd *
    highSynAtkSpd
  );
}

function computeTeamArmorPen(snapshot: SimSnapshot, extraPen = 0): number {
  return Math.min(
    1,
    snapshot.synergyBonuses.armorPenetration + snapshot.runeBonuses.armorPenetration + extraPen,
  );
}

function computeTeamCritChanceRaw(snapshot: SimSnapshot, extraCrit = 0): number {
  let emberFrenzyStacks = 0;
  for (let i = 0; i < snapshot.endlessPacts.length; i++) {
    if (snapshot.endlessPacts[i] === 'pact_ember_frenzy') emberFrenzyStacks += 1;
  }
  const bastionFervorCrit =
    snapshot.weeklyMutators.includes('mut_bastion_fervor') && snapshot.gateShield > 0
      ? Math.min(8, snapshot.gateShield) * 0.04
      : 0;
  return (
    snapshot.synergyBonuses.critChance +
    snapshot.runeBonuses.critChance +
    emberFrenzyStacks * 0.14 +
    bastionFervorCrit +
    extraCrit
  );
}

function computeEffectiveUltGateShieldCap(
  snapshot: SimSnapshot,
  extraCap = 0,
  extraDualEcho = 0,
): number {
  let fortifyStacks = 0;
  let dualEchoStacks = extraDualEcho;
  for (let i = 0; i < snapshot.endlessPacts.length; i++) {
    if (snapshot.endlessPacts[i] === 'pact_gate_fortify') fortifyStacks += 1;
    else if (snapshot.endlessPacts[i] === 'pact_dual_echo') dualEchoStacks += 1;
  }
  const triCapBonus = snapshot.triBalanceLeylineActive ? 2 : 0;
  const rawCap =
    Math.max(4, snapshot.synergyBonuses.maxGateShield) +
    snapshot.runeBonuses.maxGateShield +
    fortifyStacks * 4 +
    triCapBonus +
    extraCap;
  const afterEcho = dualEchoStacks > 0 ? Math.max(1, rawCap - dualEchoStacks) : rawCap;
  let scaled = afterEcho;
  if (snapshot.weeklyMutators.includes('mut_iron_vanguard')) {
    scaled *= 2;
  }
  if (snapshot.weeklyMutators.includes('mut_glass_cannon')) {
    scaled = Math.floor(scaled / 2);
  }
  return Math.max(1, scaled);
}

/**
 * Mirrors engine.ts:handleStartWave (2758-2771) exact effective wave-start gate shield,
 * including pact_gate_fortify (+2/stack), mut_iron_vanguard (2x), mut_glass_cannon (floor/2),
 * and pact_dual_echo effective cap clamping.
 */
export function computeEffectiveWaveStartShield(
  snapshot: SimSnapshot,
  extraRawShield = 0,
  extraMaxGateShield = 0,
): number {
  let fortifyStacks = 0;
  let dualEchoStacks = 0;
  for (let i = 0; i < snapshot.endlessPacts.length; i++) {
    if (snapshot.endlessPacts[i] === 'pact_gate_fortify') fortifyStacks += 1;
    else if (snapshot.endlessPacts[i] === 'pact_dual_echo') dualEchoStacks += 1;
  }
  const rawShield =
    snapshot.synergyBonuses.waveStartShield +
    snapshot.runeBonuses.waveStartShield +
    fortifyStacks * 2 +
    extraRawShield;
  if (rawShield <= 0) return 0;
  let scaled = rawShield;
  if (snapshot.weeklyMutators.includes('mut_iron_vanguard')) {
    scaled *= 2;
  }
  if (snapshot.weeklyMutators.includes('mut_glass_cannon')) {
    scaled = Math.floor(scaled / 2);
  }
  if (dualEchoStacks > 0 && scaled > 0) {
    return Math.min(computeEffectiveUltGateShieldCap(snapshot, extraMaxGateShield, 0), scaled);
  }
  return scaled;
}

function computePerfectUltMult(snapshot: SimSnapshot, extraPerfect = 0): number {
  let overdriveStacks = 0;
  for (let i = 0; i < snapshot.endlessPacts.length; i++) {
    if (snapshot.endlessPacts[i] === 'pact_overdrive_ult') overdriveStacks += 1;
  }
  const diffBonus = getDifficultyDef(snapshot.difficulty).perfectUltBonusMult;
  const fluxBonus = snapshot.endlessAffixes.includes('resonance_flux') ? 0.25 : 0;
  const baseMult =
    1.5 +
    snapshot.runeBonuses.perfectUltExtraMult +
    overdriveStacks * 0.35 +
    diffBonus +
    fluxBonus +
    extraPerfect;
  return snapshot.weeklyMutators.includes('mut_resonance_surge') ? baseMult * 1.3 : baseMult;
}

export interface DraftCandidateFitCue {
  readonly label: string;
  readonly tone: 'good' | 'warn' | 'mirror';
}

export interface DraftCandidateContext {
  readonly difficulty?: DifficultyId;
  readonly weeklyMutators?: readonly WeeklyMutatorId[];
}

export interface DraftCandidatePreview {
  readonly recTerrain: TerrainType;
  readonly recTerrainLabel: string;
  readonly mapTerrainSlots: number;
  readonly remainingTerrainSlots: number;
  readonly role: string;
  readonly ultShort: string;
  readonly concisePassive: string;
  readonly activatesTags: readonly Tag[];
  readonly isDoubleSynergy: boolean;
  readonly synergyPillText: string;
  readonly fitCue: DraftCandidateFitCue | null;
}

export function getHeroConciseSummary(heroId: HeroId): {
  readonly role: string;
  readonly ultShort: string;
  readonly concisePassive: string;
} {
  const s = HERO_CARD_SUMMARY[heroId];
  return {
    role: s.role,
    ultShort: s.ultShort,
    concisePassive: HERO_CONCISE_PASSIVE[heroId],
  };
}

export function recommendedTerrainType(heroId: HeroId): TerrainType {
  const terrains: readonly TerrainType[] = ['highland', 'choke', 'spring'];
  for (const t of terrains) {
    if (getHeroTerrainFit(heroId, t).fit === 'ideal') {
      return t;
    }
  }
  return 'highland';
}

export function recommendedTerrainLabel(heroId: HeroId): string {
  const terrains: readonly TerrainType[] = ['highland', 'choke', 'spring'];
  for (const t of terrains) {
    if (getHeroTerrainFit(heroId, t).fit === 'ideal') {
      return getTerrainBonus(t).label;
    }
  }
  return '任意';
}

/**
 * Computes 2-second scannable preview metadata for an opening 5-choose-3 draft candidate:
 * exact map terrain slot count + remaining slots for its ideal terrain, verified role/ult/passive,
 * live synergy activation preview, and single highest-signal map/leyline/mutator fit cue.
 */
export function computeDraftCandidatePreview(
  heroId: HeroId,
  pickedIds: readonly HeroId[],
  mapId: MapId,
  context?: DraftCandidateContext,
): DraftCandidatePreview {
  const recTerrain = recommendedTerrainType(heroId);
  const recTerrainLabel = getTerrainBonus(recTerrain).label;
  const mapTerrainSlots = getMapDef(mapId).slots.filter((s) => s.terrain === recTerrain).length;
  const summary = HERO_CARD_SUMMARY[heroId];
  const concisePassive = HERO_CONCISE_PASSIVE[heroId];

  const pickedUnique: HeroId[] = [];
  const seenPicked = new Set<HeroId>();
  for (let i = 0; i < pickedIds.length; i++) {
    const pid = pickedIds[i]!;
    if (seenPicked.has(pid)) continue;
    seenPicked.add(pid);
    pickedUnique.push(pid);
  }
  const isPicked = seenPicked.has(heroId);

  let pickedSameTerrain = 0;
  for (let i = 0; i < pickedUnique.length; i++) {
    if (recommendedTerrainType(pickedUnique[i]!) === recTerrain) {
      pickedSameTerrain += 1;
    }
  }
  const remainingTerrainSlots = Math.max(0, mapTerrainSlots - pickedSameTerrain);

  const activatesTags: Tag[] = [];
  if (!isPicked) {
    const tagCounts = new Map<Tag, number>();
    for (let i = 0; i < pickedUnique.length; i++) {
      for (const tag of HERO_DEFS[pickedUnique[i]!].tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    for (const tag of HERO_DEFS[heroId].tags) {
      if ((tagCounts.get(tag) ?? 0) === 1) {
        activatesTags.push(tag);
      }
    }
  }

  const isDoubleSynergy = activatesTags.length >= 2;
  let synergyPillText = '';
  if (isDoubleSynergy) {
    synergyPillText = `✦ 双启 ${activatesTags.map((t) => `${t}(2)`).join('+')}`;
  } else if (activatesTags.length === 1) {
    const tag = activatesTags[0]!;
    const tier2Label = SYNERGY_DEFS[tag].tiers[0]?.label ?? '';
    synergyPillText = `✦ 启 ${tag}(2)「${tier2Label}」`;
  }

  let fitCue: DraftCandidateFitCue | null = null;
  if (!isPicked) {
    const diffDef = context?.difficulty ? getDifficultyDef(context.difficulty) : null;
    const tier = diffDef?.tier ?? 1;
    const muts = context?.weeklyMutators ?? [];
    const hasIdealResMut = muts.includes('mut_ideal_resonance');
    const hasChokeMasteryMut = muts.includes('mut_choke_mastery');
    const heroDef = HERO_DEFS[heroId];

    if (remainingTerrainSlots <= 0 && (tier >= 2 || hasIdealResMut || hasChokeMasteryMut)) {
      fitCue = { label: '⚠ 绝配位已满', tone: 'warn' };
    } else if (mapId === 'qingya_trail' && tier >= 2 && pickedUnique.length > 0) {
      const pickedTerrains = new Set<TerrainType>();
      for (let i = 0; i < pickedUnique.length; i++) {
        pickedTerrains.add(recommendedTerrainType(pickedUnique[i]!));
      }
      if (!pickedTerrains.has(recTerrain)) {
        fitCue =
          pickedTerrains.size >= 2
            ? { label: '✦ 补齐三才阵', tone: 'good' }
            : { label: `✦ 补三才·${recTerrainLabel}`, tone: 'good' };
      }
    }

    if (!fitCue && mapId === 'mirror_crossing' && pickedUnique.length > 0) {
      const mirrorPartners: HeroId[] = [];
      for (let i = 0; i < pickedUnique.length; i++) {
        const pid = pickedUnique[i]!;
        if (heroDef.tags.some((t) => HERO_DEFS[pid].tags.includes(t))) {
          mirrorPartners.push(pid);
        }
      }
      if (mirrorPartners.length === 1) {
        fitCue = { label: `⇄ 镜映(${HERO_DEFS[mirrorPartners[0]!].name})`, tone: 'mirror' };
      } else if (mirrorPartners.length >= 2) {
        fitCue = { label: `⇄ 镜映(${HERO_DEFS[mirrorPartners[0]!].name}等)`, tone: 'mirror' };
      }
    }

    if (!fitCue && tier >= 2) {
      if (mapId === 'youjian_ravine' && recTerrain === 'spring') {
        fitCue = { label: '✦ 契合幽泉脉', tone: 'good' };
      } else if (mapId === 'star_summit' && recTerrain === 'highland') {
        fitCue = { label: '✦ 契合孤峰高台', tone: 'good' };
      } else if (mapId === 'ink_spiral' && recTerrain === 'choke') {
        fitCue = { label: '✦ 契合墨涡隘口', tone: 'good' };
      }
    }

    if (!fitCue) {
      if (
        muts.includes('mut_bastion_fervor') &&
        (SHIELD_PROVIDER_HERO_IDS.has(heroId) || heroDef.tags.includes('盾'))
      ) {
        fitCue = { label: '✦ 契合玄盾激锋', tone: 'good' };
      } else if (
        muts.includes('mut_overcharge_tide') &&
        (recTerrain === 'spring' || heroDef.tags.includes('星'))
      ) {
        fitCue = { label: '✦ 契合蓄势潮涌', tone: 'good' };
      } else if (muts.includes('mut_resonance_surge') && SETUP_ULT_HERO_IDS.has(heroId)) {
        fitCue = { label: '✦ 起手连携核', tone: 'good' };
      } else if (
        muts.includes('mut_status_amplify') &&
        (BURN_HERO_IDS.has(heroId) || DEBUFF_HERO_IDS.has(heroId))
      ) {
        fitCue = { label: '✦ 契合蚀墨烈痕', tone: 'good' };
      } else if (muts.includes('mut_chain_detonation') && SPLASH_STATUS_HERO_IDS.has(heroId)) {
        fitCue = { label: '✦ 群挂状态殉爆', tone: 'good' };
      } else if (
        muts.includes('mut_execution_window') &&
        (BURN_HERO_IDS.has(heroId) || heroDef.tags.includes('影'))
      ) {
        fitCue = { label: '✦ 破壳/斩势核', tone: 'good' };
      } else if (muts.includes('mut_crossfire_tempo')) {
        if (heroDef.tags.includes('星') || heroId === 'xuanpan' || heroId === 'chiwei') {
          fitCue = { label: '✦ 接力充能核', tone: 'good' };
        } else if (
          SETUP_ULT_HERO_IDS.has(heroId) &&
          !pickedUnique.some((pid) => SETUP_ULT_HERO_IDS.has(pid))
        ) {
          fitCue = { label: '✦ 补起手铺窗', tone: 'good' };
        }
      }
      if (!fitCue && muts.includes('mut_gate_crescendo')) {
        if (heroId === 'chigang') {
          fitCue = { label: '✦ 临关灼烧核', tone: 'good' };
        } else if (BURN_HERO_IDS.has(heroId)) {
          fitCue = { label: '✦ 灼烧免前段税', tone: 'good' };
        } else if (heroId === 'xuanshu' || heroId === 'qingsuo') {
          fitCue = { label: '✦ 后段碎盾核', tone: 'good' };
        }
      }
      if (
        !fitCue &&
        diffDef?.affixes.includes('veiled_raiders') &&
        heroDef.canDetectStealth &&
        !pickedUnique.some((pid) => HERO_DEFS[pid].canDetectStealth)
      ) {
        fitCue = { label: '✦ 反隐破暗雾', tone: 'good' };
      }
    }
  }

  return {
    recTerrain,
    recTerrainLabel,
    mapTerrainSlots,
    remainingTerrainSlots,
    role: summary.role,
    ultShort: summary.ultShort,
    concisePassive,
    activatesTags,
    isDoubleSynergy,
    synergyPillText,
    fitCue,
  };
}

function countTerrains(snapshot: SimSnapshot): { highland: number; choke: number; spring: number } {
  let highland = 0;
  let choke = 0;
  let spring = 0;
  for (let i = 0; i < snapshot.heroes.length; i++) {
    const t = snapshot.heroes[i]!.terrain;
    if (t === 'highland') highland += 1;
    else if (t === 'choke') choke += 1;
    else spring += 1;
  }
  return { highland, choke, spring };
}

function formatEndlessAffixNames(affixes: readonly EndlessAffixId[]): string {
  return affixes
    .filter((id) => isValidEndlessAffixId(id))
    .map((id) => ENDLESS_AFFIX_DEFS[id].name)
    .join(' + ');
}

export function shouldHighlightNextCycleForecast(wave: number): boolean {
  return wave >= 31 && (wave % 5 === 4 || wave % 5 === 0);
}

/**
 * Compact 1-line squad/HP/terrain context bar displayed at the top of the 3-choose-1 modal
 * so the player never has to peek behind the overlay to evaluate terrain/HP/synergy runes.
 */
export function formatRewardContextStrip(snapshot: SimSnapshot): string {
  const { highland, choke, spring } = countTerrains(snapshot);
  const hpText =
    snapshot.gateShield > 0
      ? `阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp} (+${snapshot.gateShield}盾)`
      : `阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp}`;
  const activeSyns = snapshot.synergies
    .filter((s) => s.activeTier > 0)
    .sort((a, b) => b.activeTier - a.activeTier || b.count - a.count)
    .map((s) => `${s.tag}(${s.activeTier})`)
    .join(' ');
  const synText = activeSyns ? `已激活 ${activeSyns}` : '暂未激活羁绊';
  let endlessSuffix = '';
  const activeAffixText = formatEndlessAffixNames(snapshot.endlessAffixes);
  if (snapshot.endlessMode && activeAffixText) {
    const range = getEndlessCycleRange(snapshot.wave);
    endlessSuffix += ` · 天象W${range.startWave}-${range.endWave}：${activeAffixText}`;
    const nextAffixText = formatEndlessAffixNames(snapshot.nextEndlessAffixes);
    if (shouldHighlightNextCycleForecast(snapshot.wave) && nextAffixText) {
      const nextStart = range.endWave + 1;
      endlessSuffix += ` · 下轮W${nextStart}预告：${nextAffixText}`;
    }
  }
  return `${hpText} · 上阵 ${snapshot.heroes.length}/${snapshot.slots.length}（高台${highland}/隘口${choke}/泉眼${spring}）· 备战 ${snapshot.bench.length}/6 · ${synText}${endlessSuffix}`;
}

/**
 * Structured 2-second scannable context pills for the reward modal header,
 * including upcoming Boss / special-trait wave alert so players make informed counter-picks.
 */
export function formatRewardContextPills(
  snapshot: SimSnapshot,
  shardText?: string,
): RewardContextPill[] {
  const { highland, choke, spring } = countTerrains(snapshot);
  const pills: RewardContextPill[] = [];

  const lowHp = snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.6);
  const hpText =
    snapshot.gateShield > 0
      ? `阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp} (+${snapshot.gateShield}盾)`
      : `阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp}`;
  pills.push({ text: hpText, tone: lowHp ? 'warn' : 'normal' });

  const benchPart = snapshot.bench.length > 0 ? ` · 备${snapshot.bench.length}/6` : '';
  pills.push({
    text: `阵位 ${snapshot.heroes.length}/${snapshot.slots.length}（高${highland} 隘${choke} 泉${spring}${benchPart}）`,
    tone: 'normal',
  });

  const activeSyns = snapshot.synergies
    .filter((s) => s.activeTier > 0)
    .sort((a, b) => b.activeTier - a.activeTier || b.count - a.count)
    .map((s) => `${s.tag}(${s.activeTier})`)
    .join(' ');
  pills.push({
    text: activeSyns ? `羁绊 ${activeSyns}` : '暂无激活羁绊',
    tone: activeSyns ? 'good' : 'normal',
  });

  // Next-wave Boss or trait preview pill (huge 2-second decision anchor!)
  const nextWave = getUpcomingWaveDef(snapshot);
  if (nextWave) {
    const threats = analyzeUpcomingWaveThreats(snapshot);
    const bossGroup = nextWave.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss);
    if (bossGroup) {
      const bossName = ENEMY_DEFS[bossGroup.enemyId].name;
      pills.push({ text: `⚠ 下波首领：${bossName}`, tone: 'boss' });
    } else {
      const traits: string[] = [];
      if (threats.hasStealth) traits.push('隐身');
      if (threats.hasFlying) traits.push('飞行');
      if (nextWave.groups.some((g) => g.enemyId === 'lotus_mender')) traits.push('治疗');
      if (threats.hasBanner) traits.push('墨幡');
      if (threats.hasShield) traits.push('护盾');
      if (threats.hasCharger) traits.push('冲阵');
      if (threats.hasHeavyArmor) traits.push('重甲');
      if (traits.length > 0) {
        pills.push({ text: `下波第${snapshot.wave}波 · 含${traits.slice(0, 3).join('/')}`, tone: 'normal' });
      }
    }
  }

  const validActiveAffixes = snapshot.endlessAffixes.filter((id) => isValidEndlessAffixId(id));
  if (snapshot.endlessMode && validActiveAffixes.length > 0) {
    const range = getEndlessCycleRange(snapshot.wave);
    const kindLabel = validActiveAffixes.length >= 2 ? '双天象' : '天象';
    pills.push({
      text: `${kindLabel} W${range.startWave}-${range.endWave}：${formatEndlessAffixNames(validActiveAffixes)}`,
      tone: 'warn',
    });
    const validNextAffixes = snapshot.nextEndlessAffixes.filter((id) => isValidEndlessAffixId(id));
    if (shouldHighlightNextCycleForecast(snapshot.wave) && validNextAffixes.length > 0) {
      const nextStart = range.endWave + 1;
      const nextKind = validNextAffixes.length >= 2 ? '双天象' : '天象';
      pills.push({
        text: `预告 W${nextStart}${nextKind}：${formatEndlessAffixNames(validNextAffixes)}`,
        tone: 'boss',
      });
    }
  }

  // Active Ascension Map Leyline pill (2-second map-rule anchor!)
  if (snapshot.activeMapLeyline) {
    if (snapshot.activeMapLeyline.id === 'leyline_tri_balance') {
      const tri = getTriBalanceStatus(snapshot);
      if (tri?.active) {
        pills.push({ text: '✦ 地脉·三才阵✓', tone: 'good' });
      } else {
        const missText = (tri?.missing ?? [])
          .map((t) => (t === 'highland' ? '高台' : t === 'choke' ? '隘口' : '泉眼'))
          .join('/');
        pills.push({ text: `⚠ 三才未齐(缺${missText || '三地形'})`, tone: 'warn' });
      }
    } else {
      pills.push({ text: `地脉·${snapshot.activeMapLeyline.name}`, tone: 'normal' });
    }
  }

  // Active Weekly/Custom Mutators pill (so players see active rules while choosing runes!)
  const validMuts = snapshot.weeklyMutators.filter((id) => isValidWeeklyMutatorId(id));
  if (validMuts.length > 0) {
    const hasVermilion = validMuts.some((id) => WEEKLY_MUTATOR_DEFS[id].color === 'vermilion');
    const mutNames = validMuts.map((id) => WEEKLY_MUTATOR_DEFS[id].name).join(' · ');
    pills.push({ text: `奇局：${mutNames}`, tone: hasVermilion ? 'warn' : 'normal' });
  }

  if (shardText) {
    pills.push({ text: shardText, tone: 'normal' });
  }

  return pills;
}

/**
 * Produces 2-second identity metadata for a reward card (double-synergy spike badge, hero tags/role/ult, or rune category).
 */
export function getRewardCardMeta(choice: RewardChoice): RewardCardMeta {
  const activated = choice.synergyDeltas.filter((d) => d.activatesTier > 0);
  const isStarUp = choice.willStarUp !== null;
  const isDoubleSynergy = !isStarUp && activated.length >= 2;

  let badgeText = choice.badge;
  let badgeKind: 'star' | 'syn' | 'normal' = isStarUp ? 'star' : activated.length > 0 ? 'syn' : 'normal';
  if (isDoubleSynergy) {
    badgeText = `✦ 双启 ${activated.map((d) => `${d.tag}(${d.activatesTier})`).join('+')}`;
    badgeKind = 'syn';
  }

  if (choice.kind === 'hero' && choice.heroId) {
    const def = HERO_DEFS[choice.heroId];
    const summary = HERO_CARD_SUMMARY[choice.heroId];
    return {
      badgeText,
      badgeKind,
      isDoubleSynergy,
      tags: def.tags,
      roleLabel: summary.role,
      ultShort: summary.ultShort,
    };
  }

  if (choice.kind === 'rune' && choice.runeId) {
    return {
      badgeText,
      badgeKind,
      isDoubleSynergy,
      tags: RUNE_DEFS[choice.runeId].effects.bonusTag ? [RUNE_DEFS[choice.runeId].effects.bonusTag!] : [],
      roleLabel: getRuneCategoryLabel(choice.runeId),
      ultShort: '',
    };
  }

  if (choice.kind === 'pact' && choice.pactId) {
    const pactBadge =
      isStarUp
        ? `★ 奇策 · 升${choice.willStarUp}星`
        : activated.length > 0
          ? `✦ 奇策 · 启${activated[0]!.tag}(${activated[0]!.activatesTier})`
          : '无尽奇策';
    return {
      badgeText: pactBadge,
      badgeKind,
      isDoubleSynergy,
      tags: choice.synergyDeltas.map((d) => d.tag),
      roleLabel: '首领奇策',
      ultShort: '',
    };
  }

  return {
    badgeText,
    badgeKind,
    isDoubleSynergy,
    tags: [],
    roleLabel: '',
    ultShort: '',
  };
}

/**
 * Picks at most 1 clearly superior recommendation index strictly grounded in board facts
 * (3★/2★ star-up > double synergy activation > single synergy activation > high-match epic/rare rune).
 * Returns null if tied at the top or no option has a clear immediate board spike.
 */
export interface RewardRecommendation {
  readonly index: number;
  readonly reason: string;
}

export interface AscensionEnergySaturation {
  readonly saturated: boolean;
  readonly windowSec: number;
  readonly starTier: number;
  readonly energyRuneCount: number;
  readonly reason: string;
}

/** Concise 3–6 char cost badges aligned horizontally across Endless Pact cards. */
export const PACT_COST_SHORT: Readonly<Partial<Record<EndlessPactId, string>>> = {
  pact_star_ascend: '敌速+6%',
  pact_overdrive_ult: '散阵×0.75',
  pact_ember_frenzy: '阵眼-3血',
  pact_frost_shatter: '敌甲+10',
  pact_terrain_resonance: '敌血+10%',
  pact_dual_echo: '盾限-1',
  pact_blood_forge: '小怪血+12%',
};

// Mirrors Block 34 (src/headless/bots.ts) Ascension resonance energy saturation curve.
const ASCENSION_ENERGY_COUNTED_RUNES: ReadonlySet<RuneId> = new Set([
  'rune_ult_tri_refund',
  'rune_spring_surge',
  'rune_echo_reservoir',
  'rune_wave_charge',
  'rune_kill_siphon',
]);

const ASCENSION_PURE_ENERGY_RUNES: ReadonlySet<RuneId> = new Set([
  'rune_ult_tri_refund',
  'rune_spring_surge',
  'rune_wave_charge',
  'rune_kill_siphon',
]);

const ASCENSION_SATURATION_PAYOFF_RUNES: ReadonlySet<RuneId> = new Set([
  'rune_ult_power',
  'rune_boss_slayer',
  'rune_star_resonance',
  'rune_pierce_afterburn',
  'rune_vanguard_oath',
  'rune_shield_bulwark',
]);

function formatWindowSecLabel(sec: number): string {
  return Number.isInteger(sec) ? String(sec) : sec.toFixed(1);
}

/**
 * Reports whether an Ascension run (ultResonanceWindowSec > 0) has already saturated pure energy
 * generation via 星(4+) or >=2 counted energy runes, where per-cast payoff runes outperform extra regen.
 */
export function getAscensionEnergySaturation(snapshot: SimSnapshot): AscensionEnergySaturation {
  const windowSec = getDifficultyDef(snapshot.difficulty).ultResonanceWindowSec;
  if (windowSec <= 0) {
    return { saturated: false, windowSec: 0, starTier: 0, energyRuneCount: 0, reason: '' };
  }
  const starTier = snapshot.synergies.find((s) => s.tag === '星')?.activeTier ?? 0;
  let energyRuneCount = 0;
  for (let i = 0; i < snapshot.runes.length; i++) {
    if (ASCENSION_ENERGY_COUNTED_RUNES.has(snapshot.runes[i]!)) {
      energyRuneCount += 1;
    }
  }
  const saturated = starTier >= 4 || energyRuneCount >= 2;
  const reason =
    starTier >= 4 && energyRuneCount >= 2
      ? `星${starTier}+${energyRuneCount}回能符`
      : starTier >= 4
        ? `星${starTier}`
        : energyRuneCount >= 2
          ? `已持${energyRuneCount}回能符`
          : '';
  return { saturated, windowSec, starTier, energyRuneCount, reason };
}

export function pickRecommendedReward(
  choices: readonly RewardChoice[],
  snapshot: SimSnapshot,
): RewardRecommendation | null {
  if (choices.length < 2) return null;
  const isPactOffer = choices.every((c) => c.kind === 'pact');
  const energySat = getAscensionEnergySaturation(snapshot);
  let bestIdx = -1;
  let bestReason = '';
  let bestScore = 0;
  let secondBestScore = 0;
  let tied = false;

  for (let i = 0; i < choices.length; i++) {
    const c = choices[i]!;
    const impact = computeRewardImpact(c, snapshot);
    const activated = c.synergyDeltas.filter((d) => d.activatesTier > 0);
    const activatedCount = activated.length;
    const maxActivatedTier = activated.reduce((m, d) => Math.max(m, d.activatesTier), 0);
    const topActivated = activated.reduce<(typeof activated)[number] | null>(
      (best, d) => (!best || d.activatesTier > best.activatesTier ? d : best),
      null,
    );

    let score = 0;
    let reason = '';
    if (c.kind === 'pact' && c.pactId) {
      const lowHpCritical = snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.55);
      const lowHpWarn = snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.7);
      const hasShieldTide =
        snapshot.endlessAffixes.includes('shield_tide') ||
        snapshot.nextEndlessAffixes.includes('shield_tide');
      const hasFrostHeart =
        snapshot.endlessAffixes.includes('frost_heart') ||
        snapshot.nextEndlessAffixes.includes('frost_heart');
      const hasSpiritSurge = snapshot.endlessAffixes.includes('spirit_surge');
      const hasStarSynergy = snapshot.synergies.some((s) => s.tag === '星' && s.activeTier >= 2);
      const hasFlameOrShadow = snapshot.synergies.some(
        (s) => (s.tag === '焰' || s.tag === '影') && s.activeTier >= 2,
      );
      const hasFrostOrArmorBreak =
        snapshot.synergies.some((s) => s.tag === '霜' && s.activeTier >= 2) ||
        snapshot.heroes.some(
          (h) =>
            FROST_CONTROL_HERO_IDS.has(h.id) ||
            h.id === 'jinge' ||
            h.id === 'moyu' ||
            h.id === 'chiwei' ||
            h.id === 'xuanpan' ||
            h.id === 'moxiao',
        );
      const idealTerrainCount = snapshot.heroes.filter((h) =>
        isSlotIdealResonant(snapshot, h.slotIndex),
      ).length;
      const lowRerolls = snapshot.rerolls <= 1;

      switch (c.pactId) {
        case 'pact_star_ascend':
          score = c.willStarUp === 3 ? 92 : c.willStarUp === 2 ? 76 : 70;
          reason = c.willStarUp !== null ? `直合${c.willStarUp}★` : '全队升星';
          break;
        case 'pact_tag_imprint':
          if (maxActivatedTier >= 6) score = 96;
          else if (maxActivatedTier >= 4) score = 84;
          else if (maxActivatedTier >= 2) score = 74;
          else if (c.synergyDeltas.length === 0) score = 68;
          else score = 60;
          reason = topActivated ? `启${topActivated.tag}(${topActivated.activatesTier})` : '补羁绊';
          break;
        case 'pact_gate_fortify':
          score = lowHpCritical ? 102 : lowHpWarn ? 82 : 52;
          reason = lowHpCritical || lowHpWarn ? '残血救急' : '补血护盾';
          break;
        case 'pact_overdrive_ult':
          score = hasShieldTide ? 88 : hasSpiritSurge ? 82 : 64;
          reason = hasShieldTide ? '破盾绝配' : '绝机爆发';
          break;
        case 'pact_spirit_reforge':
          score = lowRerolls ? 80 : hasStarSynergy && !energySat.saturated ? 74 : 62;
          reason = lowRerolls ? '补重随' : '重铸回能';
          break;
        case 'pact_ember_frenzy':
          score = lowHpCritical ? 48 : hasFlameOrShadow && snapshot.maxBaseHp >= 14 ? 80 : 66;
          reason = '暴击灼烧';
          break;
        case 'pact_frost_shatter':
          score = hasFrostHeart ? 56 : hasFrostOrArmorBreak ? 82 : 62;
          reason = '控场破甲';
          break;
        case 'pact_terrain_resonance':
          score = idealTerrainCount >= 5 ? 84 : idealTerrainCount >= 3 ? 72 : 58;
          reason = '地形增幅';
          break;
        case 'pact_dual_echo': {
          let dualEchoStacks = 0;
          for (let j = 0; j < snapshot.endlessPacts.length; j++) {
            if (snapshot.endlessPacts[j] === 'pact_dual_echo') dualEchoStacks += 1;
          }
          const hasAftershockMut = snapshot.weeklyMutators.includes('mut_aftershock_pulse');
          const mutBase = hasAftershockMut ? 0.3 : 0;
          const curPactRatio =
            dualEchoStacks > 0 ? Math.min(0.8, 0.32 + (dualEchoStacks - 1) * 0.24) : 0;
          const nextPactRatio = Math.min(0.8, 0.32 + dualEchoStacks * 0.24);
          const curTotal = Math.min(1, mutBase + curPactRatio);
          const nextTotal = Math.min(1, mutBase + nextPactRatio);
          const curRefund = Math.min(14, dualEchoStacks * 8);
          const nextRefund = Math.min(14, (dualEchoStacks + 1) * 8);
          if (nextTotal <= curTotal + 1e-6 && nextRefund <= curRefund) {
            score = 0;
            reason = '';
          } else {
            const trimmedGain = hasAftershockMut && dualEchoStacks >= 2 ? 14 : 0;
            score = (hasShieldTide || hasSpiritSurge ? 86 : lowHpCritical ? 54 : 74) - trimmedGain;
            reason = hasShieldTide ? '破盾余震' : '绝机余震';
          }
          break;
        }
        case 'pact_blood_forge':
          score = snapshot.wave >= 46 ? 88 : 74;
          reason = snapshot.wave >= 46 ? '克制双王' : '首领攻坚';
          break;
      }
    } else if (c.willStarUp === 3) {
      score = 120;
      reason = '直合3★';
    } else if (c.willStarUp === 2) {
      score = 100;
      reason = '直合2★';
    } else if (activatedCount >= 2) {
      score = 88 + maxActivatedTier;
      reason = '双启羁绊';
    } else if (activatedCount === 1 && impact.tone !== 'warn') {
      score = 70 + maxActivatedTier;
      reason = topActivated ? `启${topActivated.tag}(${topActivated.activatesTier})` : '启羁绊';
    } else if (c.kind === 'rune' && c.runeId && impact.tone === 'good') {
      const rarity = RUNE_DEFS[c.runeId].rarity;
      const isSatPayoff = energySat.saturated && ASCENSION_SATURATION_PAYOFF_RUNES.has(c.runeId);
      const isSatCountedEnergy = energySat.saturated && ASCENSION_ENERGY_COUNTED_RUNES.has(c.runeId);
      score =
        (rarity === 'epic' ? 56 : rarity === 'rare' ? 46 : 34) +
        (isSatPayoff ? 14 : 0) -
        (isSatCountedEnergy ? 12 : 0);
      if (impact.text.includes('下波含') || impact.text.includes('下波首领')) {
        reason = '克制下波';
      } else if (isSatPayoff) {
        reason = '补单发伤';
      } else if (computeRewardFitTag(c, snapshot, impact).label === '✓ 绝配阵容') {
        reason = '绝配阵容';
      } else {
        reason = rarity === 'epic' ? '玄品优选' : '灵品优选';
      }
    } else if (c.kind === 'hero' && impact.tone === 'good') {
      if (impact.text.includes('补反隐')) {
        score = 50;
        reason = '补反隐';
      } else if (impact.text.includes('补断冲')) {
        score = 50;
        reason = '补断冲';
      } else if (impact.text.includes('补防空')) {
        score = 50;
        reason = '补防空';
      } else if (impact.text.includes('立启三才阵')) {
        score = 50;
        reason = '启三才阵';
      } else {
        score = 32;
        reason = '补位可用';
      }
    }

    if (score > bestScore) {
      secondBestScore = bestScore;
      bestScore = score;
      bestIdx = i;
      bestReason = reason;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    } else if (score > secondBestScore) {
      secondBestScore = score;
    }
  }

  if (bestIdx < 0 || tied || bestScore < 46) return null;
  if (isPactOffer && bestScore - secondBestScore < 8) return null;
  return { index: bestIdx, reason: bestReason };
}

export function pickRecommendedRewardIndex(
  choices: readonly RewardChoice[],
  snapshot: SimSnapshot,
): number | null {
  return pickRecommendedReward(choices, snapshot)?.index ?? null;
}

/**
 * Computes a live 1-line impact pill tailored to the player's current board, terrains, HP, and synergies,
 * naming exact benefiting heroes on board so the player evaluates utility in <2 seconds.
 */
export function computeRewardImpact(choice: RewardChoice, snapshot: SimSnapshot): RewardImpactPill {
  const raw = computeRewardImpactCore(choice, snapshot);
  if (
    choice.kind === 'rune' &&
    choice.runeId &&
    ASCENSION_PURE_ENERGY_RUNES.has(choice.runeId)
  ) {
    const sat = getAscensionEnergySaturation(snapshot);
    if (sat.saturated) {
      const winStr = formatWindowSecLabel(sat.windowSec);
      return {
        text: `⚠ ${winStr}s震荡回能已饱和（${sat.reason}）· ${raw.text}`,
        tone: 'warn',
      };
    }
  }
  return raw;
}

function computeRewardImpactCore(choice: RewardChoice, snapshot: SimSnapshot): RewardImpactPill {
  if (choice.kind === 'hero' && choice.heroId) {
    const heroId = choice.heroId;
    const recTerrain = recommendedTerrainLabel(heroId);
    const alreadyOnBoard = snapshot.heroes.some((h) => h.id === heroId);
    const hasEmptySlot = snapshot.slots.some((s) => s === null);
    if (choice.willStarUp !== null) {
      const hasBoardStar1 = snapshot.heroes.some((h) => h.id === heroId && h.star === 1);
      const hasBoardStar2 = snapshot.heroes.some((h) => h.id === heroId && h.star === 2);
      const mergesOnBoard = hasBoardStar1 || (choice.willStarUp === 3 && hasBoardStar2);
      const hasAscStars = snapshot.weeklyMutators.includes('mut_ascendant_stars');
      const ascStarSuffix = hasAscStars
        ? ` · 联动${WEEKLY_MUTATOR_DEFS.mut_ascendant_stars.name}（非散阵大招+35%/普攻+12%/攻速+10%）`
        : '';
      if (mergesOnBoard) {
        return {
          text: `立即合 ${choice.willStarUp}★（原位升级，不占新人口）${ascStarSuffix}`,
          tone: 'good',
        };
      }
      if (hasEmptySlot) {
        return {
          text: `立即合 ${choice.willStarUp}★ 并上阵（占 1 空位 · 推荐「${recTerrain}」）${ascStarSuffix}`,
          tone: 'good',
        };
      }
      return {
        text: `备战席立即合 ${choice.willStarUp}★（备战可换上）${ascStarSuffix}`,
        tone: 'good',
      };
    }
    if (!hasEmptySlot) {
      if (snapshot.bench.length >= 6) {
        return {
          text: '⚠ 备战席已满 (6/6 · 仅可直合升星)',
          tone: 'warn',
        };
      }
      const nextBench = snapshot.bench.length + 1;
      const copies1 =
        snapshot.heroes.filter((h) => h.id === heroId && h.star === 1).length +
        snapshot.bench.filter((b) => b.id === heroId && b.star === 1).length;
      const copies2 =
        snapshot.heroes.filter((h) => h.id === heroId && h.star === 2).length +
        snapshot.bench.filter((b) => b.id === heroId && b.star === 2).length;
      const copyNote =
        copies1 === 1
          ? copies2 >= 2
            ? '攒星 1→2/3，差1连合3★'
            : '攒星 1→2/3，差1合2★'
          : copies2 >= 1
            ? '备战可换上，可攒 3★'
            : '备战可换上';
      return {
        text: `满员入备战席 (${nextBench}/6 · ${copyNote})`,
        tone: 'warn',
      };
    }
    if (alreadyOnBoard) {
      const hasStar2 =
        snapshot.heroes.some((h) => h.id === heroId && h.star >= 2) ||
        snapshot.bench.some((b) => b.id === heroId && b.star >= 2);
      const crossfireDupNote = snapshot.weeklyMutators.includes('mut_crossfire_tempo')
        ? '，且同名不触异将接力'
        : '';
      return {
        text: hasStar2
          ? `同名重复上阵（不叠羁绊${crossfireDupNote}，可攒 3★）`
          : `同名重复上阵（不叠羁绊${crossfireDupNote}，可凑 2★）`,
        tone: 'warn',
      };
    }
    const mapSlots = getMapDef(snapshot.mapId).slots;
    const idealTerrain: TerrainType | null =
      getHeroTerrainFit(heroId, 'highland').fit === 'ideal'
        ? 'highland'
        : getHeroTerrainFit(heroId, 'choke').fit === 'ideal'
          ? 'choke'
          : getHeroTerrainFit(heroId, 'spring').fit === 'ideal'
            ? 'spring'
            : null;
    let openIdealCount = 0;
    let mirrorPartnerName: string | null = null;
    for (let s = 0; s < snapshot.slots.length; s++) {
      if (snapshot.slots[s] !== null) continue;
      const slotDef = mapSlots[s];
      if (!slotDef) continue;
      if (idealTerrain && slotDef.terrain === idealTerrain) {
        openIdealCount += 1;
      }
      if (snapshot.mapId === 'mirror_crossing' && !mirrorPartnerName) {
        const pSlot = getMapMirrorPartnerSlot(snapshot.mapId, s);
        const partner = pSlot !== null ? snapshot.slots[pSlot] : null;
        if (
          partner &&
          partner.id !== heroId &&
          HERO_DEFS[heroId].tags.some((t) => HERO_DEFS[partner.id].tags.includes(t))
        ) {
          mirrorPartnerName = HERO_DEFS[partner.id].name;
        }
      }
    }
    const idealSaturated =
      openIdealCount === 0 &&
      idealTerrain !== null &&
      (getDifficultyDef(snapshot.difficulty).tier >= 2 ||
        snapshot.weeklyMutators.includes('mut_ideal_resonance')) &&
      mapSlots.every(
        (ms, idx) =>
          ms.terrain !== idealTerrain ||
          (snapshot.slots[idx] !== null &&
            getHeroTerrainFit(snapshot.slots[idx]!.id, idealTerrain).fit === 'ideal'),
      );
    const openHint = idealTerrain
      ? openIdealCount > 0
        ? `(空${openIdealCount}位)`
        : idealSaturated
          ? ''
          : '(满,可换位)'
      : '';
    const extraCues: string[] = [];
    const heroThreats = analyzeUpcomingWaveThreats(snapshot);
    const hasTeamAntiStealth =
      snapshot.heroes.some((h) => HERO_DEFS[h.id].canDetectStealth) ||
      snapshot.synergies.some((s) => s.tag === '影' && s.activeTier >= 2);
    const hasTeamChargeBreaker = snapshot.heroes.some((h) => CHARGE_SHATTER_ULT_HERO_IDS.has(h.id));
    const hasTeamAntiAir = snapshot.heroes.some(
      (h) => h.terrain === 'highland' || h.id === 'xueya',
    );
    if (heroThreats.hasStealth && HERO_DEFS[heroId].canDetectStealth && !hasTeamAntiStealth) {
      extraCues.push('下波含隐身·补反隐');
    } else if (
      heroThreats.hasCharger &&
      CHARGE_SHATTER_ULT_HERO_IDS.has(heroId) &&
      !hasTeamChargeBreaker
    ) {
      extraCues.push('下波含冲阵·补断冲');
    } else if (heroThreats.hasFlying && (idealTerrain === 'highland' || heroId === 'xueya') && !hasTeamAntiAir) {
      extraCues.push('下波含飞行·补防空');
    }

    const tri = getTriBalanceStatus(snapshot);
    if (
      tri &&
      !tri.active &&
      tri.missing.length === 1 &&
      getHeroTerrainFit(heroId, tri.missing[0]!).fit !== 'neutral' &&
      mapSlots.some((ms, idx) => ms.terrain === tri.missing[0]! && snapshot.slots[idx] === null)
    ) {
      extraCues.push('✦立启三才阵!');
    } else if (
      snapshot.activeMapLeyline &&
      ((snapshot.activeMapLeyline.id === 'leyline_highland_pierce' && idealTerrain === 'highland') ||
        (snapshot.activeMapLeyline.id === 'leyline_spiral_vortex' && idealTerrain === 'choke') ||
        (snapshot.activeMapLeyline.id === 'leyline_spring_echo' && idealTerrain === 'spring'))
    ) {
      extraCues.push(`契合${snapshot.activeMapLeyline.name}`);
    }
    if (mirrorPartnerName) {
      extraCues.push(`⇄可镜映(${mirrorPartnerName})`);
    }
    const benchStar1Count = snapshot.bench.filter((b) => b.id === heroId && b.star === 1).length;
    if (benchStar1Count === 1) {
      extraCues.push('已有备战1★(2/3)');
    }
    if (snapshot.weeklyMutators.includes('mut_ideal_resonance') && openIdealCount > 0) {
      extraCues.push(
        extraCues.length === 0
          ? '联动地脉同调（绝配+12%暴击/+15%穿甲/+10%回能）'
          : '联动地脉同调',
      );
    }
    if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
      const heroDef = HERO_DEFS[heroId];
      if (heroDef.tags.includes('星') || heroId === 'xuanpan' || heroId === 'chiwei') {
        extraCues.push('联动连阵交锋（充能接力）');
      } else if (
        SETUP_ULT_HERO_IDS.has(heroId) &&
        !snapshot.heroes.some((h) => SETUP_ULT_HERO_IDS.has(h.id))
      ) {
        extraCues.push('联动连阵交锋（补起手铺窗）');
      }
    }
    if (snapshot.weeklyMutators.includes('mut_gate_crescendo')) {
      if (heroId === 'chigang') {
        extraCues.push('联动临关绝斩（灼烧+近关双吃）');
      } else if (BURN_HERO_IDS.has(heroId)) {
        extraCues.push('联动临关绝斩（灼烧免<42%减伤）');
      } else if (heroId === 'xuanshu' || heroId === 'qingsuo') {
        extraCues.push('联动临关绝斩（≥60%叠1.50×碎盾）');
      }
    }
    const extraStr = extraCues.length > 0 ? ` · ${extraCues.join(' · ')}` : '';
    const satPrefix = idealSaturated ? '⚠绝配位已满 · ' : '';
    const warnSaturated =
      idealSaturated &&
      !mirrorPartnerName &&
      choice.synergyDeltas.every((d) => d.activatesTier === 0);
    return {
      text: `${satPrefix}新上阵 (${snapshot.heroes.length + 1}/${snapshot.slots.length}) · 推荐「${recTerrain}」${openHint}${extraStr}`,
      tone: warnSaturated ? 'warn' : 'good',
    };
  }

  if (choice.kind === 'rune' && choice.runeId) {
    const runeId = choice.runeId;
    const def = RUNE_DEFS[runeId];
    const eff = def.effects;
    const { highland, choke, spring } = countTerrains(snapshot);
    const teamCount = snapshot.heroes.length;
    const threats = analyzeUpcomingWaveThreats(snapshot);

    // 1) Special overlap / threshold warnings first (highest 2-second decision value!)
    if (runeId === 'rune_execute_seal') {
      if (snapshot.synergyBonuses.executeThreshold >= 0.18) {
        return {
          text: '⚠ 影(6) 18%斩杀已覆盖此 7%（无叠加收益）',
          tone: 'warn',
        };
      }
      return {
        text: `全队 ${teamCount} 名英雄直击斩杀 ≤7%（非首领）`,
        tone: 'good',
      };
    }

    if (runeId === 'rune_blood_pact') {
      const nextRerolls = snapshot.rerolls + (eff.grantRerolls ?? 0);
      const hpThreshold = Math.round(snapshot.maxBaseHp * 0.6);
      if (snapshot.baseHp <= hpThreshold) {
        return {
          text: `当前 ${snapshot.baseHp}/${snapshot.maxBaseHp} 血 · 立刻生效 +30%伤 · 重随→${nextRerolls}`,
          tone: 'good',
        };
      }
      return {
        text: `当前 ${snapshot.baseHp}/${snapshot.maxBaseHp} 血（≤${hpThreshold}才增伤）· 重随 ${snapshot.rerolls}→${nextRerolls}`,
        tone: 'warn',
      };
    }

    // 2) Synergy Emblems
    if (eff.bonusTag) {
      const cur = snapshot.synergies.find((s) => s.tag === eff.bonusTag)?.count ?? 0;
      if (cur >= 6) {
        return {
          text: '已满6阶（仅享副词条收益）',
          tone: 'warn',
        };
      }
      const delta = choice.synergyDeltas[0];
      const actTier = delta?.activatesTier ?? 0;
      let secNote = '';
      if (eff.critChance) {
        const tierCritDelta = eff.bonusTag === '影' && (actTier === 4 || actTier === 6) ? 0.2 : 0;
        const curCrit = Math.round(Math.min(0.95, computeTeamCritChanceRaw(snapshot, 0)) * 100);
        const nxtCrit = Math.round(
          Math.min(0.95, computeTeamCritChanceRaw(snapshot, eff.critChance + tierCritDelta)) * 100,
        );
        secNote = `暴击 ${curCrit}%→${nxtCrit}%${nxtCrit >= 95 ? '(满)' : ''}`;
      } else if (eff.armorPenetration) {
        const tierPenDelta = eff.bonusTag === '锋' && (actTier === 2 || actTier === 6) ? 0.25 : 0;
        const curPen = Math.round(computeTeamArmorPen(snapshot, 0) * 100);
        const nxtPen = Math.round(
          computeTeamArmorPen(snapshot, eff.armorPenetration + tierPenDelta) * 100,
        );
        secNote = `穿甲 ${curPen}%→${nxtPen}%${nxtPen >= 100 ? '(满)' : ''}`;
      } else if (eff.waveStartShield) {
        const tierWaveShieldDelta =
          eff.bonusTag === '盾' && (actTier === 2 || actTier === 6) ? 3 : 0;
        const tierCapDelta =
          eff.bonusTag === '盾' ? (actTier === 6 ? 4 : actTier === 4 ? 2 : 0) : 0;
        const curSh = computeEffectiveWaveStartShield(snapshot, 0, 0);
        const nxtSh = computeEffectiveWaveStartShield(
          snapshot,
          eff.waveStartShield + tierWaveShieldDelta,
          (eff.maxGateShield ?? 0) + tierCapDelta,
        );
        secNote = `每波盾 ${curSh}→${nxtSh}`;
      } else if (eff.burnDamageMult) {
        const burnCnt = snapshot.heroes.filter((h) => BURN_HERO_IDS.has(h.id)).length;
        const gateBurnNote = snapshot.weeklyMutators.includes('mut_gate_crescendo')
          ? ' · 联动临关绝斩(免前段-20%)'
          : '';
        secNote = `灼烧伤+${Math.round(eff.burnDamageMult * 100)}%(${burnCnt}名)${gateBurnNote}`;
      } else if (eff.controlDurationMult) {
        const ccCnt = snapshot.heroes.filter((h) => FROST_CONTROL_HERO_IDS.has(h.id)).length;
        secNote = `控时+${Math.round(eff.controlDurationMult * 100)}%(${ccCnt}名)`;
      } else if (eff.energyGainMult) {
        const cfTaxNote = snapshot.weeklyMutators.includes('mut_crossfire_tempo')
          ? ' · 抵连阵-6%回能税'
          : '';
        secNote = `回能+${Math.round(eff.energyGainMult * 100)}%${cfTaxNote}`;
      }
      if (delta && delta.activatesTier > 0) {
        return {
          text: `立即激活 ${delta.tag}(${delta.activatesTier}) 阶!${secNote ? ` · ${secNote}` : ''}`,
          tone: 'good',
        };
      }
      return {
        text: `当前 ${eff.bonusTag} ${cur}→${cur + 1}${secNote ? ` · ${secNote}` : '（助冲高阶）'}`,
        tone: cur > 0 ? 'good' : 'neutral',
      };
    }

    // 3) Terrain-specific runes with exact hero names
    const hasIdealResonance = snapshot.weeklyMutators.includes('mut_ideal_resonance');
    const idealResFullNote = ' · 联动地脉同调（绝配+12%暴击/+15%穿甲/+10%回能）';
    if (runeId === 'rune_tri_terrain') {
      const idealResCount = hasIdealResonance
        ? snapshot.heroes.filter((h) => isSlotIdealResonant(snapshot, h.slotIndex)).length
        : 0;
      const triIdealNote =
        idealResCount > 0 ? ` · 联动地脉同调（${idealResCount}名绝配）` : '';
      return {
        text: `当前覆盖：高台 ${highland} / 隘口 ${choke} / 泉眼 ${spring}${triIdealNote}`,
        tone: highland + choke + spring > 0 ? 'good' : 'neutral',
      };
    }
    if (eff.highlandDamageBonus || eff.highlandExtraRange) {
      const hiHeroes = snapshot.heroes.filter((h) => h.terrain === 'highland');
      const ids = hiHeroes.map((h) => h.id);
      const hasHiIdeal =
        hasIdealResonance && hiHeroes.some((h) => isSlotIdealResonant(snapshot, h.slotIndex));
      const leyNote =
        snapshot.activeMapLeyline?.id === 'leyline_highland_pierce' ? ' · 联动孤峰裂甲势' : '';
      const idealNote = hasHiIdeal ? idealResFullNote : '';
      return ids.length > 0
        ? { text: `当前高台受益：${ids.length} 名${formatHeroNameList(ids)}${leyNote}${idealNote}`, tone: 'good' }
        : { text: `当前高台 0 名（备战调位即可吃满）${leyNote}`, tone: 'warn' };
    }
    if (eff.chokeExtraAoe && !eff.knockbackMult) {
      const chokeHeroes = snapshot.heroes.filter((h) => h.terrain === 'choke');
      const splashIds = chokeHeroes.filter((h) => HERO_DEFS[h.id].splashRadius > 0).map((h) => h.id);
      const singleIds = chokeHeroes.filter((h) => HERO_DEFS[h.id].splashRadius <= 0).map((h) => h.id);
      const hasChokeIdeal =
        hasIdealResonance && chokeHeroes.some((h) => isSlotIdealResonant(snapshot, h.slotIndex));
      const leyNote =
        snapshot.activeMapLeyline?.id === 'leyline_spiral_vortex' ? ' · 联动墨涡聚势流' : '';
      const idealNote = hasChokeIdeal ? idealResFullNote : '';
      if (chokeHeroes.length === 0) {
        return { text: `当前隘口 0 名（备战调位溅射将即可吃满）${leyNote}`, tone: 'warn' };
      }
      if (splashIds.length > 0 && singleIds.length > 0) {
        return {
          text: `隘口溅射吃满 ${splashIds.length} 名${formatHeroNameList(splashIds)} · 仅大招受益 ${singleIds.length} 名${formatHeroNameList(singleIds)}${leyNote}${idealNote}`,
          tone: 'good',
        };
      }
      if (splashIds.length > 0) {
        return {
          text: `隘口溅射+大招吃满：${splashIds.length} 名${formatHeroNameList(splashIds)}${leyNote}${idealNote}`,
          tone: 'good',
        };
      }
      return {
        text: `隘口 ${singleIds.length} 名${formatHeroNameList(singleIds)}仅大招受益（换溅射将可吃满普攻）${leyNote}`,
        tone: 'neutral',
      };
    }
    if (eff.springExtraEnergy) {
      const spHeroes = snapshot.heroes.filter((h) => h.terrain === 'spring');
      const ids = spHeroes.map((h) => h.id);
      const hasSpIdeal =
        hasIdealResonance && spHeroes.some((h) => isSlotIdealResonant(snapshot, h.slotIndex));
      const links: string[] = [];
      if (snapshot.weeklyMutators.includes('mut_overcharge_tide')) links.push('蓄势潮涌');
      if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) links.push('连阵交锋');
      if (snapshot.activeMapLeyline?.id === 'leyline_spring_echo') links.push('幽泉回潮脉');
      const tideNote = links.length > 0 ? `（联动${links.join('+')}）` : '';
      const idealNote = hasSpIdeal ? idealResFullNote : '';
      return ids.length > 0
        ? {
            text: `当前泉眼受益：${ids.length} 名${formatHeroNameList(ids)} · 蓄势上限+10${tideNote}${idealNote}`,
            tone: 'good',
          }
        : { text: `当前泉眼 0 名（备战可调位）· 全队蓄势+10${tideNote}`, tone: 'warn' };
    }

    // 4) Economy & scaling ledger: heal / reroll / rune-count immediate preview
    if (eff.damagePerRuneBonus) {
      const afterCount = snapshot.runes.length + 1;
      const rawPct = Math.min(0.12, eff.damagePerRuneBonus * afterCount) * 100;
      const pctStr = Number.isInteger(Math.round(rawPct * 10) / 10)
        ? String(Math.round(rawPct))
        : rawPct.toFixed(1);
      const nextRerolls = snapshot.rerolls + (eff.grantRerolls ?? 0);
      const capLabel = afterCount >= 8 ? '已达+12%上限' : '上限+12%';
      return {
        text: `拾后持 ${afterCount} 符立刻全队 +${pctStr}%伤（${capLabel}）· 重随 ${snapshot.rerolls}→${nextRerolls}`,
        tone: 'good',
      };
    }
    if (eff.healBaseHp || eff.grantRerolls) {
      const parts: string[] = [];
      let fullHpOnly = false;
      let shieldNoGainWarn = false;
      if (eff.healBaseHp) {
        const afterHp = Math.min(snapshot.maxBaseHp, snapshot.baseHp + eff.healBaseHp);
        const gained = afterHp - snapshot.baseHp;
        if (gained > 0) {
          parts.push(`阵眼 ${snapshot.baseHp}→${afterHp}/${snapshot.maxBaseHp}`);
        } else {
          parts.push('当前满血（修血溢出）');
          fullHpOnly = true;
        }
      }
      if (eff.grantRerolls) {
        parts.push(`重随 ${snapshot.rerolls}→${snapshot.rerolls + eff.grantRerolls}`);
      }
      if (eff.waveStartShield) {
        const curShield = computeEffectiveWaveStartShield(snapshot, 0, 0);
        const nextShield = computeEffectiveWaveStartShield(
          snapshot,
          eff.waveStartShield,
          eff.maxGateShield ?? 0,
        );
        if (nextShield === curShield && snapshot.weeklyMutators.includes('mut_glass_cannon')) {
          parts.push(`每波护盾 ${curShield}→${nextShield}（背水破釜减半取整）`);
          shieldNoGainWarn = true;
        } else if (nextShield === curShield) {
          parts.push(`每波护盾 ${curShield}→${nextShield}（已达上限）`);
          shieldNoGainWarn = true;
        } else {
          parts.push(`每波护盾 ${curShield}→${nextShield}`);
        }
      }
      if (eff.knockbackMult && eff.nearGateDamageMult) {
        parts.push(
          `击退+${Math.round(eff.knockbackMult * 100)}%/近阵眼+${Math.round(eff.nearGateDamageMult * 100)}%`,
        );
      } else if (eff.nearGateDamageMult) {
        parts.push(`近阵眼+${Math.round(eff.nearGateDamageMult * 100)}%伤`);
      }
      if (eff.nearGateDamageMult && snapshot.weeklyMutators.includes('mut_gate_crescendo')) {
        parts.push('联动临关绝斩（≥78%叠+20%临关伤）');
      }
      if (eff.attackSpeedMult) {
        const curAtkPct = Math.round((computeTeamAttackSpeedMult(snapshot, 0) - 1) * 100);
        const nextAtkPct = Math.round(
          (computeTeamAttackSpeedMult(snapshot, eff.attackSpeedMult) - 1) * 100,
        );
        parts.push(`全队攻速 +${curAtkPct}%→+${nextAtkPct}%`);
      }
      return {
        text: parts.join(' · '),
        tone:
          (fullHpOnly && !eff.grantRerolls && !eff.nearGateDamageMult) ||
          (shieldNoGainWarn && !eff.grantRerolls && !eff.nearGateDamageMult)
            ? 'warn'
            : 'good',
      };
    }

    // 5) Archetype / mechanic squad match counters with exact hero names
    const hasChainDetonation = snapshot.weeklyMutators.includes('mut_chain_detonation');
    const hasExecutionWindow = snapshot.weeklyMutators.includes('mut_execution_window');
    const hasStatusAmplify = snapshot.weeklyMutators.includes('mut_status_amplify');
    const hasBastionFervor = snapshot.weeklyMutators.includes('mut_bastion_fervor');
    const hasCrossfireTempo = snapshot.weeklyMutators.includes('mut_crossfire_tempo');
    const hasGateCrescendo = snapshot.weeklyMutators.includes('mut_gate_crescendo');
    if (eff.burnDamageMult || eff.extraBurnExplodeRatio || eff.vsBurningDamageMult) {
      const ids = snapshot.heroes.filter((h) => BURN_HERO_IDS.has(h.id)).map((h) => h.id);
      const suffix = eff.vsBurningDamageMult
        ? `（对灼烧直伤+${Math.round(eff.vsBurningDamageMult * 100)}%）`
        : eff.armorPenetration
          ? ` · 穿甲+${Math.round(eff.armorPenetration * 100)}%`
          : '';
      const chainSuffix = hasChainDetonation ? ' · 联动蚀痕殉爆' : '';
      // mut_status_amplify +25% and mut_gate_crescendo <42% exemption apply to burn DoT only (not vsBurningDamageMult direct-hit rune_burn_catalyst)
      const statusBurnSuffix =
        hasStatusAmplify && Boolean(eff.burnDamageMult) ? ' · 联动蚀墨烈痕（灼烧+25%）' : '';
      const gateBurnSuffix =
        hasGateCrescendo && Boolean(eff.burnDamageMult)
          ? ' · 联动临关绝斩（灼烧DoT免前段<42%-20%）'
          : '';
      if (ids.length > 0) {
        return {
          text: `当前灼烧英雄：${ids.length} 名${formatHeroNameList(ids)}${suffix}${chainSuffix}${statusBurnSuffix}${gateBurnSuffix}`,
          tone: 'good',
        };
      }
      if (eff.armorPenetration) {
        return {
          text: `当前灼烧英雄 0 名（需搭配焰将 · 仍享穿甲+${Math.round(eff.armorPenetration * 100)}%）`,
          tone: 'warn',
        };
      }
      return { text: '当前灼烧英雄 0 名（需搭配焰将）', tone: 'warn' };
    }
    if (eff.shieldedDamageMult) {
      const ids = snapshot.heroes.filter((h) => SHIELD_PROVIDER_HERO_IDS.has(h.id)).map((h) => h.id);
      const hasShieldSource =
        snapshot.gateShield > 0 ||
        ids.length > 0 ||
        snapshot.synergies.some((s) => s.tag === '盾' && s.activeTier >= 2) ||
        snapshot.runeBonuses.waveStartShield > 0 ||
        snapshot.runeBonuses.perfectUltShield > 0;
      const curCap = computeEffectiveUltGateShieldCap(snapshot, 0, 0);
      const nextCap = computeEffectiveUltGateShieldCap(snapshot, eff.maxGateShield ?? 2, 0);
      const capStr = `盾上限 ${curCap}→${nextCap}`;
      const fervorSuffix = hasBastionFervor ? ' · 联动玄盾激锋（持盾叠攻速/暴击）' : '';
      if (snapshot.gateShield > 0) {
        return {
          text: `当前阵眼 ${snapshot.gateShield} 盾立刻 +10%伤 · ${capStr}${ids.length > 0 ? ` · 护盾将${formatHeroNameList(ids)}` : ''}${fervorSuffix}`,
          tone: 'good',
        };
      }
      if (ids.length > 0) {
        return { text: `当前护盾将：${ids.length} 名${formatHeroNameList(ids)} · ${capStr}${fervorSuffix}`, tone: 'good' };
      }
      return hasShieldSource
        ? { text: `已具盾脉/护盾符文供盾 · 持盾全队+10%伤 · ${capStr}${fervorSuffix}`, tone: 'good' }
        : { text: `当前无护盾来源（需搭配盾脉/筑盾英雄）· ${capStr}`, tone: 'warn' };
    }
    if (eff.vsUltSetupDamageMult) {
      const allSetupIds = snapshot.heroes.filter((h) => SETUP_ULT_HERO_IDS.has(h.id)).map((h) => h.id);
      const coreSetupIds = allSetupIds.filter((id) => !CONDITIONAL_SETUP_ULT_HERO_IDS.has(id));
      const condSetupIds = allSetupIds.filter((id) => CONDITIONAL_SETUP_ULT_HERO_IDS.has(id));
      const cfSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（+6%回能抵税+连携绝机）' : '';
      if (coreSetupIds.length > 0) {
        return {
          text: `当前起手将：${allSetupIds.length} 名${formatHeroNameList(allSetupIds)} · 连携+16%伤 / 回能+6%${cfSuffix}`,
          tone: 'good',
        };
      }
      if (condSetupIds.length > 0) {
        return teamCount >= 2
          ? {
              text: `当前先手起手将：${condSetupIds.length} 名${formatHeroNameList(condSetupIds)}（先开大起手）· 连携+16%伤 / 回能+6%${cfSuffix}`,
              tone: 'good',
            }
          : {
              text: `先手起手将：${condSetupIds.length} 名${formatHeroNameList(condSetupIds)}（缺队友连携 · 仍享回能+6%）${cfSuffix}`,
              tone: 'neutral',
            };
      }
      return { text: `当前无起手大招英雄（仍享全队回能+6%）${cfSuffix}`, tone: 'neutral' };
    }
    if (eff.controlDurationMult || eff.vsControlledDamageMult) {
      const ids = snapshot.heroes.filter((h) => FROST_CONTROL_HERO_IDS.has(h.id)).map((h) => h.id);
      const chainSuffix = hasChainDetonation ? ' · 联动蚀痕殉爆' : '';
      const statusCcWarn = hasStatusAmplify ? ' · ⚠ 蚀墨烈痕敌控抗+15%' : '';
      return ids.length > 0
        ? {
            text: `当前冰控英雄：${ids.length} 名${formatHeroNameList(ids)}（全队吃受控伤）${chainSuffix}${statusCcWarn}`,
            tone: 'good',
          }
        : { text: `当前冰控英雄 0 名（需搭配霜将）${statusCcWarn}`, tone: 'warn' };
    }
    if (eff.knockbackMult) {
      const kbIds = snapshot.heroes.filter((h) => KNOCKBACK_HERO_IDS.has(h.id)).map((h) => h.id);
      const chokeIds = snapshot.heroes.filter((h) => h.terrain === 'choke').map((h) => h.id);
      const chargerSuffix = threats.hasCharger ? ' · 下波含冲阵角魅' : '';
      const gateKbPrefix = hasGateCrescendo ? '⚠ 临关绝斩勿在前段<42%早推 · ' : '';
      if (kbIds.length > 0) {
        const chokePart =
          chokeIds.length > 0
            ? ` · 隘口 ${chokeIds.length} 名${formatHeroNameList(chokeIds)}`
            : ' · 隘口 0 名';
        return {
          text: `${gateKbPrefix}当前击退大招：${kbIds.length} 名${formatHeroNameList(kbIds)}${chokePart}${chargerSuffix}`,
          tone: 'good',
        };
      }
      if (chokeIds.length > 0) {
        return {
          text: `${gateKbPrefix}无击退大招 · 隘口 ${chokeIds.length} 名${formatHeroNameList(chokeIds)}享+14%伤${chargerSuffix}`,
          tone: 'good',
        };
      }
      return { text: `${gateKbPrefix}当前无击退大招且隘口 0 名${chargerSuffix}`, tone: 'warn' };
    }
    if (eff.splashSecondaryBonus) {
      const ids = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius > 0).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前溅射普攻：${ids.length} 名${formatHeroNameList(ids)} · 大招范围+14%`, tone: 'good' }
        : { text: '当前无溅射普攻（仍吃全队大招范围+14%）', tone: 'neutral' };
    }
    if (eff.highStarDamageMult) {
      const ids = snapshot.heroes.filter((h) => h.star >= 2).map((h) => h.id);
      const ascStarsNote = snapshot.weeklyMutators.includes('mut_ascendant_stars')
        ? ` · 联动${WEEKLY_MUTATOR_DEFS.mut_ascendant_stars.name}（非散阵大招+35%/普攻+12%/攻速+10%）`
        : '';
      return ids.length > 0
        ? { text: `当前 2★+ 英雄：${ids.length} 名${formatHeroNameList(ids)}立即吃满${ascStarsNote}`, tone: 'good' }
        : { text: `当前 2★+ 英雄 0 名（升星后即生效）${ascStarsNote}`, tone: 'warn' };
    }
    if (eff.ultTriHitRefundRatio) {
      const curBest = Math.round(snapshot.runeBonuses.ultTriHitRefundRatio * 100);
      const cfSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（叠接力+10能反超-6%税）' : '';
      return curBest >= 28
        ? { text: '已拥有同档返能（上限 28%）', tone: 'warn' }
        : { text: `全队 ${teamCount} 名英雄大招 ≥3 敌返能保底 28%${cfSuffix}`, tone: 'good' };
    }

    // 6) Ult combo & energy amplification runes (live numeric caps & synergy awareness)
    if (eff.perfectUltExtraMult) {
      const curMult = computePerfectUltMult(snapshot, 0);
      const nextMult = computePerfectUltMult(snapshot, eff.perfectUltExtraMult);
      const setupIds = snapshot.heroes.filter((h) => SETUP_ULT_HERO_IDS.has(h.id)).map((h) => h.id);
      const cfSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（叠异将接力+22%/返10能）' : '';
      return setupIds.length > 0
        ? {
            text: `破阵绝机 ${curMult.toFixed(2)}×→${nextMult.toFixed(2)}× · 当前起手将 ${setupIds.length} 名${formatHeroNameList(setupIds)}${cfSuffix}`,
            tone: 'good',
          }
        : {
            text: `破阵绝机 ${curMult.toFixed(2)}×→${nextMult.toFixed(2)}× · 全队 ${teamCount} 名大招吃满${cfSuffix}`,
            tone: 'good',
          };
    }
    if (eff.overchargeAmpPer10) {
      const hasOverchargeTide = snapshot.weeklyMutators.includes('mut_overcharge_tide');
      const overchargeBuffer = snapshot.heroes[0]
        ? Math.max(0, snapshot.heroes[0].maxOvercharge - snapshot.heroes[0].maxEnergy)
        : 40 + snapshot.runeBonuses.extraOvercharge + (hasOverchargeTide ? 25 : 0);
      const afterAmpPer10 = computeEffectiveOverchargeAmpPer10(snapshot) + eff.overchargeAmpPer10;
      const maxBonusPct = Math.round((overchargeBuffer / 10) * afterAmpPer10 * 100);
      const linkedSources: string[] = [];
      if (snapshot.runes.includes('rune_spring_surge')) linkedSources.push('泉眼涌流');
      if (snapshot.runes.includes('rune_echo_reservoir')) linkedSources.push('余韵蓄灵');
      if (hasOverchargeTide) linkedSources.push('蓄势潮涌');
      if (hasGateCrescendo) linkedSources.push('临关绝斩(≥60%满蓄)');
      const springIds = snapshot.heroes.filter((h) => h.terrain === 'spring').map((h) => h.id);
      if (linkedSources.length > 0) {
        return {
          text: `蓄势上限 +${overchargeBuffer}能（最高大招 +${maxBonusPct}%）· 已联动${linkedSources.join('+')}${springIds.length > 0 ? ` · 泉眼${springIds.length}名` : ''}`,
          tone: 'good',
        };
      }
      if (springIds.length > 0) {
        return {
          text: `蓄势上限 +${overchargeBuffer}能（最高大招 +${maxBonusPct}%）· 泉眼 ${springIds.length} 名${formatHeroNameList(springIds)}`,
          tone: 'good',
        };
      }
      return {
        text: `蓄势上限 +${overchargeBuffer}能（最高大招 +${maxBonusPct}%）· 搭泉眼/涌流更佳`,
        tone: 'good',
      };
    }
    if (eff.perfectUltAllyEnergy) {
      const allyCount = Math.max(0, teamCount - 1);
      if (allyCount === 0) {
        return { text: '需至少 2 名上阵英雄方可为友军充能', tone: 'warn' };
      }
      const hasStar4 = snapshot.synergies.some((s) => s.tag === '星' && s.activeTier >= 4);
      const cfSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（助异将4.5s内续接）' : '';
      return hasStar4
        ? {
            text: `每次绝机为 ${allyCount} 名友军各 +${eff.perfectUltAllyEnergy} 能（与星(4)共享2秒10能上限）${cfSuffix}`,
            tone: 'good',
          }
        : {
            text: `每次绝机为 ${allyCount} 名友军各 +${eff.perfectUltAllyEnergy} 能（共 +${allyCount * eff.perfectUltAllyEnergy} 能）${cfSuffix}`,
            tone: 'good',
          };
    }
    if (eff.ultDamageMult) {
      const curUlt = snapshot.runeBonuses.ultDamageMult;
      const nextUlt = curUlt + eff.ultDamageMult;
      const gateUltNote = hasGateCrescendo ? ' · 联动临关绝斩（≥60%后段享×1.20）' : '';
      return {
        text: `全队大招倍率 ×${curUlt.toFixed(2)}→×${nextUlt.toFixed(2)}（与绝机/蓄势乘算）${gateUltNote}`,
        tone: 'good',
      };
    }
    if (eff.perfectUltShield) {
      const curCap = computeEffectiveUltGateShieldCap(snapshot, 0);
      const nextCap = computeEffectiveUltGateShieldCap(snapshot, eff.maxGateShield ?? 0);
      const shieldSyn = snapshot.synergies.find((s) => s.tag === '盾' && s.activeTier >= 4);
      const hasBulwark = snapshot.runeBonuses.shieldedDamageMult > 1;
      let synergyNote = '每次绝机回+1盾';
      if (shieldSyn && hasBulwark) {
        synergyNote = `联动盾(${shieldSyn.activeTier})+玄垣持盾增伤`;
      } else if (shieldSyn) {
        synergyNote = `联动盾(${shieldSyn.activeTier})持盾增伤`;
      } else if (hasBulwark) {
        synergyNote = '联动玄垣反震+10%伤';
      }
      const fervorSuffix = hasBastionFervor ? ' · 联动玄盾激锋（持盾叠攻速/暴击）' : '';
      return {
        text: `当前 ${snapshot.gateShield}/${curCap} 盾 · 护盾上限 ${curCap}→${nextCap} · ${synergyNote}${fervorSuffix}`,
        tone: 'good',
      };
    }
    if (eff.waveStartEnergy) {
      const cfWaveSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（抢先铺首轮4.5s窗）' : '';
      if (threats.hasBoss) {
        return {
          text: `下波首领战 · 开波 ${teamCount} 名英雄各 +${eff.waveStartEnergy} 能，抢先蓄满破招${cfWaveSuffix}`,
          tone: 'good',
        };
      }
      if (threats.hasCharger || threats.hasBanner) {
        const threatLabel =
          threats.hasCharger && threats.hasBanner
            ? '冲阵/墨幡'
            : threats.hasCharger
              ? '冲阵角魅'
              : '墨幡魅';
        return {
          text: `下波含${threatLabel} · 开波 ${teamCount} 名英雄各 +${eff.waveStartEnergy} 能抢先手${cfWaveSuffix}`,
          tone: 'good',
        };
      }
      return {
        text: `开波全队 ${teamCount} 名各 +${eff.waveStartEnergy} 能量（共 +${teamCount * eff.waveStartEnergy} 能）${cfWaveSuffix}`,
        tone: 'good',
      };
    }
    if (eff.killEnergyBonus) {
      if (snapshot.synergyBonuses.killEnergyGrant > 0) {
        return {
          text: `击杀 +${eff.killEnergyBonus} 能（⚠已具影(4) +${snapshot.synergyBonuses.killEnergyGrant}/杀，共争1.5s/10能上限）`,
          tone: 'warn',
        };
      }
      const cfKillSuffix = hasCrossfireTempo ? ' · 抵连阵-6%回能税' : '';
      if (snapshot.weeklyMutators.includes('mut_horde_surge')) {
        return {
          text: `全队 ${teamCount} 名击杀 +${eff.killEnergyBonus} 能（叠墨潮 +2/杀，1.5s上限10能）${cfKillSuffix}`,
          tone: 'good',
        };
      }
      return {
        text: `全队 ${teamCount} 名击杀非召唤敌 +${eff.killEnergyBonus} 能（1.5s内上限10能）${cfKillSuffix}`,
        tone: 'good',
      };
    }

    // 7) Wave-aware tactical counter runes
    if (eff.vsFlyingDamageMult || eff.vsStealthDamageMult) {
      if (threats.hasFlying || threats.hasStealth) {
        const hasStealthDetect =
          snapshot.synergyBonuses.teamStealthDetect ||
          snapshot.heroes.some((h) => HERO_DEFS[h.id].canDetectStealth);
        const advice =
          threats.hasStealth && !hasStealthDetect
            ? '（缺反隐手）'
            : threats.hasFlying && highland === 0
              ? '（高台无人）'
              : '';
        return {
          text: `下波含飞行/潜行敌${advice} · 射程+8% / 对空+28% / 反隐+18%`,
          tone: 'good',
        };
      }
      return {
        text: `全队 ${teamCount} 名英雄射程+8% · 对空+28% / 反隐+18%`,
        tone: 'good',
      };
    }
    if (eff.shieldDamageBonus) {
      const curPen = computeTeamArmorPen(snapshot, 0);
      const curPenPct = Math.round(curPen * 100);
      const nextPenPct = Math.round(computeTeamArmorPen(snapshot, eff.armorPenetration ?? 0) * 100);
      const penCapNote = curPen >= 1 ? '（已满100%）' : curPen >= 0.85 ? '（上限100%）' : '';
      const gateShatterSuffix = hasGateCrescendo
        ? ' · 联动临关绝斩（≥60%后段叠1.50×碎盾）'
        : '';
      return threats.hasShield
        ? {
            text: `下波含墨盾敌 · 全队碎盾 +45% · 穿甲 ${curPenPct}%→${nextPenPct}%${penCapNote}${gateShatterSuffix}`,
            tone: 'good',
          }
        : {
            text: `全队 ${teamCount} 名英雄对墨盾伤 +45% · 穿甲 ${curPenPct}%→${nextPenPct}%${penCapNote}${gateShatterSuffix}`,
            tone: 'good',
          };
    }
    if (eff.vsDebuffedDamageMult) {
      const ids = snapshot.heroes.filter((h) => DEBUFF_HERO_IDS.has(h.id)).map((h) => h.id);
      const chainSuffix = hasChainDetonation ? ' · 联动蚀痕殉爆' : '';
      const statusDebuffSuffix = hasStatusAmplify
        ? ' · 联动蚀墨烈痕（破防时长+40%/直伤+10%）'
        : '';
      return ids.length > 0
        ? {
            text: `当前破甲/易伤手：${ids.length} 名${formatHeroNameList(ids)}（追击+14%）${chainSuffix}${statusDebuffSuffix}`,
            tone: 'good',
          }
        : { text: '当前无破甲/易伤英雄（需搭配起手破防将）', tone: 'warn' };
    }
    if (eff.perfectUltEchoBuffSec) {
      const hasOverchargeTide = snapshot.weeklyMutators.includes('mut_overcharge_tide');
      const curBuf = snapshot.heroes[0]
        ? Math.max(0, snapshot.heroes[0].maxOvercharge - snapshot.heroes[0].maxEnergy)
        : 40 + snapshot.runeBonuses.extraOvercharge + (hasOverchargeTide ? 25 : 0);
      const nextBuf = curBuf + (eff.extraOvercharge ?? 0);
      const ampNote =
        computeEffectiveOverchargeAmpPer10(snapshot) > 0
          ? hasOverchargeTide && snapshot.runeBonuses.overchargeAmpPer10 === 0
            ? '（联动蓄势潮涌）'
            : '（联动蓄势增伤）'
          : '';
      const cfEchoSuffix = hasCrossfireTempo
        ? ' · 联动连阵交锋（3s余韵叠+12%攻速/抵-6%能税）'
        : '';
      return {
        text: `溢出上限 +${curBuf}→+${nextBuf}${ampNote} · 绝机连携/≥4敌全队 3s +16%攻速/+20%回能${cfEchoSuffix}`,
        tone: 'good',
      };
    }
    if (eff.bossInterruptTeamEnergy) {
      const cfIntSuffix = hasCrossfireTempo ? ' · 联动连阵交锋（破招全队+15能续接4.5s窗）' : '';
      return threats.hasBoss || threats.hasElite
        ? {
            text: `下波含首领/精英 · 破招全队+${eff.bossInterruptTeamEnergy}能/3s易伤25% · 攻坚暴击+10%${cfIntSuffix}`,
            tone: 'good',
          }
        : {
            text: `首领破招全队+${eff.bossInterruptTeamEnergy}能/3s易伤25% · 对精英/首领+10%暴击${cfIntSuffix}`,
            tone: 'good',
          };
    }
    if (eff.highSynergyDmgBonus) {
      const activeHigh = snapshot.synergies.filter((s) => s.activeTier >= 4);
      const stacks = Math.min(3, activeHigh.length);
      if (stacks > 0) {
        const dmgPct = Math.round(stacks * eff.highSynergyDmgBonus * 100);
        const spdPct = Math.round(stacks * (eff.highSynergyAtkSpdBonus ?? 0) * 100);
        const tagsStr = activeHigh.map((s) => `${s.tag}(${s.activeTier})`).join('/');
        const capNote = activeHigh.length > 3 ? `（已达3层上限：${tagsStr}）` : `（${tagsStr}）`;
        return {
          text: `当前 ${activeHigh.length} 条高阶羁绊${capNote}：立刻 +${dmgPct}%伤 / +${spdPct}%攻速`,
          tone: 'good',
        };
      }
      return {
        text: '当前 0 条 4/6 阶羁绊（凑出 4 阶起每条 +6%伤/+4%攻速，上限 3 层）',
        tone: 'warn',
      };
    }
    if (eff.singleCritArmorPen) {
      const singleIds = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius === 0).map((h) => h.id);
      const curCritRaw = computeTeamCritChanceRaw(snapshot, 0);
      const curCritPct = Math.round(Math.min(0.95, curCritRaw) * 100);
      const nextCritPct = Math.round(Math.min(0.95, curCritRaw + (eff.critChance ?? 0)) * 100);
      const atCap = curCritRaw >= 0.95;
      const nextCritRaw = curCritRaw + (eff.critChance ?? 0);
      const nextOverCap = !atCap && nextCritRaw > 0.95;
      const execOverflow = hasExecutionWindow && !atCap && !nextOverCap && nextCritRaw + 0.15 > 0.95;
      const execSuffix = hasExecutionWindow
        ? atCap || nextCritRaw >= 0.95
          ? ' · 联动破壳斩势（≤45%血仅享+25%暴伤）'
          : execOverflow
            ? ' · 破壳斩势≤45%血+15%暴击将触95%上限'
            : ' · 联动破壳斩势（≤45%血再+15%暴击/+25%暴伤）'
        : '';
      if (singleIds.length === 0) {
        return {
          text: `当前无单体普攻英雄（仍享全队暴击 ${curCritPct}%→${nextCritPct}%）${execSuffix}`,
          tone: 'warn',
        };
      }
      return {
        text: `单体受益 ${singleIds.length} 名${formatHeroNameList(singleIds)}（暴击+20%穿甲/碎18%盾）· 暴击 ${curCritPct}%→${nextCritPct}%${atCap ? '（满上限）' : ''}${execSuffix}`,
        tone: atCap || nextOverCap || execOverflow ? 'warn' : 'good',
      };
    }
    if (eff.vsBossEliteDamageMult) {
      return threats.hasBoss || threats.hasElite
        ? { text: '下波含首领/精英 · 全队攻坚伤害 +20%', tone: 'good' }
        : { text: `全队 ${teamCount} 名英雄对精英与关底首领 +20%伤`, tone: 'good' };
    }
    if (eff.vsArmoredDamageMult) {
      const curPen = computeTeamArmorPen(snapshot, 0);
      const curPenPct = Math.round(curPen * 100);
      const nextPenPct = Math.round(computeTeamArmorPen(snapshot, eff.armorPenetration ?? 0) * 100);
      if (curPen >= 1) {
        return {
          text: `穿甲已满 100%（仍享对重甲 +15%伤）${threats.hasHeavyArmor ? ' · 下波含重甲/首领' : ''}`,
          tone: threats.hasHeavyArmor ? 'good' : 'warn',
        };
      }
      return threats.hasHeavyArmor
        ? {
            text: `下波含重甲/首领 · 穿甲 ${curPenPct}%→${nextPenPct}% · 对甲敌 +15%伤`,
            tone: 'good',
          }
        : {
            text: `全队穿甲 ${curPenPct}%→${nextPenPct}% · 对护甲敌 +15%伤`,
            tone: 'good',
          };
    }

    // 8) Conditional threshold & live team stat scaling runes
    if (eff.vsHighHpDamageMult) {
      const curPen = computeTeamArmorPen(snapshot, 0);
      const curPenPct = Math.round(curPen * 100);
      const nextPenPct = Math.round(computeTeamArmorPen(snapshot, eff.armorPenetration ?? 0) * 100);
      const penCapNote = curPen >= 1 ? '（已满100%）' : curPen >= 0.85 ? '（上限100%）' : '';
      const execSuffix = hasExecutionWindow ? ' · 联动破壳斩势（抵消≥70%护壳减伤）' : '';
      return {
        text: `≥75%血 +30%伤 · 全队穿甲 ${curPenPct}%→${nextPenPct}%${penCapNote}${execSuffix}`,
        tone: 'good',
      };
    }
    if (eff.vsLowHpDamageMult) {
      const curAtkPct = Math.round((computeTeamAttackSpeedMult(snapshot, 0) - 1) * 100);
      const nextAtkPct = Math.round(
        (computeTeamAttackSpeedMult(snapshot, eff.attackSpeedMult ?? 0) - 1) * 100,
      );
      const shadowNote = snapshot.synergyBonuses.lowHpDamageMult > 1 ? '（叠影2斩血）' : '';
      const execSuffix = hasExecutionWindow ? ' · 联动破壳斩势（≤45%叠+28%伤）' : '';
      const gateLowSuffix = hasGateCrescendo ? ' · 联动临关绝斩（≥60%后段残血收割）' : '';
      return {
        text: `≤45%血 +36%伤${shadowNote} · 全队攻速 +${curAtkPct}%→+${nextAtkPct}%${execSuffix}${gateLowSuffix}`,
        tone: 'good',
      };
    }
    if (eff.critChance) {
      const curCritRaw = computeTeamCritChanceRaw(snapshot, 0);
      const curCritPct = Math.round(Math.min(0.95, curCritRaw) * 100);
      const nextCritPct = Math.round(Math.min(0.95, curCritRaw + eff.critChance) * 100);
      const atCritCap = curCritRaw >= 0.95;
      const nextCritRaw = curCritRaw + eff.critChance;
      const nearCritCap = !atCritCap && (curCritRaw >= 0.85 || nextCritRaw > 0.95);
      const execCritOverflow =
        hasExecutionWindow && !atCritCap && !nearCritCap && nextCritRaw + 0.15 > 0.95;
      const execCritSuffix = hasExecutionWindow
        ? atCritCap || nextCritRaw >= 0.95
          ? ' · 联动破壳斩势（≤45%血仅享+25%暴伤）'
          : execCritOverflow || (nearCritCap && nextCritRaw + 0.15 > 0.95)
            ? ' · 破壳斩势≤45%血+15%暴击将触95%上限'
            : ' · 联动破壳斩势（≤45%血再+15%暴击/+25%暴伤）'
        : '';
      const innateCritIds = snapshot.heroes
        .filter((h) => h.id === 'yingfeng' || h.id === 'moxiao')
        .map((h) => h.id);
      const innateSuffix =
        innateCritIds.length > 0 ? ` · 自带暴击${formatHeroNameList(innateCritIds)}` : '';

      if (eff.critDamageBonus) {
        const curCritMult = snapshot.synergyBonuses.critMult + snapshot.runeBonuses.critDamageBonus;
        const nextCritMult = curCritMult + eff.critDamageBonus;
        if (atCritCap) {
          return {
            text: `⚠全队暴击已满95%上限（仍享暴伤 ${curCritMult.toFixed(2)}×→${nextCritMult.toFixed(2)}×）${innateSuffix}${execCritSuffix}`,
            tone: 'warn',
          };
        }
        if (nearCritCap || execCritOverflow) {
          return {
            text: `全队暴击 ${curCritPct}%→${nextCritPct}%${nearCritCap ? '（近95%上限）' : ''} · 暴伤 ${curCritMult.toFixed(2)}×→${nextCritMult.toFixed(2)}×${innateSuffix}${execCritSuffix}`,
            tone: 'warn',
          };
        }
        return {
          text: `全队暴击 ${curCritPct}%→${nextCritPct}% · 暴伤 ${curCritMult.toFixed(2)}×→${nextCritMult.toFixed(2)}×${innateSuffix}${execCritSuffix}`,
          tone: 'good',
        };
      }

      // rune_keen_blade (attackSpeedMult + critChance + armorPenetration)
      const curAtkPct = Math.round((computeTeamAttackSpeedMult(snapshot, 0) - 1) * 100);
      const nextAtkPct = Math.round(
        (computeTeamAttackSpeedMult(snapshot, eff.attackSpeedMult ?? 0) - 1) * 100,
      );
      const curPenPct = Math.round(computeTeamArmorPen(snapshot, 0) * 100);
      const nextPenPct = Math.round(computeTeamArmorPen(snapshot, eff.armorPenetration ?? 0) * 100);
      const capWarn = atCritCap ? '（⚠暴击已满95%上限）' : nearCritCap ? '（近95%暴击上限）' : '';
      return {
        text: `暴击 ${curCritPct}%→${nextCritPct}%${capWarn} · 攻速 +${curAtkPct}%→+${nextAtkPct}% · 穿甲 ${curPenPct}%→${nextPenPct}%${innateSuffix}${execCritSuffix}`,
        tone: atCritCap || nearCritCap || execCritOverflow ? 'warn' : 'good',
      };
    }
    if (eff.aoeRadiusMult) {
      const splashIds = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius > 0).map((h) => h.id);
      const pct = Math.round(eff.aoeRadiusMult * 100);
      return splashIds.length > 0
        ? {
            text: `溅射受益：${splashIds.length} 名${formatHeroNameList(splashIds)} · 全队大招范围+${pct}%`,
            tone: 'good',
          }
        : {
            text: `当前无溅射普攻 · 仍享全队大招范围+${pct}%（${teamCount} 名）`,
            tone: 'neutral',
          };
    }
    if (eff.globalRangeMult) {
      const shortRangeIds = snapshot.heroes.filter((h) => HERO_DEFS[h.id].range <= 205).map((h) => h.id);
      const curRangePct = Math.round((snapshot.runeBonuses.globalRangeMult - 1) * 100);
      const nextRangePct = Math.round((snapshot.runeBonuses.globalRangeMult + eff.globalRangeMult - 1) * 100);
      const parts = [`全队射程 +${curRangePct}%→+${nextRangePct}%`];
      if (shortRangeIds.length > 0) {
        parts.push(`短手受益 ${shortRangeIds.length} 名${formatHeroNameList(shortRangeIds)}`);
      }
      if (threats.hasFlying) {
        parts.push('下波含飞行敌，提前拦截');
      } else if (shortRangeIds.length === 0) {
        parts.push(`${teamCount} 名跨弯道提前拦截`);
      }
      return { text: parts.join(' · '), tone: 'good' };
    }
    if (eff.attackSpeedMult) {
      const curAtkPct = Math.round((computeTeamAttackSpeedMult(snapshot, 0) - 1) * 100);
      const nextAtkPct = Math.round(
        (computeTeamAttackSpeedMult(snapshot, eff.attackSpeedMult) - 1) * 100,
      );
      const hasBlade4 = snapshot.synergies.some((s) => s.tag === '锋' && s.activeTier >= 4);
      return {
        text: hasBlade4
          ? `全队攻速 +${curAtkPct}%→+${nextAtkPct}% · 加速触发锋(4)连斩与普攻回能`
          : `全队攻速 +${curAtkPct}%→+${nextAtkPct}% · 同步加快普攻回能`,
        tone: 'good',
      };
    }
    if (eff.globalDamageMult) {
      const curMult = snapshot.runeBonuses.globalDamageMult;
      const nextMult = curMult + eff.globalDamageMult;
      return {
        text: `全队 ${teamCount} 名直击与大招 ×${curMult.toFixed(2)}→×${nextMult.toFixed(2)}（+14%，不含灼烧DoT）`,
        tone: 'good',
      };
    }

    return {
      text: `全队 ${teamCount} 名英雄立即生效`,
      tone: 'good',
    };
  }

  if (choice.kind === 'pact' && choice.pactId) {
    switch (choice.pactId) {
      case 'pact_star_ascend':
        return choice.willStarUp !== null
          ? { text: `立刻提升主力至 ${choice.willStarUp}★`, tone: 'good' }
          : { text: '全员已 3★ · 转为全队伤 +22%', tone: 'good' };
      case 'pact_tag_imprint': {
        const delta = choice.synergyDeltas[0];
        if (!delta) {
          return { text: '六脉已满 6 阶 · 转为全队伤 +15%', tone: 'good' };
        }
        return delta.activatesTier > 0
          ? { text: `立即激活 ${delta.tag}(${delta.activatesTier}) 阶羁绊`, tone: 'good' }
          : { text: `「${delta.tag}」计数 ${delta.fromCount}→${delta.toCount}（差${delta.missingForNext}进下阶）`, tone: 'good' };
      }
      case 'pact_overdrive_ult': {
        const curMult = computePerfectUltMult(snapshot, 0);
        const nextMult = computePerfectUltMult(snapshot, 0.35);
        const mutNotes: string[] = [];
        if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
          mutNotes.push('联动连阵交锋(+22%/返10能)');
        }
        if (snapshot.weeklyMutators.includes('mut_gate_crescendo')) {
          mutNotes.push('联动临关绝斩(≥60%叠1.50×碎盾)');
        }
        const mutSuffix = mutNotes.length > 0 ? ` · ${mutNotes.join(' · ')}` : '';
        return {
          text: `破阵绝机 ${curMult.toFixed(2)}×→${nextMult.toFixed(2)}× · 大招碎盾 2.2×${mutSuffix}`,
          tone: 'good',
        };
      }
      case 'pact_gate_fortify': {
        const afterHp = Math.min(snapshot.maxBaseHp, snapshot.baseHp + 5);
        const hpStr =
          afterHp > snapshot.baseHp
            ? `阵眼 ${snapshot.baseHp}→${afterHp}/${snapshot.maxBaseHp}`
            : '阵眼已满血';
        const curStart = computeEffectiveWaveStartShield(snapshot, 0, 0);
        const nextStart = computeEffectiveWaveStartShield(snapshot, 2, 4);
        const curCap = computeEffectiveUltGateShieldCap(snapshot, 0, 0);
        const nextCap = computeEffectiveUltGateShieldCap(snapshot, 4, 0);
        return {
          text: `${hpStr} · 每波盾 ${curStart}→${nextStart} / 上限 ${curCap}→${nextCap}`,
          tone: afterHp > snapshot.baseHp ? 'good' : 'neutral',
        };
      }
      case 'pact_spirit_reforge': {
        const cfNote = snapshot.weeklyMutators.includes('mut_crossfire_tempo')
          ? ' · 联动连阵交锋（反超-6%回能税）'
          : '';
        return {
          text: `重随 ${snapshot.rerolls}→${snapshot.rerolls + 3} · 全队回能永久 +15%${cfNote}`,
          tone: 'good',
        };
      }
      case 'pact_ember_frenzy': {
        let existingStacks = 0;
        for (let i = 0; i < snapshot.endlessPacts.length; i++) {
          if (snapshot.endlessPacts[i] === 'pact_ember_frenzy') existingStacks += 1;
        }
        const curDurPct = Math.min(105, existingStacks * 35);
        const nextDurPct = Math.min(105, (existingStacks + 1) * 35);
        const durGain = nextDurPct - curDurPct;
        const durText =
          durGain > 0
            ? `灼烧/易伤时长 +${durGain}%`
            : `灼烧/易伤已达+${nextDurPct}%上限`;
        const afterMax =
          snapshot.maxBaseHp > 5 ? Math.max(5, snapshot.maxBaseHp - 3) : snapshot.maxBaseHp;
        const afterHp = Math.min(snapshot.baseHp, afterMax);
        const curCritRaw = computeTeamCritChanceRaw(snapshot, 0);
        const curCritPct = Math.round(Math.min(0.95, curCritRaw) * 100);
        const nextCritPct = Math.round(Math.min(0.95, curCritRaw + 0.14) * 100);
        const critCapped = curCritRaw >= 0.95;
        const critText = critCapped
          ? '暴击 95%（满上限）'
          : `暴击 ${curCritPct}%→${nextCritPct}%${nextCritPct >= 95 ? '（满上限）' : ''}`;
        const lowCap = afterMax <= 8;
        const gateBurnNote = snapshot.weeklyMutators.includes('mut_gate_crescendo')
          ? ' · 联动临关绝斩（延长免前段减伤灼烧DoT）'
          : '';
        return {
          text: `${critText} & ${durText} · 阵眼上限 ${snapshot.maxBaseHp}→${afterMax}（现 ${afterHp}）${gateBurnNote}`,
          tone: lowCap || critCapped ? 'warn' : 'good',
        };
      }
      case 'pact_frost_shatter': {
        const enablers = snapshot.heroes.filter(
          (h) =>
            FROST_CONTROL_HERO_IDS.has(h.id) ||
            h.id === 'jinge' ||
            h.id === 'moyu' ||
            h.id === 'chiwei' ||
            h.id === 'xuanpan' ||
            h.id === 'moxiao',
        ).length;
        const frostHeartWarn =
          snapshot.endlessAffixes.includes('frost_heart') ||
          snapshot.nextEndlessAffixes.includes('frost_heart');
        const hasFrostEnabler = snapshot.heroes.some((h) => FROST_CONTROL_HERO_IDS.has(h.id));
        const hasStatusAmp = snapshot.weeklyMutators.includes('mut_status_amplify');
        const statusPactNote = hasStatusAmp
          ? hasFrostEnabler
            ? ' · ⚠ 蚀墨烈痕敌控抗+15%'
            : enablers > 0
              ? ' · 联动蚀墨烈痕破防+40%'
              : ''
          : '';
        if (enablers === 0) {
          return {
            text: '⚠ 场上 0 名控场/破甲手（+25%伤暂未触发）',
            tone: 'warn',
          };
        }
        return {
          text: frostHeartWarn
            ? `场上有 ${enablers} 名控场/破甲手 · 注意冰心抗脉轮次${statusPactNote}`
            : `场上有 ${enablers} 名控场/破甲手享 +25% 伤 & 破招返 35% 能${statusPactNote}`,
          tone: enablers >= 2 && !frostHeartWarn ? 'good' : 'neutral',
        };
      }
      case 'pact_terrain_resonance': {
        const idealCount = snapshot.heroes.filter((h) =>
          isSlotIdealResonant(snapshot, h.slotIndex),
        ).length;
        const idealResPactNote =
          snapshot.weeklyMutators.includes('mut_ideal_resonance') && idealCount > 0
            ? ' · 联动地脉同调（绝配+12%暴击/+15%穿甲/+10%回能）'
            : '';
        return {
          text: `当前 ${idealCount}/${snapshot.heroes.length} 名英雄处绝配地形 · 攻速 +15% & 地形加成 +50%${idealResPactNote}`,
          tone: idealCount >= 3 ? 'good' : 'neutral',
        };
      }
      case 'pact_dual_echo': {
        let existingStacks = 0;
        for (let i = 0; i < snapshot.endlessPacts.length; i++) {
          if (snapshot.endlessPacts[i] === 'pact_dual_echo') existingStacks += 1;
        }
        const curCap = computeEffectiveUltGateShieldCap(snapshot, 0, 0);
        const afterCap = computeEffectiveUltGateShieldCap(snapshot, 0, 1);
        const hasAftershockMut = snapshot.weeklyMutators.includes('mut_aftershock_pulse');
        const mutBase = hasAftershockMut ? 0.3 : 0;
        const curPactRatio =
          existingStacks > 0 ? Math.min(0.8, 0.32 + (existingStacks - 1) * 0.24) : 0;
        const nextPactRatio = Math.min(0.8, 0.32 + existingStacks * 0.24);
        const curTotalPct = Math.round(Math.min(1, mutBase + curPactRatio) * 100);
        const nextTotalPct = Math.round(Math.min(1, mutBase + nextPactRatio) * 100);
        const curRefund = Math.min(14, existingStacks * 8);
        const nextRefund = Math.min(14, (existingStacks + 1) * 8);
        if (nextTotalPct <= curTotalPct && nextRefund <= curRefund) {
          const capPenalty =
            afterCap < curCap ? `仅扣盾上限 ${curCap}→${afterCap}` : `盾上限已触底(${curCap})且无新增收益`;
          return {
            text: `⚠ 余震(${curTotalPct}%)与返能(${curRefund})均已满上限 · ${capPenalty}`,
            tone: 'warn',
          };
        }
        const cfEchoNote = snapshot.weeklyMutators.includes('mut_crossfire_tempo')
          ? ' · 联动连阵交锋（返能续接4.5s窗）'
          : '';
        const text = hasAftershockMut
          ? `绝机≥3敌合并余震 ${curTotalPct}%→${nextTotalPct}%（含震波30%，上限100%）& 返 ${nextRefund} 能 · 盾上限 ${curCap}→${afterCap}${cfEchoNote}`
          : `绝机≥3敌触发 ${nextTotalPct}% 破甲余震（碎盾 1.5×）& 返 ${nextRefund} 能 · 盾上限 ${curCap}→${afterCap}${cfEchoNote}`;
        return {
          text,
          tone: afterCap <= 2 && snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.5) ? 'warn' : 'good',
        };
      }
      case 'pact_blood_forge': {
        let existingStacks = 0;
        for (let i = 0; i < snapshot.endlessPacts.length; i++) {
          if (snapshot.endlessPacts[i] === 'pact_blood_forge') existingStacks += 1;
        }
        const nextStacks = existingStacks + 1;
        const nextPct = nextStacks * 28;
        const nextInterruptEnergy = Math.min(20, nextStacks * 10);
        const nextTwinWave = Math.max(50, Math.ceil(snapshot.wave / 10) * 10);
        const nearTwin = nextTwinWave - snapshot.wave <= 4;
        return {
          text: nearTwin
            ? `对精英/首领 +${nextPct}% 伤 & 破招全队+${nextInterruptEnergy}能/+${nextStacks}命（直克第 ${nextTwinWave} 波双王！）`
            : `对精英/首领 +${nextPct}% 伤 & 破招全队+${nextInterruptEnergy}能/+${nextStacks}命`,
          tone: 'good',
        };
      }
    }
  }

  return { text: '', tone: 'neutral' };
}

/**
 * Produces de-duplicated synergy delta chips: hides noisy unchanged muted chips when a hero
 * adds zero synergy count, replacing them with one concise reason chip instead.
 */
export function computeRewardDeltaChips(
  choice: RewardChoice,
  snapshot: SimSnapshot,
): RewardDeltaChip[] {
  if (choice.synergyDeltas.length === 0) return [];

  const anyChanged = choice.synergyDeltas.some((d) => d.toCount > d.fromCount);
  if (!anyChanged && choice.kind === 'hero' && choice.heroId) {
    if (choice.willStarUp !== null) {
      return [];
    }
    const alreadyOnBoard = snapshot.heroes.some((h) => h.id === choice.heroId);
    const hasEmptySlot = snapshot.slots.some((s) => s === null);
    if (alreadyOnBoard) {
      return [{ label: '同名不叠羁绊', kind: 'note' }];
    }
    if (!hasEmptySlot) {
      return [{ label: '入备战席（暂不计羁绊）', kind: 'note' }];
    }
  }

  const chips: RewardDeltaChip[] = [];
  for (let i = 0; i < choice.synergyDeltas.length; i++) {
    const d = choice.synergyDeltas[i]!;
    if (d.activatesTier > 0) {
      chips.push({
        label: `${d.tag} ${d.fromCount}→${d.toCount} · 启${d.activatesTier}阶!`,
        kind: 'activated',
      });
    } else if (d.toCount > d.fromCount && d.missingForNext > 0) {
      chips.push({
        label: `${d.tag} ${d.fromCount}→${d.toCount}（差${d.missingForNext}）`,
        kind: 'progress',
      });
    } else if (d.toCount > d.fromCount) {
      chips.push({
        label: `${d.tag} ${d.fromCount}→${d.toCount}`,
        kind: 'progress',
      });
    }
  }
  return chips;
}

function getRuneCaveatLine(runeId: RuneId, snapshot: SimSnapshot): string {
  const sat = getAscensionEnergySaturation(snapshot);
  const satAdvice = sat.saturated ? '转选单发大招/攻坚增伤更优' : '';
  switch (runeId) {
    case 'rune_ult_tri_refund':
      return sat.saturated
        ? `转选单发大招/攻坚增伤更优；与绝机22%返能取高值不叠加`
        : '仅非散阵触发；与绝机22%返能取高值不叠加';
    case 'rune_spring_surge':
      if (!sat.saturated) return '';
      return snapshot.runes.includes('rune_overcharge_amp') ||
        snapshot.weeklyMutators.includes('mut_overcharge_tide')
        ? `${satAdvice}（蓄势+10仍可转伤）`
        : satAdvice;
    case 'rune_wave_charge':
      return satAdvice;
    case 'rune_overcharge_amp': {
      const hasOverchargeTide = snapshot.weeklyMutators.includes('mut_overcharge_tide');
      const overchargeBuffer = snapshot.heroes[0]
        ? Math.max(0, snapshot.heroes[0].maxOvercharge - snapshot.heroes[0].maxEnergy)
        : 40 + snapshot.runeBonuses.extraOvercharge + (hasOverchargeTide ? 25 : 0);
      const afterAmpPer10 = computeEffectiveOverchargeAmpPer10(snapshot) + 0.06;
      const maxPct = Math.round((overchargeBuffer / 10) * afterAmpPer10 * 100);
      return `满能继续蓄势按0.8×积攒，满蓄最高+${maxPct}%；早放/冲突清空蓄势`;
    }
    case 'rune_combo_chain':
      return sat.saturated
        ? `与星(4)共享2秒+10能上限（${formatWindowSecLabel(sat.windowSec)}s震荡期优先补单发伤）`
        : '与星(4)共享2秒内友军最多+10能上限';
    case 'rune_kill_siphon':
      return sat.saturated
        ? `${satAdvice}；仅击杀非召唤敌触发（1.5秒上限10能）`
        : '仅击杀非召唤敌触发；1.5秒单人上限10能';
    case 'rune_burn_spread':
      return '引爆伤害有波次上限（基础55）并传染灼烧';
    case 'rune_ink_weight':
      return '仅直伤与大招生效，不增灼烧DoT';
    case 'rune_burn_catalyst':
      return '仅直伤追击生效，不增灼烧DoT';
    case 'rune_execute_seal':
      return '仅非首领生效；不叠加影(6)18%斩杀';
    case 'rune_ink_breaker':
      return '仅直击与大招碎盾生效，不含灼烧';
    case 'rune_craft_ledger':
      return '仅直伤/大招生效，上限+12%（8符封顶）';
    case 'rune_interrupt_surge':
      return '破招易伤可作连携起手；暴击仍受95%总上限约束';
    case 'rune_mirror_harmony':
      return '仅统计4阶与6阶羁绊（上限3条）；增伤不含灼烧DoT';
    case 'rune_pierce_afterburn':
      return '碎盾/额外穿甲仅单体普攻暴击生效（保底碎12盾）';
    case 'rune_echo_reservoir':
      return sat.saturated
        ? `需无冲突破阵绝机触发（${formatWindowSecLabel(sat.windowSec)}s震荡期优先补单发伤）`
        : '需无灵脉冲突的破阵绝机触发，重复触发刷新3秒时长';
    case 'rune_choke_knock':
      return snapshot.weeklyMutators.includes('mut_gate_crescendo')
        ? '临关绝斩前段<42%直伤-20%，避免过早击退把敌群推回减伤区'
        : '';
    case 'rune_first_strike':
      return snapshot.weeklyMutators.includes('mut_gate_crescendo')
        ? '临关绝斩前段<42%直伤-20%会抵消开场增伤，打后段≥60%满血首领/精英更佳'
        : '';
    default:
      return '';
  }
}

function computeRewardFitTag(
  choice: RewardChoice,
  snapshot: SimSnapshot,
  impact: RewardImpactPill,
): RewardCardDisplay['fitTag'] {
  const activated = choice.synergyDeltas.filter((d) => d.activatesTier > 0);
  if (choice.willStarUp !== null) {
    return { label: `★ 合${choice.willStarUp}星`, tone: 'spike' };
  }
  if (activated.length >= 2) {
    return { label: '✦ 双启羁绊', tone: 'spike' };
  }
  if (activated.length === 1) {
    return { label: '✦ 启羁绊', tone: 'spike' };
  }

  if (impact.tone === 'warn') {
    if (choice.kind === 'hero') {
      const hasEmptySlot = snapshot.slots.some((s) => s === null);
      if (!hasEmptySlot) {
        return snapshot.bench.length >= 6
          ? { label: '⚠ 备战已满', tone: 'warn' }
          : { label: '⚠ 入备战席', tone: 'warn' };
      }
      const alreadyOnBoard = Boolean(
        choice.heroId && snapshot.heroes.some((h) => h.id === choice.heroId),
      );
      return alreadyOnBoard
        ? { label: '⚠ 同名凑星', tone: 'warn' }
        : { label: '⚠ 绝配已满', tone: 'warn' };
    }
    if (choice.kind === 'pact') {
      if (choice.pactId === 'pact_frost_shatter') {
        return { label: '⚠ 缺前置', tone: 'warn' };
      }
      if (choice.pactId === 'pact_dual_echo') {
        if (impact.text.includes('满上限')) {
          return { label: '⚠ 收益满限', tone: 'warn' };
        }
        return { label: '⚠ 盾限告急', tone: 'warn' };
      }
      if (choice.pactId === 'pact_ember_frenzy') {
        const afterMax = Math.max(5, snapshot.maxBaseHp - 3);
        if (afterMax > 8 && impact.text.includes('满上限')) {
          return { label: '⚠ 暴击满限', tone: 'warn' };
        }
      }
      return { label: '⚠ 血限告急', tone: 'warn' };
    }
    if (choice.kind === 'rune' && choice.runeId) {
      const runeId = choice.runeId;
      if (impact.text.includes('回能已饱和')) {
        return { label: '⚠ 回能已饱和', tone: 'warn' };
      }
      if (runeId === 'rune_blood_pact') {
        return { label: '⚠ 未达血线', tone: 'warn' };
      }
      if (runeId === 'rune_jade_repair') {
        if (
          !impact.text.includes('满血') &&
          (impact.text.includes('背水破釜') || impact.text.includes('已达上限'))
        ) {
          return { label: '⚠ 护盾无增', tone: 'warn' };
        }
        return { label: '⚠ 满血溢出', tone: 'warn' };
      }
      if (
        runeId === 'rune_execute_seal' ||
        runeId === 'rune_crit_edge' ||
        runeId === 'rune_keen_blade' ||
        runeId === 'rune_kill_siphon' ||
        runeId === 'rune_ult_tri_refund' ||
        runeId === 'rune_pierce_stone' ||
        (runeId === 'rune_pierce_afterburn' && !impact.text.startsWith('当前无单体')) ||
        Boolean(RUNE_DEFS[runeId].effects.bonusTag)
      ) {
        return { label: '⚠ 收益溢出', tone: 'warn' };
      }
    }
    return { label: '⚠ 缺前置', tone: 'warn' };
  }

  if (impact.tone === 'neutral') {
    return { label: '· 过渡可用', tone: 'neutral' };
  }

  if (impact.text.includes('下波含') || impact.text.includes('下波首领')) {
    return { label: '✓ 克制下波', tone: 'good' };
  }
  if (choice.kind === 'hero') {
    if (choice.synergyDeltas.some((d) => d.toCount > d.fromCount && d.missingForNext === 1)) {
      return { label: '✓ 差1启绊', tone: 'good' };
    }
    return { label: '✓ 立即可用', tone: 'good' };
  }
  if (choice.kind === 'pact') {
    return { label: '✓ 绝配阵容', tone: 'good' };
  }
  if (choice.kind === 'rune' && choice.runeId) {
    const eff = RUNE_DEFS[choice.runeId].effects;
    const isArchetypeOrTerrain = Boolean(
      eff.highlandDamageBonus ||
        eff.highlandExtraRange ||
        eff.chokeExtraAoe ||
        eff.springExtraEnergy ||
        eff.burnDamageMult ||
        eff.extraBurnExplodeRatio ||
        eff.vsBurningDamageMult ||
        eff.controlDurationMult ||
        eff.vsControlledDamageMult ||
        eff.vsDebuffedDamageMult ||
        eff.vsUltSetupDamageMult ||
        eff.shieldedDamageMult ||
        eff.singleCritArmorPen ||
        eff.highSynergyDmgBonus ||
        eff.knockbackMult ||
        eff.splashSecondaryBonus ||
        eff.highStarDamageMult,
    );
    const hasSynergyLink =
      impact.text.includes('吃满') ||
      impact.text.includes('联动') ||
      impact.text.includes('立刻生效') ||
      impact.text.includes('立刻 +10%伤') ||
      impact.text.includes('高阶羁绊') ||
      impact.text.includes('锋(4)') ||
      impact.text.includes('叠影2') ||
      impact.text.includes('已达+12%上限') ||
      (isArchetypeOrTerrain && /[2-9] 名/.test(impact.text));
    if (hasSynergyLink) {
      return { label: '✓ 绝配阵容', tone: 'good' };
    }
  }
  return { label: '✓ 立即可用', tone: 'good' };
}

/**
 * Formats 2-second scannable card display layers for hud.ts:
 * - Splits verbose synergy-tier activation headlines into compact headline + tierBonusLine
 * - Replaces noisy 19-rune RUNE_DETAIL_KEYWORDS desc dumps with strictly <=1 genuine caveatLine
 * - Provides concise hero passive summaries without duplicating ultShort
 * - Surfaces a single instant-scan verdict fitTag
 */
export function formatRewardCardDisplay(
  choice: RewardChoice,
  snapshot: SimSnapshot,
): RewardCardDisplay {
  const impact = computeRewardImpact(choice, snapshot);
  const activated = choice.synergyDeltas.filter((d) => d.activatesTier > 0);
  const fitTag = computeRewardFitTag(choice, snapshot, impact);

  if (choice.kind === 'rune' && choice.runeId) {
    const def = RUNE_DEFS[choice.runeId];
    let headline = def.shortEffect;
    let tierBonusLine = '';

    if (activated.length > 0) {
      tierBonusLine = activated
        .map((d) => formatConciseSynergyTierBonus(d.tag, d.activatesTier as 2 | 4 | 6))
        .join(' / ');
    } else if (choice.headline.includes(' · 启「')) {
      const splitIdx = choice.headline.indexOf(' · 启「');
      const left = choice.headline.slice(0, splitIdx).trim();
      const right = choice.headline.slice(splitIdx + 3).trim();
      headline = left.length > 0 && left.length <= 34 ? left : def.shortEffect;
      tierBonusLine = right;
    } else if (choice.headline && choice.headline.length <= 34) {
      headline = choice.headline;
    }

    return {
      headline,
      tierBonusLine,
      caveatLine: getRuneCaveatLine(choice.runeId, snapshot),
      fitTag,
    };
  }

  if (choice.kind === 'hero' && choice.heroId) {
    const def = HERO_DEFS[choice.heroId];
    let headline = choice.headline || `${def.tags.join(' / ')} · 大招「${def.ultName}」`;
    let tierBonusLine = '';

    if (choice.willStarUp !== null) {
      if (activated.length > 0) {
        tierBonusLine = activated
          .map((d) => formatConciseSynergyTierBonus(d.tag, d.activatesTier as 2 | 4 | 6))
          .join(' / ');
      }
    } else if (activated.length >= 2) {
      headline = `双启 ${activated.map((d) => `${d.tag}(${d.activatesTier})`).join('+')} · ${def.ultName}`;
      tierBonusLine = activated
        .map((d) => formatConciseSynergyTierBonus(d.tag, d.activatesTier as 2 | 4 | 6))
        .join(' / ');
    } else if (activated.length === 1) {
      const act = activated[0]!;
      const tierLabel = SYNERGY_DEFS[act.tag].tiers.find((t) => t.tier === act.activatesTier)?.label ?? '';
      headline = `启 ${act.tag}(${act.activatesTier})「${tierLabel}」· ${def.ultName}`;
      tierBonusLine = formatConciseSynergyTierBonus(act.tag, act.activatesTier as 2 | 4 | 6);
    } else if (choice.headline.startsWith('启「') && choice.headline.includes('：')) {
      const colonIdx = choice.headline.indexOf('：');
      headline = `${choice.headline.slice(0, colonIdx)} · ${def.ultName}`;
      tierBonusLine = choice.headline.slice(colonIdx + 1).trim();
    }

    return {
      headline,
      tierBonusLine,
      caveatLine: HERO_CONCISE_PASSIVE[choice.heroId],
      fitTag,
    };
  }

  if (choice.kind === 'pact' && choice.pactId) {
    const tierBonusLine =
      activated.length > 0
        ? activated
            .map((d) => formatConciseSynergyTierBonus(d.tag, d.activatesTier as 2 | 4 | 6))
            .join(' / ')
        : '';
    let caveatLine = '';
    if (choice.subline.startsWith('代价：')) {
      const dotIdx = choice.subline.indexOf(' · ');
      caveatLine = dotIdx > 0 ? choice.subline.slice(0, dotIdx).trim() : choice.subline;
    }
    return {
      headline: choice.headline,
      tierBonusLine,
      caveatLine,
      fitTag,
    };
  }

  return {
    headline: choice.headline,
    tierBonusLine: '',
    caveatLine: '',
    fitTag,
  };
}
