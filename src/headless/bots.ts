import {
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MIRROR_CROSSING_PAIRS,
  RUNE_DEFS,
  getMapDef,
  getHeroTerrainFit,
  type HeroId,
  type MapId,
  type RewardChoice,
  type RuneId,
  type RunelineSim,
  type SimSnapshot,
  type Tag,
  type TerrainType,
} from '../sim';

export type BuildArchetypeId =
  | 'flame_choke'
  | 'star_chain'
  | 'frost_shatter'
  | 'blade_highland'
  | 'bastion_guard';

export type UltPolicy = 'smart_ult' | 'spam_ult' | 'no_ult';
export type PlacementPolicy = 'optimal' | 'mismatched';

export interface BuildArchetype {
  readonly id: BuildArchetypeId;
  readonly name: string;
  readonly primaryTags: readonly Tag[];
  readonly secondaryTags: readonly Tag[];
  readonly preferredHeroes: readonly HeroId[];
  readonly preferredRunes: readonly RuneId[];
  readonly preferredTerrainWeight: Readonly<Record<TerrainType, number>>;
}

export const BUILD_ARCHETYPES: Readonly<Record<BuildArchetypeId, BuildArchetype>> = {
  flame_choke: {
    id: 'flame_choke',
    name: '焰爆隘口流',
    primaryTags: ['焰'],
    secondaryTags: ['星', '锋', '霜'],
    preferredHeroes: ['chizhu', 'chiwei', 'shuangzhu', 'luodun', 'chigang', 'jinsha', 'yanzhui', 'linyan'],
    preferredRunes: [
      'rune_emblem_flame',
      'rune_choke_furnace',
      'rune_splash_edge',
      'rune_burn_spread',
      'rune_cinder_oil',
      'rune_wide_seal',
      'rune_burn_catalyst',
      'rune_ult_power',
      'rune_perfect_echo',
      'rune_ult_tri_refund',
      'rune_boss_slayer',
      'rune_ink_breaker',
      'rune_echo_reservoir',
      'rune_mirror_harmony',
      'rune_tri_terrain',
    ],
    preferredTerrainWeight: { choke: 1.35, spring: 1.05, highland: 0.95 },
  },
  star_chain: {
    id: 'star_chain',
    name: '绝机连环星流',
    primaryTags: ['星'],
    secondaryTags: ['霜', '盾', '焰'],
    preferredHeroes: ['xuanpan', 'qingsuo', 'shuangxing', 'xuanshu', 'chizhu', 'xingren', 'yexing', 'linyan', 'jinge'],
    preferredRunes: [
      'rune_emblem_star',
      'rune_combo_chain',
      'rune_ult_power',
      'rune_perfect_echo',
      'rune_echo_reservoir',
      'rune_boss_slayer',
      'rune_star_resonance',
      'rune_overcharge_amp',
      'rune_debuff_surge',
      'rune_pierce_afterburn',
      'rune_vanguard_oath',
      'rune_ult_tri_refund',
      'rune_spring_surge',
      'rune_ink_breaker',
      'rune_combo_tempo',
      'rune_interrupt_surge',
      'rune_craft_ledger',
      'rune_mirror_harmony',
      'rune_tri_terrain',
    ],
    preferredTerrainWeight: { spring: 1.35, choke: 1.05, highland: 1.0 },
  },
  frost_shatter: {
    id: 'frost_shatter',
    name: '玄霜控杀流',
    primaryTags: ['霜'],
    secondaryTags: ['锋', '星', '影'],
    preferredHeroes: ['linyan', 'shuangxing', 'xuanshu', 'bingzhang', 'hanfeng', 'xueya', 'shuangzhu', 'jinge', 'moyu'],
    preferredRunes: [
      'rune_emblem_frost',
      'rune_shatter_chill',
      'rune_deep_frost',
      'rune_spring_surge',
      'rune_combo_chain',
      'rune_perfect_echo',
      'rune_ult_tri_refund',
      'rune_debuff_surge',
      'rune_sky_hunter',
      'rune_combo_tempo',
      'rune_echo_reservoir',
      'rune_ink_breaker',
      'rune_boss_slayer',
      'rune_pierce_afterburn',
      'rune_mirror_harmony',
      'rune_keen_blade',
      'rune_crit_edge',
      'rune_pierce_stone',
      'rune_wide_seal',
      'rune_execute_seal',
    ],
    preferredTerrainWeight: { spring: 1.25, highland: 1.1, choke: 1.05 },
  },
  blade_highland: {
    id: 'blade_highland',
    name: '高台利锋狙杀流',
    primaryTags: ['锋'],
    secondaryTags: ['影', '霜', '盾'],
    preferredHeroes: [
      'jinge',
      'xingren',
      'hanfeng',
      'yingfeng',
      'moxiao',
      'chiwei',
      'xueya',
      'linyan',
      'qingsuo',
      'moyu',
    ],
    preferredRunes: [
      'rune_emblem_blade',
      'rune_emblem_shadow',
      'rune_highland_crown',
      'rune_perfect_echo',
      'rune_ult_tri_refund',
      'rune_combo_chain',
      'rune_echo_reservoir',
      'rune_ink_breaker',
      'rune_keen_blade',
      'rune_crit_edge',
      'rune_pierce_afterburn',
      'rune_pierce_stone',
      'rune_debuff_surge',
      'rune_combo_tempo',
      'rune_boss_slayer',
      'rune_interrupt_surge',
      'rune_mirror_harmony',
      'rune_sky_hunter',
      'rune_mercy_cut',
      'rune_execute_seal',
      'rune_craft_ledger',
      'rune_long_sight',
      'rune_rapid_brush',
      'rune_ink_weight',
      'rune_first_strike',
    ],
    preferredTerrainWeight: { highland: 1.35, spring: 1.1, choke: 1.0 },
  },
  bastion_guard: {
    id: 'bastion_guard',
    name: '镇岳守关反冲流',
    primaryTags: ['盾'],
    secondaryTags: ['霜', '星', '锋'],
    preferredHeroes: ['jinge', 'xuanpan', 'qingsuo', 'chigang', 'bingzhang', 'luodun', 'moyu', 'moxiao', 'linyan', 'shuangxing'],
    preferredRunes: [
      'rune_emblem_shield',
      'rune_gate_bastion',
      'rune_perfect_echo',
      'rune_ult_tri_refund',
      'rune_ink_breaker',
      'rune_boss_slayer',
      'rune_ult_shield',
      'rune_shield_bulwark',
      'rune_echo_reservoir',
      'rune_interrupt_surge',
      'rune_combo_chain',
      'rune_mirror_harmony',
      'rune_debuff_surge',
      'rune_crit_edge',
      'rune_choke_knock',
      'rune_vanguard_oath',
      'rune_tri_terrain',
    ],
    preferredTerrainWeight: { choke: 1.25, spring: 1.2, highland: 1.0 },
  },
};

export const ALL_ARCHETYPE_IDS: readonly BuildArchetypeId[] = Object.keys(
  BUILD_ARCHETYPES,
) as BuildArchetypeId[];

// Pure non-consuming setup/control openers (matches engine.ts: heroes NOT in consumesSetupCombo that plant ultSetupTimer)
const SETUP_ULT_HEROES: ReadonlySet<HeroId> = new Set([
  'jinge',
  'linyan',
  'hanfeng',
  'shuangxing',
  'bingzhang',
  'shuangzhu',
  'moyu',
  'yexing',
  'qingsuo',
  'jinsha',
]);

const SHIELD_ULT_HEROES: ReadonlySet<HeroId> = new Set([
  'xuanpan',
  'luodun',
  'bingzhang',
  'qingsuo',
  'chigang',
]);

