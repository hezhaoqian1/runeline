import { HERO_DEFS, RUNE_DEFS, type ReplayVerifyResult } from '../sim';
import {
  META_MILESTONES,
  type MetaProgressData,
  type RunMode,
} from '../meta/storage';

export type MetaTab = 'records' | 'unlocks' | 'replay';

export interface MetaModalViewState {
  readonly open: boolean;
  readonly activeTab: MetaTab;
  readonly runMode: RunMode;
  readonly dailyDate: string;
  readonly dailySeed: number;
  readonly metaData: MetaProgressData;
  readonly unlockedHeroCount: number;
  readonly unlockedRuneCount: number;
  readonly verifiedRunStatuses: Readonly<Record<string, string>>;
  readonly replayVerifyResult: ReplayVerifyResult | null;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMetaModalBody(state: MetaModalViewState): string {
  const { metaData, activeTab, dailyDate, dailySeed, runMode } = state;
  const dailyBest = metaData.dailyRecords[dailyDate] ?? null;

  if (activeTab === 'records') {
    const dailySummary = dailyBest
      ? `${dailyBest.victory ? '已通关' : `第 ${dailyBest.waveReached} 波`} · 阵眼 ${dailyBest.baseHp} · 绝机 ${dailyBest.perfectUlts}`
      : '今日尚未挑战（全 16 英雄 / 40 符文公平固定种子）';

    const runsHtml =
      metaData.recentRuns.length === 0
        ? '<div class="meta-empty">暂无完结战绩，完成一局后自动记录阵容与可验证回放。</div>'
        : metaData.recentRuns
            .slice(0, 6)
            .map((run) => {
              const modeTag =
                run.mode === 'daily'
                  ? `<span class="meta-tag daily">每日 ${escapeHtml(run.dailyDate ?? '')}</span>`
                  : '<span class="meta-tag">标准</span>';
              const resTag = run.victory
                ? `<span class="meta-res win">通关 · 阵眼 ${run.baseHp}</span>`
                : `<span class="meta-res loss">第 ${run.waveReached}/${run.totalWaves} 波</span>`;
              const synStr =
                run.synergies.length > 0
                  ? run.synergies.map((s) => `${s.tag}${s.tier}`).join(' · ')
                  : '无羁绊';
              const heroStr = run.heroes
                .map((h) => `${HERO_DEFS[h.id].name}${h.star > 1 ? '★'.repeat(h.star) : ''}`)
                .join(' / ');
              const verifiedMsg = state.verifiedRunStatuses[run.id];
              return `<div class="meta-run-row">
                <div class="meta-run-main">
                  <div class="meta-run-head">${modeTag}${resTag}<span class="meta-run-seed">种子 ${run.seed} · 绝机 ${run.perfectUlts}/${run.ultCasts} · 符文 ${run.runes.length}</span></div>
                  <div class="meta-run-comp">${escapeHtml(synStr)} ｜ ${escapeHtml(heroStr || '无英雄')}</div>
                </div>
                <div class="meta-run-actions">
                  ${
                    verifiedMsg
                      ? `<span class="meta-verify-chip">${escapeHtml(verifiedMsg)}</span>`
                      : `<button class="hud-btn mini-btn" type="button" data-verify-run="${escapeHtml(run.id)}">校验回放</button>`
                  }
                </div>
              </div>`;
            })
            .join('');

    return `
      <div class="meta-summary-grid">
        <div class="meta-stat-card"><span>最高波次</span><b>${metaData.bestWave} / 30</b></div>
        <div class="meta-stat-card"><span>通关 / 总局数</span><b>${metaData.victories} / ${metaData.totalRuns}</b></div>
        <div class="meta-stat-card"><span>已解锁英雄</span><b>${state.unlockedHeroCount} / 16</b></div>
        <div class="meta-stat-card"><span>已解锁符文</span><b>${state.unlockedRuneCount} / 40</b></div>
      </div>

      <div class="meta-daily-card">
        <div>
          <div class="meta-daily-title">每日固定种子挑战 · ${escapeHtml(dailyDate)}（种子 ${dailySeed}）</div>
          <div class="meta-daily-sub">${escapeHtml(dailySummary)}</div>
        </div>
        <button class="hud-btn primary" type="button" data-action="start-daily">
          ${runMode === 'daily' ? '重战今日挑战' : '开启今日挑战'}
        </button>
      </div>

      <div class="meta-section-title">最近战绩与回放校验</div>
      <div class="meta-run-list">${runsHtml}</div>
    `;
  }

  if (activeTab === 'unlocks') {
    const unlockedSet = new Set(metaData.unlockedMilestones);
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

    return `
      <div class="meta-unlock-bar">
        <div>
          <b>渐进图鉴解锁（初始 10 英雄 + 24 符文，含全部 6 标签）</b>
          <div class="meta-daily-sub">每日挑战与无头模拟器始终默认全 16 英雄 + 40 符文公平池（切换全图鉴体验于新开局生效）</div>
        </div>
        <button class="hud-btn${metaData.unlockAllOverride ? ' primary' : ''}" type="button" data-action="toggle-unlock-all">
          全图鉴体验：${metaData.unlockAllOverride ? '已开启' : '未开启'}
        </button>
      </div>
      <div class="milestone-list">${itemsHtml}</div>
    `;
  }

  // Tab 3: replay verification
  const v = state.replayVerifyResult;
  const resultHtml = v
    ? v.ok
      ? `<div class="verify-box ok">✓ 比特级确定性重放一致！阶段：${v.victory ? '通关胜利' : v.phase} · 第 ${v.wave}/${v.totalWaves} 波 · 剩余阵眼 ${v.baseHp} · 哈希 <code>${escapeHtml(v.stateHash)}</code></div>`
      : `<div class="verify-box fail">✗ 校验失败：${escapeHtml(v.error ?? '哈希不一致或数据损坏')}</div>`
    : '<div class="verify-box idle">点击「载入本局回放」或粘贴回放 JSON 摘要，以 60Hz 确定性内核重新演算核验。</div>';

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
