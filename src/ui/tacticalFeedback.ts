import {
  ENEMY_DEFS,
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  computeProjectedHeroRange,
  generateEndlessWave,
  getDifficultyDef,
  getHeroTerrainFit,
  getMapDef,
  getMapMirrorPartnerSlot,
  getPuzzleDef,
  getTerrainBonus,
  getWaveDef,
  sampleMapPathInto,
  type DifficultyId,
  type EndlessPactId,
  type EnemyId,
  type EnemyState,
  type HeroId,
  type SimSnapshot,
  type Tag,
  type TerrainType,
  type UltPreview,
  type WaveDef,
  type WeeklyMutatorId,
} from '../sim';
import {
  SLOT_KEY_ACTIONS,
  formatKeyCodeLabel,
  type KeyBindings,
} from '../meta/settings';

/**
 * Returns the cumulative extra terrain-bonus ratio granted by `pact_terrain_resonance`
 * (+50% per stack, matching `src/sim/engine.ts`).
 */
export function getTerrainResonanceExtraRatio(
  endlessPacts: readonly EndlessPactId[] | undefined,
): number {
  if (!endlessPacts || endlessPacts.length === 0) return 0;
  let stacks = 0;
  for (let i = 0; i < endlessPacts.length; i++) {
    if (endlessPacts[i] === 'pact_terrain_resonance') stacks += 1;
  }
  return stacks * 0.5;
}

/**
 * Total ult damage bonus per 10 overcharge energy above 100 (matches `src/sim/engine.ts`:
 * `rune_overcharge_amp` +6%/10 + `mut_overcharge_tide` +8%/10).
 */
export function computeEffectiveOverchargeAmpPer10(
  snapshot: Pick<SimSnapshot, 'runeBonuses' | 'weeklyMutators'>,
): number {
  return (
    snapshot.runeBonuses.overchargeAmpPer10 +
    (snapshot.weeklyMutators.includes('mut_overcharge_tide') ? 0.08 : 0)
  );
}

/**
 * Exact continuous overcharge ult damage bonus percentage (matches `src/sim/engine.ts`:
 * `(overchargeAmt / 10) * ocAmpPer10`).
 */
export function computeOverchargeBonusPct(
  snapshot: Pick<SimSnapshot, 'runeBonuses' | 'weeklyMutators'>,
  overchargeAmt: number,
): number {
  if (overchargeAmt <= 0) return 0;
  const ampPer10 = computeEffectiveOverchargeAmpPer10(snapshot);
  if (ampPer10 <= 0) return 0;
  return Math.round((overchargeAmt / 10) * ampPer10 * 100);
}

/**
 * Exact stored overcharge energy forfeited if `hero` casts during 过早散阵 or 灵脉冲突
 * (mirrors `RunelineSim.getPostCastRefundCaps` & `handleCastUlt` in `src/sim/engine.ts`).
 */
export function computeForfeitedOverchargeEnergy(
  hero: Pick<SimSnapshot['heroes'][number], 'energy' | 'maxEnergy' | 'maxOvercharge'>,
): number {
  const ocExtra = Math.max(0, hero.energy - hero.maxEnergy);
  if (ocExtra <= 0) return 0;
  const buffer = Math.max(40, hero.maxOvercharge - hero.maxEnergy);
  const baseCap = buffer <= 50 ? 65 : Math.min(82, Math.max(65, buffer));
  return Math.floor(Math.min(baseCap, ocExtra));
}

const TERRAIN_CN_LABELS: Readonly<Record<TerrainType, string>> = {
  highland: '高台',
  choke: '隘口',
  spring: '泉眼',
};

/**
 * Computes current Map #1 Ascension `leyline_tri_balance` (三才镇岳阵) activation status,
 * strictly mirroring `RunelineSim.isTriBalanceLeylineActive()` (all 3 terrains occupied by
 * non-mismatched `fit !== 'neutral'` heroes).
 */
export function getTriBalanceStatus(
  snapshot: SimSnapshot,
): { readonly active: boolean; readonly missing: readonly TerrainType[] } | null {
  if (snapshot.activeMapLeyline?.id !== 'leyline_tri_balance') return null;
  let hasHighland = false;
  let hasChoke = false;
  let hasSpring = false;
  for (let i = 0; i < snapshot.slots.length; i++) {
    const h = snapshot.slots[i];
    if (!h) continue;
    if (getHeroTerrainFit(h.id, h.terrain).fit === 'neutral') continue;
    if (h.terrain === 'highland') hasHighland = true;
    else if (h.terrain === 'choke') hasChoke = true;
    else if (h.terrain === 'spring') hasSpring = true;
  }
  const missing: TerrainType[] = [];
  if (!hasHighland) missing.push('highland');
  if (!hasChoke) missing.push('choke');
  if (!hasSpring) missing.push('spring');
  return { active: missing.length === 0, missing };
}

/**
 * Projects whether placing/moving/swapping `movingHeroId` onto `destSlot` will
 * activate (`'activates'`) or break (`'breaks'`) Map #1 Ascension `leyline_tri_balance`.
 */
export function predictTriBalanceAfterMove(
  snapshot: SimSnapshot,
  movingHeroId: HeroId,
  destSlot: number,
  vacatedSlot: number | null,
  displacedHeroId: HeroId | null,
): 'activates' | 'breaks' | null {
  const cur = getTriBalanceStatus(snapshot);
  if (!cur) return null;
  const mapSlots = getMapDef(snapshot.mapId).slots;
  let nextH = false;
  let nextC = false;
  let nextS = false;
  for (let i = 0; i < snapshot.slots.length; i++) {
    let heroId: HeroId | null;
    if (i === destSlot) {
      heroId = movingHeroId;
    } else if (vacatedSlot !== null && i === vacatedSlot) {
      heroId = displacedHeroId;
    } else {
      heroId = snapshot.slots[i]?.id ?? null;
    }
    if (!heroId) continue;
    const terrain = mapSlots[i]?.terrain;
    if (!terrain || getHeroTerrainFit(heroId, terrain).fit === 'neutral') continue;
    if (terrain === 'highland') nextH = true;
    else if (terrain === 'choke') nextC = true;
    else if (terrain === 'spring') nextS = true;
  }
  const nextActive = nextH && nextC && nextS;
  if (!cur.active && nextActive) return 'activates';
  if (cur.active && !nextActive) return 'breaks';
  return null;
}

/**
 * Concise 1-line Ascension Map Leyline status for the Slot Inspector (covers all 5 maps).
 */
export function describeActiveMapLeylineForSlot(
  snapshot: SimSnapshot,
  slotIndex: number,
): { readonly text: string; readonly tone: 'active' | 'warn' | 'info' } | null {
  const leyline = snapshot.activeMapLeyline;
  if (!leyline) return null;
  const slotDef = getMapDef(snapshot.mapId).slots[slotIndex];
  const hero = snapshot.slots[slotIndex];
  if (!slotDef) return null;

  if (leyline.id === 'leyline_tri_balance') {
    const tri = getTriBalanceStatus(snapshot);
    if (tri?.active) {
      return {
        text: `✦ 地脉·${leyline.name}已启：全队绝机+12%/+1盾 · 持盾+8%伤(近关+16%)`,
        tone: 'active',
      };
    }
    const missText = (tri?.missing ?? []).map((t) => TERRAIN_CN_LABELS[t]).join('/');
    return {
      text: `⚠ 地脉·${leyline.name}未齐（缺非错配${missText || '三地形'} · 补齐即启全队绝机+12%/+1盾）`,
      tone: 'warn',
    };
  }
  if (leyline.id === 'leyline_mirror_tide') {
    const linked = Boolean(snapshot.mirrorLinkedSlots?.includes(slotIndex));
    return linked
      ? {
          text: `✦ 地脉·${leyline.name}生效：镜映直伤/大招+18% · 暴+12% · 碎盾+30% · 对岸+10能`,
          tone: 'active',
        }
      : {
          text: `地脉·${leyline.name}：与对岸放同羁绊英雄激活跨岸+18%伤/+12%暴/+30%碎盾`,
          tone: 'info',
        };
  }
  if (leyline.id === 'leyline_highland_pierce') {
    const onTerrain = slotDef.terrain === 'highland' && Boolean(hero);
    return onTerrain
      ? {
          text: `✦ 地脉·${leyline.name}生效：高台穿甲+28% · 直伤+20% · 攻速+12% · 碎盾+45%`,
          tone: 'active',
        }
      : {
          text: `地脉·${leyline.name}：换入高台位享+28%穿甲/+20%直伤/+12%攻速/+45%碎盾`,
          tone: 'info',
        };
  }
  if (leyline.id === 'leyline_spiral_vortex') {
    const onTerrain = slotDef.terrain === 'choke' && Boolean(hero);
    return onTerrain
      ? {
          text: `✦ 地脉·${leyline.name}生效：隘口群伤+15% · 击退+25% · 大招范围+12%`,
          tone: 'active',
        }
      : {
          text: `地脉·${leyline.name}：换入隘口位享群伤+15% / 击退+25% / 大招范围+12%`,
          tone: 'info',
        };
  }
  if (leyline.id === 'leyline_spring_echo') {
    const onTerrain = slotDef.terrain === 'spring' && Boolean(hero);
    return onTerrain
      ? {
          text: `✦ 地脉·${leyline.name}生效：泉眼回能+24% · 控时+15% · 受控/起手目标+22%伤/+30%碎盾`,
          tone: 'active',
        }
      : {
          text: `地脉·${leyline.name}：换入泉眼位回能+24%/控时+15%（全队对受控/起手+22%伤/+30%碎盾）`,
          tone: 'info',
        };
  }
  return { text: `地脉·${leyline.name}：${leyline.shortTag}`, tone: 'info' };
}

/**
 * Mirrors `RunelineSim.isHeroIdealResonant`: true when the deployed hero sits on its own
 * ideal terrain OR (on Map #5 `mirror_crossing`) is Mirror-Linked to a partner occupying
 * this hero's ideal terrain.
 */
export function isSlotIdealResonant(snapshot: SimSnapshot, slotIndex: number): boolean {
  const hero = snapshot.slots[slotIndex];
  if (!hero) return false;
  if (getHeroTerrainFit(hero.id, hero.terrain).fit === 'ideal') return true;
  if (
    snapshot.mapId === 'mirror_crossing' &&
    snapshot.mirrorLinkedSlots &&
    snapshot.mirrorLinkedSlots.includes(slotIndex)
  ) {
    const partnerSlot = getMapMirrorPartnerSlot(snapshot.mapId, slotIndex);
    const partner = partnerSlot !== null ? snapshot.slots[partnerSlot] : null;
    if (
      partner &&
      partner.id !== hero.id &&
      getHeroTerrainFit(hero.id, partner.terrain).fit === 'ideal'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Effective neutral-terrain damage multiplier on a deployed slot (matches `src/sim/engine.ts`):
 * - Ascension `mismatchedTerrainDamageMult` (0.88 Ink / 0.80 Abyss) applies on own `neutral` slot.
 * - `mut_ideal_resonance` (`0.85×`) stacks multiplicatively on own `neutral` slot unless rescued
 *   via Map #5 Mirror Link cross-bank ideal resonance (`isSlotIdealResonant`).
 */
export function computeSlotMismatchDamageMult(snapshot: SimSnapshot, slotIndex: number): number {
  const hero = snapshot.slots[slotIndex];
  if (!hero) return 1;
  if (getHeroTerrainFit(hero.id, hero.terrain).fit !== 'neutral') return 1;
  const ascMult = getDifficultyDef(snapshot.difficulty).mismatchedTerrainDamageMult;
  const mutMult =
    snapshot.weeklyMutators.includes('mut_ideal_resonance') &&
    !isSlotIdealResonant(snapshot, slotIndex)
      ? 0.85
      : 1;
  return ascMult * mutMult;
}

export type SwapFitTone = 'ideal' | 'good' | 'mismatch' | 'neutral';

export interface SwapFitBadge {
  readonly tone: SwapFitTone;
  readonly label: string;
  readonly shortLabel: string;
}

/**
 * Exact 8 heroes whose manual ult applies knockback or freeze and therefore shatters
 * an active `horn_charger` sprint into 2.5s of 25% vulnerability (mirrors `src/sim/engine.ts`).
 */
export const CHARGE_SHATTER_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
  'jinge',
  'linyan',
  'luodun',
  'bingzhang',
  'shuangxing',
  'xuanpan',
  'moyu',
  'shuangzhu',
]);

/**
 * Exact 13 heroes whose manual ult plants `ultSetupTimer` when cast first (non-early, non-conflict),
 * priming a follow-up ✦连招绝机 payoff (mirrors `src/sim/engine.ts`).
 */
export const SETUP_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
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
  'moxiao',
  'chiwei',
  'yingfeng',
]);

/** Exact 4 frost-control heroes whose manual ult freezes and pauses `banner_spirit` aura pulses. */
export const BANNER_FREEZE_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
  'linyan',
  'bingzhang',
  'shuangxing',
  'shuangzhu',
]);

/** Exact 5 heroes whose manual ult grants gate shield on non-early/non-conflict casts. */
export const SHIELD_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
  'luodun',
  'bingzhang',
  'xuanpan',
  'qingsuo',
  'chigang',
]);

/** Exact 7 heroes whose kit applies burn DoT (exempt from mut_gate_crescendo <42% direct-hit penalty). */
export const BURN_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
  'chizhu',
  'yanzhui',
  'luodun',
  'jinsha',
  'shuangzhu',
  'chiwei',
  'chigang',
]);

/**
 * Exact 7 heroes whose non-early/non-conflict manual ult either applies burn DoT or detonates burn
 * (`isDirectHitOverride = false` in `engine.ts:4205-4249` for `yanzhui`, plus 3.5s ult burn DoT),
 * so those burn components are exempt from `mut_gate_crescendo`'s `<42%` `-20%` direct-hit penalty.
 */
export const BURN_ULT_HERO_IDS: ReadonlySet<HeroId> = new Set<HeroId>([
  'chizhu',
  'yanzhui',
  'luodun',
  'jinsha',
  'shuangzhu',
  'chiwei',
  'chigang',
]);

export type CrossfireUltState = 'none' | 'open' | 'relay' | 'refresh_same' | 'break';

export interface LiveCrossfireVerdict {
  readonly state: CrossfireUltState;
  readonly willClearOpenWindow: boolean;
  readonly chizhuWindowExpired: boolean;
  readonly lastHeroId: HeroId | null;
  readonly liveRefundEnergy: number;
}

const CHIZHU_CROSSFIRE_MIN_WINDOW_SEC = 0.25 + 1e-9;

/**
 * Evaluates live `mut_crossfire_tempo` (连阵交锋) ult state strictly against the current frame's
 * `snapshot.mutCrossfireWindowTimer` & `mutCrossfireLastHeroId` (protecting against cached
 * `UltPreview.crossfireRelay` / `+10` refund staleness across v13 preview cache windows and
 * `chizhu`'s 0.25s telegraph cutoff).
 */
export function evaluateLiveCrossfireUltState(
  snapshot: Pick<
    SimSnapshot,
    'weeklyMutators' | 'mutCrossfireWindowTimer' | 'mutCrossfireLastHeroId'
  >,
  preview: Pick<UltPreview, 'heroId' | 'grade' | 'ultConflict' | 'crossfireRelay' | 'refundEnergy'>,
): LiveCrossfireVerdict {
  const baseRefund = Math.round(preview.refundEnergy);
  if (!snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
    return {
      state: 'none',
      willClearOpenWindow: false,
      chizhuWindowExpired: false,
      lastHeroId: null,
      liveRefundEnergy: baseRefund,
    };
  }
  const windowTimer = snapshot.mutCrossfireWindowTimer ?? 0;
  const lastHeroId = snapshot.mutCrossfireLastHeroId ?? null;
  const isPerfectClean = preview.grade === 'perfect' && !preview.ultConflict;
  if (!isPerfectClean) {
    const adjustedRefund = preview.crossfireRelay ? Math.max(0, baseRefund - 10) : baseRefund;
    return {
      state: 'break',
      willClearOpenWindow: windowTimer > 0,
      chizhuWindowExpired: false,
      lastHeroId,
      liveRefundEnergy: adjustedRefund,
    };
  }
  if (windowTimer > 0 && lastHeroId !== null) {
    if (lastHeroId === preview.heroId) {
      const adjustedRefund = preview.crossfireRelay ? Math.max(0, baseRefund - 10) : baseRefund;
      return {
        state: 'refresh_same',
        willClearOpenWindow: false,
        chizhuWindowExpired: false,
        lastHeroId,
        liveRefundEnergy: adjustedRefund,
      };
    }
    const minSec = preview.heroId === 'chizhu' ? CHIZHU_CROSSFIRE_MIN_WINDOW_SEC : 0;
    if (windowTimer > minSec) {
      return {
        state: 'relay',
        willClearOpenWindow: false,
        chizhuWindowExpired: false,
        lastHeroId,
        liveRefundEnergy: baseRefund,
      };
    }
    const adjustedRefund = preview.crossfireRelay ? Math.max(0, baseRefund - 10) : baseRefund;
    return {
      state: 'open',
      willClearOpenWindow: false,
      chizhuWindowExpired: preview.heroId === 'chizhu',
      lastHeroId,
      liveRefundEnergy: adjustedRefund,
    };
  }
  const adjustedRefund = preview.crossfireRelay ? Math.max(0, baseRefund - 10) : baseRefund;
  return {
    state: 'open',
    willClearOpenWindow: false,
    chizhuWindowExpired: false,
    lastHeroId,
    liveRefundEnergy: adjustedRefund,
  };
}

export interface SlotRoadCoverage {
  readonly coveragePct: number;
  readonly passCount: number;
}

/**
 * Measures what percentage of the map's road falls inside a hero's projected range at `slotIndex`,
 * plus how many disjoint road segments/bends (`passCount`, e.g. 2 = crossing double bend) are covered.
 * Zero per-sample allocations (reuses module scratch point).
 */