const BURN_BOT_HEROES: ReadonlySet<HeroId> = new Set([
  'chizhu',
  'yanzhui',
  'luodun',
  'jinsha',
  'shuangzhu',
  'chiwei',
  'chigang',
]);

// Per-map lane slot priorities reflecting each mountain trail's killzone geometry
const SLOT_LANE_PRIORITY_BY_MAP: Readonly<Record<MapId, readonly number[]>> = {
  // 青崖山径: front bend (0,1,2) anchor opening; mid (4,5) double bends; rear (3,6,7) finish leaks
  qingya_trail: [1.24, 1.24, 1.24, 1.0, 1.12, 1.12, 0.98, 0.94],
  // 幽涧回廊: U-bend chokes (1,2,5) & commanding center highland (3) anchor twin-corridor killboxes
  youjian_ravine: [1.12, 1.24, 1.24, 1.22, 1.14, 1.22, 1.16, 1.08],
  // 望星雪岭: central & east ridge killzones (2,3,4,5) anchor crossfire; west/east springs (1,6) sustain ults; watchtowers (0,7) cover flanks
  star_summit: [1.12, 1.2, 1.24, 1.24, 1.26, 1.26, 1.18, 1.1],
  // 太极墨涡: inner-ring chokes (1,2,3,7) & center gate watchtower highland (6) command dual outer/inner spiral crossfire
  ink_spiral: [1.16, 1.24, 1.26, 1.2, 1.12, 1.1, 1.24, 1.26],
  // 镜湖双渡: central bridge flanks (1,2,5,6) command double figure-8 crossings; mirrored outer banks (0,3,4,7) complete cross-bank pairs
  mirror_crossing: [1.16, 1.26, 1.24, 1.16, 1.16, 1.26, 1.24, 1.16],
};

function areMirrorPairHeroes(a: HeroId, b: HeroId): boolean {
  if (a === b) return false;
  const ta = HERO_DEFS[a].tags;
  const tb = HERO_DEFS[b].tags;
  return ta[0] === tb[0] || ta[0] === tb[1] || ta[1] === tb[0] || ta[1] === tb[1];
}

function computeMirrorBoardBonus(
  slotIds: readonly (HeroId | null)[],
  isAscensionMirrorLeyline: boolean,
  hasIdealResonanceMut = false,
): number {
  const pairVal = isAscensionMirrorLeyline ? 42 : 28;
  const mirrorSlots = hasIdealResonanceMut ? getMapDef('mirror_crossing').slots : null;
  let bonus = 0;
  for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
    const [a, b] = MIRROR_CROSSING_PAIRS[i]!;
    const hA = slotIds[a];
    const hB = slotIds[b];
    if (hA && hB && areMirrorPairHeroes(hA, hB)) {
      bonus += pairVal;
      if (mirrorSlots) {
        const terrA = mirrorSlots[a]!.terrain;
        const terrB = mirrorSlots[b]!.terrain;
        const fitA = getHeroTerrainFit(hA, terrA).fit;
        const fitB = getHeroTerrainFit(hB, terrB).fit;
        // Cross-bank ideal resonance unlocks +12% crit/+15% pen/+10% energy (and rescues neutral slots from -15% dmg!)
        if (fitA !== 'ideal' && getHeroTerrainFit(hA, terrB).fit === 'ideal') {
          bonus += fitA === 'neutral' ? 38 : 26;
        }
        if (fitB !== 'ideal' && getHeroTerrainFit(hB, terrA).fit === 'ideal') {
          bonus += fitB === 'neutral' ? 38 : 26;
        }
      }
    }
  }
  return bonus;
}

export function scoreHeroForArchetype(
  heroId: HeroId,
  archetype: BuildArchetype,
  snapshot: SimSnapshot,
): number {
  const def = HERO_DEFS[heroId];
  let score = 0;

  const prefIdx = archetype.preferredHeroes.indexOf(heroId);
  if (prefIdx >= 0) {
    score += Math.max(2, 18 - prefIdx * 1.6);
  }

  for (const tag of def.tags) {
    if (archetype.primaryTags.includes(tag)) score += 14;
    else if (archetype.secondaryTags.includes(tag)) score += 6;
  }

  // Value unique heroes until board reaches 6 deployed; also value pairs & star-ups
  const ownedCopies1 =
    snapshot.heroes.filter((h) => h.id === heroId && h.star === 1).length +
    snapshot.bench.filter((b) => b.id === heroId && b.star === 1).length;
  const hasAscendantStars = snapshot.weeklyMutators.includes('mut_ascendant_stars');
  if (ownedCopies1 >= 2) {
    score += hasAscendantStars ? 50 : 36; // immediate 2★ or 3★ merge!
  } else if (ownedCopies1 === 1 && (snapshot.heroes.length >= 4 || hasAscendantStars)) {
    score += hasAscendantStars ? 19 : 11;
  }

  // Reward having at least one control/setup hero for reliable 破阵绝机 combos
  const hasSetup = snapshot.heroes.some((h) => SETUP_ULT_HEROES.has(h.id));
  if (!hasSetup && SETUP_ULT_HEROES.has(heroId)) {
    score += 12;
  }
  if (snapshot.weeklyMutators.includes('mut_status_amplify')) {
    if (SETUP_ULT_HEROES.has(heroId) || BURN_BOT_HEROES.has(heroId)) {
      score += 5;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_bastion_fervor')) {
    if (SHIELD_ULT_HEROES.has(heroId) || def.tags.includes('盾')) {
      score += 8;
    }
  }

  // Reward AoE wave-clear early
  const hasSplash = snapshot.heroes.some((h) => HERO_DEFS[h.id].splashRadius > 0);
  if (!hasSplash && def.splashRadius > 0) {
    score += 9;
  }

  // On Ascension (ink_tribulation/abyss_seal) or mut_ideal_resonance, avoid drafting new single-target
  // heroes past the map's highland+spring capacity (which would force neutral choke -12%/-20% penalties)
  const diffMismatchMult = DIFFICULTY_DEFS[snapshot.difficulty].mismatchedTerrainDamageMult;
  const hasNeutralPenalty =
    diffMismatchMult < 1 || snapshot.weeklyMutators.includes('mut_ideal_resonance');
  if (hasNeutralPenalty && ownedCopies1 === 0) {
    const nonChokeSlots = getMapDef(snapshot.mapId).slots.filter((s) => s.terrain !== 'choke').length;
    const singleTargetCount =
      snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius === 0).length +
      snapshot.bench.filter((b) => HERO_DEFS[b.id].splashRadius === 0).length;
    if (def.splashRadius === 0 && singleTargetCount >= nonChokeSlots) {
      score -= diffMismatchMult <= 0.82 ? 20 : 14;
    } else if (def.splashRadius > 0 && singleTargetCount >= nonChokeSlots - 1) {
      score += 8;
    }
  }

  // Ascension map-signature leyline adaptation (Block 8)
  const ley = snapshot.activeMapLeyline?.id;
  if (ley === 'leyline_highland_pierce') {
    if (getHeroTerrainFit(heroId, 'highland').fit === 'ideal') score += 8;
  } else if (ley === 'leyline_spring_echo') {
    if (archetype.primaryTags.includes('霜')) {
      if (getHeroTerrainFit(heroId, 'spring').fit === 'ideal') score += 7;
      if (SETUP_ULT_HEROES.has(heroId) || def.tags.includes('霜')) score += 6;
    } else {
      // Non-Frost builds fill up to 3 spring/setup controllers on youjian_ravine, then favor
      // burst/AoE payoff carries to exploit +22% dmg & +30% shield shatter vs controlled targets.
      const springIdealCount = snapshot.heroes.filter(
        (h) => getHeroTerrainFit(h.id, 'spring').fit === 'ideal',
      ).length;
      const setupCount = snapshot.heroes.filter((h) => SETUP_ULT_HEROES.has(h.id)).length;
      if (getHeroTerrainFit(heroId, 'spring').fit === 'ideal' && springIdealCount < 3) {
        score += 7;
      }
      if ((SETUP_ULT_HEROES.has(heroId) || def.tags.includes('霜')) && setupCount < 3) {
        score += 6;
      } else if (!SETUP_ULT_HEROES.has(heroId) && setupCount >= 3) {
        score += 6;
      }
    }
  } else if (ley === 'leyline_spiral_vortex') {
    if (getHeroTerrainFit(heroId, 'choke').fit === 'ideal') score += 8;
    if (def.splashRadius > 0) score += 5;
  } else if (ley === 'leyline_tri_balance' && !snapshot.triBalanceLeylineActive) {
    const covered = new Set<TerrainType>();
    for (const h of snapshot.heroes) {
      if (getHeroTerrainFit(h.id, h.terrain).fit !== 'neutral') covered.add(h.terrain);
    }
    const missingTerrains: TerrainType[] = (['highland', 'choke', 'spring'] as const).filter(
      (t) => !covered.has(t),
    );
    if (missingTerrains.some((t) => getHeroTerrainFit(heroId, t).fit !== 'neutral')) {
      score += 11;
    }
    if (SHIELD_ULT_HEROES.has(heroId)) score += 5;
  } else if (ley === 'leyline_mirror_tide') {
    // Reward heroes sharing tags with already-deployed distinct heroes to complete cross-bank Mirror Links
    const sharesTagWithAlly = snapshot.heroes.some((h) => areMirrorPairHeroes(h.id, heroId));
    if (sharesTagWithAlly) score += 9;
    if (getHeroTerrainFit(heroId, 'spring').fit === 'ideal') score += 4;
  }

  return score;
}

