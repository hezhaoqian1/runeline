import type { PuzzleTrialId, SimSnapshot } from '../sim';

export interface ModeIsolationState {
  readonly isBench400: boolean;
  readonly isCustomMode: boolean;
  readonly activePuzzleId: PuzzleTrialId | null;
  readonly isReplay: boolean;
}

/**
 * Returns true when the current session is an isolated sandbox/replay/benchmark mode
 * that MUST NOT mutate OnboardingTracker progress or display standard onboarding banners.
 */
export function isOnboardingIsolated(
  state: ModeIsolationState,
  snapshot?: Pick<SimSnapshot, 'puzzleId'>,
): boolean {
  return (
    state.isBench400 ||
    state.isCustomMode ||
    state.activePuzzleId !== null ||
    snapshot?.puzzleId !== undefined ||
    state.isReplay
  );
}

/**
 * Returns true when abandoning the current run is allowed to touch standard/daily/weekly
 * progression and ActiveRunSaveStore (strictly false in puzzle, custom, bench400, replay,
 * or already-recorded runs).
 */
export function canRecordAbandonedRun(
  state: ModeIsolationState & { readonly runRecorded: boolean },
  snapshot?: Pick<SimSnapshot, 'puzzleId'>,
): boolean {
  if (state.runRecorded) return false;
  return !isOnboardingIsolated(state, snapshot);
}