export function measureSlotRoadCoverage(
  snapshot: Pick<SimSnapshot, 'mapId' | 'runeBonuses' | 'weeklyMutators' | 'endlessPacts'>,
  slotIndex: number,
  heroId: HeroId,
  projectedRange?: number,
): SlotRoadCoverage {
  const mapDef = getMapDef(snapshot.mapId);
  const slot = mapDef.slots[slotIndex];
  if (!slot) return { coveragePct: 0, passCount: 0 };
  const range =
    projectedRange ??
    computeProjectedHeroRange(
      heroId,
      slot.terrain,
      snapshot.runeBonuses,
      snapshot.weeklyMutators,
      getTerrainResonanceExtraRatio(snapshot.endlessPacts),
    );
  const rSq = range * range;
  const totalLen = mapDef.totalLength;
  const samples = 48;
  let hits = 0;
  let passCount = 0;
  let prevIn = false;
  for (let i = 0; i <= samples; i++) {
    sampleMapPathInto(snapshot.mapId, (i / samples) * totalLen, GATE_ZONE_SAMPLE_PT);
    const dx = GATE_ZONE_SAMPLE_PT.x - slot.x;
    const dy = GATE_ZONE_SAMPLE_PT.y - slot.y;
    const inRange = dx * dx + dy * dy <= rSq;
    if (inRange) {
      hits += 1;
      if (!prevIn) passCount += 1;
    }
    prevIn = inRange;
  }
  return {
    coveragePct: Math.round((hits / (samples + 1)) * 100),
    passCount,
  };
}

/**
 * Standalone stealth-wave predicate (kept separate from `getUpcomingWaveTerrainMask`
 * so existing exact-integer bitmask contracts stay untouched).
 * Mirrors `buildPrepWaveIntel` stealth detection: native `isStealth` enemies,
 * Ascension veiled stealth (`veiledStealthSec > 0`), and Endless `shroud_mist`.
 */
export function hasUpcomingStealthWave(snapshot: SimSnapshot): boolean {
  const waveDef = resolveUpcomingWaveDef(snapshot);
  if (!waveDef) return false;
  const diffDef = getDifficultyDef(snapshot.difficulty);
  const checkAscVeil = diffDef.veiledStealthSec > 0;
  const checkEndlessShroud =
    snapshot.endlessMode && snapshot.endlessAffixes.includes('shroud_mist');
  for (let i = 0; i < waveDef.groups.length; i++) {
    const g = waveDef.groups[i]!;
    if (g.count <= 0) continue;
    const def = ENEMY_DEFS[g.enemyId];
    if (def.isStealth) return true;
    const isVeiledCandidate =
      Boolean(def.isElite) ||
      Boolean(def.summonInterval && def.summonInterval > 0) ||
      Boolean(def.healInterval && def.healInterval > 0) ||
      Boolean(def.explodeRadius && def.explodeRadius > 0);
    if (checkAscVeil && isVeiledCandidate) return true;
    if (
      checkEndlessShroud &&
      (isVeiledCandidate || g.enemyId === 'ward_turtle' || g.enemyId === 'stone_brute')
    ) {
      return true;
    }
  }
  return false;
}

export type GateCrescendoSlotZone = 'outer' | 'mid' | 'inner';

const GATE_ZONE_SAMPLE_PT = { x: 0, y: 0, angle: 0 };
const GATE_ZONE_COUNTS = { outerHits: 0, midHits: 0, innerHits: 0 };

function sampleSlotGateCrescendoBands(
  snapshot: Pick<SimSnapshot, 'mapId' | 'runeBonuses' | 'weeklyMutators' | 'endlessPacts'>,
  slotIndex: number,
  heroId: HeroId,
  projectedRange?: number,
): { outerHits: number; midHits: number; innerHits: number } {
  GATE_ZONE_COUNTS.outerHits = 0;
  GATE_ZONE_COUNTS.midHits = 0;
  GATE_ZONE_COUNTS.innerHits = 0;
  const mapDef = getMapDef(snapshot.mapId);
  const slot = mapDef.slots[slotIndex];
  if (!slot) return GATE_ZONE_COUNTS;
  const range =
    projectedRange ??
    computeProjectedHeroRange(
      heroId,
      slot.terrain,
      snapshot.runeBonuses,
      snapshot.weeklyMutators,
      getTerrainResonanceExtraRatio(snapshot.endlessPacts),
    );
  const rSq = range * range;
  const totalLen = mapDef.totalLength;
  const samples = 40;
  for (let i = 0; i <= samples; i++) {
    const ratio = i / samples;
    sampleMapPathInto(snapshot.mapId, ratio * totalLen, GATE_ZONE_SAMPLE_PT);
    const dx = GATE_ZONE_SAMPLE_PT.x - slot.x;
    const dy = GATE_ZONE_SAMPLE_PT.y - slot.y;
    if (dx * dx + dy * dy > rSq) continue;
    if (ratio >= 0.6) GATE_ZONE_COUNTS.innerHits += 1;
    else if (ratio < 0.42) GATE_ZONE_COUNTS.outerHits += 1;
    else GATE_ZONE_COUNTS.midHits += 1;
  }
  return GATE_ZONE_COUNTS;
}

/**
 * Classifies which `mut_gate_crescendo` path band (`<42%` outer -20%, `42%-60%` mid, `>=60%` inner +20%/1.5x shatter)
 * a hero's range primarily covers from `slotIndex` on `snapshot.mapId` using 40 uniform zero-alloc path samples.
 */
export function classifySlotGateCrescendoZone(
  snapshot: Pick<SimSnapshot, 'mapId' | 'runeBonuses' | 'weeklyMutators' | 'endlessPacts'>,
  slotIndex: number,
  heroId: HeroId,
  projectedRange?: number,
): GateCrescendoSlotZone {
  const { outerHits, midHits, innerHits } = sampleSlotGateCrescendoBands(
    snapshot,
    slotIndex,
    heroId,
    projectedRange,
  );
  if (innerHits > 0 && (outerHits === 0 || innerHits >= outerHits)) return 'inner';
  if (innerHits === 0 && outerHits > 0 && outerHits > midHits) return 'outer';
  return 'mid';
}

/**
 * Concise 1-line `mut_gate_crescendo` path-zone chip for the Slot Inspector.
 */
export function describeGateCrescendoSlotChip(
  snapshot: SimSnapshot,
  slotIndex: number,
): { readonly text: string; readonly tone: 'active' | 'warn' | 'info' } | null {
  if (!snapshot.weeklyMutators.includes('mut_gate_crescendo')) return null;
  const hero = snapshot.slots[slotIndex];
  if (!hero) return null;
  const bands = sampleSlotGateCrescendoBands(snapshot, slotIndex, hero.id, hero.effectiveRange);
  const zone: GateCrescendoSlotZone =
    bands.innerHits > 0 && (bands.outerHits === 0 || bands.innerHits >= bands.outerHits)
      ? 'inner'
      : bands.innerHits === 0 && bands.outerHits > 0 && bands.outerHits > bands.midHits
        ? 'outer'
        : 'mid';
  if (zone === 'inner') {
    return {
      text: '✦ 临关绝斩：射程覆 ≥60% 后段伏斩区（直伤+20% · 1.50×碎盾）',
      tone: 'active',
    };
  }
  if (zone === 'outer') {
    if (BURN_HERO_IDS.has(hero.id)) {
      return {
        text: '临关绝斩：射程处前段 <42%（直伤-20%，本将灼烧持续伤免减伤）',
        tone: 'info',
      };
    }
    const prefix = bands.midHits === 0 ? '仅覆' : '主覆';
    return {
      text: `⚠ 临关绝斩：${prefix}前段 <42%（直伤-20%），建议后撤至 ≥60% 伏斩区`,
      tone: 'warn',
    };
  }
  return {
    text: '临关绝斩：射程跨中段（42%–60% 常规区 · 大招留至 ≥60% 享+20%/1.50×碎盾）',
    tone: 'info',
  };
}

export interface LiveUltTactics {
  readonly willInterruptBoss: boolean;
  readonly willBreakCharge: boolean;
  readonly willHitBanner: boolean;
  readonly isComboPayoff: boolean;
  readonly isSetupPrime: boolean;
  readonly isChigangDoubleShield: boolean;
  readonly shieldedHits: number;
  readonly refundEnergy: number;
  readonly hasExecWindowMut: boolean;
  readonly execHits: number;
  readonly shellHits: number;
  readonly hasGateCrescendoMut: boolean;
  readonly gateInnerHits: number;
  readonly gateInnerShieldedHits: number;
  readonly gateOuterHits: number;
  readonly gateMidHits: number;
  readonly hasCrossfireMut: boolean;
  readonly crossfire: LiveCrossfireVerdict;
  readonly willTriggerAftershock: boolean;
}

/**
 * Zero-allocation check: true iff `preview` is a non-conflicting charge-breaker ult
 * whose radius covers at least one actively charging `horn_charger` `(x, y)` pair.
 */
export function ultPreviewWillShatterCharge(
  preview: UltPreview,
  chargerXY: readonly number[],
): boolean {
  if (
    chargerXY.length < 2 ||
    preview.ultConflict ||
    !CHARGE_SHATTER_ULT_HERO_IDS.has(preview.heroId)
  ) {
    return false;
  }
  const rSq = preview.radius * preview.radius;
  const px = preview.x;
  const py = preview.y;
  for (let i = 0; i + 1 < chargerXY.length; i += 2) {
    const dx = chargerXY[i]! - px;
    const dy = chargerXY[i + 1]! - py;
    if (dx * dx + dy * dy <= rSq) {
      return true;
    }
  }
  return false;
}

/**
 * Zero-allocation check: true iff `preview` will plant `ultSetupTimer` on >=2 targets
 * without already being a multi-target combo payoff.
 */
export function ultPreviewWillPrimeSetup(preview: UltPreview): boolean {
  const effHits = preview.effectiveHitCount ?? preview.hitCount;
  const effCombo = preview.effectiveComboCount ?? preview.comboCount;
  return (
    !preview.ultConflict &&
    preview.grade !== 'early' &&
    SETUP_ULT_HERO_IDS.has(preview.heroId) &&
    effHits >= 2 &&
    effCombo < 2
  );
}

/**
 * Evaluates live tactical payoffs for a ready hero's ult preview in a single tight
 * zero-allocation pass over `snapshot.enemies` (shared by HUD slot cards & battlefield reticle).
 */
export function evaluateLiveUltTactics(
  snapshot: SimSnapshot,
  preview: UltPreview,
): LiveUltTactics {
  const notConflict = !preview.ultConflict;
  const hasExecWindowMut = snapshot.weeklyMutators.includes('mut_execution_window');
  const hasGateCrescendoMut = snapshot.weeklyMutators.includes('mut_gate_crescendo');
  const hasCrossfireMut = snapshot.weeklyMutators.includes('mut_crossfire_tempo');
  const crossfire = evaluateLiveCrossfireUltState(snapshot, preview);
  const hasAftershockRule =
    snapshot.weeklyMutators.includes('mut_aftershock_pulse') ||
    snapshot.endlessPacts.includes('pact_dual_echo');
  const canBreakCharge = notConflict && CHARGE_SHATTER_ULT_HERO_IDS.has(preview.heroId);
  const canChigangDouble =
    notConflict && preview.grade !== 'early' && preview.heroId === 'chigang';
  const rSq = preview.radius * preview.radius;
  const px = preview.x;
  const py = preview.y;
  const enemies = snapshot.enemies;

  const minSetupSec = preview.heroId === 'chizhu' ? CHIZHU_CROSSFIRE_MIN_WINDOW_SEC : 0;
  let willBreakCharge = false;
  let willHitBanner = false;
  let hasSetupBoss = false;
  let liveEffCombo = 0;
  let burningHits = 0;
  let hitBurningBoss = false;
  let shieldedHits = 0;
  let execHits = 0;
  let shellHits = 0;
  let gateInnerHits = 0;
  let gateInnerShieldedHits = 0;
  let gateOuterHits = 0;
  let gateMidHits = 0;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!;
    if (e.hp <= 0) continue;
    const dx = e.x - px;
    const dy = e.y - py;
    if (dx * dx + dy * dy > rSq) continue;

    if (e.shield > 0) {
      shieldedHits += 1;
    }
    if (hasExecWindowMut && e.maxHp > 0) {
      const hpRatio = e.hp / e.maxHp;
      if (hpRatio <= 0.45) execHits += 1;
      else if (e.shield <= 0 && hpRatio >= 0.7) shellHits += 1;
    }
    if (hasGateCrescendoMut) {
      if (e.dangerRatio >= 0.6) {
        gateInnerHits += 1;
        if (e.shield > 0) gateInnerShieldedHits += 1;
      } else if (e.dangerRatio < 0.42) {
        gateOuterHits += 1;
      } else {
        gateMidHits += 1;
      }
    }
    if (canBreakCharge && !willBreakCharge && e.type === 'horn_charger' && e.hasteTimer > 0) {
      willBreakCharge = true;
    }
    if (notConflict && !willHitBanner && e.type === 'banner_spirit' && e.freezeTimer <= 0) {
      willHitBanner = true;
    }
    if (notConflict && (e.ultSetupTimer ?? 0) > minSetupSec) {
      liveEffCombo += e.isSummon ? 0.5 : 1.0;
      if (!hasSetupBoss && e.isBoss) {
        hasSetupBoss = true;
      }
    }
    if (canChigangDouble && e.burnTimer > 0) {
      burningHits += 1;
      if (e.isBoss) hitBurningBoss = true;
    }
  }

  const effCombo =
    preview.effectiveComboCount !== undefined
      ? preview.effectiveComboCount
      : preview.comboCount > 0
        ? liveEffCombo > 0
          ? liveEffCombo
          : preview.comboCount
        : 0;
  const isComboPayoff =
    notConflict && (effCombo >= 2 || (hasSetupBoss && preview.comboCount >= 1));
  const isSetupPrime = ultPreviewWillPrimeSetup(preview) && !isComboPayoff;
  const isChigangDoubleShield = canChigangDouble && (burningHits >= 3 || hitBurningBoss);
  const willTriggerAftershock =
    hasAftershockRule &&
    notConflict &&
    preview.grade === 'perfect' &&
    (preview.effectiveHitCount ?? preview.hitCount) >= 3;

  return {
    willInterruptBoss: Boolean(preview.willInterruptBoss),
    willBreakCharge,
    willHitBanner,
    isComboPayoff,
    isSetupPrime,
    isChigangDoubleShield,
    shieldedHits,
    refundEnergy: crossfire.liveRefundEnergy,
    hasExecWindowMut,
    execHits,
    shellHits,
    hasGateCrescendoMut,
    gateInnerHits,
    gateInnerShieldedHits,
    gateOuterHits,
    gateMidHits,
    hasCrossfireMut,
    crossfire,
    willTriggerAftershock,
  };
}

export type BossInterruptReserveStatus = 'none' | 'telegraphing' | 'empty' | 'tight' | 'safe';

export interface BossInterruptReserveSummary {
  readonly status: BossInterruptReserveStatus;
  readonly activeBossCount: number;
  readonly neededReserve: number;
  readonly readyCount: number;
  readonly nearReadyHotkey: string | null;
  readonly nearReadyPct: number;
  readonly primarySkillName: string;
  readonly secondaryBossName: string | null;
  readonly secondaryBossHpPct: number | null;
  readonly chipLabel: string;
  readonly tooltip: string;
}

/**
 * Stateless, replay-seek-safe evaluation of live Boss interrupt reserve (`readyCount / activeBossCount`)
 * and Twin-Boss awareness for `.boss-head`, slot cards, and battlefield spotlighting.
 */
export function evaluateBossInterruptReserve(
  snapshot: SimSnapshot,
  primaryBossId?: number | null,
  keybindings?: KeyBindings,
): BossInterruptReserveSummary {
  if (snapshot.phase !== 'wave') {
    return {
      status: 'none',
      activeBossCount: 0,
      neededReserve: 0,
      readyCount: 0,
      nearReadyHotkey: null,
      nearReadyPct: 0,
      primarySkillName: '',
      secondaryBossName: null,
      secondaryBossHpPct: null,
      chipLabel: '',
      tooltip: '',
    };
  }

  let activeBossCount = 0;
  let anyTelegraphing = false;
  let maxTelegraphTimer = 0;
  let primarySkillName = '';
  let secondaryBossName: string | null = null;
  let secondaryBossHpPct: number | null = null;

  for (let i = 0; i < snapshot.enemies.length; i++) {
    const e = snapshot.enemies[i]!;
    if (e.hp <= 0) continue;
    const def = ENEMY_DEFS[e.type];
    if (!def.isBoss) continue;
    activeBossCount += 1;
    if (e.bossTelegraphTimer > 0) {
      anyTelegraphing = true;
      if (e.bossTelegraphTimer > maxTelegraphTimer) {
        maxTelegraphTimer = e.bossTelegraphTimer;
      }
    }
    if (primarySkillName === '' || (primaryBossId !== undefined && primaryBossId !== null && e.id === primaryBossId)) {
      primarySkillName = e.bossSkillName || def.bossSkillName || '首领秘技';
    }
    if (
      activeBossCount >= 2 &&
      secondaryBossName === null &&
      (primaryBossId === undefined || primaryBossId === null || e.id !== primaryBossId)
    ) {
      secondaryBossName = def.name;
      secondaryBossHpPct = e.maxHp > 0 ? Math.max(1, Math.round((e.hp / e.maxHp) * 100)) : 0;
    }
  }

  if (activeBossCount === 0) {
    return {
      status: 'none',
      activeBossCount: 0,
      neededReserve: 0,
      readyCount: 0,
      nearReadyHotkey: null,
      nearReadyPct: 0,
      primarySkillName: '',
      secondaryBossName: null,
      secondaryBossHpPct: null,
      chipLabel: '',
      tooltip: '',
    };
  }

  // If primaryBossId matched the 2nd boss instead of 1st, backfill secondaryBossName from the first non-primary boss
  if (activeBossCount >= 2 && secondaryBossName === null) {
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const e = snapshot.enemies[i]!;
      if (e.hp <= 0 || e.id === primaryBossId) continue;
      const def = ENEMY_DEFS[e.type];
      if (!def.isBoss) continue;
      secondaryBossName = def.name;
      secondaryBossHpPct = e.maxHp > 0 ? Math.max(1, Math.round((e.hp / e.maxHp) * 100)) : 0;
      break;
    }
  }

  let readyCount = 0;
  let chizhuTooLateCount = 0;
  let bestNearPct = 0;
  let nearReadyHotkey: string | null = null;
  for (let i = 0; i < snapshot.heroes.length; i++) {
    const h = snapshot.heroes[i]!;
    if (h.energy >= h.maxEnergy) {
      // Match engine.ts:3661 (selectUltTargetForHero): chizhu's 0.25s detonation fuse cannot interrupt
      // a Boss telegraph with <= 0.25s remaining!
      if (
        anyTelegraphing &&
        h.id === 'chizhu' &&
        maxTelegraphTimer <= CHIZHU_CROSSFIRE_MIN_WINDOW_SEC
      ) {
        chizhuTooLateCount += 1;
      } else {
        readyCount += 1;
      }
    } else if (h.maxEnergy > 0) {
      const pct = Math.floor((h.energy / h.maxEnergy) * 100);
      if (pct >= 78 && pct > bestNearPct) {
        bestNearPct = pct;
        const action = SLOT_KEY_ACTIONS[h.slotIndex];
        nearReadyHotkey =
          keybindings && action ? formatKeyCodeLabel(keybindings[action]) : String(h.slotIndex + 1);
      }
    }
  }

  const neededReserve = activeBossCount;
  const status: BossInterruptReserveStatus = anyTelegraphing
    ? readyCount > 0
      ? 'telegraphing'
      : 'empty'
    : readyCount === 0
      ? 'empty'
      : readyCount <= neededReserve
        ? 'tight'
        : 'safe';
  const twinSuffix =
    activeBossCount >= 2 && secondaryBossHpPct !== null ? `·双王${secondaryBossHpPct}%` : '';

  const chipLabel =
    status === 'telegraphing'
      ? `⚡红警断技 ${readyCount}/${neededReserve}`
      : status === 'safe'
        ? `🛡断技 ${readyCount}/${neededReserve}${twinSuffix}`
        : status === 'tight'
          ? `⚠留招 ${readyCount}/${neededReserve}${twinSuffix}`
          : anyTelegraphing
            ? chizhuTooLateCount > 0
              ? `✕赤烛赶不及 0/${neededReserve}`
              : `✕红警缺断 0/${neededReserve}`
            : nearReadyHotkey
              ? `✕缺断技·近[${nearReadyHotkey}]${bestNearPct}%`
              : `✕缺断技 0/${neededReserve}`;

  const twinTooltip =
    activeBossCount >= 2 && secondaryBossName && secondaryBossHpPct !== null
      ? `（双王同场：另存「${secondaryBossName}」${secondaryBossHpPct}% 血，建议常备 ≥2 满能轮流打断）`
      : '';
  const tooltip =
    status === 'telegraphing'
      ? `首领正在读条「${primarySkillName}」，当前 ${readyCount} 名英雄满能可破招${twinTooltip}`
      : status === 'safe'
        ? `首领断技储备充裕：${readyCount} 名满能（需留 ${neededReserve} 招防「${primarySkillName}」）${twinTooltip}`
        : status === 'tight'
          ? `仅余 ${readyCount}/${neededReserve} 名满能！非破阵绝机/救场建议留招，防首领「${primarySkillName}」红警读条${twinTooltip}`
          : anyTelegraphing
            ? chizhuTooLateCount > 0
              ? `首领正在读条「${primarySkillName}」（剩余 ≤0.25s），赤烛 0.25s 落地延迟赶不及破招${twinTooltip}`
              : `首领正在读条「${primarySkillName}」，当前暂无满能可破招英雄${nearReadyHotkey ? `（[${nearReadyHotkey}] 蓄能 ${bestNearPct}%）` : ''}${twinTooltip}`
            : `当前无满能破招储备${nearReadyHotkey ? `（[${nearReadyHotkey}] 蓄能 ${bestNearPct}% 即将就绪）` : ''}，注意防「${primarySkillName}」${twinTooltip}`;

  return {
    status,
    activeBossCount,
    neededReserve,
    readyCount,
    nearReadyHotkey,
    nearReadyPct: bestNearPct,
    primarySkillName,
    secondaryBossName,
    secondaryBossHpPct,
    chipLabel,
    tooltip,
  };
}