export function scoreRuneForArchetype(
  runeId: RuneId,
  archetype: BuildArchetype,
  snapshot: SimSnapshot,
): number {
  const def = RUNE_DEFS[runeId];
  let score = def.rarity === 'epic' ? 19 : def.rarity === 'rare' ? 16 : 13;
  const prefIdx = archetype.preferredRunes.indexOf(runeId);
  if (prefIdx >= 0) {
    score += Math.max(4, 24 - prefIdx * 1.5);
  }

  // Value Synergy Emblem runes highly when matching our board or activating a 2/4/6 tier
  if (def.effects.bonusTag) {
    const status = snapshot.synergies.find((s) => s.tag === def.effects.bonusTag);
    const curCount = status?.count ?? 0;
    const nextCount = curCount + 1;
    if (nextCount === 2 || nextCount === 4 || nextCount === 6) {
      score += nextCount >= 4 ? 26 : 16;
    }
    if (archetype.primaryTags.includes(def.effects.bonusTag)) {
      score += 12;
    }
  }

  // Synergy with already owned combo pieces & board state
  const owned = new Set(snapshot.runes);
  if (
    runeId === 'rune_overcharge_amp' &&
    (owned.has('rune_spring_surge') || owned.has('rune_echo_reservoir'))
  ) {
    score += 12;
  }
  if (runeId === 'rune_spring_surge' && owned.has('rune_overcharge_amp')) score += 12;
  if (runeId === 'rune_echo_reservoir' && owned.has('rune_overcharge_amp')) score += 12;
  if (runeId === 'rune_combo_chain' && (owned.has('rune_ult_tri_refund') || owned.has('rune_perfect_echo'))) {
    score += 14;
  }
  if (runeId === 'rune_perfect_echo' && (owned.has('rune_ult_tri_refund') || owned.has('rune_combo_chain'))) {
    score += 12;
  }
  if (runeId === 'rune_burn_spread' && (owned.has('rune_choke_furnace') || owned.has('rune_splash_edge'))) {
    score += 12;
  }
  if (runeId === 'rune_splash_edge' && owned.has('rune_choke_furnace')) score += 12;
  if (runeId === 'rune_star_resonance' && snapshot.heroes.some((h) => h.star >= 2)) score += 14;
  if (runeId === 'rune_crit_edge' && (owned.has('rune_keen_blade') || snapshot.synergyBonuses.critChance > 0)) {
    score += 12;
  }
  if (runeId === 'rune_boss_slayer' && snapshot.wave >= 18) score += 5;
  if (
    runeId === 'rune_debuff_surge' &&
    snapshot.heroes.filter(
      (h) =>
        h.id === 'jinge' ||
        h.id === 'linyan' ||
        h.id === 'jinsha' ||
        h.id === 'hanfeng' ||
        h.id === 'shuangxing' ||
        h.id === 'yingfeng' ||
        h.id === 'xuanpan' ||
        h.id === 'moyu' ||
        h.id === 'yexing' ||
        h.id === 'chiwei' ||
        h.id === 'qingsuo' ||
        h.id === 'moxiao',
    ).length >= 3
  ) {
    score += 4;
  }
  if (runeId === 'rune_shield_bulwark') {
    const hasShieldEngine =
      snapshot.gateShield > 0 ||
      snapshot.synergies.some((s) => s.tag === '盾' && s.activeTier >= 2) ||
      snapshot.heroes.some((h) => SHIELD_ULT_HEROES.has(h.id)) ||
      snapshot.runeBonuses.waveStartShield > 0 ||
      snapshot.runeBonuses.perfectUltShield > 0;
    score += hasShieldEngine ? 2 : -6;
  }
  if (runeId === 'rune_burn_catalyst') {
    const burnCount = snapshot.heroes.filter((h) => BURN_BOT_HEROES.has(h.id)).length;
    if (burnCount >= 2) score += 2;
    else if (burnCount === 0) score -= 6;
  }
  if (runeId === 'rune_combo_tempo') {
    const setupCount = snapshot.heroes.filter((h) => SETUP_ULT_HEROES.has(h.id)).length;
    if (setupCount >= 2) score += 1;
  }
  if (runeId === 'rune_craft_ledger') {
    if (snapshot.runes.length >= 5) score += 3;
    else if (snapshot.runes.length >= 3) score += 1;
  }
  if (runeId === 'rune_interrupt_surge') {
    if (snapshot.wave >= 14 || snapshot.difficulty !== 'normal') score += 5;
  }
  if (runeId === 'rune_mirror_harmony') {
    const highSynCount = snapshot.synergies.filter((s) => s.activeTier >= 4).length;
    if (highSynCount >= 2) score += 8;
    else if (highSynCount >= 1) score += 4;
    else if (snapshot.wave >= 12) score -= 4;
  }
  if (runeId === 'rune_pierce_afterburn') {
    const singleCount = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius === 0).length;
    if (singleCount >= 2) score += 6;
    else if (singleCount === 0) score -= 5;
  }
  if (runeId === 'rune_echo_reservoir') {
    if (owned.has('rune_perfect_echo')) score += 6;
  }
  if (snapshot.weeklyMutators.includes('mut_status_amplify')) {
    if (
      runeId === 'rune_debuff_surge' ||
      runeId === 'rune_combo_tempo' ||
      runeId === 'rune_cinder_oil' ||
      runeId === 'rune_burn_catalyst' ||
      runeId === 'rune_burn_spread'
    ) {
      score += 6;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_ascendant_stars') && runeId === 'rune_star_resonance') {
    score += 8;
  }
  if (snapshot.weeklyMutators.includes('mut_aftershock_pulse')) {
    // Periodic 8s +10% shields (25% cap) block basic slows & execute until shattered, while
    // >=3 effective-hit Perfect ults trigger 30% armor-ignore 1.5x-shatter aftershocks.
    if (runeId === 'rune_ink_breaker') {
      score += 12;
    } else if (
      runeId === 'rune_perfect_echo' ||
      runeId === 'rune_combo_chain' ||
      runeId === 'rune_ult_tri_refund' ||
      runeId === 'rune_wide_seal' ||
      runeId === 'rune_splash_edge' ||
      runeId === 'rune_ult_power'
    ) {
      score += 7;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_bastion_fervor')) {
    if (
      runeId === 'rune_shield_bulwark' ||
      runeId === 'rune_ult_shield' ||
      runeId === 'rune_jade_repair' ||
      runeId === 'rune_emblem_shield' ||
      runeId === 'rune_crit_edge'
    ) {
      score += 7;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_overcharge_tide')) {
    if (
      runeId === 'rune_overcharge_amp' ||
      runeId === 'rune_spring_surge' ||
      runeId === 'rune_echo_reservoir' ||
      runeId === 'rune_wave_charge' ||
      runeId === 'rune_ult_tri_refund'
    ) {
      score += 7;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_ideal_resonance')) {
    if (
      runeId === 'rune_highland_crown' ||
      runeId === 'rune_choke_furnace' ||
      runeId === 'rune_spring_surge' ||
      runeId === 'rune_crit_edge' ||
      runeId === 'rune_pierce_afterburn'
    ) {
      score += 6;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_chain_detonation')) {
    if (
      runeId === 'rune_burn_spread' ||
      runeId === 'rune_cinder_oil' ||
      runeId === 'rune_burn_catalyst' ||
      runeId === 'rune_shatter_chill' ||
      runeId === 'rune_deep_frost' ||
      runeId === 'rune_debuff_surge'
    ) {
      score += 6;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_execution_window')) {
    if (
      runeId === 'rune_mercy_cut' ||
      runeId === 'rune_execute_seal' ||
      runeId === 'rune_first_strike' ||
      runeId === 'rune_crit_edge' ||
      runeId === 'rune_keen_blade' ||
      runeId === 'rune_pierce_afterburn'
    ) {
      score += 6;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
    if (
      runeId === 'rune_combo_chain' ||
      runeId === 'rune_perfect_echo' ||
      runeId === 'rune_ult_tri_refund' ||
      runeId === 'rune_echo_reservoir' ||
      runeId === 'rune_wave_charge' ||
      runeId === 'rune_spring_surge'
    ) {
      score += 6;
    }
  }
  if (snapshot.weeklyMutators.includes('mut_gate_crescendo')) {
    if (
      runeId === 'rune_gate_bastion' ||
      runeId === 'rune_vanguard_oath' ||
      runeId === 'rune_ink_breaker' ||
      runeId === 'rune_burn_spread' ||
      runeId === 'rune_cinder_oil' ||
      runeId === 'rune_mercy_cut'
    ) {
      score += 6;
    }
  }

  // Ascension map-signature leyline rune synergy (Block 8)
  const ley = snapshot.activeMapLeyline?.id;
  if (ley === 'leyline_highland_pierce') {
    if (runeId === 'rune_highland_crown' || runeId === 'rune_ink_breaker' || runeId === 'rune_pierce_stone') {
      score += 8;
    }
  } else if (ley === 'leyline_spring_echo') {
    if (
      runeId === 'rune_debuff_surge' ||
      runeId === 'rune_combo_tempo' ||
      runeId === 'rune_shatter_chill' ||
      runeId === 'rune_ink_breaker'
    ) {
      score += 7;
    }
  } else if (ley === 'leyline_spiral_vortex') {
    if (runeId === 'rune_choke_furnace' || runeId === 'rune_splash_edge' || runeId === 'rune_choke_knock') {
      score += 8;
    }
  } else if (ley === 'leyline_tri_balance') {
    if (
      runeId === 'rune_tri_terrain' ||
      runeId === 'rune_shield_bulwark' ||
      runeId === 'rune_gate_bastion' ||
      runeId === 'rune_ult_shield' ||
      runeId === 'rune_perfect_echo'
    ) {
      score += 7;
    }
  } else if (ley === 'leyline_mirror_tide') {
    // Map #5 already provides 4 springs + 10 cross-bank energy per Perfect Ult:
    // favor shatter, burst, Boss-slayer & paired-synergy payoff over redundant rune_spring_surge.
    if (
      runeId === 'rune_ink_breaker' ||
      runeId === 'rune_perfect_echo' ||
      runeId === 'rune_crit_edge' ||
      runeId === 'rune_combo_chain' ||
      runeId === 'rune_mirror_harmony' ||
      runeId === 'rune_boss_slayer' ||
      runeId === 'rune_ult_power'
    ) {
      score += 7;
    }
  }

  // On Ascension tiers (ultResonanceWindowSec > 0), the resonance window rate-limits ult cadence:
  // once star_chain already has 星(4)+ or >=2 energy/refund runes, shift priority from redundant
  // pure-energy runes toward per-cast damage & frontline payoff runes so ults actually clear waves.
  if (
    archetype.id === 'star_chain' &&
    DIFFICULTY_DEFS[snapshot.difficulty].ultResonanceWindowSec > 0
  ) {
    const starTier = snapshot.synergies.find((s) => s.tag === '星')?.activeTier ?? 0;
    let energyRuneCount = 0;
    if (owned.has('rune_ult_tri_refund')) energyRuneCount++;
    if (owned.has('rune_spring_surge')) energyRuneCount++;
    if (owned.has('rune_echo_reservoir')) energyRuneCount++;
    if (owned.has('rune_wave_charge')) energyRuneCount++;
    if (owned.has('rune_kill_siphon')) energyRuneCount++;
    if (starTier >= 4 || energyRuneCount >= 2) {
      if (
        runeId === 'rune_ult_power' ||
        runeId === 'rune_boss_slayer' ||
        runeId === 'rune_star_resonance' ||
        runeId === 'rune_pierce_afterburn' ||
        runeId === 'rune_vanguard_oath' ||
        runeId === 'rune_shield_bulwark'
      ) {
        score += 8;
      } else if (
        runeId === 'rune_ult_tri_refund' ||
        runeId === 'rune_spring_surge' ||
        runeId === 'rune_wave_charge' ||
        runeId === 'rune_kill_siphon'
      ) {
        score -= 6;
      }
    }
  }

  // Low HP makes healing / shield / clutch runes high priority
  if (
    (runeId === 'rune_gate_bastion' || runeId === 'rune_jade_repair' || runeId === 'rune_blood_pact') &&
    snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.7)
  ) {
    score += 16;
  }

  return score;
}

export function scoreRewardChoice(
  choice: RewardChoice,
  archetype: BuildArchetype,
  snapshot: SimSnapshot,
): number {
  const hasAscendantStars = snapshot.weeklyMutators.includes('mut_ascendant_stars');
  const expectedRunes = Math.min(10, Math.floor(snapshot.wave * 0.4));
  const runeDeficit = snapshot.wave >= 10 ? Math.max(0, expectedRunes - snapshot.runes.length) : 0;

  if (choice.kind === 'rune' && choice.runeId) {
    let score = scoreRuneForArchetype(choice.runeId, archetype, snapshot);
    // Once we have 5+ deployed heroes, combo runes carry huge multiplicative value
    if (snapshot.heroes.length >= 5) score += 6;
    // Catch-up bonus only when board is populated (>=6) and multiplicative runes severely lag wave pace
    if (snapshot.heroes.length >= 6 && runeDeficit >= 2) {
      score += Math.min(16, runeDeficit * 4);
    }
    return score;
  }
  if (choice.kind === 'hero' && choice.heroId) {
    let score = scoreHeroForArchetype(choice.heroId, archetype, snapshot);
    const twoStarCount = snapshot.heroes.filter((h) => h.star >= 2).length;
    if (choice.willStarUp !== null) {
      // Preserve strong 2★/3★ carry merge priority; only soften non-3★ merges when 5+ 2★ heroes exist
      // and the run is severely rune-starved (preventing 8x2★ + 4-rune late-game collapses).
      const starUpExtra =
        choice.willStarUp === 3
          ? 28
          : !hasAscendantStars && twoStarCount >= 5 && runeDeficit >= 3
            ? 8
            : 24;
      score += starUpExtra;
    }
    let activatesAnyTier = false;
    for (const d of choice.synergyDeltas) {
      if (d.activatesTier > 0) {
        activatesAnyTier = true;
        const tierBoost = archetype.primaryTags.includes(d.tag) ? 22 : 13;
        score += tierBoost + (d.activatesTier >= 4 ? 10 : 0);
      }
    }
    // Filling the board up to 5-6 units early is critical
    if (snapshot.heroes.length < 5) score += 10;
    // Avoid hoarding non-merging bench duplicates on a full 8-slot board when runes lag behind
    if (
      snapshot.heroes.length >= 8 &&
      choice.willStarUp === null &&
      !activatesAnyTier &&
      !hasAscendantStars
    ) {
      if (runeDeficit >= 2) {
        score -= 14;
      } else if (snapshot.bench.length >= 2) {
        score -= 8;
      }
    }
    return score;
  }
  if (choice.kind === 'pact' && choice.pactId) {
    switch (choice.pactId) {
      case 'pact_star_ascend':
        return choice.willStarUp === 3 ? 62 : choice.willStarUp === 2 ? 52 : 44;
      case 'pact_tag_imprint': {
        let score = 40;
        for (const d of choice.synergyDeltas) {
          if (d.activatesTier > 0) {
            score += (archetype.primaryTags.includes(d.tag) ? 20 : 12) + (d.activatesTier >= 6 ? 12 : 4);
          }
        }
        return score;
      }
      case 'pact_overdrive_ult': {
        const hasShieldOrFlux =
          snapshot.endlessAffixes.includes('shield_tide') ||
          snapshot.endlessAffixes.includes('resonance_flux') ||
          snapshot.endlessAffixes.includes('banner_vanguard');
        const hasUltBuild =
          archetype.id === 'star_chain' ||
          snapshot.runes.includes('rune_perfect_echo') ||
          snapshot.runes.includes('rune_ult_power');
        return hasShieldOrFlux ? 53 : hasUltBuild ? 50 : 48;
      }
      case 'pact_gate_fortify': {
        if (snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.65)) return 56;
        const shieldPayoff =
          snapshot.runeBonuses.shieldedDamageMult > 1 ||
          snapshot.weeklyMutators.includes('mut_bastion_fervor') ||
          snapshot.synergies.some((s) => s.tag === '盾' && s.activeTier >= 4);
        if (shieldPayoff) return 50;
        return snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.8) ? 47 : 40;
      }
      case 'pact_spirit_reforge': {
        const isNormalCadence = DIFFICULTY_DEFS[snapshot.difficulty].ultResonanceWindowSec === 0;
        let score = isNormalCadence ? 47 : 45;
        if (snapshot.rerolls <= 1) score += 5;
        return score;
      }
      case 'pact_ember_frenzy': {
        const hasFireOrShadow = snapshot.synergies.some(
          (s) => (s.tag === '焰' || s.tag === '影') && s.activeTier >= 2,
        );
        // Align with rewardPreview.ts:1180 (maxBaseHp >= 14): avoid burning -3 maxBaseHp on low-HP-cap runs
        // (e.g. mut_glass_cannon 10/8 HP or post-stack Abyss/Ink <= 13 HP) even at full relative HP.
        if (snapshot.maxBaseHp < 14 || snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.5)) {
          return 30;
        }
        return hasFireOrShadow ? 50 : 40;
      }
      case 'pact_frost_shatter': {
        const hasFrost = snapshot.synergies.some((s) => s.tag === '霜' && s.activeTier >= 2);
        const hasFrostHeart = snapshot.endlessAffixes.includes('frost_heart');
        if (hasFrostHeart) return 34;
        return hasFrost ? 52 : 42;
      }
      case 'pact_terrain_resonance': {
        const idealCount = snapshot.heroes.filter(
          (h) => getHeroTerrainFit(h.id, h.terrain).fit === 'ideal',
        ).length;
        return idealCount >= 5 ? 52 : idealCount >= 3 ? 45 : 36;
      }
      case 'pact_dual_echo': {
        // Align with engine.ts (aftershock cap 80%/100%, self-refund cap 14) & rewardPreview.ts:1191-1213:
        // once stacks >= 3, taking another pact_dual_echo adds +0% echo and +0 refund while still -1 max gateShield.
        let dualEchoStacks = 0;
        const ownedPacts = snapshot.endlessPacts ?? [];
        for (let i = 0; i < ownedPacts.length; i++) {
          if (ownedPacts[i] === 'pact_dual_echo') dualEchoStacks += 1;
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
          return 10;
        }
        const hasResonanceFlux = snapshot.endlessAffixes.includes('resonance_flux');
        const hasShieldTide = snapshot.endlessAffixes.includes('shield_tide');
        const lowHp = snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.45);
        if (lowHp && snapshot.gateShield <= 1) return 36;
        const trimmedGain = hasAftershockMut && dualEchoStacks >= 2 ? 6 : 0;
        return (hasResonanceFlux || hasShieldTide ? 54 : 51) - trimmedGain;
      }
      case 'pact_blood_forge': {
        // engine.ts increments wave before generating Endless pact rewards, so post-W35/W40/W45/W50
        // Boss pact choices observe snapshot.wave === 36/41/46/51 (46 prepares directly for W50 Twin Bosses).
        if (snapshot.wave >= 46) return 56;
        const wantsBossSustain =
          snapshot.wave >= 41 ||
          snapshot.baseHp <= Math.round(snapshot.maxBaseHp * 0.8) ||
          snapshot.runes.includes('rune_interrupt_surge');
        return wantsBossSustain ? 51 : 47;
      }
    }
  }
  return 0;
}

export function performDraft(sim: RunelineSim, archetype: BuildArchetype): void {
  let guard = 0;
  while (guard++ < 10) {
    const snap = sim.getSnapshot();
    if (snap.phase !== 'draft' || !snap.draft) return;
    const remaining = snap.draft.candidates.filter((id) => !snap.draft!.picked.includes(id));
    if (remaining.length === 0) return;

    let bestId = remaining[0]!;
    let bestScore = -Infinity;
    for (const id of remaining) {
      const s = scoreHeroForArchetype(id, archetype, snap);
      if (s > bestScore) {
        bestScore = s;
        bestId = id;
      }
    }
    if (!sim.issueCommand({ type: 'pick_draft_hero', heroId: bestId })) return;
  }
}

export function performRewardPick(sim: RunelineSim, archetype: BuildArchetype): void {
  let snap = sim.getSnapshot();
  if (snap.phase !== 'reward') return;

  const pickBest = (s: SimSnapshot): { index: number; score: number } => {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < s.rewardChoices.length; i++) {
      const sc = scoreRewardChoice(s.rewardChoices[i]!, archetype, s);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = i;
      }
    }
    return { index: bestIdx, score: bestScore };
  };

  let best = pickBest(snap);
  // Spend 1 reroll if all offered choices are off-plan (< 28 score)
  if (best.score < 28 && snap.rerolls > 0) {
    if (sim.issueCommand({ type: 'reroll_reward' })) {
      snap = sim.getSnapshot();
      best = pickBest(snap);
    }
  }

  if (
    snap.rewardChoices.length === 0 ||
    !sim.issueCommand({ type: 'pick_reward', choiceIndex: best.index })
  ) {
    sim.issueCommand({ type: 'skip_reward' });
  }
}

