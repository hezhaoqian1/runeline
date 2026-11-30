import {
  ALL_KEY_ACTIONS,
  KEY_ACTION_LABELS,
  QUALITY_DEFS,
  formatKeyCodeLabel,
  type GameSettings,
  type GraphicsQuality,
  type KeyAction,
} from '../meta/settings';
import { formatPwaStatusBadge, type PwaViewState } from '../meta/pwa';
import { escapeHtml } from './metaModal';

export interface SettingsModalViewState {
  readonly open: boolean;
  readonly settings: GameSettings;
  readonly capturingAction: KeyAction | null;
  readonly statusMessage: string;
  readonly pwa?: PwaViewState;
}

const QUALITY_ORDER: readonly GraphicsQuality[] = ['high', 'medium', 'low'];

export function renderSettingsModalBody(state: SettingsModalViewState): string {
  const { settings, capturingAction, statusMessage } = state;
  const effectiveVolume = settings.muted ? 0 : settings.sfxVolume;

  const qualityCardsHtml = QUALITY_ORDER.map((q) => {
    const def = QUALITY_DEFS[q];
    const active = settings.quality === q;
    return `<button class="settings-quality-btn${active ? ' active' : ''}" type="button" data-set-quality="${q}" aria-pressed="${active ? 'true' : 'false'}">
      <span class="settings-quality-name">${escapeHtml(def.label)}${active ? ' ✓' : ''}</span>
      <span class="settings-quality-desc">${escapeHtml(def.desc)}</span>
    </button>`;
  }).join('');

  const keyRowsHtml = ALL_KEY_ACTIONS.map((action) => {
    const isCapturing = capturingAction === action;
    const code = settings.keybindings[action];
    const keyLabel = isCapturing ? '请按键… (Esc取消)' : formatKeyCodeLabel(code);
    return `<div class="keybind-row">
      <span class="keybind-label">${escapeHtml(KEY_ACTION_LABELS[action])}</span>
      <button class="hud-btn mini-btn keybind-btn${isCapturing ? ' capturing' : ''}" type="button" data-rebind-action="${action}">
        ${escapeHtml(keyLabel)}
      </button>
    </div>`;
  }).join('');

  const statusHtml = `<div class="settings-status-bar${statusMessage ? '' : ' hidden'}" data-role="settings-status">${escapeHtml(statusMessage)}</div>`;

  return `
    ${statusHtml}
    <div class="settings-grid">
      <section class="settings-section">
        <div class="settings-section-head">
          <h3>音效与音量</h3>
          <span class="settings-val-badge" data-role="settings-vol-val">${effectiveVolume}%${settings.muted ? '（静音）' : ''}</span>
        </div>
        <div class="settings-volume-row">
          <input
            class="settings-range"
            type="range"
            min="0"
            max="100"
            step="5"
            value="${settings.sfxVolume}"
            data-action="settings-volume"
            aria-label="音效音量"
          />
          <button class="hud-btn mini-btn${settings.muted ? ' primary' : ''}" type="button" data-action="settings-toggle-mute">
            ${settings.muted ? '取消静音' : '静音'}
          </button>
          <button class="hud-btn mini-btn" type="button" data-action="settings-test-sfx">试听</button>
        </div>

        <div class="settings-section-head spaced">
          <h3>画质与性能</h3>
          <span class="settings-val-badge">${escapeHtml(QUALITY_DEFS[settings.quality].label)}</span>
        </div>
        <div class="settings-quality-row">
          ${qualityCardsHtml}
        </div>
        <div class="settings-toggles-row">
          <button class="hud-btn mini-btn${settings.screenShake ? ' primary' : ''}" type="button" data-action="settings-toggle-shake">
            镜头震动：${settings.screenShake ? '开' : '关'}
          </button>
          <button class="hud-btn mini-btn${settings.showFps ? ' primary' : ''}" type="button" data-action="settings-toggle-fps">
            帧率显示 (FPS)：${settings.showFps ? '开' : '关'}
          </button>
        </div>
        ${renderPwaSectionHtml(state.pwa)}
      </section>

      <section class="settings-section">
        <div class="settings-section-head">
          <h3>快捷键自定义</h3>
          <button class="hud-btn mini-btn" type="button" data-action="settings-reset-keys">恢复默认按键</button>
        </div>
        <div class="settings-keybind-hint">点击任意按键后按下新键即可改键（同组冲突自动互换，Esc 取消）</div>
        <div class="keybind-grid">
          ${keyRowsHtml}
        </div>
      </section>
    </div>
  `;
}

function renderPwaSectionHtml(pwa?: PwaViewState): string {
  if (!pwa) return '';
  const badge = formatPwaStatusBadge(pwa);
  const actionHtml = pwa.isInstalled
    ? '<span class="settings-pwa-hint">✓ 已安装为桌面应用，可独立窗口启动</span>'
    : pwa.canInstall
      ? '<button class="hud-btn primary mini-btn" type="button" data-action="settings-install-pwa">安装到桌面</button>'
      : '<span class="settings-pwa-hint">支持在 Edge / Chrome 地址栏右侧一键安装到桌面</span>';

  return `
        <div class="settings-section-head spaced">
          <h3>桌面应用与离线游玩</h3>
          <span class="settings-val-badge settings-pwa-badge${badge.ready ? ' ready' : ''}" data-role="settings-pwa-badge">${escapeHtml(badge.label)}</span>
        </div>
        <div class="settings-pwa-row" data-role="settings-pwa-row">
          ${actionHtml}
        </div>`;
}
