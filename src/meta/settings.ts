import type { StorageLike } from '../ui/onboarding';

export const SETTINGS_STORAGE_KEY = 'runeline.settings.v1';

export type GraphicsQuality = 'high' | 'medium' | 'low';

export type KeyAction =
  | 'startWave'
  | 'toggleSpeed'
  | 'rerollReward'
  | 'reward1'
  | 'reward2'
  | 'reward3'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'slot4'
  | 'slot5'
  | 'slot6'
  | 'slot7'
  | 'slot8';

export type KeyBindings = Readonly<Record<KeyAction, string>>;

export interface GameSettings {
  readonly version: 1;
  readonly bgmVolume: number;
  readonly bgmMuted: boolean;
  readonly sfxVolume: number;
  readonly muted: boolean;
  readonly quality: GraphicsQuality;
  readonly screenShake: boolean;
  readonly showFps: boolean;
  readonly highContrastSymbols: boolean;
  readonly keybindings: KeyBindings;
}

export const DEFAULT_BGM_VOLUME = 55;
export const DEFAULT_SFX_VOLUME = 80;

export const SLOT_KEY_ACTIONS: readonly KeyAction[] = [
  'slot1',
  'slot2',
  'slot3',
  'slot4',
  'slot5',
  'slot6',
  'slot7',
  'slot8',
];

export const REWARD_KEY_ACTIONS: readonly KeyAction[] = ['reward1', 'reward2', 'reward3'];

export const ALL_KEY_ACTIONS: readonly KeyAction[] = [
  'startWave',
  'toggleSpeed',
  'slot1',
  'slot2',
  'slot3',
  'slot4',
  'slot5',
  'slot6',
  'slot7',
  'slot8',
  'reward1',
  'reward2',
  'reward3',
  'rerollReward',
];

export const KEY_ACTION_LABELS: Readonly<Record<KeyAction, string>> = {
  startWave: '开始波次 / 继续战斗',
  toggleSpeed: '切换倍速 (1× / 2×)',
  slot1: '符位 1（选位 / 大招）',
  slot2: '符位 2（选位 / 大招）',
  slot3: '符位 3（选位 / 大招）',
  slot4: '符位 4（选位 / 大招）',
  slot5: '符位 5（选位 / 大招）',
  slot6: '符位 6（选位 / 大招）',
  slot7: '符位 7（选位 / 大招）',
  slot8: '符位 8（选位 / 大招）',
  reward1: '三选一 · 左卡',
  reward2: '三选一 · 中卡',
  reward3: '三选一 · 右卡',
  rerollReward: '三选一 · 重随',
};

export const QUALITY_DEFS: Readonly<
  Record<GraphicsQuality, { readonly label: string; readonly desc: string }>
> = {
  high: {
    label: '高画质',
    desc: '完整弹道拖尾、光环波纹、全量飘字与特效细节',
  },
  medium: {
    label: '均衡',
    desc: '适度精简密集弹幕飘字与波纹上限，稳帧省电',
  },
  low: {
    label: '流畅省电',
    desc: '关闭弹道拖尾/击打闪线与次要飘字，低配机稳锁流畅',
  },
};

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  startWave: 'Space',
  toggleSpeed: 'KeyX',
  rerollReward: 'KeyR',
  reward1: 'KeyQ',
  reward2: 'KeyW',
  reward3: 'KeyE',
  slot1: 'Digit1',
  slot2: 'Digit2',
  slot3: 'Digit3',
  slot4: 'Digit4',
  slot5: 'Digit5',
  slot6: 'Digit6',
  slot7: 'Digit7',
  slot8: 'Digit8',
};

const COMBAT_GROUP: readonly KeyAction[] = ['startWave', 'toggleSpeed', ...SLOT_KEY_ACTIONS];
const REWARD_GROUP: readonly KeyAction[] = ['reward1', 'reward2', 'reward3', 'rerollReward'];