/**
 * True when a ready hero should hold its ult as the final Boss-interrupt reserve:
 * tight reserve (`readyCount <= activeBossCount`), safe gate (`!anyLeakDanger`),
 * non-conflict, non-perfect, non-interrupt, non-charge-break, and not wasting energy at `maxOvercharge`.
 */
export function shouldHoldUltForBossReserve(
  reserve: BossInterruptReserveSummary,
  hero: Pick<SimSnapshot['heroes'][number], 'energy' | 'maxOvercharge'>,
  preview: Pick<UltPreview, 'grade' | 'ultConflict'>,
  tactics: Pick<LiveUltTactics, 'willInterruptBoss' | 'willBreakCharge'>,
  snapshot: Pick<SimSnapshot, 'anyLeakDanger'>,
): boolean {
  if (reserve.status !== 'tight') return false;
  if (snapshot.anyLeakDanger) return false;
  if (preview.ultConflict) return false;
  if (preview.grade === 'perfect') return false;
  if (tactics.willInterruptBoss || tactics.willBreakCharge) return false;
  if (hero.energy >= hero.maxOvercharge - 2) return false;
  return true;
}

export type ResonanceConflictCause =
  | 'none'
  | 'control_not_exempt'
  | 'quota_spent'
  | 'summon_or_quota'
  | 'needs_setup_or_wait';

export interface ComboAndResonanceSummary {
  readonly maxSetupTimer: number;
  readonly primedCount: number;
  readonly primedEffectiveCount: number;
  readonly hasPrimedBoss: boolean;
  readonly hasPayoffReadyOrNear: boolean;
  readonly chizhuSetupExpiring: boolean;
  readonly resonanceActive: boolean;
  readonly resonanceTimer: number;
  readonly exemptHotkeys: readonly string[];
  readonly conflictCauseBySlot: Readonly<Record<number, ResonanceConflictCause>>;
  readonly recommendedPrimerSlot: number | null;
  readonly resonanceSubtitle: string;
}

/**
 * Pure live coordinator for:
 * 1) `ultSetupTimer` countdown window (`primedCount`, `primedEffectiveCount`, `hasPrimedBoss`, `chizhu` 0.25s drop-delay cutoff);
 * 2) Ascension `ultResonanceTimer` smart exempt hotkeys & exact per-slot conflict cause
 *    (`control_not_exempt` for frost control ults on combo-eligible hits, exact `quota_spent` via `ultResonanceComboUsed`);
 * 3) `①起手` primer selection when both a setup hero (`effectiveHitCount >= 2`) and a follow-up payoff hero are ready with no active setup window.
 */
const scratchPrimedBosses: EnemyState[] = [];

export function summarizeComboAndResonanceWindow(
  snapshot: SimSnapshot,
  ultPreviews: readonly (UltPreview | null)[],
  keybindings?: KeyBindings,
): ComboAndResonanceSummary {
  scratchPrimedBosses.length = 0;
  let maxSetupTimer = 0;
  let primedCount = 0;
  let primedEffectiveCount = 0;
  let hasPrimedBoss = false;
  if (snapshot.phase === 'wave') {
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const e = snapshot.enemies[i]!;
      const setupT = e.ultSetupTimer ?? 0;
      if (e.hp <= 0 || setupT <= 0) continue;
      primedCount += 1;
      primedEffectiveCount += e.isSummon ? 0.5 : 1.0;
      if (setupT > maxSetupTimer) maxSetupTimer = setupT;
      if (ENEMY_DEFS[e.type].isBoss) {
        hasPrimedBoss = true;
        scratchPrimedBosses.push(e);
      }
    }
  }

  let hasPayoffReadyOrNear = false;
  let chizhuReady = false;
  for (let i = 0; i < snapshot.heroes.length; i++) {
    const h = snapshot.heroes[i]!;
    if (h.id === 'chizhu' && h.energy >= h.maxEnergy) chizhuReady = true;
    if (!BANNER_FREEZE_HERO_IDS.has(h.id) && h.maxEnergy > 0 && h.energy / h.maxEnergy >= 0.75) {
      hasPayoffReadyOrNear = true;
    }
  }
  const chizhuSetupExpiring = chizhuReady && maxSetupTimer > 0 && maxSetupTimer <= 0.26;

  const maxResWindow = getDifficultyDef(snapshot.difficulty).ultResonanceWindowSec;
  const resonanceActive =
    snapshot.phase === 'wave' && maxResWindow > 0 && snapshot.ultResonanceTimer > 0;
  const exemptHotkeys: string[] = [];
  const conflictCauseBySlot: Record<number, ResonanceConflictCause> = {};
  let anyQuotaSpent = resonanceActive && snapshot.ultResonanceComboUsed === true;
  let anyControlNotExempt = false;

  if (resonanceActive) {
    for (let i = 0; i < ultPreviews.length; i++) {
      const p = ultPreviews[i];
      if (!p) continue;
      const action = SLOT_KEY_ACTIONS[i];
      const keyLabel = keybindings && action ? formatKeyCodeLabel(keybindings[action]) : String(i + 1);
      if (!p.ultConflict) {
        exemptHotkeys.push(`[${keyLabel}]${HERO_DEFS[p.heroId].name}`);
        conflictCauseBySlot[i] = 'none';
        continue;
      }
      // Compute exact per-preview combo eligibility (matching engine.ts `effectiveComboCount >= 2 || hasBossCombo`)
      let hitsPrimedBoss = false;
      let liveEffCombo = 0;
      if (p.comboCount > 0) {
        const minSetup = p.heroId === 'chizhu' ? CHIZHU_CROSSFIRE_MIN_WINDOW_SEC : 0;
        const rSq = p.radius * p.radius;
        if (p.effectiveComboCount !== undefined) {
          // O(1..2) primed-Boss-only scan instead of O(8 x N) full-enemy re-scan on dense waves!
          for (let bi = 0; bi < scratchPrimedBosses.length; bi++) {
            const e = scratchPrimedBosses[bi]!;
            if ((e.ultSetupTimer ?? 0) <= minSetup) continue;
            const dx = e.x - p.x;
            const dy = e.y - p.y;
            if (dx * dx + dy * dy <= rSq) {
              hitsPrimedBoss = true;
              break;
            }
          }
        } else {
          for (let ei = 0; ei < snapshot.enemies.length; ei++) {
            const e = snapshot.enemies[ei]!;
            if (e.hp <= 0 || (e.ultSetupTimer ?? 0) <= minSetup) continue;
            const dx = e.x - p.x;
            const dy = e.y - p.y;
            if (dx * dx + dy * dy <= rSq) {
              liveEffCombo += e.isSummon ? 0.5 : 1.0;
              if (ENEMY_DEFS[e.type].isBoss) {
                hitsPrimedBoss = true;
              }
            }
          }
        }
      }
      const effCombo =
        p.effectiveComboCount !== undefined
          ? p.effectiveComboCount
          : p.comboCount > 0
            ? liveEffCombo > 0
              ? liveEffCombo
              : p.comboCount
            : 0;
      const comboEligible = hitsPrimedBoss || effCombo >= 2;
      if (BANNER_FREEZE_HERO_IDS.has(p.heroId) && comboEligible) {
        conflictCauseBySlot[i] = 'control_not_exempt';
        anyControlNotExempt = true;
      } else if (comboEligible) {
        conflictCauseBySlot[i] = 'quota_spent';
        anyQuotaSpent = true;
      } else if (p.comboCount >= 2) {
        conflictCauseBySlot[i] = 'summon_or_quota';
      } else {
        conflictCauseBySlot[i] = 'needs_setup_or_wait';
      }
    }
  }
  scratchPrimedBosses.length = 0;

  // Recommend ①起手 primer when no setup marks are active yet and >=2 ready non-conflicting heroes
  // include at least one setup hero (effectiveHitCount >= 2) + at least one other non-control follow-up payoff hero.
  let recommendedPrimerSlot: number | null = null;
  if (snapshot.phase === 'wave' && maxSetupTimer <= 0) {
    let bestPrimerSlot = -1;
    let bestPrimerScore = -1;
    let nonControlPayoffCount = 0;
    let soleNonControlPayoffSlot = -1;
    for (let i = 0; i < ultPreviews.length; i++) {
      const p = ultPreviews[i];
      if (!p || p.ultConflict || p.grade === 'early' || p.willInterruptBoss) continue;
      if (!BANNER_FREEZE_HERO_IDS.has(p.heroId)) {
        nonControlPayoffCount += 1;
        soleNonControlPayoffSlot = i;
      }
      if (SETUP_ULT_HERO_IDS.has(p.heroId) && (p.effectiveHitCount ?? p.hitCount) >= 2) {
        const score = (p.grade === 'perfect' ? 1000 : 0) + p.hitCount;
        if (score > bestPrimerScore) {
          bestPrimerScore = score;
          bestPrimerSlot = i;
        }
      }
    }
    if (
      bestPrimerSlot >= 0 &&
      (nonControlPayoffCount >= 2 ||
        (nonControlPayoffCount === 1 && soleNonControlPayoffSlot !== bestPrimerSlot))
    ) {
      recommendedPrimerSlot = bestPrimerSlot;
    }
  }

  const resonanceSubtitle = !resonanceActive
    ? '仅连招 / 首领断技免冲突'
    : exemptHotkeys.length > 0
      ? `免冲可放：${exemptHotkeys.slice(0, 3).join(' ')}`
      : anyQuotaSpent
        ? '本轮连招免冲已用 · 仅首领断技免冲'
        : anyControlNotExempt && (primedEffectiveCount >= 2 || hasPrimedBoss)
          ? '冰控不免冲突 · 待输出位连招或震荡结束'
          : '仅连招 / 首领断技免冲突';

  return {
    maxSetupTimer,
    primedCount,
    primedEffectiveCount,
    hasPrimedBoss,
    hasPayoffReadyOrNear,
    chizhuSetupExpiring,
    resonanceActive,
    resonanceTimer: resonanceActive ? snapshot.ultResonanceTimer : 0,
    exemptHotkeys,
    conflictCauseBySlot,
    recommendedPrimerSlot,
    resonanceSubtitle,
  };
}

export type UltVisualTier =
  | 'interrupt'
  | 'charge_break'
  | 'combo'
  | 'crossfire_relay'
  | 'perfect_payoff'
  | 'perfect'
  | 'setup'
  | 'payoff'
  | 'normal'
  | 'reserve_hold'
  | 'warn_hold'
  | 'early_hold'
  | 'conflict_hold';

export interface UltVisualUrgency {
  readonly tier: UltVisualTier;
  readonly isHold: boolean;
  readonly ringColorHex: number;
  readonly summaryMark: string;
  readonly multLabel: string;
}

/**
 * Formats combined `preview.damageMult` into a concise multiplier tag (`1.6×`, `0.6×`)
 * only when it meaningfully departs from `1.0×` (`>= 1.25` or `<= 0.85`).
 */
export function formatUltDamageMult(damageMult: number | undefined): string {
  if (damageMult === undefined || !Number.isFinite(damageMult)) return '';
  if (damageMult >= 1.25 || damageMult <= 0.85) {
    return `${damageMult.toFixed(1)}×`;
  }
  return '';
}

/**
 * Unified cross-surface ult urgency classifier shared by `hud.ts` (`readySummary` & slot cards)
 * and `BattleScene.ts` (plinth ready ring & targeting reticle) so "CAST NOW" vs "HOLD" signals
 * never diverge across the screen.
 */
export function classifyUltVisualUrgency(
  preview: Pick<UltPreview, 'grade' | 'ultConflict' | 'damageMult'>,
  tactics: LiveUltTactics,
  palHex: number,
  options?: {
    readonly isBossReserveHold?: boolean;
    readonly isRecommendedPrimer?: boolean;
    readonly liveCrossfire?: LiveCrossfireVerdict;
  },
): UltVisualUrgency {
  const multLabel = formatUltDamageMult(preview.damageMult);
  const crossfire = options?.liveCrossfire ?? tactics.crossfire;
  const isConflict = Boolean(preview.ultConflict);
  const isEarly = !isConflict && preview.grade === 'early';
  const isPerfect = !isConflict && preview.grade === 'perfect';
  const isInterrupt = tactics.willInterruptBoss;
  const isChargeShatter = !isInterrupt && !isConflict && tactics.willBreakCharge;
  const isComboPerfect = !isInterrupt && !isChargeShatter && isPerfect && tactics.isComboPayoff;
  const isCrossfireRelay =
    !isInterrupt && !isChargeShatter && !isComboPerfect && !isConflict && crossfire.state === 'relay';
  const isCrossfireSameRefresh =
    !isInterrupt && !isChargeShatter && !isComboPerfect && !isConflict && crossfire.state === 'refresh_same';
  const isCrossfireBreakWindow =
    !isConflict && crossfire.state === 'break' && crossfire.willClearOpenWindow;
  const isCrossfireNonPerfectTax =
    !isConflict && !isEarly && crossfire.state === 'break' && !crossfire.willClearOpenWindow;
  const isGateInnerPayoff =
    !isConflict && !isEarly && tactics.hasGateCrescendoMut && tactics.gateInnerHits > 0;
  const isExecPayoff = !isConflict && !isEarly && tactics.hasExecWindowMut && tactics.execHits > 0;
  const isGateOuterWarn =
    !isConflict &&
    !isEarly &&
    !isInterrupt &&
    !isChargeShatter &&
    tactics.hasGateCrescendoMut &&
    tactics.gateInnerHits === 0 &&
    tactics.gateOuterHits > 0 &&
    (tactics.gateMidHits === 0 || tactics.gateOuterHits > tactics.gateMidHits);
  const isShellWarn =
    !isConflict &&
    !isEarly &&
    !isInterrupt &&
    !isChargeShatter &&
    !isComboPerfect &&
    !isCrossfireRelay &&
    !tactics.isSetupPrime &&
    tactics.hasExecWindowMut &&
    tactics.execHits === 0 &&
    tactics.shellHits > 0;

  if (isConflict) {
    return { tier: 'conflict_hold', isHold: true, ringColorHex: 0x6f675b, summaryMark: '⚠冲突', multLabel };
  }
  if (isInterrupt) {
    return { tier: 'interrupt', isHold: false, ringColorHex: 0xc5422c, summaryMark: '⚡破招', multLabel };
  }
  if (isChargeShatter) {
    return {
      tier: 'charge_break',
      isHold: false,
      ringColorHex: isCrossfireBreakWindow ? 0xb53c24 : 0xe67700,
      summaryMark: isCrossfireBreakWindow ? '⚡断冲·断窗' : '⚡断冲',
      multLabel,
    };
  }
  if (isComboPerfect) {
    return { tier: 'combo', isHold: false, ringColorHex: 0x1f8a8c, summaryMark: '✦连招', multLabel };
  }
  if (isCrossfireRelay) {
    return { tier: 'crossfire_relay', isHold: false, ringColorHex: 0x1f8a8c, summaryMark: '⇄接力', multLabel };
  }
  if (isPerfect) {
    if (isGateInnerPayoff || isExecPayoff) {
      return {
        tier: 'perfect_payoff',
        isHold: false,
        ringColorHex: 0xd95f18,
        summaryMark: isGateInnerPayoff ? '★临关' : '★斩势',
        multLabel,
      };
    }
    const summaryMark = options?.isRecommendedPrimer
      ? isGateOuterWarn
        ? '①起手(-20%)'
        : '①起手绝机'
      : isCrossfireSameRefresh
        ? '★续窗'
        : isGateOuterWarn
          ? '★绝机(-20%)'
          : isShellWarn
            ? '★绝机(壳)'
            : tactics.willTriggerAftershock
              ? '★绝机·震波'
              : '★绝机';
    return { tier: 'perfect', isHold: false, ringColorHex: 0xd99b26, summaryMark, multLabel };
  }
  if (isCrossfireBreakWindow) {
    return {
      tier: 'warn_hold',
      isHold: true,
      ringColorHex: 0xb53c24,
      summaryMark: isEarly ? '⚠等聚·断窗' : '⚠断窗-15%',
      multLabel,
    };
  }
  if (isEarly) {
    return { tier: 'early_hold', isHold: true, ringColorHex: 0x6f675b, summaryMark: '等聚怪', multLabel };
  }
  if (options?.isBossReserveHold) {
    return { tier: 'reserve_hold', isHold: true, ringColorHex: 0xb88628, summaryMark: '🛡留断', multLabel };
  }
  if (tactics.isSetupPrime) {
    const setupTaxTag = isGateOuterWarn
      ? isCrossfireNonPerfectTax
        ? '(-20%/-15%)'
        : '(-20%)'
      : isCrossfireNonPerfectTax
        ? '(-15%)'
        : '';
    return {
      tier: 'setup',
      isHold: false,
      ringColorHex: isGateOuterWarn || isCrossfireNonPerfectTax ? 0xa67424 : 0x229995,
      summaryMark: `${options?.isRecommendedPrimer ? '①起手' : '◇起手'}${setupTaxTag}`,
      multLabel,
    };
  }
  if (isGateInnerPayoff || isExecPayoff) {
    return {
      tier: 'payoff',
      isHold: false,
      ringColorHex: 0xc8551a,
      summaryMark: isGateInnerPayoff
        ? isCrossfireNonPerfectTax
          ? '⚔临关(-15%)'
          : '⚔临关'
        : isCrossfireNonPerfectTax
          ? '⚔斩势(-15%)'
          : '⚔斩势',
      multLabel,
    };
  }
  if (isGateOuterWarn) {
    return { tier: 'warn_hold', isHold: true, ringColorHex: 0xa67424, summaryMark: '⚠前段-20%', multLabel };
  }
  if (isShellWarn) {
    return { tier: 'warn_hold', isHold: true, ringColorHex: 0xa67424, summaryMark: '⚠硬壳', multLabel };
  }
  if (isCrossfireNonPerfectTax) {
    return { tier: 'warn_hold', isHold: true, ringColorHex: 0xa67424, summaryMark: '⚠非绝机-15%', multLabel };
  }
  return { tier: 'normal', isHold: false, ringColorHex: palHex, summaryMark: '', multLabel };
}

