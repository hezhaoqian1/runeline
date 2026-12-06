import {
  ALL_KEY_ACTIONS,
  KEY_ACTION_LABELS,
  QUALITY_DEFS,
  formatKeyCodeLabel,
  type GameSettings,
  type GraphicsQuality,
  type KeyAction,
} from '../meta/settings';
import { BGM_MOOD_LABELS, type BgmMood } from '../audio/bgm';
import { formatPwaStatusBadge, type PwaViewState } from '../meta/pwa';
import { escapeHtml } from './metaModal';

export interface SettingsBackupSummary {
  readonly totalRuns: number;
  readonly codexDiscovered: number;
  readonly codexTotal: number;
  readonly achievementsUnlocked: number;
}

export interface SettingsModalViewState {
  readonly open: boolean;
  readonly settings: GameSettings;
  readonly capturingAction: KeyAction | null;
  readonly statusMessage: string;
  readonly pwa?: PwaViewState;
  readonly bgmMood?: BgmMood;
  readonly backupSummary?: SettingsBackupSummary;
}

const QUALITY_ORDER: readonly GraphicsQuality[] = ['high', 'medium', 'low'];

export function renderSettingsModalBody(state: SettingsModalViewState): string {
  const { settings, capturingAction, statusMessage } = state;
  const effectiveBgmVolume = settings.bgmMuted ? 0 : settings.bgmVolume;
  const effectiveVolume = settings.muted ? 0 : settings.sfxVolume;
  const moodLabel = settings.bgmMuted
    ? '配乐已关'
    : `♪ ${BGM_MOOD_LABELS[state.bgmMood ?? 'prep']}`;
  const reducedShakeOn = !settings.screenShake;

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
      <section class="settings-section settings-main-section">
        <div class="settings-section-head">
          <h3>声音与动态配乐</h3>
          <span class="settings-val-badge settings-bgm-mood-badge${settings.bgmMuted ? ' muted' : ''}" data-role="settings-bgm-mood">${escapeHtml(moodLabel)}</span>
        </div>

        <div class="settings-audio-track">
          <div class="settings-audio-track-head">
            <span class="settings-audio-label">背景配乐（国风五声）</span>
            <span class="settings-val-badge" data-role="settings-bgm-val">${effectiveBgmVolume}%${settings.bgmMuted ? '（已关）' : ''}</span>
          </div>
          <div class="settings-volume-row">
            <input
              class="settings-range"
              type="range"
              min="0"
              max="100"
              step="5"
              value="${settings.bgmVolume}"
              data-action="settings-bgm-volume"
              aria-label="背景配乐音量"
            />
            <button class="hud-btn mini-btn${settings.bgmMuted ? ' primary' : ''}" type="button" data-action="settings-toggle-bgm" aria-pressed="${settings.bgmMuted ? 'true' : 'false'}">
              ${settings.bgmMuted ? '开启配乐' : '关闭配乐'}
            </button>
            <button class="hud-btn mini-btn" type="button" data-action="settings-test-bgm">试听</button>
          </div>
        </div>

        <div class="settings-audio-track">
          <div class="settings-audio-track-head">
            <span class="settings-audio-label">战斗音效</span>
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
              aria-label="战斗音效音量"
            />
            <button class="hud-btn mini-btn${settings.muted ? ' primary' : ''}" type="button" data-action="settings-toggle-mute" aria-pressed="${settings.muted ? 'true' : 'false'}">
              ${settings.muted ? '取消静音' : '静音'}
            </button>
            <button class="hud-btn mini-btn" type="button" data-action="settings-test-sfx">试听</button>
          </div>
        </div>

        <div class="settings-section-head spaced">
          <h3>画质与舒适度</h3>
          <span class="settings-val-badge">${escapeHtml(QUALITY_DEFS[settings.quality].label)}</span>
        </div>
        <div class="settings-quality-row">
          ${qualityCardsHtml}
        </div>
        <div class="settings-toggles-row">
          <button class="hud-btn mini-btn${reducedShakeOn ? ' primary' : ''}" type="button" data-action="settings-toggle-shake" aria-pressed="${reducedShakeOn ? 'true' : 'false'}" title="开启后将关闭战斗大招与首领镜头晃动">
            减少屏幕震动：${reducedShakeOn ? '开' : '关'}
          </button>
          <button class="hud-btn mini-btn${settings.showFps ? ' primary' : ''}" type="button" data-action="settings-toggle-fps" aria-pressed="${settings.showFps ? 'true' : 'false'}">
            帧率显示 (FPS)：${settings.showFps ? '开' : '关'}
          </button>
          <button class="hud-btn mini-btn${settings.highContrastSymbols ? ' primary' : ''}" type="button" data-action="settings-toggle-a11y" aria-pressed="${settings.highContrastSymbols ? 'true' : 'false'}" title="为玄青(◆)、流金(▲)、朱砂(●)与高台(△)/隘口(◇)/泉眼(○)叠加几何形状符号与高对比条纹，便于色弱或强光环境下快速辨识">
            高对比符号 (◆▲●)：${settings.highContrastSymbols ? '开' : '关'}
          </button>
        </div>
        ${renderPwaSectionHtml(state.pwa)}
      </section>

      <section class="settings-section settings-keybinds-section">
        <div class="settings-section-head">
          <h3>快捷键自定义</h3>
          <button class="hud-btn mini-btn" type="button" data-action="settings-reset-keys">恢复默认按键</button>
        </div>
        <div class="settings-keybind-hint">点击任意按键后按下新键即可改键（同组冲突自动互换，Esc 取消）</div>
        <div class="keybind-grid">
          ${keyRowsHtml}
        </div>
      </section>

      <section class="settings-section settings-backup-section">
        ${renderBackupSectionHtml(state.backupSummary)}
      </section>
    </div>
  `;
}

function renderBackupSectionHtml(summary?: SettingsBackupSummary): string {
  const badgeLabel = summary
    ? `${summary.totalRuns} 局 · 图鉴 ${summary.codexDiscovered}/${summary.codexTotal}`
    : '含图鉴、成就与按键';
  return `
        <div class="settings-section-head">
          <h3>存档备份与迁移</h3>
          <span class="settings-val-badge" data-role="settings-backup-badge">${escapeHtml(badgeLabel)}</span>
        </div>
        <div class="settings-backup-row" data-role="settings-backup-row">
          <div class="settings-backup-actions">
            <button class="hud-btn mini-btn" type="button" data-action="settings-export-save" title="将全部图鉴、成就、周赛最佳与设置导出为带校验和的 JSON 备份文件">导出存档备份</button>
            <button class="hud-btn mini-btn" type="button" data-action="settings-import-save" title="严格校验格式与校验和后恢复备份，坏档不会覆盖现有好档">导入存档恢复</button>
          </div>
          <span class="settings-pwa-hint">导入前严校校验和，坏档绝不覆盖原存档</span>
        </div>`;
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
