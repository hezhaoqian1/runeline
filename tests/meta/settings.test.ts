import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  defaultSettings,
  formatKeyCodeLabel,
  isBindableKeyCode,
} from '../../src/meta/settings';
import { renderSettingsModalBody } from '../../src/ui/settingsModal';
import { ProceduralAudio } from '../../src/audio/sfx';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('SettingsStore & Settings UI (M9-1)', () => {
  it('loads defaults cleanly and persists audio, quality, shake, and FPS toggles', () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);

    expect(store.get()).toEqual(defaultSettings());

    store.setVolume(45);
    expect(store.get().sfxVolume).toBe(45);
    expect(store.get().muted).toBe(false);

    // Setting volume to 0 auto-mutes; unmuting from 0 restores usable 50% volume
    store.setVolume(0);
    expect(store.get().sfxVolume).toBe(0);
    expect(store.get().muted).toBe(true);
    store.toggleMute();
    expect(store.get().muted).toBe(false);
    expect(store.get().sfxVolume).toBe(50);

    // Raising volume above 0 while muted also unmutes cleanly
    store.setMuted(true);
    expect(store.get().muted).toBe(true);
    store.setVolume(65);
    expect(store.get().sfxVolume).toBe(65);
    expect(store.get().muted).toBe(false);

    store.setQuality('low');
    store.setScreenShake(false);
    store.setShowFps(true);

    // Reload from same storage and verify persistence
    const reloaded = new SettingsStore(storage);
    expect(reloaded.get().sfxVolume).toBe(65);
    expect(reloaded.get().muted).toBe(false);
    expect(reloaded.get().quality).toBe('low');
    expect(reloaded.get().screenShake).toBe(false);
    expect(reloaded.get().showFps).toBe(true);
  });

  it('swaps colliding keybindings within the same group while allowing cross-group reuse', () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);

    // Rebind slot1 to Digit2 -> swaps with slot2 (which receives Digit1)
    const swapRes = store.setKeybinding('slot1', 'Digit2');
    expect(swapRes).toEqual({ ok: true, swappedWith: 'slot2' });
    expect(store.get().keybindings.slot1).toBe('Digit2');
    expect(store.get().keybindings.slot2).toBe('Digit1');

    // Rebind reward1 to KeyR -> swaps with rerollReward (which receives KeyQ)
    const rewardSwap = store.setKeybinding('reward1', 'KeyR');
    expect(rewardSwap).toEqual({ ok: true, swappedWith: 'rerollReward' });
    expect(store.get().keybindings.reward1).toBe('KeyR');
    expect(store.get().keybindings.rerollReward).toBe('KeyQ');

    // Cross-group reuse: bind slot1 to KeyQ (used by rerollReward in reward group) -> allowed without swap
    const crossGroup = store.setKeybinding('slot1', 'KeyQ');
    expect(crossGroup).toEqual({ ok: true });
    expect(store.get().keybindings.slot1).toBe('KeyQ');
    expect(store.get().keybindings.rerollReward).toBe('KeyQ');

    // Invalid key code rejected
    expect(store.setKeybinding('slot1', 'Escape')).toEqual({ ok: false });
    expect(store.setKeybinding('slot1', 'ShiftLeft')).toEqual({ ok: false });
    expect(store.get().keybindings.slot1).toBe('KeyQ');

    // Reset keybindings preserves other settings
    store.setQuality('medium');
    store.resetKeybindings();
    expect(store.get().keybindings).toEqual(DEFAULT_KEYBINDINGS);
    expect(store.get().quality).toBe('medium');

    // Reset all restores everything
    store.resetAll();
    expect(store.get()).toEqual(defaultSettings());
  });

  it('sanitizes corrupted, out-of-range, duplicate, and array-typed localStorage payloads safely', () => {
    const storage = new MemoryStorage();

    storage.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    expect(new SettingsStore(storage).get()).toEqual(defaultSettings());

    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        sfxVolume: 999,
        muted: 'yes',
        quality: 'ultra',
        screenShake: false,
        showFps: 1,
        keybindings: ['bad-array'],
      }),
    );
    const sanitized = new SettingsStore(storage).get();
    expect(sanitized.sfxVolume).toBe(100);
    expect(sanitized.muted).toBe(true);
    expect(sanitized.quality).toBe('high');
    expect(sanitized.screenShake).toBe(false);
    expect(sanitized.showFps).toBe(true);
    expect(sanitized.keybindings).toEqual(DEFAULT_KEYBINDINGS);

    // Duplicate key codes within COMBAT_GROUP are deduplicated cleanly
    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        sfxVolume: Number.NaN,
        keybindings: {
          slot1: 'KeyA',
          slot2: 'KeyA',
          slot3: 'Escape',
        },
      }),
    );
    const dedup = new SettingsStore(storage).get();
    expect(dedup.sfxVolume).toBe(80);
    expect(dedup.keybindings.slot1).toBe('KeyA');
    expect(dedup.keybindings.slot2).not.toBe('KeyA');
    expect(isBindableKeyCode(dedup.keybindings.slot3)).toBe(true);

    // Zero volume persisted with muted: false normalizes to muted: true; null screenShake defaults true
    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        sfxVolume: 0,
        muted: false,
        screenShake: null,
      }),
    );
    const normalized = new SettingsStore(storage).get();
    expect(normalized.sfxVolume).toBe(0);
    expect(normalized.muted).toBe(true);
    expect(normalized.screenShake).toBe(true);
  });

  it('formats key codes readably and renders settings modal HTML with capture state', () => {
    expect(formatKeyCodeLabel('Space')).toBe('空格');
    expect(formatKeyCodeLabel('KeyQ')).toBe('Q');
    expect(formatKeyCodeLabel('Digit4')).toBe('4');
    expect(formatKeyCodeLabel('Numpad7')).toBe('Num7');
    expect(formatKeyCodeLabel('ArrowUp')).toBe('↑');
    expect(isBindableKeyCode('KeyZ')).toBe(true);
    expect(isBindableKeyCode('MetaLeft')).toBe(false);

    const html = renderSettingsModalBody({
      open: true,
      settings: {
        ...defaultSettings(),
        sfxVolume: 50,
        quality: 'low',
        showFps: true,
      },
      capturingAction: 'slot1',
      statusMessage: '请按下新按键',
    });
    expect(html).toContain('50%');
    expect(html).toContain('流畅省电 ✓');
    expect(html).toContain('帧率显示 (FPS)：开');
    expect(html).toContain('请按键… (Esc取消)');
    expect(html).toContain('请按下新按键');
  });

  it('clamps ProceduralAudio volume and honors setMuted safely without AudioContext', () => {
    const audio = new ProceduralAudio();
    expect(audio.getVolume()).toBeCloseTo(0.8);
    audio.setVolume(1.5);
    expect(audio.getVolume()).toBe(1);
    audio.setVolume(-0.2);
    expect(audio.getVolume()).toBe(0);
    audio.setVolume(Number.NaN);
    expect(audio.getVolume()).toBe(0);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    expect(() => audio.playTestCue()).not.toThrow();
    audio.destroy();
  });
});
