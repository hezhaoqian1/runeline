import {
  ALL_DIFFICULTY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  PUZZLE_TRIAL_DEFS,
  RUNE_DEFS,
  WEEKLY_MUTATOR_DEFS,
  getWeeklyChallengeConfig,
  isValidDifficultyId,
  isValidMapId,
  type RuneCategory,
  type RuneRarity,
} from '../sim';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_CATEGORY_LABELS,
  ENDLESS_MILESTONES,
  META_MILESTONES,
  formatTimeUntilNextDailyReset,
  formatTimeUntilNextWeeklyReset,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getDailyChallengeConfig,
  getDailyChallengeMapId,
  getDailyChallengeStats,
  getEnemyCodexEntries,
  getHeroCodexEntries,
  getMapCodexEntries,
  getNextAscensionGoal,
  getPactCodexEntries,
  getRuneCodexEntries,
  getWeeklyChallengeKey,
  getWeeklyChallengeStats,
  hasClearedDifficultyTier,
  isDifficultyUnlocked,
  type AchievementCategory,
  type MetaProgressData,
  type ReplayJsonVerifyResult,
  type RunMode,
} from '../meta/storage';
import {
  getHeroConciseSummary,
  recommendedTerrainLabel,
  recommendedTerrainType,
} from './rewardPreview';

export type MetaTab = 'records' | 'unlocks' | 'replay';
export type CodexSubTab =
  | 'heroes'
  | 'runes'
  | 'enemies'
  | 'pacts'
  | 'maps'
  | 'achievements'
  | 'milestones';
export type HeroCodexFilter =
  | 'all'
  | 'affordable'
  | 'undiscovered'
  | 'locked'
  | 'unlocked'
  | '焰'
  | '霜'
  | '锋'
  | '盾'
  | '星'
  | '影'
  | 'highland'
  | 'choke'
  | 'spring';
export type RuneCodexFilter =
  | 'all'
  | 'affordable'
  | 'locked'
  | 'unlocked'
  | 'undiscovered'
  | 'mechanic'
  | 'stat'
  | 'synergy'
  | 'economy'
  | 'epic'
  | 'rare'
  | 'common';
export type EnemyCodexFilter =
  | 'all'
  | 'boss'
  | 'regular'
  | 'undiscovered'
  | 'flying'
  | 'stealth'
  | 'shield';
export type AchievementFilter = 'all' | 'near' | 'locked' | 'unlocked' | AchievementCategory;

const VALID_HERO_FILTERS: ReadonlySet<string> = new Set<HeroCodexFilter>([
  'all',
  'affordable',
  'undiscovered',
  'locked',
  'unlocked',
  '焰',
  '霜',
  '锋',
  '盾',
  '星',
  '影',
  'highland',
  'choke',
  'spring',
]);

const VALID_ENEMY_FILTERS: ReadonlySet<string> = new Set<EnemyCodexFilter>([
  'all',
  'boss',
  'regular',
  'undiscovered',
  'flying',
  'stealth',
  'shield',
]);

export function isHeroCodexFilter(val: string | undefined): val is HeroCodexFilter {
  return typeof val === 'string' && VALID_HERO_FILTERS.has(val);
}

export function isEnemyCodexFilter(val: string | undefined): val is EnemyCodexFilter {
  return typeof val === 'string' && VALID_ENEMY_FILTERS.has(val);
}

export function isCodexSubTab(val: string | undefined): val is CodexSubTab {
  return (
    val === 'heroes' ||
    val === 'runes' ||
    val === 'enemies' ||
    val === 'pacts' ||
    val === 'maps' ||
    val === 'achievements' ||
    val === 'milestones'
  );
}

export function isRuneCodexFilter(val: string | undefined): val is RuneCodexFilter {
  return (
    val === 'all' ||
    val === 'affordable' ||
    val === 'locked' ||
    val === 'unlocked' ||
    val === 'undiscovered' ||
    val === 'mechanic' ||
    val === 'stat' ||
    val === 'synergy' ||
    val === 'economy' ||
    val === 'epic' ||
    val === 'rare' ||
    val === 'common'
  );
}

export function isAchievementFilter(val: string | undefined): val is AchievementFilter {
  return (
    val === 'all' ||
    val === 'near' ||
    val === 'locked' ||
    val === 'unlocked' ||
    val === 'campaign' ||
    val === 'collection' ||
    val === 'mastery' ||
    val === 'endless'
  );
}

const CODEX_SEARCH_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  焰: ['焰', '灼烧', '焚', '余火', '燃'],
  火: ['火', '焰', '灼烧', '焚'],
  灼烧: ['灼烧', '焰', '焚', '余火'],
  霜: ['霜', '冰封', '减速', '控场', '寒'],
  冰: ['冰', '霜', '冰封', '冻结', '寒'],
  隐身: ['隐身', '潜行', '反隐', '破隐'],
  反隐: ['反隐', '潜行', '隐身', '破隐', '侦测'],
  破盾: ['破盾', '墨盾', '碎盾', '护盾'],
  碎盾: ['碎盾', '破盾', '墨盾'],
  破甲: ['破甲', '穿甲', '削甲', '无视护甲'],
  回能: ['回能', '能量', '蓄势', '返还', '充能'],
  连阵: ['连阵', '连阵交锋', '接力'],
  临关: ['临关', '临关绝斩', '伏斩'],
  星台: ['星台', '望星雪岭'],
  镜湖: ['镜湖', '镜湖双渡', '镜映'],
};

/**
 * Expands a single user search token into case-folded synonym groups so searching
 * e.g. `焰` matches `灼烧` runes and `隐身` matches `潜行`/`反隐` items without touching sim data.
 */
export function expandCodexSearchGroups(rawQuery: string): readonly (readonly string[])[] {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return [];
  return trimmed
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((tok) => {
      const hit = CODEX_SEARCH_SYNONYMS[tok];
      if (hit) return hit.map((s) => s.toLowerCase());
      return [tok];
    });
}

export function matchesCodexSearch(
  haystack: string,
  groups: readonly (readonly string[])[],
): boolean {
  if (groups.length === 0) return true;
  const hay = haystack.toLowerCase();
  for (let i = 0; i < groups.length; i++) {
    const alts = groups[i]!;
    let ok = false;
    for (let j = 0; j < alts.length; j++) {
      if (hay.includes(alts[j]!)) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }
  return true;
}

const MILESTONE_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  META_MILESTONES.map((m, idx) => [m.id, idx]),
);

export interface VerifiedRunBadge {
  readonly ok: boolean;
  readonly warn?: boolean;
  readonly text: string;
}

export interface MetaModalViewState {
  readonly open: boolean;
  readonly activeTab: MetaTab;
  readonly codexSubTab: CodexSubTab;
  readonly heroFilter?: HeroCodexFilter;
  readonly runeFilter: RuneCodexFilter;
  readonly enemyFilter?: EnemyCodexFilter;
  readonly achievementFilter?: AchievementFilter;
  readonly searchQuery?: string;
  readonly runMode: RunMode;
  readonly isCustomMode?: boolean;
  readonly isPuzzleMode?: boolean;
  readonly todayDailyDate: string;
  readonly dailySeed: number;
  readonly currentWeeklyKey?: string;
  readonly metaData: MetaProgressData;
  readonly unlockedHeroCount: number;
  readonly unlockedRuneCount: number;
  readonly activeHeroPoolCount: number;
  readonly activeRunePoolCount: number;
  readonly unlockFeedback?: string;
  readonly replayActionNotice?: string;
  readonly verifiedRunStatuses: Readonly<Record<string, VerifiedRunBadge>>;
  readonly replayVerifyResult: ReplayJsonVerifyResult | null;
}

const RUNE_RARITY_LABELS: Readonly<Record<RuneRarity, string>> = {
  common: '凡品',
  rare: '灵品',
  epic: '玄品',
};

