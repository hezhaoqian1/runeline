import {
  ALL_DIFFICULTY_IDS,
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  RUNE_DEFS,
  isValidDifficultyId,
  isValidMapId,
  type ReplayVerifyResult,
  type RuneCategory,
  type RuneRarity,
} from '../sim';
import {
  META_MILESTONES,
  formatTimeUntilNextDailyReset,
  getDailyChallengeConfig,
  getDailyChallengeMapId,
  getDailyChallengeStats,
  getHeroCodexEntries,
  getNextAscensionGoal,
  getRuneCodexEntries,
  hasClearedDifficultyTier,
  isDifficultyUnlocked,
  type MetaProgressData,
  type RunMode,
} from '../meta/storage';

export type MetaTab = 'records' | 'unlocks' | 'replay';
export type CodexSubTab = 'heroes' | 'runes' | 'milestones';
export type RuneCodexFilter =
  | 'all'
  | 'locked'
  | 'unlocked'
  | 'mechanic'
  | 'stat'
  | 'synergy'
  | 'economy';

export function isRuneCodexFilter(val: string | undefined): val is RuneCodexFilter {
  return (
    val === 'all' ||
    val === 'locked' ||
    val === 'unlocked' ||
    val === 'mechanic' ||
    val === 'stat' ||
    val === 'synergy' ||
    val === 'economy'
  );
}

const MILESTONE_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  META_MILESTONES.map((m, idx) => [m.id, idx]),
);

export interface VerifiedRunBadge {
  readonly ok: boolean;
  readonly text: string;
}