/**
 * Picks which ready hero's ult reticle should be spotlighted on the battlefield:
 * 1) Explicitly hovered/selected ready slot always wins;
 * 2) Boss-telegraph interrupt (perfect interrupt first, then any interrupt);
 * 3) Active `horn_charger` charge shatter (perfect first, then highest hitCount);
 * 4) Non-conflict combo payoff perfect (`comboCount >= 2`, highest hitCount);
 * 5) Non-conflict 破阵绝机 perfect (highest hitCount, breaking equal-hit ties in favor of setup primers);
 * 6) Unreserved setup prime (`ultPreviewWillPrimeSetup`, highest hitCount), falling back to reserved setup only if no unreserved ready option exists.
 */
export function pickSpotlightUltSlot(
  ultPreviews: readonly (UltPreview | null)[],
  focusSlot: number | null,
  chargerXY?: readonly number[],
  crossfireCtx?: { readonly windowTimer: number; readonly lastHeroId: HeroId | null } | null,
  options?: {
    readonly reservedSlots?: readonly boolean[];
    readonly primerSlot?: number | null;
    readonly comboPayoffSlots?: readonly boolean[];
  },
): number {
  if (focusSlot !== null && focusSlot >= 0 && focusSlot < ultPreviews.length && ultPreviews[focusSlot]) {
    return focusSlot;
  }

  const hasChargers = chargerXY !== undefined && chargerXY.length >= 2;
  const cfTimer = crossfireCtx?.windowTimer ?? 0;
  const cfLastHero = crossfireCtx?.lastHeroId ?? null;
  const reservedSlots = options?.reservedSlots;
  const primerSlot = options?.primerSlot ?? null;
  let bestInterruptPerfectSlot = -1;
  let bestInterruptPerfectHits = -1;
  let bestInterruptAnySlot = -1;
  let bestInterruptAnyHits = -1;
  let bestChargePerfectSlot = -1;
  let bestChargePerfectHits = -1;
  let bestChargeAnySafeSlot = -1;
  let bestChargeAnySafeHits = -1;
  let bestChargeAnyBreakSlot = -1;
  let bestChargeAnyBreakHits = -1;
  let bestComboPerfectSlot = -1;
  let bestComboPerfectHits = 0;
  let bestCrossfireRelaySlot = -1;
  let bestCrossfireRelayHits = 0;
  let bestPerfectSlot = -1;
  let bestPerfectHits = 0;
  let bestPerfectIsPrimer = false;
  let bestSetupSlot = -1;
  let bestSetupHits = 0;
  let bestReservedSetupSlot = -1;
  let bestReservedSetupHits = 0;

  for (let i = 0; i < ultPreviews.length; i++) {
    const p = ultPreviews[i];
    if (!p) continue;
    if (p.willInterruptBoss) {
      if (p.grade === 'perfect' && p.hitCount > bestInterruptPerfectHits) {
        bestInterruptPerfectHits = p.hitCount;
        bestInterruptPerfectSlot = i;
      }
      if (p.hitCount > bestInterruptAnyHits) {
        bestInterruptAnyHits = p.hitCount;
        bestInterruptAnySlot = i;
      }
      continue;
    }
    if (hasChargers && ultPreviewWillShatterCharge(p, chargerXY)) {
      if (p.grade === 'perfect' && p.hitCount > bestChargePerfectHits) {
        bestChargePerfectHits = p.hitCount;
        bestChargePerfectSlot = i;
      }
      const breaksOpenCrossfire = cfTimer > 0 && p.grade !== 'perfect';
      if (breaksOpenCrossfire) {
        if (p.hitCount > bestChargeAnyBreakHits) {
          bestChargeAnyBreakHits = p.hitCount;
          bestChargeAnyBreakSlot = i;
        }
      } else if (p.hitCount > bestChargeAnySafeHits) {
        bestChargeAnySafeHits = p.hitCount;
        bestChargeAnySafeSlot = i;
      }
      continue;
    }
    if (!p.ultConflict && p.grade === 'perfect') {
      const isComboSpotlight =
        options?.comboPayoffSlots !== undefined
          ? Boolean(options.comboPayoffSlots[i])
          : (p.effectiveComboCount ?? p.comboCount) >= 2;
      if (isComboSpotlight && p.hitCount > bestComboPerfectHits) {
        bestComboPerfectHits = p.hitCount;
        bestComboPerfectSlot = i;
      }
      const minSec = p.heroId === 'chizhu' ? CHIZHU_CROSSFIRE_MIN_WINDOW_SEC : 0;
      if (
        cfTimer > minSec &&
        cfLastHero !== null &&
        cfLastHero !== p.heroId &&
        p.hitCount > bestCrossfireRelayHits
      ) {
        bestCrossfireRelayHits = p.hitCount;
        bestCrossfireRelaySlot = i;
      }
      const isPrimer = i === primerSlot || SETUP_ULT_HERO_IDS.has(p.heroId);
      if (
        p.hitCount > bestPerfectHits ||
        (p.hitCount > 0 && p.hitCount === bestPerfectHits && isPrimer && !bestPerfectIsPrimer)
      ) {
        bestPerfectHits = p.hitCount;
        bestPerfectSlot = i;
        bestPerfectIsPrimer = isPrimer;
      }
    } else if (ultPreviewWillPrimeSetup(p)) {
      if (reservedSlots?.[i]) {
        if (p.hitCount > bestReservedSetupHits) {
          bestReservedSetupHits = p.hitCount;
          bestReservedSetupSlot = i;
        }
      } else if (p.hitCount > bestSetupHits) {
        bestSetupHits = p.hitCount;
        bestSetupSlot = i;
      }
    }
  }

  if (bestInterruptPerfectSlot >= 0) return bestInterruptPerfectSlot;
  if (bestInterruptAnySlot >= 0) return bestInterruptAnySlot;
  if (bestChargePerfectSlot >= 0) return bestChargePerfectSlot;
  if (bestChargeAnySafeSlot >= 0) return bestChargeAnySafeSlot;
  if (bestComboPerfectSlot >= 0) return bestComboPerfectSlot;
  if (bestCrossfireRelaySlot >= 0) return bestCrossfireRelaySlot;
  if (bestChargeAnyBreakSlot >= 0) return bestChargeAnyBreakSlot;
  if (bestPerfectSlot >= 0) return bestPerfectSlot;
  if (bestSetupSlot >= 0) return bestSetupSlot;
  return bestReservedSetupSlot;
}

export interface UltReticleDisplayInput {
  readonly hotkeyLabel: string;
  readonly heroName: string;
  readonly palCss: string;
  readonly preview: Pick<UltPreview, 'grade' | 'hitCount' | 'maxDangerRatio' | 'ultConflict'> & {
    readonly damageMult?: number;
  };
  readonly tactics: LiveUltTactics;
  readonly crossfire: LiveCrossfireVerdict;
  readonly rawOcAmpPct: number;
  readonly lostOc: number;
  readonly mirrorShare: { readonly partnerHotkey: number; readonly ultEnergyShare: number } | null;
  readonly isBossReserveHold?: boolean;
  readonly resonanceTimer?: number;
  readonly isRecommendedPrimer?: boolean;
}

export interface UltReticleDisplayOutput {
  readonly labelText: string;
  readonly labelColor: string;
  readonly isGateInnerPayoff: boolean;
  readonly isGateInnerShatter: boolean;
  readonly isGateOuterWarn: boolean;
  readonly isExecPayoff: boolean;
  readonly isShellWarn: boolean;
  readonly isClutchSave: boolean;
  readonly shownRefund: number;
  readonly hasOcAmpLabel: boolean;
  readonly hasAftershockLabel: boolean;
}

/**
 * Pure battlefield reticle label/color resolver shared by `BattleScene.drawUltPreviewReticles`
 * and unit tests so timing warnings (`isEarly`, `isGateOuterWarn`, `mut_crossfire_tempo` break/tax,
 * Boss interrupt reserve, resonance countdown, and `damageMult`) stay 100% consistent with `hud.ts` and `engine.ts`.
 */
export function formatUltReticleDisplay(input: UltReticleDisplayInput): UltReticleDisplayOutput {
  const {
    hotkeyLabel,
    heroName,
    palCss,
    preview,
    tactics,
    crossfire,
    rawOcAmpPct,
    lostOc,
    mirrorShare,
    isBossReserveHold = false,
    resonanceTimer = 0,
    isRecommendedPrimer = false,
  } = input;
  const isInterrupt = tactics.willInterruptBoss;
  const isConflict = Boolean(preview.ultConflict);
  const isEarly = preview.grade === 'early';
  const isPerfect = preview.grade === 'perfect' && !isConflict;
  const isChargeShatter = !isInterrupt && tactics.willBreakCharge;
  const isComboPerfect = !isInterrupt && !isChargeShatter && isPerfect && tactics.isComboPayoff;
  const isCrossfireRelay =
    !isInterrupt && !isChargeShatter && !isComboPerfect && crossfire.state === 'relay';
  const isCrossfireSameRefresh =
    !isInterrupt && !isChargeShatter && !isComboPerfect && crossfire.state === 'refresh_same';
  const isCrossfireBreak = !isConflict && crossfire.state === 'break' && crossfire.willClearOpenWindow;
  const isCrossfireNonPerfectTax =
    !isConflict && !isEarly && crossfire.state === 'break' && !crossfire.willClearOpenWindow;
  const isRegularPerfect =
    !isInterrupt && !isChargeShatter && !isComboPerfect && !isCrossfireRelay && isPerfect;
  const isReserveHold =
    isBossReserveHold && !isConflict && !isEarly && !isInterrupt && !isChargeShatter && !isPerfect && !isCrossfireBreak;
  const isSetupPrime =
    !isInterrupt &&
    !isChargeShatter &&
    !isComboPerfect &&
    !isCrossfireRelay &&
    !isRegularPerfect &&
    !isCrossfireBreak &&
    !isReserveHold &&
    tactics.isSetupPrime;

  const ocAmpPct = !isConflict && !isEarly ? rawOcAmpPct : 0;
  const isExecPayoff = !isConflict && !isEarly && tactics.hasExecWindowMut && tactics.execHits > 0;
  const isShellWarn =
    !isConflict &&
    !isEarly &&
    !isInterrupt &&
    !isChargeShatter &&
    !isComboPerfect &&
    !isCrossfireRelay &&
    !isSetupPrime &&
    tactics.hasExecWindowMut &&
    tactics.execHits === 0 &&
    tactics.shellHits > 0;
  const isGateInnerPayoff =
    !isConflict && !isEarly && tactics.hasGateCrescendoMut && tactics.gateInnerHits > 0;
  const isGateInnerShatter = isGateInnerPayoff && tactics.gateInnerShieldedHits > 0;
  const isGateOuterWarn =
    !isConflict &&
    !isEarly &&
    !isInterrupt &&
    !isChargeShatter &&
    tactics.hasGateCrescendoMut &&
    tactics.gateInnerHits === 0 &&
    tactics.gateOuterHits > 0 &&
    (tactics.gateMidHits === 0 || tactics.gateOuterHits > tactics.gateMidHits);
  const isClutchSave =
    isRegularPerfect &&
    !isExecPayoff &&
    !isShellWarn &&
    !isGateInnerPayoff &&
    !isGateOuterWarn &&
    !isCrossfireSameRefresh &&
    preview.maxDangerRatio >= LEAK_DANGER_RATIO &&
    preview.hitCount <= 2;

  const liveRefund = crossfire.liveRefundEnergy;
  const shownRefund = !isConflict && !isEarly && liveRefund >= 15 ? liveRefund : 0;
  const hasOcAmpLabel = ocAmpPct >= 6;
  const hasAftershockLabel = !isConflict && !isEarly && tactics.willTriggerAftershock;
  const multLabel = formatUltDamageMult(preview.damageMult);
  let payoffSuffix = '';
  if ((isConflict || isEarly) && lostOc > 0) {
    payoffSuffix = ` · ⚠失+${lostOc}蓄势能${rawOcAmpPct >= 6 ? `(+${rawOcAmpPct}%伤)` : ''}`;
    if ((isConflict || isChargeShatter) && crossfire.state === 'break' && crossfire.willClearOpenWindow) {
      payoffSuffix += ' · 断交锋窗(-15%)';
    }
  } else if (isConflict && crossfire.state === 'break' && crossfire.willClearOpenWindow) {
    payoffSuffix = ' · 断交锋窗(-15%)';
  } else {
    if (isChargeShatter && isCrossfireBreak) {
      payoffSuffix = ' · 断交锋窗(-15%)';
    } else if (crossfire.state === 'relay') {
      payoffSuffix = shownRefund >= 15 ? ' · +22%/速+12%' : ' · +22%/+10能/速+12%';
    }
    if (shownRefund >= 15) {
      payoffSuffix += ` · 返${shownRefund}能`;
    }
    if (isGateInnerShatter) {
      payoffSuffix += ' · ≥60% 1.5×盾';
    } else if (isGateInnerPayoff) {
      payoffSuffix += ' · ≥60% +20%';
    }
    if (isCrossfireNonPerfectTax && (isGateInnerPayoff || isExecPayoff)) {
      payoffSuffix += ' · 非绝机-15%';
    }
    if (hasOcAmpLabel) {
      payoffSuffix += payoffSuffix ? ` +${ocAmpPct}%蓄` : ` · +${ocAmpPct}%蓄`;
    }
    if (hasAftershockLabel) {
      payoffSuffix += payoffSuffix ? ' ⚡震波' : ' · ⚡震波';
    }
    if (mirrorShare) {
      payoffSuffix += ` ⇄#${mirrorShare.partnerHotkey}+${mirrorShare.ultEnergyShare}能`;
    }
  }
  if (isConflict && resonanceTimer > 0) {
    payoffSuffix += ` · 等${Math.max(0.1, Math.ceil(resonanceTimer * 10) / 10).toFixed(1)}s`;
  }
  if (multLabel) {
    payoffSuffix += ` · ${multLabel}`;
  }
  const baseLabelText = isInterrupt
    ? `[${hotkeyLabel}] ${heroName} · ⚡ 破招打断! ×${preview.hitCount}`
    : isChargeShatter
      ? `[${hotkeyLabel}] ${heroName} · ${isPerfect ? '⚡断冲绝机' : '⚡断冲'} ×${preview.hitCount}`
      : isComboPerfect
        ? `[${hotkeyLabel}] ${heroName} · ✦ 连招绝机 ×${preview.hitCount}`
        : isCrossfireRelay
          ? `[${hotkeyLabel}] ${heroName} · ⇄ 接力绝机 ×${preview.hitCount}`
          : isRegularPerfect
            ? `[${hotkeyLabel}] ${heroName} · ${isCrossfireSameRefresh ? '破阵绝机(同将续窗)' : isGateInnerShatter ? '★临关碎盾' : isGateInnerPayoff ? '★临关绝斩' : isExecPayoff ? '★斩势绝机' : isRecommendedPrimer ? (isGateOuterWarn ? '①起手(-20%)' : '①起手绝机') : isGateOuterWarn ? '破阵绝机(前段-20%)' : isShellWarn ? '破阵绝机(硬壳)' : isClutchSave ? '★救关绝机' : '破阵绝机'} ×${preview.hitCount}`
            : isCrossfireBreak
              ? isEarly
                ? `[${hotkeyLabel}] ${heroName} · ⚠等聚怪·断窗(-15%) ×${preview.hitCount}`
                : `[${hotkeyLabel}] ${heroName} · ⚠断交锋窗(-15%) ×${preview.hitCount}`
              : isReserveHold
                ? `[${hotkeyLabel}] ${heroName} · 🛡留招断技 ×${preview.hitCount}`
                : isSetupPrime
                  ? `[${hotkeyLabel}] ${heroName} · ${isRecommendedPrimer ? (isGateOuterWarn ? (isCrossfireNonPerfectTax ? '①先手(-20%/-15%)' : '①先手(-20%)') : isCrossfireNonPerfectTax ? '①先手(-15%)' : '①先手起手') : isGateOuterWarn ? (isCrossfireNonPerfectTax ? '◇先手(-20%/-15%)' : '◇先手(前段-20%)') : isCrossfireNonPerfectTax ? '◇先手(-15%)' : '◇先手起手'} ×${preview.hitCount}`
                  : isGateInnerPayoff
                    ? `[${hotkeyLabel}] ${heroName} · ${isGateInnerShatter ? '⚔临关碎盾' : '⚔临关+20%'} ×${preview.hitCount}`
                    : isExecPayoff
                      ? `[${hotkeyLabel}] ${heroName} · ⚔斩势 ×${preview.hitCount}`
                      : isGateOuterWarn
                        ? `[${hotkeyLabel}] ${heroName} · ⚠前段-20% ×${preview.hitCount}`
                        : isShellWarn
                          ? `[${hotkeyLabel}] ${heroName} · ⚠硬壳 ×${preview.hitCount}`
                          : isConflict
                            ? `[${hotkeyLabel}] ${heroName} · 灵脉冲突 ×${preview.hitCount}`
                            : isEarly
                              ? `[${hotkeyLabel}] ${heroName} · 等聚怪(现×${preview.hitCount})·早放降伤`
                              : crossfire.state === 'break'
                                ? `[${hotkeyLabel}] ${heroName} · ⚠非绝机-15% ×${preview.hitCount}`
                                : `[${hotkeyLabel}] ${heroName} · 常规 ×${preview.hitCount}`;
  const labelText = `${baseLabelText}${payoffSuffix}`;

  const labelColor = isInterrupt
    ? '#b81d18'
    : isChargeShatter
      ? isCrossfireBreak
        ? '#9e2d1b'
        : '#b84a00'
      : isComboPerfect || isCrossfireRelay
        ? '#0e6b6d'
        : isRegularPerfect && (isExecPayoff || isGateInnerPayoff)
          ? '#b83d14'
          : isRegularPerfect
            ? '#8c5400'
            : isCrossfireBreak
              ? '#9e2d1b'
              : isReserveHold
                ? '#9c6a12'
                : isSetupPrime
                  ? '#146d6b'
                  : isExecPayoff || isGateInnerPayoff
                    ? '#b83d14'
                    : isShellWarn || isGateOuterWarn
                      ? '#8a5d1c'
                      : isConflict || isEarly
                        ? lostOc > 0
                          ? '#9e2d1b'
                          : '#6e6559'
                        : crossfire.state === 'break'
                          ? '#8a4a24'
                          : palCss;

  return {
    labelText,
    labelColor,
    isGateInnerPayoff,
    isGateInnerShatter,
    isGateOuterWarn,
    isExecPayoff,
    isShellWarn,
    isClutchSave,
    shownRefund,
    hasOcAmpLabel,
    hasAftershockLabel,
  };
}

