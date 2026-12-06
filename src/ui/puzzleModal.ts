import {
  ALL_PUZZLE_IDS,
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  PUZZLE_TRIAL_DEFS,
  RUNE_DEFS,
  TICK_RATE,
  WEEKLY_MUTATOR_DEFS,
  type PuzzleTrialId,
} from '../sim';
import type { PuzzleBestRecord } from '../meta/storage';
import { escapeHtml, expandCodexSearchGroups, matchesCodexSearch } from './metaModal';

export type PuzzleGalleryFilter =
  | 'all'
  | 'todo'
  | 'cleared'
  | 'normal'
  | 'ink_tribulation'
  | 'abyss_seal'
  | 'mutators'
  | 'mirror';

const VALID_PUZZLE_FILTERS: ReadonlySet<string> = new Set<PuzzleGalleryFilter>([
  'all',
  'todo',
  'cleared',
  'normal',
  'ink_tribulation',
  'abyss_seal',
  'mutators',
  'mirror',
]);

export function isValidPuzzleGalleryFilter(value: unknown): value is PuzzleGalleryFilter {
  return typeof value === 'string' && VALID_PUZZLE_FILTERS.has(value);
}

export interface PuzzleModalViewState {
  readonly open: boolean;
  readonly activePuzzleId: PuzzleTrialId | null;
  readonly completedPuzzles: readonly PuzzleTrialId[];
  readonly puzzleRecords: Readonly<Partial<Record<PuzzleTrialId, PuzzleBestRecord>>>;
  readonly inkShards: number;
  readonly statusNotice?: string;
  readonly filter?: PuzzleGalleryFilter;
  readonly searchQuery?: string;
}

function matchesPuzzleFilter(
  id: PuzzleTrialId,
  filter: PuzzleGalleryFilter,
  completedSet: ReadonlySet<PuzzleTrialId>,
): boolean {
  const def = PUZZLE_TRIAL_DEFS[id];
  switch (filter) {
    case 'all':
      return true;
    case 'todo':
      return !completedSet.has(id);
    case 'cleared':
      return completedSet.has(id);
    case 'normal':
    case 'ink_tribulation':
    case 'abyss_seal':
      return def.difficulty === filter;
    case 'mutators':
      return (def.weeklyMutators?.length ?? 0) > 0;
    case 'mirror':
      return def.mapId === 'mirror_crossing';
  }
}

function matchesPuzzleSearch(
  id: PuzzleTrialId,
  groups: readonly (readonly string[])[],
): boolean {
  if (groups.length === 0) return true;
  const def = PUZZLE_TRIAL_DEFS[id];
  const mapName = MAP_DEFS[def.mapId].name;
  const diffLabel = DIFFICULTY_DEFS[def.difficulty].tierLabel;
  const heroNames = def.placements.map((p) => HERO_DEFS[p.heroId].name).join(' ');
  const runeNames = def.starterRunes.map((rid) => RUNE_DEFS[rid].name).join(' ');
  const mutNames = (def.weeklyMutators ?? [])
    .map((mid) => `${WEEKLY_MUTATOR_DEFS[mid].name} ${WEEKLY_MUTATOR_DEFS[mid].shortTag}`)
    .join(' ');
  const hay = `#${def.index} ${def.index} ${def.title} ${def.tagLabel} ${def.subtitle} ${mapName} ${diffLabel} ${heroNames} ${runeNames} ${mutNames}`;
  return matchesCodexSearch(hay, groups);
}

/**
 * Pure inner grid renderer shared with `HudController` for focus- & IME-safe search filtering
 * without replacing the `<input data-puzzle-search>` element.
 */