function scoreHeroSlotPlacement(
  heroId: HeroId,
  slotIndex: number,
  archetype: BuildArchetype,
  snapshot: SimSnapshot,
  policy: PlacementPolicy,
): number {
  const slot = getMapDef(snapshot.mapId).slots[slotIndex]!;
  const terrain = slot.terrain;
  const fit = getHeroTerrainFit(heroId, terrain).fit;
  const hasIdealResMut = snapshot.weeklyMutators.includes('mut_ideal_resonance');
  const diffMismatchMult = DIFFICULTY_DEFS[snapshot.difficulty].mismatchedTerrainDamageMult;
  const neutralPenalty =
    (hasIdealResMut ? -22 : 0) +
    (diffMismatchMult < 1 ? (diffMismatchMult <= 0.82 ? -26 : -16) : 0);
  const fitScore =
    fit === 'ideal'
      ? hasIdealResMut
        ? 58
        : 42
      : fit === 'good'
        ? 16
        : neutralPenalty < 0
          ? neutralPenalty
          : 2;
  const owned = new Set(snapshot.runes);

  let runeTerrainBonus = 0;
  if (terrain === 'highland' && owned.has('rune_highland_crown')) runeTerrainBonus += 16;
  if (terrain === 'choke' && owned.has('rune_choke_furnace')) {
    runeTerrainBonus += HERO_DEFS[heroId].splashRadius > 0 ? 20 : 8;
  }
  if (terrain === 'spring' && owned.has('rune_spring_surge')) runeTerrainBonus += 16;

  // Mild archetype terrain tiebreaker (1.00 - 1.12) so ideal hero-terrain fit always wins
  const archTie = 1 + (archetype.preferredTerrainWeight[terrain] - 1) * 0.3;
  const mapPriorities = SLOT_LANE_PRIORITY_BY_MAP[snapshot.mapId] ?? SLOT_LANE_PRIORITY_BY_MAP.qingya_trail;
  const lanePriority = mapPriorities[slotIndex] ?? 1;

  if (policy === 'mismatched') {
    // Deliberately invert hero-terrain fit across the same upper/mid slots without stacking everyone on the exit
    const antiFit = fit === 'ideal' ? -36 : fit === 'good' ? 4 : 26;
    const antiSlot = slotIndex === 3 || slotIndex === 4 || slotIndex === 5 ? 10 : 4;
    return antiFit - runeTerrainBonus + antiSlot;
  }
  return (fitScore + runeTerrainBonus) * archTie * lanePriority;
}

