import type { GraphicsQuality } from '../meta/settings';

export const LOW_FPS_THRESHOLD = 38;
export const LOW_FPS_RECOVERY_THRESHOLD = 44;
export const LOW_FPS_REQUIRED_WINDOWS = 3;

export function getPeriodicUpdateTicks(quality: GraphicsQuality): number {
  if (quality === 'low') return 8;
  if (quality === 'medium') return 6;
  return 4;
}

/**
 * Returns whether cached active-wave ult previews captured at `lastPreviewTick` remain fresh
 * at `currentTick` within the active quality tier's periodic preview cadence.
 */
export function canReuseCachedUltPreviews(
  lastPreviewTick: number,
  currentTick: number,
  quality: GraphicsQuality,
): boolean {
  if (lastPreviewTick < 0 || currentTick < lastPreviewTick) return false;
  return currentTick - lastPreviewTick < getPeriodicUpdateTicks(quality);
}

/**
 * Returns whether hovering/focusing a ready slot during an active wave must compute
 * `previewUlt(focus)` on demand — either because no preview is cached for that slot yet,
 * or because dense-swarm time-slicing skipped that slot and its own timestamp is now stale.
 */
export function shouldRefreshFocusedUltPreview(
  slotPreviewTick: number,
  currentTick: number,
  quality: GraphicsQuality,
  hasCachedPreview: boolean,
): boolean {
  if (!hasCachedPreview) return true;
  return !canReuseCachedUltPreviews(slotPreviewTick, currentTick, quality);
}

export interface LowFpsState {
  readonly suggestLowQuality: boolean;
  readonly measuredFps: number;
}

/**
 * Tracks consecutive low-FPS telemetry windows during active combat waves so slow
 * hardware gets a single non-intrusive 1-click prompt to switch to 'low' (流畅省电) quality.
 */
export class LowFpsMonitor {
  private consecutiveLowWindows = 0;
  private suggested = false;
  private dismissed = false;
  private lastLowFps = 0;

  getState(): LowFpsState {
    return {
      suggestLowQuality: this.suggested && !this.dismissed,
      measuredFps: this.lastLowFps,
    };
  }

  sample(fps: number, inActiveWave: boolean, quality: GraphicsQuality): LowFpsState {
    if (quality === 'low' || this.dismissed) {
      this.consecutiveLowWindows = 0;
      this.suggested = false;
      return this.getState();
    }

    if (!inActiveWave || !Number.isFinite(fps) || fps <= 0) {
      this.consecutiveLowWindows = 0;
      return this.getState();
    }

    if (fps < LOW_FPS_THRESHOLD) {
      this.consecutiveLowWindows += 1;
      this.lastLowFps = Math.max(1, Math.round(fps));
      if (this.consecutiveLowWindows >= LOW_FPS_REQUIRED_WINDOWS) {
        this.suggested = true;
      }
    } else if (fps >= LOW_FPS_RECOVERY_THRESHOLD) {
      this.consecutiveLowWindows = 0;
    }

    return this.getState();
  }

  onQualityChanged(_quality: GraphicsQuality): LowFpsState {
    this.consecutiveLowWindows = 0;
    this.suggested = false;
    return this.getState();
  }

  dismiss(): LowFpsState {
    this.dismissed = true;
    this.suggested = false;
    this.consecutiveLowWindows = 0;
    return this.getState();
  }
}