export function renderPuzzleModalResults(state: PuzzleModalViewState): {
  readonly resultsHtml: string;
  readonly matchCount: number;
  readonly totalCount: number;
} {
  const completedSet = new Set<PuzzleTrialId>(state.completedPuzzles);
  const totalCount = ALL_PUZZLE_IDS.length;
  const activeFilter: PuzzleGalleryFilter = state.filter ?? 'all';
  const queryGroups = expandCodexSearchGroups(state.searchQuery ?? '');
  const visibleIds = ALL_PUZZLE_IDS.filter(
    (id) => matchesPuzzleFilter(id, activeFilter, completedSet) && matchesPuzzleSearch(id, queryGroups),
  );

  const cardsHtml =
    visibleIds.length === 0
      ? `<div class="meta-empty puzzle-empty-state">当前筛选下暂无残局 · <button class="hud-btn mini-btn" type="button" data-action="reset-puzzle-filters" data-puzzle-filter="all">查看全部 ${totalCount} 关</button></div>`
      : visibleIds
          .map((id) => {
            const def = PUZZLE_TRIAL_DEFS[id];
            const done = completedSet.has(id);
            const active = state.activePuzzleId === id;
            const best = Object.prototype.hasOwnProperty.call(state.puzzleRecords, id)
              ? state.puzzleRecords[id]
              : undefined;
            const mapName = MAP_DEFS[def.mapId].name;
            const diffLabel = DIFFICULTY_DEFS[def.difficulty].tierLabel;
            const heroChips = def.placements
              .map((p) => {
                const hero = HERO_DEFS[p.heroId];
                const starText = (p.star ?? 1) > 1 ? `${p.star}★` : '';
                return `<span class="puzzle-mini-chip color-${hero.color}">${escapeHtml(hero.name)}${starText}</span>`;
              })
              .join('');
            const runeChips = def.starterRunes
              .map((rid) => `<span class="puzzle-mini-chip rune">${escapeHtml(RUNE_DEFS[rid].name)}</span>`)
              .join('');
            const mutatorChips = (def.weeklyMutators ?? [])
              .map((mid) => {
                const m = WEEKLY_MUTATOR_DEFS[mid];
                return `<span class="puzzle-mini-chip color-${m.color}" title="${escapeHtml(`${m.name}：${m.desc}\n对策：${m.counterHint}`)}">✦ ${escapeHtml(m.name)}</span>`;
              })
              .join('');

            const statusBadge = done
              ? '<span class="puzzle-seal-badge cleared">✓ 已破阵</span>'
              : `<span class="puzzle-seal-badge reward">首通 +${def.rewardShards} 墨晶</span>`;
            const btnLabel = active ? '↻ 重开本关' : done ? '↻ 重演本关' : '▶ 开始演武';
            const btnCls = active || !done ? 'hud-btn primary mini-btn' : 'hud-btn mini-btn';

            const bestStripHtml = best
              ? `<div class="puzzle-best-row" data-puzzle-best="${def.id}">
          <span class="puzzle-best-stats">最佳：阵眼 <b>${best.baseHp}/${best.maxBaseHp}</b> · 绝机 <b>${best.perfectUlts}</b> · <b>${(best.totalTicks / TICK_RATE).toFixed(1)}s</b></span>
          <span class="puzzle-best-actions">
            <button class="hud-btn mini-btn" type="button" data-puzzle-watch="${def.id}" title="在回放剧场原帧复播本关最佳通关">▶ 复播</button>
            <button class="hud-btn mini-btn" type="button" data-puzzle-copy="${def.id}" title="复制本关最佳破阵紧凑 RL2 分享码">📋 分享码</button>
          </span>
        </div>`
              : '';

            return `<article class="puzzle-card${done ? ' cleared' : ''}${active ? ' active' : ''}" data-puzzle-card="${def.id}">
      <div class="puzzle-card-head">
        <div class="puzzle-card-title-wrap">
          <span class="puzzle-index-seal">#${def.index}</span>
          <strong class="puzzle-card-title">${escapeHtml(def.title)}</strong>
          <span class="puzzle-tag-chip">${escapeHtml(def.tagLabel)}</span>
        </div>
        ${statusBadge}
      </div>
      <div class="puzzle-card-sub">${escapeHtml(def.subtitle)}</div>
      <div class="puzzle-card-meta">
        <span class="puzzle-meta-chip">${escapeHtml(mapName)}</span>
        <span class="puzzle-meta-chip tier-${def.difficulty}">${escapeHtml(diffLabel)}</span>
        <span class="puzzle-meta-chip">${def.waves.length} 波 · ${def.baseHp} 命</span>
        ${mutatorChips}
      </div>
      <div class="puzzle-card-roster">${heroChips}${runeChips}</div>
      <div class="puzzle-card-objective"><b>目标：</b>${escapeHtml(def.objectiveText)}</div>
      ${bestStripHtml}
      <div class="puzzle-card-foot">
        <details class="puzzle-hint-disclosure">
          <summary>💡 查看破阵提示</summary>
          <div class="puzzle-hint-body">${escapeHtml(def.tacticalHint)}</div>
        </details>
        <button class="${btnCls}" type="button" data-puzzle-start="${def.id}">${btnLabel}</button>
      </div>
    </article>`;
          })
          .join('');

  return {
    resultsHtml: `<div class="puzzle-grid">${cardsHtml}</div>`,
    matchCount: visibleIds.length,
    totalCount,
  };
}