export interface ReticleMetaKeyInput {
  readonly previewSlot: number;
  readonly hotkeyLabel: string;
  readonly grade: UltPreview['grade'];
  readonly damageMult: number;
  readonly multLabel: string;
  readonly isInterrupt: boolean;
  readonly isComboPerfect: boolean;
  readonly crossfireState: LiveCrossfireVerdict['state'];
  readonly crossfireWillClearOpenWindow: boolean;
  readonly isConflict: boolean;
  readonly isBossReserveHold: boolean;
  readonly isRecommendedPrimer: boolean;
  readonly isChargeShatter: boolean;
  readonly isSetupPrime: boolean;
  readonly isExecPayoff: boolean;
  readonly isShellWarn: boolean;
  readonly isGateInnerPayoff: boolean;
  readonly isGateInnerShatter: boolean;
  readonly isGateOuterWarn: boolean;
  readonly isClutchSave: boolean;
  readonly hasAftershockLabel: boolean;
  readonly shownRefund: number;
  readonly hasOcAmpLabel: boolean;
  readonly lostOc: number;
  readonly mirrorUltShare: number;
}

/**
 * Builds the structural change key for the battlefield ult reticle label.
 * Keeps rapidly ticking numeric deltas (`lostOc`, `multLabel` magnitude, `shownRefund`, resonance countdown)
 * out of the structural key so dense waves (>60 enemies) strictly obey the 4Hz (0.25s) text upload cap,
 * while structural state flips (0 <-> >0, buff <-> penalty, tier transitions) still upload immediately.
 */
export function buildReticleMetaKey(input: ReticleMetaKeyInput): string {
  const multPolarity = input.multLabel === '' ? 0 : input.damageMult >= 1 ? 1 : -1;
  return `${input.previewSlot}|${input.hotkeyLabel}|${input.grade}|${input.isInterrupt ? 1 : 0}|${input.isComboPerfect ? 1 : 0}|${input.crossfireState}:${input.crossfireWillClearOpenWindow ? 1 : 0}|${input.isConflict ? 1 : 0}|${input.isBossReserveHold ? 1 : 0}|${input.isRecommendedPrimer ? 1 : 0}|${multPolarity}|${input.isChargeShatter ? 1 : 0}|${input.isSetupPrime ? 1 : 0}|${input.isExecPayoff ? 1 : 0}|${input.isShellWarn ? 1 : 0}|${input.isGateInnerPayoff ? 1 : 0}:${input.isGateInnerShatter ? 1 : 0}:${input.isGateOuterWarn ? 1 : 0}|${input.isClutchSave ? 1 : 0}|${input.hasAftershockLabel ? 1 : 0}|${input.shownRefund > 0 ? 1 : 0}|${input.hasOcAmpLabel ? 1 : 0}|${input.lostOc > 0 ? 1 : 0}|${input.mirrorUltShare > 0 ? 1 : 0}`;
}

/**
 * Pure upload-throttle gate for `BattleScene.reticleLabel.setText` (Canvas2D + WebGL texImage2D):
 * structural `metaKey` changes upload immediately; numeric text deltas obey `0.25s` (4Hz) on dense waves (>60)
 * and `0.12s` (~8.3Hz) on normal waves.
 */
export function shouldUploadReticleText(
  labelText: string,
  labelColor: string,
  metaKey: string,
  lastText: string,
  lastColor: string,
  lastMetaKey: string,
  pulseTime: number,
  lastUploadTime: number,
  enemyCount: number,
): boolean {
  if (labelText === lastText && labelColor === lastColor) return false;
  if (metaKey !== lastMetaKey) return true;
  if (lastUploadTime < 0) return true;
  const minGap = enemyCount > 60 ? 0.25 : 0.12;
  return pulseTime - lastUploadTime >= minGap;
}

/**
 * Returns 1-based hotkey numbers of all ready slots whose ult will interrupt a telegraphing Boss.
 */
export function getBossBreakerHotkeys(ultPreviews: readonly (UltPreview | null)[]): number[] {
  const keys: number[] = [];
  for (let i = 0; i < ultPreviews.length; i++) {
    if (ultPreviews[i]?.willInterruptBoss) {
      keys.push(i + 1);
    }
  }
  return keys;
}

/**
 * Formats the live Boss red-telegraph callout with exact ready breaker hotkeys
 * (reflecting custom slot1..slot8 keybindings when provided).
 */
export function formatBossTelegraphBanner(
  skillName: string,
  telegraphTimer: number,
  ultPreviews: readonly (UltPreview | null)[],
  keybindings?: KeyBindings,
): string {
  const sec = Math.max(0.1, Math.ceil(telegraphTimer * 10) / 10).toFixed(1);
  const breakers = getBossBreakerHotkeys(ultPreviews);
  if (breakers.length > 0) {
    const keyList = breakers
      .map((k) => {
        const action = SLOT_KEY_ACTIONS[k - 1];
        const label = keybindings && action ? formatKeyCodeLabel(keybindings[action]) : String(k);
        return `[${label}]`;
      })
      .join('');
    return `⚠ 施法「${skillName}」· 快按 ${keyList} 破招打断! (${sec}s)`;
  }
  return `⚠ 施法「${skillName}」· 暂无满能破招 (${sec}s)`;
}

/**
 * Computes concise swap/deploy terrain-fit badge for a candidate target slot during prep.
 * When optional `partnerHeroId` & `sourceTerrain` are provided on a board swap and moving
 * the partner onto `sourceTerrain` triggers a mismatched-terrain damage penalty, warns explicitly.
 */
export function describeSwapFitBadge(
  heroId: HeroId,
  targetTerrain: TerrainType,
  difficulty: DifficultyId,
  isFromBench: boolean,
  partnerHeroId?: HeroId,
  sourceTerrain?: TerrainType,
  weeklyMutators?: readonly WeeklyMutatorId[],
  targetMirrorIdealRescued?: boolean,
  partnerMirrorIdealRescued?: boolean,
  willMirrorLink?: boolean,
  triBalanceDelta?: 'activates' | 'breaks' | null,
  breaksMirrorLink = false,
  gateZone?: 'inner' | 'outer_warn' | null,
): SwapFitBadge {
  const fit = getHeroTerrainFit(heroId, targetTerrain).fit;
  const ascMult = getDifficultyDef(difficulty).mismatchedTerrainDamageMult;
  const hasIdealResMut = Boolean(weeklyMutators?.includes('mut_ideal_resonance'));
  const targetMisMult =
    fit === 'neutral'
      ? ascMult * (hasIdealResMut && !targetMirrorIdealRescued ? 0.85 : 1)
      : 1;
  const partnerFit =
    !isFromBench && partnerHeroId !== undefined && sourceTerrain !== undefined
      ? getHeroTerrainFit(partnerHeroId, sourceTerrain).fit
      : null;
  const partnerMisMult =
    partnerFit === 'neutral'
      ? ascMult * (hasIdealResMut && !partnerMirrorIdealRescued ? 0.85 : 1)
      : 1;
  const action = isFromBench ? '上阵' : '换此';
  const partnerMismatched = partnerMisMult < 1;

  let base: SwapFitBadge;
  if (fit === 'ideal') {
    base = {
      tone: 'ideal',
      label: hasIdealResMut ? `✦ ${action}绝配·同调` : `✦ ${action}绝配`,
      shortLabel: hasIdealResMut ? '绝配·同调' : '绝配',
    };
  } else if (hasIdealResMut && targetMirrorIdealRescued && targetMisMult >= 1) {
    base = {
      tone: 'ideal',
      label: `✦ ${action}跨岸同调`,
      shortLabel: '跨岸同调',
    };
  } else if (targetMisMult < 1) {
    const pen = Math.round((1 - targetMisMult) * 100);
    base = {
      tone: 'mismatch',
      label: `⚠ ${action}失位-${pen}%`,
      shortLabel: `失位-${pen}%`,
    };
  } else if (fit === 'good') {
    base = { tone: 'good', label: `${action}适配`, shortLabel: '适配' };
  } else {
    base = { tone: 'neutral', label: isFromBench ? '可上阵' : '可换位', shortLabel: '一般' };
  }

  const risks: { label: string; short: string; severe: boolean }[] = [];
  if (triBalanceDelta === 'breaks') {
    risks.push({ label: '⚠断三才', short: '断三才', severe: true });
  }
  if (breaksMirrorLink) {
    risks.push({ label: '⚠断镜映', short: '断镜映', severe: true });
  }
  if (partnerMismatched) {
    risks.push({ label: '⚠对方失位', short: '对方失位', severe: true });
  }
  if (gateZone === 'outer_warn') {
    risks.push({ label: '⚠前段', short: '前段', severe: false });
  }

  let positive: { label: string; short: string; kind: 'tri' | 'mirror' | 'inner' } | null = null;
  if (triBalanceDelta === 'activates') {
    positive = { label: '启三才', short: '启三才', kind: 'tri' };
  } else if (willMirrorLink && !(hasIdealResMut && targetMirrorIdealRescued)) {
    positive = { label: '⇄镜映', short: '镜映', kind: 'mirror' };
  } else if (gateZone === 'inner') {
    positive = { label: '伏斩', short: '伏斩', kind: 'inner' };
  }

  if (risks.length === 0 && !positive) {
    return base;
  }

  const compactLead =
    base.tone === 'ideal'
      ? hasIdealResMut
        ? '✦同调'
        : '✦绝配'
      : base.tone === 'mismatch'
        ? `⚠${base.shortLabel}`
        : base.tone === 'good'
          ? '适配'
          : action;

  // Single-flag cases preserve exact historical label & tone contracts
  if (!positive && risks.length === 1) {
    const r = risks[0]!;
    if (partnerMismatched) {
      return {
        tone: base.tone === 'ideal' ? base.tone : 'mismatch',
        label: `${base.label}·⚠对方失位`,
        shortLabel: base.shortLabel,
      };
    }
    if (r.severe) {
      return {
        tone: 'mismatch',
        label: `${base.shortLabel}·${r.label}`,
        shortLabel: `${base.shortLabel}·${r.short}`,
      };
    }
    return {
      tone: base.tone === 'ideal' ? base.tone : 'mismatch',
      label: `${base.shortLabel}·${r.label}`,
      shortLabel: `${base.shortLabel}·${r.short}`,
    };
  }

  if (positive && risks.length === 0) {
    if (positive.kind === 'tri') {
      return {
        tone: base.tone === 'mismatch' ? 'mismatch' : 'ideal',
        label: `${base.shortLabel === '绝配' ? '✦ 绝配' : base.shortLabel}·启三才`,
        shortLabel: `${base.shortLabel}·启三才`,
      };
    }
    return {
      tone: base.tone === 'neutral' ? 'good' : base.tone,
      label: `${compactLead}·${positive.label}`,
      shortLabel: `${base.shortLabel}·${positive.short}`,
    };
  }

  // Multi-flag composition: never silently shadow destructive risks behind positive tags (cap to 2 modifiers)
  if (positive && risks.length >= 1) {
    const r0 = risks[0]!;
    const lead =
      positive.kind === 'tri'
        ? base.shortLabel === '绝配'
          ? '✦绝配'
          : base.shortLabel
        : compactLead;
    return {
      tone: r0.severe ? 'mismatch' : base.tone === 'ideal' ? 'ideal' : 'mismatch',
      label: `${lead}·${positive.label}·${r0.label}`,
      shortLabel: `${base.shortLabel}·${positive.short}·${r0.short}`,
    };
  }

  // 2+ risks with no positive tag: keep top 2 risks in priority order
  const r0 = risks[0]!;
  const r1 = risks[1]!;
  return {
    tone: 'mismatch',
    label: `${base.shortLabel}·${r0.label}·${r1.label}`,
    shortLabel: `${base.shortLabel}·${r0.short}·${r1.short}`,
  };
}

function formatDestTerrainBonus(
  snapshot: SimSnapshot,
  terrain: TerrainType,
  terrainResExtra: number,
  hasFlyingWave: boolean,
): string {
  const bonus = getTerrainBonus(terrain, snapshot.weeklyMutators, terrainResExtra);
  const fmtPct = (mult: number): string => `${Math.round((mult - 1) * 1000) / 10}%`;
  if (terrain === 'choke') {
    const spiralChoke = snapshot.activeMapLeyline?.id === 'leyline_spiral_vortex' ? 0.15 : 0;
    return ` · +${fmtPct(bonus.aoeDamageMult + snapshot.runeBonuses.chokeExtraAoe + spiralChoke)}范围伤`;
  }
  if (terrain === 'spring') {
    const springEcho = snapshot.activeMapLeyline?.id === 'leyline_spring_echo' ? 0.24 : 0;
    return ` · +${fmtPct(bonus.energyRateMult + snapshot.runeBonuses.springExtraEnergy + springEcho)}回能`;
  }
  if (terrain === 'highland') {
    const parts: string[] = [];
    const hasHighlandPierce = snapshot.activeMapLeyline?.id === 'leyline_highland_pierce';
    const hiMult = (1 + snapshot.runeBonuses.highlandDamageBonus) * (hasHighlandPierce ? 1.2 : 1);
    if (hasHighlandPierce) {
      parts.push(`+${fmtPct(hiMult)}伤/+28%穿/+12%速`);
    } else if (snapshot.runeBonuses.highlandDamageBonus > 0) {
      parts.push(`+${fmtPct(hiMult)}伤`);
    }
    if (hasFlyingWave) {
      parts.push('✈对空+25%');
    }
    return parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
  }
  return '';
}

export interface MirrorLinkPreview {
  readonly linkedPartnerSlot: number | null;
  readonly linkedPartnerName: string | null;
  readonly sharedTags: readonly Tag[];
  readonly sharedHighland: boolean;
  readonly sharedIdealTerrain: boolean;
}

export interface SlotMirrorLinkInfo {
  readonly partnerSlot: number;
  readonly partnerHotkey: number;
  readonly partnerHeroId: HeroId;
  readonly partnerName: string;
  readonly sharedTags: readonly Tag[];
  readonly sharedTerrain: TerrainType;
  readonly sharedBonusShort: string;
  readonly ultEnergyShare: number;
  readonly leylineActive: boolean;
  readonly badgeText: string;
  readonly inspectorSummary: string;
  readonly tooltip: string;
}

/**
 * Quadratic arc control-point Y offset for Map 5 (mirror_crossing) live Mirror Link cords:
 * Outer pairs (#1↔#8, #4↔#5) arc gracefully through the open northern (y≈180) and southern (y≈476)
 * lake channels above/below the inner plinths so glowing cords never cross over hero portraits or roads;
 * inner bridge pairs (#2↔#7, #3↔#6) span straight across the central bridge lake.
 */
export function getMirrorCordControlOffset(pairIndex: number): number {
  if (pairIndex === 0) return -108;
  if (pairIndex === 3) return 108;
  return 0;
}

function collectSharedHeroTags(heroA: HeroId, heroB: HeroId): Tag[] {
  const tagsA = HERO_DEFS[heroA].tags;
  const tagsB = HERO_DEFS[heroB].tags;
  const shared: Tag[] = [];
  for (let i = 0; i < tagsA.length; i++) {
    const t = tagsA[i]!;
    if (tagsB.includes(t) && !shared.includes(t)) {
      shared.push(t);
    }
  }
  return shared;
}

/**
 * Projects whether placing/swapping `heroId` into `destSlot` activates Map 5's cross-bank
 * Mirror Link, and whether the opposite partner grants 50% shared Highland range (`sharedHighland`).
 * Shared by both the prep swap hint text (`hud.ts`) and live hover ghost range / cord preview (`BattleScene.ts`).
 */
