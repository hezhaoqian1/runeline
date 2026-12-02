import {
  ALL_DIFFICULTY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  DIFFICULTY_DEFS,
  MAP_DEFS,
  WEEKLY_MUTATOR_DEFS,
} from '../sim';
import {
  MAX_CUSTOM_MUTATORS,
  encodeCustomChallengeCode,
  type CustomChallengeConfig,
} from '../meta/customChallenge';
import { escapeHtml } from './metaModal';

export interface CustomModalViewState {
  readonly open: boolean;
  readonly draftConfig: CustomChallengeConfig;
  readonly statusMessage: string;
}

export function renderCustomModalBody(state: CustomModalViewState): string {
  const { draftConfig, statusMessage } = state;
  const code = encodeCustomChallengeCode(draftConfig);
  const selectedSet = new Set(draftConfig.mutators);
  const atLimit = draftConfig.mutators.length >= MAX_CUSTOM_MUTATORS;

  const isAscension = draftConfig.difficulty !== 'normal';
  const mapBtnsHtml = ALL_MAP_IDS.map((id) => {
    const def = MAP_DEFS[id];
    const active = draftConfig.mapId === id;
    const terrain = def.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? def.tagline;
    const leyline = def.ascensionLeyline;
    const subText = isAscension ? `${terrain} · 地脉「${leyline.name}」` : terrain;
    return `<button class="custom-option-btn${active ? ' active' : ''}" type="button" data-custom-map="${id}" aria-pressed="${active ? 'true' : 'false'}" title="${escapeHtml(`${leyline.name}：${leyline.desc}`)}">
      <span class="custom-option-name">${escapeHtml(def.name)}${active ? ' ✓' : ''}</span>
      <span class="custom-option-sub">${escapeHtml(subText)}</span>
    </button>`;
  }).join('');

  const diffBtnsHtml = ALL_DIFFICULTY_IDS.map((id) => {
    const def = DIFFICULTY_DEFS[id];
    const active = draftConfig.difficulty === id;
    return `<button class="custom-option-btn${active ? ' active' : ''}" type="button" data-custom-diff="${id}" aria-pressed="${active ? 'true' : 'false'}">
      <span class="custom-option-name">${escapeHtml(def.tierLabel)}${active ? ' ✓' : ''}</span>
      <span class="custom-option-sub">${escapeHtml(def.shortDesc)}</span>
    </button>`;
  }).join('');

  const mutatorCardsHtml = ALL_WEEKLY_MUTATOR_IDS.map((id) => {
    const def = WEEKLY_MUTATOR_DEFS[id];
    const active = selectedSet.has(id);
    const disabled = !active && atLimit;
    return `<button class="custom-mutator-btn color-${def.color}${active ? ' active' : ''}" type="button" data-custom-mutator="${id}" aria-pressed="${active ? 'true' : 'false'}"${disabled ? ' disabled' : ''}>
      <div class="custom-mutator-head">
        <strong>${active ? '✓ ' : ''}✦ ${escapeHtml(def.name)}</strong>
        <span>${escapeHtml(def.shortTag)}</span>
      </div>
      <div class="custom-mutator-desc">${escapeHtml(def.desc)}</div>
    </button>`;
  }).join('');

  const statusHtml = `<div class="settings-status-bar${statusMessage ? '' : ' hidden'}" data-role="custom-status">${escapeHtml(statusMessage)}</div>`;

  return `
    ${statusHtml}
    <div class="custom-workshop-layout">
      <section class="settings-section">
        <div class="settings-section-head">
          <h3>山道与飞升层级（沙盒全开放）</h3>
          <span class="settings-val-badge">全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池</span>
        </div>
        <div class="custom-map-grid">${mapBtnsHtml}</div>
        <div class="custom-diff-grid">${diffBtnsHtml}</div>

        <div class="settings-section-head spaced">
          <h3>固定种子与奇局题面码</h3>
          <span class="settings-val-badge custom-code-pill" data-role="custom-code-badge">${escapeHtml(code)}</span>
        </div>
        <div class="custom-seed-row">
          <label class="custom-seed-label" for="custom-seed-input">种子</label>
          <input
            id="custom-seed-input"
            class="custom-text-input"
            type="number"
            min="1"
            max="999999999"
            value="${draftConfig.seed}"
            data-role="custom-seed-input"
          />
          <button class="hud-btn mini-btn" type="button" data-action="custom-random-seed">🎲 随机</button>
          <button class="hud-btn mini-btn" type="button" data-action="custom-copy-code">📋 复制题面码</button>
          <button class="hud-btn mini-btn" type="button" data-action="custom-copy-link" title="复制点开即载入本奇局的网页分享链接">🔗 复制链接</button>
        </div>
        <div class="custom-import-row">
          <input
            class="custom-text-input"
            type="text"
            placeholder="粘贴好友发来的 RLC-... 题面码或分享链接"
            data-role="custom-code-input"
            aria-label="输入奇局题面码或分享链接"
          />
          <button class="hud-btn mini-btn" type="button" data-action="custom-apply-code">解析载入</button>
        </div>
        <div class="custom-sandbox-note">
          ✦ 沙盒隔离说明：自定奇局自由出题与练手，支持 60Hz 回放与战绩图分享，但<strong>不写入</strong>正式标准/每日/周赛榜、图鉴点亮与成就进度。
        </div>
      </section>

      <section class="settings-section">
        <div class="settings-section-head">
          <h3>特殊规则自由组合（0–${MAX_CUSTOM_MUTATORS} 条）</h3>
          <span class="settings-val-badge" data-role="custom-mut-count">已选 ${draftConfig.mutators.length} / ${MAX_CUSTOM_MUTATORS}</span>
        </div>
        <div class="custom-mutator-grid">${mutatorCardsHtml}</div>
      </section>
    </div>
  `;
}
