export type OfflineCacheStatus = 'unsupported' | 'dev' | 'installing' | 'ready' | 'error';

export interface PwaViewState {
  readonly offlineStatus: OfflineCacheStatus;
  readonly isOffline: boolean;
  readonly canInstall: boolean;
  readonly isInstalled: boolean;
}

export interface BeforeInstallPromptEventLike extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export interface ServiceWorkerRegistrationLike {
  readonly active?: { readonly state?: string } | null;
  readonly installing?: {
    readonly state?: string;
    addEventListener(type: 'statechange', listener: () => void): void;
    removeEventListener(type: 'statechange', listener: () => void): void;
  } | null;
  readonly waiting?: { readonly state?: string } | null;
  addEventListener?(type: 'updatefound', listener: () => void): void;
  removeEventListener?(type: 'updatefound', listener: () => void): void;
}

export interface PwaEnv {
  readonly isProd: boolean;
  readonly registerServiceWorker?: () => Promise<ServiceWorkerRegistrationLike>;
  readonly hasServiceWorker?: boolean;
  readonly isOnline?: () => boolean;
  readonly isStandalone?: () => boolean;
  readonly addWindowListener?: (type: string, listener: EventListener) => void;
  readonly removeWindowListener?: (type: string, listener: EventListener) => void;
}

function createBrowserPwaEnv(): PwaEnv {
  const hasWindow = typeof window !== 'undefined';
  const hasNav = typeof navigator !== 'undefined';
  const hasSw = hasNav && 'serviceWorker' in navigator && Boolean(navigator.serviceWorker);
  return {
    isProd: Boolean((import.meta as ImportMeta & { readonly env?: { readonly PROD?: boolean } }).env?.PROD),
    hasServiceWorker: hasSw,
    registerServiceWorker: hasSw
      ? () => navigator.serviceWorker.register('./sw.js', { scope: './' })
      : undefined,
    isOnline: () => (hasNav && typeof navigator.onLine === 'boolean' ? navigator.onLine : true),
    isStandalone: () =>
      Boolean(
        hasWindow &&
          (window.matchMedia?.('(display-mode: standalone)')?.matches ||
            (hasNav && (navigator as Navigator & { standalone?: boolean }).standalone)),
      ),
    addWindowListener: hasWindow
      ? (type, listener) => window.addEventListener(type, listener)
      : undefined,
    removeWindowListener: hasWindow
      ? (type, listener) => window.removeEventListener(type, listener)
      : undefined,
  };
}

/**
 * Manages Service Worker offline precache registration, desktop PWA install prompts
 * (`beforeinstallprompt` / `appinstalled`), and live online/offline status.
 */
export class PwaController {
  private readonly env: PwaEnv;
  private readonly onChange: () => void;
  private deferredPrompt: BeforeInstallPromptEventLike | null = null;
  private offlineStatus: OfflineCacheStatus = 'unsupported';
  private isOffline = false;
  private isInstalled = false;
  private destroyed = false;
  private cleanups: Array<() => void> = [];

  constructor(onChange: () => void, env: PwaEnv = createBrowserPwaEnv()) {
    this.onChange = onChange;
    this.env = env;
    this.isOffline = !(env.isOnline ? env.isOnline() : true);
    this.isInstalled = env.isStandalone ? env.isStandalone() : false;

    this.bindWindowListeners();
    this.initServiceWorker();
  }

