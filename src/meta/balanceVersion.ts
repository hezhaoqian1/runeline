/**
 * Deterministic combat balance version stamped into replay share codes (`RL2-`),
 * replay JSON bundles, and saved local run records.
 *
 * History:
 * - v1 (LEGACY_BALANCE_VERSION): M0–M14-3 pre-Block-1 baseline (any legacy code/record without an explicit tag).
 * - v2: Block 1 balance tuning (9520347 / 14dd5e4 — Flame/Shield/Frost synergies, Boss ult timing, W13-30 tuning).
 * - v3: Block 2B balance tuning (084ab60 — Ascension frost control-chain resonance fix,
 *   Shield/Flame/Blade/Star retuning & setup-gated shield melt).
 * - v4: Block 3 Hero #17 `qingsuo` (617c86e — 17-hero roster expansion).
 * - v5: Block 3 Hero #18 `xueya` (34f0b6b — 18-hero roster expansion & `applyUltSlow`).
 * - v6 (CURRENT_BALANCE_VERSION): Block 3 Hero #19 `moxiao` (8afcf23 — 19-hero roster expansion).
 *
 * IMPORTANT: Whenever `src/sim/` combat balance or mechanics change in a way that alters deterministic replay
 * outcomes, increment `CURRENT_BALANCE_VERSION` by +1 so older shared replays automatically display the
 * version-mismatch notice instead of looking like a verification bug.
 */
export const LEGACY_BALANCE_VERSION = 1;
export const CURRENT_BALANCE_VERSION = 6;
export const MAX_BALANCE_VERSION = 65535;

export type BalanceVersionRelation = 'match' | 'older' | 'newer';

export function isValidBalanceVersion(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 1 &&
    v <= MAX_BALANCE_VERSION
  );
}

export function resolveBalanceVersion(v?: number): number {
  return isValidBalanceVersion(v) ? v : LEGACY_BALANCE_VERSION;
}

export function compareBalanceVersion(
  replayVersion?: number,
  currentVersion = CURRENT_BALANCE_VERSION,
): BalanceVersionRelation {
  const resolved = resolveBalanceVersion(replayVersion);
  if (resolved === currentVersion) return 'match';
  return resolved < currentVersion ? 'older' : 'newer';
}

export function formatBalanceVersionNotice(
  replayVersion?: number,
  currentVersion = CURRENT_BALANCE_VERSION,
): string | null {
  const resolved = resolveBalanceVersion(replayVersion);
  if (resolved === currentVersion) return null;
  if (resolved < currentVersion) {
    return `此回放来自旧版本，结果可能不同（平衡 v${resolved} → 当前 v${currentVersion}）`;
  }
  return `此回放来自更新版本，结果可能不同（平衡 v${resolved} ≠ 当前 v${currentVersion}）`;
}