/**
 * Arranges deployed heroes across the 8 terrain slots via deterministic greedy swap passes
 * during prep phase.
 */
export function arrangeBoardPlacement(
  sim: RunelineSim,
  archetype: BuildArchetype,
  policy: PlacementPolicy,
): void {
  // First deploy bench units into any empty board slots (preferring higher star, then unique heroId for synergy count)
  let snap = sim.getSnapshot();
  if (snap.phase !== 'prep') return;

  while (snap.bench.length > 0) {
    const emptyIdx = snap.slots.findIndex((s) => s === null);
    if (emptyIdx === -1) break;
    const deployedIds = new Set<HeroId>();
    for (let i = 0; i < snap.slots.length; i++) {
      const h = snap.slots[i];
      if (h) deployedIds.add(h.id);
    }
    let pickBenchIdx = 0;
    let pickRank = -Infinity;
    for (let b = 0; b < snap.bench.length; b++) {
      const unit = snap.bench[b]!;
      const rank = unit.star * 100 + (deployedIds.has(unit.id) ? 0 : 20);
      if (rank > pickRank) {
        pickRank = rank;
        pickBenchIdx = b;
      }
    }
    if (sim.issueCommand({ type: 'deploy_bench', benchIndex: pickBenchIdx, slotIndex: emptyIdx })) {
      snap = sim.getSnapshot();
    } else {
      break;
    }
  }

  // If the board is full, swap any higher-star bench hero over the lowest-star board hero
  // (preferring to replace a duplicate board copy when tied on star).
  for (let guard = 0; guard < snap.bench.length; guard++) {
    const deployedCounts = new Map<HeroId, number>();
    for (let i = 0; i < snap.slots.length; i++) {
      const h = snap.slots[i];
      if (h) deployedCounts.set(h.id, (deployedCounts.get(h.id) ?? 0) + 1);
    }
    let bestBenchIdx = -1;
    let bestBenchStar = 0;
    let bestBenchUnique = false;
    for (let b = 0; b < snap.bench.length; b++) {
      const unit = snap.bench[b]!;
      const isUnique = !deployedCounts.has(unit.id);
      if (unit.star > bestBenchStar || (unit.star === bestBenchStar && isUnique && !bestBenchUnique)) {
        bestBenchStar = unit.star;
        bestBenchUnique = isUnique;
        bestBenchIdx = b;
      }
    }
    if (bestBenchIdx < 0) break;
    let worstSlot = -1;
    let worstStar = bestBenchStar;
    let worstIsDup = false;
    for (let i = 0; i < snap.slots.length; i++) {
      const h = snap.slots[i];
      if (!h || h.star >= bestBenchStar) continue;
      const isDup = (deployedCounts.get(h.id) ?? 0) >= 2;
      if (h.star < worstStar || (h.star === worstStar && isDup && !worstIsDup)) {
        worstStar = h.star;
        worstIsDup = isDup;
        worstSlot = i;
      }
    }
    if (worstSlot < 0) break;
    if (sim.issueCommand({ type: 'deploy_bench', benchIndex: bestBenchIdx, slotIndex: worstSlot })) {
      snap = sim.getSnapshot();
    } else {
      break;
    }
  }

  // Also replace any 1★ duplicate board copy with a unique bench hero (synergies only count distinct heroIds)
  if (policy === 'optimal') {
    for (let guard = 0; guard < snap.bench.length; guard++) {
      const deployedCounts = new Map<HeroId, number>();
      for (let i = 0; i < snap.slots.length; i++) {
        const h = snap.slots[i];
        if (h) deployedCounts.set(h.id, (deployedCounts.get(h.id) ?? 0) + 1);
      }
      let dupOneStarSlot = -1;
      for (let i = 0; i < snap.slots.length; i++) {
        const h = snap.slots[i];
        if (h && h.star === 1 && (deployedCounts.get(h.id) ?? 0) >= 2) {
          dupOneStarSlot = i;
          break;
        }
      }
      if (dupOneStarSlot < 0) break;
      let uniqueBenchIdx = -1;
      let uniqueBenchScore = -Infinity;
      for (let b = 0; b < snap.bench.length; b++) {
        const unit = snap.bench[b]!;
        if (deployedCounts.has(unit.id)) continue;
        const sc = unit.star * 100 + scoreHeroForArchetype(unit.id, archetype, snap);
        if (sc > uniqueBenchScore) {
          uniqueBenchScore = sc;
          uniqueBenchIdx = b;
        }
      }
      if (uniqueBenchIdx < 0) break;
      if (sim.issueCommand({ type: 'deploy_bench', benchIndex: uniqueBenchIdx, slotIndex: dupOneStarSlot })) {
        snap = sim.getSnapshot();
      } else {
        break;
      }
    }
  }

  // Pairwise improvement hill-climb (at most 16 passes, strictly increasing total score)
  for (let pass = 0; pass < 16; pass++) {
    snap = sim.getSnapshot();
    let bestGain = 0.01;
    let swapA = -1;
    let swapB = -1;

    const mapSlots = getMapDef(snap.mapId).slots;
    const isMirrorMap = snap.mapId === 'mirror_crossing' && policy === 'optimal';
    const isMirrorAscension = snap.activeMapLeyline?.id === 'leyline_mirror_tide';
    const hasIdealResMut = snap.weeklyMutators.includes('mut_ideal_resonance');
    const baseSlotIds: (HeroId | null)[] = isMirrorMap
      ? snap.slots.map((s) => s?.id ?? null)
      : [];
    const baseMirrorBonus = isMirrorMap
      ? computeMirrorBoardBonus(baseSlotIds, isMirrorAscension, hasIdealResMut)
      : 0;
    for (let i = 0; i < mapSlots.length; i++) {
      const hA = snap.slots[i];
      for (let j = i + 1; j < mapSlots.length; j++) {
        const hB = snap.slots[j];
        if (!hA && !hB) continue;

        const cur =
          (hA ? scoreHeroSlotPlacement(hA.id, i, archetype, snap, policy) : 0) +
          (hB ? scoreHeroSlotPlacement(hB.id, j, archetype, snap, policy) : 0);
        let swapped =
          (hA ? scoreHeroSlotPlacement(hA.id, j, archetype, snap, policy) : 0) +
          (hB ? scoreHeroSlotPlacement(hB.id, i, archetype, snap, policy) : 0);
        if (isMirrorMap) {
          const prevA = baseSlotIds[i]!;
          const prevB = baseSlotIds[j]!;
          baseSlotIds[i] = prevB;
          baseSlotIds[j] = prevA;
          const nextMirrorBonus = computeMirrorBoardBonus(
            baseSlotIds,
            isMirrorAscension,
            hasIdealResMut,
          );
          baseSlotIds[i] = prevA;
          baseSlotIds[j] = prevB;
          swapped += nextMirrorBonus - baseMirrorBonus;
        }
        const gain = swapped - cur;
        if (gain > bestGain) {
          bestGain = gain;
          swapA = i;
          swapB = j;
        }
      }
    }

    if (swapA >= 0 && swapB >= 0) {
      if (!sim.issueCommand({ type: 'swap_slot', fromSlot: swapA, toSlot: swapB })) break;
    } else if (isMirrorMap) {
      // Break 1-swap Mirror Link local optima on Map #5 (e.g. swapping two ideal heroes + moving a partner onto the outer bank)
      const evalFullBoard = (ids: readonly (HeroId | null)[]): number => {
        let total = computeMirrorBoardBonus(ids, isMirrorAscension, hasIdealResMut);
        for (let k = 0; k < ids.length; k++) {
          const id = ids[k];
          if (id) total += scoreHeroSlotPlacement(id, k, archetype, snap, policy);
        }
        return total;
      };
      const baseTotal = evalFullBoard(baseSlotIds);
      let best2Gain = 0.01;
      let s1A = -1;
      let s1B = -1;
      let s2A = -1;
      let s2B = -1;
      const partnerOf = (slotIdx: number): number => {
        for (let p = 0; p < MIRROR_CROSSING_PAIRS.length; p++) {
          const [x, y] = MIRROR_CROSSING_PAIRS[p]!;
          if (x === slotIdx) return y;
          if (y === slotIdx) return x;
        }
        return -1;
      };
      const work = [...baseSlotIds];
      for (let i = 0; i < mapSlots.length; i++) {
        for (let j = i + 1; j < mapSlots.length; j++) {
          if (!work[i] && !work[j]) continue;
          const t1 = work[i]!;
          work[i] = work[j]!;
          work[j] = t1;
          const pI = partnerOf(i);
          const pJ = partnerOf(j);
          const anchors = pI === pJ ? [pI] : [pI, pJ];
          for (let aIdx = 0; aIdx < anchors.length; aIdx++) {
            const anchor = anchors[aIdx]!;
            if (anchor < 0) continue;
            for (let k = 0; k < mapSlots.length; k++) {
              if (k === anchor || (!work[anchor] && !work[k])) continue;
              const t2 = work[anchor]!;
              work[anchor] = work[k]!;
              work[k] = t2;
              const gain2 = evalFullBoard(work) - baseTotal;
              if (gain2 > best2Gain) {
                best2Gain = gain2;
                s1A = i;
                s1B = j;
                s2A = anchor;
                s2B = k;
              }
              work[k] = work[anchor]!;
              work[anchor] = t2;
            }
          }
          work[j] = work[i]!;
          work[i] = t1;
        }
      }
      if (s1A >= 0 && s2A >= 0) {
        if (!sim.issueCommand({ type: 'swap_slot', fromSlot: s1A, toSlot: s1B })) break;
        if (!sim.issueCommand({ type: 'swap_slot', fromSlot: s2A, toSlot: s2B })) break;
      } else {
        break;
      }
    } else {
      break;
    }
  }
}