export interface MetaModalViewState {
  readonly open: boolean;
  readonly activeTab: MetaTab;
  readonly codexSubTab: CodexSubTab;
  readonly runeFilter: RuneCodexFilter;
  readonly runMode: RunMode;
  readonly todayDailyDate: string;
  readonly dailySeed: number;
  readonly metaData: MetaProgressData;
  readonly unlockedHeroCount: number;
  readonly unlockedRuneCount: number;
  readonly activeHeroPoolCount: number;
  readonly activeRunePoolCount: number;
  readonly unlockFeedback?: string;
  readonly verifiedRunStatuses: Readonly<Record<string, VerifiedRunBadge>>;
  readonly replayVerifyResult: ReplayVerifyResult | null;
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

export function renderMetaModalBody(state: MetaModalViewState): string {
  const { metaData, activeTab, codexSubTab, todayDailyDate, dailySeed, runMode } = state;
  const dailyBest = metaData.dailyRecords[todayDailyDate] ?? null;

  if (activeTab === 'records') {
    const dailyCfg = getDailyChallengeConfig(todayDailyDate);
    const dailyMap = MAP_DEFS[dailyCfg.mapId];
    const dailyCompactTerrain =
      dailyMap.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? dailyMap.tagline;
    const dailyStats = getDailyChallengeStats(metaData, todayDailyDate);
    const resetCountdown = formatTimeUntilNextDailyReset();
    const dailySummary = dailyBest
      ? `今日最佳：${dailyBest.victory ? '已通关 ✓' : `第 ${dailyBest.waveReached}/${dailyBest.totalWaves} 波`} · 阵眼 ${dailyBest.baseHp} · 绝机 ${dailyBest.perfectUlts}`
      : '今日尚未出战 · 同日同种子同开局（全 16 英雄 / 40 符文公平池）';
    const dailyMetaStats =
      dailyStats.totalDaysPlayed > 0
        ? `累计挑战 ${dailyStats.totalDaysPlayed} 天 · 通关 ${dailyStats.totalDaysCleared} 天${dailyStats.currentStreak > 0 ? ` · 连战 ${dailyStats.currentStreak} 天` : ''}`
        : '每日 00:00 轮换固定种子与三山道地图';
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

    const runsHtml =
      metaData.recentRuns.length === 0
        ? '<div class="meta-empty">暂无完结战绩，完成一局后自动记录阵容与可验证回放。</div>'
        : metaData.recentRuns
            .map((run) => {
              const modeTag =
                run.mode === 'daily'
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
                  ${
                    verified
                      ? `<span class="meta-verify-chip${verified.ok ? '' : ' fail'}">${escapeHtml(verified.text)}</span>`
                      : `<button class="hud-btn mini-btn" type="button" data-verify-run="${escapeHtml(run.id)}">校验回放</button>`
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

    return `
      <div class="meta-summary-grid">
        <div class="meta-stat-card"><span>最高波次</span><b>${bestWaveDisplay}</b></div>
        <div class="meta-stat-card"><span>通关 / 总局数</span><b>${metaData.victories} / ${metaData.totalRuns}</b></div>
        <div class="meta-stat-card"><span>已解锁英雄 / 墨晶</span><b>${state.unlockedHeroCount}/16 · ${metaData.inkShards}晶</b></div>
        <div class="meta-stat-card"><span>已解锁符文</span><b>${state.unlockedRuneCount} / 40</b></div>
      </div>
      ${ascensionLadderHtml}
      ${medalsHtml}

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

      <div class="meta-section-title">最近战绩与回放校验（最近 ${metaData.recentRuns.length} 局）</div>
      <div class="meta-run-list">${runsHtml}</div>
    `;
  }

  if (activeTab === 'unlocks') {
    const unlockedSet = new Set(metaData.unlockedMilestones);
    const spotlightSet = new Set(metaData.pendingSpotlightHeroes);
    const runeSpotlightSet = new Set(metaData.pendingSpotlightRunes);
    const hasPendingHeroSpotlight = metaData.pendingSpotlightHeroes.length > 0;
    const hasPendingRuneSpotlight = metaData.pendingSpotlightRunes.length > 0;
    const hasPendingSpotlight = hasPendingHeroSpotlight || hasPendingRuneSpotlight;
    const poolDiffers =
      runMode === 'standard' &&
      (state.activeHeroPoolCount !== state.unlockedHeroCount ||
        state.activeRunePoolCount !== state.unlockedRuneCount);
    const subTabsHtml = `
      <div class="codex-subtabs">
        <button class="hud-btn mini-btn${codexSubTab === 'heroes' ? ' primary' : ''}" type="button" data-codex-subtab="heroes">英雄图鉴 (${state.unlockedHeroCount}/16)</button>
        <button class="hud-btn mini-btn${codexSubTab === 'runes' ? ' primary' : ''}" type="button" data-codex-subtab="runes">符文图鉴 (${state.unlockedRuneCount}/40)</button>
        <button class="hud-btn mini-btn${codexSubTab === 'milestones' ? ' primary' : ''}" type="button" data-codex-subtab="milestones">里程碑路线 (${unlockedSet.size}/${META_MILESTONES.length})</button>
      </div>
    `;

    let sectionHtml = '';
    if (codexSubTab === 'heroes') {
      const codex = getHeroCodexEntries(metaData);
      const progressionEntries = codex
        .filter((e) => e.milestone !== undefined)
        .sort((a, b) => {
          const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
          const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
          return ia - ib;
        });
      const starterEntries = codex.filter((e) => e.milestone === undefined);
      const progUnlockedCount = progressionEntries.filter((e) => e.unlocked).length;

      const renderHeroCard = (entry: (typeof codex)[number]): string => {
        const def = HERO_DEFS[entry.id];
        const statusCls = entry.unlocked
          ? 'unlocked'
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
        const tooltip = `${def.name}（${def.title} · ${def.tags.join('/')}）\n被动·${def.passiveName}：${def.passiveDesc}\n大招·${def.ultName}：${def.ultDesc}`;
        const condLine = entry.unlocked
          ? `<div class="codex-ult">大招·${def.ultName}</div>`
          : `<div class="codex-ult muted">大招·${def.ultName}</div>
             <div class="codex-cond">免费条件：${entry.milestone?.conditionDesc ?? ''}</div>
             <div class="codex-prog-track"><div class="codex-prog-fill" style="width:${Math.round(entry.progressRatio * 100)}%"></div></div>`;
        const actionHtml =
          !entry.unlocked && entry.unlockCost !== null
            ? entry.canUnlockWithShards
              ? `<button class="hud-btn primary mini-btn codex-unlock-btn" type="button" data-unlock-hero="${entry.id}">消耗 ${entry.unlockCost} 墨晶 · 立即解锁</button>`
              : `<button class="hud-btn mini-btn codex-unlock-btn" type="button" data-unlock-hero="${entry.id}" disabled>需 ${entry.unlockCost} 墨晶（差 ${Math.max(0, entry.unlockCost - metaData.inkShards)}）</button>`
            : '';
        return `<div class="hero-codex-card color-${def.color} ${statusCls}" data-codex-hero="${entry.id}" data-unlocked="${entry.unlocked ? '1' : '0'}" title="${escapeHtml(tooltip)}">
          <div class="codex-head">
            <strong>${def.name}</strong>
            <span class="codex-head-badges">
              ${isSpotlight ? '<span class="new-unlock-badge">下局亮相</span>' : ''}
              <span class="codex-badge ${entry.unlocked ? 'unlocked' : 'locked'}">${badgeText}</span>
            </span>
          </div>
          <div class="codex-sub">${def.title} · ${def.tags.join('/')}</div>
          ${condLine}
          ${actionHtml}
          <div class="codex-foot">${escapeHtml(entry.progressText)}</div>
        </div>`;
      };

      sectionHtml = `
        <div class="meta-section-title">局外进阶解锁英雄（已解锁 ${progUnlockedCount} / ${progressionEntries.length} · 消耗墨晶立即解锁或达成里程碑免费解锁）</div>
        <div class="hero-codex-grid unlockable-grid" data-role="hero-unlock-grid">${progressionEntries.map(renderHeroCard).join('')}</div>
        <div class="meta-section-title">初始常驻英雄（${starterEntries.length} / ${starterEntries.length}）</div>
        <div class="hero-codex-grid" data-role="hero-codex-grid">${starterEntries.map(renderHeroCard).join('')}</div>
      `;
    } else if (codexSubTab === 'runes') {
      const runeCodex = getRuneCodexEntries(metaData);
      const totalCount = runeCodex.length;
      const unlockedCount = runeCodex.filter((e) => e.unlocked).length;
      const lockedCount = totalCount - unlockedCount;
      const filterPills: ReadonlyArray<{ id: RuneCodexFilter; label: string }> = [
        { id: 'all', label: `全部 (${totalCount})` },
        { id: 'locked', label: `未解锁 (${lockedCount})` },
        { id: 'unlocked', label: `已解锁 (${unlockedCount})` },
        { id: 'mechanic', label: '机制' },
        { id: 'stat', label: '数值' },
        { id: 'synergy', label: '羁绊' },
        { id: 'economy', label: '经济' },
      ];
      const filterBarHtml = `<div class="rune-filter-bar" data-role="rune-filter-bar">${filterPills
        .map(
          (p) =>
            `<button class="rune-filter-pill${state.runeFilter === p.id ? ' active' : ''}" type="button" data-rune-filter="${p.id}">${p.label}</button>`,
        )
        .join('')}</div>`;

      const filteredRunes = runeCodex.filter((entry) => {
        if (state.runeFilter === 'all') return true;
        if (state.runeFilter === 'locked') return !entry.unlocked;
        if (state.runeFilter === 'unlocked') return entry.unlocked;
        return RUNE_DEFS[entry.id].category === state.runeFilter;
      });
      const orderedRunes =
        state.runeFilter === 'locked'
          ? [...filteredRunes].sort((a, b) => {
              const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
              const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
              return ia - ib;
            })
          : filteredRunes;

      const renderRuneCard = (entry: (typeof runeCodex)[number]): string => {
        const def = RUNE_DEFS[entry.id];
        const statusCls = entry.unlocked
          ? 'unlocked'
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
        return `<div class="hero-codex-card color-${def.color} ${statusCls}" data-codex-rune="${entry.id}" data-unlocked="${entry.unlocked ? '1' : '0'}" title="${escapeHtml(def.desc)}">
          <div class="codex-head">
            <strong>${def.name}</strong>
            <span class="codex-head-badges">
              ${isSpotlight ? '<span class="new-unlock-badge">下局亮相</span>' : ''}
              <span class="codex-badge ${entry.unlocked ? 'unlocked' : 'locked'}">${badgeText}</span>
            </span>
          </div>
          <div class="codex-sub">${RUNE_RARITY_LABELS[def.rarity]} · ${RUNE_CATEGORY_LABELS[def.category]}</div>
          ${condLine}
          ${actionHtml}
          <div class="codex-foot">${escapeHtml(entry.progressText)}</div>
        </div>`;
      };

      if (state.runeFilter === 'all') {
        const progressionRunes = runeCodex
          .filter((e) => e.milestone !== undefined)
          .sort((a, b) => {
            const ia = a.milestone ? (MILESTONE_ORDER[a.milestone.id] ?? 99) : 99;
            const ib = b.milestone ? (MILESTONE_ORDER[b.milestone.id] ?? 99) : 99;
            return ia - ib;
          });
        const starterRunes = runeCodex.filter((e) => e.milestone === undefined);
        const progRuneUnlockedCount = progressionRunes.filter((e) => e.unlocked).length;
        sectionHtml = `
          ${filterBarHtml}
          <div class="meta-section-title">局外进阶解锁符文（已解锁 ${progRuneUnlockedCount} / ${progressionRunes.length} · 消耗墨晶立即解锁或达成里程碑免费解锁）</div>
          <div class="hero-codex-grid" data-role="rune-unlock-grid">${progressionRunes.map(renderRuneCard).join('')}</div>
          <div class="meta-section-title">初始常驻符文（${starterRunes.length} / ${starterRunes.length}）</div>
          <div class="hero-codex-grid" data-role="rune-codex-grid">${starterRunes.map(renderRuneCard).join('')}</div>
        `;
      } else if (orderedRunes.length === 0) {
        const emptyText =
          state.runeFilter === 'locked' ? '全部 40 块符文均已解锁！' : '该分类下暂无符文。';
        sectionHtml = `${filterBarHtml}<div class="meta-empty" data-role="rune-codex-empty">${emptyText}</div>`;
      } else {
        const runeGridHtml = orderedRunes.map(renderRuneCard).join('');
        sectionHtml = `${filterBarHtml}<div class="hero-codex-grid" data-role="rune-codex-grid">${runeGridHtml}</div>`;
      }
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

    return `
      <div class="meta-unlock-bar">
        <div>
          <div class="meta-unlock-title-row">
            <b>英雄与符文局外解锁（已解锁 ${state.unlockedHeroCount}/16 英雄 · ${state.unlockedRuneCount}/40 符文）</b>
            <span class="meta-shards-pill" data-role="meta-shards-balance">墨晶余额：${metaData.inkShards}</span>
          </div>
          <div class="meta-daily-sub">本局卡池：${state.activeHeroPoolCount}/16 英雄 · ${state.activeRunePoolCount}/40 符文；解锁新英雄或符文后重开一局即可亮相</div>
        </div>
        <div class="choice-actions-inline">
          ${poolDiffers || hasPendingSpotlight ? `<button class="hud-btn primary" type="button" data-action="apply-pool-restart">${restartCtaLabel}</button>` : ''}
          <button class="hud-btn${metaData.unlockAllOverride ? ' primary' : ''}" type="button" data-action="toggle-unlock-all">
            全图鉴体验：${metaData.unlockAllOverride ? '已开启' : '未开启'}
          </button>
        </div>
      </div>
      ${feedbackHtml}
      ${subTabsHtml}
      ${sectionHtml}
    `;
  }

  // Tab 3: replay verification
  const v = state.replayVerifyResult;
  const rulesTag = v && v.ok && v.isStandardRules === false ? '（调试配置回放）' : '';
  const waveText = v && v.ok ? (v.endlessMode ? `无尽第 ${v.wave} 波` : `第 ${v.wave}/${v.totalWaves} 波`) : '';
  const phaseText =
    v && v.ok ? (v.endlessMode ? '无尽余潮' : v.victory ? '通关胜利' : v.phase) : '';
  const resultHtml = v
    ? v.ok
      ? `<div class="verify-box ok">✓ 比特级确定性重放一致${rulesTag}！阶段：${phaseText} · ${waveText} · 剩余阵眼 ${v.baseHp} · 哈希 <code>${escapeHtml(v.stateHash)}</code></div>`
      : `<div class="verify-box fail">✗ 校验失败：${escapeHtml(v.error ?? '哈希不一致或数据损坏')}</div>`
    : '<div class="verify-box idle">点击「载入当前对局回放」或粘贴含 stateHash 的回放 JSON，以 60Hz 确定性内核重新演算核验。</div>';

  return `
    <div class="meta-section-title">确定性战绩回放校验（60Hz 比特级重放）</div>
    <textarea class="replay-textarea" data-role="replay-input" placeholder='粘贴导出的回放 JSON（{"version":1,"stateHash":"...","replay":{...}}）'></textarea>
    <div class="replay-actions">
      <button class="hud-btn primary" type="button" data-action="run-replay-verify">立即重放校验</button>
      <button class="hud-btn" type="button" data-action="load-current-replay">载入当前对局回放</button>
    </div>
    ${resultHtml}
  `;
}
