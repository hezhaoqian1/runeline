import { describe, expect, it, vi } from 'vitest';
import {
  PwaController,
  formatPwaStatusBadge,
  type BeforeInstallPromptEventLike,
  type ServiceWorkerRegistrationLike,
} from '../../src/meta/pwa';
import { defaultSettings } from '../../src/meta/settings';
import { renderSettingsModalBody } from '../../src/ui/settingsModal';

describe('M9-4: Desktop-Installable Offline PWA', () => {
  it('renders offline status badges and desktop install states in settings modal', () => {
    const readyHtml = renderSettingsModalBody({
      open: true,
      settings: defaultSettings(),
      capturingAction: null,
      statusMessage: '',
      pwa: {
        offlineStatus: 'ready',
        isOffline: true,
        canInstall: false,
        isInstalled: true,
      },
    });
    expect(readyHtml).toContain('桌面应用与离线游玩');
    expect(readyHtml).toContain('✓ 正在断网离线运行');
    expect(readyHtml).toContain('已安装为桌面应用');
  });

  it('tracks Service Worker install -> ready lifecycle, install prompts, offline events, and cleanup', async () => {
    const listeners = new Map<string, Set<EventListener>>();
    const workerListeners = new Set<() => void>();
    const fakeWorker = {
      state: 'installing',
      addEventListener: (_t: 'statechange', fn: () => void) => workerListeners.add(fn),
      removeEventListener: (_t: 'statechange', fn: () => void) => workerListeners.delete(fn),
    };
    const fakeReg: ServiceWorkerRegistrationLike = {
      active: null,
      waiting: null,
      installing: fakeWorker,
    };

    const onChange = vi.fn();
    const pwa = new PwaController(onChange, {
      isProd: true,
      hasServiceWorker: true,
      registerServiceWorker: () => Promise.resolve(fakeReg),
      isOnline: () => true,
      isStandalone: () => false,
      addWindowListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeWindowListener: (type, fn) => {
        listeners.get(type)?.delete(fn);
      },
    });

    expect(pwa.getState().offlineStatus).toBe('installing');
    await Promise.resolve();
    await Promise.resolve();

    // Transition worker to activated -> ready
    fakeWorker.state = 'activated';
    for (const fn of [...workerListeners]) fn();
    expect(pwa.getState().offlineStatus).toBe('ready');

    // Simulate offline / online transitions
    for (const fn of listeners.get('offline') ?? []) fn(new Event('offline'));
    expect(pwa.getState().isOffline).toBe(true);
    expect(formatPwaStatusBadge(pwa.getState())).toEqual({
      label: '✓ 正在断网离线运行',
      ready: true,
    });
    for (const fn of listeners.get('online') ?? []) fn(new Event('online'));
    expect(pwa.getState().isOffline).toBe(false);
    expect(formatPwaStatusBadge(pwa.getState())).toEqual({
      label: '✓ 已缓存 · 可断网游玩',
      ready: true,
    });

    // Simulate beforeinstallprompt -> user accepts installation
    const preventDefault = vi.fn();
    const promptFn = vi.fn().mockResolvedValue(undefined);
    const fakePromptEvent = {
      preventDefault,
      prompt: promptFn,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    } as unknown as BeforeInstallPromptEventLike;
    for (const fn of listeners.get('beforeinstallprompt') ?? []) fn(fakePromptEvent);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(pwa.getState().canInstall).toBe(true);

    const installHtml = renderSettingsModalBody({
      open: true,
      settings: defaultSettings(),
      capturingAction: null,
      statusMessage: '',
      pwa: pwa.getState(),
    });
    expect(installHtml).toContain('桌面应用与离线游玩');
    expect(installHtml).toContain('安装到桌面');
    expect(installHtml).toContain('✓ 已缓存 · 可断网游玩');

    const outcome = await pwa.promptInstall();
    expect(outcome).toBe('accepted');
    expect(promptFn).toHaveBeenCalledOnce();
    expect(pwa.getState().isInstalled).toBe(true);
    expect(pwa.getState().canInstall).toBe(false);

    pwa.destroy();
    expect(listeners.get('beforeinstallprompt')?.size ?? 0).toBe(0);
    expect(listeners.get('offline')?.size ?? 0).toBe(0);
  });

  it('handles dev mode, unsupported browser, and SW registration failure gracefully', async () => {
    const devPwa = new PwaController(() => {}, {
      isProd: false,
      hasServiceWorker: true,
      registerServiceWorker: () => Promise.resolve({}),
    });
    expect(devPwa.getState().offlineStatus).toBe('dev');
    expect(formatPwaStatusBadge(devPwa.getState()).ready).toBe(false);
    devPwa.destroy();

    const unsupPwa = new PwaController(() => {}, {
      isProd: true,
      hasServiceWorker: false,
    });
    expect(unsupPwa.getState().offlineStatus).toBe('unsupported');
    unsupPwa.destroy();

    const errPwa = new PwaController(() => {}, {
      isProd: true,
      hasServiceWorker: true,
      registerServiceWorker: () => Promise.reject(new Error('blocked')),
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(errPwa.getState().offlineStatus).toBe('error');
    expect(formatPwaStatusBadge(errPwa.getState()).ready).toBe(false);
    errPwa.destroy();
  });

  it('handles already-activated installing worker, redundant worker, dismissed install, appinstalled, and destroy cleanup', async () => {
    // 1. Worker already activated when registration resolves (avoids initial-state race)
    const alreadyReadyPwa = new PwaController(() => {}, {
      isProd: true,
      hasServiceWorker: true,
      registerServiceWorker: () =>
        Promise.resolve({
          installing: {
            state: 'activated',
            addEventListener: () => {},
            removeEventListener: () => {},
          },
        }),
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(alreadyReadyPwa.getState().offlineStatus).toBe('ready');
    alreadyReadyPwa.destroy();

    // 2. Redundant installing worker transitions cleanly to error
    const workerListeners = new Set<() => void>();
    const redundantWorker = {
      state: 'installing',
      addEventListener: (_t: 'statechange', fn: () => void) => workerListeners.add(fn),
      removeEventListener: (_t: 'statechange', fn: () => void) => workerListeners.delete(fn),
    };
    const redundantPwa = new PwaController(() => {}, {
      isProd: true,
      hasServiceWorker: true,
      registerServiceWorker: () => Promise.resolve({ installing: redundantWorker }),
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(workerListeners.size).toBe(1);
    redundantWorker.state = 'redundant';
    for (const fn of [...workerListeners]) fn();
    expect(redundantPwa.getState().offlineStatus).toBe('error');
    expect(workerListeners.size).toBe(0);
    redundantPwa.destroy();

    // 3. destroy() detaches pending installing worker listener & handles dismissed prompt + appinstalled
    const pendingWorkerListeners = new Set<() => void>();
    const winListeners = new Map<string, Set<EventListener>>();
    const pwa = new PwaController(() => {}, {
      isProd: true,
      hasServiceWorker: true,
      registerServiceWorker: () =>
        Promise.resolve({
          installing: {
            state: 'installing',
            addEventListener: (_t: 'statechange', fn: () => void) => pendingWorkerListeners.add(fn),
            removeEventListener: (_t: 'statechange', fn: () => void) => pendingWorkerListeners.delete(fn),
          },
        }),
      addWindowListener: (type, fn) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)!.add(fn);
      },
      removeWindowListener: (type, fn) => {
        winListeners.get(type)?.delete(fn);
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(pendingWorkerListeners.size).toBe(1);

    // Dismissed install keeps isInstalled === false; appinstalled flips isInstalled === true
    const dismissedEvent = {
      preventDefault: vi.fn(),
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'dismissed' as const }),
    } as unknown as BeforeInstallPromptEventLike;
    for (const fn of winListeners.get('beforeinstallprompt') ?? []) fn(dismissedEvent);
    expect(await pwa.promptInstall()).toBe('dismissed');
    expect(pwa.getState().isInstalled).toBe(false);
    for (const fn of winListeners.get('appinstalled') ?? []) fn(new Event('appinstalled'));
    expect(pwa.getState().isInstalled).toBe(true);

    pwa.destroy();
    expect(pendingWorkerListeners.size).toBe(0);
  });
});