const PUNCTUATION_LABELS: Readonly<Record<string, string>> = {
  Space: '空格',
  Enter: '回车',
  Backspace: '退格',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

const BINDABLE_CODE_PATTERN =
  /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|Space|Enter|Backspace|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backquote|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;

export function isValidQuality(val: unknown): val is GraphicsQuality {
  return val === 'high' || val === 'medium' || val === 'low';
}

export function isValidKeyAction(val: unknown): val is KeyAction {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(DEFAULT_KEYBINDINGS, val);
}

export function isBindableKeyCode(code: unknown): code is string {
  return typeof code === 'string' && BINDABLE_CODE_PATTERN.test(code);
}

export function formatKeyCodeLabel(code: string): string {
  if (Object.prototype.hasOwnProperty.call(PUNCTUATION_LABELS, code)) {
    return PUNCTUATION_LABELS[code]!;
  }
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3);
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad') && code.length === 7) {
    return `Num${code.slice(6)}`;
  }
  return code;
}

export function defaultSettings(): GameSettings {
  return {
    version: 1,
    bgmVolume: DEFAULT_BGM_VOLUME,
    bgmMuted: false,
    sfxVolume: DEFAULT_SFX_VOLUME,
    muted: false,
    quality: 'high',
    screenShake: true,
    showFps: false,
    highContrastSymbols: false,
    keybindings: { ...DEFAULT_KEYBINDINGS },
  };
}

function getBindingGroup(action: KeyAction): readonly KeyAction[] {
  return REWARD_GROUP.includes(action) ? REWARD_GROUP : COMBAT_GROUP;
}