/**
 * Decides at most 1 manual ult cast per reaction check according to UltPolicy.
 * Returns true if an ult was cast.
 */
export function decideAndCastUlt(sim: RunelineSim, policy: UltPolicy): boolean {
  if (policy === 'no_ult') return false;

  const snap = sim.getSnapshot();
  if (snap.phase !== 'wave' || snap.enemies.length === 0) return false;

  if (policy === 'spam_ult') {
    let castAny = false;
    for (let i = 0; i < snap.heroes.length; i++) {
      const h = snap.heroes[i]!;
      if (h.energy >= h.maxEnergy) {
        if (sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex })) {
          castAny = true;
        }
      }
    }
    return castAny;
  }

  // smart_ult: setup -> 破阵绝机 chains, overcharge awareness, and clutch gate defense
  const hasOverchargeAmp =
    snap.runeBonuses.overchargeAmpPer10 > 0 ||
    snap.weeklyMutators.includes('mut_overcharge_tide');
  const hasExecWindowMut = snap.weeklyMutators.includes('mut_execution_window');
  const hasCrossfireTempoMut = snap.weeklyMutators.includes('mut_crossfire_tempo');
  const hasGateCrescendoMut = snap.weeklyMutators.includes('mut_gate_crescendo');
  const hasAftershockPulseMut = snap.weeklyMutators.includes('mut_aftershock_pulse');
  const hasReadyBurstAlly = snap.heroes.some(
    (h) => !SETUP_ULT_HEROES.has(h.id) && h.energy >= h.maxEnergy * 0.88,
  );
  const hasReadySetup = snap.heroes.some(
    (h) => SETUP_ULT_HEROES.has(h.id) && h.energy >= h.maxEnergy,
  );
  const hasShieldTier6 = snap.synergies.some((s) => s.tag === '盾' && s.activeTier >= 6);
  let leadingDanger = 0;
  for (let i = 0; i < snap.enemies.length; i++) {
    const dr = snap.enemies[i]!.dangerRatio;
    if (dr > leadingDanger) leadingDanger = dr;
  }
  const waveEmergency = leadingDanger >= 0.64;
  const hasActiveBoss = snap.activeBoss !== null && snap.activeBoss !== undefined;
  let readyUltCount = 0;
  for (let i = 0; i < snap.heroes.length; i++) {
    if (snap.heroes[i]!.energy >= snap.heroes[i]!.maxEnergy) readyUltCount++;
  }
  // Keep 1 ready ult in reserve to interrupt an active Boss's upcoming red telegraph
  // instead of dumping the sole ready bar on a low-priority 'good' cast during safe waves.
  const reserveBossInterrupt =
    hasActiveBoss && !snap.anyBossTelegraph && !waveEmergency && readyUltCount <= 1;

  let bestSlot = -1;
  let bestPriority = -Infinity;

  for (let i = 0; i < snap.heroes.length; i++) {
    const h = snap.heroes[i]!;
    if (h.energy < h.maxEnergy) continue;
    const preview = sim.previewUlt(h.slotIndex);
    if (!preview || preview.hitCount <= 0) continue;

    const isSetup = SETUP_ULT_HEROES.has(h.id);
    const isLastDitch = preview.maxDangerRatio >= 0.86;
    const isConflictEmergency = preview.maxDangerRatio >= 0.95;

    if (preview.ultConflict && !isConflictEmergency) {
      continue;
    }
    if (preview.grade === 'early' && !isLastDitch) {
      continue;
    }

    let priority = -Infinity;
    if (preview.grade === 'perfect') {
      priority = 110 + preview.hitCount * 6 + preview.comboCount * 9 + preview.maxDangerRatio * 20;
      // Immediately interrupt red-telegraphed boss skills with highest priority (only if this cast will actually land in time!)
      if (preview.willInterruptBoss) {
        priority += 200;
      }
      // Cleanly exploit combo-exempt follow-ups during Ascension resonance windows
      const isResonanceFollowUp = snap.ultResonanceTimer > 0 && !preview.ultConflict;
      if (isResonanceFollowUp) {
        priority += 25;
      }
      // Under mut_aftershock_pulse, non-conflicting >=3 effective-hit Perfect ults trigger 30% armor-ignore 1.5x-shatter aftershock
      const aftershockEffectiveHits = preview.effectiveHitCount ?? preview.hitCount;
      if (hasAftershockPulseMut && !preview.ultConflict && aftershockEffectiveHits >= 3) {
        priority += 28;
      }
      // Immediately cash in active setup debuffs with burst payoffs before setup timers tick down
      if (!isSetup && preview.comboCount > 0) {
        priority += 20;
      }
      // Under mut_crossfire_tempo, strictly cash in armed 4.5s crossfire relays (via preview.crossfireRelay)
      // and avoid back-to-back casts by the same heroId while a relay window is active
      if (preview.crossfireRelay) {
        priority += 24;
      } else if (
        hasCrossfireTempoMut &&
        (snap.mutCrossfireWindowTimer ?? 0) > 0 &&
        snap.mutCrossfireLastHeroId === h.id
      ) {
        priority -= 14;
      }
      // Fire control/vuln/armor-break setup ults first so burst allies immediately hit frozen/debuffed packs
      if (isSetup && hasReadyBurstAlly) priority += 30;
      // When holding 蓄势待发符, let burst ults build overcharge briefly on safe non-Boss packs;
      // under mut_overcharge_tide alone (-15% basic regen), only hold briefly to 118 so wave tempo never stalls.
      const holdTarget =
        snap.runeBonuses.overchargeAmpPer10 > 0
          ? Math.min(h.maxOvercharge - 10, 145)
          : Math.min(h.maxOvercharge - 10, 118);
      if (
        hasOverchargeAmp &&
        !isSetup &&
        !hasActiveBoss &&
        !waveEmergency &&
        !preview.willInterruptBoss &&
        !isResonanceFollowUp &&
        preview.maxDangerRatio < 0.62 &&
        h.energy < holdTarget
      ) {
        priority = -Infinity;
      }
      // Under mut_execution_window, briefly wait if a safe non-Boss burst ult would only hit healthy (>=70% HP) enemies
      if (
        priority > -Infinity &&
        hasExecWindowMut &&
        !isSetup &&
        !hasActiveBoss &&
        !waveEmergency &&
        !preview.willInterruptBoss &&
        !isResonanceFollowUp &&
        preview.maxDangerRatio < 0.56 &&
        h.energy < h.maxOvercharge - 8
      ) {
        const rSq = preview.radius * preview.radius;
        let hasLowHp = false;
        for (let k = 0; k < snap.enemies.length; k++) {
          const e = snap.enemies[k]!;
          if (e.hp > 0 && e.hp <= e.maxHp * 0.68) {
            const dx = e.x - preview.x;
            const dy = e.y - preview.y;
            if (dx * dx + dy * dy <= rSq) {
              hasLowHp = true;
              break;
            }
          }
        }
        if (!hasLowHp) {
          priority = -Infinity;
        }
      }
      // Under mut_gate_crescendo, briefly wait if a safe non-Boss burst ult would fire before the >=60% inner ambush zone
      if (
        priority > -Infinity &&
        hasGateCrescendoMut &&
        !isSetup &&
        !hasActiveBoss &&
        !waveEmergency &&
        !preview.willInterruptBoss &&
        !isResonanceFollowUp &&
        preview.maxDangerRatio < 0.57 &&
        h.energy < h.maxOvercharge - 8
      ) {
        priority = -Infinity;
      }
      // Under mut_aftershock_pulse, briefly hold safe non-Boss <3 effective-hit bursts for a cluster
      // so Perfect ults reliably trigger the 30% armor-ignore 1.5x-shatter aftershock.
      if (
        priority > -Infinity &&
        hasAftershockPulseMut &&
        aftershockEffectiveHits < 3 &&
        !isSetup &&
        !hasActiveBoss &&
        !waveEmergency &&
        !preview.willInterruptBoss &&
        !isResonanceFollowUp &&
        !preview.crossfireRelay &&
        preview.maxDangerRatio < 0.6 &&
        h.energy < h.maxOvercharge - 8
      ) {
        priority = -Infinity;
      }
    } else if (preview.grade === 'good') {
      const crossfireWindowActive =
        hasCrossfireTempoMut && (snap.mutCrossfireWindowTimer ?? 0) > 0;
      if (waveEmergency) {
        priority = 92 + (isSetup ? 12 : 0) + preview.maxDangerRatio * 22;
      } else if (crossfireWindowActive) {
        // Under mut_crossfire_tempo, never break an active 4.5s relay window with a non-perfect ult
        priority = -Infinity;
      } else if (reserveBossInterrupt && h.energy < h.maxOvercharge - 2) {
        // Hold the sole ready ult for the active Boss's red telegraph interrupt (or a perfect window)
        priority = -Infinity;
      } else if (
        snap.gateShield <= 0 &&
        (hasShieldTier6 || snap.runeBonuses.shieldedDamageMult > 1) &&
        SHIELD_ULT_HEROES.has(h.id) &&
        preview.maxDangerRatio >= 0.35
      ) {
        priority = (hasCrossfireTempoMut ? 82 : 96) + preview.hitCount * 4;
      } else if (isSetup && hasReadyBurstAlly && (preview.hitCount >= 3 || hasActiveBoss)) {
        // When no relay window is active yet, allow a setup opener so the ready burst ally can land a clean 破阵绝机
        priority = (hasCrossfireTempoMut ? 86 : 95) + preview.hitCount * 5;
      } else if (
        !hasCrossfireTempoMut &&
        snap.ultResonanceTimer === 0 &&
        hasActiveBoss &&
        !hasReadySetup &&
        preview.maxDangerRatio >= 0.42 &&
        h.energy >= h.maxEnergy + (hasOverchargeAmp ? 18 : 8)
      ) {
        priority = 84 + preview.hitCount * 4 + preview.maxDangerRatio * 10;
      } else if (
        !hasCrossfireTempoMut &&
        !hasOverchargeAmp &&
        !hasAftershockPulseMut &&
        snap.ultResonanceTimer === 0 &&
        preview.maxDangerRatio >= 0.5 &&
        h.energy >= h.maxEnergy + 14
      ) {
        priority = 78 + preview.hitCount * 4;
      } else if (h.energy >= h.maxOvercharge - 4) {
        priority = (hasCrossfireTempoMut ? 58 : 65) + preview.hitCount * 4;
      }
    } else if (!preview.ultConflict && isLastDitch) {
      priority = 98 + preview.maxDangerRatio * 20;
    } else if (preview.ultConflict && isConflictEmergency) {
      priority = 90 + preview.maxDangerRatio * 20;
    }

    if (priority > bestPriority) {
      bestPriority = priority;
      bestSlot = h.slotIndex;
    }
  }

  if (bestSlot >= 0) {
    return sim.issueCommand({ type: 'cast_ult', slotIndex: bestSlot });
  }
  return false;
}
