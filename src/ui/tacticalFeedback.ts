import {
  HERO_DEFS,
  computeProjectedHeroRange,
  getDifficultyDef,
  getHeroTerrainFit,
  getMapDef,
  type DifficultyId,
  type HeroId,
  type SimSnapshot,
  type TerrainType,
  type UltPreview,
} from '../sim';

export type SwapFitTone = 'ideal' | 'good' | 'mismatch' | 'neutral';

export interface SwapFitBadge {
  readonly tone: SwapFitTone;
  readonly label: string;
  readonly shortLabel: string;
}

/**
 * Picks which ready hero's ult reticle should be spotlighted on the battlefield:
 * 1) Explicitly hovered/selected ready slot always wins;
 * 2) Otherwise strictly prioritize any Boss-telegraph interrupt (perfect interrupt first, then any interrupt)
 *    so a red Boss-cast break opportunity is never buried behind a trash-mob 破阵绝机;
 * 3) Finally fall back to the highest-hit live 破阵绝机 opportunity.
 */
export function pickSpotlightUltSlot(
  ultPreviews: readonly (UltPreview | null)[],
  focusSlot: number | null,
): number {
  if (focusSlot !== null && focusSlot >= 0 && focusSlot < ultPreviews.length && ultPreviews[focusSlot]) {
    return focusSlot;
  }

  let bestInterruptPerfectSlot = -1;
  let bestInterruptPerfectHits = -1;
  let bestInterruptAnySlot = -1;
  let bestInterruptAnyHits = -1;
  let bestPerfectSlot = -1;
  let bestPerfectHits = 0;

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
    } else if (p.grade === 'perfect' && p.hitCount > bestPerfectHits) {
      bestPerfectHits = p.hitCount;
      bestPerfectSlot = i;
    }
  }

  if (bestInterruptPerfectSlot >= 0) return bestInterruptPerfectSlot;
  if (bestInterruptAnySlot >= 0) return bestInterruptAnySlot;
  return bestPerfectSlot;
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
 * Formats the live Boss red-telegraph callout with exact ready breaker hotkeys.
 */
export function formatBossTelegraphBanner(
  skillName: string,
  telegraphTimer: number,
  ultPreviews: readonly (UltPreview | null)[],
): string {
  const sec = Math.max(0.1, Math.ceil(telegraphTimer * 10) / 10).toFixed(1);
  const breakers = getBossBreakerHotkeys(ultPreviews);
  if (breakers.length > 0) {
    const keyList = breakers.map((k) => `[${k}]`).join('');
    return `⚠ 施法「${skillName}」· 快按 ${keyList} 破招打断! (${sec}s)`;
  }
  return `⚠ 施法「${skillName}」· 暂无满能破招 (${sec}s)`;
}

/**
 * Computes concise swap/deploy terrain-fit badge for a candidate target slot during prep.
 */
export function describeSwapFitBadge(
  heroId: HeroId,
  targetTerrain: TerrainType,
  difficulty: DifficultyId,
  isFromBench: boolean,
): SwapFitBadge {
  const fit = getHeroTerrainFit(heroId, targetTerrain).fit;
  const misMult = getDifficultyDef(difficulty).mismatchedTerrainDamageMult;
  const action = isFromBench ? '上阵' : '换此';
  if (fit === 'ideal') {
    return { tone: 'ideal', label: `✦ ${action}绝配`, shortLabel: '绝配' };
  }
  if (fit === 'good') {
    return { tone: 'good', label: `${action}适配`, shortLabel: '适配' };
  }
  if (misMult < 1) {
    const pen = Math.round((1 - misMult) * 100);
    return { tone: 'mismatch', label: `⚠ ${action}失位-${pen}%`, shortLabel: `失位-${pen}%` };
  }
  return { tone: 'neutral', label: isFromBench ? '可上阵' : '可换位', shortLabel: '一般' };
}

/**
 * Builds a concise 1-line tactical preview for the prep strip when a hero is selected
 * and the player hovers a candidate swap/deploy target slot.
 */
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

  if (selectedBench !== null) {
    const benchHero = snapshot.bench[selectedBench];
    if (!benchHero) return null;
    const def = HERO_DEFS[benchHero.id];
    const badge = describeSwapFitBadge(benchHero.id, targetSlot.terrain, snapshot.difficulty, true);
    const projRange = Math.round(
      computeProjectedHeroRange(
        benchHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
      ),
    );
    const replaceSuffix = targetHero ? `（替换 ${HERO_DEFS[targetHero.id].name} 入备战）` : '';
    return `点击部署至 #${hoveredSlot + 1} ${targetSlot.label}：${def.name}「${badge.shortLabel}」· 射程 ${projRange}px${replaceSuffix}`;
  }

  if (selectedSlot !== null && selectedSlot !== hoveredSlot && selectedSlot >= 0 && selectedSlot < mapSlots.length) {
    const srcSlot = mapSlots[selectedSlot]!;
    const srcHero = snapshot.slots[selectedSlot];
    if (!srcHero) return null;
    const srcDef = HERO_DEFS[srcHero.id];
    const srcBadge = describeSwapFitBadge(srcHero.id, targetSlot.terrain, snapshot.difficulty, false);
    const curRange = Math.round(srcHero.effectiveRange);
    const nextRange = Math.round(
      computeProjectedHeroRange(
        srcHero.id,
        targetSlot.terrain,
        snapshot.runeBonuses,
        snapshot.weeklyMutators,
      ),
    );
    const rangeDiff = nextRange - curRange;
    const rangePart =
      Math.abs(rangeDiff) >= 2
        ? ` · 射程 ${curRange}→${nextRange}px (${rangeDiff > 0 ? `+${rangeDiff}` : rangeDiff})`
        : ` · 射程 ${nextRange}px`;
    if (targetHero) {
      const partnerDef = HERO_DEFS[targetHero.id];
      const partnerBadge = describeSwapFitBadge(
        targetHero.id,
        srcSlot.terrain,
        snapshot.difficulty,
        false,
      );
      return `点击互换：${srcDef.name}→#${hoveredSlot + 1}${targetSlot.label}(${srcBadge.shortLabel}${rangePart}) ⇄ ${partnerDef.name}→#${selectedSlot + 1}${srcSlot.label}(${partnerBadge.shortLabel})`;
    }
    return `点击移至 #${hoveredSlot + 1} ${targetSlot.label}：${srcDef.name}「${srcBadge.shortLabel}」${rangePart}`;
  }

  return null;
}
