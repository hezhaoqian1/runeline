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
import { BGM_MOOD_LABELS, ProceduralBgm, resolveBgmMood } from '../../src/audio/bgm';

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

  it('M12-1: supports independent BGM mute/volume, migrates legacy settings cleanly, and resolves adaptive BGM moods', () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);

    expect(store.get().bgmVolume).toBe(55);
    expect(store.get().bgmMuted).toBe(false);

    // Toggling BGM off does NOT mute SFX, and vice versa
    store.toggleBgmMute();
    expect(store.get().bgmMuted).toBe(true);
    expect(store.get().muted).toBe(false);
    expect(store.get().sfxVolume).toBe(80);

    // Setting BGM volume to 0 auto-mutes BGM; turning BGM back on restores 50%
    store.setBgmVolume(0);
    expect(store.get().bgmVolume).toBe(0);
    expect(store.get().bgmMuted).toBe(true);
    store.toggleBgmMute();
    expect(store.get().bgmMuted).toBe(false);
    expect(store.get().bgmVolume).toBe(50);

    // Raising BGM volume while muted unmutes BGM cleanly
    store.setBgmMuted(true);
    store.setBgmVolume(70);
    expect(store.get().bgmMuted).toBe(false);
    expect(store.get().bgmVolume).toBe(70);

    // Persists independently across reloads
    const reloaded = new SettingsStore(storage);
    expect(reloaded.get().bgmVolume).toBe(70);
    expect(reloaded.get().bgmMuted).toBe(false);
    expect(reloaded.get().sfxVolume).toBe(80);
    expect(reloaded.get().muted).toBe(false);

    // Legacy v1 save without bgm fields migrates safely (muted legacy save keeps BGM muted; unmuted defaults to 55% on)
    const legacyMuted = new MemoryStorage();
    legacyMuted.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: 1, sfxVolume: 60, muted: true, quality: 'medium', screenShake: false }),
    );
    const migMuted = new SettingsStore(legacyMuted).get();
    expect(migMuted.bgmVolume).toBe(55);
    expect(migMuted.bgmMuted).toBe(true);
    expect(migMuted.screenShake).toBe(false);

    const legacyOpen = new MemoryStorage();
    legacyOpen.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: 1, sfxVolume: 75, muted: false, quality: 'high', screenShake: true }),
    );
    const migOpen = new SettingsStore(legacyOpen).get();
    expect(migOpen.bgmVolume).toBe(55);
    expect(migOpen.bgmMuted).toBe(false);

    // Adaptive BGM mood resolution covers prep / wave / boss / victory / defeat
    expect(resolveBgmMood({ phase: 'draft', hasBoss: false, hasBossTelegraph: false })).toBe('prep');
    expect(resolveBgmMood({ phase: 'prep', hasBoss: false, hasBossTelegraph: false })).toBe('prep');
    expect(resolveBgmMood({ phase: 'reward', hasBoss: false, hasBossTelegraph: false })).toBe('prep');
    expect(resolveBgmMood({ phase: 'wave', hasBoss: false, hasBossTelegraph: false })).toBe('wave');
    expect(resolveBgmMood({ phase: 'wave', hasBoss: true, hasBossTelegraph: false })).toBe('boss');
    expect(resolveBgmMood({ phase: 'wave', hasBoss: false, hasBossTelegraph: true })).toBe('boss');
    expect(resolveBgmMood({ phase: 'victory', hasBoss: false, hasBossTelegraph: false })).toBe('victory');
    expect(resolveBgmMood({ phase: 'defeat', hasBoss: false, hasBossTelegraph: false })).toBe('defeat');
    expect(BGM_MOOD_LABELS.boss).toBe('首领急板');

    // ProceduralBgm handles headless/no-AudioContext environments safely & clamps volume
    const bgm = new ProceduralBgm(() => null);
    expect(bgm.getVolume()).toBeCloseTo(0.55);
    bgm.setVolume(1.8);
    expect(bgm.getVolume()).toBe(1);
    bgm.setVolume(-0.4);
    expect(bgm.getVolume()).toBe(0);
    bgm.setVolume(Number.NaN);
    expect(bgm.getVolume()).toBe(0);
    bgm.setMuted(true);
    expect(bgm.isMuted()).toBe(true);
    bgm.syncState({ mood: 'boss', paused: false, ducked: false, bossTelegraph: true });
    expect(bgm.getMood()).toBe('boss');
    expect(bgm.isSchedulerRunning()).toBe(false);
    expect(() => bgm.playTestPhrase()).not.toThrow();
    bgm.destroy();

    // Settings modal renders dual-track audio controls + explicit "减少屏幕震动" toggle
    const modalHtml = renderSettingsModalBody({
      open: true,
      settings: {
        ...defaultSettings(),
        bgmVolume: 65,
        bgmMuted: false,
        sfxVolume: 80,
        screenShake: false,
      },
      capturingAction: null,
      statusMessage: '',
      bgmMood: 'boss',
    });
    expect(modalHtml).toContain('data-action="settings-bgm-volume"');
    expect(modalHtml).toContain('data-action="settings-toggle-bgm"');
    expect(modalHtml).toContain('关闭配乐');
    expect(modalHtml).toContain('♪ 首领急板');
    expect(modalHtml).toContain('减少屏幕震动：开');
  });

  it('M12-1: verifies mock AudioContext unlock transition semantics, BGM node disconnect cleanup, stall recovery, and one-shot cadences', async () => {
    interface MockParam {
      value: number;
      setValueAtTime: (v: number, t: number) => void;
      linearRampToValueAtTime: (v: number, t: number) => void;
      exponentialRampToValueAtTime: (v: number, t: number) => void;
      setTargetAtTime: (v: number, t: number, tc: number) => void;
      cancelScheduledValues: (t: number) => void;
    }
    const makeParam = (): MockParam => ({
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      setTargetAtTime: () => {},
      cancelScheduledValues: () => {},
    });

    interface MockNode {
      disconnected: boolean;
      connect: () => void;
      disconnect: () => void;
    }
    interface MockOsc extends MockNode {
      type: OscillatorType;
      frequency: MockParam;
      startedAt: number | null;
      stoppedAt: number | null;
      onended: (() => void) | null;
      start: (when?: number) => void;
      stop: (when?: number) => void;
    }

    const allNodes: MockNode[] = [];
    const allOscs: MockOsc[] = [];
    const makeMockCtx = (initialState: AudioContextState = 'running') => {
      const ctx = {
        state: initialState as AudioContextState,
        currentTime: 1.0,
        destination: {},
        resume: async () => {
          ctx.state = 'running';
        },
        close: async () => {
          ctx.state = 'closed';
        },
        createGain: () => {
          const node: MockNode & { gain: MockParam } = {
            disconnected: false,
            gain: makeParam(),
            connect: () => {},
            disconnect: () => {
              node.disconnected = true;
            },
          };
          allNodes.push(node);
          return node;
        },
        createBiquadFilter: () => {
          const node: MockNode & { type: BiquadFilterType; frequency: MockParam; Q: MockParam } = {
            disconnected: false,
            type: 'lowpass',
            frequency: makeParam(),
            Q: makeParam(),
            connect: () => {},
            disconnect: () => {
              node.disconnected = true;
            },
          };
          allNodes.push(node);
          return node;
        },
        createOscillator: () => {
          const osc: MockOsc = {
            disconnected: false,
            type: 'sine',
            frequency: makeParam(),
            startedAt: null,
            stoppedAt: null,
            onended: null,
            connect: () => {},
            disconnect: () => {
              osc.disconnected = true;
            },
            start: (when = 0) => {
              osc.startedAt = when;
            },
            stop: (when = 0) => {
              osc.stoppedAt = when;
            },
          };
          allNodes.push(osc);
          allOscs.push(osc);
          return osc;
        },
      };
      return ctx;
    };

    // 1. ProceduralAudio.unlock() fires onContextReady ONCE on suspended->running even when SFX muted + externalActive=true
    const origWindow = (globalThis as { window?: unknown }).window;
    let constructedCtx: ReturnType<typeof makeMockCtx> | null = null;
    class FakeAudioContext {
      constructor() {
        constructedCtx = makeMockCtx('suspended');
        return constructedCtx as unknown as FakeAudioContext;
      }
    }
    (globalThis as { window?: unknown }).window = { AudioContext: FakeAudioContext };
    try {
      const audio = new ProceduralAudio();
      let readyCount = 0;
      let oneShotCount = 0;
      audio.setMuted(true);
      audio.setExternalActive(true);
      audio.setOnContextReady(() => {
        readyCount += 1;
      });
      audio.unlock(false, () => {
        oneShotCount += 1;
      });
      await Promise.resolve();
      expect(readyCount).toBe(1);
      expect(oneShotCount).toBe(1);
      expect(constructedCtx).not.toBeNull();

      // Subsequent already-running unlock() must NOT re-fire onContextReady, while still firing one-shot onReady
      audio.unlock(false, () => {
        oneShotCount += 1;
      });
      audio.unlock();
      expect(readyCount).toBe(1);
      expect(oneShotCount).toBe(2);
      audio.destroy();
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = origWindow;
      }
    }

    // 2. ProceduralBgm voice scheduling, onended disconnect cleanup, stall recovery, one-shot cadence & destroy
    allNodes.length = 0;
    allOscs.length = 0;
    const mockCtx = makeMockCtx('running');
    const bgm = new ProceduralBgm(() => mockCtx as unknown as AudioContext);
    bgm.syncState({ mood: 'wave', paused: false, ducked: false, bossTelegraph: false });
    expect(allOscs.length).toBeGreaterThan(0);
    for (const osc of allOscs) {
      expect(osc.startedAt).toBeGreaterThanOrEqual(mockCtx.currentTime);
      expect(osc.onended).toBeTypeOf('function');
    }

    // Simulate a 10s tab stall + transition to boss -> no notes scheduled in the past
    mockCtx.currentTime = 11.5;
    const beforeBossCount = allOscs.length;
    bgm.syncState({ mood: 'boss', paused: false, ducked: false, bossTelegraph: true });
    expect(allOscs.length).toBeGreaterThan(beforeBossCount);
    for (let i = beforeBossCount; i < allOscs.length; i++) {
      expect(allOscs[i]!.startedAt).toBeGreaterThanOrEqual(mockCtx.currentTime);
    }

    // Trigger onended for every scheduled oscillator -> all transient voice nodes (allNodes[1..]) disconnect cleanly
    for (const osc of allOscs) {
      osc.onended?.();
    }
    const masterGainNode = allNodes[0]!;
    expect(masterGainNode.disconnected).toBe(false);
    for (let i = 1; i < allNodes.length; i++) {
      expect(allNodes[i]!.disconnected).toBe(true);
    }

    // Victory ending cadence fires ONCE even across repeated syncState calls
    const beforeVictory = allOscs.length;
    bgm.syncState({ mood: 'victory', paused: false, ducked: false, bossTelegraph: false });
    const afterVictory1 = allOscs.length;
    expect(afterVictory1).toBeGreaterThan(beforeVictory);
    bgm.syncState({ mood: 'victory', paused: false, ducked: false, bossTelegraph: false });
    expect(allOscs.length).toBe(afterVictory1);

    // destroy() disconnects masterGain
    bgm.destroy();
    expect(masterGainNode.disconnected).toBe(true);
  });
});