export function renderPuzzleModalBody(state: PuzzleModalViewState): string {
  const completedSet = new Set<PuzzleTrialId>(state.completedPuzzles);
  const completedCount = ALL_PUZZLE_IDS.filter((id) => completedSet.has(id)).length;
  const totalCount = ALL_PUZZLE_IDS.length;
  const activeFilter: PuzzleGalleryFilter = state.filter ?? 'all';
  const rawQuery = state.searchQuery ?? '';
  const hasQuery = rawQuery.trim().length > 0;

  let earnedShards = 0;
  let remainingShards = 0;
  let nextUnclearedId: PuzzleTrialId | null = null;
  let normalCount = 0;
  let inkCount = 0;
  let abyssCount = 0;
  let mutatorCount = 0;
  let mirrorCount = 0;
  for (let i = 0; i < ALL_PUZZLE_IDS.length; i++) {
    const id = ALL_PUZZLE_IDS[i]!;
    const def = PUZZLE_TRIAL_DEFS[id];
    if (completedSet.has(id)) {
      earnedShards += def.rewardShards;
    } else {
      remainingShards += def.rewardShards;
      if (nextUnclearedId === null) {
        nextUnclearedId = id;
      }
    }
    if (def.difficulty === 'normal') normalCount += 1;
    else if (def.difficulty === 'ink_tribulation') inkCount += 1;
    else abyssCount += 1;
    if ((def.weeklyMutators?.length ?? 0) > 0) mutatorCount += 1;
    if (def.mapId === 'mirror_crossing') mirrorCount += 1;
  }

  const rewardSummaryText =
    remainingShards > 0
      ? `剩余首通可领 +${remainingShards} 墨晶（已领 ${earnedShards}）`
      : `🏆 全 ${totalCount} 关破阵圆满（累计已领 +${earnedShards} 墨晶）`;

  const nextCtaHtml =
    nextUnclearedId !== null
      ? (() => {
          const nextDef = PUZZLE_TRIAL_DEFS[nextUnclearedId];
          return `<button class="hud-btn primary mini-btn" type="button" data-role="puzzle-next-cta" data-puzzle-start="${nextDef.id}">▶ 挑战下一关：#${nextDef.index} ${escapeHtml(nextDef.title)}</button>`;
        })()
      : '';

  const noticeHtml = state.statusNotice
    ? `<div class="meta-unlock-feedback" data-role="puzzle-status-notice">${escapeHtml(state.statusNotice)}</div>`
    : '';

  const filterDefs: readonly { readonly id: PuzzleGalleryFilter; readonly label: string }[] = [
    { id: 'all', label: `全部 (${totalCount})` },
    { id: 'todo', label: `未破阵 (${totalCount - completedCount})` },
    { id: 'cleared', label: `已破阵 (${completedCount})` },
    { id: 'normal', label: `寻常 (${normalCount})` },
    { id: 'ink_tribulation', label: `墨劫 (${inkCount})` },
    { id: 'abyss_seal', label: `绝境 (${abyssCount})` },
    { id: 'mutators', label: `奇局规则 (${mutatorCount})` },
    { id: 'mirror', label: `镜湖双渡 (${mirrorCount})` },
  ];
  const filterBarHtml = `<div class="rune-filter-bar puzzle-filter-bar" data-role="puzzle-filter-bar">${filterDefs
    .map(
      (f) =>
        `<button class="rune-filter-pill${activeFilter === f.id ? ' active' : ''}" type="button" data-puzzle-filter="${f.id}" aria-pressed="${activeFilter === f.id ? 'true' : 'false'}">${escapeHtml(f.label)}</button>`,
    )
    .join('')}</div>`;

  const { resultsHtml, matchCount } = renderPuzzleModalResults(state);
  const countText =
    activeFilter !== 'all' || hasQuery ? `显示 ${matchCount}/${totalCount}` : `共 ${totalCount} 关`;
  const searchBarHtml = `<div class="codex-search-wrap">
    <input class="codex-search-input" type="search" data-puzzle-search="1" value="${escapeHtml(rawQuery)}" placeholder="搜关号/标题/山道/英雄/符文/奇局…" aria-label="搜索残局演武" autocomplete="off" />
    <button class="codex-search-clear${hasQuery ? '' : ' hidden'}" type="button" data-action="clear-puzzle-search" aria-label="清空搜索" title="清空搜索 [Esc]">×</button>
    <span class="codex-search-count" data-role="puzzle-search-count">${countText}</span>
  </div>`;

  return `
    <div class="puzzle-summary-bar">
      <div class="puzzle-summary-left">
        <span class="puzzle-progress-pill${completedCount === totalCount ? ' complete' : ''}">已破阵 ${completedCount} / ${totalCount}</span>
        <span class="puzzle-reward-note">${escapeHtml(rewardSummaryText)}</span>
      </div>
      <div class="puzzle-summary-right">
        ${nextCtaHtml}
        <span class="puzzle-shards-balance">当前墨晶 ${state.inkShards}</span>
        ${state.activePuzzleId ? '<button class="hud-btn mini-btn" type="button" data-action="puzzle-exit-standard">← 返回标准模式</button>' : ''}
      </div>
    </div>
    ${noticeHtml}
    <div class="codex-toolbar">${searchBarHtml}${filterBarHtml}</div>
    <div class="puzzle-isolation-note">
      ⚔ 60Hz 确定性固定阵容精调残局 · 首通赠一次性局外墨晶（不污染正式榜/图鉴/断点续打）· 最佳通关自动归档复播与 RL2 分享码。
    </div>
    <div data-role="puzzle-results">${resultsHtml}</div>
  `;
}
