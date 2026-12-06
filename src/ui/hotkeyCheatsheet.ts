import { SYNERGY_DEFS, getTerrainBonus, type HeroDef, type TerrainType } from '../sim';
import {
  REWARD_KEY_ACTIONS,
  SLOT_KEY_ACTIONS,
  formatKeyCodeLabel,
  type KeyBindings,
} from '../meta/settings';
import { escapeHtml } from './metaModal';

export interface SymbolLegendEntry {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly detail: string;
  readonly cssClass: string;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'range',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'color',
  'file',
]);

/**
 * Returns true only when the focused keyboard event target accepts typed text
 * (text/search/number inputs, textareas, selects, contentEditable), so non-text
 * controls such as Settings volume `<input type="range">` or checkboxes never
 * swallow the global `?` cheatsheet shortcut.
 */
export function isTextEntryElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const inputType = typeof el.type === 'string' ? el.type.toLowerCase() : 'text';
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  return el.isContentEditable === true;
}

function listSynergyTagsByColor(color: HeroDef['color']): string {
  return Object.values(SYNERGY_DEFS)
    .filter((def) => def.color === color)
    .map((def) => def.tag)
    .join(' / ');
}

export const COLOR_SYMBOL_LEGEND: readonly SymbolLegendEntry[] = [
  {
    id: 'cyan',
    symbol: '◆',
    name: '玄青',
    detail: `${listSynergyTagsByColor('cyan')} 羁绊与青系名将/符文（实心青底 + 菱形）`,
    cssClass: 'legend-cyan',
  },
  {
    id: 'gold',
    symbol: '▲',
    name: '流金',
    detail: `${listSynergyTagsByColor('gold')} 羁绊与金系名将/符文（45°斜纹金底 + 三角）`,
    cssClass: 'legend-gold',
  },
  {
    id: 'vermilion',
    symbol: '●',
    name: '朱砂',
    detail: `${listSynergyTagsByColor('vermilion')} 羁绊与朱系名将/符文（反斜纹朱底 + 圆点）`,
    cssClass: 'legend-vermilion',
  },
];

function buildTerrainLegendEntry(
  terrain: TerrainType,
  symbol: string,
): SymbolLegendEntry {
  const bonus = getTerrainBonus(terrain);
  return {
    id: terrain,
    symbol,
    name: bonus.label,
    detail: bonus.desc,
    cssClass: `legend-${terrain}`,
  };
}

export const TERRAIN_SYMBOL_LEGEND: readonly SymbolLegendEntry[] = [
  buildTerrainLegendEntry('highland', '△'),
  buildTerrainLegendEntry('choke', '◇'),
  buildTerrainLegendEntry('spring', '○'),
];

export interface HotkeyCheatsheetViewState {
  readonly open: boolean;
  readonly keybindings: KeyBindings;
  readonly highContrastSymbols: boolean;
  readonly inReplay: boolean;
}

function renderKeyChip(label: string): string {
  return `<kbd class="cheatsheet-kbd">${escapeHtml(label)}</kbd>`;
}

function renderKeyRow(desc: string, keys: readonly string[], note?: string): string {
  const keysHtml = keys.map((k) => renderKeyChip(k)).join('<span class="cheatsheet-key-sep">/</span>');
  const noteHtml = note ? `<span class="cheatsheet-row-note">${escapeHtml(note)}</span>` : '';
  return `<div class="cheatsheet-row">
    <span class="cheatsheet-row-desc">${escapeHtml(desc)}${noteHtml}</span>
    <span class="cheatsheet-row-keys">${keysHtml}</span>
  </div>`;
}