const RUNE_CATEGORY_LABELS: Readonly<Record<RuneCategory, string>> = {
  stat: '数值',
  mechanic: '机制',
  economy: '经济',
  synergy: '羁绊',
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHeroCodexResults(state: MetaModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} {
  const { metaData } = state;
  const heroFilter: HeroCodexFilter = state.heroFilter ?? 'all';
  const queryGroups = expandCodexSearchGroups(state.searchQuery ?? '');
  const hasQuery = queryGroups.length > 0;
  const spotlightSet = new Set(metaData.pendingSpotlightHeroes);
  const codex = getHeroCodexEntries(metaData);
  const totalCount = codex.length;
  const undiscCount = codex.filter((e) => !e.discovered).length;

  const renderHeroCard = (entry: (typeof codex)[number]): string => {
    const def = HERO_DEFS[entry.id];
    const statusCls = entry.unlocked
      ? entry.discovered
        ? 'unlocked discovered'
        : 'unlocked undisc'
      : entry.canUnlockWithShards
        ? 'locked unlockable'
        : 'locked';
    const isSpotlight = spotlightSet.has(entry.id);
    const badgeText = entry.unlocked
      ? entry.source === 'starter'
        ? '初始'
        : entry.source === 'override'
          ? '体验'
          : entry.source === 'shards'
            ? '墨晶解锁 ✓'
            : '已解锁 ✓'
      : '未解锁';
    const discBadge = entry.discovered
      ? '<span class="codex-badge discovered">★ 已点亮</span>'
      : '<span class="codex-badge undisc">未点亮</span>';
    const recTerrain = recommendedTerrainType(entry.id);
    const recTerrainLabel = recommendedTerrainLabel(entry.id);
    const concise = getHeroConciseSummary(entry.id);
    const tooltip = `${def.name}（${def.title} · ${def.tags.join('/')} · 宜${recTerrainLabel}）\n被动·${def.passiveName}：${def.passiveDesc}\n大招·${def.ultName}：${def.ultDesc}`;
    const condLine = entry.unlocked
      ? `<div class="codex-ult">${escapeHtml(concise.ultShort)}</div>
         <div class="codex-hero-passive">${escapeHtml(concise.concisePassive)}</div>`
      : `<div class="codex-ult muted">${escapeHtml(concise.ultShort)}</div>
         <div class="codex-hero-passive muted">${escapeHtml(concise.concisePassive)}</div>
         <div class="codex-cond">免费条件：${entry.milestone?.conditionDesc ?? ''}</div>
         <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${Math.round(entry.progressRatio * 100)}%"></div></div>`;
    const actionHtml =
      !entry.unlocked && entry.unlockCost !== null
        ? entry.canUnlockWithShards
          ? `<button class="hud-btn primary mini-btn codex-unlock-btn" type="button" data-unlock-hero="${entry.id}">消耗 ${entry.unlockCost} 墨晶 · 立即解锁</button>`
          : `<button class="hud-btn mini-btn codex-unlock-btn" type="button" data-unlock-hero="${entry.id}" disabled>需 ${entry.unlockCost} 墨晶（差 ${Math.max(0, entry.unlockCost - metaData.inkShards)}）</button>`
        : '';
    const footHtml =
      entry.source === 'starter'
        ? ''
        : `<div class="codex-foot">${escapeHtml(entry.progressText)}</div>`;
    return `<div class="hero-codex-card color-${def.color} ${statusCls}" data-codex-hero="${entry.id}" data-unlocked="${entry.unlocked ? '1' : '0'}" data-discovered="${entry.discovered ? '1' : '0'}" title="${escapeHtml(tooltip)}">
      <div class="codex-head">
        <strong>${def.name}</strong>
        <span class="codex-head-badges">
          ${isSpotlight ? '<span class="new-unlock-badge">下局亮相</span>' : ''}
          ${discBadge}
          <span class="codex-badge ${entry.unlocked ? 'unlocked' : 'locked'}">${badgeText}</span>
        </span>
      </div>
      <div class="codex-sub codex-hero-meta">
        <span>${def.title} · ${def.tags.join('/')}</span>
        <span class="codex-hero-chips">
          <span class="terrain-chip terrain-${recTerrain}">宜${recTerrainLabel}</span>
          <span class="reward-role-chip">${escapeHtml(concise.role)}</span>
        </span>
      </div>
      ${condLine}
      ${actionHtml}
      ${footHtml}
    </div>`;
  };

  const legendNoteHtml =
    undiscCount > 0
      ? `<div class="codex-legend-note" data-role="hero-discover-legend">✦ 点亮条件：开局点将或波后招募上阵 1 次（尚有 ${undiscCount} 名未点亮 · 悬停卡片看完整技能）</div>`
      : '';

  if (heroFilter === 'all' && !hasQuery) {
    const progressionEntries = codex
      .filter((e) => e.milestone !== undefined)
      .sort((a, b) => {
        const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
        const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
        return ia - ib;
      });
    const starterEntries = codex.filter((e) => e.milestone === undefined);
    const progUnlockedCount = progressionEntries.filter((e) => e.unlocked).length;
    return {
      resultsHtml: `
        ${legendNoteHtml}
        <div class="meta-section-title">局外进阶解锁英雄（已入池 ${progUnlockedCount} / ${progressionEntries.length} · 消耗墨晶立即解锁或达成里程碑免费解锁）</div>
        <div class="hero-codex-grid is-hero-grid unlockable-grid" data-role="hero-unlock-grid">${progressionEntries.map(renderHeroCard).join('')}</div>
        <div class="meta-section-title">初始常驻英雄（已点亮 ${starterEntries.filter((e) => e.discovered).length} / ${starterEntries.length} · 上阵 1 次即点亮）</div>
        <div class="hero-codex-grid is-hero-grid" data-role="hero-codex-grid">${starterEntries.map(renderHeroCard).join('')}</div>
      `,
      matchCount: totalCount,
      totalCount,
    };
  }

  const filtered = codex.filter((entry) => {
    const def = HERO_DEFS[entry.id];
    const recTerrain = recommendedTerrainType(entry.id);
    if (heroFilter === 'affordable' && !(!entry.unlocked && entry.canUnlockWithShards)) return false;
    else if (heroFilter === 'undiscovered' && entry.discovered) return false;
    else if (heroFilter === 'locked' && entry.unlocked) return false;
    else if (heroFilter === 'unlocked' && !entry.unlocked) return false;
    else if (
      (heroFilter === 'highland' || heroFilter === 'choke' || heroFilter === 'spring') &&
      recTerrain !== heroFilter
    ) {
      return false;
    } else if (
      (heroFilter === '焰' ||
        heroFilter === '霜' ||
        heroFilter === '锋' ||
        heroFilter === '盾' ||
        heroFilter === '星' ||
        heroFilter === '影') &&
      !def.tags.includes(heroFilter)
    ) {
      return false;
    }
    if (hasQuery) {
      const concise = getHeroConciseSummary(entry.id);
      const hay = `${def.name} ${def.title} ${def.tags.join(' ')} ${recommendedTerrainLabel(entry.id)} ${concise.role} ${concise.ultShort} ${concise.concisePassive} ${def.passiveName} ${def.passiveDesc} ${def.ultName} ${def.ultDesc} ${def.canDetectStealth ? '反隐 潜行 隐身' : ''}`;
      if (!matchesCodexSearch(hay, queryGroups)) return false;
    }
    return true;
  });

  const ordered =
    heroFilter === 'affordable'
      ? [...filtered].sort((a, b) => (a.unlockCost ?? 999) - (b.unlockCost ?? 999))
      : heroFilter === 'locked'
        ? [...filtered].sort((a, b) => {
            const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
            const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
            return ia - ib;
          })
        : filtered;

  if (ordered.length === 0) {
    const allUnlocked = codex.every((e) => e.unlocked);
    const emptyText = hasQuery
      ? '未找到匹配英雄，可试搜「反隐」「灼烧」「高台」「冰封」'
      : heroFilter === 'locked' || (heroFilter === 'affordable' && allUnlocked)
        ? `全部 ${ALL_HERO_IDS.length} 名英雄均已解锁！`
        : heroFilter === 'affordable'
          ? '当前墨晶暂不足以解锁新英雄。'
          : heroFilter === 'undiscovered'
            ? `全部 ${ALL_HERO_IDS.length} 名英雄均已点亮！`
            : '当前筛选下暂无匹配英雄。';
    return {
      resultsHtml: `${legendNoteHtml}<div class="meta-empty" data-role="hero-codex-empty">${emptyText}${hasQuery || heroFilter !== 'all' ? ' · <button class="hud-btn mini-btn" type="button" data-action="reset-codex-filters">重置筛选</button>' : ''}</div>`,
      matchCount: 0,
      totalCount,
    };
  }
  return {
    resultsHtml: `${legendNoteHtml}<div class="hero-codex-grid is-hero-grid" data-role="hero-codex-grid">${ordered.map(renderHeroCard).join('')}</div>`,
    matchCount: ordered.length,
    totalCount,
  };
}

function renderRuneCodexResults(state: MetaModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} {
  const { metaData, runeFilter } = state;
  const queryGroups = expandCodexSearchGroups(state.searchQuery ?? '');
  const hasQuery = queryGroups.length > 0;
  const runeSpotlightSet = new Set(metaData.pendingSpotlightRunes);
  const runeCodex = getRuneCodexEntries(metaData);
  const totalCount = runeCodex.length;
  const undiscoveredCount = runeCodex.filter((e) => !e.discovered).length;

  const renderRuneCard = (entry: (typeof runeCodex)[number]): string => {
    const def = RUNE_DEFS[entry.id];
    const statusCls = entry.unlocked
      ? entry.discovered
        ? 'unlocked discovered'
        : 'unlocked undisc'
      : entry.canUnlockWithShards
        ? 'locked unlockable'
        : 'locked';
    const isSpotlight = runeSpotlightSet.has(entry.id);
    const badgeText = entry.unlocked
      ? entry.source === 'starter'
        ? '初始'
        : entry.source === 'override'
          ? '体验'
          : entry.source === 'shards'
            ? '墨晶解锁 ✓'
            : '已解锁 ✓'
      : '未解锁';
    const discBadge = entry.discovered
      ? '<span class="codex-badge discovered">★ 已点亮</span>'
      : '<span class="codex-badge undisc">未点亮</span>';
    const condLine = entry.unlocked
      ? `<div class="codex-ult">${def.shortEffect}</div>`
      : `<div class="codex-ult muted">${def.shortEffect}</div>
         <div class="codex-cond">免费条件：${entry.milestone?.conditionDesc ?? ''}</div>
         <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${Math.round(entry.progressRatio * 100)}%"></div></div>`;
    const actionHtml =
      !entry.unlocked && entry.unlockCost !== null
        ? entry.canUnlockWithShards
          ? `<button class="hud-btn primary mini-btn codex-unlock-btn" type="button" data-unlock-rune="${entry.id}">消耗 ${entry.unlockCost} 墨晶 · 立即解锁</button>`
          : `<button class="hud-btn mini-btn codex-unlock-btn" type="button" data-unlock-rune="${entry.id}" disabled>需 ${entry.unlockCost} 墨晶（差 ${Math.max(0, entry.unlockCost - metaData.inkShards)}）</button>`
        : '';
    const footHtml =
      entry.source === 'starter'
        ? ''
        : `<div class="codex-foot">${escapeHtml(entry.progressText)}</div>`;
    return `<div class="hero-codex-card color-${def.color} ${statusCls}" data-codex-rune="${entry.id}" data-unlocked="${entry.unlocked ? '1' : '0'}" data-discovered="${entry.discovered ? '1' : '0'}" title="${escapeHtml(def.desc)}">
      <div class="codex-head">
        <strong>${def.name}</strong>
        <span class="codex-head-badges">
          ${isSpotlight ? '<span class="new-unlock-badge">下局亮相</span>' : ''}
          ${discBadge}
          <span class="codex-badge ${entry.unlocked ? 'unlocked' : 'locked'}">${badgeText}</span>
        </span>
      </div>
      <div class="codex-sub"><span class="rune-rarity-pill rarity-${def.rarity}">${RUNE_RARITY_LABELS[def.rarity]}</span> · ${RUNE_CATEGORY_LABELS[def.category]}</div>
      ${condLine}
      ${actionHtml}
      ${footHtml}
    </div>`;
  };

  const legendNoteHtml =
    undiscoveredCount > 0
      ? `<div class="codex-legend-note" data-role="rune-discover-legend">✦ 点亮条件：波后三选一拾取 1 次（尚有 ${undiscoveredCount} 块未点亮 · 悬停卡片看完整说明）</div>`
      : '';

  if (runeFilter === 'all' && !hasQuery) {
    const progressionRunes = runeCodex
      .filter((e) => e.milestone !== undefined)
      .sort((a, b) => {
        const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
        const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
        return ia - ib;
      });
    const starterRunes = runeCodex.filter((e) => e.milestone === undefined);
    const progRuneUnlockedCount = progressionRunes.filter((e) => e.unlocked).length;
    return {
      resultsHtml: `
        ${legendNoteHtml}
        <div class="meta-section-title">局外进阶解锁符文（已入池 ${progRuneUnlockedCount} / ${progressionRunes.length} · 消耗墨晶立即解锁或达成里程碑免费解锁）</div>
        <div class="hero-codex-grid" data-role="rune-unlock-grid">${progressionRunes.map(renderRuneCard).join('')}</div>
        <div class="meta-section-title">初始常驻符文（已点亮 ${starterRunes.filter((e) => e.discovered).length} / ${starterRunes.length} · 拾取 1 次即点亮）</div>
        <div class="hero-codex-grid" data-role="rune-codex-grid">${starterRunes.map(renderRuneCard).join('')}</div>
      `,
      matchCount: totalCount,
      totalCount,
    };
  }

  const filteredRunes = runeCodex.filter((entry) => {
    const def = RUNE_DEFS[entry.id];
    if (runeFilter === 'affordable' && !(!entry.unlocked && entry.canUnlockWithShards)) return false;
    else if (runeFilter === 'undiscovered' && entry.discovered) return false;
    else if (runeFilter === 'locked' && entry.unlocked) return false;
    else if (runeFilter === 'unlocked' && !entry.unlocked) return false;
    else if (
      (runeFilter === 'epic' || runeFilter === 'rare' || runeFilter === 'common') &&
      def.rarity !== runeFilter
    ) {
      return false;
    } else if (
      (runeFilter === 'mechanic' ||
        runeFilter === 'stat' ||
        runeFilter === 'synergy' ||
        runeFilter === 'economy') &&
      def.category !== runeFilter
    ) {
      return false;
    }
    if (hasQuery) {
      const hay = `${def.name} ${def.shortEffect} ${def.desc} ${RUNE_RARITY_LABELS[def.rarity]} ${RUNE_CATEGORY_LABELS[def.category]} ${def.effects.bonusTag ?? ''}`;
      if (!matchesCodexSearch(hay, queryGroups)) return false;
    }
    return true;
  });

  const orderedRunes =
    runeFilter === 'affordable'
      ? [...filteredRunes].sort((a, b) => (a.unlockCost ?? 999) - (b.unlockCost ?? 999))
      : runeFilter === 'locked'
        ? [...filteredRunes].sort((a, b) => {
            const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
            const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
            return ia - ib;
          })
        : filteredRunes;

  if (orderedRunes.length === 0) {
    const allRunesUnlocked = runeCodex.every((e) => e.unlocked);
    const emptyText =
      hasQuery
        ? '未找到匹配符文，可试搜「灼烧」「破盾」「回能」「高台」「纹章」'
        : runeFilter === 'locked' || (runeFilter === 'affordable' && allRunesUnlocked)
          ? `全部 ${ALL_RUNE_IDS.length} 块符文均已解锁！`
          : runeFilter === 'undiscovered'
            ? `全部 ${ALL_RUNE_IDS.length} 块符文均已点亮！`
            : runeFilter === 'affordable'
              ? '当前墨晶暂不足以解锁新符文。'
              : '该分类下暂无符文。';
    return {
      resultsHtml: `${legendNoteHtml}<div class="meta-empty" data-role="rune-codex-empty">${emptyText}${hasQuery || runeFilter !== 'all' ? ' · <button class="hud-btn mini-btn" type="button" data-action="reset-codex-filters">重置筛选</button>' : ''}</div>`,
      matchCount: 0,
      totalCount,
    };
  }
  return {
    resultsHtml: `${legendNoteHtml}<div class="hero-codex-grid" data-role="rune-codex-grid">${orderedRunes.map(renderRuneCard).join('')}</div>`,
    matchCount: orderedRunes.length,
    totalCount,
  };
}

function renderEnemyCodexResults(state: MetaModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} {
  const { metaData } = state;
  const enemyFilter: EnemyCodexFilter = state.enemyFilter ?? 'all';
  const queryGroups = expandCodexSearchGroups(state.searchQuery ?? '');
  const hasQuery = queryGroups.length > 0;
  const enemyEntries = getEnemyCodexEntries(metaData);
  const totalCount = enemyEntries.length;

  const renderEnemyCard = (entry: (typeof enemyEntries)[number]): string => {
    const { def, meta, discovered, isBoss } = entry;
    if (!discovered) {
      const wavesGap = meta.firstWave - metaData.bestWave;
      const gapLine =
        wavesGap > 0
          ? `还差：再推进 ${wavesGap} 波（当前最高第 ${metaData.bestWave} 波 → 第 ${meta.firstWave} 波）`
          : `当前进度已可遭遇 · 开战抵达第 ${meta.firstWave} 波即点亮`;
      const progPct =
        meta.firstWave > 0
          ? Math.min(95, Math.round((Math.min(metaData.bestWave, meta.firstWave) / meta.firstWave) * 100))
          : 0;
      return `<div class="enemy-codex-card undiscovered${isBoss ? ' boss' : ''}" data-codex-enemy="${entry.id}" data-discovered="0">
        <div class="codex-head">
          <strong class="enemy-unknown-name">？？？</strong>
          <span class="codex-head-badges">
            <span class="enemy-role-pill${isBoss ? ' boss' : ''}">${escapeHtml(meta.roleTag)}</span>
            <span class="codex-badge undisc">未遭遇</span>
          </span>
        </div>
        <div class="codex-sub">${escapeHtml(meta.firstWaveHint)}</div>
        <div class="codex-discover-box">
          <div class="codex-discover-cond">点亮条件：${escapeHtml(entry.discoverHint)}</div>
          <div class="codex-discover-gap">${escapeHtml(gapLine)}</div>
          <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${progPct}%"></div></div>
        </div>
      </div>`;
    }

    const traits: string[] = [
      `基础血 ${def.maxHp}`,
      `护甲 ${def.armor}`,
      `移速 ${def.speed}`,
      `漏关 -${def.leakDamage}`,
    ];
    if (def.shieldRatio) traits.push(`墨盾 ${Math.round(def.shieldRatio * 100)}%`);
    if (def.isFlying) traits.push('飞行');
    if (def.isStealth) traits.push('潜行');
    if (def.ccResist) traits.push(`控抗 ${Math.round(def.ccResist * 100)}%`);
    if (def.kbResist) traits.push(`抗退 ${Math.round(def.kbResist * 100)}%`);
    if (def.bossSkillName) traits.push(`绝技·${def.bossSkillName}`);

    return `<div class="enemy-codex-card discovered${isBoss ? ' boss' : ''}" data-codex-enemy="${entry.id}" data-discovered="1">
      <div class="codex-head">
        <strong>${escapeHtml(def.name)}</strong>
        <span class="codex-head-badges">
          <span class="enemy-role-pill${isBoss ? ' boss' : ''}">${escapeHtml(meta.roleTag)}</span>
          <span class="codex-badge discovered">★ 已点亮</span>
        </span>
      </div>
      <div class="enemy-stat-row">${traits.map((t) => `<span class="enemy-stat-pill">${escapeHtml(t)}</span>`).join('')}</div>
      <div class="enemy-mech-text">${escapeHtml(meta.mechanicSummary)}</div>
      <div class="enemy-counter-box"><b>克制对策：</b>${escapeHtml(meta.counterTip)}</div>
      <div class="codex-foot">${escapeHtml(meta.firstWaveHint)}</div>
    </div>`;
  };

  if (enemyFilter === 'all' && !hasQuery) {
    const bossEntries = enemyEntries.filter((e) => e.isBoss);
    const regularEntries = enemyEntries.filter((e) => !e.isBoss);
    const bossDisc = bossEntries.filter((e) => e.discovered).length;
    const regDisc = regularEntries.filter((e) => e.discovered).length;
    return {
      resultsHtml: `
        <div class="meta-section-title">关底首领（已点亮 ${bossDisc} / ${bossEntries.length} · 第 5/10/15/20/25/30 波登场，战中遭遇即点亮）</div>
        <div class="enemy-codex-grid" data-role="enemy-boss-grid">${bossEntries.map(renderEnemyCard).join('')}</div>
        <div class="meta-section-title">常规山魅（已点亮 ${regDisc} / ${regularEntries.length} · 按波次陆续登场，战中遭遇或击败即点亮）</div>
        <div class="enemy-codex-grid" data-role="enemy-regular-grid">${regularEntries.map(renderEnemyCard).join('')}</div>
      `,
      matchCount: totalCount,
      totalCount,
    };
  }

  // Anti-spoiler: trait pills & keyword search match ONLY discovered enemies so `？？？` entries are never leaked.
  const filtered = enemyEntries.filter((entry) => {
    const { def, meta, discovered, isBoss } = entry;
    if (enemyFilter === 'boss' && !isBoss) return false;
    else if (enemyFilter === 'regular' && isBoss) return false;
    else if (enemyFilter === 'undiscovered' && discovered) return false;
    else if (enemyFilter === 'flying' && (!discovered || !def.isFlying)) return false;
    else if (enemyFilter === 'stealth' && (!discovered || !def.isStealth)) return false;
    else if (
      enemyFilter === 'shield' &&
      (!discovered || !((def.shieldRatio ?? 0) > 0 || (def.bannerShieldRatio ?? 0) > 0))
    ) {
      return false;
    }
    if (hasQuery) {
      if (!discovered) return false;
      const hay = `${def.name} ${meta.roleTag} ${meta.mechanicSummary} ${meta.counterTip} ${meta.firstWaveHint} ${def.bossSkillName ?? ''} ${def.isFlying ? '飞行 防空' : ''} ${def.isStealth ? '潜行 隐身 反隐' : ''} ${(def.shieldRatio ?? 0) > 0 || (def.bannerShieldRatio ?? 0) > 0 ? '墨盾 护盾 破盾' : ''}`;
      if (!matchesCodexSearch(hay, queryGroups)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    const enemyEmptyText =
      enemyFilter === 'undiscovered' && !hasQuery
        ? `全部 ${totalCount} 种山魅均已点亮！`
        : '当前筛选下暂无已点亮匹配山魅（未遭遇山魅已自动隐藏防剧透）';
    return {
      resultsHtml: `<div class="meta-empty" data-role="enemy-codex-empty">${enemyEmptyText} · <button class="hud-btn mini-btn" type="button" data-action="reset-codex-filters">重置筛选</button></div>`,
      matchCount: 0,
      totalCount,
    };
  }
  const enemyGridRole = enemyFilter === 'boss' ? 'enemy-boss-grid' : 'enemy-regular-grid';
  return {
    resultsHtml: `<div class="enemy-codex-grid" data-role="${enemyGridRole}">${filtered.map(renderEnemyCard).join('')}</div>`,
    matchCount: filtered.length,
    totalCount,
  };
}

function renderAchievementCodexResults(state: MetaModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} {
  const { metaData } = state;
  const achFilter: AchievementFilter = state.achievementFilter ?? 'all';
  const queryGroups = expandCodexSearchGroups(state.searchQuery ?? '');
  const hasQuery = queryGroups.length > 0;
  const achEntries = getAchievementCodexEntries(metaData);
  const totalCount = achEntries.length;

  const sortActionableFirst = (
    list: readonly (typeof achEntries)[number][],
  ): (typeof achEntries)[number][] =>
    [...list].sort((a, b) => {
      if (a.unlocked !== b.unlocked) return Number(a.unlocked) - Number(b.unlocked);
      if (!a.unlocked) {
        const aReady = a.progressRatio >= 1 ? 1 : 0;
        const bReady = b.progressRatio >= 1 ? 1 : 0;
        if (aReady !== bReady) return bReady - aReady;
        if (Math.abs(b.progressRatio - a.progressRatio) > 1e-6) {
          return b.progressRatio - a.progressRatio;
        }
        return a.def.shardReward - b.def.shardReward;
      }
      return 0;
    });

  // Compact Top-3 next-to-chase spotlight on default 'all' view without duplicating `data-codex-ach`.
  let spotlightHtml = '';
  if (achFilter === 'all' && !hasQuery) {
    const lockedSorted = sortActionableFirst(achEntries.filter((e) => !e.unlocked));
    const top3 = lockedSorted.slice(0, 3);
    if (top3.length > 0) {
      const anyReady = top3.some((e) => e.progressRatio >= 1);
      const chipsHtml = top3
        .map((e) => {
          const ready = e.progressRatio >= 1;
          const pct = ready ? 100 : Math.max(0, Math.min(99, Math.round(e.progressRatio * 100)));
          const isNear = !ready && e.progressRatio >= 0.7;
          const pctLabel = ready ? '待领奖' : pct > 0 ? `${pct}%` : '新手推荐';
          return `<span class="ach-next-chip${ready ? ' ready' : isNear ? ' near' : ''}" data-ach-spotlight="${e.def.id}" title="${escapeHtml(`${e.def.title}（+${e.def.shardReward}墨晶）：${e.def.desc} · ${e.progressText}`)}"><span class="ach-next-icon">${escapeHtml(e.def.icon)}</span><b>${escapeHtml(e.def.title)}</b><span class="ach-next-meta">${pctLabel} · +${e.def.shardReward}晶</span></span>`;
        })
        .join('');
      spotlightHtml = `<div class="ach-next-strip" data-role="ach-next-strip"><span class="ach-next-label">${anyReady ? '✦ 可领/冲刺：' : '✦ 下步可冲刺：'}</span><div class="ach-next-chips">${chipsHtml}</div>${anyReady ? '<span class="ach-next-note">条件已满项进局或完赛自动入账</span>' : ''}</div>`;
    }
  }

  const filteredAch = achEntries.filter((entry) => {
    if (achFilter === 'near' && (entry.unlocked || entry.progressRatio < 0.7)) return false;
    else if (achFilter === 'locked' && entry.unlocked) return false;
    else if (achFilter === 'unlocked' && !entry.unlocked) return false;
    else if (
      (achFilter === 'campaign' ||
        achFilter === 'collection' ||
        achFilter === 'mastery' ||
        achFilter === 'endless') &&
      entry.def.category !== achFilter
    ) {
      return false;
    }
    if (hasQuery) {
      const hay = `${entry.def.title} ${entry.def.desc} ${ACHIEVEMENT_CATEGORY_LABELS[entry.def.category]} ${entry.progressText}`;
      if (!matchesCodexSearch(hay, queryGroups)) return false;
    }
    return true;
  });

  const orderedAch =
    achFilter === 'unlocked' ? filteredAch : sortActionableFirst(filteredAch);

  if (orderedAch.length === 0) {
    const emptyText = hasQuery
      ? '未找到匹配成就'
      : achFilter === 'locked'
        ? `🎉 全部 ${ACHIEVEMENTS.length} 项成就均已达成！`
        : achFilter === 'near'
          ? '暂无即将达成（≥70%）的成就。'
          : '该分类下暂无成就记录。';
    const resetHtml =
      hasQuery || achFilter !== 'all'
        ? ' · <button class="hud-btn mini-btn" type="button" data-action="reset-codex-filters">重置筛选</button>'
        : '';
    return {
      resultsHtml: `${spotlightHtml}<div class="meta-empty" data-role="ach-codex-empty">${emptyText}${resetHtml}</div>`,
      matchCount: 0,
      totalCount,
    };
  }

  const cardsHtml = orderedAch
    .map((entry) => {
      const { def, unlocked, progressText, progressRatio } = entry;
      const pct = Math.max(0, Math.min(100, Math.round(progressRatio * 100)));
      const readyClaim = !unlocked && progressRatio >= 1;
      const nearComplete = !unlocked && progressRatio >= 0.7 && progressRatio < 1;
      const nearPct = Math.min(99, pct);
      const progressPillHtml = readyClaim
        ? '<span class="ach-near-badge ready-claim">条件已满</span>'
        : nearComplete
          ? `<span class="ach-near-badge">即将达成 ${nearPct}%</span>`
          : '';
      const statusBadgeLabel = unlocked ? '✓ 已达成' : readyClaim ? '待领奖' : '待达成';
      return `<div class="ach-card${unlocked ? ' unlocked' : nearComplete || readyClaim ? ' locked near-complete' : ' locked'}" data-codex-ach="${def.id}" data-unlocked="${unlocked ? '1' : '0'}">
        <div class="ach-head">
          <div class="ach-title-group">
            <span class="ach-icon">${escapeHtml(def.icon)}</span>
            <strong>${escapeHtml(def.title)}</strong>
            <span class="ach-cat-tag">${escapeHtml(ACHIEVEMENT_CATEGORY_LABELS[def.category])}</span>
          </div>
          <span class="codex-head-badges">
            ${progressPillHtml}
            <span class="ach-reward-pill${unlocked ? ' claimed' : ''}">+${def.shardReward} 墨晶</span>
            <span class="codex-badge ${unlocked ? 'discovered' : 'undisc'}">${statusBadgeLabel}</span>
          </span>
        </div>
        <div class="ach-desc">${escapeHtml(def.desc)}</div>
        <div class="ach-prog-row">
          <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${pct}%"></div></div>
          <span class="ach-prog-text">${escapeHtml(progressText)}</span>
        </div>
      </div>`;
    })
    .join('');

  return {
    resultsHtml: `${spotlightHtml}<div class="ach-grid" data-role="ach-codex-grid">${cardsHtml}</div>`,
    matchCount: orderedAch.length,
    totalCount,
  };
}

/**
 * Pure partial renderer for `[data-role="codex-results"]` so `HudController` updates filtered
 * grids on search keystrokes without destroying the `<input data-codex-search>` node or IME composition.
 */
export function renderMetaCodexResults(state: MetaModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} | null {
  if (state.activeTab !== 'unlocks') return null;
  if (state.codexSubTab === 'heroes') return renderHeroCodexResults(state);
  if (state.codexSubTab === 'runes') return renderRuneCodexResults(state);
  if (state.codexSubTab === 'enemies') return renderEnemyCodexResults(state);
  if (state.codexSubTab === 'achievements') return renderAchievementCodexResults(state);
  return null;
}

export function renderMetaModalBody(state: MetaModalViewState): string {
  const { metaData, activeTab, codexSubTab, todayDailyDate, dailySeed, runMode } = state;
  const achFilter: AchievementFilter = state.achievementFilter ?? 'all';
  const dailyBest = metaData.dailyRecords[todayDailyDate] ?? null;
  const summary = getCodexProgressSummary(metaData);

  if (activeTab === 'records') {
    const dailyCfg = getDailyChallengeConfig(todayDailyDate);
    const dailyMap = MAP_DEFS[dailyCfg.mapId];
    const dailyCompactTerrain =
      dailyMap.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? dailyMap.tagline;
    const dailyStats = getDailyChallengeStats(metaData, todayDailyDate);
    const resetCountdown = formatTimeUntilNextDailyReset();
    const dailySummary = dailyBest
      ? `今日最佳：${dailyBest.victory ? '已通关 ✓' : `第 ${dailyBest.waveReached}/${dailyBest.totalWaves} 波`} · 阵眼 ${dailyBest.baseHp} · 绝机 ${dailyBest.perfectUlts}`
      : `今日尚未出战 · 同日同种子同开局（全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池）`;
    const unlockedAchSet = new Set(metaData.unlockedAchievements);
    const dailyVetBadge = unlockedAchSet.has('ach_daily_veteran_3')
      ? '成就「日课三捷」✓'
      : `成就「日课三捷」${Math.min(3, dailyStats.totalDaysCleared)}/3`;
    const dailyMetaStats =
      dailyStats.totalDaysPlayed > 0
        ? `累计挑战 ${dailyStats.totalDaysPlayed} 天 · 通关 ${dailyStats.totalDaysCleared} 天${dailyStats.currentStreak > 0 ? ` · 连战 ${dailyStats.currentStreak} 天` : ''} · ${dailyVetBadge}`
        : `每日 00:00 轮换固定种子与山道地图 · ${dailyVetBadge}`;
    const dailyHistoryHtml =
      dailyStats.recentRecords.length > 0
        ? `<div class="meta-daily-history" data-role="meta-daily-history"><span class="draft-map-label">近期每日：</span>${dailyStats.recentRecords
            .map((rec) => {
              const recMapId = rec.mapId ?? getDailyChallengeMapId(rec.dateKey);
              const recMapShort = MAP_DEFS[recMapId].name.slice(0, 2);
              const badgeCls = rec.victory ? 'win' : 'wave';
              const resLabel = rec.victory ? '通关✓' : `W${rec.waveReached}`;
              return `<span class="meta-daily-chip ${badgeCls}" title="${escapeHtml(`${rec.dateKey} · ${MAP_DEFS[recMapId].name} · 种子 ${rec.seed} · 绝机 ${rec.perfectUlts}`)}">${escapeHtml(rec.dateKey.slice(5))} ${recMapShort} · ${resLabel}</span>`;
            })
            .join('')}</div>`
        : '';

    const weekKey = state.currentWeeklyKey ?? getWeeklyChallengeKey();
    const weeklyCfg = getWeeklyChallengeConfig(weekKey);
    const weeklyMap = MAP_DEFS[weeklyCfg.mapId];
    const weeklyCompactTerrain =
      weeklyMap.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? weeklyMap.tagline;
    const weeklyStats = getWeeklyChallengeStats(metaData, weekKey);
    const weeklyBest = weeklyStats.currentRecord;
    const weeklyCountdown = formatTimeUntilNextWeeklyReset();
    const weeklyMutatorChipsHtml = weeklyCfg.mutators
      .map((mid) => {
        const m = WEEKLY_MUTATOR_DEFS[mid];
        return `<span class="weekly-rule-chip color-${m.color}" title="${escapeHtml(`${m.name}：${m.desc}\n对策：${m.counterHint}`)}">✦ ${escapeHtml(m.name)}（${escapeHtml(m.shortTag)}）</span>`;
      })
      .join('');
    const weeklySummary = weeklyBest
      ? `本周最佳（✓ 60Hz 回放复核通过）：${weeklyBest.victory ? '已通关 ✓' : `第 ${weeklyBest.waveReached}/${weeklyBest.totalWaves} 波`} · 阵眼 ${weeklyBest.baseHp} · 绝机 ${weeklyBest.perfectUlts}`
      : '本周尚未出战 · 固定周种子 + 双特殊规则（成绩提交前经 60Hz 确定性回放自动复核）';
    const weeklyVetBadge = unlockedAchSet.has('ach_weekly_veteran_3')
      ? '成就「三周封山」✓'
      : `成就「三周封山」${Math.min(3, weeklyStats.totalWeeksCleared)}/3`;
    const weeklyMetaStats =
      weeklyStats.totalWeeksPlayed > 0
        ? `累计参与 ${weeklyStats.totalWeeksPlayed} 周 · 通关 ${weeklyStats.totalWeeksCleared} 周 · ${weeklyVetBadge} · 全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池`
        : `每周一 00:00 轮换固定种子、山道地图与 2 条特殊规则 · ${weeklyVetBadge}`;
    const weeklyActionsHtml = weeklyBest
      ? `<div class="meta-weekly-actions">
          <button class="hud-btn primary" type="button" data-action="start-weekly">${runMode === 'weekly' ? '重战本周挑战' : '开启本周挑战'}</button>
          <div class="meta-weekly-best-btns">
            <button class="hud-btn mini-btn" type="button" data-watch-weekly="${escapeHtml(weekKey)}">▶ 观看本周最佳</button>
            <button class="hud-btn mini-btn" type="button" data-copy-weekly-code="${escapeHtml(weekKey)}">📋 分享本周成绩</button>
          </div>
        </div>`
      : `<div class="meta-weekly-actions">
          <button class="hud-btn primary" type="button" data-action="start-weekly">${runMode === 'weekly' ? '重战本周挑战' : '开启本周挑战'}</button>
        </div>`;

    const runsHtml =
      metaData.recentRuns.length === 0
        ? '<div class="meta-empty">暂无完结战绩，完成一局后自动记录阵容与可验证回放。</div>'
        : metaData.recentRuns
            .map((run) => {
              const modeTag =
                run.mode === 'weekly'
                  ? `<span class="meta-tag weekly">周赛 ${escapeHtml(run.weeklyKey ?? '')}</span>`
                  : run.mode === 'daily'
                    ? `<span class="meta-tag daily">每日 ${escapeHtml(run.dailyDate ?? '')}</span>`
                    : run.endless
                      ? '<span class="meta-tag endless">无尽</span>'
                      : '<span class="meta-tag">标准</span>';
              const diffTag =
                run.difficulty && run.difficulty !== 'normal'
                  ? `<span class="meta-tag diff-${run.difficulty}">${DIFFICULTY_DEFS[run.difficulty].tierLabel}</span>`
                  : '';
              const mapTag =
                run.mapId && run.mapId !== 'qingya_trail'
                  ? `<span class="meta-tag map-alt">${MAP_DEFS[run.mapId].name.slice(0, 2)}</span>`
                  : '';
              const resTag = run.endless
                ? `<span class="meta-res win">无尽第 ${run.waveReached} 波</span>`
                : run.victory
                  ? `<span class="meta-res win">通关 · 阵眼 ${run.baseHp}</span>`
                  : `<span class="meta-res loss">第 ${run.waveReached}/${run.totalWaves} 波</span>`;
              const synStr =
                run.synergies.length > 0
                  ? run.synergies.map((s) => `${s.tag}${s.tier}`).join(' · ')
                  : '无羁绊';
              const heroStr = run.heroes
                .map((h) => `${HERO_DEFS[h.id].name}${h.star > 1 ? '★'.repeat(h.star) : ''}`)
                .join(' / ');
              const verified = state.verifiedRunStatuses[run.id];
              return `<div class="meta-run-row">
                <div class="meta-run-main">
                  <div class="meta-run-head">${modeTag}${diffTag}${mapTag}${resTag}<span class="meta-run-seed">种子 ${run.seed} · 绝机 ${run.perfectUlts}/${run.ultCasts} · 符文 ${run.runes.length}</span></div>
                  <div class="meta-run-comp">${escapeHtml(synStr)} ｜ ${escapeHtml(heroStr || '无英雄')}</div>
                </div>
                <div class="meta-run-actions">
                  <button class="hud-btn primary mini-btn" type="button" data-watch-run="${escapeHtml(run.id)}">▶ 观看</button>
                  <button class="hud-btn mini-btn" type="button" data-copy-run-code="${escapeHtml(run.id)}">分享码</button>
                  ${
                    verified
                      ? `<span class="meta-verify-chip${verified.warn ? ' warn' : verified.ok ? '' : ' fail'}">${escapeHtml(verified.text)}</span>`
                      : `<button class="hud-btn mini-btn" type="button" data-verify-run="${escapeHtml(run.id)}">校验</button>`
                  }
                </div>
              </div>`;
            })
            .join('');

    const bestWaveDisplay =
      metaData.bestEndlessWave > 30
        ? `${metaData.bestWave} / 30 · 无尽 ${metaData.bestEndlessWave}`
        : `${metaData.bestWave} / 30`;

    const ladderStepsHtml = ALL_DIFFICULTY_IDS.map((dId) => {
      const d = DIFFICULTY_DEFS[dId];
      const unlocked = isDifficultyUnlocked(metaData, dId);
      const cleared = hasClearedDifficultyTier(metaData, dId);
      const unlockedOnlyViaOverride =
        unlocked &&
        metaData.unlockAllOverride &&
        d.unlockRequiresTier !== null &&
        !hasClearedDifficultyTier(metaData, d.unlockRequiresTier);
      const cls = cleared ? 'cleared' : unlocked ? 'unlocked' : 'locked';
      const stateLabel = cleared
        ? '已通关 ✓'
        : unlockedOnlyViaOverride
          ? '体验'
          : unlocked
            ? '已解锁'
            : `🔒 ${d.unlockShortHint}`;
      const tierEndless = metaData.bestEndlessByDifficulty?.[dId] ?? 0;
      const endlessSuffix = tierEndless > 30 ? ` · 无尽W${tierEndless}` : '';
      return `<span class="ladder-step ${cls}" title="${escapeHtml(d.unlockConditionDesc)} · ${escapeHtml(d.shortDesc)}${tierEndless > 30 ? ` · 无尽最高第 ${tierEndless} 波` : ''}"><b>${d.tierLabel}</b> · ${stateLabel}${endlessSuffix}</span>`;
    }).join('<span class="ladder-arrow">→</span>');
    const nextGoal = getNextAscensionGoal(metaData);
    const hasNaturalAllUnlocked = hasClearedDifficultyTier(metaData, 'ink_tribulation');
    const ladderGoalHtml = nextGoal
      ? `<span class="ladder-goal">下一层：${escapeHtml(nextGoal.conditionDesc)}</span>`
      : metaData.unlockAllOverride && !hasNaturalAllUnlocked
        ? '<span class="ladder-goal done">全图鉴体验中（全 3 层开放）</span>'
        : '<span class="ladder-goal done">全部 3 层飞升已解锁</span>';
    const ascensionLadderHtml = `<div class="ascension-ladder-bar"><span class="draft-map-label">飞升阶梯：</span>${ladderStepsHtml}${ladderGoalHtml}</div>`;

    const medalsHtml =
      metaData.clearedDifficulties.length > 0
        ? `<div class="meta-medals-bar"><span class="draft-map-label">通关勋章：</span>${metaData.clearedDifficulties
            .map((key) => {
              const [mId, dId] = key.split(':');
              if (!isValidMapId(mId) || !isValidDifficultyId(dId)) return '';
              return `<span class="meta-medal-chip diff-${dId}">${MAP_DEFS[mId].name.slice(0, 2)}·${DIFFICULTY_DEFS[dId].tierLabel} ✓</span>`;
            })
            .join('')}</div>`
        : '';

    const claimedEndlessSet = new Set(metaData.claimedEndlessMilestones ?? []);
    const claimedEndlessCount = ENDLESS_MILESTONES.filter((m) => claimedEndlessSet.has(m.id)).length;
    const showEndlessCard =
      metaData.victories > 0 || metaData.bestEndlessWave > 30 || claimedEndlessCount > 0;
    const endlessCardHtml = showEndlessCard
      ? (() => {
          const totalEndlessMilestoneShards = ENDLESS_MILESTONES.reduce((s, m) => s + m.shardReward, 0);
          const claimedEndlessShards = ENDLESS_MILESTONES.reduce(
            (s, m) => s + (claimedEndlessSet.has(m.id) ? m.shardReward : 0),
            0,
          );
          const w40MapCount = ALL_MAP_IDS.filter(
            (mId) => (metaData.bestEndlessByMap?.[mId] ?? 0) >= 40,
          ).length;
          const allMapsW40Done =
            unlockedAchSet.has('ach_all_maps_endless_40') || w40MapCount >= ALL_MAP_IDS.length;
          const allMapsW40Badge = allMapsW40Done
            ? '成就「五岭余潮」✓'
            : `成就「五岭余潮」${w40MapCount}/${ALL_MAP_IDS.length} 达W40`;
          const mapRecordChips = ALL_MAP_IDS.map((mId) => {
            const best = metaData.bestEndlessByMap?.[mId] ?? 0;
            const mapName = MAP_DEFS[mId].name;
            const reached = best > 30;
            const reachedW40 = best >= 40;
            return `<span class="meta-endless-map-chip${reachedW40 ? ' reached w40' : reached ? ' reached' : ''}" title="${escapeHtml(`${mapName}无尽最高纪录：${reached ? `第 ${best} 波${reachedW40 ? '（已达「五岭余潮」W40 门槛 ✓）' : `（距「五岭余潮」W40 还差 ${40 - best} 波）`}` : '尚未进入无尽余潮'}`)}">${escapeHtml(mapName.slice(0, 2))} · ${reached ? `W${best}${reachedW40 ? ' ✓' : ''}` : '未入'}</span>`;
          }).join('');
          const milestoneChips = ENDLESS_MILESTONES.map((m) => {
            const claimed = claimedEndlessSet.has(m.id);
            const tip = `${m.title}（W${m.targetWave}）：${m.desc} · 一次性奖励 +${m.shardReward} 墨晶${claimed ? '（已领取 ✓）' : ''}`;
            return `<span class="meta-endless-milestone-chip${claimed ? ' claimed' : ''}" title="${escapeHtml(tip)}">${claimed ? '✓ ' : ''}W${m.targetWave} ${escapeHtml(m.title)} +${m.shardReward}晶</span>`;
          }).join('');
          return `<div class="meta-endless-card" data-role="meta-endless-card">
            <div class="meta-daily-head">
              <span class="meta-endless-title">♾ 无尽余潮 · 分图纪录与阶段奖励</span>
              <span class="daily-reset-pill">里程碑 ${claimedEndlessCount} / ${ENDLESS_MILESTONES.length}（+${claimedEndlessShards}/${totalEndlessMilestoneShards} 墨晶）</span>
              <span class="daily-reset-pill${allMapsW40Done ? ' done' : ''}" data-role="endless-w40-badge">${escapeHtml(allMapsW40Badge)}</span>
            </div>
            <div class="meta-endless-row"><span class="draft-map-label">分图最高：</span>${mapRecordChips}</div>
            <div class="meta-endless-row"><span class="draft-map-label">阶段墨晶：</span>${milestoneChips}</div>
          </div>`;
        })()
      : '';

    return `
      <div class="meta-summary-grid">
        <div class="meta-stat-card"><span>最高波次</span><b>${bestWaveDisplay}</b></div>
        <div class="meta-stat-card"><span>通关 / 总局数</span><b>${metaData.victories} / ${metaData.totalRuns}</b></div>
        <div class="meta-stat-card"><span>已解锁英雄 / 墨晶</span><b>${state.unlockedHeroCount}/${ALL_HERO_IDS.length} · ${metaData.inkShards}晶</b></div>
        <div class="meta-stat-card"><span>图鉴点亮 / 成就</span><b>${summary.totalDiscovered}/${summary.totalItems} · 成就 ${summary.achievementsUnlocked}/${summary.achievementsTotal}</b></div>
      </div>
      ${ascensionLadderHtml}
      ${medalsHtml}
      ${endlessCardHtml}

      <div class="meta-weekly-card" data-role="meta-weekly-card">
        <div class="meta-daily-main">
          <div class="meta-daily-head">
            <span class="meta-weekly-title">每周特殊规则挑战 · ${escapeHtml(weekKey)}</span>
            <span class="daily-rule-chip seed">周种子 #${weeklyCfg.seed}</span>
            <span class="daily-rule-chip map">${weeklyMap.name} · ${weeklyCompactTerrain}</span>
            <span class="daily-reset-pill">距下周一换题 ${escapeHtml(weeklyCountdown)}</span>
          </div>
          <div class="meta-weekly-rules-row">${weeklyMutatorChipsHtml}</div>
          <div class="meta-daily-sub">${escapeHtml(weeklySummary)}</div>
          <div class="meta-daily-meta">${escapeHtml(weeklyMetaStats)}</div>
        </div>
        ${weeklyActionsHtml}
      </div>

      <div class="meta-daily-card" data-role="meta-daily-card">
        <div class="meta-daily-main">
          <div class="meta-daily-head">
            <span class="meta-daily-title">每日固定种子挑战 · ${escapeHtml(todayDailyDate)}</span>
            <span class="daily-rule-chip seed">种子 #${dailySeed}</span>
            <span class="daily-rule-chip map">${dailyMap.name} · ${dailyCompactTerrain}</span>
            <span class="daily-reset-pill">距明日换题 ${escapeHtml(resetCountdown)}</span>
          </div>
          <div class="meta-daily-sub">${escapeHtml(dailySummary)}</div>
          <div class="meta-daily-meta">${escapeHtml(dailyMetaStats)}</div>
          ${dailyHistoryHtml}
        </div>
        <button class="hud-btn primary" type="button" data-action="start-daily">
          ${runMode === 'daily' ? '重战今日挑战' : '开启今日挑战'}
        </button>
      </div>

      ${(() => {
        const doneSet = new Set(metaData.completedPuzzles);
        const doneCount = ALL_PUZZLE_IDS.filter((id) => doneSet.has(id)).length;
        const sealsHtml = ALL_PUZZLE_IDS.map((id) => {
          const def = PUZZLE_TRIAL_DEFS[id];
          const done = doneSet.has(id);
          return `<span class="meta-puzzle-seal${done ? ' cleared' : ''}" title="${escapeHtml(`#${def.index} ${def.title}（${def.tagLabel}）· ${done ? '已破阵' : `首通 +${def.rewardShards} 墨晶`}`)}">#${def.index} ${escapeHtml(def.title)}${done ? ' ✓' : ''}</span>`;
        }).join('');
        return `<div class="meta-puzzle-card" data-role="meta-puzzle-card">
          <div class="meta-daily-main">
            <div class="meta-daily-head">
              <span class="meta-puzzle-title">⚔ 残局演武 · 战术破阵印章（${doneCount} / ${ALL_PUZZLE_IDS.length}）</span>
              <span class="meta-puzzle-sub">${
                doneCount === ALL_PUZZLE_IDS.length
                  ? `🏆 全 ${ALL_PUZZLE_IDS.length} 关圆满破阵！`
                  : doneCount < 16
                    ? `成就「演武过半」${doneCount}/16 · 1–2 波精调残局，首通赠墨晶`
                    : '成就「演武过半」✓ · 1–2 波精调残局，首通赠墨晶并归档最佳复播'
              }</span>
            </div>
            <details class="meta-puzzle-seals-disclosure">
              <summary>展开全部 ${ALL_PUZZLE_IDS.length} 关破阵印章（已破 ${doneCount} / ${ALL_PUZZLE_IDS.length}）</summary>
              <div class="meta-puzzle-seals">${sealsHtml}</div>
            </details>
          </div>
          <button class="hud-btn primary" type="button" data-action="meta-open-puzzles">进入残局演武</button>
        </div>`;
      })()}

      <div class="meta-section-title">最近战绩与回放校验（最近 ${metaData.recentRuns.length} 局）</div>
      ${
        state.replayActionNotice
          ? `<div class="meta-unlock-feedback" data-role="records-replay-notice">${escapeHtml(state.replayActionNotice)}</div>`
          : ''
      }
      <div class="meta-run-list">${runsHtml}</div>
    `;
  }

  if (activeTab === 'unlocks') {
    const unlockedSet = new Set(metaData.unlockedMilestones);
    const hasPendingHeroSpotlight = metaData.pendingSpotlightHeroes.length > 0;
    const hasPendingRuneSpotlight = metaData.pendingSpotlightRunes.length > 0;
    const hasPendingSpotlight = hasPendingHeroSpotlight || hasPendingRuneSpotlight;
    const poolDiffers =
      runMode === 'standard' &&
      !state.isCustomMode &&
      !state.isPuzzleMode &&
      (state.activeHeroPoolCount !== state.unlockedHeroCount ||
        state.activeRunePoolCount !== state.unlockedRuneCount);

    const heroCodexAll = getHeroCodexEntries(metaData);
    const runeCodexAll = getRuneCodexEntries(metaData);
    const affordableHeroCount = heroCodexAll.filter((e) => !e.unlocked && e.canUnlockWithShards).length;
    const affordableRuneCount = runeCodexAll.filter((e) => !e.unlocked && e.canUnlockWithShards).length;

    const totalPct =
      summary.totalItems > 0 ? Math.round((summary.totalDiscovered / summary.totalItems) * 100) : 0;
    const remainingTotal = Math.max(0, summary.totalItems - summary.totalDiscovered);
    const overviewStripHtml = `
      <div class="codex-overview-strip" data-role="codex-overview-strip">
        <div class="codex-overview-top">
          <div class="codex-overview-title">
            <strong>全收集图鉴点亮：${summary.totalDiscovered} / ${summary.totalItems}（${totalPct}%）</strong>
            <span class="codex-overview-gap">${remainingTotal > 0 ? `还差 ${remainingTotal} 项待点亮 · 遭遇/使用 1 次即永久记录` : `✦ 全图鉴 ${summary.totalItems} 项已全部点亮！`}</span>
          </div>
          <div class="codex-overview-chips" data-role="codex-subtabs">
            <button class="codex-overview-chip${codexSubTab === 'heroes' ? ' active' : ''}" type="button" data-codex-subtab="heroes" aria-pressed="${codexSubTab === 'heroes' ? 'true' : 'false'}">英雄 ${summary.heroes.discovered}/${summary.heroes.total}${affordableHeroCount > 0 ? `<span class="codex-afford-dot">可解${affordableHeroCount}</span>` : ''}</button>
            <button class="codex-overview-chip${codexSubTab === 'runes' ? ' active' : ''}" type="button" data-codex-subtab="runes" aria-pressed="${codexSubTab === 'runes' ? 'true' : 'false'}">符文 ${summary.runes.discovered}/${summary.runes.total}${affordableRuneCount > 0 ? `<span class="codex-afford-dot">可解${affordableRuneCount}</span>` : ''}</button>
            <button class="codex-overview-chip${codexSubTab === 'enemies' ? ' active' : ''}" type="button" data-codex-subtab="enemies" aria-pressed="${codexSubTab === 'enemies' ? 'true' : 'false'}">山魅 ${summary.enemies.discovered}/${summary.enemies.total}</button>
            <button class="codex-overview-chip${codexSubTab === 'pacts' ? ' active' : ''}" type="button" data-codex-subtab="pacts" aria-pressed="${codexSubTab === 'pacts' ? 'true' : 'false'}">奇策 ${summary.pacts.discovered}/${summary.pacts.total}</button>
            <button class="codex-overview-chip${codexSubTab === 'maps' ? ' active' : ''}" type="button" data-codex-subtab="maps" aria-pressed="${codexSubTab === 'maps' ? 'true' : 'false'}">山道 ${summary.maps.discovered}/${summary.maps.total}</button>
            <button class="codex-overview-chip ach${codexSubTab === 'achievements' ? ' active' : ''}" type="button" data-codex-subtab="achievements" aria-pressed="${codexSubTab === 'achievements' ? 'true' : 'false'}">🏆 成就 ${summary.achievementsUnlocked}/${summary.achievementsTotal}</button>
            <button class="codex-overview-chip${codexSubTab === 'milestones' ? ' active' : ''}" type="button" data-codex-subtab="milestones" aria-pressed="${codexSubTab === 'milestones' ? 'true' : 'false'}">里程碑 ${unlockedSet.size}/${META_MILESTONES.length}</button>
          </div>
        </div>
        <div class="codex-prog-track overview-track"><div class="codex-prog-fill" style="width:${totalPct}%"></div></div>
      </div>
    `;

    const rawQuery = state.searchQuery ?? '';
    const hasQuery = rawQuery.trim().length > 0;
    const renderSearchBox = (
      subtab: CodexSubTab,
      placeholder: string,
      matchCount: number,
      totalCount: number,
      isFiltered: boolean,
    ): string => {
      const countText = isFiltered || hasQuery ? `显示 ${matchCount}/${totalCount}` : `共 ${totalCount} 项`;
      return `<div class="codex-search-wrap">
        <input class="codex-search-input" type="search" data-codex-search="${subtab}" value="${escapeHtml(rawQuery)}" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(placeholder)}" autocomplete="off" />
        <button class="codex-search-clear${hasQuery ? '' : ' hidden'}" type="button" data-action="clear-codex-search" aria-label="清空搜索" title="清空搜索 [Esc]">×</button>
        <span class="codex-search-count" data-role="codex-search-count">${countText}</span>
      </div>`;
    };

    let sectionHtml = '';
    if (codexSubTab === 'heroes') {
      const heroFilter: HeroCodexFilter = state.heroFilter ?? 'all';
      const totalCount = heroCodexAll.length;
      const undiscCount = heroCodexAll.filter((e) => !e.discovered).length;
      const lockedCount = heroCodexAll.filter((e) => !e.unlocked).length;
      const heroPills: Array<{ id: HeroCodexFilter; label: string; highlight?: boolean }> = [
        { id: 'all', label: `全部 (${totalCount})` },
      ];
      if (affordableHeroCount > 0) {
        heroPills.push({ id: 'affordable', label: `✦ 可解锁 (${affordableHeroCount})`, highlight: true });
      }
      heroPills.push(
        { id: 'undiscovered', label: `未点亮 (${undiscCount})` },
        { id: 'locked', label: `未解锁 (${lockedCount})` },
        { id: '焰', label: '焰' },
        { id: '霜', label: '霜' },
        { id: '锋', label: '锋' },
        { id: '盾', label: '盾' },
        { id: '星', label: '星' },
        { id: '影', label: '影' },
        { id: 'highland', label: '宜高台' },
        { id: 'choke', label: '宜隘口' },
        { id: 'spring', label: '宜泉眼' },
      );
      const filterBarHtml = `<div class="rune-filter-bar" data-role="hero-filter-bar">${heroPills
        .map(
          (p) =>
            `<button class="rune-filter-pill${p.highlight ? ' affordable' : ''}${heroFilter === p.id ? ' active' : ''}" type="button" data-hero-filter="${p.id}" aria-pressed="${heroFilter === p.id ? 'true' : 'false'}">${p.label}</button>`,
        )
        .join('')}</div>`;
      const { resultsHtml, matchCount } = renderHeroCodexResults(state);
      const searchHtml = renderSearchBox(
        'heroes',
        '搜英雄/羁绊/地形/技能（如 反隐、灼烧）…',
        matchCount,
        totalCount,
        heroFilter !== 'all',
      );
      sectionHtml = `<div class="codex-toolbar">${searchHtml}${filterBarHtml}</div><div data-role="codex-results">${resultsHtml}</div>`;
    } else if (codexSubTab === 'runes') {
      const totalCount = runeCodexAll.length;
      const unlockedCount = runeCodexAll.filter((e) => e.unlocked).length;
      const lockedCount = totalCount - unlockedCount;
      const undiscoveredCount = runeCodexAll.filter((e) => !e.discovered).length;
      const catCount = (cat: RuneCategory): number =>
        runeCodexAll.filter((e) => RUNE_DEFS[e.id].category === cat).length;
      const rarCount = (rar: RuneRarity): number =>
        runeCodexAll.filter((e) => RUNE_DEFS[e.id].rarity === rar).length;
      const filterPills: Array<{ id: RuneCodexFilter; label: string; highlight?: boolean }> = [
        { id: 'all', label: `全部 (${totalCount})` },
      ];
      if (affordableRuneCount > 0) {
        filterPills.push({ id: 'affordable', label: `✦ 可解锁 (${affordableRuneCount})`, highlight: true });
      }
      filterPills.push(
        { id: 'undiscovered', label: `未点亮 (${undiscoveredCount})` },
        { id: 'locked', label: `未解锁 (${lockedCount})` },
        { id: 'unlocked', label: `已解锁 (${unlockedCount})` },
        { id: 'mechanic', label: `机制 (${catCount('mechanic')})` },
        { id: 'stat', label: `数值 (${catCount('stat')})` },
        { id: 'synergy', label: `羁绊 (${catCount('synergy')})` },
        { id: 'economy', label: `经济 (${catCount('economy')})` },
        { id: 'epic', label: `玄品 (${rarCount('epic')})` },
        { id: 'rare', label: `灵品 (${rarCount('rare')})` },
        { id: 'common', label: `凡品 (${rarCount('common')})` },
      );
      const filterBarHtml = `<div class="rune-filter-bar" data-role="rune-filter-bar">${filterPills
        .map(
          (p) =>
            `<button class="rune-filter-pill${p.highlight ? ' affordable' : ''}${state.runeFilter === p.id ? ' active' : ''}" type="button" data-rune-filter="${p.id}" aria-pressed="${state.runeFilter === p.id ? 'true' : 'false'}">${p.label}</button>`,
        )
        .join('')}</div>`;
      const { resultsHtml, matchCount } = renderRuneCodexResults(state);
      const searchHtml = renderSearchBox(
        'runes',
        '搜符文/词条（支持 焰/霜/破盾/隐身/回能）…',
        matchCount,
        totalCount,
        state.runeFilter !== 'all',
      );
      sectionHtml = `<div class="codex-toolbar">${searchHtml}${filterBarHtml}</div><div data-role="codex-results">${resultsHtml}</div>`;
    } else if (codexSubTab === 'enemies') {
      const enemyFilter: EnemyCodexFilter = state.enemyFilter ?? 'all';
      const enemyEntries = getEnemyCodexEntries(metaData);
      const totalCount = enemyEntries.length;
      const bossCount = enemyEntries.filter((e) => e.isBoss).length;
      const regCount = totalCount - bossCount;
      const undiscCount = enemyEntries.filter((e) => !e.discovered).length;
      const enemyPills: ReadonlyArray<{ id: EnemyCodexFilter; label: string }> = [
        { id: 'all', label: `全部 (${totalCount})` },
        { id: 'boss', label: `首领 (${bossCount})` },
        { id: 'regular', label: `常规 (${regCount})` },
        { id: 'undiscovered', label: `未遭遇 (${undiscCount})` },
        { id: 'flying', label: '✈ 飞行' },
        { id: 'stealth', label: '◐ 潜行' },
        { id: 'shield', label: '⛨ 墨盾' },
      ];
      const filterBarHtml = `<div class="rune-filter-bar" data-role="enemy-filter-bar">${enemyPills
        .map(
          (p) =>
            `<button class="rune-filter-pill${enemyFilter === p.id ? ' active' : ''}" type="button" data-enemy-filter="${p.id}" aria-pressed="${enemyFilter === p.id ? 'true' : 'false'}">${p.label}</button>`,
        )
        .join('')}</div>`;
      const { resultsHtml, matchCount } = renderEnemyCodexResults(state);
      const searchHtml = renderSearchBox(
        'enemies',
        '搜已遭遇山魅/机制/对策（未遭遇防剧透）…',
        matchCount,
        totalCount,
        enemyFilter !== 'all',
      );
      sectionHtml = `<div class="codex-toolbar">${searchHtml}${filterBarHtml}</div><div data-role="codex-results">${resultsHtml}</div>`;
    } else if (codexSubTab === 'pacts') {
      const pactEntries = getPactCodexEntries(metaData);
      const pactDisc = pactEntries.filter((p) => p.discovered).length;
      const pactUndisc = pactEntries.length - pactDisc;
      const endlessPct =
        metaData.victories === 0
          ? Math.min(85, Math.round((Math.min(30, metaData.bestWave) / 35) * 100))
          : Math.min(95, Math.round((Math.max(30, Math.min(35, metaData.bestEndlessWave)) / 35) * 95));
      const firstUndiscHint = pactEntries.find((p) => !p.discovered)?.discoverHint ?? '';
      const pactLegendHtml =
        pactUndisc > 0
          ? `<div class="codex-legend-note pact-legend-box">
              <div>✦ 点亮条件：无尽第 35/40/45+ 波首领战后三选一选用 1 次 · 当前进度：${escapeHtml(firstUndiscHint)}</div>
              <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${endlessPct}%"></div></div>
            </div>`
          : '';

      const renderPactCard = (entry: (typeof pactEntries)[number]): string => {
        const { def, meta, discovered } = entry;
        if (!discovered) {
          return `<div class="pact-codex-card color-${def.color} undiscovered slim" data-codex-pact="${entry.id}" data-discovered="0">
            <div class="codex-head">
              <strong class="enemy-unknown-name">无尽奇策 · ？？？</strong>
              <span class="codex-badge undisc">未点亮</span>
            </div>
            <div class="codex-sub">无尽 W35+ 首领战后三选一解锁记录</div>
          </div>`;
        }
        return `<div class="pact-codex-card color-${def.color} discovered" data-codex-pact="${entry.id}" data-discovered="1">
          <div class="codex-head">
            <strong>${escapeHtml(def.name)}</strong>
            <span class="codex-badge discovered">★ 已点亮</span>
          </div>
          <div class="pact-codex-headline">${escapeHtml(def.headline)}</div>
          <div class="codex-sub">${escapeHtml(def.subline)}</div>
          <div class="enemy-counter-box"><b>适用时机：</b>${escapeHtml(meta.bestFor)}</div>
        </div>`;
      };

      sectionHtml = `
        <div class="meta-section-title">无尽奇策图鉴（已点亮 ${pactDisc} / ${pactEntries.length} · 仅在通关第 30 波后的无尽首领战后三选一出现）</div>
        ${pactLegendHtml}
        <div class="pact-codex-grid" data-role="pact-codex-grid">${pactEntries.map(renderPactCard).join('')}</div>
      `;
    } else if (codexSubTab === 'maps') {
      const mapEntries = getMapCodexEntries(metaData);
      const clearedMapCount = mapEntries.filter((e) => e.cleared).length;
      const w40MapCount = mapEntries.filter((e) => e.bestEndlessWave >= 40).length;
      const unlockedAchSet = new Set(metaData.unlockedAchievements);
      const allMapsW40Done =
        unlockedAchSet.has('ach_all_maps_endless_40') || w40MapCount >= mapEntries.length;
      const renderMapCard = (entry: (typeof mapEntries)[number]): string => {
        const { def, meta, cleared, clearedTiers, bestEndlessWave } = entry;
        const ley = def.ascensionLeyline;
        const tierBadges = ALL_DIFFICULTY_IDS.map((dId) => {
          const d = DIFFICULTY_DEFS[dId];
          const done = clearedTiers.includes(dId);
          return `<span class="enemy-stat-pill ${done ? 'tier-cleared' : 'tier-todo'}">${escapeHtml(d.tierLabel)}${done ? ' ✓' : ''}</span>`;
        }).join('');
        const endlessW40 = bestEndlessWave >= 40;
        const endlessPill =
          bestEndlessWave > 30
            ? `<span class="enemy-stat-pill ${endlessW40 ? 'tier-cleared w40' : 'tier-cleared'}">无尽最高 W${bestEndlessWave}${endlessW40 ? ' ✓' : ''}</span>`
            : '';
        const mapHonorsHtml =
          entry.id === 'mirror_crossing'
            ? `<div class="codex-sub">专属成就：双渡映月${unlockedAchSet.has('ach_mirror_crossing_clear') ? ' ✓' : ''} · 镜湖破绝（3层·绝境）${unlockedAchSet.has('ach_mirror_crossing_abyss') ? ' ✓' : ''} · 双渡余潮（无尽W40）${unlockedAchSet.has('ach_mirror_crossing_endless_40') ? ' ✓' : ''} · 五岭余潮（全5图无尽W40 ${w40MapCount}/${mapEntries.length}${allMapsW40Done ? ' ✓' : ''}）</div>`
            : '';
        return `<div class="pact-codex-card color-${ley.color} ${cleared ? 'discovered' : 'undiscovered'}" data-codex-map="${entry.id}" data-cleared="${cleared ? '1' : '0'}">
          <div class="codex-head">
            <strong>${escapeHtml(def.name)}</strong>
            <span class="codex-badge ${cleared ? 'discovered' : 'undisc'}">${cleared ? '★ 已通关' : '待征服'}</span>
          </div>
          <div class="pact-codex-headline">${escapeHtml(def.tagline)} · ${escapeHtml(meta.layoutStyle)}</div>
          <div class="enemy-stat-row">${tierBadges}${endlessPill}</div>
          <div class="enemy-mech-text">${escapeHtml(meta.terrainFeature)}</div>
          <div class="map-leyline-callout color-${ley.color}"><b>飞升地脉·${escapeHtml(ley.name)}：</b>${escapeHtml(ley.shortTag)}</div>
          ${mapHonorsHtml}
          <div class="enemy-counter-box"><b>推荐打法：</b>${escapeHtml(meta.recommendedPlaystyle)}</div>
        </div>`;
      };
      sectionHtml = `
        <div class="meta-section-title">山道地脉图鉴（已通关 ${clearedMapCount} / ${mapEntries.length} 张山道 · 全通寻常 / 墨劫 / 绝境分获「山河踏遍 / 五岭渡劫 / 五岳绝顶」· 全图无尽 W40 获「五岭余潮」${w40MapCount}/${mapEntries.length}${allMapsW40Done ? ' ✓' : ''}）</div>
        <div class="pact-codex-grid" data-role="map-codex-grid">${mapEntries.map(renderMapCard).join('')}</div>
      `;
    } else if (codexSubTab === 'achievements') {
      const achEntries = getAchievementCodexEntries(metaData);
      const totalShards = ACHIEVEMENTS.reduce((acc, a) => acc + a.shardReward, 0);
      const earnedShards = achEntries
        .filter((e) => e.unlocked)
        .reduce((acc, e) => acc + e.def.shardReward, 0);
      const unlockedCount = achEntries.filter((e) => e.unlocked).length;
      const lockedCount = achEntries.length - unlockedCount;
      const nearCount = achEntries.filter((e) => !e.unlocked && e.progressRatio >= 0.7).length;

      const catCountLabel = (cat: AchievementCategory): string => {
        const list = achEntries.filter((e) => e.def.category === cat);
        const done = list.filter((e) => e.unlocked).length;
        return `${ACHIEVEMENT_CATEGORY_LABELS[cat]} (${done}/${list.length})`;
      };
      const filterPills: Array<{ id: AchievementFilter; label: string; highlight?: boolean }> = [
        { id: 'all', label: `全部 (${achEntries.length})` },
      ];
      if (nearCount > 0) {
        filterPills.push({ id: 'near', label: `✦ 即将达成 (${nearCount})`, highlight: true });
      }
      filterPills.push(
        { id: 'locked', label: `待达成 (${lockedCount})` },
        { id: 'unlocked', label: `已达成 (${unlockedCount})` },
        { id: 'campaign', label: catCountLabel('campaign') },
        { id: 'collection', label: catCountLabel('collection') },
        { id: 'mastery', label: catCountLabel('mastery') },
        { id: 'endless', label: catCountLabel('endless') },
      );
      const filterBarHtml = `<div class="rune-filter-bar" data-role="ach-filter-bar">${filterPills
        .map(
          (p) =>
            `<button class="rune-filter-pill${p.highlight ? ' affordable' : ''}${achFilter === p.id ? ' active' : ''}" type="button" data-ach-filter="${p.id}" aria-pressed="${achFilter === p.id ? 'true' : 'false'}">${p.label}</button>`,
        )
        .join('')}</div>`;
      const { resultsHtml, matchCount } = renderAchievementCodexResults(state);
      const searchHtml = renderSearchBox(
        'achievements',
        '搜成就名称/条件（如 五岭、每日、演武、绝机）…',
        matchCount,
        achEntries.length,
        achFilter !== 'all',
      );
      sectionHtml = `
        <div class="ach-summary-bar" data-role="ach-summary-bar">
          <span><b>成就殿堂：已达成 ${unlockedCount} / ${achEntries.length} 项</b>（待达成按进度优先排列）</span>
          <span class="meta-shards-pill">已领成就墨晶 ${earnedShards} / ${totalShards}</span>
        </div>
        <div class="codex-toolbar">${searchHtml}${filterBarHtml}</div>
        <div data-role="codex-results">${resultsHtml}</div>
      `;
    } else {
      const itemsHtml = META_MILESTONES.map((m) => {
        const done = unlockedSet.has(m.id);
        const heroChips = m.rewardHeroes
          .map((id) => {
            const h = HERO_DEFS[id];
            return `<span class="unlock-chip hero">英雄·${h.name} (${h.tags.join('/')})</span>`;
          })
          .join('');
        const runeChips = m.rewardRunes
          .map((id) => `<span class="unlock-chip rune">符文·${RUNE_DEFS[id].name}</span>`)
          .join('');
        return `<div class="milestone-row${done ? ' done' : ''}">
          <div class="milestone-head">
            <strong>${m.title}</strong>
            <span class="milestone-cond">${m.conditionDesc}</span>
            <span class="milestone-state${done ? ' done' : ''}">${done ? '已解锁 ✓' : '待达成'}</span>
          </div>
          <div class="milestone-rewards">${heroChips}${runeChips}</div>
        </div>`;
      }).join('');
      sectionHtml = `<div class="milestone-list">${itemsHtml}</div>`;
    }

    const restartCtaLabel =
      hasPendingHeroSpotlight && hasPendingRuneSpotlight
        ? '携新解锁重开一局'
        : hasPendingHeroSpotlight
          ? '携新英雄重开一局'
          : hasPendingRuneSpotlight
            ? '携新符文重开一局'
            : '按新卡池重开';
    const feedbackHtml = state.unlockFeedback
      ? `<div class="meta-unlock-feedback" data-role="meta-unlock-feedback">${escapeHtml(state.unlockFeedback)}</div>`
      : '';
    const isUnlockSubtab = codexSubTab === 'heroes' || codexSubTab === 'runes';

    return `
      <div class="meta-unlock-bar${isUnlockSubtab ? '' : ' compact'}">
        <div class="meta-unlock-info">
          <div class="meta-unlock-title-row">
            <b>${
              isUnlockSubtab
                ? `英雄与符文局外解锁（已解锁 ${state.unlockedHeroCount}/${ALL_HERO_IDS.length} 英雄 · ${state.unlockedRuneCount}/${ALL_RUNE_IDS.length} 符文）`
                : `局外卡池 ${state.unlockedHeroCount}/${ALL_HERO_IDS.length} 将 · ${state.unlockedRuneCount}/${ALL_RUNE_IDS.length} 符`
            }</b>
            <span class="meta-shards-pill" data-role="meta-shards-balance">墨晶余额：${metaData.inkShards}</span>
          </div>
          ${
            isUnlockSubtab
              ? `<div class="meta-daily-sub">${
                  state.isPuzzleMode
                    ? '当前为残局演武预设阵容；局外解锁的新英雄与符文将在返回标准模式后生效'
                    : state.isCustomMode
                      ? `当前为沙盒奇局公平池（${ALL_HERO_IDS.length}/${ALL_HERO_IDS.length} 英雄 · ${ALL_RUNE_IDS.length}/${ALL_RUNE_IDS.length} 符文）；局外解锁仅作用于标准模式`
                      : `本局卡池：${state.activeHeroPoolCount}/${ALL_HERO_IDS.length} 英雄 · ${state.activeRunePoolCount}/${ALL_RUNE_IDS.length} 符文；解锁新英雄或符文后重开一局即可亮相`
                }</div>`
              : ''
          }
        </div>
        <div class="choice-actions-inline meta-unlock-actions">
          ${poolDiffers || hasPendingSpotlight ? `<button class="hud-btn primary mini-btn" type="button" data-action="apply-pool-restart">${restartCtaLabel}</button>` : ''}
          <button class="hud-btn mini-btn${metaData.unlockAllOverride ? ' primary' : ''}" type="button" data-action="toggle-unlock-all">
            全图鉴体验：${metaData.unlockAllOverride ? '已开启' : '未开启'}
          </button>
        </div>
      </div>
      ${overviewStripHtml}
      ${feedbackHtml}
      ${sectionHtml}
    `;
  }

  // Tab 3: replay theater, compact RL2 share codes & .runeline file export/import
  const v = state.replayVerifyResult;
  const rulesTag = v && v.ok && v.isStandardRules === false ? '（调试配置回放）' : '';
  const waveText =
    v && v.totalWaves > 0
      ? v.endlessMode
        ? `无尽第 ${v.wave} 波`
        : `第 ${v.wave}/${v.totalWaves} 波`
      : '';
  const phaseText =
    v && v.ok ? (v.endlessMode ? '无尽余潮' : v.victory ? '通关胜利' : v.phase) : '';
  const versionWarnText = v?.balanceMismatch && v.balanceNotice ? v.balanceNotice : '';
  const isVersionHashDivergence = Boolean(
    v && !v.ok && versionWarnText && v.hashMatched === false && v.totalWaves > 0 && v.stateHash.length > 0,
  );
  const resultHtml = v
    ? v.ok
      ? versionWarnText && v.hashMatched === true
        ? `<div class="verify-box ok" data-role="replay-verify-box">✓ 兼容验真一致（平衡 v${v.balanceVersion ?? '?'}）${rulesTag}！阶段：${phaseText} · ${waveText} · 剩余阵眼 ${v.baseHp} · 哈希 <code>${escapeHtml(v.stateHash)}</code></div>`
        : versionWarnText
          ? `<div class="verify-box warn" data-role="replay-verify-box">⚠ ${escapeHtml(versionWarnText)} · 当前重放阶段：${phaseText} · ${waveText} · 剩余阵眼 ${v.baseHp} · 哈希 <code>${escapeHtml(v.stateHash)}</code></div>`
          : `<div class="verify-box ok" data-role="replay-verify-box">✓ 比特级确定性重放一致${rulesTag}！阶段：${phaseText} · ${waveText} · 剩余阵眼 ${v.baseHp} · 哈希 <code>${escapeHtml(v.stateHash)}</code></div>`
      : isVersionHashDivergence
        ? `<div class="verify-box warn" data-role="replay-verify-box">⚠ ${escapeHtml(versionWarnText)} · 当前版本重演至 ${waveText}（剩余阵眼 ${v.baseHp}），非程序故障，仍可点击「▶ 立即观看回放」观战。</div>`
        : `<div class="verify-box fail" data-role="replay-verify-box">✗ 校验失败：${escapeHtml(v.error ?? '哈希不一致或数据损坏')}</div>`
    : '<div class="verify-box idle" data-role="replay-verify-box">粘贴以 <code>RL2-</code>（或旧版 <code>RL1-</code> / JSON）开头的紧凑分享码，点击「▶ 立即观看回放」即可原帧重演；也支持直接导入 <code>.runeline</code> 回放文件或<strong>内嵌分享码的宣纸战绩图 PNG</strong>。</div>';
  const noticeHtml = state.replayActionNotice
    ? `<div class="meta-unlock-feedback" data-role="replay-action-notice">${escapeHtml(state.replayActionNotice)}</div>`
    : '';

  return `
    <div class="meta-section-title">确定性回放观战与分享码（60Hz 原帧重演 · 支持 RL2 分享码 / .runeline 文件 / 战绩图 PNG）</div>
    ${noticeHtml}
    <textarea class="replay-textarea" data-role="replay-input" placeholder='粘贴 RL2-... 紧凑分享码（或旧版 RL1-... / JSON），或点击下方「导入文件 / 战绩图 PNG」'></textarea>
    <div class="replay-actions">
      <button class="hud-btn primary" type="button" data-action="watch-replay-input">▶ 立即观看回放</button>
      <button class="hud-btn" type="button" data-action="run-replay-verify">校验哈希</button>
      <button class="hud-btn" type="button" data-action="load-current-share-code">生成当前局分享码</button>
      <button class="hud-btn" type="button" data-action="copy-replay-input">一键复制</button>
      <button class="hud-btn" type="button" data-action="export-replay-file" title="将当前局或文本框中的回放导出为 .runeline 文件（适合超长无尽局分享）">导出 .runeline</button>
      <button class="hud-btn" type="button" data-action="import-replay-file" title="从本地导入 .runeline / .json 回放文件，或直接导入带内嵌分享码的宣纸战绩图 .png">导入文件 / PNG</button>
    </div>
    ${resultHtml}
  `;
}