export function computeMirrorLinkPreview(
  snapshot: SimSnapshot,
  heroId: HeroId,
  destSlot: number,
  vacatedSlot: number | null,
  displacedHeroId: HeroId | null,
): MirrorLinkPreview {
  const partnerSlot = getMapMirrorPartnerSlot(snapshot.mapId, destSlot);
  if (partnerSlot === null) {
    return {
      linkedPartnerSlot: null,
      linkedPartnerName: null,
      sharedTags: [],
      sharedHighland: false,
      sharedIdealTerrain: false,
    };
  }
  const partnerId =
    partnerSlot === vacatedSlot ? displacedHeroId : (snapshot.slots[partnerSlot]?.id ?? null);
  if (!partnerId || partnerId === heroId) {
    return {
      linkedPartnerSlot: null,
      linkedPartnerName: null,
      sharedTags: [],
      sharedHighland: false,
      sharedIdealTerrain: false,
    };
  }
  const sharedTags = collectSharedHeroTags(heroId, partnerId);
  if (sharedTags.length === 0) {
    return {
      linkedPartnerSlot: null,
      linkedPartnerName: null,
      sharedTags: [],
      sharedHighland: false,
      sharedIdealTerrain: false,
    };
  }
  const mapSlots = getMapDef(snapshot.mapId).slots;
  const destTerrain = mapSlots[destSlot]?.terrain;
  const partnerTerrain = mapSlots[partnerSlot]?.terrain;
  return {
    linkedPartnerSlot: partnerSlot,
    linkedPartnerName: HERO_DEFS[partnerId].name,
    sharedTags,
    sharedHighland: partnerTerrain === 'highland' && destTerrain !== 'highland',
    sharedIdealTerrain:
      destTerrain !== undefined &&
      partnerTerrain !== undefined &&
      getHeroTerrainFit(heroId, destTerrain).fit !== 'ideal' &&
      getHeroTerrainFit(heroId, partnerTerrain).fit === 'ideal',
  };
}

/**
 * Predicts names of currently active Map 5 (`mirror_crossing`) opposite-bank partners whose
 * Mirror Link would be severed by moving/deploying `movingHeroId` into `destSlot`
 * (vacating `vacatedSlot` with `displacedHeroId`, if any). Swapping a linked pair directly
 * preserves the link and returns `[]`.
 */
export function predictMirrorLinkBreaksAfterMove(
  snapshot: SimSnapshot,
  movingHeroId: HeroId,
  destSlot: number,
  vacatedSlot: number | null,
  displacedHeroId: HeroId | null,
): string[] {
  if (
    snapshot.mapId !== 'mirror_crossing' ||
    !snapshot.mirrorLinkedSlots ||
    snapshot.mirrorLinkedSlots.length === 0
  ) {
    return [];
  }
  const brokenNames: string[] = [];
  const nextIdAt = (idx: number): HeroId | null =>
    idx === destSlot
      ? movingHeroId
      : idx === vacatedSlot
        ? displacedHeroId
        : (snapshot.slots[idx]?.id ?? null);

  for (let i = 0; i < snapshot.mirrorLinkedSlots.length; i++) {
    const slotA = snapshot.mirrorLinkedSlots[i]!;
    const slotB = getMapMirrorPartnerSlot(snapshot.mapId, slotA);
    if (slotB === null || slotA >= slotB) continue;
    const oldA = snapshot.slots[slotA];
    const oldB = snapshot.slots[slotB];
    if (!oldA || !oldB) continue;

    const nextA = nextIdAt(slotA);
    const nextB = nextIdAt(slotB);
    const stillLinked =
      nextA !== null &&
      nextB !== null &&
      nextA !== nextB &&
      collectSharedHeroTags(nextA, nextB).length > 0;
    if (stillLinked) continue;

    const strandedHero =
      slotA !== destSlot && slotA !== vacatedSlot
        ? oldA
        : slotB !== destSlot && slotB !== vacatedSlot
          ? oldB
          : oldB;
    const name = HERO_DEFS[strandedHero.id].name;
    if (!brokenNames.includes(name)) {
      brokenNames.push(name);
    }
  }
  return brokenNames;
}

/**
 * Describes an active cross-bank Mirror Link on Map 5 (`mirror_crossing`) for bottom slot cards
 * and the right-hand hero inspector (mirrors `src/sim/engine.ts` terrain & leyline formulas).
 */
