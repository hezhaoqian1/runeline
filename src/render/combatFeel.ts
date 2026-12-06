import type { GraphicsQuality } from '../meta/settings';
import type { UltTimingGrade } from '../sim';

export type SealStampKind = 'perfect' | 'interrupt' | 'conflict';

export function sealStampTextureKey(kind: SealStampKind): string {
  switch (kind) {
    case 'perfect':
      return 'vfx_seal_perfect';
    case 'interrupt':
      return 'vfx_seal_interrupt';
    case 'conflict':
      return 'vfx_seal_conflict';
  }
}

export function selectUltSealStamp(
  timingGrade: UltTimingGrade,
  hitCount: number,
  ultConflict: boolean,
): SealStampKind | null {
  if (hitCount <= 0) return null;
  if (ultConflict) return 'conflict';
  if (timingGrade === 'perfect') return 'perfect';
  return null;
}

/**
 * Computes non-overlapping screen coordinates for an impact chop seal:
 * - Offsets laterally so the chop never covers centered floating combat text (ev.x, ev.y - 30/-62)
 * - Flips side near left/right canvas edges and clamps Y >= 142 so top HUD / Boss bar never clip it
 */
export function computeSealStampPosition(
  kind: SealStampKind,
  eventX: number,
  eventY: number,
): { x: number; y: number } {
  const preferRight = kind === 'interrupt' || eventX < 240;
  // Flip left before x=925 and clamp <= 1012 so 76px chop seals never slip under .hud-right (x>=1058)
  const rawX = preferRight
    ? eventX > 925
      ? eventX - 84
      : eventX + 84
    : eventX - 84;
  const rawY = eventY < 185 ? eventY + 18 : eventY - 20;
  return {
    x: Math.max(96, Math.min(1012, rawX)),
    y: Math.max(142, Math.min(626, rawY)),
  };
}

/**
 * Pure chop-slam animation curve for prebaked ink-wash impact seals:
 * - 0..16% age: crisp slam-in from 1.62x -> 0.94x (cubic ease-out)
 * - 16..62% age: elastic settle 0.94x -> 1.03x at full readability (alpha 1)
 * - 62..100% age: gentle fade-out with subtle upward lift
 */
export function computeSealStampTransform(
  age: number,
  duration: number,
): { scale: number; alpha: number; offsetY: number } {
  if (duration <= 0) {
    return { scale: 1, alpha: 0, offsetY: 0 };
  }
  const t = Math.max(0, Math.min(1, age / duration));
  if (t < 0.16) {
    const p = t / 0.16;
    const ease = 1 - Math.pow(1 - p, 3);
    return {
      scale: 1.62 - 0.68 * ease,
      alpha: Math.min(1, 0.35 + 0.65 * ease),
      offsetY: -8 * (1 - ease),
    };
  }
  if (t < 0.62) {
    const p = (t - 0.16) / 0.46;
    return {
      scale: 0.94 + 0.09 * Math.sin(p * Math.PI * 0.5),
      alpha: 1,
      offsetY: -4 * p,
    };
  }
  const p = (t - 0.62) / 0.38;
  return {
    scale: 1.03 + 0.06 * p,
    alpha: Math.max(0, 1 - p * p),
    offsetY: -4 - 12 * p,
  };
}

/**
 * Quality & enemy-density cap for non-major (non-Boss, non-Elite) secondary status rims
 * (freeze crystal / burn ember / shield ward) so 400-enemy hordes stay >= 100 FPS.
 * Bosses and Elites always display their status rims regardless of budget.
 */
export function computeEnemyRimBudget(quality: GraphicsQuality, enemyCount: number): number {
  if (quality === 'low') return 0;
  if (quality === 'medium') return enemyCount > 120 ? 12 : 24;
  // Stay strictly within BattleScene prewarmed rim pool (96) and drop to 48 past 90 enemies to avoid mid-wave GameObject cliffs
  if (enemyCount > 90) return 48;
  return 96;
}

/**
 * Upfront Phaser Image pool prewarm targets per depth bucket so dense 200-400 enemy waves
 * (including flying gale_moths and high attack-speed projectile bursts) avoid mid-wave DisplayList depthSort spikes.
 */
export const BATTLE_SCENE_POOL_PREWARM = {
  groundEnemies: 360,
  flyingEnemies: 48,
  bossEnemies: 4,
  projectiles: 64,
} as const;