  getState(): PwaViewState {
    return {
      offlineStatus: this.offlineStatus,
      isOffline: this.isOffline,
      canInstall: this.deferredPrompt !== null && !this.isInstalled,
      isInstalled: this.isInstalled,
    };
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredPrompt || this.isInstalled) return 'unavailable';
    const promptEvent = this.deferredPrompt;
    this.deferredPrompt = null;
    this.emitChange();
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (this.destroyed) return choice.outcome;
      if (choice.outcome === 'accepted') {
        this.isInstalled = true;
      }
      this.emitChange();
      return choice.outcome;
    } catch {
      this.emitChange();
      return 'unavailable';
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.deferredPrompt = null;
    for (let i = 0; i < this.cleanups.length; i++) {
      this.cleanups[i]!();
    }
    this.cleanups = [];
  }

  private emitChange(): void {
    if (!this.destroyed) {
      this.onChange();
    }
  }

  private bindWindowListeners(): void {
    const add = this.env.addWindowListener;
    const remove = this.env.removeWindowListener;
    if (!add || !remove) return;

    const onBeforeInstall: EventListener = (event) => {
      const promptEv = event as BeforeInstallPromptEventLike;
      if (typeof promptEv.prompt !== 'function') return;
      event.preventDefault();
      this.deferredPrompt = promptEv;
      this.emitChange();
    };
    const onAppInstalled: EventListener = () => {
      this.deferredPrompt = null;
      this.isInstalled = true;
      this.emitChange();
    };
    const onOnline: EventListener = () => {
      if (!this.isOffline) return;
      this.isOffline = false;
      this.emitChange();
    };
    const onOffline: EventListener = () => {
      if (this.isOffline) return;
      this.isOffline = true;
      this.emitChange();
    };

    add('beforeinstallprompt', onBeforeInstall);
    add('appinstalled', onAppInstalled);
    add('online', onOnline);
    add('offline', onOffline);

    this.cleanups.push(() => {
      remove('beforeinstallprompt', onBeforeInstall);
      remove('appinstalled', onAppInstalled);
      remove('online', onOnline);
      remove('offline', onOffline);
    });
  }

  private initServiceWorker(): void {
    if (!this.env.hasServiceWorker || !this.env.registerServiceWorker) {
      this.offlineStatus = 'unsupported';
      return;
    }
    if (!this.env.isProd) {
      this.offlineStatus = 'dev';
      return;
    }

    this.offlineStatus = 'installing';
    void this.env
      .registerServiceWorker()
      .then((reg) => {
        if (this.destroyed) return;
        if (reg.active || reg.waiting) {
          this.offlineStatus = 'ready';
          this.emitChange();
          return;
        }
        let detachUpdateFound: (() => void) | null = null;
        const markReady = (): void => {
          this.offlineStatus = 'ready';
          if (detachUpdateFound) {
            detachUpdateFound();
            detachUpdateFound = null;
          }
          this.emitChange();
        };
        const trackWorker = (worker: NonNullable<ServiceWorkerRegistrationLike['installing']>): void => {
          if (worker.state === 'activated' || worker.state === 'installed') {
            markReady();
            return;
          }
          if (worker.state === 'redundant') {
            if (this.offlineStatus !== 'ready') {
              this.offlineStatus = 'error';
              this.emitChange();
            }
            return;
          }
          const onStateChange = (): void => {
            if (this.destroyed) return;
            if (worker.state === 'activated' || worker.state === 'installed') {
              worker.removeEventListener('statechange', onStateChange);
              markReady();
            } else if (worker.state === 'redundant') {
              worker.removeEventListener('statechange', onStateChange);
              if (this.offlineStatus !== 'ready') {
                this.offlineStatus = 'error';
                this.emitChange();
              }
            }
          };
          worker.addEventListener('statechange', onStateChange);
          this.cleanups.push(() => worker.removeEventListener('statechange', onStateChange));
        };

        if (reg.installing) {
          trackWorker(reg.installing);
        } else if (reg.addEventListener && reg.removeEventListener) {
          const onUpdateFound = (): void => {
            if (this.destroyed || this.offlineStatus === 'ready') {
              detachUpdateFound?.();
              detachUpdateFound = null;
              return;
            }
            if (reg.installing) trackWorker(reg.installing);
          };
          reg.addEventListener('updatefound', onUpdateFound);
          detachUpdateFound = () => reg.removeEventListener?.('updatefound', onUpdateFound);
          this.cleanups.push(() => {
            detachUpdateFound?.();
            detachUpdateFound = null;
          });
        }
      })
      .catch(() => {
        if (this.destroyed) return;
        this.offlineStatus = 'error';
        this.emitChange();
      });
  }
}

export function formatPwaStatusBadge(state: PwaViewState): { readonly label: string; readonly ready: boolean } {
  if (state.isOffline && state.offlineStatus === 'ready') {
    return { label: '✓ 正在断网离线运行', ready: true };
  }
  if (state.offlineStatus === 'ready') {
    return { label: '✓ 已缓存 · 可断网游玩', ready: true };
  }
  if (state.offlineStatus === 'installing') {
    return { label: '离线资源缓存中…', ready: false };
  }
  if (state.offlineStatus === 'dev') {
    return { label: '开发模式（构建版启用离线）', ready: false };
  }
  if (state.offlineStatus === 'error') {
    return { label: '离线缓存暂不可用', ready: false };
  }
  return { label: '当前浏览器不支持离线缓存', ready: false };
}
