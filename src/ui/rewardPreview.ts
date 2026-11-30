import {
  HERO_DEFS,
  RUNE_DEFS,
  getHeroTerrainFit,
  getTerrainBonus,
  type HeroId,
  type RewardChoice,
  type SimSnapshot,
  type TerrainType,
} from '../sim';

export interface RewardImpactPill {
  readonly text: string;
  readonly tone: 'good' | 'neutral' | 'warn';
}

export interface RewardDeltaChip {
  readonly label: string;
  readonly kind: 'activated' | 'progress' | 'note';
}

const BURN_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'chizhu',
  'yanzhui',
  'luodun',
  'jinsha',
  'shuangzhu',
  'chiwei',
]);

const FROST_CONTROL_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'linyan',
  'hanfeng',
  'bingzhang',
  'shuangxing',
  'shuangzhu',
]);

const KNOCKBACK_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'jinge',
  'luodun',
  'bingzhang',
  'xuanpan',
  'moyu',
]);

function recommendedTerrainLabel(heroId: HeroId): string {
  const terrains: readonly TerrainType[] = ['highland', 'choke', 'spring'];
  for (const t of terrains) {
    if (getHeroTerrainFit(heroId, t).fit === 'ideal') {
      return getTerrainBonus(t).label;
    }
  }
  return '任意';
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
  return `${hpText} · 上阵 ${snapshot.heroes.length}/${snapshot.slots.length}（高台${highland}/隘口${choke}/泉眼${spring}）· 备战 ${snapshot.bench.length}/6 · ${synText}`;
}

/**
 * Computes a live 1-line impact pill tailored to the player's current board, terrains, HP, and synergies.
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

    // 3) Terrain-specific runes
    if (runeId === 'rune_tri_terrain') {
      return {
        text: `当前覆盖：高台 ${highland} / 隘口 ${choke} / 泉眼 ${spring}`,
        tone: highland + choke + spring > 0 ? 'good' : 'neutral',
      };
    }
    if (eff.highlandDamageBonus || eff.highlandExtraRange) {
      return highland > 0
        ? { text: `当前高台受益：${highland} 名英雄`, tone: 'good' }
        : { text: '当前高台 0 名（备战调位即可吃满）', tone: 'warn' };
    }
    if (eff.chokeExtraAoe && !eff.knockbackMult) {
      return choke > 0
        ? { text: `当前隘口受益：${choke} 名英雄`, tone: 'good' }
        : { text: '当前隘口 0 名（备战调位即可吃满）', tone: 'warn' };
    }
    if (eff.springExtraEnergy) {
      return spring > 0
        ? { text: `当前泉眼受益：${spring} 名 · 全队蓄势上限+10`, tone: 'good' }
        : { text: '当前泉眼 0 名（备战可调位）· 全队蓄势+10', tone: 'warn' };
    }

    // 4) Economy: heal / reroll immediate preview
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

    // 5) Archetype / mechanic squad match counters
    if (eff.burnDamageMult || eff.extraBurnExplodeRatio) {
      const burnCount = snapshot.heroes.filter((h) => BURN_HERO_IDS.has(h.id)).length;
      return burnCount > 0
        ? { text: `当前灼烧英雄：${burnCount} 名`, tone: 'good' }
        : { text: '当前灼烧英雄 0 名（需搭配焰将）', tone: 'warn' };
    }
    if (eff.controlDurationMult || eff.vsControlledDamageMult) {
      const frostCount = snapshot.heroes.filter((h) => FROST_CONTROL_HERO_IDS.has(h.id)).length;
      return frostCount > 0
        ? { text: `当前冰控英雄：${frostCount} 名（全队吃受控增伤）`, tone: 'good' }
        : { text: '当前冰控英雄 0 名（需搭配霜将）', tone: 'warn' };
    }
    if (eff.knockbackMult) {
      const kbCount = snapshot.heroes.filter((h) => KNOCKBACK_HERO_IDS.has(h.id)).length;
      return kbCount > 0 || choke > 0
        ? { text: `当前击退大招：${kbCount} 名 · 隘口 ${choke} 名`, tone: 'good' }
        : { text: '当前无击退大招且隘口 0 名', tone: 'warn' };
    }
    if (eff.splashSecondaryBonus) {
      const splashCount = snapshot.heroes.filter((h) => HERO_DEFS[h.id].splashRadius > 0).length;
      return splashCount > 0
        ? { text: `当前溅射普攻：${splashCount} 名 · 全队大招范围+14%`, tone: 'good' }
        : { text: '当前无溅射普攻（仍吃全队大招范围+14%）', tone: 'neutral' };
    }
    if (eff.highStarDamageMult) {
      const star2Count = snapshot.heroes.filter((h) => h.star >= 2).length;
      return star2Count > 0
        ? { text: `当前 2★+ 英雄：${star2Count} 名立即吃满`, tone: 'good' }
        : { text: '当前 2★+ 英雄 0 名（升星后即生效）', tone: 'warn' };
    }
    if (eff.ultTriHitRefundRatio) {
      const curBest = Math.round(snapshot.runeBonuses.ultTriHitRefundRatio * 100);
      return curBest >= 28
        ? { text: '已拥有同档返能（上限 28%）', tone: 'warn' }
        : { text: `全队 ${teamCount} 名英雄大招 ≥3 敌返能保底 28%`, tone: 'good' };
    }

    return {
      text: `全队 ${teamCount} 名英雄立即生效`,
      tone: 'good',
    };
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
