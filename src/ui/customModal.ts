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

export type CustomMutatorFilter = 'all' | 'cyan' | 'gold' | 'vermilion' | 'selected';

const VALID_CUSTOM_MUT_FILTERS: ReadonlySet<string> = new Set<CustomMutatorFilter>([
  'all',
  'cyan',
  'gold',
  'vermilion',
  'selected',
]);

export function isValidCustomMutatorFilter(value: unknown): value is CustomMutatorFilter {
  return typeof value === 'string' && VALID_CUSTOM_MUT_FILTERS.has(value);
}

export interface CustomModalViewState {
  readonly open: boolean;
  readonly draftConfig: CustomChallengeConfig;
  readonly statusMessage: string;
  readonly mutatorFilter?: CustomMutatorFilter;
}

export function renderCustomModalBody(state: CustomModalViewState): string {
  const { draftConfig, statusMessage } = state;
  const code = encodeCustomChallengeCode(draftConfig);
  const selectedSet = new Set(draftConfig.mutators);
  const atLimit = draftConfig.mutators.length >= MAX_CUSTOM_MUTATORS;
  const activeFilter: CustomMutatorFilter = state.mutatorFilter ?? 'all';

  const isAscension = draftConfig.difficulty !== 'normal';
  const curMapDef = MAP_DEFS[draftConfig.mapId];
  const curDiffDef = DIFFICULTY_DEFS[draftConfig.difficulty];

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

  let cyanCount = 0;
  let goldCount = 0;
  let vermilionCount = 0;
  for (let i = 0; i < ALL_WEEKLY_MUTATOR_IDS.length; i++) {
    const color = WEEKLY_MUTATOR_DEFS[ALL_WEEKLY_MUTATOR_IDS[i]!].color;
    if (color === 'cyan') cyanCount += 1;
    else if (color === 'gold') goldCount += 1;
    else vermilionCount += 1;
  }

  const mutFilterDefs: readonly { readonly id: CustomMutatorFilter; readonly label: string }[] = [
    { id: 'all', label: `全部 (${ALL_WEEKLY_MUTATOR_IDS.length})` },
    { id: 'cyan', label: `青·战术 (${cyanCount})` },
    { id: 'gold', label: `金·地脉 (${goldCount})` },
    { id: 'vermilion', label: `朱·高压 (${vermilionCount})` },
    { id: 'selected', label: `已选 (${draftConfig.mutators.length}/${MAX_CUSTOM_MUTATORS})` },
  ];
  const mutFilterBarHtml = `<div class="rune-filter-bar custom-mut-filter-bar" data-role="custom-mut-filter">${mutFilterDefs
    .map(
      (f) =>
        `<button class="rune-filter-pill${activeFilter === f.id ? ' active' : ''}" type="button" data-custom-mut-filter="${f.id}" aria-pressed="${activeFilter === f.id ? 'true' : 'false'}">${escapeHtml(f.label)}</button>`,
    )
    .join('')}</div>`;

  const visibleMutIds = ALL_WEEKLY_MUTATOR_IDS.filter((id) => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'selected') return selectedSet.has(id);
    return WEEKLY_MUTATOR_DEFS[id].color === activeFilter;
  });

  const mutatorCardsHtml =
    visibleMutIds.length === 0
      ? '<div class="meta-empty custom-mut-empty">尚未勾选特殊规则 · 可点「🎲 随机双规」或切换上方分类挑选</div>'
      : visibleMutIds
          .map((id) => {
            const def = WEEKLY_MUTATOR_DEFS[id];
            const active = selectedSet.has(id);
            const disabled = !active && atLimit;
            const counterHtml = active
              ? `<div class="custom-mutator-counter">对策：${escapeHtml(def.counterHint)}</div>`
              : '';
            return `<button class="custom-mutator-btn color-${def.color}${active ? ' active' : ''}" type="button" data-custom-mutator="${id}" aria-pressed="${active ? 'true' : 'false'}" title="${escapeHtml(`${def.name}：${def.desc}\n对策：${def.counterHint}`)}"${disabled ? ' disabled' : ''}>
      <div class="custom-mutator-head">
        <strong>${active ? '✓ ' : ''}✦ ${escapeHtml(def.name)}</strong>
        <span>${escapeHtml(def.shortTag)}</span>
      </div>
      <div class="custom-mutator-desc">${escapeHtml(def.desc)}</div>
      ${counterHtml}
    </button>`;
          })
          .join('');

  const intensityScore = (curDiffDef.tier - 1) + draftConfig.mutators.length;
  const intensityBadge =
    intensityScore >= 5
      ? { label: '极限天劫', cls: 'tier-extreme' }
      : intensityScore >= 3
        ? { label: '高难试炼', cls: 'tier-hard' }
        : intensityScore >= 1
          ? { label: '进阶奇局', cls: 'tier-mid' }
          : { label: '标准演武', cls: 'tier-base' };

  const activeLeylinePreviewHtml = isAscension
    ? `<div class="custom-tray-leyline color-${curMapDef.ascensionLeyline.color}"><b>激活地脉「${escapeHtml(curMapDef.ascensionLeyline.name)}」：</b>${escapeHtml(curMapDef.ascensionLeyline.shortTag)}</div>`
    : '';

  const selectedMutChipsHtml =
    draftConfig.mutators.length === 0
      ? '<span class="custom-tray-empty">未附加特殊规则（纯山道 / 飞升演武）</span>'
      : draftConfig.mutators
          .map((id) => {
            const def = WEEKLY_MUTATOR_DEFS[id];
            return `<button class="custom-selected-chip color-${def.color}" type="button" data-custom-mutator="${id}" title="点击移除规则「${escapeHtml(def.name)}」">✦ ${escapeHtml(def.name)} <span class="custom-chip-x">×</span></button>`;
          })
          .join('');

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

        <div class="custom-selected-tray" data-role="custom-selected-tray">
          <div class="custom-tray-head">
            <span class="custom-tray-title">本局组合预览</span>
            <span class="custom-intensity-badge ${intensityBadge.cls}">${intensityBadge.label}</span>
            <span class="custom-tray-actions">
              <button class="hud-btn mini-btn" type="button" data-action="custom-random-mutators" title="随机抽取 2 条周赛奇局规则">🎲 随机双规</button>
              <button class="hud-btn mini-btn" type="button" data-action="custom-clear-mutators"${draftConfig.mutators.length === 0 ? ' disabled' : ''}>✕ 清空</button>
            </span>
          </div>
          ${activeLeylinePreviewHtml}
          <div class="custom-tray-chips">${selectedMutChipsHtml}</div>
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
        ${mutFilterBarHtml}
        <div class="custom-mutator-grid">${mutatorCardsHtml}</div>
      </section>
    </div>
    <div class="custom-bottom-bar" data-role="custom-bottom-bar">
      <div class="custom-bottom-summary">
        <strong>${escapeHtml(curMapDef.name)} · ${escapeHtml(curDiffDef.tierLabel)} · ${draftConfig.mutators.length} 条规则</strong>
        <span class="settings-val-badge custom-code-pill" data-role="custom-code-badge-bottom">${escapeHtml(code)}</span>
      </div>
      <button class="hud-btn primary" type="button" data-action="custom-start-run-bottom">▶ 启动自定奇局</button>
    </div>
  `;
}
