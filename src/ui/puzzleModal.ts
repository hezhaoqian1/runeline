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
import { escapeHtml } from './metaModal';

export interface PuzzleModalViewState {
  readonly open: boolean;
  readonly activePuzzleId: PuzzleTrialId | null;
  readonly completedPuzzles: readonly PuzzleTrialId[];
  readonly puzzleRecords: Readonly<Partial<Record<PuzzleTrialId, PuzzleBestRecord>>>;
  readonly inkShards: number;
  readonly statusNotice?: string;
}

export function renderPuzzleModalBody(state: PuzzleModalViewState): string {
  const completedSet = new Set<PuzzleTrialId>(state.completedPuzzles);
  const completedCount = ALL_PUZZLE_IDS.filter((id) => completedSet.has(id)).length;
  const totalCount = ALL_PUZZLE_IDS.length;

  let earnedShards = 0;
  let remainingShards = 0;
  for (let i = 0; i < ALL_PUZZLE_IDS.length; i++) {
    const def = PUZZLE_TRIAL_DEFS[ALL_PUZZLE_IDS[i]!];
    if (completedSet.has(def.id)) {
      earnedShards += def.rewardShards;
    } else {
      remainingShards += def.rewardShards;
    }
  }

  const rewardSummaryText =
    remainingShards > 0
      ? `剩余首通可领 +${remainingShards} 墨晶（已领 ${earnedShards}）`
      : `🏆 全 ${totalCount} 关破阵圆满（累计已领 +${earnedShards} 墨晶）`;

  const noticeHtml = state.statusNotice
    ? `<div class="meta-unlock-feedback" data-role="puzzle-status-notice">${escapeHtml(state.statusNotice)}</div>`
    : '';

  const cardsHtml = ALL_PUZZLE_IDS.map((id) => {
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
        <span class="puzzle-card-hint" title="${escapeHtml(def.tacticalHint)}">💡 ${escapeHtml(def.tacticalHint)}</span>
        <button class="${btnCls}" type="button" data-puzzle-start="${def.id}">${btnLabel}</button>
      </div>
    </article>`;
  }).join('');

  return `
    <div class="puzzle-summary-bar">
      <div class="puzzle-summary-left">
        <span class="puzzle-progress-pill${completedCount === totalCount ? ' complete' : ''}">已破阵 ${completedCount} / ${totalCount}</span>
        <span class="puzzle-reward-note">${escapeHtml(rewardSummaryText)}</span>
      </div>
      <div class="puzzle-summary-right">
        <span class="puzzle-shards-balance">当前墨晶 ${state.inkShards}</span>
        ${state.activePuzzleId ? '<button class="hud-btn mini-btn" type="button" data-action="puzzle-exit-standard">← 返回标准模式</button>' : ''}
      </div>
    </div>
    ${noticeHtml}
    <div class="puzzle-isolation-note">
      ⚔ 每关均为 60Hz 确定性精调残局：固定阵容、地形与波次，检验换位防空、连招绝机、红警破招、碎盾消爆、断冲斩幡、跨岸镜映、山道地脉、双王压境与奇局规则。每关首通即盖印并获赠一次性局外墨晶（不污染正式榜/图鉴/断点续打），最佳破阵回放自动归档可随时复播或复制 RL2 分享码晒解。
    </div>
    <div class="puzzle-grid">${cardsHtml}</div>
  `;
}