export function describeSlotMirrorLink(
  snapshot: SimSnapshot,
  slotIndex: number,
): SlotMirrorLinkInfo | null {
  if (snapshot.mapId !== 'mirror_crossing') return null;
  if (!snapshot.mirrorLinkedSlots || !snapshot.mirrorLinkedSlots.includes(slotIndex)) return null;
  const partnerSlot = getMapMirrorPartnerSlot(snapshot.mapId, slotIndex);
  if (partnerSlot === null) return null;
  const hero = snapshot.slots[slotIndex];
  const partner = snapshot.slots[partnerSlot];
  if (!hero || !partner || hero.id === partner.id) return null;
  const sharedTags = collectSharedHeroTags(hero.id, partner.id);
  if (sharedTags.length === 0) return null;

  const mapSlots = getMapDef(snapshot.mapId).slots;
  const selfSlotDef = mapSlots[slotIndex]!;
  const partnerSlotDef = mapSlots[partnerSlot]!;
  const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
  const pBonus = getTerrainBonus(partnerSlotDef.terrain, snapshot.weeklyMutators, terrainResExtra);
  const fmtHalfPct = (mult: number): string => `${Math.round((mult - 1) * 500) / 10}%`;

  let sharedBonusShort = '';
  let sharedBonusDetail = '';
  if (partnerSlotDef.terrain !== selfSlotDef.terrain) {
    if (partnerSlotDef.terrain === 'highland') {
      const pct = fmtHalfPct(pBonus.rangeMult);
      sharedBonusShort = `共高台+${pct}射程`;
      sharedBonusDetail = `共享对岸高台 +${pct} 射程`;
    } else if (partnerSlotDef.terrain === 'choke') {
      const pct = fmtHalfPct(pBonus.aoeDamageMult);
      sharedBonusShort = `共隘口+${pct}伤`;
      sharedBonusDetail = `共享对岸隘口 +${pct} 范围伤`;
    } else {
      const pct = fmtHalfPct(pBonus.energyRateMult);
      sharedBonusShort = `共泉眼+${pct}回能`;
      sharedBonusDetail = `共享对岸泉眼 +${pct} 回能`;
    }
  }

  const leylineActive = snapshot.activeMapLeyline?.id === 'leyline_mirror_tide';
  const idealRescued =
    snapshot.weeklyMutators.includes('mut_ideal_resonance') &&
    getHeroTerrainFit(hero.id, selfSlotDef.terrain).fit !== 'ideal' &&
    getHeroTerrainFit(hero.id, partnerSlotDef.terrain).fit === 'ideal';
  const ultEnergyShare = leylineActive ? 10 : 6;
  const partnerName = HERO_DEFS[partner.id].name;
  const tagText = sharedTags.join('/');
  const combinedShort = [
    sharedBonusShort,
    leylineActive ? '脉直伤+18%/暴+12%/碎盾+30%' : '',
    idealRescued ? '跨岸同调+12%暴/+15%穿/+10%能' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const bonusPart = sharedBonusShort ? ` · ${sharedBonusShort}` : '';
  const inspectorSummary = `⇄ 镜映 #${partnerSlotDef.hotkey}${partnerName}(${tagText})${bonusPart} · 绝机回对岸+${ultEnergyShare}能${leylineActive ? ' · 双映脉✓' : ''}${idealRescued ? ' · 跨岸同调✓' : ''}`;
  const tooltip = [
    `镜湖双渡 · 跨岸镜映连结：#${selfSlotDef.hotkey} ${HERO_DEFS[hero.id].name} ⇄ #${partnerSlotDef.hotkey} ${partnerName}（共鸣标签：${tagText}）`,
    sharedBonusDetail ? `• ${sharedBonusDetail}` : null,
    `• 破阵绝机命中时为对岸搭档回复 +${ultEnergyShare} 能量（${leylineActive ? '双映脉2秒上限扩至14能' : '2秒防刷上限10能'}）`,
    leylineActive ? `• 飞升地脉「镜湖双映脉」生效：直伤/大招 +18% · 暴击 +12% · 对盾直伤 +30%` : null,
    idealRescued ? `• 奇局「地脉同调」跨岸激活：+12% 暴击 · +15% 穿甲 · +10% 回能（免奇局错配减伤）` : null,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  return {
    partnerSlot,
    partnerHotkey: partnerSlotDef.hotkey,
    partnerHeroId: partner.id,
    partnerName,
    sharedTags,
    sharedTerrain: partnerSlotDef.terrain,
    sharedBonusShort: combinedShort,
    ultEnergyShare,
    leylineActive,
    badgeText: `⇄#${partnerSlotDef.hotkey}`,
    inspectorSummary,
    tooltip,
  };
}

export function formatPrepSwapHint(
  snapshot: SimSnapshot,
  selectedSlot: number | null,
  selectedBench: number | null,
  hoveredSlot: number | null,
): string | null {
  if (snapshot.phase !== 'prep') return null;
  const mapSlots = getMapDef(snapshot.mapId).slots;
  if (hoveredSlot === null || hoveredSlot < 0 || hoveredSlot >= mapSlots.length) return null;

  const targetSlot = mapSlots[hoveredSlot]!;
  const targetHero = snapshot.slots[hoveredSlot] ?? null;
  const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
  const hasFlyingWave = (getUpcomingWaveTerrainMask(snapshot) & 1) !== 0;
  const bonusPart = formatDestTerrainBonus(snapshot, targetSlot.terrain, terrainResExtra, hasFlyingWave);

  if (selectedBench !== null) {
    const benchHero = snapshot.bench[selectedBench];
    if (!benchHero) return null;
    const def = HERO_DEFS[benchHero.id];
    const mirrorInfo = computeMirrorLinkPreview(snapshot, benchHero.id, hoveredSlot, null, null);
    const brokenMirrorPartners = predictMirrorLinkBreaksAfterMove(
      snapshot,
      benchHero.id,
      hoveredSlot,
      null,
      null,
    );
    const triDelta = predictTriBalanceAfterMove(snapshot, benchHero.id, hoveredSlot, null, null);
    const badge = describeSwapFitBadge(
      benchHero.id,
      targetSlot.terrain,
      snapshot.difficulty,
      true,
      undefined,
      undefined,
      snapshot.weeklyMutators,
      mirrorInfo.sharedIdealTerrain,
    );
    const projRange = Math.round(
      computeProjectedHeroRange(
        benchHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
        terrainResExtra,
        mirrorInfo.sharedHighland,
      ),
    );
    const gateZoneSuffix = snapshot.weeklyMutators.includes('mut_gate_crescendo')
      ? (() => {
          const z = classifySlotGateCrescendoZone(snapshot, hoveredSlot, benchHero.id, projRange);
          if (z === 'inner') return ' · ✦覆≥60%伏斩区(+20%·1.5×盾)';
          if (z === 'outer') {
            return BURN_HERO_IDS.has(benchHero.id)
              ? ' · 前段<42%(灼烧DoT免-20%)'
              : ' · ⚠仅覆前段<42%(直伤-20%)';
          }
          return '';
        })()
      : '';
    const mirrorSuffix = mirrorInfo.linkedPartnerName
      ? ` · ✦镜映连结(${mirrorInfo.linkedPartnerName})`
      : '';
    const brokenMirrorSuffix =
      brokenMirrorPartners.length > 0
        ? ` · ⚠将断镜映(${brokenMirrorPartners.join('、')})`
        : '';
    const triSuffix =
      triDelta === 'activates'
        ? ' · ✦立启三才镇岳阵'
        : triDelta === 'breaks'
          ? ' · ⚠将断三才镇岳阵'
          : '';
    const replaceSuffix = targetHero ? `（替换 ${HERO_DEFS[targetHero.id].name} 入备战）` : '';
    return `点击部署至 #${hoveredSlot + 1} ${targetSlot.label}：${def.name}「${badge.shortLabel}」· 射程 ${projRange}px${bonusPart}${gateZoneSuffix}${mirrorSuffix}${brokenMirrorSuffix}${triSuffix}${replaceSuffix}`;
  }

  if (selectedSlot !== null && selectedSlot !== hoveredSlot && selectedSlot >= 0 && selectedSlot < mapSlots.length) {
    const srcSlot = mapSlots[selectedSlot]!;
    const srcHero = snapshot.slots[selectedSlot];
    if (!srcHero) return null;
    const srcDef = HERO_DEFS[srcHero.id];
    const mirrorInfo = computeMirrorLinkPreview(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const brokenMirrorPartners = predictMirrorLinkBreaksAfterMove(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const triDelta = predictTriBalanceAfterMove(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const srcBadge = describeSwapFitBadge(
      srcHero.id,
      targetSlot.terrain,
      snapshot.difficulty,
      false,
      undefined,
      undefined,
      snapshot.weeklyMutators,
      mirrorInfo.sharedIdealTerrain,
    );
    const curRange = Math.round(srcHero.effectiveRange);
    const nextRange = Math.round(
      computeProjectedHeroRange(
        srcHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
        terrainResExtra,
        mirrorInfo.sharedHighland,
      ),
    );
    const rangeDiff = nextRange - curRange;
    const rangePart =
      Math.abs(rangeDiff) >= 2
        ? ` · 射程 ${curRange}→${nextRange}px (${rangeDiff > 0 ? `+${rangeDiff}` : rangeDiff})`
        : targetHero
          ? ''
          : ` · 射程 ${nextRange}px`;
    const gateZoneSuffix = snapshot.weeklyMutators.includes('mut_gate_crescendo')
      ? (() => {
          const z = classifySlotGateCrescendoZone(snapshot, hoveredSlot, srcHero.id, nextRange);
          if (z === 'inner') return ' · ✦覆≥60%伏斩区(+20%·1.5×盾)';
          if (z === 'outer') {
            return BURN_HERO_IDS.has(srcHero.id)
              ? ' · 前段<42%(灼烧DoT免-20%)'
              : ' · ⚠仅覆前段<42%(直伤-20%)';
          }
          return '';
        })()
      : '';
    const mirrorSuffix = mirrorInfo.linkedPartnerName
      ? ` · ✦镜映(${mirrorInfo.linkedPartnerName})`
      : '';
    const brokenMirrorSuffix =
      brokenMirrorPartners.length > 0
        ? ` · ⚠将断镜映(${brokenMirrorPartners.join('、')})`
        : '';
    const triSuffix =
      triDelta === 'activates'
        ? ' · ✦立启三才镇岳阵'
        : triDelta === 'breaks'
          ? ' · ⚠将断三才镇岳阵'
          : '';
    if (targetHero) {
      const partnerDef = HERO_DEFS[targetHero.id];
      const partnerMirrorInfo = computeMirrorLinkPreview(
        snapshot,
        targetHero.id,
        selectedSlot,
        hoveredSlot,
        srcHero.id,
      );
      const partnerBadge = describeSwapFitBadge(
        targetHero.id,
        srcSlot.terrain,
        snapshot.difficulty,
        false,
        undefined,
        undefined,
        snapshot.weeklyMutators,
        partnerMirrorInfo.sharedIdealTerrain,
      );
      const partnerCurRange = Math.round(targetHero.effectiveRange);
      const partnerNextRange = Math.round(
        computeProjectedHeroRange(
          targetHero.id,
          srcSlot.terrain,
          snapshot.runeBonuses,
          snapshot.weeklyMutators,
          terrainResExtra,
          partnerMirrorInfo.sharedHighland,
        ),
      );
      const partnerRangePart =
        Math.abs(partnerNextRange - partnerCurRange) >= 2
          ? ` · ${partnerCurRange}→${partnerNextRange}px`
          : '';
      return `点击互换：${srcDef.name}→#${hoveredSlot + 1}${targetSlot.label}(${srcBadge.shortLabel}${rangePart}${bonusPart}${gateZoneSuffix}${mirrorSuffix}${brokenMirrorSuffix}${triSuffix}) ⇄ ${partnerDef.name}→#${selectedSlot + 1}${srcSlot.label}(${partnerBadge.shortLabel}${partnerRangePart})`;
    }
    return `点击移至 #${hoveredSlot + 1} ${targetSlot.label}：${srcDef.name}「${srcBadge.shortLabel}」${rangePart}${bonusPart}${gateZoneSuffix}${mirrorSuffix}${brokenMirrorSuffix}${triSuffix}`;
  }

  return null;
}

export interface PrepSwapChip {
  readonly label: string;
  readonly tone: 'good' | 'warn' | 'mirror' | 'stealth' | 'neutral';
}

export interface PrepSwapDiffRow {
  readonly heroId: HeroId;
  readonly heroName: string;
  readonly star: number;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly fitBefore: string | null;
  readonly fitAfter: string;
  readonly fitAfterTone: 'ideal' | 'good' | 'neutral' | 'mismatch';
  readonly rangeBefore: number | null;
  readonly rangeAfter: number | null;
  readonly covBefore: number | null;
  readonly covAfter: number | null;
  readonly passBefore: number | null;
  readonly passAfter: number | null;
  readonly antiStealth: boolean;
  readonly chips: readonly PrepSwapChip[];
}

export interface PrepSwapSynergyDelta {
  readonly tag: Tag;
  readonly fromTier: 0 | 2 | 4 | 6;
  readonly toTier: 0 | 2 | 4 | 6;
  readonly kind: 'activated' | 'broken';
}

export interface PrepSwapComparison {
  readonly mode: 'swap' | 'move' | 'deploy' | 'replace';
  readonly primary: PrepSwapDiffRow;
  readonly partner: PrepSwapDiffRow | null;
  readonly triBalanceDelta: 'activates' | 'breaks' | 'unchanged';
  readonly brokenMirrorPartners: readonly string[];
  readonly synergyChanges: readonly PrepSwapSynergyDelta[];
}

function tierForTagCount(count: number): 0 | 2 | 4 | 6 {
  if (count >= 6) return 6;
  if (count >= 4) return 4;
  if (count >= 2) return 2;
  return 0;
}

function computeBenchDeploySynergyChanges(
  snapshot: SimSnapshot,
  incomingHeroId: HeroId,
  outgoingSlotIndex: number | null,
): PrepSwapSynergyDelta[] {
  const beforeUnique = new Set<HeroId>();
  const afterUnique = new Set<HeroId>();
  for (let i = 0; i < snapshot.slots.length; i++) {
    const h = snapshot.slots[i];
    if (!h) continue;
    beforeUnique.add(h.id);
    if (i !== outgoingSlotIndex) {
      afterUnique.add(h.id);
    }
  }
  afterUnique.add(incomingHeroId);

  const changes: PrepSwapSynergyDelta[] = [];
  for (let i = 0; i < snapshot.synergies.length; i++) {
    const s = snapshot.synergies[i]!;
    let beforeHeroTag = 0;
    beforeUnique.forEach((id) => {
      if (HERO_DEFS[id].tags.includes(s.tag)) beforeHeroTag += 1;
    });
    const bonusCount = Math.max(0, s.count - beforeHeroTag);
    let afterHeroTag = 0;
    afterUnique.forEach((id) => {
      if (HERO_DEFS[id].tags.includes(s.tag)) afterHeroTag += 1;
    });
    const fromTier = tierForTagCount(s.count);
    const toTier = tierForTagCount(afterHeroTag + bonusCount);
    if (toTier !== fromTier) {
      changes.push({
        tag: s.tag,
        fromTier,
        toTier,
        kind: toTier > fromTier ? 'activated' : 'broken',
      });
    }
  }
  return changes;
}

function appendGateAndBonusChips(
  chips: PrepSwapChip[],
  snapshot: SimSnapshot,
  slotIndex: number,
  terrain: TerrainType,
  heroId: HeroId,
  projRange: number,
  terrainResExtra: number,
  hasFlyingWave: boolean,
): void {
  const bonusStr = formatDestTerrainBonus(snapshot, terrain, terrainResExtra, hasFlyingWave);
  if (bonusStr) {
    chips.push({ label: bonusStr.replace(/^ · /, ''), tone: 'good' });
  }
  if (snapshot.weeklyMutators.includes('mut_gate_crescendo')) {
    const z = classifySlotGateCrescendoZone(snapshot, slotIndex, heroId, projRange);
    if (z === 'inner') {
      chips.push({ label: '✦伏斩≥60%', tone: 'good' });
    } else if (z === 'outer') {
      chips.push(
        BURN_HERO_IDS.has(heroId)
          ? { label: '前段(灼烧免税)', tone: 'neutral' }
          : { label: '⚠前段-20%', tone: 'warn' },
      );
    }
  }
}

/**
 * Builds a structured symmetric swap/move/deploy/replace comparison card for the right-side inspector
 * so players can evaluate both heroes' terrain fit, range, road coverage %, crossing bends,
 * anti-stealth reach, Mirror Links, tri-balance, gate zones, and 2/4/6 synergy changes in <1 second.
 */
export function buildPrepSwapComparison(
  snapshot: SimSnapshot,
  selectedSlot: number | null,
  selectedBench: number | null,
  hoveredSlot: number | null,
): PrepSwapComparison | null {
  if (snapshot.phase !== 'prep' || hoveredSlot === null) return null;
  const mapSlots = getMapDef(snapshot.mapId).slots;
  if (hoveredSlot < 0 || hoveredSlot >= mapSlots.length) return null;
  const targetSlot = mapSlots[hoveredSlot]!;
  const targetHero = snapshot.slots[hoveredSlot];
  const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
  const hasFlyingWave = (getUpcomingWaveTerrainMask(snapshot) & 1) !== 0;
  const hasStealthWave = hasUpcomingStealthWave(snapshot);

  if (selectedBench !== null && selectedBench >= 0 && selectedBench < snapshot.bench.length) {
    const benchHero = snapshot.bench[selectedBench]!;
    const def = HERO_DEFS[benchHero.id];
    const mirrorInfo = computeMirrorLinkPreview(snapshot, benchHero.id, hoveredSlot, null, null);
    const brokenMirrorPartners = predictMirrorLinkBreaksAfterMove(
      snapshot,
      benchHero.id,
      hoveredSlot,
      null,
      null,
    );
    const triDelta = predictTriBalanceAfterMove(snapshot, benchHero.id, hoveredSlot, null, null);
    const badge = describeSwapFitBadge(
      benchHero.id,
      targetSlot.terrain,
      snapshot.difficulty,
      true,
      undefined,
      undefined,
      snapshot.weeklyMutators,
      mirrorInfo.sharedIdealTerrain,
    );
    const projRange = Math.round(
      computeProjectedHeroRange(
        benchHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
        terrainResExtra,
        mirrorInfo.sharedHighland,
      ),
    );
    const covAfter = measureSlotRoadCoverage(snapshot, hoveredSlot, benchHero.id, projRange);
    const chips: PrepSwapChip[] = [];
    const antiStealth = Boolean(def.canDetectStealth && hasStealthWave);
    if (antiStealth) chips.push({ label: '👁反隐覆盖', tone: 'stealth' });
    if (mirrorInfo.linkedPartnerName) {
      chips.push({ label: `⇄镜映(${mirrorInfo.linkedPartnerName})`, tone: 'mirror' });
    }
    appendGateAndBonusChips(
      chips,
      snapshot,
      hoveredSlot,
      targetSlot.terrain,
      benchHero.id,
      projRange,
      terrainResExtra,
      hasFlyingWave,
    );
    const partner: PrepSwapDiffRow | null = targetHero
      ? {
          heroId: targetHero.id,
          heroName: HERO_DEFS[targetHero.id].name,
          star: targetHero.star,
          fromLabel: `#${hoveredSlot + 1}${targetSlot.label}`,
          toLabel: '备战席',
          fitBefore: describeSwapFitBadge(
            targetHero.id,
            targetSlot.terrain,
            snapshot.difficulty,
            false,
            undefined,
            undefined,
            snapshot.weeklyMutators,
            isSlotIdealResonant(snapshot, hoveredSlot),
          ).shortLabel,
          fitAfter: '退回备战',
          fitAfterTone: 'neutral',
          rangeBefore: Math.round(targetHero.effectiveRange),
          rangeAfter: null,
          covBefore: measureSlotRoadCoverage(
            snapshot,
            hoveredSlot,
            targetHero.id,
            targetHero.effectiveRange,
          ).coveragePct,
          covAfter: null,
          passBefore: null,
          passAfter: null,
          antiStealth: false,
          chips: [],
        }
      : null;

    return {
      mode: targetHero ? 'replace' : 'deploy',
      primary: {
        heroId: benchHero.id,
        heroName: def.name,
        star: benchHero.star,
        fromLabel: '备战席',
        toLabel: `#${hoveredSlot + 1}${targetSlot.label}`,
        fitBefore: null,
        fitAfter: badge.shortLabel,
        fitAfterTone: badge.tone,
        rangeBefore: null,
        rangeAfter: projRange,
        covBefore: null,
        covAfter: covAfter.coveragePct,
        passBefore: null,
        passAfter: covAfter.passCount,
        antiStealth,
        chips,
      },
      partner,
      triBalanceDelta: triDelta ?? 'unchanged',
      brokenMirrorPartners,
      synergyChanges: computeBenchDeploySynergyChanges(
        snapshot,
        benchHero.id,
        targetHero ? hoveredSlot : null,
      ),
    };
  }

  if (
    selectedSlot !== null &&
    selectedSlot !== hoveredSlot &&
    selectedSlot >= 0 &&
    selectedSlot < mapSlots.length
  ) {
    const srcSlot = mapSlots[selectedSlot]!;
    const srcHero = snapshot.slots[selectedSlot];
    if (!srcHero) return null;
    const srcDef = HERO_DEFS[srcHero.id];
    const mirrorInfo = computeMirrorLinkPreview(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const brokenMirrorPartners = predictMirrorLinkBreaksAfterMove(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const triDelta = predictTriBalanceAfterMove(
      snapshot,
      srcHero.id,
      hoveredSlot,
      selectedSlot,
      targetHero?.id ?? null,
    );
    const srcBeforeBadge = describeSwapFitBadge(
      srcHero.id,
      srcSlot.terrain,
      snapshot.difficulty,
      false,
      undefined,
      undefined,
      snapshot.weeklyMutators,
      isSlotIdealResonant(snapshot, selectedSlot),
    );
    const srcAfterBadge = describeSwapFitBadge(
      srcHero.id,
      targetSlot.terrain,
      snapshot.difficulty,
      false,
      undefined,
      undefined,
      snapshot.weeklyMutators,
      mirrorInfo.sharedIdealTerrain,
    );
    const srcRangeBefore = Math.round(srcHero.effectiveRange);
    const srcRangeAfter = Math.round(
      computeProjectedHeroRange(
        srcHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
        terrainResExtra,
        mirrorInfo.sharedHighland,
      ),
    );
    const srcCovBefore = measureSlotRoadCoverage(snapshot, selectedSlot, srcHero.id, srcRangeBefore);
    const srcCovAfter = measureSlotRoadCoverage(snapshot, hoveredSlot, srcHero.id, srcRangeAfter);
    const srcChips: PrepSwapChip[] = [];
    const srcAntiStealth = Boolean(srcDef.canDetectStealth && hasStealthWave);
    if (srcAntiStealth) srcChips.push({ label: '👁反隐覆盖', tone: 'stealth' });
    if (mirrorInfo.linkedPartnerName) {
      srcChips.push({ label: `⇄镜映(${mirrorInfo.linkedPartnerName})`, tone: 'mirror' });
    }
    appendGateAndBonusChips(
      srcChips,
      snapshot,
      hoveredSlot,
      targetSlot.terrain,
      srcHero.id,
      srcRangeAfter,
      terrainResExtra,
      hasFlyingWave,
    );

    let partner: PrepSwapDiffRow | null = null;
    if (targetHero) {
      const pDef = HERO_DEFS[targetHero.id];
      const pMirror = computeMirrorLinkPreview(
        snapshot,
        targetHero.id,
        selectedSlot,
        hoveredSlot,
        srcHero.id,
      );
      const pBeforeBadge = describeSwapFitBadge(
        targetHero.id,
        targetSlot.terrain,
        snapshot.difficulty,
        false,
        undefined,
        undefined,
        snapshot.weeklyMutators,
        isSlotIdealResonant(snapshot, hoveredSlot),
      );
      const pAfterBadge = describeSwapFitBadge(
        targetHero.id,
        srcSlot.terrain,
        snapshot.difficulty,
        false,
        undefined,
        undefined,
        snapshot.weeklyMutators,
        pMirror.sharedIdealTerrain,
      );
      const pRangeBefore = Math.round(targetHero.effectiveRange);
      const pRangeAfter = Math.round(
        computeProjectedHeroRange(
          targetHero.id,
          srcSlot.terrain,
          snapshot.runeBonuses,
          snapshot.weeklyMutators,
          terrainResExtra,
          pMirror.sharedHighland,
        ),
      );
      const pCovBefore = measureSlotRoadCoverage(snapshot, hoveredSlot, targetHero.id, pRangeBefore);
      const pCovAfter = measureSlotRoadCoverage(snapshot, selectedSlot, targetHero.id, pRangeAfter);
      const pChips: PrepSwapChip[] = [];
      const pAntiStealth = Boolean(pDef.canDetectStealth && hasStealthWave);
      if (pAntiStealth) pChips.push({ label: '👁反隐', tone: 'stealth' });
      if (pMirror.linkedPartnerName) {
        pChips.push({ label: `⇄镜映(${pMirror.linkedPartnerName})`, tone: 'mirror' });
      }
      appendGateAndBonusChips(
        pChips,
        snapshot,
        selectedSlot,
        srcSlot.terrain,
        targetHero.id,
        pRangeAfter,
        terrainResExtra,
        hasFlyingWave,
      );
      partner = {
        heroId: targetHero.id,
        heroName: pDef.name,
        star: targetHero.star,
        fromLabel: `#${hoveredSlot + 1}${targetSlot.label}`,
        toLabel: `#${selectedSlot + 1}${srcSlot.label}`,
        fitBefore: pBeforeBadge.shortLabel,
        fitAfter: pAfterBadge.shortLabel,
        fitAfterTone: pAfterBadge.tone,
        rangeBefore: pRangeBefore,
        rangeAfter: pRangeAfter,
        covBefore: pCovBefore.coveragePct,
        covAfter: pCovAfter.coveragePct,
        passBefore: pCovBefore.passCount,
        passAfter: pCovAfter.passCount,
        antiStealth: pAntiStealth,
        chips: pChips,
      };
    }

    return {
      mode: targetHero ? 'swap' : 'move',
      primary: {
        heroId: srcHero.id,
        heroName: srcDef.name,
        star: srcHero.star,
        fromLabel: `#${selectedSlot + 1}${srcSlot.label}`,
        toLabel: `#${hoveredSlot + 1}${targetSlot.label}`,
        fitBefore: srcBeforeBadge.shortLabel,
        fitAfter: srcAfterBadge.shortLabel,
        fitAfterTone: srcAfterBadge.tone,
        rangeBefore: srcRangeBefore,
        rangeAfter: srcRangeAfter,
        covBefore: srcCovBefore.coveragePct,
        covAfter: srcCovAfter.coveragePct,
        passBefore: srcCovBefore.passCount,
        passAfter: srcCovAfter.passCount,
        antiStealth: srcAntiStealth,
        chips: srcChips,
      },
      partner,
      triBalanceDelta: triDelta ?? 'unchanged',
      brokenMirrorPartners,
      synergyChanges: [],
    };
  }

  return null;
}

export type PrepWaveTraitKey =
  | 'flying'
  | 'stealth'
  | 'healer'
  | 'shield'
  | 'banner'
  | 'charger'
  | 'split'
  | 'explode'
  | 'summon'
  | 'elite'
  | 'armor';

export type PrepWaveTone = 'boss' | 'danger' | 'sky' | 'shadow' | 'jade' | 'cyan' | 'gold' | 'neutral';

export interface PrepWaveEnemyEntry {
  readonly id: EnemyId;
  readonly name: string;
  readonly count: number;
  readonly isBoss: boolean;
  readonly isElite: boolean;
  readonly shortTrait: string;
  readonly tone: PrepWaveTone;
  readonly tooltip: string;
}

export interface PrepWaveTraitBadge {
  readonly key: PrepWaveTraitKey;
  readonly label: string;
  readonly tone: PrepWaveTone;
  readonly tooltip: string;
}

export interface PrepWaveBossInfo {
  readonly id: EnemyId;
  readonly name: string;
  readonly skillName: string;
  readonly counterHint: string;
}

export interface PrepWaveIntel {
  readonly wave: number;
  readonly waveName: string;
  readonly totalEnemies: number;
  readonly boss: PrepWaveBossInfo | null;
  readonly enemies: readonly PrepWaveEnemyEntry[];
  readonly traits: readonly PrepWaveTraitBadge[];
  readonly readinessHint: string | null;
  readonly countBoostedLabel: string | null;
}

interface EnemyIntelMeta {
  readonly shortTrait: string;
  readonly tone: PrepWaveTone;
  readonly priority: number;
  readonly counterHint: string;
}

const ENEMY_INTEL_META: Readonly<Record<EnemyId, EnemyIntelMeta>> = {
  boss_w5_rocklord: {
    shortTrait: '首领',
    tone: 'boss',
    priority: 0,
    counterHint: '1.2s 红警按大招破招强晕，破甲/破阵绝机快速碎盾',
  },
  boss_w10_mistqueen: {
    shortTrait: '首领·隐',
    tone: 'boss',
    priority: 0,
    counterHint: '红警破招阻召怪，范围大招/溅射或影系破隐',
  },
  boss_w15_frostgale: {
    shortTrait: '首领·飞',
    tone: 'boss',
    priority: 0,
    counterHint: '高台远程集火防空，红警破招打断疾驰',
  },
  boss_w20_healer_king: {
    shortTrait: '首领·医',
    tone: 'boss',
    priority: 0,
    counterHint: '红警必断防大额回春，灼烧与连招绝机压血线',
  },
  boss_w25_ember_titan: {
    shortTrait: '首领·甲',
    tone: 'boss',
    priority: 0,
    counterHint: '红警必断防吸能，高破甲与多段绝机击破',
  },
  boss_w30_ink_sovereign: {
    shortTrait: '终战首领',
    tone: 'boss',
    priority: 0,
    counterHint: '红警必断防覆岳，直伤碎盾爆发（无视纯盾硬扛）',
  },
  elite_warden: {
    shortTrait: '精',
    tone: 'danger',
    priority: 1,
    counterHint: '高甲高韧带护盾，留破甲或破阵绝机集中击杀',
  },
  gale_moth: {
    shortTrait: '飞',
    tone: 'sky',
    priority: 2,
    counterHint: '空中飞行且免疫击退，优先部署高台防空集火',
  },
  mist_shade: {
    shortTrait: '隐',
    tone: 'shadow',
    priority: 3,
    counterHint: '潜行免受常规单点，可用影系侦测或任意溅射/范围大招破隐',
  },
  lotus_mender: {
    shortTrait: '医',
    tone: 'jade',
    priority: 4,
    counterHint: '周期为周围敌军回血，优先点杀或大招先手压制',
  },
  banner_spirit: {
    shortTrait: '幡',
    tone: 'gold',
    priority: 4,
    counterHint: '每 4.4s 为 145px 周围敌军赋 14% 墨盾与加速，高台速斩或冰封断旗，破阵绝机集中碎盾',
  },
  ward_turtle: {
    shortTrait: '盾',
    tone: 'cyan',
    priority: 5,
    counterHint: '自带厚墨盾，留破阵绝机享高额碎盾爆发',
  },
  horn_charger: {
    shortTrait: '冲',
    tone: 'danger',
    priority: 5,
    counterHint: '周期高速冲锋，冲锋期受击退或冰封立刻断冲并附 2.5s 25% 失衡易伤',
  },
  scroll_summoner: {
    shortTrait: '召',
    tone: 'gold',
    priority: 6,
    counterHint: '持续召唤墨行魅铺场，尽早击杀防拖长战线',
  },
  ember_mite: {
    shortTrait: '爆',
    tone: 'danger',
    priority: 7,
    counterHint: '死亡自爆加速周围敌军，冰封后再斩杀可消爆',
  },
  ink_slime: {
    shortTrait: '裂',
    tone: 'gold',
    priority: 8,
    counterHint: '死亡分裂为 3 只墨行魅，隘口群伤/范围大招一网打尽',
  },
  stone_brute: {
    shortTrait: '甲',
    tone: 'neutral',
    priority: 9,
    counterHint: '高护甲缓行前排，锋系破甲或焰/霜技能伤害更佳',
  },
  ink_runner: {
    shortTrait: '',
    tone: 'neutral',
    priority: 10,
    counterHint: '高速轻甲先锋，隘口溅射与群攻清场效率最高',
  },
};

function resolveUpcomingWaveDef(snapshot: SimSnapshot): WaveDef | undefined {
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

/**
 * Zero-allocation bitmask of upcoming-wave terrain threats:
 * bit 1 = flying, bit 2 = split, bit 4 = charger, bit 8 = banner.
 */
export function getUpcomingWaveTerrainMask(snapshot: SimSnapshot): number {
  const waveDef = resolveUpcomingWaveDef(snapshot);
  if (!waveDef) return 0;
  let mask = 0;
  const groups = waveDef.groups;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]!;
    if (g.count <= 0) continue;
    const def = ENEMY_DEFS[g.enemyId];
    if (def.isFlying) mask |= 1;
    if (def.splitCount && def.splitCount > 0) mask |= 2;
    if (def.chargeInterval && def.chargeInterval > 0) mask |= 4;
    if (def.bannerShieldRatio && def.bannerShieldRatio > 0) mask |= 8;
  }
  return mask;
}

/**
 * Builds 2-second scannable prep-phase enemy intel for the upcoming wave:
 * exact spawn counts (including mut_horde_surge / spirit_surge), Boss skill alert,
 * tactical trait badges, and actionable squad-placement readiness hints.
 */
export function buildPrepWaveIntel(snapshot: SimSnapshot): PrepWaveIntel | null {
  if (snapshot.phase !== 'prep') return null;
  const waveDef = resolveUpcomingWaveDef(snapshot);
  if (!waveDef) return null;

  const surgeActive =
    snapshot.endlessMode && snapshot.endlessAffixes.includes('spirit_surge');
  const weeklyHordeActive = snapshot.weeklyMutators.includes('mut_horde_surge');
  const countMult = (surgeActive ? 1.25 : 1) * (weeklyHordeActive ? 1.3 : 1);

  const counts = new Map<EnemyId, number>();
  let totalQueued = 0;
  for (let g = 0; g < waveDef.groups.length; g++) {
    const group = waveDef.groups[g]!;
    const isBossGroup = Boolean(ENEMY_DEFS[group.enemyId].isBoss);
    const remainingCap = Math.max(0, 260 - totalQueued);
    const boostedCount = group.count > 0 ? Math.max(1, Math.round(group.count * countMult)) : 0;
    const groupCount =
      (surgeActive || weeklyHordeActive) && !isBossGroup
        ? Math.min(remainingCap, boostedCount)
        : group.count;
    if (groupCount <= 0) continue;
    counts.set(group.enemyId, (counts.get(group.enemyId) ?? 0) + groupCount);
    totalQueued += groupCount;
  }
  const endlessBannerVanguard =
    snapshot.endlessMode && snapshot.endlessAffixes.includes('banner_vanguard');
  if (endlessBannerVanguard) {
    if (totalQueued < 260) {
      counts.set('banner_spirit', (counts.get('banner_spirit') ?? 0) + 1);
      totalQueued += 1;
    }
    const chargerExtra = Math.min(2, Math.max(0, 260 - totalQueued));
    if (chargerExtra > 0) {
      counts.set('horn_charger', (counts.get('horn_charger') ?? 0) + chargerExtra);
      totalQueued += chargerExtra;
    }
  }

  let boss: PrepWaveBossInfo | null = null;
  const bossSkills: string[] = [];
  const entries: PrepWaveEnemyEntry[] = [];
  let hasFlying = false;
  let hasStealth = false;
  let hasHealer = false;
  let hasShield = false;
  let hasBanner = false;
  let hasCharger = false;
  let hasSplit = false;
  let hasExplode = false;
  let hasSummon = false;
  let hasElite = false;
  let hasHeavyArmor = false;

  for (const [id, count] of counts.entries()) {
    const def = ENEMY_DEFS[id];
    const meta = ENEMY_INTEL_META[id];
    if (def.isBoss) {
      const skillName = def.bossSkillName ?? '首领秘技';
      if (!bossSkills.includes(skillName)) {
        bossSkills.push(skillName);
      }
      if (boss === null) {
        boss = {
          id,
          name: def.name,
          skillName,
          counterHint: meta.counterHint,
        };
      }
    }
    if (def.isFlying) hasFlying = true;
    if (def.isStealth) hasStealth = true;
    if (def.healInterval && def.healInterval > 0) hasHealer = true;
    if (def.shieldRatio && def.shieldRatio > 0) hasShield = true;
    if (def.bannerShieldRatio && def.bannerShieldRatio > 0) {
      hasBanner = true;
      hasShield = true;
    }
    if (def.chargeInterval && def.chargeInterval > 0) hasCharger = true;
    if (def.splitCount && def.splitCount > 0) hasSplit = true;
    if (def.explodeRadius && def.explodeRadius > 0) hasExplode = true;
    if (def.summonInterval && def.summonInterval > 0) hasSummon = true;
    if (def.isElite) hasElite = true;
    if (def.armor >= 40) hasHeavyArmor = true;

    const statBits = [`基础血 ${def.maxHp}`, `甲 ${def.armor}`, `速 ${def.speed}`, `漏关 -${def.leakDamage}`];
    if (def.bossSkillName) statBits.push(`秘技「${def.bossSkillName}」`);
    entries.push({
      id,
      name: def.name,
      count,
      isBoss: Boolean(def.isBoss),
      isElite: Boolean(def.isElite),
      shortTrait: meta.shortTrait,
      tone: meta.tone,
      tooltip: `${def.name} ×${count}（${statBits.join(' · ')}）\n对策：${meta.counterHint}`,
    });
  }

  entries.sort((a, b) => {
    const pa = ENEMY_INTEL_META[a.id].priority;
    const pb = ENEMY_INTEL_META[b.id].priority;
    return pa - pb || b.count - a.count;
  });

  // Ascension / Endless / Weekly rules can add wave-wide stealth, shields, or periodic healing;
  // candidate checks strictly mirror src/sim/engine.ts (VANGUARD_SHIELD_ENEMIES / VEILED_FIRST_ENEMIES / lotus_symbiosis).
  const diffDef = getDifficultyDef(snapshot.difficulty);
  const hasVeiledCandidate = hasElite || hasSummon || hasHealer || hasExplode;
  const hasShieldedCandidate =
    boss !== null || hasElite || counts.has('stone_brute') || hasSummon || hasHealer;
  const hasShroudCandidate =
    hasElite ||
    counts.has('ward_turtle') ||
    counts.has('stone_brute') ||
    hasSummon ||
    hasHealer ||
    hasExplode;
  const ascensionStealth = diffDef.veiledStealthSec > 0 && hasVeiledCandidate;
  const ascensionShield = diffDef.vanguardShieldRatio > 0 && hasShieldedCandidate;
  const endlessStealth =
    snapshot.endlessMode &&
    snapshot.endlessAffixes.includes('shroud_mist') &&
    hasShroudCandidate;
  const endlessShield =
    snapshot.endlessMode && snapshot.endlessAffixes.includes('shield_tide') && totalQueued > 0;
  const weeklyBossShield = boss !== null && snapshot.weeklyMutators.includes('mut_overclock_boss');
  const weeklyIronVanguardShield =
    snapshot.weeklyMutators.includes('mut_iron_vanguard') && totalQueued > 0;
  const weeklyAftershockShield =
    snapshot.weeklyMutators.includes('mut_aftershock_pulse') && totalQueued > 0;
  const mirrorBridgeShield =
    snapshot.mapId === 'mirror_crossing' &&
    (snapshot.puzzleId === undefined || getPuzzleDef(snapshot.puzzleId)?.enableBridgeRapids === true) &&
    totalQueued > 0;
  const endlessHeal =
    snapshot.endlessMode &&
    snapshot.endlessAffixes.includes('lotus_symbiosis') &&
    (hasHealer || boss !== null);
  if (ascensionStealth || endlessStealth) hasStealth = true;
  if (
    ascensionShield ||
    endlessShield ||
    endlessBannerVanguard ||
    weeklyBossShield ||
    weeklyIronVanguardShield ||
    weeklyAftershockShield ||
    mirrorBridgeShield
  ) {
    hasShield = true;
  }
  if (endlessHeal) hasHealer = true;
  if (endlessBannerVanguard) {
    hasBanner = true;
    hasCharger = true;
  }

  const traits: PrepWaveTraitBadge[] = [];
  if (hasFlying) {
    traits.push({
      key: 'flying',
      label: '✈ 飞行·高台防空',
      tone: 'sky',
      tooltip: '本波含飞行山魅（免疫击退），高台位射程加成可更早拦截',
    });
  }
  if (hasStealth) {
    traits.push({
      key: 'stealth',
      label: '◐ 隐身·范围/影破隐',
      tone: 'shadow',
      tooltip: '本波含潜行目标，影系英雄常驻反隐，任意溅射/法阵/大招亦可破隐',
    });
  }
  if (hasHealer) {
    traits.push({
      key: 'healer',
      label: '✚ 治疗·先手压血',
      tone: 'jade',
      tooltip: '本波含周期回血（青莲医魅 / 医煞共生），优先高爆发或连招大招清场',
    });
  }
  if (hasBanner) {
    traits.push({
      key: 'banner',
      label: '⚑ 墨幡·速斩断盾',
      tone: 'gold',
      tooltip: '墨幡魅周期为 145px 周围非首领友军加墨盾与加速，高台点杀或冰封可阻断挥幡',
    });
  }
  if (hasCharger) {
    traits.push({
      key: 'charger',
      label: '⚡ 冲阵·击退/冰封断冲',
      tone: 'danger',
      tooltip: '冲阵角魅周期高速突进，冲锋时受击退或冰封立刻断冲并陷入 25% 失衡易伤',
    });
  }
  if (hasShield) {
    traits.push({
      key: 'shield',
      label: '⛨ 护盾·绝机碎盾',
      tone: 'cyan',
      tooltip: '敌军携带护盾，破阵绝机可打出高额碎盾收益',
    });
  }
  if (hasExplode) {
    traits.push({
      key: 'explode',
      label: '✹ 自爆·冰封消爆',
      tone: 'danger',
      tooltip: '爆炭魅阵亡会加速周围敌军，冻结状态下击杀可阻止自爆',
    });
  }
  if (hasSplit) {
    traits.push({
      key: 'split',
      label: '❖ 分裂·隘口群伤',
      tone: 'gold',
      tooltip: '裂墨魁死亡分裂为多只墨行魅，适合隘口群伤与连招清扫',
    });
  }
  if (hasSummon) {
    traits.push({
      key: 'summon',
      label: '◈ 招魂·速斩符师',
      tone: 'gold',
      tooltip: '招魂符师持续召唤墨行魅，优先点杀或压制后排',
    });
  }
  if (hasElite) {
    traits.push({
      key: 'elite',
      label: '★ 精英·高甲高韧',
      tone: 'danger',
      tooltip: '赤纹巡山魁护甲与抗控均高，留破甲与破阵绝机处理',
    });
  }
  if (traits.length === 0 && hasHeavyArmor) {
    traits.push({
      key: 'armor',
      label: '◩ 重甲·破甲/技能伤',
      tone: 'neutral',
      tooltip: '石甲魅护甲较高，锋系破甲或焰/霜技能更有效',
    });
  }

  let readinessHint: string | null = null;
  const hasHeroOnHighland = snapshot.heroes.some((h) => h.terrain === 'highland');
  const hasShadowHero = snapshot.heroes.some((h) => HERO_DEFS[h.id].tags.includes('影'));
  const hasChargeBreaker = snapshot.heroes.some((h) => CHARGE_SHATTER_ULT_HERO_IDS.has(h.id));
  const hasGateCrescendo = snapshot.weeklyMutators.includes('mut_gate_crescendo');
  const gateOuterNonBurnCount = hasGateCrescendo
    ? snapshot.heroes.filter(
        (h) =>
          !BURN_HERO_IDS.has(h.id) &&
          classifySlotGateCrescendoZone(snapshot, h.slotIndex, h.id, h.effectiveRange) === 'outer',
      ).length
    : 0;
  if (hasFlying && !hasHeroOnHighland && snapshot.heroes.length > 0) {
    readinessHint = '💡 本波含飞行怪，当前高台无人值守，建议换位上高台防空';
  } else if (hasStealth && !hasShadowHero && snapshot.heroes.length > 0) {
    readinessHint = '💡 本波含隐身怪且暂无影系，留意用溅射/范围大招破隐';
  } else if (hasCharger && !hasChargeBreaker && snapshot.heroes.length > 0) {
    const benchBreaker = snapshot.bench.find((b) => CHARGE_SHATTER_ULT_HERO_IDS.has(b.id));
    readinessHint = benchBreaker
      ? `💡 本波含冲阵角魅，当前无击退/冰封断冲将，可从备战席换上 ${HERO_DEFS[benchBreaker.id].name} 断冲`
      : '💡 本波含冲阵角魅，当前无击退/冰封断冲将，留意提前集火或预留绝机爆发';
  } else if (hasBanner && !hasHeroOnHighland && snapshot.heroes.length > 0) {
    readinessHint = '💡 本波含墨幡魅(145px护盾光环)，建议高台优先速斩或冰封断旗';
  } else if (boss !== null) {
    const fluxTelegraphMult =
      snapshot.endlessMode && snapshot.endlessAffixes.includes('resonance_flux') ? 0.85 : 1;
    const telegraphSec = Number((1.2 * diffDef.bossTelegraphMult * fluxTelegraphMult).toFixed(2));
    const gateNote =
      gateOuterNonBurnCount > 0
        ? ` · ⚠ 临关绝斩 ${gateOuterNonBurnCount} 名直伤将处前段<42%(-20%)，建议后撤至≥60%伏斩区`
        : snapshot.weeklyMutators.includes('mut_crossfire_tempo')
          ? ' · 奇局连阵交锋：异将 4.5s 接力绝机 +22%/返10能，严禁非绝机断窗'
          : '';
    const veilNote =
      diffDef.bossSkillVeilSec > 0 && !hasStealth
        ? ` · 未断技将续隐${diffDef.bossSkillVeilSec}s`
        : '';
    readinessHint =
      bossSkills.length >= 2
        ? `💡 双王压境！留满能紧盯「${bossSkills.join(' / ')}」${telegraphSec}s 红警，轮流破招强晕${veilNote}${gateNote}`
        : `💡 留满能盯紧「${boss.skillName}」${telegraphSec}s 红警，按大招键立刻破招强晕${veilNote}${gateNote}`;
  } else {
    const triStatus = getTriBalanceStatus(snapshot);
    if (triStatus && !triStatus.active && snapshot.heroes.length >= 3) {
      const missStr = triStatus.missing.map((t) => TERRAIN_CN_LABELS[t]).join('/');
      readinessHint = `💡 飞升地脉「三才镇岳阵」缺非错配${missStr}，调位补齐即可激活全队绝机+12%与+1护盾`;
    } else if (hasGateCrescendo) {
      readinessHint =
        gateOuterNonBurnCount > 0
          ? `💡 奇局「临关绝斩」：${gateOuterNonBurnCount} 名直伤将仅覆前段<42%(-20%)，调至≥60%后段伏斩享 +20%伤与 1.50×碎盾（灼烧DoT免前段减伤）`
          : '💡 奇局「临关绝斩」：前段 <42% 直伤 -20%（灼烧持续伤免减伤），大招留至 ≥60% 后段伏斩享 +20% 与 1.50× 碎盾';
    } else if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
      readinessHint =
        '💡 奇局「连阵交锋」：先手破阵绝机开 4.5s 窗，异将续接绝机享 +22%伤/返10能/3s全队+12%攻速，严禁非绝机断窗(-15%)';
    } else if (snapshot.weeklyMutators.includes('mut_execution_window')) {
      readinessHint = '💡 奇局「破壳斩势」：先用普攻/灼烧压破 ≥70% 无盾硬壳，待 ≤45% 血开大享高额斩势爆发';
    }
  }
  if (
    hasGateCrescendo &&
    gateOuterNonBurnCount > 0 &&
    readinessHint !== null &&
    !readinessHint.includes('临关绝斩')
  ) {
    readinessHint = `${readinessHint} · ⚠ 临关绝斩 ${gateOuterNonBurnCount} 名直伤将处前段<42%(-20%)，建议后撤至≥60%伏斩区`;
  }

  const countBoostedLabel =
    surgeActive && weeklyHordeActive
      ? '狂潮+墨潮增兵'
      : weeklyHordeActive
        ? '墨潮+30%兵力'
        : surgeActive
          ? '狂潮+25%兵力'
          : null;

  return {
    wave: snapshot.wave,
    waveName: waveDef.name,
    totalEnemies: totalQueued,
    boss,
    enemies: entries,
    traits,
    readinessHint,
    countBoostedLabel,
  };
}

export type LiveUnlockToastPlacement =
  | 'default'
  | 'modal-bottom'
  | 'below-boss'
  | 'below-top'
  | 'below-double-top';

/**
 * Resolves a collision-free placement slot for `.live-unlock-toast` so mid-run
 * achievement/milestone notifications never overlap guide banners, prep strips,
 * mode rule strips, boss bars, or open 3-choose-1 / draft modals.
 */
export function resolveLiveUnlockToastPlacement(params: {
  readonly isModalOpen: boolean;
  readonly hasActiveBoss: boolean;
  readonly hasSkyGuide: boolean;
  readonly hasModeStrip: boolean;
  readonly hasPrepStrip: boolean;
}): LiveUnlockToastPlacement {
  if (params.isModalOpen) return 'modal-bottom';
  if (params.hasActiveBoss) return 'below-boss';
  if (params.hasModeStrip && params.hasPrepStrip) return 'below-double-top';
  if (params.hasSkyGuide || params.hasModeStrip || params.hasPrepStrip) return 'below-top';
  return 'default';
}

/**
 * Returns true when an HTML overlay modal (Welcome, Meta/Codex, Settings, Cheatsheet,
 * Custom Workshop, Puzzle Gallery, or non-replay Draft/Reward/End modal) is covering the
 * battlefield canvas, so Phaser canvas pointer clicks/hovers must NOT leak through and
 * silently select, swap, or cast ults behind the open modal.
 */
export function isCanvasPointerBlocked(params: {
  readonly welcomeOpen: boolean;
  readonly metaModalOpen: boolean;
  readonly settingsModalOpen: boolean;
  readonly cheatsheetModalOpen: boolean;
  readonly customModalOpen: boolean;
  readonly puzzleModalOpen: boolean;
  readonly phase?: SimSnapshot['phase'];
}): boolean {
  if (
    params.welcomeOpen ||
    params.metaModalOpen ||
    params.settingsModalOpen ||
    params.cheatsheetModalOpen ||
    params.customModalOpen ||
    params.puzzleModalOpen
  ) {
    return true;
  }
  return (
    params.phase === 'draft' ||
    params.phase === 'reward' ||
    params.phase === 'victory' ||
    params.phase === 'defeat'
  );
}

/**
 * Computes canvas banner center coordinates so transient wave/ult/boss banners
 * clear active top HTML mode strips (puzzle objective, weekly/custom rules, endless affixes)
 * as well as the Boss HP bar.
 */
export function resolveCanvasBannerPosition(
  hasBoss: boolean,
  hasTopModeStrip: boolean,
): { readonly x: number; readonly y: number } {
  return {
    x: hasBoss ? 830 : 785,
    y: hasTopModeStrip ? 114 : hasBoss ? 92 : 78,
  };
}

/**
 * Computes the safe top padding offset (in px) for fullscreen Draft/Reward modals on
 * compact viewports when `.guide-banner.placement-modal` is pinned to the top edge.
 */
export function computeModalGuideOffsetPx(guideBannerHeightPx: number): number {
  if (!Number.isFinite(guideBannerHeightPx) || guideBannerHeightPx <= 0) {
    return 88;
  }
  return Math.max(64, Math.ceil(guideBannerHeightPx) + 14);
}
