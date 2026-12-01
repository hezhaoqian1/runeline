import {
  DEFAULT_DIFFICULTY_ID,
  isValidPuzzleId,
  type PuzzleTrialId,
  type SimReplay,
  type SimSnapshot,
} from '../sim';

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

export type InferredReplayMode = 'puzzle' | 'weekly' | 'daily' | 'custom' | 'standard';

/**
 * Classifies a replay's display/export mode accurately so 1- or 3-mutator or
 * ascended Custom Challenge replays are labeled as Custom (奇局) rather than Weekly (周赛).
 */
export function classifyReplayRulesMode(
  replay: SimReplay,
  dailyDate?: string,
  weeklyKey?: string,
): InferredReplayMode {
  if (replay.options?.puzzleId && isValidPuzzleId(replay.options.puzzleId)) {
    return 'puzzle';
  }
  if (weeklyKey) return 'weekly';
  if (dailyDate) return 'daily';
  const muts = replay.options?.weeklyMutators;
  if (muts && muts.length > 0) {
    const diff = replay.options?.difficulty ?? DEFAULT_DIFFICULTY_ID;
    return diff === DEFAULT_DIFFICULTY_ID && muts.length === 2 ? 'weekly' : 'custom';
  }
  return 'standard';
}