function clampVolume(v: unknown, fallback = DEFAULT_SFX_VOLUME): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function sanitizeKeybindings(raw: unknown): KeyBindings {
  const result: Record<KeyAction, string> = { ...DEFAULT_KEYBINDINGS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const src = raw as Record<string, unknown>;
  for (const group of [COMBAT_GROUP, REWARD_GROUP]) {
    const used = new Set<string>();
    const pendingFallback: KeyAction[] = [];
    for (const action of group) {
      const candidate = Object.prototype.hasOwnProperty.call(src, action) ? src[action] : undefined;
      if (isBindableKeyCode(candidate) && !used.has(candidate)) {
        result[action] = candidate;
        used.add(candidate);
      } else {
        pendingFallback.push(action);
      }
    }
    for (const action of pendingFallback) {
      const defCode = DEFAULT_KEYBINDINGS[action];
      if (!used.has(defCode)) {
        result[action] = defCode;
        used.add(defCode);
      } else {
        const freeDef = group.map((a) => DEFAULT_KEYBINDINGS[a]).find((c) => !used.has(c));
        if (freeDef) {
          result[action] = freeDef;
          used.add(freeDef);
        }
      }
    }
  }
  return result;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

export class SettingsStore {
  private readonly storage: StorageLike | null;
  private data: GameSettings;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.data = this.load();
  }

  get(): GameSettings {
    return this.data;
  }

  /**
   * Atomically replaces persisted settings with an already-validated backup payload.
   * Returns false without mutating memory or storage if the write fails.
   */
  replaceDataStrict(nextData: GameSettings): boolean {
    const serialized = JSON.stringify(nextData);
    if (this.storage) {
      try {
        this.storage.setItem(SETTINGS_STORAGE_KEY, serialized);
      } catch {
        return false;
      }
    }
    this.data = nextData;
    return true;
  }

  /**
   * Restores prior settings and storage key during transactional rollback.
   * Uses removeItem when the key did not previously exist so rollback succeeds even at quota limit.
   */
  rollbackStrict(prevData: GameSettings, prevRaw: string | null): boolean {
    if (this.storage) {
      try {
        if (prevRaw === null) {
          if (typeof this.storage.removeItem === 'function') {
            this.storage.removeItem(SETTINGS_STORAGE_KEY);
          } else {
            this.storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(prevData));
          }
        } else {
          this.storage.setItem(SETTINGS_STORAGE_KEY, prevRaw);
        }
      } catch {
        return false;
      }
    }
    this.data = prevData;
    return true;
  }

  getStorage(): StorageLike | null {
    return this.storage;
  }

  setBgmVolume(volume: number): GameSettings {
    const nextVol = clampVolume(volume, DEFAULT_BGM_VOLUME);
    this.data = {
      ...this.data,
      bgmVolume: nextVol,
      bgmMuted: nextVol === 0,
    };
    this.save();
    return this.data;
  }

  setBgmMuted(muted: boolean): GameSettings {
    const nextMuted = Boolean(muted);
    const nextVol = !nextMuted && this.data.bgmVolume === 0 ? 50 : this.data.bgmVolume;
    this.data = {
      ...this.data,
      bgmVolume: nextVol,
      bgmMuted: nextMuted,
    };
    this.save();
    return this.data;
  }

  toggleBgmMute(): GameSettings {
    return this.setBgmMuted(!this.data.bgmMuted);
  }

  setVolume(volume: number): GameSettings {
    const nextVol = clampVolume(volume, DEFAULT_SFX_VOLUME);
    this.data = {
      ...this.data,
      sfxVolume: nextVol,
      muted: nextVol === 0,
    };
    this.save();
    return this.data;
  }

  setMuted(muted: boolean): GameSettings {
    const nextMuted = Boolean(muted);
    const nextVol = !nextMuted && this.data.sfxVolume === 0 ? 50 : this.data.sfxVolume;
    this.data = {
      ...this.data,
      sfxVolume: nextVol,
      muted: nextMuted,
    };
    this.save();
    return this.data;
  }

  toggleMute(): GameSettings {
    return this.setMuted(!this.data.muted);
  }

  setQuality(quality: GraphicsQuality): GameSettings {
    if (!isValidQuality(quality)) return this.data;
    this.data = {
      ...this.data,
      quality,
    };
    this.save();
    return this.data;
  }

  setScreenShake(enabled: boolean): GameSettings {
    this.data = {
      ...this.data,
      screenShake: Boolean(enabled),
    };
    this.save();
    return this.data;
  }

  setShowFps(enabled: boolean): GameSettings {
    this.data = {
      ...this.data,
      showFps: Boolean(enabled),
    };
    this.save();
    return this.data;
  }

  setHighContrastSymbols(enabled: boolean): GameSettings {
    this.data = {
      ...this.data,
      highContrastSymbols: Boolean(enabled),
    };
    this.save();
    return this.data;
  }

  setKeybinding(action: KeyAction, code: string): { readonly ok: boolean; readonly swappedWith?: KeyAction } {
    if (!isValidKeyAction(action) || !isBindableKeyCode(code)) {
      return { ok: false };
    }
    const prevCode = this.data.keybindings[action];
    if (prevCode === code) {
      return { ok: true };
    }
    const group = getBindingGroup(action);
    const nextBindings: Record<KeyAction, string> = { ...this.data.keybindings };
    let swappedWith: KeyAction | undefined;
    for (const other of group) {
      if (other !== action && nextBindings[other] === code) {
        nextBindings[other] = prevCode;
        swappedWith = other;
        break;
      }
    }
    nextBindings[action] = code;
    this.data = {
      ...this.data,
      keybindings: nextBindings,
    };
    this.save();
    return swappedWith ? { ok: true, swappedWith } : { ok: true };
  }

  resetKeybindings(): GameSettings {
    this.data = {
      ...this.data,
      keybindings: { ...DEFAULT_KEYBINDINGS },
    };
    this.save();
    return this.data;
  }

  resetAll(): GameSettings {
    this.data = defaultSettings();
    this.save();
    return this.data;
  }

  private load(): GameSettings {
    if (!this.storage) return defaultSettings();
    try {
      const raw = this.storage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return defaultSettings();
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
        return defaultSettings();
      }
      const sfxVolume = clampVolume(parsed.sfxVolume, DEFAULT_SFX_VOLUME);
      const sfxMuted = Boolean(parsed.muted) || sfxVolume === 0;
      const bgmVolume = clampVolume(parsed.bgmVolume, DEFAULT_BGM_VOLUME);
      const bgmMuted =
        parsed.bgmMuted == null
          ? bgmVolume === 0 || sfxMuted
          : Boolean(parsed.bgmMuted) || bgmVolume === 0;
      return {
        version: 1,
        bgmVolume,
        bgmMuted,
        sfxVolume,
        muted: sfxMuted,
        quality: isValidQuality(parsed.quality) ? parsed.quality : 'high',
        screenShake: parsed.screenShake == null ? true : Boolean(parsed.screenShake),
        showFps: Boolean(parsed.showFps),
        highContrastSymbols: Boolean(parsed.highContrastSymbols),
        keybindings: sanitizeKeybindings(parsed.keybindings),
      };
    } catch {
      return defaultSettings();
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors
    }
  }
}