export function renderHotkeyCheatsheetBody(state: HotkeyCheatsheetViewState): string {
  const kb = state.keybindings;
  const startWaveKey = formatKeyCodeLabel(kb.startWave);
  const speedKey = formatKeyCodeLabel(kb.toggleSpeed);
  const rerollKey = formatKeyCodeLabel(kb.rerollReward);
  const rewardKeys = REWARD_KEY_ACTIONS.map((a) => formatKeyCodeLabel(kb[a]));
  const allDigitFallbacksFree = [1, 2, 3].every((n) => {
    const code = `Digit${n}`;
    return kb.rerollReward !== code && !REWARD_KEY_ACTIONS.some((a) => kb[a] === code);
  });

  const slotCellsHtml = SLOT_KEY_ACTIONS.map((action, idx) => {
    const keyLabel = formatKeyCodeLabel(kb[action]);
    return `<div class="cheatsheet-slot-cell">
      <span class="cheatsheet-slot-idx">符位 ${idx + 1}</span>
      ${renderKeyChip(keyLabel)}
    </div>`;
  }).join('');

  const colorLegendHtml = COLOR_SYMBOL_LEGEND.map(
    (entry) => `<div class="a11y-legend-item ${entry.cssClass}">
      <span class="a11y-legend-badge" aria-hidden="true">${entry.symbol}</span>
      <div class="a11y-legend-text">
        <strong>${escapeHtml(entry.name)}（${entry.symbol}）</strong>
        <span>${escapeHtml(entry.detail)}</span>
      </div>
    </div>`,
  ).join('');

  const terrainLegendHtml = TERRAIN_SYMBOL_LEGEND.map(
    (entry) => `<span class="a11y-terrain-chip ${entry.cssClass}"><b>${entry.symbol} ${escapeHtml(entry.name)}</b> · ${escapeHtml(entry.detail)}</span>`,
  ).join('');

  const modeHint = state.inReplay
    ? '当前处于回放观战模式：下列回放热键即刻生效，按 ? 或 Esc 即可关闭本速查表。'
    : '所有自定义改键均实时同步于此；打开本速查表时战局自动暂停，按 ? 或 Esc 返回。';

  return `
    <div class="cheatsheet-intro">${escapeHtml(modeHint)}</div>
    <div class="cheatsheet-grid">
      <section class="cheatsheet-card">
        <div class="cheatsheet-card-head">
          <h3>实战与节拍</h3>
          <span class="settings-val-badge">可改键</span>
        </div>
        ${renderKeyRow('开始波次 / 继续战中存档', [startWaveKey])}
        ${renderKeyRow('切换战斗倍速 (1× / 2×)', [speedKey])}
        <div class="cheatsheet-subhead">8 符位选位 / 备战换位 / 满能施放大招</div>
        <div class="cheatsheet-slots-grid" data-role="cheatsheet-slots">
          ${slotCellsHtml}
        </div>
        <div class="cheatsheet-tip">提示：备战期点选或按符位键再点目标槽即可互换摆位；波中满能按键直接施放大招。</div>
      </section>

      <section class="cheatsheet-card">
        <div class="cheatsheet-card-head">
          <h3>选秀、三选一与回放</h3>
          <span class="settings-val-badge">快捷操作</span>
        </div>
        ${renderKeyRow('开局点将五选三', ['1–5'], '（按候补序快选）')}
        ${renderKeyRow('波后三选一（左 / 中 / 右）', rewardKeys, allDigitFallbacksFree ? '（亦支持 1/2/3）' : undefined)}
        ${renderKeyRow('波后三选一 · 重随', [rerollKey])}
        <div class="cheatsheet-divider"></div>
        ${renderKeyRow('回放剧场 · 暂停 / 继续', ['空格'])}
        ${renderKeyRow('回放剧场 · 跳至下一波', ['→', 'N'])}
        ${renderKeyRow('回放剧场 · 从头重播', ['R'])}
        ${renderKeyRow('打开 / 关闭本速查表', ['?'])}
        ${renderKeyRow('关闭弹窗 / 退出回放', ['Esc'])}
      </section>
    </div>

    <section class="cheatsheet-a11y-card" data-role="cheatsheet-a11y">
      <div class="cheatsheet-a11y-head">
        <div>
          <h3>高对比形状符号模式（色弱 / 强光辅助）</h3>
          <div class="cheatsheet-a11y-sub">开启后为三色阵营、羁绊、选卡、能量/伤害条与三地形统一叠加几何形状与纹理对比，不改任何战斗数值。</div>
        </div>
        <div class="cheatsheet-a11y-actions">
          <button class="hud-btn mini-btn${state.highContrastSymbols ? ' primary' : ''}" type="button" data-action="cheatsheet-toggle-a11y" aria-pressed="${state.highContrastSymbols ? 'true' : 'false'}">
            高对比符号：${state.highContrastSymbols ? '开 ✓' : '关'}
          </button>
          <button class="hud-btn mini-btn" type="button" data-action="cheatsheet-open-settings">前往自定义改键</button>
        </div>
      </div>
      <div class="a11y-legend-grid">${colorLegendHtml}</div>
      <div class="a11y-terrain-row">${terrainLegendHtml}</div>
    </section>
  `;
}
