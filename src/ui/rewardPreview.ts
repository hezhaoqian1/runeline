import {
  ENDLESS_AFFIX_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  SYNERGY_DEFS,
  generateEndlessWave,
  getEndlessCycleRange,
  getHeroTerrainFit,
  getMapDef,
  getTerrainBonus,
  getWaveDef,
  isValidEndlessAffixId,
  type EndlessAffixId,
  type HeroId,
  type MapId,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
  type Tag,
  type TerrainType,
  type WaveDef,
} from '../sim';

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
  yingfeng: { role: '破隐单点', ultShort: '大招「追影七绝」· 195无视甲爆发+易伤20%' },
  xuanpan: { role: '击退充能', ultShort: '大招「磐鼓齐鸣」· 105群伤+击退+全队回能8+1盾' },
  moyu: { role: '破甲易伤', ultShort: '大招「幽炉锁煞」· 95群伤+击退+4.0s易伤破甲阵（起手）' },
  yexing: { role: '暗影易伤', ultShort: '大招「星陨暗潮」· 135群伤+3.5s易伤30%影印（起手）' },
  shuangzhu: { role: '冰火双控', ultShort: '大招「冰火封途」· 110群伤+1.0s群冰+灼烧+3s冰印（起手）' },
  chiwei: { role: '溅射破甲', ultShort: '大招「焚岳横扫」· 140破甲3.5s+灼烧，中≥3敌返20能' },
  qingsuo: { role: '织盾充能', ultShort: '大招「星盾织幕」· 120群伤+3.2s易伤25%+1盾+友军回能4（起手）' },
  xueya: { role: '对空反隐', ultShort: '大招「霜羽掠影」· 155领跑群伤(对空/隐+30%)+2.5s轻减速' },
  moxiao: { role: '破甲暴击', ultShort: '大招「裂甲断音」· 145无视甲(破甲/易伤+25%)+3.5s破甲' },
  chigang: { role: '守关双盾', ultShort: '大招「赤鼎焚疆」· 120群伤(已灼烧+25%)+4s灼烧，焚群筑2盾' },
};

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
    eff.vsUltSetupDamageMult
  ) {
    return '大招连携';
  }
  if (
    eff.vsFlyingDamageMult ||
    eff.vsStealthDamageMult ||
    eff.shieldDamageBonus ||
    eff.vsDebuffedDamageMult ||
    eff.vsBossEliteDamageMult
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

export interface DraftCandidatePreview {
  readonly recTerrain: TerrainType;
  readonly recTerrainLabel: string;
  readonly mapTerrainSlots: number;
  readonly role: string;
  readonly ultShort: string;
  readonly activatesTags: readonly Tag[];
  readonly isDoubleSynergy: boolean;
  readonly synergyPillText: string;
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
 * exact map terrain slot count for its ideal terrain, verified role/ult summary,
 * and live synergy activation preview given currently picked heroes.
 */
export function computeDraftCandidatePreview(
  heroId: HeroId,
  pickedIds: readonly HeroId[],
  mapId: MapId,
): DraftCandidatePreview {
  const recTerrain = recommendedTerrainType(heroId);
  const recTerrainLabel = getTerrainBonus(recTerrain).label;
  const mapTerrainSlots = getMapDef(mapId).slots.filter((s) => s.terrain === recTerrain).length;
  const summary = HERO_CARD_SUMMARY[heroId];

  const activatesTags: Tag[] = [];
  if (!pickedIds.includes(heroId)) {
    const tagCounts = new Map<Tag, number>();
    const seenPicked = new Set<HeroId>();
    for (let i = 0; i < pickedIds.length; i++) {
      const pid = pickedIds[i]!;
      if (seenPicked.has(pid)) continue;
      seenPicked.add(pid);
      for (const tag of HERO_DEFS[pid].tags) {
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

  return {
    recTerrain,
    recTerrainLabel,
    mapTerrainSlots,
    role: summary.role,
    ultShort: summary.ultShort,
    activatesTags,
    isDoubleSynergy,
    synergyPillText,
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
    const bossGroup = nextWave.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss);
    if (bossGroup) {
      const bossName = ENEMY_DEFS[bossGroup.enemyId].name;
      pills.push({ text: `⚠ 下波首领：${bossName}`, tone: 'boss' });
    } else {
      const traits: string[] = [];
      if (nextWave.groups.some((g) => g.enemyId === 'mist_shade')) traits.push('隐身');
      if (nextWave.groups.some((g) => g.enemyId === 'gale_moth')) traits.push('飞行');
      if (nextWave.groups.some((g) => g.enemyId === 'lotus_mender')) traits.push('治疗');
      if (nextWave.groups.some((g) => g.enemyId === 'ward_turtle' || g.enemyId === 'banner_spirit')) {
        traits.push('护盾');
      }
      if (nextWave.groups.some((g) => g.enemyId === 'horn_charger')) traits.push('冲阵');
      if (traits.length > 0) {
        pills.push({ text: `下波第${snapshot.wave}波 · 含${traits.slice(0, 2).join('/')}`, tone: 'normal' });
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
export function pickRecommendedRewardIndex(
  choices: readonly RewardChoice[],
  snapshot: SimSnapshot,
): number | null {
  if (choices.length < 2) return null;
  const isPactOffer = choices.every((c) => c.kind === 'pact');
  let bestIdx = -1;
  let bestScore = 0;
  let secondBestScore = 0;
  let tied = false;

  for (let i = 0; i < choices.length; i++) {
    const c = choices[i]!;
    const impact = computeRewardImpact(c, snapshot);
    const activatedCount = c.synergyDeltas.filter((d) => d.activatesTier > 0).length;
    const maxActivatedTier = c.synergyDeltas.reduce((m, d) => Math.max(m, d.activatesTier), 0);

    let score = 0;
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
            h.id === 'jinge' ||
            h.id === 'hanfeng' ||
            h.id === 'moyu' ||
            h.id === 'chiwei' ||
            h.id === 'xuanpan' ||
            h.id === 'moxiao',
        );
      const idealTerrainCount = snapshot.heroes.filter(
        (h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal',
      ).length;
      const lowRerolls = snapshot.rerolls <= 1;

      switch (c.pactId) {
        case 'pact_star_ascend':
          score = c.willStarUp === 3 ? 92 : c.willStarUp === 2 ? 76 : 70;
          break;
        case 'pact_tag_imprint':
          if (maxActivatedTier >= 6) score = 96;
          else if (maxActivatedTier >= 4) score = 84;
          else if (maxActivatedTier >= 2) score = 74;
          else if (c.synergyDeltas.length === 0) score = 68;
          else score = 60;
          break;
        case 'pact_gate_fortify':
          score = lowHpCritical ? 102 : lowHpWarn ? 82 : 52;
          break;
        case 'pact_overdrive_ult':
          score = hasShieldTide ? 88 : hasSpiritSurge ? 82 : 64;
          break;
        case 'pact_spirit_reforge':
          score = lowRerolls ? 80 : hasStarSynergy ? 74 : 62;
          break;
        case 'pact_ember_frenzy':
          score = lowHpCritical ? 48 : hasFlameOrShadow && snapshot.maxBaseHp >= 14 ? 80 : 66;
          break;
        case 'pact_frost_shatter':
          score = hasFrostHeart ? 56 : hasFrostOrArmorBreak ? 82 : 62;
          break;
        case 'pact_terrain_resonance':
          score = idealTerrainCount >= 5 ? 84 : idealTerrainCount >= 3 ? 72 : 58;
          break;
      }
    } else if (c.willStarUp === 3) {
      score = 120;
    } else if (c.willStarUp === 2) {
      score = 100;
    } else if (activatedCount >= 2) {
      score = 88 + maxActivatedTier;
    } else if (activatedCount === 1 && impact.tone !== 'warn') {
      score = 70 + maxActivatedTier;
    } else if (c.kind === 'rune' && c.runeId && impact.tone === 'good') {
      const rarity = RUNE_DEFS[c.runeId].rarity;
      score = rarity === 'epic' ? 56 : rarity === 'rare' ? 46 : 34;
    } else if (c.kind === 'hero' && impact.tone === 'good') {
      score = 32;
    }

    if (score > bestScore) {
      secondBestScore = bestScore;
      bestScore = score;
      bestIdx = i;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    } else if (score > secondBestScore) {
      secondBestScore = score;
    }
  }

  if (bestIdx < 0 || tied || bestScore < 46) return null;
  if (isPactOffer && bestScore - secondBestScore < 8) return null;
  return bestIdx;
}

/**
 * Computes a live 1-line impact pill tailored to the player's current board, terrains, HP, and synergies,
 * naming exact benefiting heroes on board so the player evaluates utility in <2 seconds.
 */
export function computeRewardImpact(choice: RewardChoice, snapshot: SimSnapshot): RewardImpactPill {
  if (choice.kind === 'hero' && choice.heroId) {
    const heroId = choice.heroId;
    const recTerrain = recommendedTerrainLabel(heroId);
    const alreadyOnBoard = snapshot.heroes.some((h) => h.id === heroId);
    const hasEmptySlot = snapshot.slots.some((s) => s === null);
    if (choice.willStarUp !== null) {
      const hasBoardStar1 = snapshot.heroes.some((h) => h.id === heroId && h.star === 1);
      const hasBoardStar2 = snapshot.heroes.some((h) => h.id === heroId && h.star === 2);
      const mergesOnBoard = hasBoardStar1 || (choice.willStarUp === 3 && hasBoardStar2);
      if (mergesOnBoard) {
        return {
          text: `立即合 ${choice.willStarUp}★（原位升级，不占新人口）`,
          tone: 'good',
        };
      }
      if (hasEmptySlot) {
        return {
          text: `立即合 ${choice.willStarUp}★ 并上阵（占 1 空位 · 推荐「${recTerrain}」）`,
          tone: 'good',
        };
      }
      return {
        text: `备战席立即合 ${choice.willStarUp}★（备战可换上）`,
        tone: 'good',
      };
    }
    if (!hasEmptySlot) {
      return {
        text: `满员入备战席 (${snapshot.bench.length + 1}/6 · 备战可换上)`,
        tone: 'warn',
      };
    }
    if (alreadyOnBoard) {
      const hasStar2 =
        snapshot.heroes.some((h) => h.id === heroId && h.star >= 2) ||
        snapshot.bench.some((b) => b.id === heroId && b.star >= 2);
      return {
        text: hasStar2 ? '同名重复上阵（不叠羁绊，可攒 3★）' : '同名重复上阵（不叠羁绊，可凑 2★）',
        tone: 'warn',
      };
    }
    return {
      text: `新上阵 (${snapshot.heroes.length + 1}/${snapshot.slots.length}) · 推荐站「${recTerrain}」`,
      tone: 'good',
    };
  }

  if (choice.kind === 'rune' && choice.runeId) {
    const runeId = choice.runeId;
    const def = RUNE_DEFS[runeId];
    const eff = def.effects;
    const { highland, choke, spring } = countTerrains(snapshot);
    const teamCount = snapshot.heroes.length;

    // 1) Special overlap / threshold warnings first (highest 2-second decision value!)
    if (runeId === 'rune_execute_seal') {
      if (snapshot.synergyBonuses.executeThreshold >= 0.18) {
        return {
          text: '⚠ 影(6) 18%斩杀已覆盖此 7%（无叠加收益）',
          tone: 'warn',
        };
      }
      return {
        text: `全队 ${teamCount} 名英雄直击生效（非首领）`,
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
      const delta = choice.synergyDeltas[0];
      if (delta && delta.activatesTier > 0) {
        return {
          text: `立即激活 ${delta.tag}(${delta.activatesTier}) 阶羁绊!`,
          tone: 'good',
        };
      }
      const cur = snapshot.synergies.find((s) => s.tag === eff.bonusTag)?.count ?? 0;
      return {
        text: `当前 ${eff.bonusTag} 计数 ${cur}→${cur + 1}（助冲高阶）`,
        tone: cur > 0 ? 'good' : 'neutral',
      };
    }

    // 3) Terrain-specific runes with exact hero names
    if (runeId === 'rune_tri_terrain') {
      return {
        text: `当前覆盖：高台 ${highland} / 隘口 ${choke} / 泉眼 ${spring}`,
        tone: highland + choke + spring > 0 ? 'good' : 'neutral',
      };
    }
    if (eff.highlandDamageBonus || eff.highlandExtraRange) {
      const ids = snapshot.heroes.filter((h) => h.terrain === 'highland').map((h) => h.id);
      return ids.length > 0
        ? { text: `当前高台受益：${ids.length} 名${formatHeroNameList(ids)}`, tone: 'good' }
        : { text: '当前高台 0 名（备战调位即可吃满）', tone: 'warn' };
    }
    if (eff.chokeExtraAoe && !eff.knockbackMult) {
      const ids = snapshot.heroes.filter((h) => h.terrain === 'choke').map((h) => h.id);
      return ids.length > 0
        ? { text: `当前隘口受益：${ids.length} 名${formatHeroNameList(ids)}`, tone: 'good' }
        : { text: '当前隘口 0 名（备战调位即可吃满）', tone: 'warn' };
    }
    if (eff.springExtraEnergy) {
      const ids = snapshot.heroes.filter((h) => h.terrain === 'spring').map((h) => h.id);
      return ids.length > 0
        ? { text: `当前泉眼受益：${ids.length} 名${formatHeroNameList(ids)} · 蓄势上限+10`, tone: 'good' }
        : { text: '当前泉眼 0 名（备战可调位）· 全队蓄势+10', tone: 'warn' };
    }

    // 4) Economy & scaling ledger: heal / reroll / rune-count immediate preview
    if (eff.damagePerRuneBonus) {
      const afterCount = snapshot.runes.length + 1;
      const rawPct = Math.min(0.12, eff.damagePerRuneBonus * afterCount) * 100;
      const pctStr = Number.isInteger(Math.round(rawPct * 10) / 10)
        ? String(Math.round(rawPct))
        : rawPct.toFixed(1);
      const nextRerolls = snapshot.rerolls + (eff.grantRerolls ?? 0);
      return {
        text: `拾后持 ${afterCount} 符立刻全队 +${pctStr}%伤（上限+12%）· 重随 ${snapshot.rerolls}→${nextRerolls}`,
        tone: 'good',
      };
    }
    if (eff.healBaseHp || eff.grantRerolls) {
      const parts: string[] = [];
      let fullHpOnly = false;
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
        const curShield = snapshot.synergyBonuses.waveStartShield + snapshot.runeBonuses.waveStartShield;
        parts.push(`每波护盾 ${curShield}→${curShield + eff.waveStartShield}`);
      }
      return {
        text: parts.join(' · '),
        tone: fullHpOnly && !eff.grantRerolls ? 'warn' : 'good',
      };
    }

    // 5) Archetype / mechanic squad match counters with exact hero names
    if (eff.burnDamageMult || eff.extraBurnExplodeRatio || eff.vsBurningDamageMult) {
      const ids = snapshot.heroes.filter((h) => BURN_HERO_IDS.has(h.id)).map((h) => h.id);
      const suffix = eff.vsBurningDamageMult ? '（对灼烧直伤+12%）' : '';
      return ids.length > 0
        ? { text: `当前灼烧英雄：${ids.length} 名${formatHeroNameList(ids)}${suffix}`, tone: 'good' }
        : { text: '当前灼烧英雄 0 名（需搭配焰将）', tone: 'warn' };
    }
    if (eff.shieldedDamageMult) {
      const ids = snapshot.heroes.filter((h) => SHIELD_PROVIDER_HERO_IDS.has(h.id)).map((h) => h.id);
      const hasShieldSource =
        snapshot.gateShield > 0 ||
        ids.length > 0 ||
        snapshot.synergies.some((s) => s.tag === '盾' && s.activeTier >= 2) ||
        snapshot.runeBonuses.waveStartShield > 0 ||
        snapshot.runeBonuses.perfectUltShield > 0;
      if (snapshot.gateShield > 0) {
        return {
          text: `当前阵眼 ${snapshot.gateShield} 盾立刻 +10%伤${ids.length > 0 ? ` · 护盾将${formatHeroNameList(ids)}` : ''}`,
          tone: 'good',
        };
      }
      if (ids.length > 0) {
        return { text: `当前护盾将：${ids.length} 名${formatHeroNameList(ids)} · 盾上限+2`, tone: 'good' };
      }
      return hasShieldSource
        ? { text: '已具盾脉/护盾符文供盾 · 持盾全队+10%伤 · 盾上限+2', tone: 'good' }
        : { text: '当前无护盾来源（需搭配盾脉/筑盾英雄）· 盾上限+2', tone: 'warn' };
    }
    if (eff.vsUltSetupDamageMult) {
      const ids = snapshot.heroes.filter((h) => SETUP_ULT_HERO_IDS.has(h.id)).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前起手将：${ids.length} 名${formatHeroNameList(ids)} · 连携+16%伤 / 回能+6%`, tone: 'good' }
        : { text: '当前无起手大招英雄（仍享全队回能+6%）', tone: 'neutral' };
    }
    if (eff.controlDurationMult || eff.vsControlledDamageMult) {
      const ids = snapshot.heroes.filter((h) => FROST_CONTROL_HERO_IDS.has(h.id)).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前冰控英雄：${ids.length} 名${formatHeroNameList(ids)}（全队吃受控伤）`, tone: 'good' }
        : { text: '当前冰控英雄 0 名（需搭配霜将）', tone: 'warn' };
    }
    if (eff.knockbackMult) {
      const ids = snapshot.heroes.filter((h) => KNOCKBACK_HERO_IDS.has(h.id)).map((h) => h.id);
      return ids.length > 0 || choke > 0
        ? {
            text: `当前击退大招：${ids.length} 名${formatHeroNameList(ids)} · 隘口 ${choke} 名`,
            tone: 'good',
          }
        : { text: '当前无击退大招且隘口 0 名', tone: 'warn' };
    }
    if (eff.splashSecondaryBonus) {
      const ids = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius > 0).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前溅射普攻：${ids.length} 名${formatHeroNameList(ids)} · 大招范围+14%`, tone: 'good' }
        : { text: '当前无溅射普攻（仍吃全队大招范围+14%）', tone: 'neutral' };
    }
    if (eff.highStarDamageMult) {
      const ids = snapshot.heroes.filter((h) => h.star >= 2).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前 2★+ 英雄：${ids.length} 名${formatHeroNameList(ids)}立即吃满`, tone: 'good' }
        : { text: '当前 2★+ 英雄 0 名（升星后即生效）', tone: 'warn' };
    }
    if (eff.ultTriHitRefundRatio) {
      const curBest = Math.round(snapshot.runeBonuses.ultTriHitRefundRatio * 100);
      return curBest >= 28
        ? { text: '已拥有同档返能（上限 28%）', tone: 'warn' }
        : { text: `全队 ${teamCount} 名英雄大招 ≥3 敌返能保底 28%`, tone: 'good' };
    }
    if (eff.vsFlyingDamageMult || eff.vsStealthDamageMult) {
      const nextWave = getUpcomingWaveDef(snapshot);
      const hasAirOrStealth =
        Boolean(
          nextWave?.groups.some(
            (g) => ENEMY_DEFS[g.enemyId].isFlying || ENEMY_DEFS[g.enemyId].isStealth,
          ),
        ) || (snapshot.endlessMode && snapshot.endlessAffixes.includes('shroud_mist'));
      return hasAirOrStealth
        ? { text: '下波含飞行/潜行敌 · 射程+8% / 对空+28% / 反隐+18%', tone: 'good' }
        : { text: `全队 ${teamCount} 名英雄射程+8% · 对空+28% / 反隐+18%`, tone: 'good' };
    }
    if (eff.shieldDamageBonus) {
      const nextWave = getUpcomingWaveDef(snapshot);
      const hasShieldNext =
        Boolean(
          nextWave?.groups.some(
            (g) => (ENEMY_DEFS[g.enemyId].shieldRatio ?? 0) > 0 || (ENEMY_DEFS[g.enemyId].bannerShieldRatio ?? 0) > 0,
          ),
        ) ||
        snapshot.weeklyMutators.includes('mut_iron_vanguard') ||
        snapshot.endlessAffixes.includes('shield_tide');
      return hasShieldNext
        ? { text: '下波含墨盾敌 · 全队碎盾 +45% · 护甲穿透 +12%', tone: 'good' }
        : { text: `全队 ${teamCount} 名英雄对墨盾伤 +45% · 穿甲 +12%`, tone: 'good' };
    }
    if (eff.vsDebuffedDamageMult) {
      const ids = snapshot.heroes.filter((h) => DEBUFF_HERO_IDS.has(h.id)).map((h) => h.id);
      return ids.length > 0
        ? { text: `当前破甲/易伤手：${ids.length} 名${formatHeroNameList(ids)}（追击+14%）`, tone: 'good' }
        : { text: '当前无破甲/易伤英雄（需搭配起手破防将）', tone: 'warn' };
    }
    if (eff.vsBossEliteDamageMult) {
      const nextWave = getUpcomingWaveDef(snapshot);
      const hasBossOrElite = Boolean(
        nextWave?.groups.some((g) => ENEMY_DEFS[g.enemyId].isBoss || ENEMY_DEFS[g.enemyId].isElite),
      );
      return hasBossOrElite
        ? { text: '下波含首领/精英 · 全队攻坚伤害 +20%', tone: 'good' }
        : { text: `全队 ${teamCount} 名英雄对精英与关底首领 +20%伤`, tone: 'good' };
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
          ? { text: `立刻提升主力至 ${choice.willStarUp}★ · 代价：敌军移速永久 +6%`, tone: 'good' }
          : { text: '全员已 3★ · 转为全队伤 +22%（代价：敌速永久 +6%）', tone: 'good' };
      case 'pact_tag_imprint': {
        const delta = choice.synergyDeltas[0];
        if (!delta) {
          return { text: '六脉已满 6 阶 · 转为全队伤 +15%（无副作用）', tone: 'good' };
        }
        return delta.activatesTier > 0
          ? { text: `立即激活 ${delta.tag}(${delta.activatesTier}) 阶羁绊 · 无副作用`, tone: 'good' }
          : { text: `「${delta.tag}」计数 ${delta.fromCount}→${delta.toCount}（差${delta.missingForNext}进下阶 · 无副作用）`, tone: 'good' };
      }
      case 'pact_overdrive_ult':
        return { text: '破阵绝机再 +35% & 2.2×碎盾 · 代价：散阵再 ×0.75', tone: 'good' };
      case 'pact_gate_fortify': {
        const afterHp = Math.min(snapshot.maxBaseHp, snapshot.baseHp + 5);
        const hpStr =
          afterHp > snapshot.baseHp
            ? `阵眼 ${snapshot.baseHp}→${afterHp}/${snapshot.maxBaseHp}`
            : '阵眼已满血';
        return {
          text: `${hpStr} · 每波起始护盾 +2 / 上限 +4`,
          tone: afterHp > snapshot.baseHp ? 'good' : 'neutral',
        };
      }
      case 'pact_spirit_reforge':
        return {
          text: `重随 ${snapshot.rerolls}→${snapshot.rerolls + 3} · 全队回能永久 +15%`,
          tone: 'good',
        };
      case 'pact_ember_frenzy': {
        const afterMax =
          snapshot.maxBaseHp > 5 ? Math.max(5, snapshot.maxBaseHp - 3) : snapshot.maxBaseHp;
        const afterHp = Math.min(snapshot.baseHp, afterMax);
        const existingEmberStacks = snapshot.endlessPacts.filter((id) => id === 'pact_ember_frenzy').length;
        const curCritPct = Math.round(
          Math.min(
            0.95,
            snapshot.synergyBonuses.critChance +
              snapshot.runeBonuses.critChance +
              existingEmberStacks * 0.14,
          ) * 100,
        );
        const lowCap = afterMax <= 8;
        return {
          text: `暴击 ${curCritPct}%→${Math.min(95, curCritPct + 14)}% & 灼烧/易伤时长 +35% · 阵眼上限 ${snapshot.maxBaseHp}→${afterMax}（现 ${afterHp}）`,
          tone: lowCap ? 'warn' : 'good',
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
        return {
          text: frostHeartWarn
            ? `场上有 ${enablers} 名控场/破甲手 · 注意冰心抗脉轮次（代价：敌甲永久 +10）`
            : `场上有 ${enablers} 名控场/破甲手享 +25% 伤 & 破招返 35% 能（代价：敌甲 +10）`,
          tone: enablers >= 2 && !frostHeartWarn ? 'good' : 'neutral',
        };
      }
      case 'pact_terrain_resonance': {
        const idealCount = snapshot.heroes.filter(
          (h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal',
        ).length;
        return {
          text: `当前 ${idealCount}/${snapshot.heroes.length} 名英雄处绝配地形 · 攻速 +15% & 地形加成 +50%（代价：敌血 +10%）`,
          tone: idealCount >= 3 ? 'good' : 'neutral',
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
