import {
  ALL_DIFFICULTY_IDS,
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  ASCENSION_AFFIX_DEFS,
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_MAP_ID,
  DIFFICULTY_DEFS,
  ENDLESS_AFFIX_DEFS,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  MAP_DEFS,
  RUNE_DEFS,
  RUNE_SLOTS,
  SYNERGY_DEFS,
  WEEKLY_MUTATOR_DEFS,
  computeProjectedHeroRange,
  getDifficultyDef,
  getEndlessCycleRange,
  getEndlessPhaseInfo,
  getHeroTerrainFit,
  getMapDef,
  getPuzzleDef,
  getTerrainBonus,
  getWaveDef,
  getWeeklyChallengeConfig,
  isValidDifficultyId,
  isValidEndlessAffixId,
  isValidEndlessPactId,
  isValidMapId,
  isValidPuzzleId,
  isValidWeeklyMutatorId,
  type DifficultyId,
  type EndlessPactId,
  type HeroId,
  type MapId,
  type PuzzleTrialId,
  type RuneId,
  type SimSnapshot,
  type UltPreview,
} from '../sim';
import { pickRecommendedDraftHero, type GuideTip } from './onboarding';
import {
  formatActiveRunPhaseLabel,
  formatSavedTimestamp,
  type ActiveRunSaveSummary,
} from '../meta/activeRunSave';
import {
  MAX_CAMPAIGN_PERFECT_ULT_SHARDS,
  computePerfectUltShardBonus,
  estimateRunInkShards,
  formatTimeUntilNextDailyReset,
  formatTimeUntilNextWeeklyReset,
  getAscensionShardMult,
  getCheapestLockedHeroCost,
  getCheapestLockedRuneCost,
  getDailyChallengeConfig,
  getDailyChallengeStats,
  getNextAscensionGoal,
  getWeeklyChallengeKey,
  getWeeklyChallengeStats,
  isDifficultyUnlocked,
  type PuzzleClearOutcome,
  type RecordRunOutcome,
  type ReplayPlayerState,
  type RunMode,
} from '../meta/storage';
import type { ReplayTimelineSummary, WaveTimelineEntry } from '../meta/replayTimeline';
import {
  REWARD_KEY_ACTIONS,
  SLOT_KEY_ACTIONS,
  formatKeyCodeLabel,
  isValidKeyAction,
  isValidQuality,
  type GraphicsQuality,
  type KeyAction,
  type KeyBindings,
} from '../meta/settings';
import {
  escapeHtml,
  isAchievementFilter,
  isCodexSubTab,
  isEnemyCodexFilter,
  isHeroCodexFilter,
  isRuneCodexFilter,
  renderMetaCodexResults,
  renderMetaModalBody,
  type AchievementFilter,
  type CodexSubTab,
  type EnemyCodexFilter,
  type HeroCodexFilter,
  type MetaModalViewState,
  type MetaTab,
  type RuneCodexFilter,
} from './metaModal';
import {
  renderSettingsModalBody,
  type SettingsModalViewState,
} from './settingsModal';
import {
  renderHotkeyCheatsheetBody,
  type HotkeyCheatsheetViewState,
} from './hotkeyCheatsheet';
import {
  isValidCustomMutatorFilter,
  renderCustomModalBody,
  type CustomModalViewState,
  type CustomMutatorFilter,
} from './customModal';
import {
  isValidPuzzleGalleryFilter,
  renderPuzzleModalBody,
  renderPuzzleModalResults,
  type PuzzleGalleryFilter,
  type PuzzleModalViewState,
} from './puzzleModal';
import {
  encodeCustomChallengeCode,
  type CustomChallengeConfig,
} from '../meta/customChallenge';
import { BGM_MOOD_LABELS } from '../audio/bgm';
import {
  RUNELINE_PNG_REPLAY_KEYWORD,
  computeRunAnalytics,
  extractPngTextChunk,
  isPngBytes,
} from '../meta/runCard';
import {
  PACT_COST_SHORT,
  computeDraftCandidatePreview,
  computeRewardDeltaChips,
  computeRewardImpact,
  formatRewardCardDisplay,
  formatRewardContextPills,
  formatRewardContextStrip,
  getRewardCardMeta,
  pickRecommendedReward,
  recommendedTerrainLabel,
  recommendedTerrainType,
  shouldHighlightNextCycleForecast,
} from './rewardPreview';
import {
  BURN_HERO_IDS,
  BURN_ULT_HERO_IDS,
  CHARGE_SHATTER_ULT_HERO_IDS,
  SHIELD_ULT_HERO_IDS,
  buildPrepSwapComparison,
  buildPrepWaveIntel,
  classifySlotGateCrescendoZone,
  classifyUltVisualUrgency,
  computeEffectiveOverchargeAmpPer10,
  computeForfeitedOverchargeEnergy,
  computeMirrorLinkPreview,
  computeModalGuideOffsetPx,
  computeOverchargeBonusPct,
  computeSlotMismatchDamageMult,
  describeActiveMapLeylineForSlot,
  describeGateCrescendoSlotChip,
  describeSlotMirrorLink,
  describeSwapFitBadge,
  evaluateBossInterruptReserve,
  evaluateLiveCrossfireUltState,
  evaluateLiveUltTactics,
  formatBossTelegraphBanner,
  formatPrepSwapHint,
  getBossBreakerHotkeys,
  getTerrainResonanceExtraRatio,
  isSlotIdealResonant,
  predictMirrorLinkBreaksAfterMove,
  predictTriBalanceAfterMove,
  resolveLiveUnlockToastPlacement,
  shouldHoldUltForBossReserve,
  summarizeComboAndResonanceWindow,
  type BossInterruptReserveSummary,
  type ComboAndResonanceSummary,
  type LiveUltTactics,
  type LiveUnlockToastPlacement,
} from './tacticalFeedback';

export interface HudCallbacks {
  readonly onStartWave: () => void;
  readonly onToggleSpeed: () => void;
  readonly onToggleMute: () => void;
  readonly onOpenSettings: () => void;
  readonly onCloseSettings: () => void;
  readonly onSetBgmVolume: (volume: number) => void;
  readonly onToggleBgmMute: () => void;
  readonly onTestBgm: () => void;
  readonly onSetVolume: (volume: number) => void;
  readonly onTestSfx: () => void;
  readonly onSetQuality: (quality: GraphicsQuality) => void;
  readonly onToggleScreenShake: () => void;
  readonly onToggleShowFps: () => void;
  readonly onToggleHighContrastSymbols: () => void;
  readonly onOpenCheatsheet: () => void;
  readonly onCloseCheatsheet: () => void;
  readonly onStartRebind: (action: KeyAction) => void;
  readonly onResetKeybindings: () => void;
  readonly onResetAllSettings: () => void;
  readonly onInstallPwa: () => void;
  readonly onExportSaveBackup: () => void;
  readonly onImportSaveBackup: (rawJson: string, fileName: string) => void;
  readonly onToggleGuide: () => void;
  readonly onDismissGuide: () => void;
  readonly onToggleDaily: () => void;
  readonly onStartDaily: () => void;
  readonly onToggleWeekly: () => void;
  readonly onStartWeekly: () => void;
  readonly onWatchWeeklyBest: (weekKey: string) => void;
  readonly onCopyWeeklyBestCode: (weekKey: string) => void;
  readonly onOpenCustomModal: () => void;
  readonly onCloseCustomModal: () => void;
  readonly onCustomSelectMap: (mapId: MapId) => void;
  readonly onCustomSelectDiff: (difficulty: DifficultyId) => void;
  readonly onCustomToggleMutator: (mutatorId: string) => void;
  readonly onCustomRandomMutators: () => void;
  readonly onCustomClearMutators: () => void;
  readonly onCustomSetSeed: (seed: number) => void;
  readonly onCustomRandomSeed: () => void;
  readonly onCustomCopyCode: () => void;
  readonly onCustomCopyLink: () => void;
  readonly onCustomApplyCode: (rawCode: string) => void;
  readonly onStartCustomChallenge: () => void;
  readonly onExitCustomMode: () => void;
  readonly onOpenPuzzleModal: () => void;
  readonly onClosePuzzleModal: () => void;
  readonly onStartPuzzleTrial: (puzzleId: PuzzleTrialId) => void;
  readonly onStartNextPuzzle: () => void;
  readonly onExitPuzzleMode: () => void;
  readonly onWatchPuzzleBest: (puzzleId: PuzzleTrialId) => void;
  readonly onCopyPuzzleBestCode: (puzzleId: PuzzleTrialId) => void;
  readonly onOpenMeta: (tab?: MetaTab, codexSubTab?: CodexSubTab) => void;
  readonly onCloseMeta: () => void;
  readonly onSwitchMetaTab: (tab: MetaTab) => void;
  readonly onSwitchCodexSubTab: (subTab: CodexSubTab) => void;
  readonly onSwitchRuneFilter: (filter: RuneCodexFilter) => void;
  readonly onSwitchAchievementFilter: (filter: AchievementFilter) => void;
  readonly onUnlockHero: (heroId: HeroId) => void;
  readonly onUnlockRune: (runeId: RuneId) => void;
  readonly onToggleUnlockAll: () => void;
  readonly onApplyPoolRestart: () => void;
  readonly onVerifyRecordedRun: (runId: string) => void;
  readonly onWatchRecordedRun: (runId: string) => void;
  readonly onCopyRecordedRunCode: (runId: string) => void;
  readonly onVerifyReplayJson: (rawJson: string) => void;
  readonly onWatchReplayInput: (rawInput: string) => void;
  readonly onLoadCurrentShareCode: () => string;
  readonly onCopyReplayInput: (rawText: string) => void;
  readonly onExportReplayFile: (rawInput: string) => void;
  readonly onImportReplayFileContent: (
    content: string,
    fileName: string,
    fromPng?: boolean,
  ) => string | null;
  readonly onWatchCurrentReplay: () => void;
  readonly onCopyCurrentReplay: () => void;
  readonly onCopyCurrentReplayLink: () => void;
  readonly onExportCurrentRunCard: () => void;
  readonly onVerifyCurrentRun: () => void;
  readonly onReplayTogglePause: () => void;
  readonly onReplayCycleSpeed: () => void;
  readonly onReplayNextWave: () => void;
  readonly onReplayJumpProblemWave: () => void;
  readonly onReplayJumpToTick: (tick: number, wave: number) => void;
  readonly onReplayRestart: () => void;
  readonly onReplaySeekRatio: (ratio: number, preserveFocus?: boolean) => void;
  readonly onReplayCopyCode: () => void;
  readonly onReplayCopyLink: () => void;
  readonly onReplayToggleAnalytics: () => void;
  readonly onReplayExportCard: () => void;
  readonly onReplayExit: () => void;
  readonly onEndJumpToWave: (tick: number, wave: number) => void;
  readonly onEnterEndless: () => void;
  readonly onSelectMap: (mapId: MapId) => void;
  readonly onSelectDifficulty: (difficulty: DifficultyId) => void;
  readonly onRestart: (newSeed: boolean) => void;
  readonly onSlotButtonClick: (slotIndex: number) => void;
  readonly onSlotButtonHover: (slotIndex: number | null) => void;
  readonly onPickDraftHero: (heroId: HeroId) => void;
  readonly onPickReward: (choiceIndex: number) => void;
  readonly onRerollReward: () => void;
  readonly onSkipReward: () => void;
  readonly onBenchClick: (benchIndex: number) => void;
  readonly onMoveToBench: (slotIndex: number) => void;
  readonly onResumeActiveRun: () => void;
  readonly onDiscardActiveRun: () => void;
  readonly onContinueResumedWave: () => void;
  readonly onWelcomeStartGuided: () => void;
  readonly onWelcomeStartFull: () => void;
  readonly onExpandDraftSetup: () => void;
  readonly onApplyLowQuality: () => void;
  readonly onDismissLowFpsSuggestion: () => void;
}

export interface HudViewOptions {
  readonly selectedSlot: number | null;
  readonly selectedBench: number | null;
  readonly hoveredSlot: number | null;
  readonly speedMultiplier: 1 | 2;
  readonly muted: boolean;
  readonly guideEnabled: boolean;
  readonly guideTip: GuideTip | null;
  readonly welcomeOpen: boolean;
  readonly firstRunGuidedDraft: boolean;
  readonly runMode: RunMode;
  readonly activeRunDailyDate: string;
  readonly activeRunWeeklyKey: string;
  readonly isCustomMode: boolean;
  readonly activeCustomConfig: CustomChallengeConfig;
  readonly customModal: CustomModalViewState;
  readonly lastPuzzleOutcome: PuzzleClearOutcome | null;
  readonly puzzleModal: PuzzleModalViewState;
  readonly activeHeroPoolCount: number;
  readonly activeRunePoolCount: number;
  readonly activeFeaturedRunes: readonly RuneId[];
  readonly sessionNewUnlockIds: ReadonlySet<string>;
  readonly liveUnlockToast: string;
  readonly lockedDifficultyNotice: string;
  readonly pendingActiveSave: ActiveRunSaveSummary | null;
  readonly resumeNotice: string;
  readonly resumeWavePaused: boolean;
  readonly lastRunOutcome: RecordRunOutcome | null;
  readonly endReplayStatus: string;
  readonly replayState: ReplayPlayerState | null;
  readonly replayTheaterNotice: string;
  readonly replayAnalyticsOpen: boolean;
  readonly runTimeline: ReplayTimelineSummary | null;
  readonly metaModal: MetaModalViewState;
  readonly settingsModal: SettingsModalViewState;
  readonly cheatsheetModal: HotkeyCheatsheetViewState;
  readonly keybindings: KeyBindings;
  readonly ultPreviews: readonly (UltPreview | null)[];
  readonly ultTactics?: readonly (LiveUltTactics | null)[];
}

interface SlotCardRefs {
  readonly button: HTMLButtonElement;
  readonly hotkeyEl: HTMLSpanElement;
  readonly mirrorEl: HTMLSpanElement;
  readonly terrainEl: HTMLSpanElement;
  readonly nameEl: HTMLSpanElement;
  readonly tagsEl: HTMLSpanElement;
  readonly ultEl: HTMLDivElement;
  readonly energyTrackEl: HTMLDivElement;
  readonly energyFillEl: HTMLDivElement;
  readonly overchargeFillEl: HTMLDivElement;
  readonly statusEl: HTMLSpanElement;
  readonly pctEl: HTMLSpanElement;
  lastRenderKey: string;
}

const REWARD_HOTKEYS = ['Q', 'W', 'E'] as const;

function formatWaveChipTooltip(w: WaveTimelineEntry, mode: 'end' | 'replay'): string {
  const parts: string[] = [`第 ${w.wave} 波「${w.name}」`];
  if (w.bossName) parts.push(`首领：${w.bossName}`);
  parts.push(`用时 ${w.durationSec.toFixed(1)}s`);
  if (w.ultCasts > 0) {
    parts.push(`绝机 ${w.perfectUlts}/${w.ultCasts}`);
  }
  if (w.bossInterrupts > 0) {
    parts.push(`破招 ${w.bossInterrupts} 次`);
  }
  if (w.bossSkillsUninterrupted > 0) {
    parts.push(`未断首领技 ${w.bossSkillsUninterrupted} 次`);
  }
  if (w.hpLost > 0) {
    const detail: string[] = [];
    if (w.enemiesLeaked > 0) detail.push(`漏怪 ${w.enemiesLeaked}`);
    if (w.bossHpShock > 0) detail.push(`首领震门 -${w.bossHpShock}`);
    parts.push(`掉血 -${w.hpLost} 命${detail.length > 0 ? `（${detail.join(' / ')}）` : ''}`);
  } else if (w.enemiesLeaked > 0) {
    parts.push(`护盾挡住 ${w.enemiesLeaked} 漏怪`);
  } else if (w.cleared) {
    parts.push('零掉血');
  }
  if (w.defeatedHere) {
    parts.push('本波失守');
  }
  parts.push(mode === 'end' ? '点击原帧复盘此波' : '点击跳转至此波');
  return parts.join(' · ');
}

export function renderWaveTimelineHtml(
  timeline: ReplayTimelineSummary | null,
  mode: 'end' | 'replay',
  currentWave?: number,
): string {
  if (!timeline || timeline.waves.length === 0) return '';
  const summaryParts: string[] = [`共 ${timeline.waves.length} 波`];
  if (timeline.problemWaves.length > 0) {
    const hpPart = timeline.totalHpLost > 0 ? `-${timeline.totalHpLost} 命` : '含失守波';
    const leakPart = timeline.totalLeaks > 0 ? ` · ${timeline.totalLeaks} 漏怪` : '';
    summaryParts.push(`掉血/失守 ${timeline.problemWaves.length} 波（${hpPart}${leakPart}）`);
  } else {
    summaryParts.push('全程零掉血');
  }
  if (timeline.totalBossInterrupts > 0) {
    summaryParts.push(`破招 ${timeline.totalBossInterrupts} 次`);
  }

  let ctaHtml = '';
  if (timeline.worstProblemWave) {
    const w = timeline.worstProblemWave;
    const badge = w.hpLost > 0 ? `(-${w.hpLost}命)` : '(失守)';
    const prefix = mode === 'end' ? '⚠ 复盘最大掉血波' : '⚠ 跳至最大掉血波';
    ctaHtml = `<button class="hud-btn mini-btn wave-jump-cta problem" type="button" data-jump-wave-tick="${w.startTick}" data-jump-wave="${w.wave}" title="${escapeHtml(formatWaveChipTooltip(w, mode))}">${prefix} W${w.wave} ${badge}</button>`;
  } else if (timeline.bossWaves.length > 0) {
    const b = timeline.bossWaves[0]!;
    const prefix = mode === 'end' ? '👑 复盘首领波' : '👑 跳至首领波';
    ctaHtml = `<button class="hud-btn mini-btn wave-jump-cta boss" type="button" data-jump-wave-tick="${b.startTick}" data-jump-wave="${b.wave}" title="${escapeHtml(formatWaveChipTooltip(b, mode))}">${prefix} W${b.wave}</button>`;
  }

  const chipsHtml = timeline.waves
    .map((w) => {
      const classes = ['wave-chip'];
      if (w.defeatedHere) classes.push('is-defeat');
      else if (w.hpLost > 0) classes.push('is-leak');
      else if (w.cleared) classes.push('is-clean');
      if (w.isBossWave) classes.push('is-boss');
      if (mode === 'replay' && currentWave === w.wave) classes.push('is-current');

      let tagHtml = '';
      if (w.defeatedHere) {
        tagHtml = `<span class="wave-chip-tag defeat">${w.hpLost > 0 ? `-${w.hpLost} 失` : '失守'}</span>`;
      } else if (w.hpLost > 0) {
        tagHtml = `<span class="wave-chip-tag leak">-${w.hpLost}</span>`;
      } else if (w.bossInterrupts > 0) {
        tagHtml = `<span class="wave-chip-tag break">破${w.bossInterrupts}</span>`;
      }
      const bossIcon = w.isBossWave ? '<span class="wave-chip-boss">👑</span>' : '';
      return `<button class="${classes.join(' ')}" type="button" data-jump-wave-tick="${w.startTick}" data-jump-wave="${w.wave}" title="${escapeHtml(formatWaveChipTooltip(w, mode))}">${bossIcon}<span>W${w.wave}</span>${tagHtml}</button>`;
    })
    .join('');

  return `<div class="wave-timeline-section" data-role="wave-timeline-section">
    <div class="wave-timeline-head">
      <span class="wave-timeline-summary"><strong>分波战况</strong> · ${escapeHtml(summaryParts.join(' · '))}</span>
      ${ctaHtml}
    </div>
    <div class="wave-timeline-grid" data-role="wave-timeline-grid">${chipsHtml}</div>
  </div>`;
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly abortController = new AbortController();

  private readonly tierPillEl: HTMLElement;
  private readonly waveEl: HTMLElement;
  private readonly hpPillEl: HTMLElement;
  private readonly hpTextEl: HTMLElement;
  private readonly enemyCountEl: HTMLElement;
  private readonly seedEl: HTMLElement;
  private readonly startWaveBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly cheatsheetBtn: HTMLButtonElement;
  private readonly guideBtn: HTMLButtonElement;
  private readonly dailyBtn: HTMLButtonElement;
  private readonly weeklyBtn: HTMLButtonElement;
  private readonly puzzleBtn: HTMLButtonElement;
  private readonly metaBtn: HTMLButtonElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly prepStripEl: HTMLElement;
  private readonly prepWaveIntelEl: HTMLElement;
  private readonly endlessStripEl: HTMLElement;
  private readonly weeklyStripEl: HTMLElement;
  private readonly puzzleStripEl: HTMLElement;
  private readonly fpsPillEl: HTMLElement;
  private readonly lowFpsBannerEl: HTMLElement;
  private readonly lowFpsTextEl: HTMLElement;
  private readonly guideBannerEl: HTMLElement;
  private readonly guideBadgeEl: HTMLElement;
  private readonly guideTitleEl: HTMLElement;
  private readonly guideTextEl: HTMLElement;
  private readonly guideActionBtn: HTMLButtonElement;
  private readonly liveUnlockToastEl: HTMLElement;
  private readonly bossBarEl: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossReserveEl: HTMLElement;
  private readonly bossNumbersEl: HTMLElement;
  private readonly bossHpFillEl: HTMLElement;
  private readonly bossShieldFillEl: HTMLElement;
  private readonly bossThresholdLayerEl: HTMLElement;
  private readonly bossTelegraphEl: HTMLElement;
  private readonly waveStatusDockEl: HTMLElement;
  private readonly resonancePillEl: HTMLElement;
  private readonly resonanceTimeEl: HTMLElement;
  private readonly resonanceFillEl: HTMLElement;
  private readonly resonanceSubEl: HTMLElement;
  private readonly setupWindowPillEl: HTMLElement;
  private readonly setupWindowTimeEl: HTMLElement;
  private readonly setupWindowFillEl: HTMLElement;
  private readonly setupWindowSubEl: HTMLElement;
  private readonly crossfirePillEl: HTMLElement;
  private readonly crossfireTitleEl: HTMLElement;
  private readonly crossfireTimeEl: HTMLElement;
  private readonly crossfireFillEl: HTMLElement;
  private readonly crossfireSubEl: HTMLElement;
  private readonly crossfireAsChipEl: HTMLElement;
  private readonly hudRightEl: HTMLElement;
  private readonly synergyListEl: HTMLElement;
  private readonly runeCountEl: HTMLElement;
  private readonly runeTrayEl: HTMLElement;
  private readonly inspectorEl: HTMLElement;
  private readonly benchBarEl: HTMLElement;
  private readonly slotCards: SlotCardRefs[] = [];

  private readonly welcomeBackdropEl: HTMLElement;
  private readonly welcomeStartBtn: HTMLButtonElement;

  private readonly draftBackdropEl: HTMLElement;
  private readonly draftScrollEl: HTMLElement;
  private readonly draftTitleEl: HTMLElement;
  private readonly draftProgressEl: HTMLElement;
  private readonly draftPoolPillEl: HTMLElement;
  private readonly draftShardsPillEl: HTMLButtonElement;
  private readonly draftUnlocksBtn: HTMLButtonElement;
  private readonly draftMapBarEl: HTMLElement;
  private readonly draftResumeEl: HTMLElement;
  private readonly draftCardsEl: HTMLElement;
  private readonly draftPreviewEl: HTMLElement;

  private readonly resumePauseEl: HTMLElement;
  private readonly resumePauseTitleEl: HTMLElement;
  private readonly resumePauseSubEl: HTMLElement;

  private readonly rewardBackdropEl: HTMLElement;
  private readonly rewardScrollEl: HTMLElement;
  private readonly rewardTitleEl: HTMLElement;
  private readonly rewardSubEl: HTMLElement;
  private readonly rewardContextEl: HTMLElement;
  private readonly rewardCardsEl: HTMLElement;
  private readonly rewardRerollBtn: HTMLButtonElement;
  private readonly rewardRunesCodexBtn: HTMLButtonElement;

  private readonly modalEl: HTMLElement;
  private readonly modalTitleEl: HTMLElement;
  private readonly modalSubEl: HTMLElement;
  private readonly modalUnlocksEl: HTMLElement;
  private readonly modalStatsEl: HTMLElement;
  private readonly modalHeroesEl: HTMLElement;
  private readonly modalReplayStatusEl: HTMLElement;
  private readonly enterEndlessBtn: HTMLButtonElement;
  private readonly nextPuzzleBtn: HTMLButtonElement;
  private readonly puzzleGalleryBtn: HTMLButtonElement;
  private readonly replaySameBtn: HTMLButtonElement;
  private readonly replayNewBtn: HTMLButtonElement;
  private readonly endOpenUnlocksBtn: HTMLButtonElement;
  private readonly endOpenMetaBtn: HTMLButtonElement;

  private readonly metaBackdropEl: HTMLElement;
  private readonly metaBodyEl: HTMLElement;
  private readonly metaTabBtns: HTMLButtonElement[] = [];

  private readonly settingsBackdropEl: HTMLElement;
  private readonly settingsBodyEl: HTMLElement;
  private readonly customBackdropEl: HTMLElement;
  private readonly customBodyEl: HTMLElement;
  private readonly draftCustomBtn: HTMLButtonElement;
  private readonly puzzleBackdropEl: HTMLElement;
  private readonly puzzleBodyEl: HTMLElement;
  private readonly draftPuzzlesBtn: HTMLButtonElement;
  private readonly cheatsheetBackdropEl: HTMLElement;
  private readonly cheatsheetBodyEl: HTMLElement;
  private readonly replayBarEl: HTMLElement;
  private readonly replayLabelEl: HTMLElement;
  private readonly replayActionEl: HTMLElement;
  private readonly replayHashEl: HTMLElement;
  private readonly replayNoticeEl: HTMLElement;
  private readonly replayVersionWarnEl: HTMLElement;
  private readonly replayTimeEl: HTMLElement;
  private readonly replayPauseBtn: HTMLButtonElement;
  private readonly replaySpeedBtn: HTMLButtonElement;
  private readonly replayNextWaveBtn: HTMLButtonElement;
  private readonly replayJumpProblemBtn: HTMLButtonElement;
  private readonly replayTimelineEl: HTMLElement;
  private readonly replayTimelineMarkersEl: HTMLElement;
  private readonly replayMarkerLegendEl: HTMLElement;
  private readonly replayTimelineFillEl: HTMLElement;
  private readonly replayTimelineThumbEl: HTMLElement;
  private readonly replayAnalyticsBtn: HTMLButtonElement;
  private readonly replayAnalyticsEl: HTMLElement;
  private readonly replayFileInputEl: HTMLInputElement;
  private readonly saveBackupInputEl: HTMLInputElement;

  private lastTopKey = '';
  private lastEnemyCountText = '';
  private lastModeStripKey = '';
  private lastTopLayout: { hasModeStrip: boolean; hasPrepStrip: boolean } = {
    hasModeStrip: false,
    hasPrepStrip: false,
  };
  private lastPrepWaveIntelKey = '';
  private lastGuideKey = '';
  private lastUnlockToastKey = '';
  private lastBossKey = '';
  private lastResonanceKey = '';
  private lastSetupWindowKey = '';
  private lastCrossfireKey = '';
  private lastResonanceVisible = false;
  private lastSetupWindowVisible = false;
  private lastCrossfireVisible = false;
  private lastWaveDockKey = '';
  private lastSynergyKey = '';
  private lastRuneKey = '';
  private lastInspectorKey = '';
  private inspectorStatsEl: HTMLElement | null = null;
  private lastInspectorStatsText = '';
  private lastBenchKey = '';
  private lastWelcomeKey = '';
  private lastDraftKey = '';
  private discardConfirmSaveAt: number | null = null;
  private puzzleGalleryFilter: PuzzleGalleryFilter = 'all';
  private puzzleSearchQuery = '';
  private puzzleSearchComposing = false;
  private lastPuzzleState: PuzzleModalViewState | null = null;
  private heroCodexFilter: HeroCodexFilter = 'all';
  private enemyCodexFilter: EnemyCodexFilter = 'all';
  private metaSearchQuery = '';
  private metaSearchComposing = false;
  private lastMetaSubTab: CodexSubTab = 'heroes';
  private lastMetaState: MetaModalViewState | null = null;
  private customMutatorFilter: CustomMutatorFilter = 'all';
  private lastCustomState: CustomModalViewState | null = null;
  private lastResumePauseKey = '';
  private lastRewardKey = '';
  private lastModalKey = '';
  private lastMetaKey = '';
  private lastSettingsKey = '';
  private lastReplayBarKey = '';
  private lastReplayMarkersKey = '';
  private lastReplayAnalyticsKey = '';
  private lastReplayAnalyticsTick = -1;
  private replayScrubbing = false;
  private replayScrubPointerId: number | null = null;
  private lastReplayProgressRatio = 0;
  private lastReplayElapsedSec = 0;
  private lastReplayTotalSec = 0;
  private lastSettingsStructKey = '';
  private lastCustomKey = '';
  private lastCustomStructKey = '';
  private lastPuzzleKey = '';
  private lastPuzzleStripId: PuzzleTrialId | null = null;
  private lastCheatsheetKey = '';
  private isSettingsCapturing = false;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    const { signal } = this.abortController;

    root.innerHTML = `
      <div class="hud-top hud-panel">
        <div class="brand-group">
          <span class="brand-seal">符阵一线</span>
          <span class="stat-pill tier-pill tier-normal" data-role="tier-pill">1层·寻常</span>
          <span class="stat-pill" data-role="wave">第 1 / 30 波</span>
          <span class="stat-pill" data-role="hp-pill">阵眼 <span data-role="hp">20 / 20</span></span>
          <span class="stat-pill" data-role="enemies">山魅 0</span>
        </div>
        <div class="controls-group">
          <span class="seed-badge" data-role="seed"></span>
          <button class="hud-btn primary" type="button" data-action="start-wave">开始波次 [空格]</button>
          <button class="hud-btn" type="button" data-action="speed">1×</button>
          <button class="hud-btn" type="button" data-action="open-settings" title="音量、画质与快捷键设置">设置</button>
          <button class="hud-btn cheatsheet-btn" type="button" data-action="open-cheatsheet" title="快捷键速查表与高对比符号图例 [?]" aria-label="快捷键速查表">?</button>
          <button class="hud-btn" type="button" data-action="guide" title="开启或关闭新手指引">指引</button>
          <button class="hud-btn" type="button" data-action="daily" title="每日固定种子挑战（全图鉴公平池）">每日</button>
          <button class="hud-btn" type="button" data-action="weekly" title="每周特殊规则挑战（固定周种子 + 双规则 + 回放复核最佳）">周赛</button>
          <button class="hud-btn" type="button" data-action="open-puzzles" title="残局演武：${ALL_PUZZLE_IDS.length} 关原创战术解谜，每关首通获赠局外墨晶">演武</button>
          <button class="hud-btn" type="button" data-action="open-meta" title="最高波次、通关阵容、图鉴解锁与回放校验">战绩</button>
          <button class="hud-btn" type="button" data-action="restart">重开</button>
        </div>
      </div>

      <div class="endless-affix-strip hud-panel hidden" data-role="endless-affix-strip"></div>
      <div class="weekly-rules-strip hud-panel hidden" data-role="weekly-rules-strip"></div>
      <div class="puzzle-objective-strip hud-panel hidden" data-role="puzzle-objective-strip"></div>
      <div class="prep-strip" data-role="prep-strip"></div>
      <div class="prep-wave-intel hud-panel hidden" data-role="prep-wave-intel"></div>
      <div class="fps-pill hidden" data-role="fps-pill">60 FPS</div>
      <div class="low-fps-suggest hud-panel hidden" data-role="low-fps-suggest">
        <span data-role="low-fps-text">⚡ 帧率偏低</span>
        <button class="hud-btn primary mini-btn" type="button" data-action="apply-low-quality">切流畅省电</button>
        <button class="hud-btn mini-btn" type="button" data-action="dismiss-low-fps" title="忽略提示">×</button>
      </div>
      <div class="hud-font-prewarm" aria-hidden="true"><span>✦★⚡⚠✓⇄×◆▲●△◇○⚑🛡0123456789连招破招绝机断冲起手</span><b>✦★⚡⚠✓⇄×◆▲●△◇○⚑🛡0123456789连招破招绝机断冲起手</b></div>

      <div class="guide-banner hud-panel hidden" data-role="guide-banner">
        <span class="guide-badge" data-role="guide-badge"></span>
        <div class="guide-body">
          <strong class="guide-title" data-role="guide-title"></strong>
          <span class="guide-text" data-role="guide-text"></span>
        </div>
        <button class="hud-btn primary mini-btn guide-action-btn hidden" type="button" data-action="guide-primary-action"></button>
        <button class="hud-btn mini-btn guide-dismiss" type="button" data-action="dismiss-guide">跳过指引</button>
      </div>

      <div class="live-unlock-toast hud-panel hidden" data-role="live-unlock-toast"></div>

      <div class="boss-bar hud-panel hidden" data-role="boss-bar">
        <div class="boss-head">
          <span class="boss-name" data-role="boss-name"></span>
          <span class="boss-reserve-chip hidden" data-role="boss-reserve"></span>
          <span class="boss-nums" data-role="boss-nums"></span>
        </div>
        <div class="boss-track">
          <div class="boss-hp-fill" data-role="boss-hp"></div>
          <div class="boss-shield-fill" data-role="boss-shield"></div>
          <div class="boss-threshold-layer" data-role="boss-thresholds"></div>
        </div>
        <div class="boss-telegraph hidden" data-role="boss-telegraph"></div>
      </div>

      <div class="wave-status-dock hidden" data-role="wave-status-dock">
        <div class="resonance-pill hud-panel hidden" data-role="resonance-pill">
          <div class="resonance-head">
            <span class="resonance-title">灵脉震荡</span>
            <span class="resonance-time" data-role="resonance-time">0.0s</span>
          </div>
          <div class="resonance-track">
            <div class="resonance-fill" data-role="resonance-fill"></div>
          </div>
          <div class="resonance-sub" data-role="resonance-sub">仅连招 / 首领断技免冲突</div>
        </div>

        <div class="setup-window-pill hud-panel hidden" data-role="setup-window-pill">
          <div class="setup-window-head">
            <span class="setup-window-title">✦ 连招印记窗</span>
            <span class="setup-window-time" data-role="setup-window-time">0.0s</span>
          </div>
          <div class="setup-window-track">
            <div class="setup-window-fill" data-role="setup-window-fill"></div>
          </div>
          <div class="setup-window-sub" data-role="setup-window-sub"></div>
        </div>

        <div class="crossfire-pill hud-panel hidden" data-role="crossfire-pill">
          <div class="crossfire-head">
            <span class="crossfire-title" data-role="crossfire-title">⇄ 连阵接力窗</span>
            <span class="crossfire-as-chip hidden" data-role="crossfire-as-chip"></span>
            <span class="crossfire-time" data-role="crossfire-time">0.0s</span>
          </div>
          <div class="crossfire-track">
            <div class="crossfire-fill" data-role="crossfire-fill"></div>
          </div>
          <div class="crossfire-sub" data-role="crossfire-sub"></div>
        </div>
      </div>

      <aside class="hud-right">
        <section class="synergy-box hud-panel">
          <div class="panel-heading"><span>羁绊进度</span><span>2 / 4 / 6</span></div>
          <div class="synergy-list" data-role="synergies"></div>
        </section>
        <section class="rune-box hud-panel">
          <div class="panel-heading"><span>已获符文</span><span data-role="rune-count">0</span></div>
          <div class="rune-tray" data-role="runes"></div>
        </section>
        <section class="inspector-box hud-panel" data-role="inspector"></section>
      </aside>

      <div class="bench-bar hud-panel hidden" data-role="bench"></div>
      <div class="replay-theater-bar hud-panel hidden" data-role="replay-theater-bar">
        <div class="replay-bar-top">
          <span class="replay-seal">回放观战</span>
          <span class="replay-bar-label" data-role="replay-label"></span>
          <span class="replay-bar-action" data-role="replay-action"></span>
          <span class="replay-bar-hash hidden" data-role="replay-hash"></span>
          <span class="replay-bar-notice hidden" data-role="replay-notice"></span>
          <span class="replay-marker-legend hidden" data-role="replay-marker-legend"></span>
          <span class="replay-bar-time" data-role="replay-time">00:00 / 00:00</span>
        </div>
        <div class="replay-version-warn hidden" data-role="replay-version-warn" role="status"></div>
        <div class="replay-bar-controls">
          <button class="hud-btn primary mini-btn" type="button" data-action="replay-toggle-pause">⏸ 暂停 [空格]</button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-speed">1×</button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-next-wave" title="跳至下一波开战 [→ / N]">⏭ 下一波</button>
          <button class="hud-btn mini-btn hidden" type="button" data-action="replay-jump-problem"></button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-restart" title="从头播放 [R]">↻ 重播</button>
          <div class="replay-timeline" data-role="replay-timeline" role="slider" aria-label="回放进度条" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0" title="点击或拖动进度条跳转（方向键 ←/→ 微调）">
            <div class="replay-timeline-fill" data-role="replay-timeline-fill"></div>
            <div class="replay-timeline-markers" data-role="replay-timeline-markers"></div>
            <div class="replay-timeline-thumb" data-role="replay-timeline-thumb"></div>
          </div>
          <button class="hud-btn mini-btn" type="button" data-action="replay-toggle-analytics" title="展开/收起实时英雄伤害复盘">📊 复盘</button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-export-card" title="导出带可用 RL2 分享码的宣纸战绩图 PNG">🖼 战绩图</button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-copy-code" title="复制本局紧凑 RL2 分享码">📋 分享码</button>
          <button class="hud-btn mini-btn" type="button" data-action="replay-copy-link" title="复制点开即自动观战的网页分享链接">🔗 链接</button>
          <button class="hud-btn mini-btn danger-btn" type="button" data-action="replay-exit" title="退出回放观战返回当前对局 [Esc]">✕ 退出</button>
        </div>
      </div>
      <div class="replay-analytics-card hud-panel hidden" data-role="replay-analytics-card"></div>
      <input class="replay-file-input" type="file" accept=".runeline,.json,.txt,.png" data-role="replay-file-input" hidden />
      <input class="replay-file-input" type="file" accept=".json,.runeline-save" data-role="save-backup-input" hidden />
      <div class="hud-bottom" data-role="slots"></div>

      <div class="resume-pause-overlay hidden" data-role="resume-pause-overlay">
        <div class="resume-pause-card hud-panel">
          <div class="resume-pause-title" data-role="resume-pause-title">⏸ 已恢复战中存档</div>
          <div class="resume-pause-sub" data-role="resume-pause-sub"></div>
          <button class="hud-btn primary" type="button" data-action="continue-resumed-wave">▶ 继续战斗 [空格]</button>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="welcome-modal">
        <div class="choice-scroll welcome-scroll" data-role="welcome-scroll">
          <div class="welcome-head">
            <span class="brand-seal welcome-seal">符阵一线</span>
            <div class="welcome-title-group">
              <h2>欢迎来到青崖山径 · 首局指南</h2>
              <div class="choice-sub">水墨国风单线符阵塔防 · 三步上手，五分钟打通第一关</div>
            </div>
            <button class="hud-btn mini-btn" type="button" data-action="welcome-open-settings" title="调整音量、画质与快捷键">设置</button>
          </div>
          <div class="welcome-steps-grid">
            <div class="welcome-step-card">
              <div class="welcome-step-num">① 开局点将 · 凑齐羁绊</div>
              <p>从 5 位英雄里挑选 <b>3 位首发</b>。优先选带<b>相同标签</b>（如双锋、双焰）的英雄立刻点亮 2 阶羁绊；同名集齐 3 个自动升星。</p>
            </div>
            <div class="welcome-step-card">
              <div class="welcome-step-num">② 三地形摆位 · 随时换</div>
              <p>每波开战前点击英雄可互换符位：<b>高台</b>加射程并防空、<b>隘口</b>加范围伤、<b>泉眼</b>加回能，跟着绿标「绝配」放即可。</p>
            </div>
            <div class="welcome-step-card">
              <div class="welcome-step-num">③ 自动迎敌 · 手控绝机</div>
              <p>英雄自动普攻蓄能，满 100% 别急乱放——等聚怪或首领红警出现<b>「★破阵绝机」</b>再按大招键，享受爆发增伤与返能！</p>
            </div>
          </div>
          <div class="welcome-footer">
            <button class="hud-btn primary welcome-cta" type="button" data-action="welcome-start-guided">开始首局教学 [空格]</button>
            <button class="hud-btn" type="button" data-action="welcome-start-full">老玩家 · 自选山道与难度</button>
          </div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="draft-modal">
        <div class="choice-scroll draft-scroll" data-role="draft-scroll">
          <div class="choice-header">
            <div>
              <h2 data-role="draft-title">开局点将 · 五选三</h2>
              <div class="choice-sub" data-role="draft-progress">请选择 3 名首发英雄（可按 1~5 键快速点选）</div>
            </div>
            <div class="draft-header-right">
              <div class="draft-pool-row">
                <button class="draft-shards-pill" type="button" data-role="draft-shards-pill" data-action="draft-open-shards"></button>
                <span class="draft-pool-pill" data-role="draft-pool-pill"></span>
                <button class="hud-btn mini-btn" type="button" data-role="draft-puzzles-btn" data-action="draft-open-puzzles" title="残局演武：${ALL_PUZZLE_IDS.length} 关原创战术解谜，每关首通赠墨晶">⚔ 演武</button>
                <button class="hud-btn mini-btn" type="button" data-role="draft-custom-btn" data-action="draft-open-custom" title="自由组合种子、山道、飞升与 0~3 条特殊规则，生成题面码发给好友挑战">⚙ 奇局</button>
                <button class="hud-btn mini-btn" type="button" data-action="draft-open-unlocks">英雄图鉴</button>
                <button class="hud-btn mini-btn" type="button" data-action="draft-open-settings" title="音量、画质与快捷键设置">设置</button>
              </div>
              <div class="draft-syn-preview" data-role="draft-preview"></div>
            </div>
          </div>
          <div class="draft-resume-slot hidden" data-role="draft-resume"></div>
          <div class="draft-map-bar" data-role="draft-map-bar"></div>
          <div class="draft-grid" data-role="draft-cards"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="reward-modal" role="dialog" aria-modal="true" aria-labelledby="reward-modal-title">
        <div class="choice-scroll reward-scroll" data-role="reward-scroll">
          <div class="choice-header">
            <div>
              <h2 id="reward-modal-title" data-role="reward-title">破敌赏符 · 三选一</h2>
              <div class="choice-sub" data-role="reward-sub">两秒看清构筑变化 · 点击或按 [Q / W / E 或 1 / 2 / 3] 选取</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn" type="button" data-action="reward-open-runes">符文图鉴</button>
              <button class="hud-btn" type="button" data-action="reroll-reward">重随 [R]</button>
              <button class="hud-btn" type="button" data-action="skip-reward">跳过</button>
            </div>
          </div>
          <div class="reward-context-strip" data-role="reward-context"></div>
          <div class="reward-grid" data-role="reward-cards"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="modal">
        <div class="modal-scroll">
          <h2 data-role="modal-title"></h2>
          <div data-role="modal-sub"></div>
          <div class="modal-unlocks hidden" data-role="modal-unlocks"></div>
          <div class="modal-stats" data-role="modal-stats"></div>
          <div class="modal-heroes" data-role="modal-heroes"></div>
          <div class="modal-replay-bar">
            <button class="hud-btn mini-btn" type="button" data-action="watch-current-replay">▶ 观看回放</button>
            <button class="hud-btn mini-btn" type="button" data-action="copy-replay">复制分享码</button>
            <button class="hud-btn mini-btn" type="button" data-action="copy-replay-link" title="复制点开即自动观战的网页分享链接">🔗 复制链接</button>
            <button class="hud-btn mini-btn" type="button" data-action="export-run-card" title="生成含完整可用 RL2 分享码的宣纸水墨战绩图 PNG">🖼 战绩图 PNG</button>
            <button class="hud-btn mini-btn" type="button" data-action="verify-current">校验本局回放</button>
            <span class="modal-replay-status" data-role="modal-replay-status"></span>
          </div>
          <div class="modal-actions">
            <button class="hud-btn endless-btn hidden" type="button" data-action="enter-endless">续战无尽（第 31+ 波）</button>
            <button class="hud-btn primary hidden" type="button" data-action="puzzle-next">▶ 下一关残局</button>
            <button class="hud-btn hidden" type="button" data-action="puzzle-gallery">⚔ 全部残局</button>
            <button class="hud-btn primary" type="button" data-action="replay-same">同种子重战</button>
            <button class="hud-btn" type="button" data-action="replay-new">换种子开局</button>
            <button class="hud-btn" type="button" data-action="end-open-unlocks">查看图鉴</button>
            <button class="hud-btn" type="button" data-action="end-open-meta">查看战绩</button>
          </div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="meta-modal">
        <div class="choice-scroll meta-scroll">
          <div class="choice-header">
            <div>
              <h2>山径纪略 · 战绩与图鉴</h2>
              <div class="choice-sub">本地存档 · 局外渐进解锁 · 每日固定种子与 60Hz 确定性回放观战</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn" type="button" data-meta-tab="records">总览与战绩</button>
              <button class="hud-btn" type="button" data-meta-tab="unlocks">图鉴与成就</button>
              <button class="hud-btn" type="button" data-meta-tab="replay">回放与分享</button>
              <button class="hud-btn" type="button" data-action="close-meta">关闭 [Esc]</button>
            </div>
          </div>
          <div class="meta-body" data-role="meta-body"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="settings-modal">
        <div class="choice-scroll settings-scroll" data-role="settings-scroll">
          <div class="choice-header">
            <div>
              <h2>游戏设置 · 音量 / 画质 / 按键</h2>
              <div class="choice-sub">所有选项自动保存至本地，打开设置时战局自动暂停</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn" type="button" data-action="settings-reset-all">恢复全部默认</button>
              <button class="hud-btn primary" type="button" data-action="close-settings">完成 [Esc]</button>
            </div>
          </div>
          <div class="settings-body" data-role="settings-body"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="custom-modal">
        <div class="choice-scroll custom-scroll" data-role="custom-scroll">
          <div class="choice-header">
            <div>
              <h2>自定义奇局工坊 · 自由出题与沙盒演武</h2>
              <div class="choice-sub">自由搭配种子、山道、飞升与 0–3 条周赛规则，复制 RLC 题面码即可与好友同题开打</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn primary" type="button" data-action="custom-start-run">▶ 启动自定奇局</button>
              <button class="hud-btn" type="button" data-action="close-custom">关闭 [Esc]</button>
            </div>
          </div>
          <div class="custom-body" data-role="custom-body"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="puzzle-modal">
        <div class="choice-scroll puzzle-scroll" data-role="puzzle-scroll">
          <div class="choice-header">
            <div>
              <h2>${formatPuzzleModalTitle()}</h2>
              <div class="choice-sub">1–2 波精调实战残局 · 检验地形换位、冰火连招、红警破招、跨岸镜映、山道地脉与奇局规则 · 首通即赠墨晶</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn primary" type="button" data-action="close-puzzle">关闭 [Esc]</button>
            </div>
          </div>
          <div class="puzzle-body" data-role="puzzle-body"></div>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-role="cheatsheet-modal">
        <div class="choice-scroll cheatsheet-scroll" data-role="cheatsheet-scroll">
          <div class="choice-header">
            <div>
              <h2>快捷键速查与三色符号图例</h2>
              <div class="choice-sub">按 [?] 随时呼出或关闭 · 所有改键实时同步 · 支持一键开启高对比形状符号</div>
            </div>
            <div class="choice-actions-inline">
              <button class="hud-btn primary" type="button" data-action="close-cheatsheet">关闭 [Esc / ?]</button>
            </div>
          </div>
          <div class="cheatsheet-body" data-role="cheatsheet-body"></div>
        </div>
      </div>
    `;

    this.tierPillEl = root.querySelector('[data-role="tier-pill"]') as HTMLElement;
    this.waveEl = root.querySelector('[data-role="wave"]') as HTMLElement;
    this.hpPillEl = root.querySelector('[data-role="hp-pill"]') as HTMLElement;
    this.hpTextEl = root.querySelector('[data-role="hp"]') as HTMLElement;
    this.enemyCountEl = root.querySelector('[data-role="enemies"]') as HTMLElement;
    this.seedEl = root.querySelector('[data-role="seed"]') as HTMLElement;
    this.startWaveBtn = root.querySelector('[data-action="start-wave"]') as HTMLButtonElement;
    this.speedBtn = root.querySelector('[data-action="speed"]') as HTMLButtonElement;
    this.settingsBtn = root.querySelector('[data-action="open-settings"]') as HTMLButtonElement;
    this.cheatsheetBtn = root.querySelector('[data-action="open-cheatsheet"]') as HTMLButtonElement;
    this.guideBtn = root.querySelector('[data-action="guide"]') as HTMLButtonElement;
    this.dailyBtn = root.querySelector('[data-action="daily"]') as HTMLButtonElement;
    this.weeklyBtn = root.querySelector('[data-action="weekly"]') as HTMLButtonElement;
    this.puzzleBtn = root.querySelector('[data-action="open-puzzles"]') as HTMLButtonElement;
    this.metaBtn = root.querySelector('[data-action="open-meta"]') as HTMLButtonElement;
    this.restartBtn = root.querySelector('[data-action="restart"]') as HTMLButtonElement;
    this.prepStripEl = root.querySelector('[data-role="prep-strip"]') as HTMLElement;
    this.prepWaveIntelEl = root.querySelector('[data-role="prep-wave-intel"]') as HTMLElement;
    this.endlessStripEl = root.querySelector('[data-role="endless-affix-strip"]') as HTMLElement;
    this.weeklyStripEl = root.querySelector('[data-role="weekly-rules-strip"]') as HTMLElement;
    this.puzzleStripEl = root.querySelector('[data-role="puzzle-objective-strip"]') as HTMLElement;
    this.fpsPillEl = root.querySelector('[data-role="fps-pill"]') as HTMLElement;
    this.lowFpsBannerEl = root.querySelector('[data-role="low-fps-suggest"]') as HTMLElement;
    this.lowFpsTextEl = root.querySelector('[data-role="low-fps-text"]') as HTMLElement;
    this.guideBannerEl = root.querySelector('[data-role="guide-banner"]') as HTMLElement;
    this.guideBadgeEl = root.querySelector('[data-role="guide-badge"]') as HTMLElement;
    this.guideTitleEl = root.querySelector('[data-role="guide-title"]') as HTMLElement;
    this.guideTextEl = root.querySelector('[data-role="guide-text"]') as HTMLElement;
    this.guideActionBtn = root.querySelector('[data-action="guide-primary-action"]') as HTMLButtonElement;
    this.liveUnlockToastEl = root.querySelector('[data-role="live-unlock-toast"]') as HTMLElement;
    this.bossBarEl = root.querySelector('[data-role="boss-bar"]') as HTMLElement;
    this.bossNameEl = root.querySelector('[data-role="boss-name"]') as HTMLElement;
    this.bossReserveEl = root.querySelector('[data-role="boss-reserve"]') as HTMLElement;
    this.bossNumbersEl = root.querySelector('[data-role="boss-nums"]') as HTMLElement;
    this.bossHpFillEl = root.querySelector('[data-role="boss-hp"]') as HTMLElement;
    this.bossShieldFillEl = root.querySelector('[data-role="boss-shield"]') as HTMLElement;
    this.bossThresholdLayerEl = root.querySelector('[data-role="boss-thresholds"]') as HTMLElement;
    this.bossTelegraphEl = root.querySelector('[data-role="boss-telegraph"]') as HTMLElement;
    this.waveStatusDockEl = root.querySelector('[data-role="wave-status-dock"]') as HTMLElement;
    this.resonancePillEl = root.querySelector('[data-role="resonance-pill"]') as HTMLElement;
    this.resonanceTimeEl = root.querySelector('[data-role="resonance-time"]') as HTMLElement;
    this.resonanceFillEl = root.querySelector('[data-role="resonance-fill"]') as HTMLElement;
    this.resonanceSubEl = root.querySelector('[data-role="resonance-sub"]') as HTMLElement;
    this.setupWindowPillEl = root.querySelector('[data-role="setup-window-pill"]') as HTMLElement;
    this.setupWindowTimeEl = root.querySelector('[data-role="setup-window-time"]') as HTMLElement;
    this.setupWindowFillEl = root.querySelector('[data-role="setup-window-fill"]') as HTMLElement;
    this.setupWindowSubEl = root.querySelector('[data-role="setup-window-sub"]') as HTMLElement;
    this.crossfirePillEl = root.querySelector('[data-role="crossfire-pill"]') as HTMLElement;
    this.crossfireTitleEl = root.querySelector('[data-role="crossfire-title"]') as HTMLElement;
    this.crossfireTimeEl = root.querySelector('[data-role="crossfire-time"]') as HTMLElement;
    this.crossfireFillEl = root.querySelector('[data-role="crossfire-fill"]') as HTMLElement;
    this.crossfireSubEl = root.querySelector('[data-role="crossfire-sub"]') as HTMLElement;
    this.crossfireAsChipEl = root.querySelector('[data-role="crossfire-as-chip"]') as HTMLElement;
    this.hudRightEl = root.querySelector('.hud-right') as HTMLElement;
    this.synergyListEl = root.querySelector('[data-role="synergies"]') as HTMLElement;
    this.runeCountEl = root.querySelector('[data-role="rune-count"]') as HTMLElement;
    this.runeTrayEl = root.querySelector('[data-role="runes"]') as HTMLElement;
    this.inspectorEl = root.querySelector('[data-role="inspector"]') as HTMLElement;
    this.benchBarEl = root.querySelector('[data-role="bench"]') as HTMLElement;

    this.welcomeBackdropEl = root.querySelector('[data-role="welcome-modal"]') as HTMLElement;
    this.welcomeStartBtn = root.querySelector('[data-action="welcome-start-guided"]') as HTMLButtonElement;

    this.draftBackdropEl = root.querySelector('[data-role="draft-modal"]') as HTMLElement;
    this.draftScrollEl = root.querySelector('[data-role="draft-scroll"]') as HTMLElement;
    this.draftTitleEl = root.querySelector('[data-role="draft-title"]') as HTMLElement;
    this.draftProgressEl = root.querySelector('[data-role="draft-progress"]') as HTMLElement;
    this.draftPoolPillEl = root.querySelector('[data-role="draft-pool-pill"]') as HTMLElement;
    this.draftShardsPillEl = root.querySelector('[data-role="draft-shards-pill"]') as HTMLButtonElement;
    this.draftUnlocksBtn = root.querySelector('[data-action="draft-open-unlocks"]') as HTMLButtonElement;
    this.draftResumeEl = root.querySelector('[data-role="draft-resume"]') as HTMLElement;
    this.draftMapBarEl = root.querySelector('[data-role="draft-map-bar"]') as HTMLElement;
    this.draftCardsEl = root.querySelector('[data-role="draft-cards"]') as HTMLElement;
    this.draftPreviewEl = root.querySelector('[data-role="draft-preview"]') as HTMLElement;

    this.resumePauseEl = root.querySelector('[data-role="resume-pause-overlay"]') as HTMLElement;
    this.resumePauseTitleEl = root.querySelector('[data-role="resume-pause-title"]') as HTMLElement;
    this.resumePauseSubEl = root.querySelector('[data-role="resume-pause-sub"]') as HTMLElement;

    this.rewardBackdropEl = root.querySelector('[data-role="reward-modal"]') as HTMLElement;
    this.rewardScrollEl = root.querySelector('[data-role="reward-scroll"]') as HTMLElement;
    this.rewardTitleEl = root.querySelector('[data-role="reward-title"]') as HTMLElement;
    this.rewardSubEl = root.querySelector('[data-role="reward-sub"]') as HTMLElement;
    this.rewardContextEl = root.querySelector('[data-role="reward-context"]') as HTMLElement;
    this.rewardCardsEl = root.querySelector('[data-role="reward-cards"]') as HTMLElement;
    this.rewardRerollBtn = root.querySelector('[data-action="reroll-reward"]') as HTMLButtonElement;
    this.rewardRunesCodexBtn = root.querySelector(
      '[data-action="reward-open-runes"]',
    ) as HTMLButtonElement;

    this.modalEl = root.querySelector('[data-role="modal"]') as HTMLElement;
    this.modalTitleEl = root.querySelector('[data-role="modal-title"]') as HTMLElement;
    this.modalSubEl = root.querySelector('[data-role="modal-sub"]') as HTMLElement;
    this.modalUnlocksEl = root.querySelector('[data-role="modal-unlocks"]') as HTMLElement;
    this.modalStatsEl = root.querySelector('[data-role="modal-stats"]') as HTMLElement;
    this.modalHeroesEl = root.querySelector('[data-role="modal-heroes"]') as HTMLElement;
    this.modalReplayStatusEl = root.querySelector('[data-role="modal-replay-status"]') as HTMLElement;
    this.enterEndlessBtn = root.querySelector('[data-action="enter-endless"]') as HTMLButtonElement;
    this.nextPuzzleBtn = root.querySelector('[data-action="puzzle-next"]') as HTMLButtonElement;
    this.puzzleGalleryBtn = root.querySelector('[data-action="puzzle-gallery"]') as HTMLButtonElement;
    this.replaySameBtn = root.querySelector('[data-action="replay-same"]') as HTMLButtonElement;
    this.replayNewBtn = root.querySelector('[data-action="replay-new"]') as HTMLButtonElement;
    this.endOpenUnlocksBtn = root.querySelector(
      '[data-action="end-open-unlocks"]',
    ) as HTMLButtonElement;
    this.endOpenMetaBtn = root.querySelector('[data-action="end-open-meta"]') as HTMLButtonElement;

    this.metaBackdropEl = root.querySelector('[data-role="meta-modal"]') as HTMLElement;
    this.metaBodyEl = root.querySelector('[data-role="meta-body"]') as HTMLElement;
    this.metaTabBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-meta-tab]'));

    this.settingsBackdropEl = root.querySelector('[data-role="settings-modal"]') as HTMLElement;
    this.settingsBodyEl = root.querySelector('[data-role="settings-body"]') as HTMLElement;
    this.customBackdropEl = root.querySelector('[data-role="custom-modal"]') as HTMLElement;
    this.customBodyEl = root.querySelector('[data-role="custom-body"]') as HTMLElement;
    this.draftCustomBtn = root.querySelector('[data-role="draft-custom-btn"]') as HTMLButtonElement;
    this.puzzleBackdropEl = root.querySelector('[data-role="puzzle-modal"]') as HTMLElement;
    this.puzzleBodyEl = root.querySelector('[data-role="puzzle-body"]') as HTMLElement;
    this.draftPuzzlesBtn = root.querySelector('[data-role="draft-puzzles-btn"]') as HTMLButtonElement;
    this.cheatsheetBackdropEl = root.querySelector('[data-role="cheatsheet-modal"]') as HTMLElement;
    this.cheatsheetBodyEl = root.querySelector('[data-role="cheatsheet-body"]') as HTMLElement;
    this.replayBarEl = root.querySelector('[data-role="replay-theater-bar"]') as HTMLElement;
    this.replayLabelEl = root.querySelector('[data-role="replay-label"]') as HTMLElement;
    this.replayActionEl = root.querySelector('[data-role="replay-action"]') as HTMLElement;
    this.replayHashEl = root.querySelector('[data-role="replay-hash"]') as HTMLElement;
    this.replayNoticeEl = root.querySelector('[data-role="replay-notice"]') as HTMLElement;
    this.replayVersionWarnEl = root.querySelector('[data-role="replay-version-warn"]') as HTMLElement;
    this.replayTimeEl = root.querySelector('[data-role="replay-time"]') as HTMLElement;
    this.replayPauseBtn = root.querySelector('[data-action="replay-toggle-pause"]') as HTMLButtonElement;
    this.replaySpeedBtn = root.querySelector('[data-action="replay-speed"]') as HTMLButtonElement;
    this.replayNextWaveBtn = root.querySelector('[data-action="replay-next-wave"]') as HTMLButtonElement;
    this.replayJumpProblemBtn = root.querySelector('[data-action="replay-jump-problem"]') as HTMLButtonElement;
    this.replayTimelineEl = root.querySelector('[data-role="replay-timeline"]') as HTMLElement;
    this.replayTimelineMarkersEl = root.querySelector('[data-role="replay-timeline-markers"]') as HTMLElement;
    this.replayMarkerLegendEl = root.querySelector('[data-role="replay-marker-legend"]') as HTMLElement;
    this.replayTimelineFillEl = root.querySelector('[data-role="replay-timeline-fill"]') as HTMLElement;
    this.replayTimelineThumbEl = root.querySelector('[data-role="replay-timeline-thumb"]') as HTMLElement;
    this.replayAnalyticsBtn = root.querySelector('[data-action="replay-toggle-analytics"]') as HTMLButtonElement;
    this.replayAnalyticsEl = root.querySelector('[data-role="replay-analytics-card"]') as HTMLElement;
    this.replayFileInputEl = root.querySelector('[data-role="replay-file-input"]') as HTMLInputElement;
    this.saveBackupInputEl = root.querySelector('[data-role="save-backup-input"]') as HTMLInputElement;

    const slotsHost = root.querySelector('[data-role="slots"]') as HTMLElement;
    for (let i = 0; i < RUNE_SLOTS.length; i++) {
      const slotDef = RUNE_SLOTS[i]!;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-card';
      btn.dataset.slotIndex = String(i);
      btn.innerHTML = `
        <div class="slot-head">
          <span class="hotkey-chip">${slotDef.hotkey}</span>
          <span class="slot-mirror-chip hidden" data-part="mirror"></span>
          <span class="terrain-chip terrain-${slotDef.terrain}">${slotDef.label}</span>
        </div>
        <div class="slot-hero-name">
          <span data-part="name"></span>
          <span class="terrain-chip" data-part="tags"></span>
        </div>
        <div class="slot-ult-name" data-part="ult"></div>
        <div class="energy-track" data-part="track">
          <div class="energy-fill" data-part="fill"></div>
          <div class="energy-overcharge" data-part="oc"></div>
        </div>
        <div class="slot-foot">
          <span data-part="status"></span>
          <span data-part="pct"></span>
        </div>
      `;

      btn.addEventListener('click', () => callbacks.onSlotButtonClick(i), { signal });
      btn.addEventListener('mouseenter', () => callbacks.onSlotButtonHover(i), { signal });
      btn.addEventListener('mouseleave', () => callbacks.onSlotButtonHover(null), { signal });
      slotsHost.appendChild(btn);

      this.slotCards.push({
        button: btn,
        hotkeyEl: btn.querySelector('.hotkey-chip') as HTMLSpanElement,
        mirrorEl: btn.querySelector('[data-part="mirror"]') as HTMLSpanElement,
        terrainEl: btn.querySelector('.terrain-chip') as HTMLSpanElement,
        nameEl: btn.querySelector('[data-part="name"]') as HTMLSpanElement,
        tagsEl: btn.querySelector('[data-part="tags"]') as HTMLSpanElement,
        ultEl: btn.querySelector('[data-part="ult"]') as HTMLDivElement,
        energyTrackEl: btn.querySelector('[data-part="track"]') as HTMLDivElement,
        energyFillEl: btn.querySelector('[data-part="fill"]') as HTMLDivElement,
        overchargeFillEl: btn.querySelector('[data-part="oc"]') as HTMLDivElement,
        statusEl: btn.querySelector('[data-part="status"]') as HTMLSpanElement,
        pctEl: btn.querySelector('[data-part="pct"]') as HTMLSpanElement,
        lastRenderKey: '',
      });
    }

    this.startWaveBtn.addEventListener('click', callbacks.onStartWave, { signal });
    this.speedBtn.addEventListener('click', callbacks.onToggleSpeed, { signal });
    this.settingsBtn.addEventListener('click', callbacks.onOpenSettings, { signal });
    this.cheatsheetBtn.addEventListener('click', callbacks.onOpenCheatsheet, { signal });
    (root.querySelector('[data-action="close-cheatsheet"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCloseCheatsheet,
      { signal },
    );
    this.cheatsheetBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.cheatsheetBackdropEl) {
          callbacks.onCloseCheatsheet();
        }
      },
      { signal },
    );
    this.cheatsheetBodyEl.addEventListener(
      'click',
      (e) => {
        const actionBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
        if (!actionBtn) return;
        switch (actionBtn.dataset.action) {
          case 'cheatsheet-toggle-a11y':
            callbacks.onToggleHighContrastSymbols();
            break;
          case 'cheatsheet-open-settings':
            callbacks.onOpenSettings();
            break;
        }
      },
      { signal },
    );
    (root.querySelector('[data-action="draft-open-settings"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onOpenSettings,
      { signal },
    );
    if (typeof window !== 'undefined') {
      window.addEventListener(
        'resize',
        () => {
          this.syncModalGuideOffset();
        },
        { signal },
      );
    }
    (root.querySelector('[data-action="close-custom"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCloseCustomModal,
      { signal },
    );
    (root.querySelector('[data-action="custom-start-run"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onStartCustomChallenge,
      { signal },
    );
    this.customBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.customBackdropEl) {
          callbacks.onCloseCustomModal();
        }
      },
      { signal },
    );
    this.customBodyEl.addEventListener(
      'input',
      (e) => {
        const target = e.target as HTMLInputElement;
        if (target.dataset.role === 'custom-seed-input') {
          const parsed = Number(target.value);
          if (Number.isFinite(parsed) && parsed >= 1) {
            callbacks.onCustomSetSeed(parsed);
          }
        }
      },
      { signal },
    );
    this.customBodyEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        const mapBtn = target.closest<HTMLButtonElement>('[data-custom-map]');
        if (mapBtn && isValidMapId(mapBtn.dataset.customMap)) {
          callbacks.onCustomSelectMap(mapBtn.dataset.customMap);
          return;
        }
        const diffBtn = target.closest<HTMLButtonElement>('[data-custom-diff]');
        if (diffBtn && isValidDifficultyId(diffBtn.dataset.customDiff)) {
          callbacks.onCustomSelectDiff(diffBtn.dataset.customDiff);
          return;
        }
        const mutFilterBtn = target.closest<HTMLButtonElement>('[data-custom-mut-filter]');
        if (mutFilterBtn && isValidCustomMutatorFilter(mutFilterBtn.dataset.customMutFilter)) {
          this.customMutatorFilter = mutFilterBtn.dataset.customMutFilter;
          if (this.lastCustomState) {
            this.renderCustomModal(this.lastCustomState);
          }
          return;
        }
        const mutBtn = target.closest<HTMLButtonElement>('[data-custom-mutator]');
        if (mutBtn && !mutBtn.disabled && mutBtn.dataset.customMutator) {
          callbacks.onCustomToggleMutator(mutBtn.dataset.customMutator);
          return;
        }
        const actionBtn = target.closest<HTMLButtonElement>('[data-action]');
        if (!actionBtn) return;
        switch (actionBtn.dataset.action) {
          case 'custom-random-seed':
            callbacks.onCustomRandomSeed();
            break;
          case 'custom-random-mutators':
            callbacks.onCustomRandomMutators();
            break;
          case 'custom-clear-mutators':
            callbacks.onCustomClearMutators();
            break;
          case 'custom-start-run-bottom':
            callbacks.onStartCustomChallenge();
            break;
          case 'custom-copy-code':
            callbacks.onCustomCopyCode();
            break;
          case 'custom-copy-link':
            callbacks.onCustomCopyLink();
            break;
          case 'custom-apply-code': {
            const inputEl = this.customBodyEl.querySelector<HTMLInputElement>('[data-role="custom-code-input"]');
            callbacks.onCustomApplyCode(inputEl?.value ?? '');
            break;
          }
        }
      },
      { signal },
    );
    this.draftCustomBtn.addEventListener('click', callbacks.onOpenCustomModal, { signal });
    (root.querySelector('[data-action="close-settings"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCloseSettings,
      { signal },
    );
    (root.querySelector('[data-action="settings-reset-all"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onResetAllSettings,
      { signal },
    );
    this.settingsBodyEl.addEventListener(
      'input',
      (e) => {
        const target = e.target as HTMLInputElement;
        if (target.dataset.action === 'settings-volume') {
          callbacks.onSetVolume(Number(target.value));
        } else if (target.dataset.action === 'settings-bgm-volume') {
          callbacks.onSetBgmVolume(Number(target.value));
        }
      },
      { signal },
    );
    this.settingsBodyEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        const qualityBtn = target.closest<HTMLButtonElement>('[data-set-quality]');
        if (qualityBtn && isValidQuality(qualityBtn.dataset.setQuality)) {
          callbacks.onSetQuality(qualityBtn.dataset.setQuality);
          return;
        }
        const rebindBtn = target.closest<HTMLButtonElement>('[data-rebind-action]');
        if (rebindBtn && isValidKeyAction(rebindBtn.dataset.rebindAction)) {
          callbacks.onStartRebind(rebindBtn.dataset.rebindAction);
          return;
        }
        const actionBtn = target.closest<HTMLButtonElement>('[data-action]');
        if (!actionBtn) return;
        switch (actionBtn.dataset.action) {
          case 'settings-toggle-bgm':
            callbacks.onToggleBgmMute();
            break;
          case 'settings-test-bgm':
            callbacks.onTestBgm();
            break;
          case 'settings-toggle-mute':
            callbacks.onToggleMute();
            break;
          case 'settings-test-sfx':
            callbacks.onTestSfx();
            break;
          case 'settings-toggle-shake':
            callbacks.onToggleScreenShake();
            break;
          case 'settings-toggle-fps':
            callbacks.onToggleShowFps();
            break;
          case 'settings-toggle-a11y':
            callbacks.onToggleHighContrastSymbols();
            break;
          case 'settings-reset-keys':
            callbacks.onResetKeybindings();
            break;
          case 'settings-install-pwa':
            callbacks.onInstallPwa();
            break;
          case 'settings-export-save':
            callbacks.onExportSaveBackup();
            break;
          case 'settings-import-save':
            this.saveBackupInputEl.value = '';
            this.saveBackupInputEl.click();
            break;
        }
      },
      { signal },
    );
    this.guideBtn.addEventListener('click', callbacks.onToggleGuide, { signal });
    this.dailyBtn.addEventListener('click', callbacks.onToggleDaily, { signal });
    this.weeklyBtn.addEventListener('click', callbacks.onToggleWeekly, { signal });
    this.puzzleBtn.addEventListener('click', callbacks.onOpenPuzzleModal, { signal });
    this.draftPuzzlesBtn.addEventListener('click', callbacks.onOpenPuzzleModal, { signal });
    this.nextPuzzleBtn.addEventListener('click', callbacks.onStartNextPuzzle, { signal });
    this.puzzleGalleryBtn.addEventListener('click', callbacks.onOpenPuzzleModal, { signal });
    (root.querySelector('[data-action="close-puzzle"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onClosePuzzleModal,
      { signal },
    );
    this.puzzleBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.puzzleBackdropEl) {
          callbacks.onClosePuzzleModal();
        }
      },
      { signal },
    );
    this.puzzleBodyEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (target.closest<HTMLButtonElement>('[data-action="clear-puzzle-search"]')) {
          this.puzzleSearchComposing = false;
          this.puzzleSearchQuery = '';
          const input = this.puzzleBodyEl.querySelector<HTMLInputElement>('[data-puzzle-search]');
          if (input) {
            input.value = '';
            input.focus();
          }
          this.patchPuzzleModalResults();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="reset-puzzle-filters"]')) {
          this.puzzleSearchComposing = false;
          const hadFilter = this.puzzleGalleryFilter !== 'all';
          this.puzzleGalleryFilter = 'all';
          this.puzzleSearchQuery = '';
          const input = this.puzzleBodyEl.querySelector<HTMLInputElement>('[data-puzzle-search]');
          if (input) input.value = '';
          if (hadFilter && this.lastPuzzleState) {
            this.lastPuzzleKey = '';
            this.renderPuzzleModal(this.lastPuzzleState);
          } else {
            this.patchPuzzleModalResults();
          }
          return;
        }
        const filterBtn = target.closest<HTMLButtonElement>('[data-puzzle-filter]');
        if (filterBtn && isValidPuzzleGalleryFilter(filterBtn.dataset.puzzleFilter)) {
          this.puzzleGalleryFilter = filterBtn.dataset.puzzleFilter;
          if (this.lastPuzzleState) {
            this.renderPuzzleModal(this.lastPuzzleState);
          }
          return;
        }
        const startBtn = target.closest<HTMLButtonElement>('[data-puzzle-start]');
        if (startBtn && isValidPuzzleId(startBtn.dataset.puzzleStart)) {
          callbacks.onStartPuzzleTrial(startBtn.dataset.puzzleStart);
          return;
        }
        const watchBtn = target.closest<HTMLButtonElement>('[data-puzzle-watch]');
        if (watchBtn && isValidPuzzleId(watchBtn.dataset.puzzleWatch)) {
          callbacks.onWatchPuzzleBest(watchBtn.dataset.puzzleWatch);
          return;
        }
        const copyBtn = target.closest<HTMLButtonElement>('[data-puzzle-copy]');
        if (copyBtn && isValidPuzzleId(copyBtn.dataset.puzzleCopy)) {
          callbacks.onCopyPuzzleBestCode(copyBtn.dataset.puzzleCopy);
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="puzzle-exit-standard"]')) {
          callbacks.onExitPuzzleMode();
        }
      },
      { signal },
    );
    this.puzzleBodyEl.addEventListener(
      'compositionstart',
      (e) => {
        if ((e.target as HTMLElement | null)?.matches('[data-puzzle-search]')) {
          this.puzzleSearchComposing = true;
        }
      },
      { signal },
    );
    this.puzzleBodyEl.addEventListener(
      'compositionend',
      (e) => {
        const input = e.target as HTMLInputElement | null;
        if (input?.matches('[data-puzzle-search]')) {
          this.puzzleSearchComposing = false;
          this.puzzleSearchQuery = input.value;
          this.patchPuzzleModalResults();
        }
      },
      { signal },
    );
    this.puzzleBodyEl.addEventListener(
      'input',
      (e) => {
        const input = e.target as HTMLInputElement | null;
        if (!input?.matches('[data-puzzle-search]') || this.puzzleSearchComposing) return;
        this.puzzleSearchQuery = input.value;
        this.patchPuzzleModalResults();
      },
      { signal },
    );
    this.puzzleStripEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (target.closest<HTMLButtonElement>('[data-action="puzzle-strip-open"]')) {
          callbacks.onOpenPuzzleModal();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="puzzle-strip-exit"]')) {
          callbacks.onExitPuzzleMode();
          return;
        }
        if (target.closest('.puzzle-strip-goal, .puzzle-strip-hint')) {
          this.puzzleStripEl.classList.toggle('hint-expanded');
        }
      },
      { signal },
    );
    this.metaBtn.addEventListener('click', () => callbacks.onOpenMeta(), { signal });
    (root.querySelector('[data-action="close-meta"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCloseMeta,
      { signal },
    );
    for (const btn of this.metaTabBtns) {
      btn.addEventListener(
        'click',
        () => {
          const tab = btn.dataset.metaTab as MetaTab | undefined;
          if (tab) callbacks.onSwitchMetaTab(tab);
        },
        { signal },
      );
    }
    (root.querySelector('[data-action="watch-current-replay"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onWatchCurrentReplay,
      { signal },
    );
    (root.querySelector('[data-action="copy-replay"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCopyCurrentReplay,
      { signal },
    );
    (root.querySelector('[data-action="copy-replay-link"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onCopyCurrentReplayLink,
      { signal },
    );
    (root.querySelector('[data-action="export-run-card"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onExportCurrentRunCard,
      { signal },
    );
    (root.querySelector('[data-action="verify-current"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onVerifyCurrentRun,
      { signal },
    );
    this.replayBarEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        const btn = target.closest<HTMLButtonElement>('[data-action]');
        if (btn) {
          switch (btn.dataset.action) {
            case 'replay-toggle-pause':
              callbacks.onReplayTogglePause();
              return;
            case 'replay-speed':
              callbacks.onReplayCycleSpeed();
              return;
            case 'replay-next-wave':
              callbacks.onReplayNextWave();
              return;
            case 'replay-jump-problem':
              callbacks.onReplayJumpProblemWave();
              return;
            case 'replay-restart':
              callbacks.onReplayRestart();
              return;
            case 'replay-toggle-analytics':
              callbacks.onReplayToggleAnalytics();
              return;
            case 'replay-export-card':
              callbacks.onReplayExportCard();
              return;
            case 'replay-copy-code':
              callbacks.onReplayCopyCode();
              return;
            case 'replay-copy-link':
              callbacks.onReplayCopyLink();
              return;
            case 'replay-exit':
              callbacks.onReplayExit();
              return;
          }
        }
      },
      { signal },
    );
    const computeTimelineRatio = (clientX: number): number => {
      const rect = this.replayTimelineEl.getBoundingClientRect();
      return rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
    };
    const previewReplayTimelineVisual = (ratio: number, exactElapsedSec?: number): void => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const pct = clamped * 100;
      this.replayTimelineFillEl.style.width = `${pct.toFixed(2)}%`;
      this.replayTimelineThumbEl.style.left = `${pct.toFixed(2)}%`;
      this.replayTimelineEl.setAttribute('aria-valuenow', String(Math.round(pct)));
      const previewElapsed = exactElapsedSec ?? clamped * this.lastReplayTotalSec;
      const clockText = `${this.formatReplayClock(previewElapsed)} / ${this.formatReplayClock(this.lastReplayTotalSec)}`;
      this.replayTimelineEl.setAttribute('aria-valuetext', clockText);
      this.replayTimeEl.textContent = clockText;
    };
    const abortTimelineScrub = (pointerId?: number): void => {
      if (!this.replayScrubbing) return;
      if (pointerId !== undefined && this.replayScrubPointerId !== null && pointerId !== this.replayScrubPointerId) {
        return;
      }
      this.replayScrubbing = false;
      this.replayScrubPointerId = null;
      this.replayTimelineEl.classList.remove('scrubbing');
      previewReplayTimelineVisual(this.lastReplayProgressRatio, this.lastReplayElapsedSec);
      this.lastReplayBarKey = '';
    };
    this.replayTimelineEl.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (this.replayScrubbing) return;
        e.preventDefault();
        this.replayScrubbing = true;
        this.replayScrubPointerId = e.pointerId;
        const ratio = computeTimelineRatio(e.clientX);
        this.replayTimelineEl.classList.add('scrubbing');
        try {
          this.replayTimelineEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic pointer events without active capture
        }
        previewReplayTimelineVisual(ratio);
      },
      { signal },
    );
    this.replayTimelineEl.addEventListener(
      'pointermove',
      (e) => {
        if (!this.replayScrubbing) return;
        if (this.replayScrubPointerId !== null && e.pointerId !== this.replayScrubPointerId) return;
        if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
          abortTimelineScrub(e.pointerId);
          return;
        }
        previewReplayTimelineVisual(computeTimelineRatio(e.clientX));
      },
      { signal },
    );
    this.replayTimelineEl.addEventListener(
      'pointerup',
      (e) => {
        if (!this.replayScrubbing) return;
        if (this.replayScrubPointerId !== null && e.pointerId !== this.replayScrubPointerId) return;
        const finalRatio = computeTimelineRatio(e.clientX);
        this.replayScrubbing = false;
        this.replayScrubPointerId = null;
        this.replayTimelineEl.classList.remove('scrubbing');
        try {
          if (this.replayTimelineEl.hasPointerCapture?.(e.pointerId)) {
            this.replayTimelineEl.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore synthetic pointer events
        }
        this.lastReplayBarKey = '';
        callbacks.onReplaySeekRatio(finalRatio, false);
      },
      { signal },
    );
    this.replayTimelineEl.addEventListener('pointercancel', (e) => abortTimelineScrub(e.pointerId), { signal });
    this.replayTimelineEl.addEventListener('lostpointercapture', (e) => abortTimelineScrub(e.pointerId), { signal });
    this.replayTimelineEl.addEventListener(
      'keydown',
      (e) => {
        const curRatio = Math.max(0, Math.min(1, this.lastReplayProgressRatio));
        let nextRatio: number | null = null;
        if (e.key === 'ArrowLeft') nextRatio = Math.max(0, curRatio - 0.05);
        else if (e.key === 'ArrowRight') nextRatio = Math.min(1, curRatio + 0.05);
        else if (e.key === 'Home') nextRatio = 0;
        else if (e.key === 'End') nextRatio = 1;
        if (nextRatio !== null) {
          e.preventDefault();
          e.stopPropagation();
          this.lastReplayProgressRatio = nextRatio;
          callbacks.onReplaySeekRatio(nextRatio, true);
        }
      },
      { signal },
    );
    this.replayAnalyticsEl.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-jump-wave-tick]');
        if (!btn) return;
        const tick = Number(btn.dataset.jumpWaveTick);
        const wave = Number(btn.dataset.jumpWave);
        if (Number.isFinite(tick) && Number.isFinite(wave)) {
          callbacks.onReplayJumpToTick(tick, wave);
        }
      },
      { signal },
    );
    this.modalHeroesEl.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-jump-wave-tick]');
        if (!btn) return;
        const tick = Number(btn.dataset.jumpWaveTick);
        const wave = Number(btn.dataset.jumpWave);
        if (Number.isFinite(tick) && Number.isFinite(wave)) {
          callbacks.onEndJumpToWave(tick, wave);
        }
      },
      { signal },
    );
    this.replayFileInputEl.addEventListener(
      'change',
      () => {
        const file = this.replayFileInputEl.files?.[0];
        this.replayFileInputEl.value = '';
        if (!file) return;
        const looksPng = file.name.toLowerCase().endsWith('.png') || file.type === 'image/png';
        const maxSize = looksPng ? 4 * 1024 * 1024 : 512 * 1024;
        if (file.size > maxSize) {
          callbacks.onImportReplayFileContent('', file.name, looksPng);
          return;
        }
        if (looksPng) {
          void file
            .arrayBuffer()
            .then((buf) => {
              if (signal.aborted) return;
              const bytes = new Uint8Array(buf);
              const extracted = isPngBytes(bytes)
                ? extractPngTextChunk(bytes, RUNELINE_PNG_REPLAY_KEYWORD)
                : null;
              const normalized = callbacks.onImportReplayFileContent(extracted ?? '', file.name, true);
              if (normalized !== null) {
                const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>(
                  '[data-role="replay-input"]',
                );
                if (area) area.value = normalized;
              }
            })
            .catch(() => {
              if (!signal.aborted) {
                callbacks.onImportReplayFileContent('', file.name, true);
              }
            });
          return;
        }
        void file
          .text()
          .then((text) => {
            if (signal.aborted) return;
            const normalized = callbacks.onImportReplayFileContent(text, file.name, false);
            if (normalized !== null) {
              const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>(
                '[data-role="replay-input"]',
              );
              if (area) area.value = normalized;
            }
          })
          .catch(() => {
            if (!signal.aborted) {
              callbacks.onImportReplayFileContent('', file.name, false);
            }
          });
      },
      { signal },
    );
    this.saveBackupInputEl.addEventListener(
      'change',
      () => {
        const file = this.saveBackupInputEl.files?.[0];
        this.saveBackupInputEl.value = '';
        if (!file) return;
        if (file.size > 1_500_000) {
          callbacks.onImportSaveBackup('', file.name);
          return;
        }
        void file
          .text()
          .then((text) => {
            if (signal.aborted) return;
            callbacks.onImportSaveBackup(text, file.name);
          })
          .catch(() => {
            if (!signal.aborted) {
              callbacks.onImportSaveBackup('', file.name);
            }
          });
      },
      { signal },
    );
    this.endOpenUnlocksBtn.addEventListener(
      'click',
      () => callbacks.onOpenMeta('unlocks', 'heroes'),
      { signal },
    );
    this.endOpenMetaBtn.addEventListener(
      'click',
      () => callbacks.onOpenMeta('records'),
      { signal },
    );
    (root.querySelector('[data-action="draft-open-unlocks"]') as HTMLButtonElement).addEventListener(
      'click',
      () => callbacks.onOpenMeta('unlocks', 'heroes'),
      { signal },
    );
    this.draftShardsPillEl.addEventListener(
      'click',
      () => {
        const subTab: CodexSubTab =
          this.draftShardsPillEl.dataset.targetSubtab === 'runes' ? 'runes' : 'heroes';
        callbacks.onOpenMeta('unlocks', subTab);
      },
      { signal },
    );
    this.rewardRunesCodexBtn.addEventListener(
      'click',
      () => callbacks.onOpenMeta('unlocks', 'runes'),
      { signal },
    );
    (root.querySelector('[data-action="apply-low-quality"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onApplyLowQuality,
      { signal },
    );
    (root.querySelector('[data-action="dismiss-low-fps"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onDismissLowFpsSuggestion,
      { signal },
    );
    this.guideActionBtn.addEventListener('click', callbacks.onStartWave, { signal });
    (root.querySelector('[data-action="dismiss-guide"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onDismissGuide,
      { signal },
    );
    this.restartBtn.addEventListener('click', () => callbacks.onRestart(false), { signal });
    this.enterEndlessBtn.addEventListener('click', callbacks.onEnterEndless, { signal });
    this.replaySameBtn.addEventListener('click', () => callbacks.onRestart(false), { signal });
    this.replayNewBtn.addEventListener('click', () => callbacks.onRestart(true), { signal });
    this.rewardRerollBtn.addEventListener('click', callbacks.onRerollReward, { signal });
    (root.querySelector('[data-action="skip-reward"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onSkipReward,
      { signal },
    );

    this.welcomeBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.welcomeBackdropEl) {
          callbacks.onWelcomeStartGuided();
        }
      },
      { signal },
    );
    this.metaBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.metaBackdropEl) {
          callbacks.onCloseMeta();
        }
      },
      { signal },
    );
    this.settingsBackdropEl.addEventListener(
      'click',
      (e) => {
        if (e.target === this.settingsBackdropEl && !this.isSettingsCapturing) {
          callbacks.onCloseSettings();
        }
      },
      { signal },
    );
    this.welcomeStartBtn.addEventListener('click', callbacks.onWelcomeStartGuided, { signal });
    (root.querySelector('[data-action="welcome-start-full"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onWelcomeStartFull,
      { signal },
    );
    (root.querySelector('[data-action="welcome-open-settings"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onOpenSettings,
      { signal },
    );

    (root.querySelector('[data-action="continue-resumed-wave"]') as HTMLButtonElement).addEventListener(
      'click',
      callbacks.onContinueResumedWave,
      { signal },
    );
    this.draftResumeEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (target.closest<HTMLButtonElement>('[data-action="resume-active-run"]')) {
          this.discardConfirmSaveAt = null;
          this.callbacks.onResumeActiveRun();
          return;
        }
        const promptBtn = target.closest<HTMLButtonElement>('[data-action="discard-active-run"]');
        if (promptBtn) {
          const savedAt = Number(promptBtn.dataset.savedAt ?? '');
          if (Number.isFinite(savedAt)) {
            this.discardConfirmSaveAt = savedAt;
            this.syncDraftResumeActionsDom(true, savedAt);
            this.lastDraftKey = '';
          }
          return;
        }
        const cancelBtn = target.closest<HTMLButtonElement>('[data-action="cancel-discard-active-run"]');
        if (cancelBtn) {
          const savedAt = Number(cancelBtn.dataset.savedAt ?? '');
          this.discardConfirmSaveAt = null;
          if (Number.isFinite(savedAt)) {
            this.syncDraftResumeActionsDom(false, savedAt);
          }
          this.lastDraftKey = '';
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="confirm-discard-active-run"]')) {
          this.discardConfirmSaveAt = null;
          this.callbacks.onDiscardActiveRun();
        }
      },
      { signal },
    );

    // Event delegation for dynamic draft/reward/bench/inspector buttons
    this.draftMapBarEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (target.closest<HTMLButtonElement>('[data-action="draft-start-daily"]')) {
          this.callbacks.onStartDaily();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-start-weekly"]')) {
          this.callbacks.onStartWeekly();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-back-standard"]')) {
          this.callbacks.onToggleDaily();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-back-standard-weekly"]')) {
          this.callbacks.onToggleWeekly();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-back-standard-custom"]')) {
          this.callbacks.onExitCustomMode();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-edit-custom"]')) {
          this.callbacks.onOpenCustomModal();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-copy-custom-code"]')) {
          this.callbacks.onCustomCopyCode();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="draft-expand-setup"]')) {
          this.callbacks.onExpandDraftSetup();
          return;
        }
        const mapBtn = target.closest<HTMLButtonElement>('[data-select-map]');
        if (mapBtn && isValidMapId(mapBtn.dataset.selectMap)) {
          this.callbacks.onSelectMap(mapBtn.dataset.selectMap);
          return;
        }
        const diffBtn = target.closest<HTMLButtonElement>('[data-select-difficulty]');
        if (diffBtn && isValidDifficultyId(diffBtn.dataset.selectDifficulty)) {
          this.callbacks.onSelectDifficulty(diffBtn.dataset.selectDifficulty);
        }
      },
      { signal },
    );
    this.draftCardsEl.addEventListener(
      'click',
      (e) => {
        const card = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-draft-hero]');
        if (card && !card.disabled && card.dataset.draftHero) {
          this.callbacks.onPickDraftHero(card.dataset.draftHero as HeroId);
        }
      },
      { signal },
    );
    this.rewardCardsEl.addEventListener(
      'click',
      (e) => {
        const card = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reward-idx]');
        if (card && card.dataset.rewardIdx !== undefined) {
          this.callbacks.onPickReward(Number(card.dataset.rewardIdx));
        }
      },
      { signal },
    );
    this.rewardCardsEl.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (
          e.key !== 'ArrowLeft' &&
          e.key !== 'ArrowRight' &&
          e.key !== 'Home' &&
          e.key !== 'End'
        ) {
          return;
        }
        const cards = Array.from(
          this.rewardCardsEl.querySelectorAll<HTMLButtonElement>('[data-reward-idx]'),
        );
        if (cards.length < 2) return;
        const activeCard = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reward-idx]');
        const curIdx = activeCard ? cards.indexOf(activeCard) : 0;
        if (curIdx < 0) return;
        e.preventDefault();
        const nextIdx =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? cards.length - 1
              : e.key === 'ArrowRight'
                ? (curIdx + 1) % cards.length
                : (curIdx - 1 + cards.length) % cards.length;
        cards[nextIdx]?.focus({ preventScroll: true });
      },
      { signal },
    );
    this.benchBarEl.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bench-idx]');
        if (btn && btn.dataset.benchIdx !== undefined) {
          this.callbacks.onBenchClick(Number(btn.dataset.benchIdx));
        }
      },
      { signal },
    );
    this.inspectorEl.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-move-bench]');
        if (btn && btn.dataset.moveBench !== undefined) {
          this.callbacks.onMoveToBench(Number(btn.dataset.moveBench));
        }
      },
      { signal },
    );
    this.metaBodyEl.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        const startDailyBtn = target.closest<HTMLButtonElement>('[data-action="start-daily"]');
        if (startDailyBtn) {
          this.callbacks.onStartDaily();
          return;
        }
        const startWeeklyBtn = target.closest<HTMLButtonElement>('[data-action="start-weekly"]');
        if (startWeeklyBtn) {
          this.callbacks.onStartWeekly();
          return;
        }
        const watchWeeklyBtn = target.closest<HTMLButtonElement>('[data-watch-weekly]');
        if (watchWeeklyBtn && watchWeeklyBtn.dataset.watchWeekly) {
          this.callbacks.onWatchWeeklyBest(watchWeeklyBtn.dataset.watchWeekly);
          return;
        }
        const copyWeeklyBtn = target.closest<HTMLButtonElement>('[data-copy-weekly-code]');
        if (copyWeeklyBtn && copyWeeklyBtn.dataset.copyWeeklyCode) {
          this.callbacks.onCopyWeeklyBestCode(copyWeeklyBtn.dataset.copyWeeklyCode);
          return;
        }
        const toggleUnlockBtn = target.closest<HTMLButtonElement>('[data-action="toggle-unlock-all"]');
        if (toggleUnlockBtn) {
          this.callbacks.onToggleUnlockAll();
          return;
        }
        const applyRestartBtn = target.closest<HTMLButtonElement>('[data-action="apply-pool-restart"]');
        if (applyRestartBtn) {
          this.callbacks.onApplyPoolRestart();
          return;
        }
        const openPuzzlesBtn = target.closest<HTMLButtonElement>('[data-action="meta-open-puzzles"]');
        if (openPuzzlesBtn) {
          this.callbacks.onOpenPuzzleModal();
          return;
        }
        const unlockHeroBtn = target.closest<HTMLButtonElement>('[data-unlock-hero]');
        if (unlockHeroBtn && !unlockHeroBtn.disabled) {
          const heroKey = unlockHeroBtn.dataset.unlockHero;
          if (heroKey && Object.prototype.hasOwnProperty.call(HERO_DEFS, heroKey)) {
            this.callbacks.onUnlockHero(heroKey as HeroId);
          }
          return;
        }
        const unlockRuneBtn = target.closest<HTMLButtonElement>('[data-unlock-rune]');
        if (unlockRuneBtn && !unlockRuneBtn.disabled) {
          const runeKey = unlockRuneBtn.dataset.unlockRune;
          if (runeKey && Object.prototype.hasOwnProperty.call(RUNE_DEFS, runeKey)) {
            this.callbacks.onUnlockRune(runeKey as RuneId);
          }
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="clear-codex-search"]')) {
          this.metaSearchComposing = false;
          this.metaSearchQuery = '';
          const input = this.metaBodyEl.querySelector<HTMLInputElement>('[data-codex-search]');
          if (input) {
            input.value = '';
            input.focus();
          }
          this.patchMetaCodexResults();
          return;
        }
        if (target.closest<HTMLButtonElement>('[data-action="reset-codex-filters"]')) {
          this.metaSearchComposing = false;
          this.metaSearchQuery = '';
          const input = this.metaBodyEl.querySelector<HTMLInputElement>('[data-codex-search]');
          if (input) input.value = '';
          const state = this.lastMetaState;
          const sub = state?.codexSubTab;
          if (sub === 'heroes' && this.heroCodexFilter !== 'all' && state) {
            this.heroCodexFilter = 'all';
            this.lastMetaKey = '';
            this.renderMetaModal(state);
          } else if (sub === 'enemies' && this.enemyCodexFilter !== 'all' && state) {
            this.enemyCodexFilter = 'all';
            this.lastMetaKey = '';
            this.renderMetaModal(state);
          } else if (sub === 'runes' && state && state.runeFilter !== 'all') {
            this.lastMetaKey = '';
            this.callbacks.onSwitchRuneFilter('all');
          } else if (sub === 'achievements' && state && (state.achievementFilter ?? 'all') !== 'all') {
            this.lastMetaKey = '';
            this.callbacks.onSwitchAchievementFilter('all');
          } else {
            this.patchMetaCodexResults();
          }
          return;
        }
        const subTabBtn = target.closest<HTMLButtonElement>('[data-codex-subtab]');
        if (subTabBtn) {
          const val = subTabBtn.dataset.codexSubtab;
          if (isCodexSubTab(val)) {
            if (val !== this.lastMetaSubTab) {
              this.metaSearchComposing = false;
              this.metaSearchQuery = '';
            }
            this.callbacks.onSwitchCodexSubTab(val);
          }
          return;
        }
        const heroFilterBtn = target.closest<HTMLButtonElement>('[data-hero-filter]');
        if (heroFilterBtn) {
          const val = heroFilterBtn.dataset.heroFilter;
          if (isHeroCodexFilter(val)) {
            this.heroCodexFilter = val;
            if (this.lastMetaState) {
              this.renderMetaModal(this.lastMetaState);
            }
          }
          return;
        }
        const enemyFilterBtn = target.closest<HTMLButtonElement>('[data-enemy-filter]');
        if (enemyFilterBtn) {
          const val = enemyFilterBtn.dataset.enemyFilter;
          if (isEnemyCodexFilter(val)) {
            this.enemyCodexFilter = val;
            if (this.lastMetaState) {
              this.renderMetaModal(this.lastMetaState);
            }
          }
          return;
        }
        const runeFilterBtn = target.closest<HTMLButtonElement>('[data-rune-filter]');
        if (runeFilterBtn) {
          const val = runeFilterBtn.dataset.runeFilter;
          if (isRuneCodexFilter(val)) {
            this.callbacks.onSwitchRuneFilter(val);
          }
          return;
        }
        const achFilterBtn = target.closest<HTMLButtonElement>('[data-ach-filter]');
        if (achFilterBtn) {
          const val = achFilterBtn.dataset.achFilter;
          if (isAchievementFilter(val)) {
            this.callbacks.onSwitchAchievementFilter(val);
          }
          return;
        }
        const watchRunBtn = target.closest<HTMLButtonElement>('[data-watch-run]');
        if (watchRunBtn && watchRunBtn.dataset.watchRun) {
          this.callbacks.onWatchRecordedRun(watchRunBtn.dataset.watchRun);
          return;
        }
        const copyRunBtn = target.closest<HTMLButtonElement>('[data-copy-run-code]');
        if (copyRunBtn && copyRunBtn.dataset.copyRunCode) {
          this.callbacks.onCopyRecordedRunCode(copyRunBtn.dataset.copyRunCode);
          return;
        }
        const verifyRunBtn = target.closest<HTMLButtonElement>('[data-verify-run]');
        if (verifyRunBtn && verifyRunBtn.dataset.verifyRun) {
          this.callbacks.onVerifyRecordedRun(verifyRunBtn.dataset.verifyRun);
          return;
        }
        const watchInputBtn = target.closest<HTMLButtonElement>('[data-action="watch-replay-input"]');
        if (watchInputBtn) {
          const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
          this.callbacks.onWatchReplayInput(area?.value ?? '');
          return;
        }
        const loadCurBtn = target.closest<HTMLButtonElement>('[data-action="load-current-share-code"]');
        if (loadCurBtn) {
          const code = this.callbacks.onLoadCurrentShareCode();
          const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
          if (area) {
            area.value = code;
          }
          return;
        }
        const copyInputBtn = target.closest<HTMLButtonElement>('[data-action="copy-replay-input"]');
        if (copyInputBtn) {
          const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
          this.callbacks.onCopyReplayInput(area?.value ?? '');
          return;
        }
        const exportFileBtn = target.closest<HTMLButtonElement>('[data-action="export-replay-file"]');
        if (exportFileBtn) {
          const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
          this.callbacks.onExportReplayFile(area?.value ?? '');
          return;
        }
        const importFileBtn = target.closest<HTMLButtonElement>('[data-action="import-replay-file"]');
        if (importFileBtn) {
          this.replayFileInputEl.click();
          return;
        }
        const runVerifyBtn = target.closest<HTMLButtonElement>('[data-action="run-replay-verify"]');
        if (runVerifyBtn) {
          const area = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
          this.callbacks.onVerifyReplayJson(area?.value ?? '');
        }
      },
      { signal },
    );
    this.metaBodyEl.addEventListener(
      'compositionstart',
      (e) => {
        if ((e.target as HTMLElement | null)?.matches('[data-codex-search]')) {
          this.metaSearchComposing = true;
        }
      },
      { signal },
    );
    this.metaBodyEl.addEventListener(
      'compositionend',
      (e) => {
        const input = e.target as HTMLInputElement | null;
        if (input?.matches('[data-codex-search]')) {
          this.metaSearchComposing = false;
          this.metaSearchQuery = input.value;
          this.patchMetaCodexResults();
        }
      },
      { signal },
    );
    this.metaBodyEl.addEventListener(
      'input',
      (e) => {
        const input = e.target as HTMLInputElement | null;
        if (!input?.matches('[data-codex-search]') || this.metaSearchComposing) return;
        this.metaSearchQuery = input.value;
        this.patchMetaCodexResults();
      },
      { signal },
    );
  }

  destroy(): void {
    this.abortController.abort();
    this.root.innerHTML = '';
  }

  updateFps(fps: number, frameMs: number, visible: boolean): void {
    this.fpsPillEl.classList.toggle('hidden', !visible);
    if (!visible) return;
    const roundedFps = Math.max(0, Math.round(fps));
    this.fpsPillEl.textContent = `${roundedFps} FPS · ${frameMs.toFixed(1)}ms`;
    this.fpsPillEl.classList.toggle('low-fps', roundedFps > 0 && roundedFps < 45);
  }

  updateLowFpsSuggestion(show: boolean, measuredFps: number): void {
    this.lowFpsBannerEl.classList.toggle('hidden', !show);
    if (!show) return;
    this.lowFpsTextEl.textContent = `⚡ 帧率偏低 (${Math.max(1, Math.round(measuredFps))} FPS)`;
  }

  private getSnapshotActiveBoss(snapshot: SimSnapshot) {
    if (snapshot.phase !== 'wave') return null;
    return snapshot.activeBoss !== undefined
      ? snapshot.activeBoss
      : (snapshot.enemies.find((e) => e.isBoss) ?? null);
  }

  invalidateReplayAnalytics(): void {
    this.lastReplayAnalyticsTick = -1;
    this.lastReplayAnalyticsKey = '';
  }

  render(snapshot: SimSnapshot, options: HudViewOptions): void {
    const isReplay = options.replayState !== null;
    const activeBoss = this.getSnapshotActiveBoss(snapshot);
    const hasActiveBoss = activeBoss !== null;
    const bossReserve = evaluateBossInterruptReserve(snapshot, activeBoss?.id ?? null, options.keybindings);
    const comboSummary = summarizeComboAndResonanceWindow(snapshot, options.ultPreviews, options.keybindings);
    this.renderTopBar(snapshot, options, hasActiveBoss, bossReserve, comboSummary);
    this.renderPrepWaveIntel(snapshot, isReplay);
    let effectiveGuideTip = options.guideTip;
    if (
      effectiveGuideTip !== null &&
      effectiveGuideTip.placement === 'sky' &&
      !isReplay &&
      snapshot.phase === 'prep' &&
      (options.selectedSlot !== null || options.selectedBench !== null)
    ) {
      const swapHint = formatPrepSwapHint(
        snapshot,
        options.selectedSlot,
        options.selectedBench,
        options.hoveredSlot,
      );
      if (swapHint !== null) {
        effectiveGuideTip = {
          ...effectiveGuideTip,
          title: '换位收益预览',
          message: `${swapHint}（点击确认 · 右键/Esc 取消）`,
          tone: 'perfect',
        };
      } else if (options.selectedSlot !== null) {
        const selHero = snapshot.slots[options.selectedSlot];
        effectiveGuideTip = {
          ...effectiveGuideTip,
          title: `已选 #${options.selectedSlot + 1} ${selHero ? HERO_DEFS[selHero.id].name : '符位'}`,
          message: '点另一符位换位（优先标金「✦ 换此绝配」），再点原位取消',
          tone: 'perfect',
        };
      } else {
        effectiveGuideTip = {
          ...effectiveGuideTip,
          title: '已选备战英雄',
          message: '悬停阵位预览射程，点击标金「✦ 上阵绝配」上阵或替换（右键/Esc 取消）',
          tone: 'perfect',
        };
      }
    }
    const isModalOpen =
      !isReplay &&
      (snapshot.phase === 'draft' ||
        snapshot.phase === 'reward' ||
        snapshot.phase === 'victory' ||
        snapshot.phase === 'defeat');
    const toastPlacement = resolveLiveUnlockToastPlacement({
      isModalOpen,
      hasActiveBoss,
      hasSkyGuide: effectiveGuideTip !== null && effectiveGuideTip.placement === 'sky',
      hasModeStrip: this.lastTopLayout.hasModeStrip,
      hasPrepStrip: this.lastTopLayout.hasPrepStrip,
    });
    this.renderGuideBanner(effectiveGuideTip);
    this.renderLiveUnlockToast(options.liveUnlockToast, toastPlacement);
    this.renderBossBar(snapshot, options.ultPreviews, activeBoss, options.keybindings, bossReserve);
    this.renderResonancePill(snapshot, isReplay, comboSummary);
    this.renderSetupWindowPill(snapshot, isReplay, comboSummary);
    this.renderCrossfirePill(snapshot, isReplay);
    this.syncWaveStatusDock(snapshot, isReplay);
    this.renderSynergies(snapshot);
    this.renderRunes(snapshot);
    this.renderInspector(
      snapshot,
      options.selectedSlot ?? options.hoveredSlot,
      isReplay,
      options.selectedSlot !== null,
      options.selectedSlot,
      options.selectedBench,
      options.hoveredSlot,
    );
    this.renderBench(snapshot, options.selectedBench, isReplay);
    this.renderReplayTheaterBar(snapshot, options);
    this.renderSlots(
      snapshot,
      options.selectedSlot,
      options.selectedBench,
      options.ultPreviews,
      options.keybindings,
      isReplay,
      options.ultTactics,
      bossReserve,
      comboSummary,
    );
    this.renderResumePauseOverlay(snapshot, options);
    this.renderWelcomeModal(snapshot, options);
    this.renderDraftModal(snapshot, options);
    this.renderRewardModal(snapshot, options);
    this.renderEndModal(snapshot, options);
    this.renderMetaModal(options.metaModal);
    this.renderSettingsModal(options.settingsModal);
    this.renderCustomModal(options.customModal);
    this.renderPuzzleModal(options.puzzleModal);
    this.renderCheatsheetModal(options.cheatsheetModal);
  }

  private renderTopBar(
    snapshot: SimSnapshot,
    options: HudViewOptions,
    hasActiveBoss: boolean,
    bossReserve: BossInterruptReserveSummary,
    comboSummary: ComboAndResonanceSummary,
  ): void {
    const remainingEnemies = snapshot.enemies.length + snapshot.pendingSpawns;
    // Update live enemy counter independently of topKey so dense-wave kills/spawns never invalidate the rest of the top bar or rebuild mode-strip innerHTML at 15Hz
    const enemyCountText =
      snapshot.phase === 'wave'
        ? `山魅 ${snapshot.enemies.length}（余 ${remainingEnemies}）`
        : snapshot.phase === 'draft'
          ? '开局点将'
          : snapshot.phase === 'reward'
            ? '破敌赏符'
            : '山道静谧';
    if (enemyCountText !== this.lastEnemyCountText) {
      this.lastEnemyCountText = enemyCountText;
      this.enemyCountEl.textContent = enemyCountText;
    }

    const readySummary =
      snapshot.phase === 'wave'
        ? snapshot.heroes
            .filter((h) => h.energy >= h.maxEnergy)
            .map((h) => {
              const p = options.ultPreviews[h.slotIndex];
              const tactics = p
                ? (options.ultTactics?.[h.slotIndex] ?? evaluateLiveUltTactics(snapshot, p))
                : null;
              let mark = '';
              if (p && tactics) {
                const isReserve = shouldHoldUltForBossReserve(bossReserve, h, p, tactics, snapshot);
                const isPrimer = h.slotIndex === comboSummary.recommendedPrimerSlot;
                const liveCf = tactics.hasCrossfireMut
                  ? evaluateLiveCrossfireUltState(snapshot, p)
                  : undefined;
                const urg = classifyUltVisualUrgency(p, tactics, 0, {
                  isBossReserveHold: isReserve,
                  isRecommendedPrimer: isPrimer,
                  liveCrossfire: liveCf,
                });
                mark =
                  urg.tier === 'early_hold' || urg.tier === 'warn_hold' || urg.tier === 'reserve_hold'
                    ? `(${urg.summaryMark})`
                    : urg.summaryMark;
              }
              const slotAction = SLOT_KEY_ACTIONS[h.slotIndex] ?? 'slot1';
              const slotKeyLabel = formatKeyCodeLabel(options.keybindings[slotAction]);
              return `[${slotKeyLabel}]${HERO_DEFS[h.id].name}${mark}`;
            })
            .join(' ')
        : '';

    const skyGuideActive = options.guideTip !== null && options.guideTip.placement === 'sky';
    const diffDef = getDifficultyDef(snapshot.difficulty);
    let prepMismatchCount = 0;
    let prepMismatchMaxPct = 0;
    if (snapshot.phase === 'prep') {
      for (let i = 0; i < snapshot.heroes.length; i++) {
        const h = snapshot.heroes[i]!;
        const slotMisMult = computeSlotMismatchDamageMult(snapshot, h.slotIndex);
        if (slotMisMult < 1) {
          prepMismatchCount += 1;
          const penPct = Math.round((1 - slotMisMult) * 100);
          if (penPct > prepMismatchMaxPct) prepMismatchMaxPct = penPct;
        }
      }
    }
    const estShards = estimateRunInkShards(snapshot);
    const activePrepSpotlightRunes =
      !options.isCustomMode &&
      options.runMode === 'standard' &&
      snapshot.phase === 'prep' &&
      snapshot.wave === 1 &&
      !snapshot.endlessMode
        ? options.activeFeaturedRunes.filter(
            (id) =>
              Object.prototype.hasOwnProperty.call(RUNE_DEFS, id) &&
              options.metaModal.metaData.pendingSpotlightRunes.includes(id),
          )
        : [];
    const prepSpotlightRunes = activePrepSpotlightRunes
      .slice(0, 2)
      .map((id) => RUNE_DEFS[id].name)
      .join('、');
    const prepSpotlightCount = activePrepSpotlightRunes.length;
    const metaData = options.metaModal.metaData;
    const cheapestHeroCost = getCheapestLockedHeroCost(metaData);
    const cheapestRuneCost = getCheapestLockedRuneCost(metaData);
    const minUnlockCost =
      cheapestHeroCost !== null && cheapestRuneCost !== null
        ? Math.min(cheapestHeroCost, cheapestRuneCost)
        : (cheapestHeroCost ?? cheapestRuneCost);
    const canAffordMetaUnlock =
      !metaData.unlockAllOverride && minUnlockCost !== null && metaData.inkShards >= minUnlockCost;
    const hasPendingPoolRestart =
      !options.isCustomMode &&
      options.runMode === 'standard' &&
      snapshot.phase !== 'draft' &&
      (options.activeHeroPoolCount !== options.metaModal.unlockedHeroCount ||
        options.activeRunePoolCount !== options.metaModal.unlockedRuneCount);
    const perfShardCapped =
      computePerfectUltShardBonus(snapshot.stats.perfectUlts, false) >= MAX_CAMPAIGN_PERFECT_ULT_SHARDS;
    const ascShardMult = getAscensionShardMult(snapshot.difficulty);
    const prepHoverKey =
      snapshot.phase === 'prep' && (options.selectedSlot !== null || options.selectedBench !== null)
        ? String(options.hoveredSlot)
        : '-';
    const startKeyLabel = formatKeyCodeLabel(options.keybindings.startWave);
    const speedKeyLabel = formatKeyCodeLabel(options.keybindings.toggleSpeed);
    const slotKeysSig = SLOT_KEY_ACTIONS.map((a) => options.keybindings[a]).join(',');
    const isReplay = options.replayState !== null;
    const endlessAffixKey = `${snapshot.endlessAffixes.join(',')}>${snapshot.nextEndlessAffixes.join(',')}`;
    const weeklyMutKey = snapshot.weeklyMutators.join(',');
    const customTopKey = options.isCustomMode
      ? encodeCustomChallengeCode(options.activeCustomConfig)
      : '';
    const puzzleCompletedCount = metaData.completedPuzzles.length;
    const isPuzzleActive = snapshot.puzzleId !== undefined;
    const puzzleIsCompleted =
      snapshot.puzzleId !== undefined && metaData.completedPuzzles.includes(snapshot.puzzleId);
    const leylineKey = `${snapshot.activeMapLeyline?.id ?? ''}:${snapshot.triBalanceLeylineActive ? 1 : 0}`;
    const topKey = `${isReplay ? 1 : 0}|${snapshot.phase}|${snapshot.mapId}|${leylineKey}|${snapshot.puzzleId ?? ''}:${puzzleIsCompleted ? 1 : 0}:${puzzleCompletedCount}|${snapshot.wave}/${snapshot.totalWaves}|${snapshot.endlessMode ? 1 : 0}:${snapshot.isTwinBossWave ? 1 : 0}|${endlessAffixKey}|${weeklyMutKey}|${snapshot.difficulty}|${snapshot.baseHp}/${snapshot.maxBaseHp}/${snapshot.gateShield}|${snapshot.anyLeakDanger ? 1 : 0}|${snapshot.anyBossTelegraph ? 1 : 0}|${hasActiveBoss ? 1 : 0}|${skyGuideActive ? 1 : 0}|${options.guideEnabled ? 1 : 0}|${options.welcomeOpen ? 1 : 0}|${options.runMode}|${customTopKey}|${options.activeRunDailyDate}|${options.activeRunWeeklyKey}|${snapshot.seed}|${options.speedMultiplier}|${options.muted ? 1 : 0}|${startKeyLabel}|${speedKeyLabel}|${slotKeysSig}|${options.selectedSlot}|${options.selectedBench}|${prepHoverKey}|${prepMismatchCount}:${prepMismatchMaxPct}|${estShards}:${perfShardCapped ? 1 : 0}|${prepSpotlightRunes}:${prepSpotlightCount}|${canAffordMetaUnlock ? metaData.inkShards : 0}|${hasPendingPoolRestart ? 1 : 0}|${readySummary}`;
    if (topKey === this.lastTopKey) return;
    this.lastTopKey = topKey;

    const waveSetId =
      snapshot.totalWaves > 10
        ? 'm1_full'
        : snapshot.totalWaves > 5
          ? 'm1_trial'
          : snapshot.totalWaves === 1
            ? 'stress_400'
            : 'm0';
    const waveDef = snapshot.puzzleId
      ? getPuzzleDef(snapshot.puzzleId)?.waves[snapshot.wave - 1]
      : getWaveDef(waveSetId, snapshot.wave);
    const waveName = waveDef ? ` · ${waveDef.name}` : '';
    const mapName = getMapDef(snapshot.mapId).name;
    this.waveEl.textContent = snapshot.endlessMode
      ? waveDef
        ? `第 ${snapshot.wave} 波${waveName}`
        : `无尽 · 第 ${snapshot.wave} 波`
      : `第 ${snapshot.wave} / ${snapshot.totalWaves} 波${waveName}`;
    this.waveEl.title = waveDef ? `第 ${snapshot.wave} 波波次名：${waveDef.name}` : '';
    this.waveEl.classList.toggle('endless-wave', snapshot.endlessMode);

    this.hpTextEl.textContent =
      snapshot.gateShield > 0
        ? `${snapshot.baseHp}/${snapshot.maxBaseHp} (+${snapshot.gateShield}盾)`
        : `${snapshot.baseHp} / ${snapshot.maxBaseHp}`;
    this.hpPillEl.classList.toggle('danger', snapshot.baseHp <= 8 || snapshot.anyLeakDanger);

    const puzzleDef = snapshot.puzzleId ? getPuzzleDef(snapshot.puzzleId) : undefined;
    const activeLeyline = snapshot.activeMapLeyline;
    const leylineSuffix = activeLeyline
      ? activeLeyline.id === 'leyline_tri_balance'
        ? snapshot.triBalanceLeylineActive
          ? ' · 三才阵✓'
          : ' · 三才未齐'
        : ` · ${activeLeyline.name}`
      : '';
    this.tierPillEl.textContent = puzzleDef
      ? `演武 #${puzzleDef.index} · ${mapName} · ${diffDef.name}${leylineSuffix}`
      : options.isCustomMode && !isReplay
        ? `奇局 · ${mapName} · ${diffDef.tierLabel}${leylineSuffix}`
        : `${mapName} · ${diffDef.tierLabel}${leylineSuffix}`;
    this.tierPillEl.className = `stat-pill tier-pill tier-${diffDef.id}${puzzleDef ? ' puzzle-pill' : options.isCustomMode && !isReplay ? ' custom-pill' : ''}`;
    const affixTooltip =
      diffDef.affixes.length > 0
        ? `\n词缀：\n${diffDef.affixes
            .map((id) => {
              const a = ASCENSION_AFFIX_DEFS[id];
              return `• ${a.name}：${a.desc}（对策：${a.counterHint}）`;
            })
            .join('\n')}`
        : '';
    const leylineTooltip = activeLeyline
      ? `\n山道专属地脉「${activeLeyline.name}」${
          activeLeyline.id === 'leyline_tri_balance'
            ? snapshot.triBalanceLeylineActive
              ? '（当前已激活 ✓）'
              : '（高台/隘口/泉眼三地形各站非错配将激活）'
            : ''
        }：\n• ${activeLeyline.desc}\n• 策略：${activeLeyline.counterHint}`
      : '';
    this.tierPillEl.title = `当前山道：${mapName} · 飞升 ${diffDef.tier}/3 · ${diffDef.shortDesc}${leylineTooltip}${affixTooltip}`;
    const showPuzzleSeed = puzzleDef !== undefined;
    const showCustomSeed = !showPuzzleSeed && options.isCustomMode && !isReplay;
    const showDailySeed = !showPuzzleSeed && !showCustomSeed && options.runMode === 'daily' && !isReplay;
    const showWeeklySeed = !showPuzzleSeed && !showCustomSeed && options.runMode === 'weekly' && !isReplay;
    this.seedEl.textContent = showPuzzleSeed
      ? `「${puzzleDef.title}」`
      : showCustomSeed
        ? `奇局 ${encodeCustomChallengeCode(options.activeCustomConfig)}`
        : showWeeklySeed
          ? `周赛 ${options.activeRunWeeklyKey.slice(5)} · #${snapshot.seed}`
          : showDailySeed
            ? `每日 ${options.activeRunDailyDate.slice(5)} · #${snapshot.seed}`
            : `种子 ${snapshot.seed}`;
    this.seedEl.classList.toggle('daily-seed', showDailySeed);
    this.seedEl.classList.toggle('weekly-seed', showWeeklySeed || showCustomSeed || showPuzzleSeed);
    this.speedBtn.textContent = `${options.speedMultiplier}×`;
    this.speedBtn.title = `切换倍速 [${speedKeyLabel}]`;
    this.settingsBtn.textContent = options.muted ? '设置·静' : '设置';
    this.settingsBtn.title = options.muted
      ? '音量（当前静音）、画质与快捷键设置'
      : '音量、画质与快捷键设置';
    this.guideBtn.textContent = options.guideEnabled ? '指引开' : '指引关';
    this.dailyBtn.textContent = options.runMode === 'daily' && !isPuzzleActive ? '每日中' : '每日';
    this.dailyBtn.classList.toggle('daily-active', options.runMode === 'daily' && !isPuzzleActive);
    this.weeklyBtn.textContent = options.runMode === 'weekly' && !isPuzzleActive ? '周赛中' : '周赛';
    this.weeklyBtn.classList.toggle('weekly-active', options.runMode === 'weekly' && !isPuzzleActive);
    this.puzzleBtn.textContent = isPuzzleActive && !isReplay ? '演武中' : '演武';
    this.puzzleBtn.classList.toggle('puzzle-active', isPuzzleActive && !isReplay);
    this.puzzleBtn.title = `残局演武（已破阵 ${puzzleCompletedCount}/${ALL_PUZZLE_IDS.length}）· ${ALL_PUZZLE_IDS.length} 关原创战术解谜，每关首通赠墨晶`;
    this.metaBtn.classList.toggle('has-unlock', canAffordMetaUnlock);
    this.metaBtn.title = canAffordMetaUnlock
      ? `当前 ${metaData.inkShards} 墨晶，可前往「图鉴与成就」直接解锁新英雄或新符文`
      : '最高波次、通关阵容、图鉴成就与回放校验';
    this.restartBtn.classList.toggle('has-unlock', !isPuzzleActive && hasPendingPoolRestart);
    this.restartBtn.title = isPuzzleActive
      ? '重开当前残局演武'
      : hasPendingPoolRestart
        ? '已解锁新英雄或新符文 · 点击重开即可在开局点将与首波三选一看到'
        : '同种子重开本局';

    const validActiveEndless = snapshot.endlessAffixes.filter((id) => isValidEndlessAffixId(id));
    const validWeeklyMutators = snapshot.weeklyMutators.filter((id) => isValidWeeklyMutatorId(id));
    const activeStripKind = resolveTopModeStripKind({
      endlessMode: snapshot.endlessMode,
      hasEndlessAffixes: validActiveEndless.length > 0,
      hasPuzzle: puzzleDef !== undefined,
      hasWeeklyMutators: validWeeklyMutators.length > 0,
      skyGuideActive,
    });
    const showEndlessStrip = activeStripKind === 'endless';
    const showPuzzleStrip = activeStripKind === 'puzzle';
    const showWeeklyStrip = activeStripKind === 'weekly';
    this.endlessStripEl.classList.toggle('hidden', !showEndlessStrip);
    this.endlessStripEl.classList.toggle('boss-compact', showEndlessStrip && hasActiveBoss);
    this.weeklyStripEl.classList.toggle('hidden', !showWeeklyStrip);
    this.weeklyStripEl.classList.toggle('boss-compact', showWeeklyStrip && hasActiveBoss);
    this.puzzleStripEl.classList.toggle('hidden', !showPuzzleStrip);
    this.puzzleStripEl.classList.toggle('boss-compact', showPuzzleStrip && hasActiveBoss);
    const nextPuzzleStripId = showPuzzleStrip && puzzleDef ? puzzleDef.id : null;
    if (nextPuzzleStripId !== this.lastPuzzleStripId || hasActiveBoss) {
      this.lastPuzzleStripId = nextPuzzleStripId;
      this.puzzleStripEl.classList.remove('hint-expanded');
    }
    this.prepStripEl.classList.toggle(
      'below-endless',
      showEndlessStrip || showWeeklyStrip || showPuzzleStrip,
    );
    const modeStripKey = `${activeStripKind}|${isReplay ? 1 : 0}|${hasActiveBoss ? 1 : 0}|${snapshot.wave}|${snapshot.isTwinBossWave ? 1 : 0}|${snapshot.puzzleId ?? ''}:${puzzleIsCompleted ? 1 : 0}|${endlessAffixKey}|${weeklyMutKey}|${snapshot.difficulty}|${options.runMode}|${options.isCustomMode ? 1 : 0}|${options.activeRunWeeklyKey}|${options.replayState?.label ?? ''}`;
    if (modeStripKey !== this.lastModeStripKey) {
      this.lastModeStripKey = modeStripKey;
      if (showPuzzleStrip && puzzleDef) {
        const rewardChip = puzzleIsCompleted
          ? '<span class="puzzle-strip-badge cleared">✓ 已破阵</span>'
          : `<span class="puzzle-strip-badge reward">首通 +${puzzleDef.rewardShards} 墨晶</span>`;
        const twinBossBadge = snapshot.isTwinBossWave
          ? '<span class="endless-twin-boss-badge" data-role="puzzle-twin-boss-badge" title="本关为双王错峰压境：保留满能大招连续打断两位首领红警">👑 双王压境</span>'
          : '';
        const activeMutatorNames = validWeeklyMutators.map((id) => WEEKLY_MUTATOR_DEFS[id].name);
        const puzzleMutHtml = validWeeklyMutators
          .map((id) => {
            const m = WEEKLY_MUTATOR_DEFS[id];
            return `<span class="weekly-rule-chip color-${m.color}" data-puzzle-mutator="${escapeHtml(id)}" title="${escapeHtml(`${m.name}：${m.desc}\n对策：${m.counterHint}`)}">✦ ${escapeHtml(m.name)}</span>`;
          })
          .join('');
        const puzzleTagHtml = shouldRenderPuzzleStripTag(
          puzzleDef.tagLabel,
          activeMutatorNames,
          hasActiveBoss,
        )
          ? `<span class="puzzle-strip-tag">${escapeHtml(puzzleDef.tagLabel)}</span>`
          : '';
        const actionBtns = isReplay
          ? ''
          : '<button class="hud-btn mini-btn" type="button" data-action="puzzle-strip-open">选关</button><button class="hud-btn mini-btn" type="button" data-action="puzzle-strip-exit">标准</button>';
        this.puzzleStripEl.innerHTML = hasActiveBoss
          ? `<span class="puzzle-strip-seal">⚔ 残局#${puzzleDef.index}</span>${twinBossBadge}${puzzleMutHtml}${puzzleTagHtml}${actionBtns}`
          : `<span class="puzzle-strip-seal">⚔ 残局 #${puzzleDef.index}「${escapeHtml(puzzleDef.title)}」</span>${twinBossBadge}${puzzleMutHtml}${puzzleTagHtml}${rewardChip}<span class="puzzle-strip-goal" title="${escapeHtml(`${puzzleDef.objectiveText}\n提示：${puzzleDef.tacticalHint}`)}">${escapeHtml(puzzleDef.objectiveText)}</span><span class="puzzle-strip-hint" title="${escapeHtml(puzzleDef.tacticalHint)}">💡 ${escapeHtml(puzzleDef.tacticalHint)}</span>${actionBtns}`;
      }
      if (showWeeklyStrip) {
        const weekLabel = resolveWeeklyRuleStripLabel({
          isReplay,
          isCustomMode: options.isCustomMode,
          runMode: options.runMode,
          activeRunWeeklyKey: options.activeRunWeeklyKey,
          difficulty: snapshot.difficulty,
          mutatorCount: validWeeklyMutators.length,
          replayLabel: options.replayState?.label ?? null,
        });
        const mutShortLen = validWeeklyMutators.reduce(
          (sum, id) => sum + WEEKLY_MUTATOR_DEFS[id].shortTag.length,
          0,
        );
        const compactMut =
          hasActiveBoss ||
          validWeeklyMutators.length >= 3 ||
          (validWeeklyMutators.length >= 2 && mutShortLen > 48);
        const mutHtml = validWeeklyMutators
          .map((id) => {
            const m = WEEKLY_MUTATOR_DEFS[id];
            const text = compactMut ? m.name : `${m.name} · ${m.shortTag}`;
            return `<span class="weekly-rule-chip color-${m.color}" title="${escapeHtml(`${m.name}：${m.desc}\n对策：${m.counterHint}`)}">${escapeHtml(text)}</span>`;
          })
          .join('');
        this.weeklyStripEl.innerHTML = `<span class="weekly-strip-seal">${escapeHtml(weekLabel)}</span>${mutHtml}`;
      }
      if (showEndlessStrip) {
        const cycleRange = getEndlessCycleRange(snapshot.wave);
        const isDual = validActiveEndless.length >= 2;
        const compactActive = hasActiveBoss || isDual;
        const activeChipsHtml = validActiveEndless
          .map((id) => {
            const def = ENDLESS_AFFIX_DEFS[id];
            const label = compactActive ? def.name : def.shortTag;
            const tip = `本轮天象（W${cycleRange.startWave}–W${cycleRange.endWave}）· ${def.name}\n${def.desc}\n对策：${def.counterHint}`;
            return `<span class="endless-affix-chip active" data-endless-affix="${escapeHtml(id)}" title="${escapeHtml(tip)}">${escapeHtml(label)}</span>`;
          })
          .join('');
        let nextForecastHtml = '';
        const validNextEndless = snapshot.nextEndlessAffixes.filter((id) => isValidEndlessAffixId(id));
        if (validNextEndless.length > 0) {
          const nextStart = cycleRange.endWave + 1;
          const nextEnd = nextStart + 4;
          const isImminent = shouldHighlightNextCycleForecast(snapshot.wave);
          const nextNames = validNextEndless
            .map((id) => ENDLESS_AFFIX_DEFS[id].name)
            .join('+');
          const nextDualTag = validNextEndless.length >= 2 ? '双天象' : '';
          const nextLabel = hasActiveBoss
            ? `${isImminent ? '▶ ' : ''}W${nextStart}：${nextNames}`
            : isImminent
              ? `▶ 提前预告 W${nextStart}${nextDualTag}：${nextNames}`
              : `下轮 W${nextStart}${nextDualTag}：${nextNames}`;
          const nextTip = `下轮天象预告（W${nextStart}–W${nextEnd} · 可提前留备战席/换阵容）：\n${validNextEndless
            .map((id) => {
              const def = ENDLESS_AFFIX_DEFS[id];
              return `• ${def.name}：${def.desc}（对策：${def.counterHint}）`;
            })
            .join('\n')}`;
          nextForecastHtml = `<span class="endless-affix-chip ${isImminent ? 'next-urgent' : 'next-preview'}" data-role="endless-next-forecast" title="${escapeHtml(nextTip)}">${escapeHtml(nextLabel)}</span>`;
        }
        const phaseInfo = getEndlessPhaseInfo(snapshot.wave);
        const twinBossHtml = snapshot.isTwinBossWave
          ? `<span class="endless-twin-boss-badge" data-role="endless-twin-boss-badge" title="${escapeHtml(`${phaseInfo.label}：${phaseInfo.desc}`)}">${hasActiveBoss ? '👑 双王压境' : '👑 双王压境 · 破局+1重随+1命'}</span>`
          : '';
        const cycleBadge = hasActiveBoss
          ? `W${cycleRange.startWave}-${cycleRange.endWave}`
          : `${phaseInfo.label} · W${cycleRange.startWave}-${cycleRange.endWave}`;
        const cycleTip = `${phaseInfo.label}（无尽第 ${phaseInfo.tier} 阶）· ${phaseInfo.desc}`;
        this.endlessStripEl.innerHTML = `<span class="endless-cycle-label" title="${escapeHtml(cycleTip)}">${escapeHtml(cycleBadge)}</span>${twinBossHtml}${activeChipsHtml}${nextForecastHtml}`;
      }
    }

    this.speedBtn.disabled = isReplay;
    this.guideBtn.disabled = isReplay;
    this.dailyBtn.disabled = isReplay;
    this.weeklyBtn.disabled = isReplay;
    this.puzzleBtn.disabled = isReplay;
    this.metaBtn.disabled = isReplay;
    this.restartBtn.disabled = isReplay;
    this.startWaveBtn.classList.toggle(
      'cta-pulse',
      !isReplay &&
        snapshot.phase === 'prep' &&
        snapshot.wave === 1 &&
        options.guideEnabled &&
        !options.welcomeOpen,
    );
    if (isReplay) {
      this.startWaveBtn.disabled = true;
      this.startWaveBtn.textContent = '回放观战中';
      this.prepStripEl.title = '';
      this.prepStripEl.style.display = 'none';
    } else if (snapshot.phase === 'prep') {
      this.startWaveBtn.disabled = false;
      this.startWaveBtn.textContent = snapshot.endlessMode
        ? `开始无尽第 ${snapshot.wave} 波 [${startKeyLabel}]`
        : `开始第 ${snapshot.wave} 波 [${startKeyLabel}]`;
      const ascTag = ascShardMult > 1 ? ` · ${diffDef.name}×${ascShardMult}` : '';
      const shardHint = puzzleDef
        ? puzzleIsCompleted
          ? `残局 #${puzzleDef.index} 已破阵 · 可调整阵位重演或直接按 [${startKeyLabel}] 开战`
          : `残局 #${puzzleDef.index} 首通获赠 +${puzzleDef.rewardShards} 墨晶 · 调整阵位后按 [${startKeyLabel}] 开战`
        : options.isCustomMode
          ? '沙盒奇局不计墨晶与正式榜（完赛可导出回放与战绩图）'
          : snapshot.endlessMode
            ? `无尽额外墨晶 +${estShards}${ascTag}`
            : `预计墨晶 +${estShards}${perfShardCapped ? '（绝机已满）' : ''}${ascTag}`;
      const shardDetailTitle =
        !puzzleDef && !options.isCustomMode && !snapshot.endlessMode
          ? `本局预计墨晶 +${estShards}（${perfShardCapped ? `过波+15 / 绝机满+${MAX_CAMPAIGN_PERFECT_ULT_SHARDS}` : `过波+15 / 绝机+5，单局绝机上限 ${MAX_CAMPAIGN_PERFECT_ULT_SHARDS}`}${ascTag}）`
          : '';
      const misPct = prepMismatchMaxPct > 0
        ? prepMismatchMaxPct
        : Math.round((1 - diffDef.mismatchedTerrainDamageMult) * 100);
      const hoverSwapHint = formatPrepSwapHint(
        snapshot,
        options.selectedSlot,
        options.selectedBench,
        options.hoveredSlot,
      );
      let selectedSlotTerrainHint = '';
      const canHoverPointer =
        typeof window === 'undefined' ||
        typeof window.matchMedia !== 'function' ||
        window.matchMedia('(hover: hover)').matches;
      if (options.selectedSlot !== null && hoverSwapHint === null && options.selectedBench === null) {
        const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
        const hlDesc = getTerrainBonus('highland', snapshot.weeklyMutators, terrainResExtra).desc;
        const chDesc = getTerrainBonus('choke', snapshot.weeklyMutators, terrainResExtra).desc;
        const spDesc = getTerrainBonus('spring', snapshot.weeklyMutators, terrainResExtra).desc;
        selectedSlotTerrainHint = canHoverPointer
          ? `已选 ${options.selectedSlot + 1} 号符位：悬停另一符位预览射程，点标金「绝配」换位（高台${hlDesc} / 隘口${chDesc} / 泉眼${spDesc}）`
          : `已选 ${options.selectedSlot + 1} 号符位：点选另一符位换位，标金「绝配」最优（高台${hlDesc} / 隘口${chDesc} / 泉眼${spDesc}）`;
      }
      const showingInteractiveSwap =
        hoverSwapHint !== null || options.selectedBench !== null || options.selectedSlot !== null;
      this.prepStripEl.textContent =
        hoverSwapHint !== null
          ? hoverSwapHint
          : options.selectedBench !== null
            ? canHoverPointer
              ? '已选备战英雄：悬停预览射程，点击标金「绝配」符位上阵/替换'
              : '已选备战英雄：点选标金「绝配」符位上阵/替换'
            : options.selectedSlot !== null
              ? selectedSlotTerrainHint
              : prepMismatchCount > 0
                ? `备战中：${prepMismatchCount} 名英雄失位(-${misPct}%伤)，点下方标橙符位换位 · ${shardHint}`
                : prepSpotlightRunes
                  ? `✦ 新符文「${prepSpotlightRunes}」已入池，${prepSpotlightCount > 1 ? '清完第 1 波起三选一陆续亮相' : '清完第 1 波三选一必亮相'} · ${shardHint}`
                  : `备战中：点击符位调位吃三地形加成 · ${shardHint}`;
      this.prepStripEl.title = hoverSwapHint ?? (showingInteractiveSwap ? '' : shardDetailTitle);
      this.prepStripEl.style.display = skyGuideActive ? 'none' : 'block';
    } else if (snapshot.phase === 'wave') {
      this.startWaveBtn.disabled = true;
      this.startWaveBtn.textContent = '波次进行中';
      this.prepStripEl.title = '';
      if (hasActiveBoss || skyGuideActive) {
        // Boss bar or sky guide banner occupies the top sky strip above the road; avoid overlap
        this.prepStripEl.style.display = 'none';
      } else {
        const defaultSlots = SLOT_KEY_ACTIONS.every((a, idx) => options.keybindings[a] === `Digit${idx + 1}`);
        const slotKeysText = defaultSlots ? '[1~8]' : '对应符位键';
        this.prepStripEl.textContent = readySummary
          ? `大招就绪：${readySummary} · 瞄准「破阵绝机」按对应大招键施放`
          : `英雄自动迎敌中 · 攒满能量后看准聚怪/连招按 ${slotKeysText} 触发破阵绝机`;
        this.prepStripEl.style.display = 'block';
      }
    } else {
      this.startWaveBtn.disabled = true;
      this.startWaveBtn.textContent =
        snapshot.phase === 'victory'
          ? '已通关'
          : snapshot.phase === 'defeat'
            ? '已失守'
            : snapshot.phase === 'draft'
              ? '点将中'
              : '选符中';
      this.prepStripEl.title = '';
      this.prepStripEl.style.display = 'none';
    }
    this.lastTopLayout = {
      hasModeStrip: showEndlessStrip || showWeeklyStrip || showPuzzleStrip,
      hasPrepStrip: this.prepStripEl.style.display !== 'none',
    };
  }

  private renderPrepWaveIntel(snapshot: SimSnapshot, isReplay: boolean): void {
    if (isReplay || snapshot.phase !== 'prep') {
      if (this.lastPrepWaveIntelKey !== 'off') {
        this.lastPrepWaveIntelKey = 'off';
        this.prepWaveIntelEl.classList.add('hidden');
      }
      return;
    }

    const hasBench = snapshot.bench.length > 0;
    const key = buildPrepWaveIntelCacheKey(snapshot);
    if (key === this.lastPrepWaveIntelKey) return;
    this.lastPrepWaveIntelKey = key;

    const intel = buildPrepWaveIntel(snapshot);
    if (!intel) {
      this.prepWaveIntelEl.classList.add('hidden');
      return;
    }

    this.prepWaveIntelEl.classList.remove('hidden');
    this.prepWaveIntelEl.classList.toggle('is-boss', intel.boss !== null);
    this.prepWaveIntelEl.classList.toggle('above-bench', hasBench);

    const sealText = intel.boss
      ? `⚠ 首领波 W${intel.wave} · 共${intel.totalEnemies}敌`
      : `下波敌情 W${intel.wave} · 共${intel.totalEnemies}敌`;
    const sealTitle = `${intel.waveName}${intel.countBoostedLabel ? `（${intel.countBoostedLabel}）` : ''}`;

    const maxVisibleEnemies = 5;
    const visibleEnemies = intel.enemies.slice(0, maxVisibleEnemies);
    const hiddenEnemies = intel.enemies.slice(maxVisibleEnemies);
    const enemyChipsHtml = visibleEnemies
      .map((e) => {
        const label = e.isBoss && intel.boss && e.id === intel.boss.id
          ? `⚠ ${e.name}「${intel.boss.skillName}」`
          : e.shortTrait
            ? `${e.name}[${e.shortTrait}]`
            : e.name;
        const countPart = e.isBoss && e.count === 1 ? '' : ` <em>×${e.count}</em>`;
        return `<span class="prep-intel-chip tone-${e.tone}" data-intel-enemy="${escapeHtml(e.id)}" title="${escapeHtml(e.tooltip)}">${escapeHtml(label)}${countPart}</span>`;
      })
      .join('');
    const overflowHtml =
      hiddenEnemies.length > 0
        ? `<span class="prep-intel-chip tone-neutral" title="${escapeHtml(hiddenEnemies.map((e) => `${e.name} ×${e.count}`).join(' / '))}">+${hiddenEnemies.length}类</span>`
        : '';

    const visibleTraits = intel.traits.slice(0, 3);
    const traitBadgesHtml = visibleTraits
      .map(
        (t) =>
          `<span class="prep-intel-trait tone-${t.tone}" data-intel-trait="${t.key}" title="${escapeHtml(t.tooltip)}">${escapeHtml(t.label)}</span>`,
      )
      .join('');

    const tipHtml = intel.readinessHint
      ? `<span class="prep-intel-tip" data-role="prep-intel-tip" title="${escapeHtml(intel.readinessHint)}">${escapeHtml(intel.readinessHint)}</span>`
      : '';

    this.prepWaveIntelEl.innerHTML = `
      <span class="prep-intel-seal" title="${escapeHtml(sealTitle)}">${escapeHtml(sealText)}</span>
      <div class="prep-intel-enemies">${enemyChipsHtml}${overflowHtml}</div>
      ${traitBadgesHtml ? `<div class="prep-intel-traits">${traitBadgesHtml}</div>` : ''}
      ${tipHtml}
    `;
  }

  private syncModalGuideOffset(): void {
    if (!this.root.classList.contains('modal-guide-active')) {
      this.root.style.removeProperty('--modal-guide-offset');
      return;
    }
    const offsetPx = computeModalGuideOffsetPx(this.guideBannerEl.offsetHeight);
    this.root.style.setProperty('--modal-guide-offset', `${offsetPx}px`);
  }

  private renderGuideBanner(tip: GuideTip | null): void {
    const actionLabel = tip?.primaryAction?.label ?? '';
    const key = tip
      ? `${tip.id}|${tip.tone}|${tip.placement}|${tip.title}|${tip.message}|${actionLabel}`
      : 'none';
    if (key === this.lastGuideKey) return;
    this.lastGuideKey = key;

    if (!tip) {
      this.guideBannerEl.classList.add('hidden');
      this.root.classList.remove('modal-guide-active');
      this.root.style.removeProperty('--modal-guide-offset');
      return;
    }

    this.guideBannerEl.className = `guide-banner hud-panel placement-${tip.placement} tone-${tip.tone}`;
    this.guideBadgeEl.textContent = `指引 ${tip.stepNumber}/${tip.totalSteps}`;
    this.guideTitleEl.textContent = tip.title;
    this.guideTextEl.textContent = tip.message;
    this.guideActionBtn.classList.toggle('hidden', actionLabel.length === 0);
    if (actionLabel.length > 0) {
      this.guideActionBtn.textContent = actionLabel;
    }
    const isModalGuide = tip.placement === 'modal';
    this.root.classList.toggle('modal-guide-active', isModalGuide);
    this.syncModalGuideOffset();
  }

  private renderLiveUnlockToast(
    message: string,
    placement: LiveUnlockToastPlacement,
  ): void {
    const key = `${message}|${placement}`;
    if (key === this.lastUnlockToastKey) return;
    this.lastUnlockToastKey = key;
    const visible = Boolean(message);
    this.liveUnlockToastEl.classList.toggle('hidden', !visible);
    this.liveUnlockToastEl.classList.toggle('below-boss', visible && placement === 'below-boss');
    this.liveUnlockToastEl.classList.toggle('below-top', visible && placement === 'below-top');
    this.liveUnlockToastEl.classList.toggle(
      'below-double-top',
      visible && placement === 'below-double-top',
    );
    this.liveUnlockToastEl.classList.toggle(
      'toast-modal-bottom',
      visible && placement === 'modal-bottom',
    );
    this.liveUnlockToastEl.textContent = message;
  }

  private renderBossBar(
    snapshot: SimSnapshot,
    ultPreviews: readonly (UltPreview | null)[],
    boss: ReturnType<HudController['getSnapshotActiveBoss']>,
    keybindings: KeyBindings,
    bossReserve: BossInterruptReserveSummary,
  ): void {
    if (!boss) {
      if (this.lastBossKey !== '') {
        this.lastBossKey = '';
        this.bossBarEl.classList.add('hidden');
        this.bossBarEl.classList.remove('telegraphing', 'exec-window-open');
        this.bossReserveEl.className = 'boss-reserve-chip hidden';
        this.bossReserveEl.textContent = '';
        this.bossReserveEl.title = '';
        this.bossThresholdLayerEl.innerHTML = '';
      }
      return;
    }

    const hpInt = Math.ceil(boss.hp);
    const shInt = Math.ceil(boss.shield);
    const telTenths = Math.ceil(boss.bossTelegraphTimer * 10);
    const hasExecMut = snapshot.weeklyMutators.includes('mut_execution_window');
    const hasGateMut = snapshot.weeklyMutators.includes('mut_gate_crescendo');
    const hasShadow6 = snapshot.synergyBonuses.executeThreshold >= 0.18;
    const hpRatio = boss.maxHp > 0 ? boss.hp / boss.maxHp : 1;
    const inExecWindow = hasExecMut && hpRatio <= 0.45;
    const inShellWindow = hasExecMut && boss.shield <= 0 && hpRatio >= 0.7;
    const inGateInner = hasGateMut && boss.dangerRatio >= 0.6;
    const inGateOuter = hasGateMut && boss.dangerRatio < 0.42;
    const gateBand = inGateInner ? 'in' : inGateOuter ? 'out' : 'mid';
    const breakerKey =
      telTenths > 0
        ? getBossBreakerHotkeys(ultPreviews)
            .map((k) => {
              const action = SLOT_KEY_ACTIONS[k - 1];
              return action ? formatKeyCodeLabel(keybindings[action]) : String(k);
            })
            .join(',')
        : '';
    const key = `${boss.id}|${hpInt}/${boss.maxHp}|${shInt}/${boss.maxShield}|${telTenths}|${breakerKey}|${boss.isStealth ? 1 : 0}|${hasExecMut ? 1 : 0}:${hasShadow6 ? 1 : 0}:${inExecWindow ? 1 : 0}:${inShellWindow ? 1 : 0}|${hasGateMut ? gateBand : '0'}|${bossReserve.status}:${bossReserve.chipLabel}`;
    if (key === this.lastBossKey) return;
    this.lastBossKey = key;

    this.bossBarEl.classList.remove('hidden');
    const def = ENEMY_DEFS[boss.type];
    const tags: string[] = [];
    if (boss.isFlying) tags.push('飞行·高台防空');
    if (boss.isStealth) tags.push('隐身·影/大招破隐');
    if (inExecWindow) tags.push('⚔斩势≤45%');
    else if (inShellWindow) tags.push('硬壳≥70%');
    if (inGateInner) tags.push('⚔临关≥60%(+20%·1.5×盾)');
    else if (inGateOuter) tags.push('前段<42%(-20%直伤)');
    const tagStr = tags.length > 0 ? ` [${tags.join(' | ')}]` : '';
    this.bossNameEl.textContent = `首领 · ${def.name}${tagStr}`;
    if (bossReserve.status !== 'none') {
      this.bossReserveEl.className = `boss-reserve-chip tone-${bossReserve.status}`;
      this.bossReserveEl.textContent = bossReserve.chipLabel;
      this.bossReserveEl.title = bossReserve.tooltip;
    } else {
      this.bossReserveEl.className = 'boss-reserve-chip hidden';
      this.bossReserveEl.textContent = '';
      this.bossReserveEl.title = '';
    }
    this.bossNumbersEl.textContent =
      shInt > 0 ? `${hpInt} / ${boss.maxHp} (+${shInt}盾)` : `${hpInt} / ${boss.maxHp}`;

    const hpPct = boss.maxHp > 0 ? Math.max(0, Math.min(100, hpRatio * 100)) : 0;
    const shPct =
      boss.maxShield > 0 && boss.shield > 0
        ? Math.max(0, Math.min(100, (boss.shield / boss.maxShield) * 100))
        : 0;
    this.bossHpFillEl.style.width = `${hpPct}%`;
    this.bossShieldFillEl.style.width = `${shPct}%`;
    this.bossBarEl.classList.toggle('exec-window-open', inExecWindow || inGateInner);

    const ticks: string[] = [];
    if (hasShadow6) {
      ticks.push(`<span class="boss-threshold-tick shadow-tick" data-threshold="30" style="left:30%"></span>`);
    }
    if (hasExecMut) {
      ticks.push(
        `<span class="boss-threshold-tick exec-tick${inExecWindow ? ' lit' : ''}" data-threshold="45" style="left:45%"></span>`,
      );
      ticks.push(
        `<span class="boss-threshold-tick shell-tick${inShellWindow ? ' lit' : ''}" data-threshold="70" style="left:70%"></span>`,
      );
    }
    const ticksHtml = ticks.join('');
    if (this.bossThresholdLayerEl.innerHTML !== ticksHtml) {
      this.bossThresholdLayerEl.innerHTML = ticksHtml;
    }

    const isTelegraph = boss.bossTelegraphTimer > 0;
    this.bossBarEl.classList.toggle('telegraphing', isTelegraph);
    this.bossTelegraphEl.classList.toggle('hidden', !isTelegraph);
    if (isTelegraph) {
      this.bossTelegraphEl.textContent = formatBossTelegraphBanner(
        boss.bossSkillName,
        boss.bossTelegraphTimer,
        ultPreviews,
        keybindings,
      );
    }
  }

  private renderResonancePill(
    snapshot: SimSnapshot,
    isReplay: boolean,
    comboSummary: ComboAndResonanceSummary,
  ): void {
    const maxWindow = getDifficultyDef(snapshot.difficulty).ultResonanceWindowSec;
    const active = snapshot.phase === 'wave' && maxWindow > 0 && snapshot.ultResonanceTimer > 0;
    const tenths = active ? Math.max(1, Math.ceil(snapshot.ultResonanceTimer * 10)) : 0;
    const key = active
      ? `${snapshot.difficulty}:${tenths}:${isReplay ? 1 : 0}:${comboSummary.resonanceSubtitle}`
      : 'off';
    if (key === this.lastResonanceKey) return;
    this.lastResonanceKey = key;
    this.lastResonanceVisible = active;

    this.resonancePillEl.classList.toggle('hidden', !active);
    if (!active) return;

    this.resonanceTimeEl.textContent = `${(tenths / 10).toFixed(1)}s`;
    const pct = Math.max(0, Math.min(100, Math.round((snapshot.ultResonanceTimer / maxWindow) * 100)));
    this.resonanceFillEl.style.width = `${pct}%`;
    this.resonanceSubEl.textContent = comboSummary.resonanceSubtitle;
    this.resonancePillEl.classList.toggle('has-exempt', comboSummary.exemptHotkeys.length > 0);
  }

  private renderSetupWindowPill(
    snapshot: SimSnapshot,
    isReplay: boolean,
    comboSummary: ComboAndResonanceSummary,
  ): void {
    const active =
      snapshot.phase === 'wave' &&
      comboSummary.maxSetupTimer > 0 &&
      (comboSummary.primedEffectiveCount >= 2 || comboSummary.hasPrimedBoss) &&
      comboSummary.hasPayoffReadyOrNear;
    const tenths = active ? Math.max(1, Math.ceil(comboSummary.maxSetupTimer * 10)) : 0;
    const key = active
      ? `${tenths}:${comboSummary.primedCount}:${comboSummary.hasPrimedBoss ? 1 : 0}:${comboSummary.chizhuSetupExpiring ? 1 : 0}:${isReplay ? 1 : 0}`
      : 'off';
    if (key === this.lastSetupWindowKey) return;
    this.lastSetupWindowKey = key;
    this.lastSetupWindowVisible = active;

    this.setupWindowPillEl.classList.toggle('hidden', !active);
    if (!active) return;

    this.setupWindowTimeEl.textContent = `${(tenths / 10).toFixed(1)}s`;
    const pct = Math.max(0, Math.min(100, Math.round((comboSummary.maxSetupTimer / 4.5) * 100)));
    this.setupWindowFillEl.style.width = `${pct}%`;
    const expiring = comboSummary.chizhuSetupExpiring || comboSummary.maxSetupTimer <= 0.8;
    this.setupWindowPillEl.classList.toggle('expiring', expiring);
    this.setupWindowSubEl.textContent = comboSummary.chizhuSetupExpiring
      ? `⚠ ≤0.25s · 赤烛落火已赶不及（印记×${comboSummary.primedCount}）`
      : comboSummary.hasPrimedBoss
        ? `首领已挂起手印记（共×${comboSummary.primedCount}）· 接输出打✦连招绝机`
        : `已挂 ${comboSummary.primedCount} 敌起手印记 · 接输出打✦连招绝机`;
  }

  private renderCrossfirePill(snapshot: SimSnapshot, isReplay: boolean): void {
    const hasMut = snapshot.weeklyMutators.includes('mut_crossfire_tempo');
    const winTimer = hasMut && snapshot.phase === 'wave' ? (snapshot.mutCrossfireWindowTimer ?? 0) : 0;
    const asTimer = hasMut && snapshot.phase === 'wave' ? (snapshot.mutCrossfireAsBuffTimer ?? 0) : 0;
    const lastHeroId = hasMut ? (snapshot.mutCrossfireLastHeroId ?? null) : null;
    const active = winTimer > 0 || asTimer > 0;
    const winTenths = winTimer > 0 ? Math.max(1, Math.ceil(winTimer * 10)) : 0;
    const asTenths = asTimer > 0 ? Math.max(1, Math.ceil(asTimer * 10)) : 0;
    const key = active ? `${winTenths}:${asTenths}:${lastHeroId ?? ''}:${isReplay ? 1 : 0}` : 'off';
    if (key === this.lastCrossfireKey) return;
    this.lastCrossfireKey = key;
    this.lastCrossfireVisible = active;

    this.crossfirePillEl.classList.toggle('hidden', !active);
    if (!active) return;

    const windowOpen = winTimer > 0;
    const urgent = windowOpen && winTimer <= 0.8;
    this.crossfirePillEl.classList.toggle('urgent', urgent);
    this.crossfirePillEl.classList.toggle('buff-only', !windowOpen);
    if (windowOpen) {
      const heroName = lastHeroId ? HERO_DEFS[lastHeroId].name : '前将';
      this.crossfireTitleEl.textContent = `⇄ 接力 · 上将:${heroName}`;
      this.crossfireTimeEl.textContent = `${(winTenths / 10).toFixed(1)}s`;
      const pct = Math.max(0, Math.min(100, Math.round((winTimer / 4.5) * 100)));
      this.crossfireFillEl.style.width = `${pct}%`;
      this.crossfireSubEl.textContent = '异将绝机 +22%/+10能/全队速+12% · 非绝机断窗';
      this.crossfireAsChipEl.classList.toggle('hidden', asTenths <= 0);
      if (asTenths > 0) {
        this.crossfireAsChipEl.textContent = `⚡速+12% ${(asTenths / 10).toFixed(1)}s`;
      }
    } else {
      this.crossfireTitleEl.textContent = '⚡ 连阵激速 · 全队攻速+12%';
      this.crossfireTimeEl.textContent = `${(asTenths / 10).toFixed(1)}s`;
      const pct = Math.max(0, Math.min(100, Math.round((asTimer / 3.0) * 100)));
      this.crossfireFillEl.style.width = `${pct}%`;
      this.crossfireSubEl.textContent = '再打破阵绝机重开 4.5s 异将接力窗';
      this.crossfireAsChipEl.classList.add('hidden');
    }
  }

  private syncWaveStatusDock(snapshot: SimSnapshot, isReplay: boolean): void {
    const anyVisible =
      this.lastResonanceVisible || this.lastSetupWindowVisible || this.lastCrossfireVisible;
    const dockKey = anyVisible
      ? isReplay
        ? 'replay'
        : snapshot.bench.length > 0
          ? 'bench'
          : 'base'
      : 'off';
    if (dockKey === this.lastWaveDockKey) return;
    this.lastWaveDockKey = dockKey;
    this.waveStatusDockEl.classList.toggle('hidden', !anyVisible);
    if (!anyVisible) return;
    this.waveStatusDockEl.classList.toggle('above-replay', isReplay);
    this.waveStatusDockEl.classList.toggle('above-bench', !isReplay && snapshot.bench.length > 0);
  }

  private renderSynergies(snapshot: SimSnapshot): void {
    const key = snapshot.synergies.map((s) => `${s.tag}:${s.count}:${s.activeTier}`).join('|');
    if (key === this.lastSynergyKey) return;
    this.lastSynergyKey = key;

    const sorted = [...snapshot.synergies].sort(
      (a, b) => b.activeTier - a.activeTier || b.count - a.count,
    );

    this.synergyListEl.innerHTML = sorted
      .map((s) => {
        const def = SYNERGY_DEFS[s.tag];
        const activeTierDef = def.tiers.find((t) => t.tier === s.activeTier);
        const missing = s.nextTier !== null ? Math.max(0, s.nextTier - s.count) : 0;

        let statusHtml: string;
        if (s.activeTier === 6) {
          statusHtml = `<span class="syn-state maxed">6阶·满</span>`;
        } else if (s.activeTier > 0) {
          statusHtml = `<span class="syn-state unlocked">${s.activeTier}阶「${activeTierDef?.label ?? ''}」</span><span class="syn-missing">差${missing}启${s.nextTier}</span>`;
        } else if (s.count > 0) {
          statusHtml = `<span class="syn-missing close">差${missing}启2阶</span>`;
        } else {
          statusHtml = `<span class="syn-missing muted">0/2</span>`;
        }

        const pips = [2, 4, 6]
          .map((t) => `<span class="tier-pip${s.activeTier >= t ? ' lit' : ''}">${t}</span>`)
          .join('');
        const tooltip = def.tiers.map((t) => `${t.tier}阶(${t.label})：${t.desc}`).join('\n');
        const cls =
          s.activeTier > 0 ? 'synergy-row active' : s.count > 0 ? 'synergy-row near' : 'synergy-row';

        return `<div class="${cls}" title="${tooltip}">
          <span class="synergy-tag tag-${def.color}">${s.tag}</span>
          <span class="syn-count">${s.count}</span>
          <span class="syn-inline-status">${statusHtml}</span>
          <span class="syn-pips">${pips}</span>
        </div>`;
      })
      .join('');
  }

  private renderRunes(snapshot: SimSnapshot): void {
    const key = `${snapshot.runes.length}:${snapshot.runes.join(',')}|${snapshot.endlessPacts.join(',')}`;
    if (key === this.lastRuneKey) return;
    this.lastRuneKey = key;

    const pactCounts = new Map<EndlessPactId, number>();
    let validPactTotal = 0;
    for (let i = 0; i < snapshot.endlessPacts.length; i++) {
      const pid = snapshot.endlessPacts[i]!;
      if (!isValidEndlessPactId(pid)) continue;
      pactCounts.set(pid, (pactCounts.get(pid) ?? 0) + 1);
      validPactTotal += 1;
    }

    this.runeCountEl.textContent =
      validPactTotal > 0 ? `${snapshot.runes.length} + ${validPactTotal}策` : String(snapshot.runes.length);

    if (snapshot.runes.length === 0 && validPactTotal === 0) {
      this.runeTrayEl.innerHTML = '<div class="rune-empty">过波后三选一获取组合符文</div>';
      return;
    }
    const pactsHtml = [...pactCounts.entries()]
      .map(([pid, count]) => {
        const p = ENDLESS_PACT_DEFS[pid];
        const qty = count > 1 ? ` ×${count}` : '';
        return `<span class="rune-chip pact-chip" title="${escapeHtml(`无尽奇策 · ${p.name}${qty}\n${p.headline}\n${p.subline}`)}">奇策·${escapeHtml(p.name)}${qty}</span>`;
      })
      .join('');

    const runesHtml = snapshot.runes
      .map((id) => {
        const r = RUNE_DEFS[id];
        return `<span class="rune-chip rarity-${r.rarity}" title="${escapeHtml(`${r.name}：${r.shortEffect}\n${r.desc}`)}">${escapeHtml(r.name)}</span>`;
      })
      .join('');
    this.runeTrayEl.innerHTML = `${pactsHtml}${runesHtml}`;
  }

  private renderInspector(
    snapshot: SimSnapshot,
    focusSlot: number | null,
    isReplay: boolean,
    explicitSelect = false,
    selectedSlot: number | null = null,
    selectedBench: number | null = null,
    hoveredSlot: number | null = null,
  ): void {
    const swapDiff =
      !isReplay && snapshot.phase === 'prep'
        ? buildPrepSwapComparison(snapshot, selectedSlot, selectedBench, hoveredSlot)
        : null;
    if (swapDiff) {
      const diffKey = `swapdiff:${snapshot.mapId}:${snapshot.difficulty}:${snapshot.wave}:${snapshot.runes.length}:${snapshot.endlessPacts.join(',')}:${snapshot.endlessAffixes.join(',')}:${snapshot.weeklyMutators.join(',')}:${selectedSlot ?? 'n'}:${selectedBench ?? 'n'}:${hoveredSlot ?? 'n'}:${swapDiff.primary.heroId}${swapDiff.primary.star}:${swapDiff.primary.fitAfter}:${swapDiff.primary.rangeAfter ?? 'n'}:${swapDiff.primary.covAfter ?? 'n'}:${swapDiff.primary.chips.map((c) => c.label).join('|')}:${swapDiff.partner?.heroId ?? 'none'}${swapDiff.partner?.star ?? 0}:${swapDiff.partner?.fitAfter ?? ''}:${swapDiff.partner?.rangeAfter ?? 'n'}:${swapDiff.partner?.covAfter ?? 'n'}:${swapDiff.partner?.chips.map((c) => c.label).join('|') ?? ''}:${swapDiff.triBalanceDelta}:${swapDiff.brokenMirrorPartners.join(',')}:${swapDiff.synergyChanges.map((c) => `${c.tag}${c.fromTier}>${c.toTier}`).join(',')}`;
      if (diffKey === this.lastInspectorKey) return;
      this.lastInspectorKey = diffKey;
      this.inspectorStatsEl = null;
      this.lastInspectorStatsText = '';
      this.inspectorEl.classList.toggle('mobile-active', explicitSelect);
      this.hudRightEl.classList.toggle('has-mobile-inspector', explicitSelect);

      const modeTitle =
        swapDiff.mode === 'swap'
          ? '⇄ 换位对比'
          : swapDiff.mode === 'replace'
            ? '⇄ 替补对比'
            : swapDiff.mode === 'deploy'
              ? '↗ 上阵预览'
              : '→ 移位预览';
      const fmtDelta = (before: number | null, after: number | null, suffix: string): string => {
        if (after === null) return before !== null ? `${before}${suffix}` : '';
        if (before === null) return `<b>${after}${suffix}</b>`;
        const d = after - before;
        if (Math.abs(d) < 1) return `${after}${suffix}`;
        const cls = d > 0 ? 'up' : 'down';
        const sign = d > 0 ? `+${d}` : String(d);
        return `${before}→<b>${after}${suffix}</b><span class="swap-diff-delta ${cls}">(${sign})</span>`;
      };
      const renderRow = (row: typeof swapDiff.primary): string => {
        const stars = row.star > 1 ? ` ${'★'.repeat(row.star)}` : '';
        const fitText =
          row.fitBefore && row.fitBefore !== row.fitAfter
            ? `${row.fitBefore}→${row.fitAfter}`
            : row.fitAfter;
        const rangeHtml =
          row.rangeAfter !== null
            ? `<span>射程 ${fmtDelta(row.rangeBefore, row.rangeAfter, '')}</span>`
            : '';
        const passNote =
          row.passAfter !== null && row.passAfter >= 2
            ? `<span class="swap-diff-pass">${row.passAfter}段交叉</span>`
            : '';
        const covHtml =
          row.covAfter !== null
            ? `<span>路程 ${fmtDelta(row.covBefore, row.covAfter, '%')}${passNote}</span>`
            : row.covBefore !== null
              ? `<span>原路程 ${row.covBefore}%</span>`
              : '';
        const orderedChips = [...row.chips].sort((a, b) =>
          (a.tone === 'warn' ? 0 : 1) - (b.tone === 'warn' ? 0 : 1),
        );
        const chipsHtml = orderedChips
          .slice(0, 4)
          .map(
            (ch) => `<span class="swap-diff-chip tone-${ch.tone}">${escapeHtml(ch.label)}</span>`,
          )
          .join('');
        return `<div class="swap-diff-row tone-${row.fitAfterTone}">
          <div class="swap-diff-row-top">
            <span class="swap-diff-name">${escapeHtml(row.heroName)}${stars}</span>
            <span class="swap-diff-route">${escapeHtml(row.fromLabel)}→${escapeHtml(row.toLabel)}</span>
            <span class="swap-diff-fit tone-${row.fitAfterTone}">${escapeHtml(fitText)}</span>
          </div>
          ${rangeHtml || covHtml ? `<div class="swap-diff-metrics">${rangeHtml}${covHtml}</div>` : ''}
          ${chipsHtml ? `<div class="swap-diff-chips">${chipsHtml}</div>` : ''}
        </div>`;
      };
      const globalChips: string[] = [];
      if (swapDiff.triBalanceDelta === 'activates') {
        globalChips.push('<span class="swap-diff-chip tone-good">✦ 立启三才镇岳阵</span>');
      } else if (swapDiff.triBalanceDelta === 'breaks') {
        globalChips.push('<span class="swap-diff-chip tone-warn">⚠ 将断三才镇岳阵</span>');
      }
      if (swapDiff.brokenMirrorPartners.length > 0) {
        globalChips.push(
          `<span class="swap-diff-chip tone-warn">⚠ 断镜映(${escapeHtml(swapDiff.brokenMirrorPartners.join('、'))})</span>`,
        );
      }
      for (const sc of swapDiff.synergyChanges) {
        globalChips.push(
          sc.kind === 'activated'
            ? `<span class="swap-diff-chip tone-good">✦ 启 ${escapeHtml(sc.tag)}(${sc.toTier})</span>`
            : `<span class="swap-diff-chip tone-warn">⚠ 断 ${escapeHtml(sc.tag)}(${sc.fromTier})</span>`,
        );
      }
      this.inspectorEl.innerHTML = `<div class="swap-diff-card" data-role="swap-diff">
        <div class="panel-heading"><span>${modeTitle}</span><span>点击确认</span></div>
        ${renderRow(swapDiff.primary)}
        ${swapDiff.partner ? renderRow(swapDiff.partner) : ''}
        ${globalChips.length > 0 ? `<div class="swap-diff-chips global">${globalChips.join('')}</div>` : ''}
      </div>`;
      return;
    }

    const mapSlots = getMapDef(snapshot.mapId).slots;
    const slotIndex =
      focusSlot !== null && focusSlot >= 0 && focusSlot < mapSlots.length
        ? focusSlot
        : (snapshot.heroes[0]?.slotIndex ?? 0);
    const slotDef = mapSlots[slotIndex]!;
    const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
    const terrain = getTerrainBonus(slotDef.terrain, snapshot.weeklyMutators, terrainResExtra);
    const hero = snapshot.slots[slotIndex];
    const canMoveBench =
      !isReplay && snapshot.phase === 'prep' && snapshot.heroes.length > 1 && snapshot.bench.length < 6;
    const mobileActive = Boolean(explicitSelect && hero && !isReplay);
    const doubleTerrainBit = snapshot.weeklyMutators.includes('mut_choke_mastery') ? 1 : 0;
    const idealResMutBit = snapshot.weeklyMutators.includes('mut_ideal_resonance') ? 1 : 0;
    const isResonant = hero ? isSlotIdealResonant(snapshot, slotIndex) : false;
    const mirrorInfo = hero ? describeSlotMirrorLink(snapshot, slotIndex) : null;
    const mirrorKey = mirrorInfo
      ? `${mirrorInfo.partnerSlot}:${mirrorInfo.partnerHeroId}:${mirrorInfo.leylineActive ? 1 : 0}:${mirrorInfo.sharedBonusShort}`
      : 'none';
    const leylineInfo = describeActiveMapLeylineForSlot(snapshot, slotIndex);
    const leylineKey = leylineInfo ? `${leylineInfo.tone}:${leylineInfo.text}` : 'none';
    const gateChip = hero ? describeGateCrescendoSlotChip(snapshot, slotIndex) : null;
    const gateChipKey = gateChip ? `${gateChip.tone}:${gateChip.text}` : 'none';

    const key = hero
      ? `${snapshot.mapId}:${snapshot.difficulty}:${doubleTerrainBit}:${idealResMutBit}:${isResonant ? 1 : 0}:${terrainResExtra}:${slotIndex}:${hero.id}:${hero.star}:${Math.round(hero.effectiveRange)}:${canMoveBench ? 1 : 0}:${mobileActive ? 1 : 0}:${mirrorKey}:${leylineKey}:${gateChipKey}`
      : `${snapshot.mapId}:${snapshot.difficulty}:${doubleTerrainBit}:${idealResMutBit}:${terrainResExtra}:${slotIndex}:empty:${snapshot.phase}:0:${leylineKey}`;
    const statsText = hero
      ? `伤 ${Math.round(hero.totalDamage)} · 杀 ${hero.kills} · 招 ${hero.ultCasts}`
      : '';
    if (key === this.lastInspectorKey) {
      if (hero && this.inspectorStatsEl && statsText !== this.lastInspectorStatsText) {
        this.lastInspectorStatsText = statsText;
        this.inspectorStatsEl.textContent = statsText;
      }
      return;
    }
    this.lastInspectorKey = key;
    this.inspectorEl.classList.toggle('mobile-active', mobileActive);
    this.hudRightEl.classList.toggle('has-mobile-inspector', mobileActive);

    const leylineHtml = leylineInfo
      ? `<div class="inspector-leyline-chip tone-${leylineInfo.tone}">${escapeHtml(leylineInfo.text)}</div>`
      : '';

    if (!hero) {
      this.inspectorStatsEl = null;
      this.lastInspectorStatsText = '';
      this.inspectorEl.innerHTML = `
        <div class="panel-heading"><span>符位 #${slotDef.hotkey}</span><span>${terrain.label}</span></div>
        <div class="inspector-title">空置符位</div>
        <div class="inspector-line">地形加成：<b>${terrain.desc}</b></div>
        ${leylineHtml}
        <div class="inspector-meta">${snapshot.phase === 'prep' ? '备战期可将英雄移至此处' : '波次结束后可调位'}</div>
      `;
      return;
    }

    const def = HERO_DEFS[hero.id];
    const fit = getHeroTerrainFit(hero.id, slotDef.terrain);
    const slotMisMult = computeSlotMismatchDamageMult(snapshot, slotIndex);
    const misPenaltyTag =
      slotMisMult < 1 ? ` · 失位 -${Math.round((1 - slotMisMult) * 100)}%伤` : '';
    const idealResTag =
      idealResMutBit === 1 && isResonant ? ' · 地脉同调 (+12%暴/+15%穿/+10%能)' : '';
    const fitTone =
      fit.fit === 'ideal' || (idealResMutBit === 1 && isResonant && slotMisMult >= 1)
        ? 'ideal'
        : fit.fit;
    const fitLabel =
      fit.fit === 'ideal'
        ? `地形绝配${idealResTag}`
        : idealResMutBit === 1 && isResonant
          ? `跨岸同调${idealResTag}${misPenaltyTag}`
          : fit.fit === 'good'
            ? '地形良好'
            : `可换位${misPenaltyTag}`;
    const starText = hero.star > 1 ? ` ${'★'.repeat(hero.star)}` : '';
    const benchBtn = canMoveBench
      ? `<button class="hud-btn mini-btn" type="button" data-move-bench="${slotIndex}">移入备战席</button>`
      : '';
    const mirrorHtml = mirrorInfo
      ? `<div class="inspector-mirror-chip${mirrorInfo.leylineActive ? ' leyline' : ''}" title="${escapeHtml(mirrorInfo.tooltip)}">${escapeHtml(mirrorInfo.inspectorSummary)}</div>`
      : '';
    const gateChipHtml = gateChip
      ? `<div class="inspector-leyline-chip tone-${gateChip.tone}">${escapeHtml(gateChip.text)}</div>`
      : '';

    this.inspectorEl.innerHTML = `
      <div class="panel-heading"><span>${def.name}${starText} · ${def.tags.join('/')}</span><span>#${slotDef.hotkey} ${terrain.label}</span></div>
      <div class="inspector-fit fit-${fitTone}"><b>${fitLabel}</b> · ${fit.reason}</div>
      ${mirrorHtml}
      ${leylineHtml}
      ${gateChipHtml}
      <div class="inspector-meta">${def.title} · 射程 ${Math.round(hero.effectiveRange)}</div>
      <div class="inspector-line"><b>被动·${def.passiveName}</b>：${def.passiveDesc}</div>
      <div class="inspector-line"><b>大招·${def.ultName}</b>：${def.ultDesc}</div>
      <div class="inspector-foot">
        <span class="inspector-meta" data-role="inspector-stats">${statsText}</span>
        ${benchBtn}
      </div>
    `;
    this.inspectorStatsEl = this.inspectorEl.querySelector('[data-role="inspector-stats"]');
    this.lastInspectorStatsText = statsText;
  }

  private renderBench(
    snapshot: SimSnapshot,
    selectedBench: number | null,
    isReplay: boolean,
  ): void {
    const show = !isReplay && snapshot.bench.length > 0;
    this.benchBarEl.classList.toggle('hidden', !show);
    if (!show) {
      this.lastBenchKey = '';
      return;
    }

    const key = `${snapshot.phase}|${selectedBench}|${snapshot.bench.map((b) => `${b.instanceId}:${b.id}:${b.star}`).join(',')}`;
    if (key === this.lastBenchKey) return;
    this.lastBenchKey = key;

    const chips = snapshot.bench
      .map((b, idx) => {
        const def = HERO_DEFS[b.id];
        const star = b.star > 1 ? ` ${'★'.repeat(b.star)}` : '';
        const sel = selectedBench === idx ? ' selected' : '';
        const recTerrain = recommendedTerrainType(b.id);
        const terrainShort = recTerrain === 'highland' ? '高' : recTerrain === 'choke' ? '隘' : '泉';
        const counterTag = def.tags.includes('影')
          ? '反隐'
          : CHARGE_SHATTER_ULT_HERO_IDS.has(b.id)
            ? '断冲'
            : SHIELD_ULT_HERO_IDS.has(b.id)
              ? '筑盾'
              : '';
        const counterHtml = counterTag ? `<span class="bench-counter-tag">${counterTag}</span>` : '';
        return `<button class="bench-chip${sel}" type="button" data-bench-idx="${idx}" ${snapshot.phase !== 'prep' ? 'disabled' : ''}>
          <b>${def.name}${star}</b> <span>${def.tags.join('/')}</span><span class="bench-micro-tag t-${recTerrain}">${terrainShort}</span>${counterHtml}
        </button>`;
      })
      .join('');
    this.benchBarEl.innerHTML = `<span class="bench-label">备战席 (${snapshot.bench.length}/6)</span><div class="bench-items">${chips}</div>`;
  }

  private formatReplayClock(sec: number): string {
    const whole = Math.max(0, Math.floor(sec));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private renderAnalyticsHtml(
    snapshot: SimSnapshot,
    timeline: ReplayTimelineSummary | null,
    mode: 'end' | 'replay',
  ): string {
    const analytics = computeRunAnalytics(snapshot);
    const maxDmg = Math.max(1, analytics.rows[0]?.damage ?? 1);
    const synHtml =
      analytics.activeSynergies.length > 0
        ? `<div class="analytics-synergies">${analytics.activeSynergies
            .map((s) => `<span class="analytics-syn-chip">${escapeHtml(s.tag)}(${s.tier}阶)</span>`)
            .join('')}</div>`
        : '';
    const rowsHtml =
      analytics.rows.length === 0
        ? '<div class="meta-empty">尚未上阵英雄</div>'
        : analytics.rows
            .map((r) => {
              const starText = r.star > 1 ? ` ${'★'.repeat(r.star)}` : '';
              const widthPct = Math.max(2, Math.round((r.damage / maxDmg) * 100));
              const mvpBadge = r.isMvp ? '<span class="analytics-mvp-badge">MVP</span>' : '';
              return `<div class="analytics-row" data-analytics-hero="${r.heroId}">
                <div class="analytics-hero">${mvpBadge}<b>${escapeHtml(r.name)}${starText}</b><span class="analytics-terrain">${escapeHtml(r.terrainLabel)}</span></div>
                <div class="analytics-bar-track"><div class="analytics-bar-fill ${r.color}" style="width:${widthPct}%"></div></div>
                <div class="analytics-metrics"><b>${r.damage.toLocaleString()}</b> (${r.damageSharePct}%) · ${r.kills}杀 · ${r.ultCasts}招</div>
              </div>`;
            })
            .join('');
    const skipSingleWaveTimeline =
      mode === 'end' && snapshot.puzzleId !== undefined && snapshot.totalWaves <= 1;
    const timelineHtml = skipSingleWaveTimeline
      ? ''
      : renderWaveTimelineHtml(timeline, mode, snapshot.wave);
    const omitLeakedInEndHead =
      mode === 'end' && snapshot.puzzleId !== undefined && snapshot.runes.length === 0;
    const headSummary =
      mode === 'end'
        ? omitLeakedInEndHead
          ? `总伤 ${analytics.totalHeroDamage.toLocaleString()}`
          : `总伤 ${analytics.totalHeroDamage.toLocaleString()} · 漏怪 ${analytics.enemiesLeaked}`
        : `总伤 ${analytics.totalHeroDamage.toLocaleString()} · 绝机 ${analytics.perfectUlts}/${analytics.ultCasts} (${analytics.perfectUltPct}%) · 漏怪 ${analytics.enemiesLeaked}`;
    return `<div class="analytics-panel" data-role="run-analytics-panel">
      <div class="analytics-head">
        <span><strong>战局伤害复盘</strong> · ${headSummary}</span>
        ${synHtml}
      </div>
      ${rowsHtml}
      ${timelineHtml}
    </div>`;
  }

  private renderReplayTheaterBar(snapshot: SimSnapshot, options: HudViewOptions): void {
    const rs = options.replayState;
    if (!rs) {
      if (this.replayScrubbing) {
        this.replayScrubbing = false;
        this.replayScrubPointerId = null;
        this.replayTimelineEl.classList.remove('scrubbing');
      }
      this.lastReplayProgressRatio = 0;
      this.lastReplayElapsedSec = 0;
      this.lastReplayTotalSec = 0;
      if (this.lastReplayBarKey !== '') {
        this.lastReplayBarKey = '';
        this.replayBarEl.classList.add('hidden');
      }
      if (this.lastReplayMarkersKey !== '') {
        this.lastReplayMarkersKey = '';
        this.replayTimelineMarkersEl.innerHTML = '';
        this.replayMarkerLegendEl.innerHTML = '';
        this.replayMarkerLegendEl.classList.add('hidden');
      }
      if (this.lastReplayAnalyticsKey !== '') {
        this.lastReplayAnalyticsKey = '';
        this.lastReplayAnalyticsTick = -1;
        this.replayAnalyticsEl.classList.add('hidden');
      }
      return;
    }

    const timeline = options.runTimeline;
    const problemCount = timeline?.problemWaves.length ?? 0;
    const bossCount = timeline?.bossWaves.length ?? 0;
    const jumpMode = problemCount > 0 ? `p:${problemCount}` : bossCount > 0 ? `b:${bossCount}` : 'none';

    const pctTenths = Math.round(rs.progressRatio * 1000);
    const elapsedWhole = Math.floor(rs.elapsedSec);
    const totalWhole = Math.floor(rs.totalSec);
    const hashState = rs.finished
      ? rs.hashMatched === true
        ? `ok:${rs.finalHash?.slice(0, 8) ?? ''}`
        : rs.hashMatched === false
          ? rs.balanceVersionMismatch
            ? 'warn'
            : 'fail'
          : 'unverified'
      : 'running';
    const waveLabel = snapshot.endlessMode
      ? `无尽 W${snapshot.wave}`
      : `W${snapshot.wave}/${snapshot.totalWaves}`;
    const versionWarn = rs.balanceVersionNotice ?? '';
    const key = `${rs.label}|${waveLabel}|${rs.lastActionLabel}|${rs.speed}|${rs.paused ? 1 : 0}|${rs.finished ? 1 : 0}|${pctTenths}|${elapsedWhole}/${totalWhole}|${hashState}|${versionWarn}|${options.replayTheaterNotice}|${options.replayAnalyticsOpen ? 1 : 0}|${jumpMode}`;
    if (key !== this.lastReplayBarKey) {
      this.lastReplayBarKey = key;

      this.lastReplayProgressRatio = rs.progressRatio;
      this.lastReplayElapsedSec = rs.elapsedSec;
      this.lastReplayTotalSec = rs.totalSec;
      this.replayBarEl.classList.remove('hidden');
      this.replayLabelEl.textContent = rs.label ? `${rs.label} · ${waveLabel}` : waveLabel;
      this.replayActionEl.textContent = rs.lastActionLabel;
      const clockText = `${this.formatReplayClock(rs.elapsedSec)} / ${this.formatReplayClock(rs.totalSec)}`;
      if (!this.replayScrubbing) {
        this.replayTimeEl.textContent = clockText;
      }

      if (rs.finished) {
        this.replayHashEl.classList.remove('hidden');
        if (rs.hashMatched === true) {
          this.replayHashEl.className = 'replay-bar-hash ok';
          this.replayHashEl.textContent = `✓ 哈希一致 #${rs.finalHash?.slice(0, 8) ?? ''}`;
        } else if (rs.hashMatched === false) {
          if (rs.balanceVersionMismatch) {
            this.replayHashEl.className = 'replay-bar-hash warn';
            this.replayHashEl.textContent = '⚠ 跨版本结果差异';
          } else {
            this.replayHashEl.className = 'replay-bar-hash fail';
            this.replayHashEl.textContent = '✗ 哈希不一致';
          }
        } else {
          this.replayHashEl.className = 'replay-bar-hash neutral';
          this.replayHashEl.textContent = `已播完 #${rs.finalHash?.slice(0, 8) ?? ''}`;
        }
      } else {
        this.replayHashEl.className = 'replay-bar-hash hidden';
        this.replayHashEl.textContent = '';
      }

      this.replayVersionWarnEl.classList.toggle('hidden', versionWarn.length === 0);
      if (versionWarn.length > 0) {
        this.replayVersionWarnEl.textContent = `⚠ ${versionWarn}`;
      }

      this.replayNoticeEl.classList.toggle('hidden', options.replayTheaterNotice.length === 0);
      if (options.replayTheaterNotice.length > 0) {
        this.replayNoticeEl.textContent = options.replayTheaterNotice;
      }

      this.replayPauseBtn.textContent = rs.finished
        ? '↻ 重播 [空格]'
        : rs.paused
          ? '▶ 继续 [空格]'
          : '⏸ 暂停 [空格]';
      this.replaySpeedBtn.textContent = `${rs.speed}×`;
      this.replayNextWaveBtn.disabled = rs.finished;
      if (problemCount > 0 && timeline) {
        this.replayJumpProblemBtn.className = 'hud-btn mini-btn replay-jump-problem-btn is-problem';
        this.replayJumpProblemBtn.textContent = `⚠ 漏怪波 (${problemCount})`;
        const listText = timeline.problemWaves
          .slice(0, 6)
          .map((w) => `W${w.wave}${w.hpLost > 0 ? `(-${w.hpLost}命)` : '(失守)'}`)
          .join('、');
        this.replayJumpProblemBtn.title = `依次跳转至掉血/失守波次：${listText}`;
      } else if (bossCount > 0 && timeline) {
        this.replayJumpProblemBtn.className = 'hud-btn mini-btn replay-jump-problem-btn is-boss';
        this.replayJumpProblemBtn.textContent = `👑 首领波 (${bossCount})`;
        const listText = timeline.bossWaves.slice(0, 6).map((w) => `W${w.wave}`).join('、');
        this.replayJumpProblemBtn.title = `全程零掉血！依次跳转至首领波次：${listText}`;
      } else {
        this.replayJumpProblemBtn.className = 'hud-btn mini-btn hidden';
        this.replayJumpProblemBtn.textContent = '';
        this.replayJumpProblemBtn.title = '';
      }
      this.replayAnalyticsBtn.classList.toggle('primary', options.replayAnalyticsOpen);
      if (!this.replayScrubbing) {
        const pct = Math.max(0, Math.min(100, rs.progressRatio * 100));
        this.replayTimelineFillEl.style.width = `${pct.toFixed(2)}%`;
        this.replayTimelineThumbEl.style.left = `${pct.toFixed(2)}%`;
        this.replayTimelineEl.setAttribute('aria-valuenow', String(Math.round(pct)));
        this.replayTimelineEl.setAttribute('aria-valuetext', clockText);
      }
    }

    const markersKey =
      timeline && rs.totalTicks > 0
        ? `${rs.totalTicks}|${timeline.problemWaves.map((w) => `${w.wave}:${w.startTick}`).join(',')}|${timeline.bossWaves.map((w) => `${w.wave}:${w.startTick}`).join(',')}`
        : 'empty';
    if (markersKey !== this.lastReplayMarkersKey) {
      this.lastReplayMarkersKey = markersKey;
      if (!timeline || rs.totalTicks <= 0) {
        this.replayTimelineMarkersEl.innerHTML = '';
        this.replayMarkerLegendEl.innerHTML = '';
        this.replayMarkerLegendEl.classList.add('hidden');
      } else {
        const markers: string[] = [];
        let bossMarkerCount = 0;
        let problemMarkerCount = 0;
        const problemWaveSet = new Set<number>(timeline.problemWaves.map((w) => w.wave));
        for (let i = 0; i < timeline.bossWaves.length; i++) {
          const w = timeline.bossWaves[i]!;
          if (problemWaveSet.has(w.wave)) continue;
          const posPct = Math.max(0, Math.min(100, (w.startTick / rs.totalTicks) * 100));
          markers.push(
            `<span class="replay-marker boss" style="left:${posPct.toFixed(2)}%"></span>`,
          );
          bossMarkerCount += 1;
        }
        for (let i = 0; i < timeline.problemWaves.length; i++) {
          const w = timeline.problemWaves[i]!;
          const posPct = Math.max(0, Math.min(100, (w.startTick / rs.totalTicks) * 100));
          markers.push(
            `<span class="replay-marker problem" style="left:${posPct.toFixed(2)}%"></span>`,
          );
          problemMarkerCount += 1;
        }
        this.replayTimelineMarkersEl.innerHTML = markers.join('');
        const legendParts: string[] = [];
        if (bossMarkerCount > 0) {
          legendParts.push('<span class="rm-legend-item"><span class="rm-dot boss">●</span>首领</span>');
        }
        if (problemMarkerCount > 0) {
          legendParts.push('<span class="rm-legend-item"><span class="rm-dot problem">●</span>漏怪</span>');
        }
        this.replayMarkerLegendEl.innerHTML = legendParts.join('');
        this.replayMarkerLegendEl.classList.toggle('hidden', legendParts.length === 0);
      }
    }

    if (!options.replayAnalyticsOpen) {
      if (this.lastReplayAnalyticsKey !== '') {
        this.lastReplayAnalyticsKey = '';
        this.lastReplayAnalyticsTick = -1;
        this.replayAnalyticsEl.classList.add('hidden');
      }
    } else {
      const needsImmediate =
        this.lastReplayAnalyticsKey === '' ||
        rs.paused ||
        rs.finished ||
        snapshot.phase !== 'wave' ||
        this.lastReplayAnalyticsTick < 0 ||
        Math.abs(snapshot.tick - this.lastReplayAnalyticsTick) >= 24;
      if (needsImmediate) {
        const heroSig = snapshot.heroes
          .map((h) => `${h.id}:${h.slotIndex}:${h.star}:${Math.round(h.totalDamage)}:${h.kills}:${h.ultCasts}`)
          .join(',');
        const benchSig = snapshot.bench
          .filter((b) => (b.totalDamage ?? 0) > 0 || (b.kills ?? 0) > 0 || (b.ultCasts ?? 0) > 0)
          .map((b) => `${b.id}:b:${b.star}:${Math.round(b.totalDamage ?? 0)}:${b.kills ?? 0}:${b.ultCasts ?? 0}`)
          .join(',');
        const synSig = snapshot.synergies
          .filter((s) => s.activeTier > 0)
          .map((s) => `${s.tag}:${s.activeTier}`)
          .join(',');
        const tlSig = timeline
          ? `${timeline.waves.length}:${timeline.totalHpLost}:${timeline.totalBossInterrupts}`
          : '0';
        const aKey = `${snapshot.wave}|${snapshot.stats.perfectUlts}/${snapshot.stats.ultCasts}|${snapshot.stats.enemiesLeaked}|${tlSig}|${heroSig}|${benchSig}|${synSig}`;
        this.lastReplayAnalyticsTick = snapshot.tick;
        if (aKey !== this.lastReplayAnalyticsKey) {
          this.lastReplayAnalyticsKey = aKey;
          this.replayAnalyticsEl.classList.remove('hidden');
          this.replayAnalyticsEl.innerHTML = this.renderAnalyticsHtml(snapshot, timeline, 'replay');
        }
      }
    }
  }

  private renderSlots(
    snapshot: SimSnapshot,
    selectedSlot: number | null,
    selectedBench: number | null,
    ultPreviews: readonly (UltPreview | null)[],
    keybindings: KeyBindings,
    isReplay: boolean,
    ultTactics: readonly (LiveUltTactics | null)[] | undefined,
    bossReserve: BossInterruptReserveSummary,
    comboSummary: ComboAndResonanceSummary,
  ): void {
    const mapSlots = getMapDef(snapshot.mapId).slots;
    const isPrepPhase = !isReplay && snapshot.phase === 'prep';
    const selectedHeroId: HeroId | null = isPrepPhase
      ? selectedSlot !== null
        ? (snapshot.slots[selectedSlot]?.id ?? null)
        : selectedBench !== null
          ? (snapshot.bench[selectedBench]?.id ?? null)
          : null
      : null;

    const selectedSourceTerrain =
      isPrepPhase && selectedSlot !== null ? mapSlots[selectedSlot]?.terrain : undefined;

    for (let i = 0; i < mapSlots.length; i++) {
      const slotDef = mapSlots[i]!;
      const slotAction = SLOT_KEY_ACTIONS[i];
      const slotKeyLabel = slotAction ? formatKeyCodeLabel(keybindings[slotAction]) : String(slotDef.hotkey);
      const hero = snapshot.slots[i];
      const refs = this.slotCards[i]!;
      const isSelected = selectedSlot === i;
      const preview = ultPreviews[i] ?? null;
      const hasIdealResMut = snapshot.weeklyMutators.includes('mut_ideal_resonance');
      let swapBadge = null;
      if (selectedHeroId !== null && i !== selectedSlot) {
        const destMirrorPrev =
          snapshot.mapId === 'mirror_crossing'
            ? computeMirrorLinkPreview(
                snapshot,
                selectedHeroId,
                i,
                selectedBench === null ? selectedSlot : null,
                selectedBench === null ? (hero?.id ?? null) : null,
              )
            : null;
        const partnerMirrorPrev =
          hasIdealResMut && selectedBench === null && selectedSlot !== null && hero
            ? computeMirrorLinkPreview(snapshot, hero.id, selectedSlot, i, selectedHeroId)
            : null;
        const breaksMirrorLink =
          snapshot.mapId === 'mirror_crossing' &&
          predictMirrorLinkBreaksAfterMove(
            snapshot,
            selectedHeroId,
            i,
            selectedBench === null ? selectedSlot : null,
            selectedBench === null ? (hero?.id ?? null) : null,
          ).length > 0;
        const triDelta = predictTriBalanceAfterMove(
          snapshot,
          selectedHeroId,
          i,
          selectedBench === null ? selectedSlot : null,
          selectedBench === null ? (hero?.id ?? null) : null,
        );
        const gateZoneForBadge: 'inner' | 'outer_warn' | null =
          snapshot.weeklyMutators.includes('mut_gate_crescendo')
            ? (() => {
                const projRange = computeProjectedHeroRange(
                  selectedHeroId,
                  slotDef.terrain,
                  snapshot.runeBonuses,
                  snapshot.weeklyMutators,
                  getTerrainResonanceExtraRatio(snapshot.endlessPacts),
                  destMirrorPrev?.sharedHighland ?? false,
                );
                const z = classifySlotGateCrescendoZone(snapshot, i, selectedHeroId, projRange);
                if (z === 'inner') return 'inner';
                if (z === 'outer' && !BURN_HERO_IDS.has(selectedHeroId)) return 'outer_warn';
                return null;
              })()
            : null;
        swapBadge = describeSwapFitBadge(
          selectedHeroId,
          slotDef.terrain,
          snapshot.difficulty,
          selectedBench !== null,
          selectedBench === null ? hero?.id : undefined,
          selectedSourceTerrain,
          snapshot.weeklyMutators,
          destMirrorPrev?.sharedIdealTerrain ?? false,
          partnerMirrorPrev?.sharedIdealTerrain ?? false,
          destMirrorPrev?.linkedPartnerSlot !== null && destMirrorPrev !== null,
          triDelta,
          breaksMirrorLink,
          gateZoneForBadge,
        );
      }
      const swapKey = swapBadge ? `${swapBadge.tone}:${swapBadge.label}` : 'none';

      if (!hero) {
        const doubleTerrainBit = snapshot.weeklyMutators.includes('mut_choke_mastery') ? 1 : 0;
        const terrainResExtra = getTerrainResonanceExtraRatio(snapshot.endlessPacts);
        const emptyKey = `empty|${snapshot.mapId}|${doubleTerrainBit}|${terrainResExtra}|${slotKeyLabel}|${isSelected ? 1 : 0}|${snapshot.phase}|${isReplay ? 1 : 0}|${swapKey}`;
        if (emptyKey === refs.lastRenderKey) continue;
        refs.lastRenderKey = emptyKey;

        refs.hotkeyEl.textContent = slotKeyLabel;
        refs.mirrorEl.className = 'slot-mirror-chip hidden';
        refs.mirrorEl.textContent = '';
        refs.mirrorEl.title = '';
        refs.terrainEl.className = `terrain-chip terrain-${slotDef.terrain}`;
        refs.terrainEl.textContent = slotDef.label;
        const swapCls = swapBadge ? ` swap-target-${swapBadge.tone}` : '';
        refs.button.className = `slot-card empty${isSelected ? ' selected' : ''}${swapCls}`;
        refs.nameEl.textContent = '空符位';
        refs.tagsEl.textContent = '';
        refs.tagsEl.style.display = 'none';
        refs.ultEl.textContent = getTerrainBonus(
          slotDef.terrain,
          snapshot.weeklyMutators,
          terrainResExtra,
        ).desc;
        refs.energyTrackEl.style.display = 'none';
        refs.overchargeFillEl.classList.remove('at-cap');
        if (swapBadge) {
          refs.statusEl.className = `prep-fit-badge ${swapBadge.tone}`;
          refs.statusEl.textContent = swapBadge.label;
        } else {
          refs.statusEl.className = '';
          refs.statusEl.textContent = isPrepPhase ? '点击调位' : '未部署';
        }
        refs.statusEl.title = '';
        refs.pctEl.textContent = '';
        continue;
      }

      const def = HERO_DEFS[hero.id];
      const pct = Math.min(100, Math.floor((hero.energy / hero.maxEnergy) * 100));
      const ocExtra = Math.max(0, Math.floor(hero.energy - hero.maxEnergy));
      const ocSpan = Math.max(1, hero.maxOvercharge - hero.maxEnergy);
      const ocPct = ocExtra > 0 ? Math.min(100, Math.floor((ocExtra / ocSpan) * 100)) : 0;
      const isPrep = isPrepPhase;
      const isReady = snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy;
      const resonanceActive = snapshot.phase === 'wave' && snapshot.ultResonanceTimer > 0;
      const tactics =
        isReady && preview
          ? (ultTactics?.[i] ?? evaluateLiveUltTactics(snapshot, preview))
          : null;
      const crossfire = isReady && preview ? evaluateLiveCrossfireUltState(snapshot, preview) : null;
      const willInterrupt = Boolean(tactics?.willInterruptBoss);
      const willBreakCharge = Boolean(tactics?.willBreakCharge && !willInterrupt && !preview?.ultConflict);
      const isComboPerfect = Boolean(
        isReady &&
          !willInterrupt &&
          !willBreakCharge &&
          !preview?.ultConflict &&
          preview?.grade === 'perfect' &&
          tactics?.isComboPayoff,
      );
      const isCrossfireRelay = Boolean(
        isReady && !preview?.ultConflict && crossfire?.state === 'relay',
      );
      const isCrossfireSameRefresh = Boolean(
        isReady && !preview?.ultConflict && crossfire?.state === 'refresh_same',
      );
      const isCrossfireBreakWindow = Boolean(
        isReady && !preview?.ultConflict && crossfire?.state === 'break' && crossfire.willClearOpenWindow,
      );
      const isCrossfireNonPerfectTax = Boolean(
        isReady && !preview?.ultConflict && crossfire?.state === 'break' && !crossfire.willClearOpenWindow,
      );
      const isSetupPrime = Boolean(
        isReady &&
          !willInterrupt &&
          !willBreakCharge &&
          !isComboPerfect &&
          !isCrossfireBreakWindow &&
          !preview?.ultConflict &&
          preview?.grade !== 'perfect' &&
          tactics?.isSetupPrime,
      );
      const refundEnergy = crossfire ? crossfire.liveRefundEnergy : (tactics?.refundEnergy ?? 0);
      const isChigangDoubleShield = Boolean(tactics?.isChigangDoubleShield);
      const willHitBanner = Boolean(tactics?.willHitBanner);
      const hasExecWindowMut = Boolean(tactics?.hasExecWindowMut);
      const isExecPayoff = Boolean(
        isReady &&
          preview &&
          !preview.ultConflict &&
          preview.grade !== 'early' &&
          hasExecWindowMut &&
          (tactics?.execHits ?? 0) > 0,
      );
      const isShellWarn = Boolean(
        isReady &&
          preview &&
          !preview.ultConflict &&
          hasExecWindowMut &&
          (tactics?.execHits ?? 0) === 0 &&
          (tactics?.shellHits ?? 0) > 0 &&
          !willInterrupt &&
          !willBreakCharge &&
          !isComboPerfect &&
          !isSetupPrime &&
          preview.grade !== 'early',
      );
      const hasGateCrescendoMut = Boolean(tactics?.hasGateCrescendoMut);
      const isGateInnerPayoff = Boolean(
        isReady &&
          preview &&
          !preview.ultConflict &&
          preview.grade !== 'early' &&
          hasGateCrescendoMut &&
          (tactics?.gateInnerHits ?? 0) > 0,
      );
      const isGateInnerShatter = Boolean(
        isGateInnerPayoff && (tactics?.gateInnerShieldedHits ?? 0) > 0,
      );
      const isGateOuterWarn = Boolean(
        isReady &&
          preview &&
          !preview.ultConflict &&
          !willInterrupt &&
          !willBreakCharge &&
          hasGateCrescendoMut &&
          (tactics?.gateInnerHits ?? 0) === 0 &&
          (tactics?.gateOuterHits ?? 0) > 0 &&
          ((tactics?.gateMidHits ?? 0) === 0 || (tactics?.gateOuterHits ?? 0) > (tactics?.gateMidHits ?? 0)),
      );
      const willTriggerAftershock = Boolean(tactics?.willTriggerAftershock);
      const isConflict = isReady && Boolean(preview?.ultConflict);
      const isEarly = isReady && !isConflict && preview?.grade === 'early';
      const ocAmpPer10 = computeEffectiveOverchargeAmpPer10(snapshot);
      const rawOcAmpPct = isReady
        ? computeOverchargeBonusPct(snapshot, Math.max(0, hero.energy - hero.maxEnergy))
        : 0;
      const ocAmpPct = !isConflict && !isEarly ? rawOcAmpPct : 0;
      const lostOc = isConflict || isEarly ? computeForfeitedOverchargeEnergy(hero) : 0;
      const isAtOcCap = isReady && ocExtra > 0 && hero.energy >= hero.maxOvercharge - 2;
      const isBossReserveHold = Boolean(
        isReady &&
          preview &&
          tactics &&
          shouldHoldUltForBossReserve(bossReserve, hero, preview, tactics, snapshot),
      );
      const isRecommendedPrimer = Boolean(
        isReady && preview && !isConflict && i === comboSummary.recommendedPrimerSlot,
      );
      const conflictCause = isConflict
        ? (comboSummary.conflictCauseBySlot[i] ?? 'needs_setup_or_wait')
        : 'none';
      const urgency =
        isReady && preview && tactics
          ? classifyUltVisualUrgency(preview, tactics, 0, {
              isBossReserveHold,
              isRecommendedPrimer,
              liveCrossfire: crossfire ?? undefined,
            })
          : null;
      const multLabel = urgency?.multLabel ?? '';
      const isClutchSave = Boolean(
        isReady &&
          preview &&
          preview.grade === 'perfect' &&
          !isConflict &&
          !willInterrupt &&
          !willBreakCharge &&
          !isComboPerfect &&
          !isCrossfireRelay &&
          !isCrossfireSameRefresh &&
          preview.maxDangerRatio >= LEAK_DANGER_RATIO &&
          preview.hitCount <= 2,
      );
      const mirrorInfo = describeSlotMirrorLink(snapshot, i);
      const reserveMetaKey = isBossReserveHold
        ? `1:${bossReserve.readyCount}/${bossReserve.neededReserve}:${bossReserve.primarySkillName}`
        : '0';
      const gradeKey =
        isReady && preview
          ? `${preview.grade}:${isConflict ? 1 : 0}:${conflictCause}:${reserveMetaKey}:${isRecommendedPrimer ? 1 : 0}:${multLabel}:${willBreakCharge ? 1 : 0}:${isComboPerfect ? 1 : 0}:${crossfire?.state ?? 'none'}:${crossfire?.willClearOpenWindow ? 1 : 0}:${crossfire?.chizhuWindowExpired ? 1 : 0}:${isSetupPrime ? 1 : 0}:${willHitBanner ? 1 : 0}:${isChigangDoubleShield ? 1 : 0}:${isExecPayoff ? 1 : 0}:${isShellWarn ? 1 : 0}:${isGateInnerPayoff ? 1 : 0}:${isGateInnerShatter ? 1 : 0}:${isGateOuterWarn ? 1 : 0}:${willTriggerAftershock ? 1 : 0}:${refundEnergy}:${ocAmpPct}:${rawOcAmpPct}:${lostOc}:${isClutchSave ? 1 : 0}:${mirrorInfo?.ultEnergyShare ?? 0}:${isAtOcCap ? 1 : 0}:${preview.hitCount}`
          : 'none';

      const mirrorKey = mirrorInfo
        ? `${mirrorInfo.partnerSlot}:${mirrorInfo.partnerHeroId}:${mirrorInfo.leylineActive ? 1 : 0}:${mirrorInfo.sharedBonusShort}`
        : 'none';
      const isResonant = isSlotIdealResonant(snapshot, i);
      const slotMisMult = isPrep ? computeSlotMismatchDamageMult(snapshot, i) : 1;

      const slotKey = `${snapshot.mapId}|${slotKeyLabel}|${snapshot.phase}|${isReplay ? 1 : 0}|${snapshot.difficulty}|${hasIdealResMut ? 1 : 0}:${isResonant ? 1 : 0}:${Math.round(slotMisMult * 100)}|${hero.id}|${hero.star}|${isSelected ? 1 : 0}|${swapKey}|${mirrorKey}|${pct}|${ocExtra}|${ocAmpPer10}|${isReady ? 1 : 0}|${resonanceActive ? 1 : 0}|${willInterrupt ? 1 : 0}|${gradeKey}`;
      if (slotKey === refs.lastRenderKey) continue;
      refs.lastRenderKey = slotKey;

      refs.hotkeyEl.textContent = slotKeyLabel;
      if (mirrorInfo) {
        refs.mirrorEl.className = `slot-mirror-chip${mirrorInfo.leylineActive ? ' leyline' : ''}`;
        refs.mirrorEl.textContent = mirrorInfo.badgeText;
        refs.mirrorEl.title = mirrorInfo.tooltip;
      } else {
        refs.mirrorEl.className = 'slot-mirror-chip hidden';
        refs.mirrorEl.textContent = '';
        refs.mirrorEl.title = '';
      }
      refs.terrainEl.className = `terrain-chip terrain-${slotDef.terrain}`;
      refs.terrainEl.textContent = slotDef.label;

      const fit = isPrep ? getHeroTerrainFit(hero.id, slotDef.terrain) : null;
      const isPrepMismatch = isPrep && !swapBadge && slotMisMult < 1;

      const isResonanceExempt = isReady && resonanceActive && Boolean(preview) && !isConflict;
      const interruptCls = willInterrupt ? ' timing-interrupt' : '';
      const chargeBreakCls = !willInterrupt && willBreakCharge ? ' timing-charge-break' : '';
      const comboCls = isComboPerfect ? ' timing-combo' : '';
      const crossfireCls =
        !willInterrupt && !willBreakCharge && !isComboPerfect && isCrossfireRelay
          ? ' timing-crossfire'
          : '';
      const crossfireBreakCls =
        !willInterrupt && !willBreakCharge && !isConflict && isCrossfireBreakWindow
          ? ' timing-crossfire-break'
          : '';
      const execCls =
        !willInterrupt &&
        !willBreakCharge &&
        !isComboPerfect &&
        !isCrossfireRelay &&
        !isBossReserveHold &&
        (isExecPayoff || isGateInnerPayoff) &&
        (preview?.grade === 'perfect' || !isSetupPrime) &&
        !isCrossfireBreakWindow
          ? ' timing-exec'
          : '';
      const perfectCls =
        !willInterrupt &&
        !willBreakCharge &&
        !isComboPerfect &&
        !isCrossfireRelay &&
        !isExecPayoff &&
        !isGateInnerPayoff &&
        isReady &&
        preview?.grade === 'perfect'
          ? ' timing-perfect'
          : '';
      const setupCls = isSetupPrime && !isBossReserveHold ? ' timing-setup' : '';
      const earlyCls =
        isEarly && !willInterrupt && !willBreakCharge && !isCrossfireBreakWindow
          ? ' timing-early'
          : '';
      const reserveCls =
        isBossReserveHold && !isConflict && !isEarly && !isCrossfireBreakWindow
          ? ' timing-reserve'
          : '';
      const warnCls =
        !willInterrupt &&
        !willBreakCharge &&
        !isComboPerfect &&
        !isCrossfireRelay &&
        !isCrossfireBreakWindow &&
        !isConflict &&
        !isEarly &&
        !isBossReserveHold &&
        preview?.grade !== 'perfect' &&
        !isSetupPrime &&
        !isGateInnerPayoff &&
        !isExecPayoff &&
        (isGateOuterWarn || isShellWarn || isCrossfireNonPerfectTax)
          ? ' timing-warn'
          : '';
      const resonanceCls = isConflict
        ? ' timing-conflict'
        : isResonanceExempt &&
            !willInterrupt &&
            !willBreakCharge &&
            !isComboPerfect &&
            !isCrossfireRelay &&
            !isCrossfireBreakWindow &&
            !isBossReserveHold &&
            !warnCls
          ? ' timing-exempt'
          : '';
      const readyClass = isReady
        ? ` ready-${def.color}${interruptCls}${chargeBreakCls}${comboCls}${crossfireCls}${crossfireBreakCls}${execCls}${perfectCls}${setupCls}${earlyCls}${reserveCls}${warnCls}${resonanceCls}`
        : '';
      const prepMismatchCls = isPrepMismatch ? ' prep-mismatch' : '';
      const swapTargetCls = swapBadge ? ` swap-target-${swapBadge.tone}` : '';
      const mirrorCls = mirrorInfo
        ? mirrorInfo.leylineActive
          ? ' mirror-linked mirror-leyline'
          : ' mirror-linked'
        : '';

      refs.button.className = `slot-card hero-color-${def.color}${mirrorCls}${isSelected ? ' selected' : ''}${readyClass}${prepMismatchCls}${swapTargetCls}`;
      const starMark = hero.star > 1 ? ` ${'★'.repeat(hero.star)}` : '';
      refs.nameEl.textContent = `${def.name}${starMark}`;
      refs.tagsEl.textContent = def.tags.join('·');
      refs.tagsEl.style.display = '';
      refs.ultEl.textContent = def.ultName;
      refs.energyTrackEl.style.display = '';
      refs.energyFillEl.className = `energy-fill ${def.color}`;
      refs.energyFillEl.style.transform = `scaleX(${pct / 100})`;
      refs.overchargeFillEl.style.transform = `scaleX(${ocPct / 100})`;
      refs.overchargeFillEl.classList.toggle('at-cap', isAtOcCap);

      refs.statusEl.title = '';
      if (isPrep && swapBadge) {
        refs.statusEl.className = `prep-fit-badge ${swapBadge.tone}`;
        refs.statusEl.textContent = swapBadge.label;
        refs.statusEl.title = swapBadge.label;
      } else if (isPrep && fit) {
        if (fit.fit === 'ideal') {
          refs.statusEl.className = 'prep-fit-badge ideal';
          refs.statusEl.textContent = hasIdealResMut ? '✦ 绝配·同调' : '✦ 地形绝配';
          if (hasIdealResMut) {
            refs.statusEl.title = '奇局「地脉同调」生效：+12% 暴击 · +15% 穿甲 · +10% 回能';
          }
        } else if (hasIdealResMut && isResonant && slotMisMult >= 1) {
          refs.statusEl.className = 'prep-fit-badge ideal';
          refs.statusEl.textContent = '⇄ 跨岸同调';
          refs.statusEl.title = '借镜湖跨岸镜映继承理想地形，激活「地脉同调」+12% 暴击 / +15% 穿甲 / +10% 回能';
        } else if (slotMisMult < 1) {
          refs.statusEl.className = 'prep-fit-badge mismatch';
          refs.statusEl.textContent = `⚠ 失位-${Math.round((1 - slotMisMult) * 100)}%`;
        } else if (fit.fit === 'good') {
          refs.statusEl.className = 'prep-fit-badge good';
          refs.statusEl.textContent = '地形良好';
        } else {
          refs.statusEl.className = 'prep-fit-badge neutral';
          refs.statusEl.textContent = `⇄ 宜${recommendedTerrainLabel(hero.id)}`;
        }
      } else if (isReady && preview) {
        if (preview.ultConflict) {
          refs.statusEl.className = 'ready-badge conflict';
          refs.statusEl.textContent = `灵脉冲突 ×${preview.hitCount}`;
          const cfConflictNote =
            crossfire?.state === 'break'
              ? crossfire.willClearOpenWindow
                ? '；且连阵交锋大招 -15% 并清窗'
                : '；且连阵交锋非绝机大招 -15%'
              : '';
          const causeLead =
            conflictCause === 'control_not_exempt'
              ? '灵脉冲突（冰控大招不享连招免冲，仅输出位连招或首领红警破招免冲）'
              : conflictCause === 'quota_spent'
                ? '灵脉冲突（本轮震荡连招免冲名额已用，仅首领红警破招免冲）'
                : conflictCause === 'summon_or_quota'
                  ? '灵脉冲突（召唤物计半权重或本轮免冲已用，强放仍降伤）'
                  : '灵脉冲突：飞升震荡期内连续非连携开大将大幅降伤且不返能';
          refs.statusEl.title =
            lostOc > 0
              ? `${causeLead}，且清空已存 +${lostOc} 蓄势能${rawOcAmpPct >= 6 ? `（痛失 +${rawOcAmpPct}% 蓄势伤）` : ''}${cfConflictNote}`
              : `${causeLead}${cfConflictNote}`;
        } else if (willInterrupt) {
          refs.statusEl.className = 'ready-badge interrupt';
          refs.statusEl.textContent = resonanceActive
            ? `⚡破招·免冲 ×${preview.hitCount}`
            : `⚡破招 ×${preview.hitCount}`;
          if (isCrossfireRelay) {
            refs.statusEl.title = '首领破招且同步触发连阵交锋接力（+22%伤 / +10返能 / 全队3s+12%攻速）';
          }
        } else if (willBreakCharge) {
          refs.statusEl.className = isCrossfireBreakWindow
            ? 'ready-badge crossfire-break'
            : 'ready-badge charge-break';
          refs.statusEl.textContent =
            preview.grade === 'perfect'
              ? `⚡断冲绝机 ×${preview.hitCount}`
              : isCrossfireBreakWindow
                ? `⚡断冲·断窗 ×${preview.hitCount}`
                : `⚡断冲 ×${preview.hitCount}`;
          if (isCrossfireBreakWindow) {
            refs.statusEl.title =
              '可打断冲阵角魅，但非破阵绝机将吃连阵交锋 -15% 并清空当前 4.5s 接力窗';
          }
        } else if (isComboPerfect) {
          refs.statusEl.className = 'ready-badge combo';
          refs.statusEl.textContent = resonanceActive
            ? `✦连招·免冲 ×${preview.hitCount}`
            : `✦连招 ×${preview.hitCount}`;
          if (isCrossfireRelay) {
            refs.statusEl.title = '✦连招绝机叠连阵交锋异将接力（+22%伤 / +10返能 / 全队3s+12%攻速）';
          }
        } else if (isCrossfireRelay) {
          refs.statusEl.className = 'ready-badge crossfire';
          refs.statusEl.textContent = `⇄接力绝机 ×${preview.hitCount}`;
          refs.statusEl.title =
            '奇局「连阵交锋」异将接力：伤害 +22%、返还 +10 能量、全队 3 秒 +12% 攻速并续 4.5s 接力窗！';
        } else if (preview.grade === 'perfect') {
          refs.statusEl.className =
            isExecPayoff || isGateInnerPayoff ? 'ready-badge exec' : 'ready-badge perfect';
          refs.statusEl.textContent = resonanceActive
            ? `★绝机·免冲 ×${preview.hitCount}`
            : isCrossfireSameRefresh
              ? `★续窗绝机 ×${preview.hitCount}`
              : isGateInnerShatter
                ? `★临关碎盾 ×${preview.hitCount}`
                : isGateInnerPayoff
                  ? `★临关绝斩 ×${preview.hitCount}`
                  : isExecPayoff
                    ? `★斩势绝机 ×${preview.hitCount}`
                    : isRecommendedPrimer
                      ? isGateOuterWarn
                        ? `①起手(-20%) ×${preview.hitCount}`
                        : `①起手绝机 ×${preview.hitCount}`
                      : willHitBanner
                        ? `⚑断幡绝机 ×${preview.hitCount}`
                        : isGateOuterWarn
                          ? `★绝机(-20%) ×${preview.hitCount}`
                          : isShellWarn
                            ? `★绝机(壳) ×${preview.hitCount}`
                            : isClutchSave
                              ? `★救关绝机 ×${preview.hitCount}`
                              : `★破阵绝机 ×${preview.hitCount}`;
          if (isCrossfireSameRefresh) {
            refs.statusEl.title =
              '连阵交锋：同将续打绝机仅刷新 4.5s 接力窗（无惩罚，但不触 +22%/+10能/全队攻速，需异将接力）';
          } else if (isGateInnerShatter) {
            refs.statusEl.title =
              '临关绝斩：命中 ≥60% 后段墨盾目标，直伤 +20% × 1.25× 碎盾（合计 1.50× 碎盾）！';
          } else if (isGateInnerPayoff) {
            refs.statusEl.title = '临关绝斩：命中 ≥60% 近关后段伏击区，大招直伤 +20%！';
          } else if (isGateOuterWarn) {
            refs.statusEl.title = BURN_ULT_HERO_IDS.has(hero.id)
              ? '临关绝斩：目标仍处前段 <42%，大招直击 -20%（仅后续灼烧持续伤免减伤），留至 ≥60% 后段享 +20% 与 1.50× 碎盾'
              : '临关绝斩：目标仍处前段 <42%（直伤/大招 -20%），建议等敌推进至 ≥60% 近关后段再开大';
          } else if (crossfire?.state === 'open') {
            refs.statusEl.title = crossfire.chizhuWindowExpired
              ? '连阵交锋：余窗 ≤0.25s 赶不上赤烛落火，本招将重开 4.5s 接力窗供队友续接'
              : '连阵交锋：本招破阵绝机将铺开 4.5s 接力窗，供异将续接 +22%/+10能/全队+12%攻速';
          } else if (isShellWarn) {
            refs.statusEl.title = '破壳斩势：命中含无盾 ≥70% 血硬壳且尚无 ≤45% 斩势目标（绝机软化至 0.94×），待压至 ≤45% 血开大可达 1.60× 斩势爆发';
          } else if (isClutchSave) {
            refs.statusEl.title = '危急救场：敌军逼近阵眼（≥78% 路程），少怪仍享满额破阵绝机倍率与返能！';
          }
        } else if (isCrossfireBreakWindow) {
          refs.statusEl.className = 'ready-badge crossfire-break';
          refs.statusEl.textContent = isEarly
            ? `等聚怪·断窗 ×${preview.hitCount}`
            : `⚠断窗-15% ×${preview.hitCount}`;
          refs.statusEl.title =
            '奇局「连阵交锋」警告：当前 4.5s 接力窗已开启，此时施放非绝机大招将吃 -15% 直伤并立即清空接力窗！请等破阵绝机或由可接力异将施放';
        } else if (isBossReserveHold && !isEarly) {
          refs.statusEl.className = 'ready-badge reserve';
          refs.statusEl.textContent = `🛡留断 ×${preview.hitCount}`;
          refs.statusEl.title = `首领断技储备吃紧（${bossReserve.readyCount}/${bossReserve.neededReserve}）：建议留作打断「${bossReserve.primarySkillName}」红警读条，除非触发破阵绝机或近关救场`;
        } else if (isSetupPrime) {
          refs.statusEl.className = 'ready-badge setup';
          const setupTaxTag = isGateOuterWarn
            ? isCrossfireNonPerfectTax
              ? '(-20%/-15%)'
              : '(-20%)'
            : isCrossfireNonPerfectTax
              ? '(-15%)'
              : '';
          refs.statusEl.textContent = `${isRecommendedPrimer ? '①先手' : '◇先手'}${setupTaxTag || '起手'} ×${preview.hitCount}`;
          if (isGateOuterWarn && isCrossfireNonPerfectTax) {
            refs.statusEl.title =
              '临关前段 <42%（-20%）且连阵交锋非绝机直伤另乘 -15%，建议等破阵绝机或入后段再起手';
          } else if (isGateOuterWarn) {
            refs.statusEl.title = BURN_ULT_HERO_IDS.has(hero.id)
              ? '临关绝斩：起手挂阵但目标处前段 <42%，大招直击 -20%（后续灼烧持续伤免减伤）'
              : '临关绝斩：目标处前段 <42%（直伤/大招 -20%），可等敌过 42%/60% 再起手连招';
          } else if (isCrossfireNonPerfectTax) {
            refs.statusEl.title =
              '奇局「连阵交锋」：非破阵绝机起手大招直伤 -15% 且不开接力窗，建议尽量以破阵绝机起手';
          }
        } else if (isGateInnerPayoff) {
          refs.statusEl.className = 'ready-badge exec';
          refs.statusEl.textContent = isGateInnerShatter
            ? isCrossfireNonPerfectTax
              ? `⚔临关碎盾(-15%) ×${preview.hitCount}`
              : `⚔临关碎盾 ×${preview.hitCount}`
            : isCrossfireNonPerfectTax
              ? `⚔临关(-15%) ×${preview.hitCount}`
              : `⚔临关+20% ×${preview.hitCount}`;
          const cfTaxSuffix = isCrossfireNonPerfectTax
            ? '（注意：连阵交锋非绝机直伤另乘 -15%，等破阵绝机收益更高）'
            : '';
          refs.statusEl.title = isGateInnerShatter
            ? `临关绝斩：命中 ≥60% 后段带盾目标，享 +20% 直伤 × 1.25× 碎盾（合计 1.50× 碎盾）！${cfTaxSuffix}`
            : `临关绝斩：命中 ≥60% 后段伏斩区，享 +20% 直伤增幅！${cfTaxSuffix}`;
        } else if (isExecPayoff) {
          refs.statusEl.className = 'ready-badge exec';
          refs.statusEl.textContent = isCrossfireNonPerfectTax
            ? `⚔斩势(-15%) ×${preview.hitCount}`
            : `⚔斩势 ×${preview.hitCount}`;
          refs.statusEl.title = isCrossfireNonPerfectTax
            ? '破壳斩势：命中 ≤45% 血目标，但连阵交锋非绝机直伤另乘 -15%，等破阵绝机收益更高'
            : '破壳斩势：命中 ≤45% 血目标，大招享受高额斩势增伤！';
        } else if (isGateOuterWarn && preview.grade !== 'early') {
          refs.statusEl.className = 'ready-badge shell-warn';
          refs.statusEl.textContent = `⚠前段-20% ×${preview.hitCount}`;
          refs.statusEl.title = BURN_ULT_HERO_IDS.has(hero.id)
            ? '临关绝斩：目标处前段 <42%，大招直击 -20%（仅后续灼烧持续伤免减伤），留至 ≥60% 后段享 +20% 与 1.50× 碎盾'
            : '临关绝斩：目标处前段 <42%（直伤与大招 -20%），建议忍住等敌入 ≥60% 后段伏斩区再开大';
        } else if (isShellWarn) {
          refs.statusEl.className = 'ready-badge shell-warn';
          refs.statusEl.textContent = `⚠硬壳 ×${preview.hitCount}`;
          refs.statusEl.title = '破壳斩势：命中含无盾 ≥70% 血硬壳（直伤/大招 -12%）且尚无 ≤45% 斩势目标，建议先以普攻/灼烧压破护壳再放';
        } else if (preview.grade === 'early') {
          refs.statusEl.className = 'ready-badge early';
          refs.statusEl.textContent = `等聚怪 ×${preview.hitCount}`;
          const cfEarlyNote = isCrossfireNonPerfectTax ? '（且连阵交锋非绝机再 -15%）' : '';
          refs.statusEl.title =
            lostOc > 0
              ? `过早散阵：当前仅命中 ${preview.hitCount} 名普通敌人，早放伤害大幅降低${cfEarlyNote}、不返能且清空已存 +${lostOc} 蓄势能${rawOcAmpPct >= 6 ? `（痛失 +${rawOcAmpPct}% 蓄势伤）` : ''}；等 ≥3 敌聚拢、连招、≥40重甲/首领或近关救场再放`
              : `过早散阵：当前仅命中 ${preview.hitCount} 名普通敌人，早放伤害大幅降低${cfEarlyNote}且不返能，等 ≥3 敌聚拢、连招、≥40重甲/首领或近关救场再放`;
        } else if (isCrossfireNonPerfectTax) {
          refs.statusEl.className = 'ready-badge shell-warn';
          refs.statusEl.textContent = `⚠非绝机-15% ×${preview.hitCount}`;
          refs.statusEl.title =
            '奇局「连阵交锋」：非破阵绝机大招伤害 -15% 且不开接力窗，建议等破阵绝机铺开 4.5s 窗';
        } else {
          refs.statusEl.className = isResonanceExempt ? 'ready-badge exempt' : 'ready-badge';
          refs.statusEl.textContent = isResonanceExempt
            ? `连招免冲 ×${preview.hitCount}`
            : `常规 ×${preview.hitCount}`;
        }
      } else {
        refs.statusEl.className = isReady ? 'ready-badge' : '';
        refs.statusEl.textContent = isReady ? '大招就绪' : '蓄能中';
      }
      if (isReady && preview && multLabel) {
        refs.statusEl.title = refs.statusEl.title
          ? `${refs.statusEl.title} · 综合倍率 ${multLabel}`
          : `当前大招综合伤害倍率：${multLabel}`;
      }

      refs.pctEl.title = '';
      if (isPrep && swapBadge) {
        refs.pctEl.className = '';
        refs.pctEl.textContent = '';
      } else if ((isConflict || isEarly) && lostOc > 0) {
        refs.pctEl.className = 'slot-payoff-pill oc-loss';
        refs.pctEl.textContent = `⚠失+${lostOc}能`;
        refs.pctEl.title = `此时强放将清空已存 +${lostOc} 蓄势能${rawOcAmpPct >= 6 ? `与 +${rawOcAmpPct}% 蓄势大招增伤` : ''}`;
      } else if (isCrossfireBreakWindow) {
        refs.pctEl.className = 'slot-payoff-pill crossfire-warn';
        refs.pctEl.textContent = '⚠-15%';
        refs.pctEl.title = '非绝机大招将吃 -15% 直伤并立即中断 4.5s 连阵接力窗';
      } else if (isReady && preview && isCrossfireRelay && (willInterrupt || willBreakCharge || isComboPerfect)) {
        refs.pctEl.className = 'slot-payoff-pill crossfire';
        refs.pctEl.textContent = refundEnergy >= 15 ? `⇄+22%·返${refundEnergy}` : '⇄+22%·速';
        refs.pctEl.title = `同步触发连阵交锋接力：伤害 +22%、返还 ${refundEnergy} 能、全队 3 秒 +12% 攻速`;
      } else if (isReady && preview && isCrossfireRelay) {
        refs.pctEl.className = 'slot-payoff-pill crossfire';
        refs.pctEl.textContent = refundEnergy >= 15 ? `+22%·返${refundEnergy}` : '+22%·速';
        refs.pctEl.title = `连阵交锋接力：伤害 +22%、返还 ${refundEnergy} 能量、全队 3 秒 +12% 攻速`;
      } else if (isReady && preview && !isConflict && !isEarly && isGateInnerShatter && refundEnergy < 15 && ocAmpPct < 8) {
        refs.pctEl.className = 'slot-payoff-pill';
        refs.pctEl.textContent = '1.5×盾';
        refs.pctEl.title = '临关绝斩 ≥60% 后段：直伤 +20% × 1.25× 碎盾（合计 1.50× 碎盾）';
      } else if (isReady && preview && !isConflict && !isEarly && preview.grade === 'perfect' && mirrorInfo) {
        if (ocAmpPct >= 8) {
          refs.pctEl.className = isAtOcCap ? 'slot-payoff-pill oc-cap' : 'slot-payoff-pill mirror';
          refs.pctEl.textContent = `+${ocAmpPct}%·⇄`;
          refs.pctEl.title = `蓄势大招 +${ocAmpPct}% · ${refundEnergy >= 15 ? `自返 ${refundEnergy} 能量 · ` : ''}破阵绝机为对岸 #${mirrorInfo.partnerHotkey} ${mirrorInfo.partnerName} 回复 +${mirrorInfo.ultEnergyShare} 能量`;
        } else if (refundEnergy >= 15) {
          refs.pctEl.className = 'slot-payoff-pill mirror';
          refs.pctEl.textContent = `返${refundEnergy}·⇄+${mirrorInfo.ultEnergyShare}`;
          refs.pctEl.title = `破阵绝机自返 ${refundEnergy} 能量，并为对岸 #${mirrorInfo.partnerHotkey} ${mirrorInfo.partnerName} 回复 +${mirrorInfo.ultEnergyShare} 能量`;
        } else {
          refs.pctEl.className = 'slot-payoff-pill mirror';
          refs.pctEl.textContent = `⇄#${mirrorInfo.partnerHotkey}+${mirrorInfo.ultEnergyShare}能`;
          refs.pctEl.title = `破阵绝机命中时将为对岸 #${mirrorInfo.partnerHotkey} ${mirrorInfo.partnerName} 回复 +${mirrorInfo.ultEnergyShare} 能量`;
        }
      } else if (isReady && preview && !isConflict && !isEarly && refundEnergy >= 15 && ocAmpPct >= 8) {
        refs.pctEl.className = isAtOcCap ? 'slot-payoff-pill oc-cap' : 'slot-payoff-pill';
        refs.pctEl.textContent = `+${ocAmpPct}%·返`;
        refs.pctEl.title = `蓄势大招 +${ocAmpPct}% · 施放返还 ${refundEnergy} 能量`;
      } else if (isReady && preview && !isConflict && !isEarly && refundEnergy >= 15) {
        refs.pctEl.className = 'slot-payoff-pill';
        refs.pctEl.textContent = `返${refundEnergy}能`;
      } else if (isReady && preview && !isConflict && !isEarly && isChigangDoubleShield) {
        refs.pctEl.className = 'slot-payoff-pill shield';
        refs.pctEl.textContent = '🛡+2盾';
      } else if (isReady && !isConflict && !isEarly && ocAmpPct >= 6) {
        refs.pctEl.className = isAtOcCap ? 'slot-payoff-pill oc-cap' : 'slot-payoff-pill';
        refs.pctEl.textContent = isAtOcCap ? `满+${ocAmpPct}%` : `+${ocAmpPct}%蓄`;
      } else if (isReady && preview && !isConflict && !isEarly && willTriggerAftershock) {
        refs.pctEl.className = 'slot-payoff-pill';
        refs.pctEl.textContent = '⚡震波';
      } else if (isReady && !isConflict && !isEarly && isAtOcCap) {
        refs.pctEl.className = 'slot-payoff-pill oc-cap';
        refs.pctEl.textContent = '满蓄';
      } else if (isReady && preview && multLabel) {
        refs.pctEl.className =
          preview.damageMult >= 1.25 ? 'slot-payoff-pill mult-up' : 'slot-payoff-pill mult-down';
        refs.pctEl.textContent = multLabel;
        refs.pctEl.title = `当前大招综合伤害倍率 ${multLabel}`;
      } else {
        refs.pctEl.className = '';
        refs.pctEl.textContent =
          ocExtra > 0 ? (isPrep ? `${100 + ocExtra}%` : `100%+${ocExtra}`) : `${pct}%`;
      }
    }
  }

  private buildDraftResumeActionsHtml(confirmingDiscard: boolean, savedAt: number): string {
    const safeSavedAt = escapeHtml(String(savedAt));
    if (confirmingDiscard) {
      return `
        <button class="hud-btn primary" type="button" data-action="resume-active-run">继续上次对局</button>
        <span class="draft-resume-confirm-group" data-role="discard-confirm-group">
          <button class="hud-btn mini-btn danger-btn" type="button" data-action="confirm-discard-active-run">确认放弃？</button>
          <button class="hud-btn mini-btn" type="button" data-action="cancel-discard-active-run" data-saved-at="${safeSavedAt}">取消</button>
        </span>
      `;
    }
    return `
      <button class="hud-btn primary" type="button" data-action="resume-active-run">继续上次对局</button>
      <button class="hud-btn mini-btn" type="button" data-action="discard-active-run" data-saved-at="${safeSavedAt}">放弃存档</button>
    `;
  }

  private syncDraftResumeActionsDom(confirmingDiscard: boolean, savedAt: number): void {
    const actionsEl = this.draftResumeEl.querySelector<HTMLElement>('[data-role="draft-resume-actions"]');
    if (!actionsEl) return;
    actionsEl.innerHTML = this.buildDraftResumeActionsHtml(confirmingDiscard, savedAt);
  }

  private renderResumePauseOverlay(snapshot: SimSnapshot, options: HudViewOptions): void {
    const show = options.replayState === null && options.resumeWavePaused && snapshot.phase === 'wave';
    const startKeyLabel = formatKeyCodeLabel(options.keybindings.startWave);
    const key = show
      ? `on|${snapshot.mapId}|${snapshot.wave}/${snapshot.totalWaves}|${snapshot.endlessMode ? 1 : 0}|${snapshot.baseHp}/${snapshot.maxBaseHp}|${snapshot.enemies.length}|${startKeyLabel}`
      : 'off';
    if (key === this.lastResumePauseKey) return;
    this.lastResumePauseKey = key;

    this.resumePauseEl.classList.toggle('hidden', !show);
    if (!show) return;

    const mapName = getMapDef(snapshot.mapId).name;
    const waveTitle = snapshot.endlessMode
      ? `无尽第 ${snapshot.wave} 波`
      : `第 ${snapshot.wave} / ${snapshot.totalWaves} 波`;
    this.resumePauseTitleEl.textContent = `⏸ 已恢复 ${mapName} · ${waveTitle} 战中存档`;
    this.resumePauseSubEl.textContent = `阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp} · 场上山魅 ${snapshot.enemies.length} · 确认局势后按 [${startKeyLabel}] 或点击继续战斗`;
    const continueBtn = this.resumePauseEl.querySelector<HTMLButtonElement>(
      '[data-action="continue-resumed-wave"]',
    );
    if (continueBtn) {
      continueBtn.textContent = `▶ 继续战斗 [${startKeyLabel}]`;
    }
  }

  private renderWelcomeModal(snapshot: SimSnapshot, options: HudViewOptions): void {
    const show = shouldShowWelcomeModal({
      hasReplay: options.replayState !== null,
      welcomeOpen: options.welcomeOpen,
      phase: snapshot.phase,
      settingsOpen: options.settingsModal.open,
      metaOpen: options.metaModal.open,
      cheatsheetOpen: options.cheatsheetModal.open,
      customOpen: options.customModal.open,
      puzzleOpen: options.puzzleModal.open,
    });
    const startKeyLabel = formatKeyCodeLabel(options.keybindings.startWave);
    const key = show ? `on|${startKeyLabel}` : 'off';
    if (key === this.lastWelcomeKey) return;
    this.lastWelcomeKey = key;

    this.welcomeBackdropEl.classList.toggle('hidden', !show);
    if (!show) return;
    this.welcomeStartBtn.textContent = `开始首局教学 [${startKeyLabel}]`;
  }

  private renderDraftModal(snapshot: SimSnapshot, options: HudViewOptions): void {
    const isDraft =
      options.replayState === null &&
      !options.welcomeOpen &&
      snapshot.phase === 'draft' &&
      snapshot.draft !== null;
    this.draftBackdropEl.classList.toggle('hidden', !isDraft);
    if (!isDraft || !snapshot.draft) {
      this.lastDraftKey = '';
      this.discardConfirmSaveAt = null;
      return;
    }

    const draft = snapshot.draft;
    const poolCount = options.activeHeroPoolCount;
    const metaData = options.metaModal.metaData;
    const spotlightInDraft =
      !options.isCustomMode && options.runMode === 'standard'
        ? draft.candidates.filter((id) => metaData.pendingSpotlightHeroes.includes(id))
        : [];
    const spotlightRunesInPool =
      !options.isCustomMode && options.runMode === 'standard'
        ? options.activeFeaturedRunes.filter(
            (id) =>
              Object.prototype.hasOwnProperty.call(RUNE_DEFS, id) &&
              metaData.pendingSpotlightRunes.includes(id),
          )
        : [];
    const spotlightDiffs =
      !options.isCustomMode && options.runMode === 'standard' && !metaData.unlockAllOverride
        ? metaData.pendingSpotlightDifficulties.filter(
            (id) => id !== 'normal' && isDifficultyUnlocked(metaData, id),
          )
        : [];
    const newUnlockKey = draft.candidates
      .filter((id) => options.sessionNewUnlockIds.has(id) || spotlightInDraft.includes(id))
      .join(',');
    const clearedSet = new Set(metaData.clearedDifficulties);
    const clearedKey = metaData.clearedDifficulties.join(',');
    const cheapestLockedCost = getCheapestLockedHeroCost(metaData);
    const cheapestLockedRuneCost = getCheapestLockedRuneCost(metaData);
    const todayDate = options.metaModal.todayDailyDate;
    const todayDailyCfg = getDailyChallengeConfig(todayDate);
    const dailyStats = getDailyChallengeStats(metaData, todayDate);
    const activeDailyRec = metaData.dailyRecords[options.activeRunDailyDate] ?? null;
    const resetCountdown = formatTimeUntilNextDailyReset();
    const dailyKey = `${options.activeRunDailyDate}:${todayDate}:${dailyStats.totalDaysPlayed}:${dailyStats.currentStreak}:${dailyStats.todayRecord?.victory ? 1 : 0}:${dailyStats.todayRecord?.waveReached ?? -1}:${activeDailyRec?.victory ? 1 : 0}:${activeDailyRec?.waveReached ?? -1}:${resetCountdown}`;
    const curWeekKey = options.metaModal.currentWeeklyKey ?? getWeeklyChallengeKey();
    const curWeeklyCfg = getWeeklyChallengeConfig(curWeekKey);
    const weeklyStats = getWeeklyChallengeStats(metaData, curWeekKey);
    const activeWeeklyRec = metaData.weeklyRecords?.[options.activeRunWeeklyKey] ?? null;
    const weeklyCountdown = formatTimeUntilNextWeeklyReset();
    const weeklyKeySig = `${options.activeRunWeeklyKey}:${curWeekKey}:${weeklyStats.totalWeeksPlayed}:${weeklyStats.currentRecord?.victory ? 1 : 0}:${weeklyStats.currentRecord?.waveReached ?? -1}:${weeklyStats.currentRecord?.baseHp ?? -1}:${weeklyStats.currentRecord?.perfectUlts ?? -1}:${activeWeeklyRec?.victory ? 1 : 0}:${activeWeeklyRec?.waveReached ?? -1}:${activeWeeklyRec?.baseHp ?? -1}:${activeWeeklyRec?.perfectUlts ?? -1}:${snapshot.weeklyMutators.join(',')}:${weeklyCountdown}`;
    const saveSum = options.pendingActiveSave;
    if (!saveSum || this.discardConfirmSaveAt !== saveSum.savedAt) {
      this.discardConfirmSaveAt = null;
    }
    const confirmingDiscard = saveSum !== null && this.discardConfirmSaveAt === saveSum.savedAt;
    const resumeKey = saveSum
      ? `${saveSum.mode}:${saveSum.dailyDate ?? ''}:${saveSum.weeklyKey ?? ''}:${saveSum.mapId}:${saveSum.difficulty}:${saveSum.wave}:${saveSum.endlessMode ? 1 : 0}:${saveSum.phase}:${saveSum.baseHp}:${saveSum.heroCount}:${saveSum.runeCount}:${saveSum.savedAt}:${confirmingDiscard ? 1 : 0}:${options.resumeNotice}`
      : `none:${options.resumeNotice}`;
    const isGuidedDraft =
      !options.isCustomMode &&
      options.runMode === 'standard' &&
      options.firstRunGuidedDraft &&
      metaData.totalRuns === 0 &&
      saveSum === null &&
      snapshot.mapId === DEFAULT_MAP_ID &&
      snapshot.difficulty === DEFAULT_DIFFICULTY_ID;
    const customSig = options.isCustomMode
      ? `${options.activeCustomConfig.seed}:${options.activeCustomConfig.mapId}:${options.activeCustomConfig.difficulty}:${options.activeCustomConfig.mutators.join(',')}`
      : 'std';
    const puzzleCount = metaData.completedPuzzles.length;
    const key = `${snapshot.mapId}|${snapshot.difficulty}|${snapshot.weeklyMutators.join(',')}|${clearedKey}|${metaData.unlockAllOverride ? 1 : 0}|${metaData.bestWave}|${metaData.victories}|${metaData.inkShards}|${puzzleCount}|${cheapestLockedCost ?? 'none'}|${cheapestLockedRuneCost ?? 'none'}|${metaData.pendingSpotlightHeroes.join(',')}|${spotlightRunesInPool.join(',')}|${spotlightDiffs.join(',')}|${options.lockedDifficultyNotice}|${draft.candidates.join(',')}|${draft.picked.join(',')}|${options.runMode}|${customSig}|${dailyKey}|${weeklyKeySig}|${resumeKey}|${poolCount}|${options.activeRunePoolCount}|${newUnlockKey}|${isGuidedDraft ? 1 : 0}`;
    if (key === this.lastDraftKey) return;
    this.lastDraftKey = key;
    this.draftCustomBtn.classList.toggle('hidden', isGuidedDraft);
    this.draftPuzzlesBtn.classList.toggle('hidden', isGuidedDraft);
    this.draftPuzzlesBtn.textContent =
      puzzleCount > 0 ? `⚔ 演武 ${puzzleCount}/${ALL_PUZZLE_IDS.length}` : '⚔ 演武';

    if (saveSum) {
      const saveMapName = MAP_DEFS[saveSum.mapId].name;
      const saveDiffLabel = DIFFICULTY_DEFS[saveSum.difficulty].tierLabel;
      const waveLabel = saveSum.endlessMode
        ? `无尽第 ${saveSum.wave} 波`
        : `第 ${saveSum.wave}/${saveSum.totalWaves} 波`;
      const phaseLabel = formatActiveRunPhaseLabel(saveSum);
      const modeBadge =
        saveSum.mode === 'weekly'
          ? `周赛 ${saveSum.weeklyKey ?? ''}${saveSum.weeklyKey && saveSum.weeklyKey !== curWeekKey ? ' · 已跨周' : ''}`
          : saveSum.mode === 'daily'
            ? `每日 ${saveSum.dailyDate ?? ''}${saveSum.dailyDate && saveSum.dailyDate !== todayDate ? ' · 已跨日' : ''}`
            : '标准对局';
      const heroNames =
        saveSum.heroes.length > 0
          ? saveSum.heroes
              .slice(0, 5)
              .map((h) => `${HERO_DEFS[h.id].name}${h.star > 1 ? '★'.repeat(h.star) : ''}`)
              .join(' / ') + (saveSum.heroes.length > 5 ? ` 等${saveSum.heroes.length}将` : '')
          : '待点将';
      const savedTime = formatSavedTimestamp(saveSum.savedAt);
      const noticeTone = options.resumeNotice.startsWith('✓') ? 'good' : 'warn';
      const noticeHtml = options.resumeNotice
        ? `<div class="draft-next-tier-strip ${noticeTone}" data-role="draft-resume-notice">${escapeHtml(options.resumeNotice)}</div>`
        : '';
      this.draftResumeEl.classList.remove('hidden');
      this.draftResumeEl.innerHTML = `
        <div class="draft-resume-banner" data-role="draft-resume-banner">
          <div class="draft-resume-main">
            <div class="draft-resume-head">
              <span class="resume-seal">断点续打</span>
              <span class="daily-rule-chip${saveSum.mode !== 'standard' ? ' seed' : ''}">${escapeHtml(modeBadge)}</span>
              <span class="daily-rule-chip map">${escapeHtml(saveMapName)} · ${escapeHtml(saveDiffLabel)}</span>
              <span class="daily-rule-chip">${escapeHtml(`${waveLabel} · ${phaseLabel}`)}</span>
            </div>
            <div class="draft-resume-sub">阵眼 ${saveSum.baseHp}/${saveSum.maxBaseHp} · ${escapeHtml(heroNames)} · 符文 ${saveSum.runeCount} 块 · 存自 ${escapeHtml(savedTime)}</div>
          </div>
          <div class="draft-resume-actions" data-role="draft-resume-actions">
            ${this.buildDraftResumeActionsHtml(confirmingDiscard, saveSum.savedAt)}
          </div>
        </div>
        ${noticeHtml}
      `;
    } else if (options.resumeNotice) {
      const noticeTone = options.resumeNotice.startsWith('✓') ? 'good' : 'warn';
      this.draftResumeEl.classList.remove('hidden');
      this.draftResumeEl.innerHTML = `<div class="draft-next-tier-strip ${noticeTone}" data-role="draft-resume-notice">${escapeHtml(options.resumeNotice)}</div>`;
    } else {
      this.draftResumeEl.classList.add('hidden');
      this.draftResumeEl.innerHTML = '';
    }

    const isCustom = options.isCustomMode;
    const isDaily = !isCustom && options.runMode === 'daily';
    const isWeekly = !isCustom && options.runMode === 'weekly';
    this.draftScrollEl.classList.toggle('daily-mode', isDaily);
    this.draftScrollEl.classList.toggle('weekly-mode', isWeekly || isCustom);

    if (isCustom) {
      const m = getMapDef(snapshot.mapId);
      const diff = getDifficultyDef(snapshot.difficulty);
      const compactTerrain = m.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? m.tagline;
      const customCode = encodeCustomChallengeCode(options.activeCustomConfig);
      const mutList = snapshot.weeklyMutators.filter((id) => isValidWeeklyMutatorId(id));
      const mutBadgesHtml =
        mutList.length > 0
          ? `<div class="weekly-mutator-grid custom-brief-muts">${mutList
              .map((id) => {
                const def = WEEKLY_MUTATOR_DEFS[id];
                return `<div class="weekly-mutator-card color-${def.color}">
                  <div class="weekly-mutator-head"><strong>✦ ${escapeHtml(def.name)}</strong><span>${escapeHtml(def.shortTag)}</span></div>
                  <div class="weekly-mutator-desc">${escapeHtml(def.desc)}</div>
                </div>`;
              })
              .join('')}</div>`
          : '';
      const customLeyline = diff.tier >= 2 ? m.ascensionLeyline : null;
      const customLeylineHtml = customLeyline
        ? `<span class="affix-chip leyline-chip color-${customLeyline.color}" data-leyline-id="${customLeyline.id}" title="${escapeHtml(`山道专属地脉「${customLeyline.name}」\n${customLeyline.desc}\n策略：${customLeyline.counterHint}`)}">地脉 · ${escapeHtml(customLeyline.name)}（${escapeHtml(customLeyline.shortTag)}）</span>`
        : '';
      this.draftTitleEl.innerHTML = `自定义奇局 <span class="weekly-title-seal">${escapeHtml(customCode)}</span>`;
      this.draftMapBarEl.innerHTML = `
        <div class="draft-weekly-brief" data-role="draft-custom-brief">
          <div class="draft-setup-row">
            <button class="rune-filter-pill" type="button" data-action="draft-back-standard-custom">← 标准模式</button>
            <button class="rune-filter-pill active" type="button" data-action="draft-edit-custom">⚙ 修改奇局配置</button>
            <button class="rune-filter-pill" type="button" data-action="draft-copy-custom-code">📋 复制题面码</button>
            <span class="daily-rule-chip seed">种子 #${snapshot.seed}</span>
            <span class="daily-rule-chip map">${escapeHtml(m.name)} · ${escapeHtml(compactTerrain)} · ${escapeHtml(diff.tierLabel)}</span>
            ${customLeylineHtml}
          </div>
          ${mutBadgesHtml}
          <div class="draft-daily-status-strip">
            <span>沙盒演武模式：全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池 · 完赛可导出 60Hz 回放与战绩图，不计入正式榜与成就</span>
            <span class="daily-reset-meta">规则数：${mutList.length} 条</span>
          </div>
        </div>
      `;
    } else if (isWeekly) {
      const m = getMapDef(snapshot.mapId);
      const compactTerrain = m.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? m.tagline;
      const mutList = snapshot.weeklyMutators.filter((id) => isValidWeeklyMutatorId(id));
      const mutCardsHtml = mutList
        .map((id) => {
          const def = WEEKLY_MUTATOR_DEFS[id];
          return `<div class="weekly-mutator-card color-${def.color}" data-weekly-mutator="${escapeHtml(id)}">
            <div class="weekly-mutator-head"><strong>✦ ${escapeHtml(def.name)}</strong><span>${escapeHtml(def.shortTag)}</span></div>
            <div class="weekly-mutator-desc">${escapeHtml(def.desc)}</div>
            <div class="weekly-mutator-tip">对策：${escapeHtml(def.counterHint)}</div>
          </div>`;
        })
        .join('');
      const bestText = activeWeeklyRec
        ? activeWeeklyRec.victory
          ? `本周最佳（✓ 回放复核）：已通关 ✓ · 阵眼 ${activeWeeklyRec.baseHp} · 绝机 ${activeWeeklyRec.perfectUlts}`
          : `本周最佳（✓ 回放复核）：第 ${activeWeeklyRec.waveReached}/${activeWeeklyRec.totalWaves} 波 · 绝机 ${activeWeeklyRec.perfectUlts}`
        : `本周尚未出战 · 完赛成绩经 60Hz 确定性回放复核后写入本地最佳，全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池`;
      this.draftTitleEl.innerHTML = `每周挑战 <span class="weekly-title-seal">${escapeHtml(options.activeRunWeeklyKey)}</span>`;
      this.draftMapBarEl.innerHTML = `
        <div class="draft-weekly-brief" data-role="draft-weekly-brief">
          <div class="draft-setup-row">
            <button class="rune-filter-pill" type="button" data-action="draft-back-standard-weekly">← 标准模式</button>
            <span class="weekly-mode-pill">✦ 每周挑战 · 固定双规则</span>
            <span class="daily-rule-chip seed">周种子 #${snapshot.seed}</span>
            <span class="daily-rule-chip map">本周山道：${m.name} · ${compactTerrain}</span>
            <span class="daily-rule-chip">阵眼 ${snapshot.maxBaseHp} 命 · 初始 ${snapshot.rerolls} 重随</span>
          </div>
          <div class="weekly-mutator-grid">${mutCardsHtml}</div>
          <div class="draft-daily-status-strip">
            <span>${escapeHtml(bestText)}</span>
            <span class="daily-reset-meta">${escapeHtml(`距下周一换题 ${weeklyCountdown}`)}</span>
          </div>
        </div>
      `;
    } else if (isDaily) {
      const m = getMapDef(snapshot.mapId);
      const compactTerrain = m.tagline.split(' · ')[1]?.replace(/\s*\/\s*/g, '/') ?? m.tagline;
      this.draftTitleEl.innerHTML = `每日挑战 <span class="daily-title-seal">${escapeHtml(options.activeRunDailyDate)}</span>`;
      const bestText = activeDailyRec
        ? activeDailyRec.victory
          ? `今日最佳：已通关 ✓ · 阵眼 ${activeDailyRec.baseHp} · 绝机 ${activeDailyRec.perfectUlts}`
          : `今日最佳：第 ${activeDailyRec.waveReached}/${activeDailyRec.totalWaves} 波 · 绝机 ${activeDailyRec.perfectUlts}`
        : `今日尚未出战 · 同日同种子同开局，全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池`;
      const streakPrefix =
        dailyStats.currentStreak > 0 ? `连战 ${dailyStats.currentStreak} 天 · ` : '';
      this.draftMapBarEl.innerHTML = `
        <div class="draft-daily-brief" data-role="draft-daily-brief">
          <div class="draft-setup-row">
            <button class="rune-filter-pill" type="button" data-action="draft-back-standard">← 标准模式</button>
            <span class="daily-mode-pill">✦ 每日挑战 · 固定开局</span>
            <span class="daily-rule-chip seed">固定种子 #${snapshot.seed}</span>
            <span class="daily-rule-chip map">今日山道：${m.name} · ${compactTerrain}</span>
            <span class="daily-rule-chip">${DIFFICULTY_DEFS.normal.tierLabel} · 20命</span>
          </div>
          <div class="draft-daily-status-strip">
            <span>${escapeHtml(bestText)}</span>
            <span class="daily-reset-meta">${escapeHtml(`${streakPrefix}距明日换题 ${resetCountdown}`)}</span>
          </div>
        </div>
      `;
    } else if (isGuidedDraft) {
      this.draftTitleEl.textContent = '首局点将 · 五选三';
      this.draftMapBarEl.innerHTML = `
        <div class="draft-guided-strip" data-role="draft-guided-strip">
          <span>✦ <b>新手友好开局</b> · 青崖山径（1层·寻常 · 20命 · 无难度词缀）· 跟着「首局推荐」或「启2阶」选满 3 人即刻开战</span>
          <button class="rune-filter-pill" type="button" data-action="draft-expand-setup">展开山道 / 难度 / 挑战</button>
        </div>
      `;
    } else {
      this.draftTitleEl.textContent = '开局点将 · 五选三';
      const todayMapShort = MAP_DEFS[todayDailyCfg.mapId].name.slice(0, 2);
      const todayRec = dailyStats.todayRecord;
      const dailyPillText = todayRec?.victory
        ? `✦ 每日 ${todayDate.slice(5)} ${todayMapShort} ✓`
        : todayRec
          ? `✦ 每日 ${todayDate.slice(5)} ${todayMapShort} W${todayRec.waveReached}`
          : `✦ 每日 ${todayDate.slice(5)} ${todayMapShort}`;
      const dailyPillTitle = `今日每日挑战（${todayDate} · 固定种子 #${todayDailyCfg.seed} · ${MAP_DEFS[todayDailyCfg.mapId].name} · 全 ${ALL_HERO_IDS.length} 英雄 / ${ALL_RUNE_IDS.length} 符文公平池）\n距明日换题 ${resetCountdown}`;
      const dailyLaunchHtml = `<button class="draft-daily-launch-pill${todayRec?.victory ? ' cleared' : ''}" type="button" data-action="draft-start-daily" title="${escapeHtml(dailyPillTitle)}">${escapeHtml(dailyPillText)}</button>`;

      const weekMapShort = MAP_DEFS[curWeeklyCfg.mapId].name.slice(0, 2);
      const weekRec = weeklyStats.currentRecord;
      const weekShortKey = curWeekKey.slice(5);
      const weeklyPillText = weekRec?.victory
        ? `✦ 周赛 ${weekShortKey} ${weekMapShort} ✓`
        : weekRec
          ? `✦ 周赛 ${weekShortKey} ${weekMapShort} W${weekRec.waveReached}`
          : `✦ 周赛 ${weekShortKey} ${weekMapShort}`;
      const weeklyMutSummary = curWeeklyCfg.mutators
        .map((id) => `${WEEKLY_MUTATOR_DEFS[id].name}（${WEEKLY_MUTATOR_DEFS[id].shortTag}）`)
        .join(' + ');
      const weeklyPillTitle = `本周每周挑战（${curWeekKey} · 周种子 #${curWeeklyCfg.seed} · ${MAP_DEFS[curWeeklyCfg.mapId].name}）\n特殊规则：${weeklyMutSummary}\n距下周一换题 ${weeklyCountdown}`;
      const weeklyLaunchHtml = `<button class="draft-weekly-launch-pill${weekRec?.victory ? ' cleared' : ''}" type="button" data-action="draft-start-weekly" title="${escapeHtml(weeklyPillTitle)}">${escapeHtml(weeklyPillText)}</button>`;

      const curDiff = getDifficultyDef(snapshot.difficulty);
      const mapPills = ALL_MAP_IDS.map((id) => {
        const m = MAP_DEFS[id];
        const active = snapshot.mapId === id ? ' active' : '';
        const compactTerrain =
          m.tagline
            .split(' · ')[1]
            ?.replace(/\s*\/\s*/g, '')
            .replace(/高台/g, '高')
            .replace(/隘口/g, '隘')
            .replace(/泉眼/g, '泉') ?? m.tagline;
        const leylineHint =
          curDiff.tier >= 2
            ? `\n飞升专属地脉「${m.ascensionLeyline.name}」：${m.ascensionLeyline.shortTag}\n${m.ascensionLeyline.desc}\n策略：${m.ascensionLeyline.counterHint}`
            : '';
        return `<button class="rune-filter-pill${active}" type="button" data-select-map="${id}" title="${escapeHtml(`${m.name} · ${m.tagline}${leylineHint}`)}">${m.name} · ${compactTerrain}</button>`;
      }).join('');
      const diffPills = ALL_DIFFICULTY_IDS.map((id) => {
        const d = DIFFICULTY_DEFS[id];
        const unlocked = isDifficultyUnlocked(metaData, id);
        const active = unlocked && snapshot.difficulty === id ? ' active' : '';
        const lockedCls = unlocked ? '' : ' locked';
        const isNewDiff = unlocked && spotlightDiffs.includes(id);
        const newDiffCls = isNewDiff ? ' new-unlock-pill' : '';
        const cleared = clearedSet.has(`${snapshot.mapId}:${id}`) ? ' ✓' : '';
        const newTagHtml = isNewDiff ? '<span class="diff-new-dot">新解锁</span>' : '';
        const pillText = unlocked
          ? `${d.tierLabel}${cleared}${newTagHtml}`
          : `🔒 ${d.tierLabel} · ${d.unlockShortHint}`;
        const pillTitle = unlocked
          ? `飞升 ${d.tier}/3 · ${d.shortDesc}${isNewDiff ? '\n✦ 新解锁层级，点击即可切换挑战！' : ''}`
          : `🔒 未解锁：${d.unlockConditionDesc}\n词缀：${d.shortDesc}`;
        return `<button class="rune-filter-pill diff-pill-${id}${active}${lockedCls}${newDiffCls}" type="button" data-select-difficulty="${id}" data-locked="${unlocked ? '0' : '1'}" data-new-unlock="${isNewDiff ? '1' : '0'}" title="${escapeHtml(pillTitle)}">${pillText}</button>`;
      }).join('');
      const hpBonusPct = Math.round((curDiff.enemyHpMult - 1) * 100);
      const statHead =
        hpBonusPct > 0
          ? `敌血+${hpBonusPct}%/甲+${curDiff.enemyArmorBonus}`
          : `不堆血/甲+${curDiff.enemyArmorBonus}`;
      const perfBonusPct = Math.round(curDiff.perfectUltBonusMult * 100);
      const perfBonusPart = perfBonusPct > 0 ? ` · 绝机+${perfBonusPct}%` : '';
      const curDiffCompactSummary =
        curDiff.tier === 1
          ? curDiff.shortDesc
          : `${statHead} · ${curDiff.baseHp}命${perfBonusPart} · ${curDiff.ultResonanceWindowSec}s震荡 · 未断震盾${curDiff.bossSkillGateShock}/伤1命 · 失位-${Math.round((1 - curDiff.mismatchedTerrainDamageMult) * 100)}%`;
      const activeMapLeyline = curDiff.tier >= 2 ? MAP_DEFS[snapshot.mapId].ascensionLeyline : null;
      const leylineChipHtml = activeMapLeyline
        ? `<span class="affix-chip leyline-chip color-${activeMapLeyline.color}" data-leyline-id="${activeMapLeyline.id}" title="${escapeHtml(`山道专属地脉「${activeMapLeyline.name}」\n${activeMapLeyline.desc}\n策略：${activeMapLeyline.counterHint}`)}">地脉 · ${escapeHtml(activeMapLeyline.name)}（${escapeHtml(activeMapLeyline.shortTag)}）</span>`
        : '';
      const affixStripHtml =
        curDiff.affixes.length > 0 || leylineChipHtml
          ? `<div class="draft-affix-row" data-role="draft-affix-row"><span class="draft-map-label">本层词缀：</span>${leylineChipHtml}${curDiff.affixes
              .map((aid) => {
                const a = ASCENSION_AFFIX_DEFS[aid];
                const isTier3Only = aid === 'veiled_raiders' || aid === 'deathward_pulse';
                const cls = isTier3Only ? 'affix-chip tier3' : 'affix-chip tier2';
                return `<span class="${cls}" data-affix-id="${aid}" title="${escapeHtml(`${a.name}：${a.desc}\n克制建议：${a.counterHint}`)}">${escapeHtml(a.shortTag)}</span>`;
              })
              .join('')}</div>`
          : '';
      const nextGoal = getNextAscensionGoal(metaData);
      const nextTierStripHtml = options.lockedDifficultyNotice
        ? `<div class="draft-next-tier-strip warn">${escapeHtml(options.lockedDifficultyNotice)}</div>`
        : nextGoal
          ? `<div class="draft-next-tier-strip">下一层 <b>${escapeHtml(nextGoal.tierLabel)}</b> 解锁条件：${escapeHtml(nextGoal.conditionDesc)}（${escapeHtml(nextGoal.progressText)}）</div>`
          : '';
      const spotlightParts: string[] = [];
      if (spotlightDiffs.length > 0) {
        spotlightParts.push(
          `新解锁飞升层级已开放：<b>${escapeHtml(spotlightDiffs.map((id) => DIFFICULTY_DEFS[id].tierLabel).join('、'))}</b>（点击上方层级即可切换挑战！）`,
        );
      }
      if (spotlightInDraft.length > 0) {
        spotlightParts.push(
          `新解锁英雄已入池亮相：<b>${escapeHtml(spotlightInDraft.map((id) => HERO_DEFS[id].name).join('、'))}</b>（已置顶至本次五选三，点击即可点将出战）`,
        );
      }
      if (spotlightRunesInPool.length > 0) {
        const timingHint =
          spotlightRunesInPool.length > 1 ? '首波起三选一必陆续亮相！' : '首波破敌三选一必亮相！';
        spotlightParts.push(
          `新解锁符文已入池（${options.activeRunePoolCount}/${ALL_RUNE_IDS.length}）：<b>${escapeHtml(spotlightRunesInPool.slice(0, 3).map((id) => RUNE_DEFS[id].name).join('、'))}</b>（${timingHint}）`,
        );
      }
      const spotlightStripHtml =
        spotlightParts.length > 0
          ? `<div class="draft-spotlight-strip" data-role="draft-spotlight-strip">✦ ${spotlightParts.join(' ｜ ')}</div>`
          : '';
      this.draftMapBarEl.innerHTML = `
        <div class="draft-setup-row"><span class="draft-map-label">择道布阵：</span>${mapPills}${dailyLaunchHtml}${weeklyLaunchHtml}</div>
        <div class="draft-setup-row"><span class="draft-map-label">飞升层级：</span>${diffPills}<span class="draft-diff-desc">${escapeHtml(curDiffCompactSummary)}</span></div>
        ${affixStripHtml}
        ${nextTierStripHtml}
        ${spotlightStripHtml}
      `;
    }

    const remaining = Math.max(0, draft.picksNeeded - draft.picked.length);
    if (isGuidedDraft) {
      this.draftProgressEl.textContent =
        draft.picked.length === 0
          ? '第 1 / 3 步：点击任意英雄或按 [1~5] 点将（带「首局推荐」的最容易凑出开局羁绊）'
          : draft.picked.length === 1
            ? '第 2 / 3 步：再选 1 名英雄（优先选标有「启 2 阶」的卡片，立刻激活羁绊增益！）'
            : '第 3 / 3 步：选最后 1 名首发英雄，点完立即进入青崖战场准备首波';
    } else {
      this.draftProgressEl.textContent = `已选 ${draft.picked.length} / ${draft.picksNeeded} 名（还需选 ${remaining} 名 · 点击卡片或按 [1~5] 点将）`;
    }
    this.draftPoolPillEl.textContent = isWeekly
      ? `周赛公平池：${ALL_HERO_IDS.length}将 / ${ALL_RUNE_IDS.length}符`
      : isDaily
        ? `每日公平池：${ALL_HERO_IDS.length}将 / ${ALL_RUNE_IDS.length}符`
        : `本局英雄池：${poolCount}/${ALL_HERO_IDS.length} · 符文 ${options.activeRunePoolCount}/${ALL_RUNE_IDS.length}`;
    const canUnlockHero =
      !metaData.unlockAllOverride &&
      cheapestLockedCost !== null &&
      metaData.inkShards >= cheapestLockedCost;
    const canUnlockRune =
      !metaData.unlockAllOverride &&
      cheapestLockedRuneCost !== null &&
      metaData.inkShards >= cheapestLockedRuneCost;
    const canUnlockNow = canUnlockHero || canUnlockRune;
    this.draftShardsPillEl.textContent = canUnlockHero
      ? `墨晶 ${metaData.inkShards} · 可解锁新将`
      : canUnlockRune
        ? `墨晶 ${metaData.inkShards} · 可解锁新符`
        : `墨晶 ${metaData.inkShards}`;
    this.draftShardsPillEl.classList.toggle('hidden', isGuidedDraft);
    this.draftUnlocksBtn.classList.toggle('hidden', isGuidedDraft);
    this.draftShardsPillEl.classList.toggle('can-unlock', !isGuidedDraft && canUnlockNow);
    this.draftShardsPillEl.dataset.targetSubtab =
      (!canUnlockHero && canUnlockRune) ||
      (cheapestLockedCost === null && cheapestLockedRuneCost !== null)
        ? 'runes'
        : 'heroes';
    const minUnlockAny =
      cheapestLockedCost !== null && cheapestLockedRuneCost !== null
        ? Math.min(cheapestLockedCost, cheapestLockedRuneCost)
        : (cheapestLockedCost ?? cheapestLockedRuneCost);
    this.draftShardsPillEl.title = canUnlockNow
      ? `当前墨晶 ${metaData.inkShards}（最低需 ${minUnlockAny}），点击直达图鉴永久解锁新英雄或新符文`
      : `点击打开图鉴 · 过波(+15)与破阵绝机(+5，单局上限${MAX_CAMPAIGN_PERFECT_ULT_SHARDS})在结算时转化为局外墨晶，用于解锁进阶英雄与符文`;

    const activeSynChips = snapshot.synergies
      .filter((s) => s.count > 0)
      .map((s) => {
        const tierLabel = s.activeTier >= 2 ? ` ${SYNERGY_DEFS[s.tag].tiers[0]?.label ?? ''} ✓` : '';
        return `<span class="draft-syn-chip${s.activeTier >= 2 ? ' active' : ''}">${s.tag} ${s.count}${tierLabel}</span>`;
      })
      .join('');
    this.draftPreviewEl.innerHTML =
      activeSynChips || '<span class="draft-syn-hint">凑齐 2 同标签激活羁绊 · 建议含 1 名「起手」英雄打连招绝机</span>';

    const guidedRecommendedHero = isGuidedDraft
      ? pickRecommendedDraftHero(draft.candidates, draft.picked, snapshot.mapId)
      : null;

    const draftPreviewCtx = {
      difficulty: snapshot.difficulty,
      weeklyMutators: snapshot.weeklyMutators,
    };
    this.draftCardsEl.innerHTML = draft.candidates
      .map((heroId, idx) => {
        const def = HERO_DEFS[heroId];
        const picked = draft.picked.includes(heroId);
        const isNew =
          options.sessionNewUnlockIds.has(heroId) || spotlightInDraft.includes(heroId);
        const isGuidedRec = !picked && guidedRecommendedHero === heroId;
        const preview = computeDraftCandidatePreview(
          heroId,
          draft.picked,
          snapshot.mapId,
          draftPreviewCtx,
        );
        const synGlowCls = !picked && preview.activatesTags.length > 0 ? ' draft-syn-glow' : '';
        const recCls = isGuidedRec ? ' draft-rec-card' : '';
        const synPillHtml =
          !picked && preview.synergyPillText
            ? `<div class="draft-card-syn-badge${preview.isDoubleSynergy ? ' double-syn' : ''}">${escapeHtml(preview.synergyPillText)}</div>`
            : '';
        const fitCueHtml =
          !picked && preview.fitCue
            ? `<div class="draft-fit-cue tone-${preview.fitCue.tone}">${escapeHtml(preview.fitCue.label)}</div>`
            : '';
        const slotFull = !picked && preview.remainingTerrainSlots <= 0;
        const terrainChipLabel = slotFull
          ? `宜${preview.recTerrainLabel}·位满`
          : preview.remainingTerrainSlots < preview.mapTerrainSlots
            ? `宜${preview.recTerrainLabel}·余${preview.remainingTerrainSlots}/${preview.mapTerrainSlots}`
            : `宜${preview.recTerrainLabel}·图×${preview.mapTerrainSlots}`;
        return `<button class="draft-card color-${def.color}${picked ? ' picked' : ''}${synGlowCls}${recCls}${isNew ? ' new-unlock-card' : ''}" type="button" data-draft-hero="${heroId}" data-new-unlock="${isNew ? '1' : '0'}" data-draft-syn="${preview.activatesTags.length}" data-guided-rec="${isGuidedRec ? '1' : '0'}" ${picked ? 'disabled' : ''}>
          <div class="choice-top-row">
            <span class="hotkey-chip">${idx + 1}</span>
            <span class="choice-top-badges">
              ${isGuidedRec ? '<span class="draft-rec-badge">首局推荐</span>' : ''}
              ${isNew ? '<span class="new-unlock-badge">新解锁</span>' : ''}
              <span class="terrain-chip terrain-${preview.recTerrain}${slotFull ? ' slot-full' : ''}">${terrainChipLabel}</span>
            </span>
          </div>
          <div class="draft-name-row">
            <span class="draft-hero-title">${def.name}</span>
            <span class="reward-role-chip">${escapeHtml(preview.role)}</span>
          </div>
          <div class="draft-tags">${def.tags.map((t) => `<span class="tag-pill">${t}</span>`).join('')}</div>
          ${synPillHtml}
          ${fitCueHtml}
          <div class="draft-ult-summary">${escapeHtml(preview.ultShort)}</div>
          <div class="choice-desc draft-passive">${escapeHtml(preview.concisePassive)}</div>
          <div class="draft-pick-foot">${picked ? '已入选 ✓' : '点击点将'}</div>
        </button>`;
      })
      .join('');
  }

  private renderRewardModal(snapshot: SimSnapshot, options: HudViewOptions): void {
    const isReward =
      options.replayState === null && snapshot.phase === 'reward' && snapshot.rewardChoices.length > 0;
    this.rewardBackdropEl.classList.toggle('hidden', !isReward);
    if (!isReward) {
      this.lastRewardKey = '';
      return;
    }

    const runePoolCount = options.activeRunePoolCount;
    const spotlightRunes =
      !options.isCustomMode && options.runMode === 'standard'
        ? options.activeFeaturedRunes.filter((id) =>
            options.metaModal.metaData.pendingSpotlightRunes.includes(id),
          )
        : [];
    const newUnlockKey = snapshot.rewardChoices
      .map((c) => {
        const id = c.runeId ?? c.heroId;
        const isSpotlightRune = c.runeId !== undefined && spotlightRunes.includes(c.runeId);
        return id && (options.sessionNewUnlockIds.has(id) || isSpotlightRune) ? id : '';
      })
      .join(',');
    const heroStateKey = snapshot.heroes.map((h) => `${h.id}${h.star}@${h.terrain[0]}`).join(',');
    const estRewardShards = estimateRunInkShards(snapshot);
    const ownedShards = options.metaModal.metaData.inkShards;
    const perfRewardBonus = computePerfectUltShardBonus(snapshot.stats.perfectUlts, false);
    const ascRewardMult = getAscensionShardMult(snapshot.difficulty);
    const rewardKeys = REWARD_KEY_ACTIONS.map((a) => formatKeyCodeLabel(options.keybindings[a]));
    const rewardKeysStr = rewardKeys.join(' / ');
    const rerollKeyLabel = formatKeyCodeLabel(options.keybindings.rerollReward);
    const allDigitFallbacksFree = [1, 2, 3].every((n) => {
      const code = `Digit${n}`;
      return (
        options.keybindings.rerollReward !== code &&
        !REWARD_KEY_ACTIONS.some((a) => options.keybindings[a] === code)
      );
    });
    const rewardKeyHintStr = allDigitFallbacksFree ? `${rewardKeysStr} 或 1 / 2 / 3` : rewardKeysStr;
    const endlessAffixRewardKey = `${snapshot.endlessAffixes.join(',')}>${snapshot.nextEndlessAffixes.join(',')}`;
    const rewardMutLeyKey = `${snapshot.weeklyMutators.join(',')}|${snapshot.activeMapLeyline?.id ?? ''}:${snapshot.triBalanceLeylineActive ? 1 : 0}`;
    const key = `${snapshot.mapId}|${snapshot.difficulty}|${snapshot.wave}|${snapshot.endlessMode ? 1 : 0}|${snapshot.runes.length}:${snapshot.endlessPacts.length}|${endlessAffixRewardKey}|${rewardMutLeyKey}|${rewardKeysStr}|${rerollKeyLabel}|${snapshot.baseHp}/${snapshot.maxBaseHp}/${snapshot.gateShield}|${snapshot.rerolls}|${snapshot.bench.length}|${heroStateKey}|${options.runMode}|${options.isCustomMode ? 1 : 0}|${runePoolCount}|${estRewardShards}:${perfRewardBonus}|${ownedShards}|${spotlightRunes.join(',')}|${newUnlockKey}|${snapshot.rewardChoices.map((c) => `${c.kind}:${c.heroId ?? c.runeId ?? c.pactId ?? ''}:${c.badge}`).join('|')}`;
    if (key === this.lastRewardKey) return;
    this.lastRewardKey = key;

    const prevFocusedRewardIdx =
      document.activeElement instanceof HTMLElement &&
      this.rewardCardsEl.contains(document.activeElement)
        ? document.activeElement.closest<HTMLElement>('[data-reward-idx]')?.dataset.rewardIdx ?? null
        : null;

    const isPactModal = snapshot.rewardChoices.some((c) => c.kind === 'pact');
    this.rewardScrollEl.classList.toggle('pact-modal', isPactModal);
    this.rewardTitleEl.textContent = isPactModal ? '无尽奇策 · 三选一' : '破敌赏符 · 三选一';

    const rewardTier = getDifficultyDef(snapshot.difficulty).tierLabel;
    this.rewardSubEl.textContent = isPactModal
      ? `${rewardTier} · 斩破第 ${snapshot.wave - 1} 波无尽首领 · 高阶奇策三选一 · 点击或按 [${rewardKeyHintStr}] 选取`
      : snapshot.endlessMode
        ? `${rewardTier} · 第 ${snapshot.wave - 1} 波已克（无尽余潮）· 2秒速览收益 · 点击或按 [${rewardKeyHintStr}] 三选一`
        : `${rewardTier} · 第 ${snapshot.wave - 1} 波已克 · 2秒速览收益 · 点击或按 [${rewardKeyHintStr}] 三选一`;
    const shardSuffix = options.isCustomMode
      ? ' · 沙盒奇局（不计墨晶）'
      : snapshot.endlessMode
        ? ` · 无尽加赏墨晶 +${estRewardShards}`
        : ` · 预计墨晶 +${estRewardShards}（余额 ${ownedShards}）`;
    const shardPillText = options.isCustomMode
      ? '⚙ 沙盒奇局'
      : snapshot.endlessMode
        ? `◈ 无尽墨晶 +${estRewardShards}`
        : `◈ 预计墨晶 +${estRewardShards} (余${ownedShards})`;
    const contextText = `${formatRewardContextStrip(snapshot)}${shardSuffix}`;
    const shardDetailTitle = options.isCustomMode
      ? `${contextText}（自定义奇局不写入正式榜与墨晶）`
      : snapshot.endlessMode
        ? `${contextText}${ascRewardMult > 1 ? ` · 飞升倍率 ×${ascRewardMult}` : ''}`
        : `${contextText}（绝机墨晶 ${perfRewardBonus}/${MAX_CAMPAIGN_PERFECT_ULT_SHARDS}${ascRewardMult > 1 ? ` · 飞升倍率 ×${ascRewardMult}` : ''}）`;
    const contextPills = formatRewardContextPills(snapshot, shardPillText);
    this.rewardContextEl.innerHTML = contextPills
      .map((p) => `<span class="ctx-pill tone-${p.tone}">${escapeHtml(p.text)}</span>`)
      .join('');
    this.rewardContextEl.title = shardDetailTitle;
    this.rewardRunesCodexBtn.classList.toggle('hidden', isPactModal);
    this.rewardRunesCodexBtn.innerHTML = `<span class="hide-mobile">本局</span>符文池 (${runePoolCount}/${ALL_RUNE_IDS.length})`;
    this.rewardRerollBtn.disabled = snapshot.rerolls <= 0;
    this.rewardRerollBtn.innerHTML = `重随<span class="hide-mobile">（剩 </span><span class="show-mobile-inline">(</span>${snapshot.rerolls}<span class="show-mobile-inline">)</span><span class="hide-mobile"> 次）[${escapeHtml(rerollKeyLabel)}]</span>`;

    const recommended = pickRecommendedReward(snapshot.rewardChoices, snapshot);
    const recommendedIdx = recommended?.index ?? null;

    this.rewardCardsEl.innerHTML = snapshot.rewardChoices
      .map((c, idx) => {
        const keyHint = rewardKeys[idx] ?? REWARD_HOTKEYS[idx] ?? String(idx + 1);
        const altDigitCode = `Digit${idx + 1}`;
        const showAltDigit =
          idx < 3 &&
          options.keybindings.rerollReward !== altDigitCode &&
          !REWARD_KEY_ACTIONS.some((a) => options.keybindings[a] === altDigitCode);
        const isStarUp = c.willStarUp !== null;
        const activatesSyn = c.synergyDeltas.some((d) => d.activatesTier > 0);
        const meta = getRewardCardMeta(c);
        const display = formatRewardCardDisplay(c, snapshot);
        const isRecommended = recommendedIdx === idx;
        const recReason = isRecommended && recommended?.reason ? recommended.reason : '';
        const rarity = c.runeId ? RUNE_DEFS[c.runeId].rarity : null;
        const rarityCls = rarity ? ` rarity-${rarity}` : '';
        const highlightCls = isStarUp
          ? ' star-up-glow'
          : activatesSyn
            ? ' syn-activate-glow'
            : isRecommended
              ? ' rec-glow'
              : '';
        const rewardId = c.runeId ?? c.heroId;
        const isNew =
          (rewardId !== undefined && options.sessionNewUnlockIds.has(rewardId)) ||
          (c.runeId !== undefined && spotlightRunes.includes(c.runeId));

        const impact = computeRewardImpact(c, snapshot);
        const impactHtml = impact.text
          ? `<div class="reward-impact tone-${impact.tone}">${escapeHtml(impact.text)}</div>`
          : '';
        const promoteHeroTierBonus = c.kind === 'hero' && !isStarUp && display.tierBonusLine.length > 0;
        const headlineHtml = promoteHeroTierBonus
          ? ''
          : `<div class="reward-headline">${escapeHtml(display.headline)}</div>`;
        const tierBonusHtml = display.tierBonusLine
          ? `<div class="reward-tier-bonus${promoteHeroTierBonus ? ' is-primary' : ''}">${escapeHtml(display.tierBonusLine)}</div>`
          : '';

        const deltaChips = computeRewardDeltaChips(c, snapshot)
          .filter((chip) => {
            if (chip.kind === 'activated' && display.tierBonusLine.length > 0) return false;
            if (
              chip.kind === 'note' &&
              (impact.text.includes('不叠羁绊') || impact.text.includes('备战席'))
            ) {
              return false;
            }
            return true;
          })
          .map((chip) => {
            const cls =
              chip.kind === 'activated'
                ? 'delta-chip activated'
                : chip.kind === 'note'
                  ? 'delta-chip note'
                  : 'delta-chip';
            return `<span class="${cls}">${escapeHtml(chip.label)}</span>`;
          })
          .join('');

        const tagChipsHtml = meta.tags
          .map((t) => `<span class="reward-tag-chip">${escapeHtml(t)}</span>`)
          .join('');
        const isPact = c.kind === 'pact';
        const roleChipHtml =
          meta.roleLabel && !isPact
            ? `<span class="reward-role-chip${c.kind === 'rune' ? ' is-rune' : ''}">${escapeHtml(meta.roleLabel)}</span>`
            : '';

        // Cap top-right badges strictly to <=2 pills (single-line nowrap) for <2s scanning.
        const isSpikeBadge = meta.badgeKind === 'star' || meta.badgeKind === 'syn';
        const primaryTopPillHtml = isRecommended
          ? `<span class="reward-rec-badge">${escapeHtml(recReason ? `推荐·${recReason}` : '推荐')}</span>`
          : display.fitTag.tone === 'warn' || !isSpikeBadge
            ? `<span class="reward-fit-tag tone-${display.fitTag.tone}">${escapeHtml(display.fitTag.label)}</span>`
            : '';
        const secondaryBadgeHtml =
          isRecommended && display.fitTag.tone === 'warn'
            ? `<span class="reward-fit-tag tone-warn">${escapeHtml(display.fitTag.label)}</span>`
            : `<span class="reward-badge${meta.badgeKind === 'star' ? ' star' : meta.badgeKind === 'syn' ? ' syn' : ''}${meta.isDoubleSynergy ? ' double-syn' : ''}">${escapeHtml(meta.badgeText)}</span>`;
        const fitWarnCls = display.fitTag.tone === 'warn' ? ' fit-warn' : '';

        let detailHtml = '';
        if (c.kind === 'hero' && meta.ultShort) {
          const passiveHtml = display.caveatLine
            ? `<div class="reward-caveat">${escapeHtml(display.caveatLine)}</div>`
            : '';
          detailHtml = `<div class="reward-ult-line">${escapeHtml(meta.ultShort)}</div>${passiveHtml}`;
        } else if (isPact && display.caveatLine) {
          const costBody = display.caveatLine.replace(/^代价[：:]\s*/, '');
          const shortCost = c.pactId ? PACT_COST_SHORT[c.pactId] : undefined;
          const badgeLabel = shortCost ? `代价·${shortCost}` : '代价';
          detailHtml = `<div class="choice-desc pact-tradeoff pact-cost-line"><span class="pact-cost-badge">${escapeHtml(badgeLabel)}</span><span>${escapeHtml(costBody)}</span></div>`;
        } else if (isPact) {
          detailHtml = `<div class="choice-desc pact-tradeoff pact-zero-cost-line"><span class="pact-safe-badge">零代价</span><span>纯正面强化 · 无副作用</span></div>`;
        } else if (display.caveatLine) {
          detailHtml = `<div class="reward-caveat">${escapeHtml(display.caveatLine)}</div>`;
        }

        const escapedKeyHint = escapeHtml(keyHint);
        const hotkeyInner = showAltDigit
          ? `${escapedKeyHint}<span class="hk-alt">/${idx + 1}</span>`
          : escapedKeyHint;
        const inlineNewHtml = isNew ? '<span class="new-unlock-badge inline">新</span>' : '';
        return `<button class="reward-card color-${c.color}${rarityCls}${isPact ? ' pact-card' : ''}${highlightCls}${fitWarnCls}${isNew ? ' new-unlock-card' : ''}" type="button" data-reward-idx="${idx}" data-new-unlock="${isNew ? '1' : '0'}" data-recommended="${isRecommended ? '1' : '0'}"${c.pactId ? ` data-pact-id="${escapeHtml(c.pactId)}"` : ''}>
          <div class="choice-top-row">
            <span class="hotkey-chip">${hotkeyInner}</span>
            <span class="choice-top-badges">${primaryTopPillHtml}${secondaryBadgeHtml}</span>
          </div>
          <div class="reward-title-row">
            <span class="reward-title-wrap"><span class="reward-title">${escapeHtml(c.title)}</span>${inlineNewHtml}</span>
            <span class="reward-identity-chips">${tagChipsHtml}${roleChipHtml}</span>
          </div>
          ${headlineHtml}
          ${tierBonusHtml}
          ${impactHtml}
          ${deltaChips ? `<div class="reward-deltas">${deltaChips}</div>` : ''}
          ${detailHtml}
        </button>`;
      })
      .join('');

    if (prevFocusedRewardIdx !== null) {
      const nextCard =
        this.rewardCardsEl.querySelector<HTMLButtonElement>(
          `[data-reward-idx="${prevFocusedRewardIdx}"]`,
        ) ?? this.rewardCardsEl.querySelector<HTMLButtonElement>('[data-reward-idx="0"]');
      nextCard?.focus({ preventScroll: true });
    }
  }

  private renderEndModal(snapshot: SimSnapshot, options: HudViewOptions): void {
    const isEnd =
      options.replayState === null && (snapshot.phase === 'victory' || snapshot.phase === 'defeat');
    this.modalEl.classList.toggle('hidden', !isEnd);
    if (!isEnd) {
      this.lastModalKey = '';
      return;
    }

    const outcome = options.lastRunOutcome;
    const puzzleOutcome = options.lastPuzzleOutcome;
    const puzzleDef = snapshot.puzzleId ? getPuzzleDef(snapshot.puzzleId) : undefined;
    const isPuzzle = puzzleDef !== undefined;
    const endMeta = options.metaModal.metaData;
    const isStandardEnd = !isPuzzle && !options.isCustomMode && options.runMode === 'standard';
    const nextAscensionGoal = isStandardEnd ? getNextAscensionGoal(endMeta) : null;
    const hasMilestoneUnlocks = Boolean(outcome && outcome.newlyUnlockedMilestones.length > 0);
    const announcedHeroIds = new Set<HeroId>(
      hasMilestoneUnlocks ? (outcome?.newlyUnlockedHeroes ?? []) : [],
    );
    const announcedRuneIds = new Set<RuneId>(
      hasMilestoneUnlocks ? (outcome?.newlyUnlockedRunes ?? []) : [],
    );
    const announcedDiffId = outcome?.newlyUnlockedDifficulty ?? null;
    const hasAnyQueuedSpotlight =
      isStandardEnd &&
      (endMeta.pendingSpotlightHeroes.some((id) =>
        Object.prototype.hasOwnProperty.call(HERO_DEFS, id),
      ) ||
        endMeta.pendingSpotlightRunes.some((id) =>
          Object.prototype.hasOwnProperty.call(RUNE_DEFS, id),
        ));
    const extraQueuedHeroes = isStandardEnd
      ? endMeta.pendingSpotlightHeroes
          .filter(
            (id) =>
              Object.prototype.hasOwnProperty.call(HERO_DEFS, id) && !announcedHeroIds.has(id),
          )
          .slice(0, 5)
          .map((id) => HERO_DEFS[id].name)
      : [];
    const extraQueuedRunes = isStandardEnd
      ? endMeta.pendingSpotlightRunes
          .filter(
            (id) =>
              Object.prototype.hasOwnProperty.call(RUNE_DEFS, id) && !announcedRuneIds.has(id),
          )
          .slice(0, 3)
          .map((id) => RUNE_DEFS[id].name)
      : [];
    const extraQueuedDiffs =
      isStandardEnd && !endMeta.unlockAllOverride
        ? endMeta.pendingSpotlightDifficulties
            .filter(
              (id) =>
                id !== 'normal' &&
                id !== announcedDiffId &&
                isDifficultyUnlocked(endMeta, id),
            )
            .map((id) => DIFFICULTY_DEFS[id].tierLabel)
        : [];
    const unlockKey = outcome
      ? `${outcome.isNewBestWave ? 1 : 0}:${outcome.isNewBestEndlessWave ? 1 : 0}:${outcome.isNewBestEndlessMapWave ? 1 : 0}:${outcome.isNewDailyBest ? 1 : 0}:${outcome.isNewWeeklyBest ? 1 : 0}:${outcome.weeklyVerified ?? ''}:${outcome.weeklyVerifyError ?? ''}:${outcome.newlyUnlockedDifficulty ?? ''}:${outcome.inkShardsEarned}:${outcome.endlessMilestoneShardsEarned ?? 0}:${outcome.achievementShardsEarned}:${outcome.newlyUnlockedMilestones.map((m) => m.id).join(',')}:${(outcome.newlyClaimedEndlessMilestones ?? []).map((m) => m.id).join(',')}:${outcome.newlyUnlockedAchievements.map((a) => a.id).join(',')}`
      : 'none';
    const puzzleOutcomeKey = puzzleOutcome
      ? `${puzzleOutcome.ok ? 1 : 0}:${puzzleOutcome.firstClear ? 1 : 0}:${puzzleOutcome.isNewBest ? 1 : 0}:${puzzleOutcome.shardsEarned}:${puzzleOutcome.achievementShardsEarned ?? 0}:${(puzzleOutcome.newlyUnlockedAchievements ?? []).map((a) => a.id).join(',')}:${puzzleOutcome.completedCount}:${puzzleOutcome.error ?? ''}`
      : 'none';
    const timelineSig = options.runTimeline
      ? `${options.runTimeline.waves.length}:${options.runTimeline.totalHpLost}:${options.runTimeline.totalBossInterrupts}`
      : '0';
    const key = `${snapshot.phase}:${snapshot.puzzleId ?? ''}:${puzzleOutcomeKey}:${endMeta.completedPuzzles.length}:${snapshot.endlessMode ? 1 : 0}:${snapshot.nextEndlessAffixes.join(',')}:${snapshot.mapId}:${snapshot.difficulty}:${snapshot.seed}:${snapshot.wave}:${snapshot.baseHp}:${snapshot.stats.ultCasts}:${snapshot.stats.enemiesKilled}:${options.runMode}:${options.isCustomMode ? 1 : 0}:${options.activeRunDailyDate}:${options.activeRunWeeklyKey}:${endMeta.inkShards}:${hasAnyQueuedSpotlight ? 1 : 0}:${extraQueuedHeroes.join(',')}:${extraQueuedRunes.join(',')}:${extraQueuedDiffs.join(',')}:${unlockKey}:${nextAscensionGoal?.nextTier ?? ''}:${nextAscensionGoal?.progressText ?? ''}:${options.endReplayStatus}:${timelineSig}`;
    if (key === this.lastModalKey) return;
    this.lastModalKey = key;

    const canEnterEndless =
      !isPuzzle &&
      snapshot.phase === 'victory' &&
      !snapshot.endlessMode &&
      !options.isCustomMode &&
      options.runMode === 'standard' &&
      snapshot.totalWaves === 30;
    this.enterEndlessBtn.classList.toggle('hidden', !canEnterEndless);
    const curPuzzleIdx = puzzleDef ? ALL_PUZZLE_IDS.indexOf(puzzleDef.id) : -1;
    const nextPuzzleId =
      curPuzzleIdx >= 0 && curPuzzleIdx + 1 < ALL_PUZZLE_IDS.length
        ? ALL_PUZZLE_IDS[curPuzzleIdx + 1]!
        : null;
    const nextPuzzleDef = nextPuzzleId ? getPuzzleDef(nextPuzzleId) : undefined;
    const showNextPuzzle = isPuzzle && snapshot.phase === 'victory' && nextPuzzleDef !== undefined;
    this.nextPuzzleBtn.classList.toggle('hidden', !showNextPuzzle);
    if (showNextPuzzle && nextPuzzleDef) {
      this.nextPuzzleBtn.textContent = `▶ 下一关 · #${nextPuzzleDef.index} ${nextPuzzleDef.title}`;
    }
    this.puzzleGalleryBtn.classList.toggle('hidden', !isPuzzle);
    const validNextForVictory = snapshot.nextEndlessAffixes.filter((id) => isValidEndlessAffixId(id));
    if (canEnterEndless && validNextForVictory.length > 0) {
      const nextNames = validNextForVictory
        .map((id) => ENDLESS_AFFIX_DEFS[id].name)
        .join('+');
      this.enterEndlessBtn.textContent = `续战无尽 · W31 ${nextNames}`;
      this.enterEndlessBtn.title = validNextForVictory
        .map((id) => {
          const a = ENDLESS_AFFIX_DEFS[id];
          return `W31–35 天象「${a.name}」：${a.desc}（对策：${a.counterHint}）`;
        })
        .join('\n');
    } else {
      this.enterEndlessBtn.textContent = '续战无尽（第 31+ 波）';
      this.enterEndlessBtn.title = '';
    }
    this.replaySameBtn.classList.toggle('primary', !showNextPuzzle && !canEnterEndless);
    this.endOpenUnlocksBtn.classList.toggle('hidden', isPuzzle);
    this.endOpenMetaBtn.classList.toggle('hidden', isPuzzle);
    this.replaySameBtn.textContent = isPuzzle
      ? '↻ 重试本关'
      : options.isCustomMode
        ? '再战本奇局'
        : options.runMode === 'weekly'
          ? '再战本周同种子'
          : options.runMode === 'daily'
            ? '再战今日同种子'
            : '同种子重战';
    this.replayNewBtn.textContent =
      isPuzzle || options.isCustomMode || options.runMode === 'weekly' || options.runMode === 'daily'
        ? '返回标准模式'
        : '换种子开局';

    const diffLabel = `${getDifficultyDef(snapshot.difficulty).tierLabel} · `;
    const modeLabel = options.isCustomMode
      ? `自定义奇局 ${encodeCustomChallengeCode(options.activeCustomConfig)} · ${diffLabel}`
      : options.runMode === 'weekly'
        ? `每周挑战 ${options.activeRunWeeklyKey} · `
        : options.runMode === 'daily'
          ? `每日挑战 ${options.activeRunDailyDate} · ${diffLabel}`
          : diffLabel;
    this.modalTitleEl.textContent = isPuzzle
      ? snapshot.phase === 'victory'
        ? '残局破阵 · 大捷'
        : '演武未成 · 再试一次'
      : snapshot.phase === 'victory'
        ? '守关大捷'
        : snapshot.endlessMode
          ? `无尽止步 · 第 ${snapshot.wave} 波`
          : '封山失守';
    this.modalSubEl.textContent = isPuzzle
      ? `残局演武 #${puzzleDef.index}「${puzzleDef.title}」· ${puzzleDef.tagLabel}（${MAP_DEFS[puzzleDef.mapId].name} · ${DIFFICULTY_DEFS[puzzleDef.difficulty].tierLabel}）`
      : snapshot.phase === 'victory'
        ? `${modeLabel}成功抵御全部 ${snapshot.totalWaves} 波墨潮（种子 ${snapshot.seed}）`
        : snapshot.endlessMode
          ? `${diffLabel}已破 ${snapshot.totalWaves} 波正战 · 无尽余潮坚持至第 ${snapshot.wave} 波（种子 ${snapshot.seed}）`
          : `${modeLabel}止步第 ${snapshot.wave} 波（种子 ${snapshot.seed}）— 抓准破阵绝机与三地形摆位可逆转战局`;

    const badges: Array<{ text: string; tone: 'celebrate' | 'tip' | 'warn' | 'muted' }> = [];
    if (isPuzzle) {
      if (snapshot.phase === 'victory') {
        if (puzzleOutcome && !puzzleOutcome.ok) {
          badges.push({
            text: `⚠ 残局回放复核未通过：${puzzleOutcome.error ?? '校验异常'}`,
            tone: 'warn',
          });
        } else if (puzzleOutcome?.ok && puzzleOutcome.firstClear) {
          badges.push({
            text: `🏆 首通破阵盖印（${puzzleOutcome.completedCount}/${puzzleOutcome.totalPuzzles}）！获赠一次性局外墨晶 +${puzzleOutcome.shardsEarned}（当前余额 ${endMeta.inkShards}）`,
            tone: 'celebrate',
          });
        } else if (puzzleOutcome?.ok && puzzleOutcome.isNewBest) {
          badges.push({
            text: `✨ 刷新本关最佳破阵纪录（剩余阵眼 ${snapshot.baseHp}/${snapshot.maxBaseHp} · 已归档可随时复播）`,
            tone: 'celebrate',
          });
        } else {
          badges.push({
            text: `✓ 破阵成功（已获本关印章 · 累计 ${endMeta.completedPuzzles.length}/${ALL_PUZZLE_IDS.length}）· 可复制紧凑 RL2 分享码晒解`,
            tone: 'muted',
          });
        }
        if (puzzleOutcome?.ok && puzzleOutcome.newlyUnlockedAchievements && puzzleOutcome.newlyUnlockedAchievements.length > 0) {
          const names = puzzleOutcome.newlyUnlockedAchievements.map((a) => `「${a.title}」`).join('、');
          badges.push({
            text: `🏅 解锁成就：${names}（额外 +${puzzleOutcome.achievementShardsEarned ?? 0} 墨晶 · 当前余额 ${endMeta.inkShards}）`,
            tone: 'celebrate',
          });
        }
      } else {
        badges.push({
          text: `💡 破阵提示：${puzzleDef.tacticalHint}`,
          tone: 'tip',
        });
      }
    } else if (options.isCustomMode) {
      badges.push({
        text: '⚙ 自定义奇局（沙盒演武）：不计入正式战绩、图鉴点亮与成就；可导出回放与战绩图分享',
        tone: 'muted',
      });
    }
    if (outcome?.newlyUnlockedDifficulty) {
      const unlockedDiff = DIFFICULTY_DEFS[outcome.newlyUnlockedDifficulty];
      badges.push({
        text: `🔓 已解锁下一层飞升：「${unlockedDiff.tierLabel}」（${unlockedDiff.shortDesc}）`,
        tone: 'celebrate',
      });
    }
    if (outcome?.isNewBestWave) {
      badges.push({
        text: `新纪录：最高抵达第 ${Math.min(snapshot.totalWaves, outcome.record.waveReached)} 波!`,
        tone: 'celebrate',
      });
    }
    if (outcome?.isNewBestEndlessWave) {
      badges.push({
        text: `新纪录：无尽余潮最高抵达第 ${outcome.record.waveReached} 波!`,
        tone: 'celebrate',
      });
    } else if (outcome?.isNewBestEndlessMapWave) {
      badges.push({
        text: `分图新纪录：${MAP_DEFS[snapshot.mapId].name}无尽最高抵达第 ${outcome.record.waveReached} 波!`,
        tone: 'celebrate',
      });
    }
    if (outcome?.newlyClaimedEndlessMilestones && outcome.newlyClaimedEndlessMilestones.length > 0) {
      const emTitles = outcome.newlyClaimedEndlessMilestones
        .map((m) => `「${m.title} W${m.targetWave}」`)
        .join(' ');
      badges.push({
        text: `♾ 达成无尽里程碑 ${emTitles}：额外获赠 +${outcome.endlessMilestoneShardsEarned ?? 0} 墨晶（当前余额 ${endMeta.inkShards}）`,
        tone: 'celebrate',
      });
    }
    if (outcome?.isNewDailyBest) {
      badges.push({ text: '刷新今日挑战最佳战绩!', tone: 'celebrate' });
    }
    if (outcome?.isNewWeeklyBest) {
      badges.push({
        text: '🏆 刷新本周挑战最佳战绩（已通过 60Hz 确定性回放复核并存档）!',
        tone: 'celebrate',
      });
    } else if (outcome?.weeklyVerified === true) {
      badges.push({ text: '✓ 本周挑战成绩已通过 60Hz 确定性回放复核', tone: 'muted' });
    } else if (outcome?.weeklyVerified === false) {
      badges.push({
        text: `⚠ 周赛回放复核未通过：${outcome.weeklyVerifyError ?? '数据异常'}`,
        tone: 'warn',
      });
    }
    if (outcome && outcome.newlyUnlockedMilestones.length > 0) {
      const mTitles = outcome.newlyUnlockedMilestones.map((m) => `「${m.title}」`).join(' ');
      const heroNames = outcome.newlyUnlockedHeroes.map((id) => HERO_DEFS[id].name).join('、');
      const runeNames = outcome.newlyUnlockedRunes
        .slice(0, 6)
        .map((id) => RUNE_DEFS[id].name)
        .join('、');
      const runeMore =
        outcome.newlyUnlockedRunes.length > 6 ? ` 等 ${outcome.newlyUnlockedRunes.length} 块符文` : '';
      const rewardParts = [
        heroNames ? `英雄 ${heroNames}` : '',
        runeNames ? `符文 ${runeNames}${runeMore}` : '',
      ].filter(Boolean);
      const spotlightHint = hasAnyQueuedSpotlight ? '（下局点将与首波三选一即刻亮相）' : '';
      badges.push({
        text: `新解锁里程碑 ${mTitles}：${rewardParts.join(' · ')}${spotlightHint}`,
        tone: 'celebrate',
      });
    }
    if (outcome && outcome.newlyUnlockedAchievements.length > 0) {
      const achTitles = outcome.newlyUnlockedAchievements.map((a) => `「${a.title}」`).join(' ');
      badges.push({
        text: `🏆 达成成就 ${achTitles}：获赠 +${outcome.achievementShardsEarned} 墨晶（当前余额 ${endMeta.inkShards}）`,
        tone: 'celebrate',
      });
    }
    if (outcome && outcome.inkShardsEarned > 0) {
      badges.push({
        text: `获得局外墨晶 +${outcome.inkShardsEarned}（当前余额 ${endMeta.inkShards}，可在「查看图鉴」直接解锁英雄与符文）`,
        tone: 'celebrate',
      });
    }
    if (extraQueuedHeroes.length > 0 || extraQueuedRunes.length > 0 || extraQueuedDiffs.length > 0) {
      const queuedParts = [
        extraQueuedDiffs.length > 0 ? `飞升 ${extraQueuedDiffs.join('、')}` : '',
        extraQueuedHeroes.length > 0 ? `英雄 ${extraQueuedHeroes.join('、')}` : '',
        extraQueuedRunes.length > 0 ? `符文 ${extraQueuedRunes.join('、')}` : '',
      ].filter(Boolean);
      badges.push({
        text: `✦ 待下局亮相：${queuedParts.join(' · ')}（点击下方「同种子重战」或「换种子开局」即刻可见）`,
        tone: 'muted',
      });
    }
    if (nextAscensionGoal) {
      badges.push({
        text: `下一层飞升「${nextAscensionGoal.tierLabel}」：${nextAscensionGoal.conditionDesc}（${nextAscensionGoal.progressText}）`,
        tone: 'tip',
      });
    }
    if (canEnterEndless && validNextForVictory.length > 0) {
      const previewParts = validNextForVictory.map((id) => {
        const a = ENDLESS_AFFIX_DEFS[id];
        return `${a.shortTag}（${a.counterHint}）`;
      });
      badges.push({
        text: `✦ 续战无尽 W31–35 预告天象：${previewParts.join(' · ')}`,
        tone: 'tip',
      });
    }
    this.modalUnlocksEl.classList.toggle('hidden', badges.length === 0);
    this.modalUnlocksEl.innerHTML = badges
      .map((b) => `<div class="unlock-toast tone-${b.tone}">${escapeHtml(b.text)}</div>`)
      .join('');

    const perfPct =
      snapshot.stats.ultCasts > 0
        ? Math.round((snapshot.stats.perfectUlts / snapshot.stats.ultCasts) * 100)
        : 0;
    const fourthStatHtml =
      isPuzzle && snapshot.runes.length === 0
        ? `<div class="modal-stat-item">漏怪数：<b>${snapshot.stats.enemiesLeaked}</b></div>`
        : `<div class="modal-stat-item">已获符文：<b>${snapshot.runes.length} 块</b></div>`;
    this.modalStatsEl.innerHTML = `
      <div class="modal-stat-item">剩余阵眼：<b>${snapshot.baseHp} / ${snapshot.maxBaseHp}</b></div>
      <div class="modal-stat-item">破阵绝机：<b>${snapshot.stats.perfectUlts} / ${snapshot.stats.ultCasts} 次 (${perfPct}%)</b></div>
      <div class="modal-stat-item">斩灭山魅：<b>${snapshot.stats.enemiesKilled}</b></div>
      ${fourthStatHtml}
    `;

    this.modalHeroesEl.innerHTML = this.renderAnalyticsHtml(snapshot, options.runTimeline, 'end');
    this.modalReplayStatusEl.textContent = options.endReplayStatus;
  }

  public clearActiveModalSearch(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLInputElement)) return false;
    if (target.matches('[data-codex-search]') && target.value.length > 0) {
      this.metaSearchComposing = false;
      this.metaSearchQuery = '';
      target.value = '';
      this.patchMetaCodexResults();
      return true;
    }
    if (target.matches('[data-puzzle-search]') && target.value.length > 0) {
      this.puzzleSearchComposing = false;
      this.puzzleSearchQuery = '';
      target.value = '';
      this.patchPuzzleModalResults();
      return true;
    }
    return false;
  }

  private patchMetaCodexResults(): void {
    if (!this.lastMetaState || !this.lastMetaState.open) return;
    const enriched: MetaModalViewState = {
      ...this.lastMetaState,
      heroFilter: this.heroCodexFilter,
      enemyFilter: this.enemyCodexFilter,
      searchQuery: this.metaSearchQuery,
    };
    const res = renderMetaCodexResults(enriched);
    const resultsEl = this.metaBodyEl.querySelector<HTMLElement>('[data-role="codex-results"]');
    if (!res || !resultsEl) return;
    resultsEl.innerHTML = res.resultsHtml;
    const hasQuery = this.metaSearchQuery.trim().length > 0;
    const clearBtn = this.metaBodyEl.querySelector<HTMLButtonElement>('[data-action="clear-codex-search"]');
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasQuery);
    const countEl = this.metaBodyEl.querySelector<HTMLElement>('[data-role="codex-search-count"]');
    if (countEl) {
      const isFiltered =
        (enriched.codexSubTab === 'heroes' && this.heroCodexFilter !== 'all') ||
        (enriched.codexSubTab === 'runes' && enriched.runeFilter !== 'all') ||
        (enriched.codexSubTab === 'enemies' && this.enemyCodexFilter !== 'all') ||
        (enriched.codexSubTab === 'achievements' && (enriched.achievementFilter ?? 'all') !== 'all');
      countEl.textContent =
        isFiltered || hasQuery ? `显示 ${res.matchCount}/${res.totalCount}` : `共 ${res.totalCount} 项`;
    }
  }

  private patchPuzzleModalResults(): void {
    if (!this.lastPuzzleState || !this.lastPuzzleState.open) return;
    const enriched: PuzzleModalViewState = {
      ...this.lastPuzzleState,
      filter: this.puzzleGalleryFilter,
      searchQuery: this.puzzleSearchQuery,
    };
    const res = renderPuzzleModalResults(enriched);
    const resultsEl = this.puzzleBodyEl.querySelector<HTMLElement>('[data-role="puzzle-results"]');
    if (!resultsEl) return;
    resultsEl.innerHTML = res.resultsHtml;
    const hasQuery = this.puzzleSearchQuery.trim().length > 0;
    const clearBtn = this.puzzleBodyEl.querySelector<HTMLButtonElement>('[data-action="clear-puzzle-search"]');
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasQuery);
    const countEl = this.puzzleBodyEl.querySelector<HTMLElement>('[data-role="puzzle-search-count"]');
    if (countEl) {
      countEl.textContent =
        this.puzzleGalleryFilter !== 'all' || hasQuery
          ? `显示 ${res.matchCount}/${res.totalCount}`
          : `共 ${res.totalCount} 关`;
    }
  }

  private renderMetaModal(state: MetaModalViewState): void {
    this.metaBackdropEl.classList.toggle('hidden', !state.open);
    if (!state.open) {
      this.lastMetaKey = '';
      this.lastMetaState = null;
      this.metaSearchComposing = false;
      return;
    }
    if (state.codexSubTab !== this.lastMetaSubTab) {
      this.metaSearchComposing = false;
      this.metaSearchQuery = '';
      this.lastMetaSubTab = state.codexSubTab;
    }
    this.lastMetaState = state;

    const vKey = Object.entries(state.verifiedRunStatuses)
      .map(([k, v]) => `${k}=${v.ok ? 1 : 0}:${v.text}`)
      .join('|');
    const rKey = state.replayVerifyResult
      ? `${state.replayVerifyResult.ok ? 1 : 0}:${state.replayVerifyResult.isStandardRules ? 1 : 0}:${state.replayVerifyResult.balanceVersion ?? 0}:${state.replayVerifyResult.balanceMismatch ? 1 : 0}:${state.replayVerifyResult.stateHash}:${state.replayVerifyResult.error ?? ''}`
      : 'none';
    // Only include minute-tick countdown strings on the 'records' tab so minute rollovers never wipe search focus or replay input on other tabs.
    const todayRec = state.metaData.dailyRecords[state.todayDailyDate];
    const dailyResetKey = state.activeTab === 'records' ? formatTimeUntilNextDailyReset() : '';
    const dailyRecKey = `${Object.keys(state.metaData.dailyRecords).length}:${todayRec?.victory ? 1 : 0}:${todayRec?.waveReached ?? -1}:${todayRec?.baseHp ?? -1}:${dailyResetKey}`;
    const curWeekKey = state.currentWeeklyKey ?? getWeeklyChallengeKey();
    const curWeekRec = state.metaData.weeklyRecords?.[curWeekKey];
    const weeklyResetKey = state.activeTab === 'records' ? formatTimeUntilNextWeeklyReset() : '';
    const weeklyRecKey = `${curWeekKey}:${Object.keys(state.metaData.weeklyRecords ?? {}).length}:${curWeekRec?.victory ? 1 : 0}:${curWeekRec?.waveReached ?? -1}:${curWeekRec?.baseHp ?? -1}:${curWeekRec?.perfectUlts ?? -1}:${weeklyResetKey}`;
    const tierEndlessKey = ALL_DIFFICULTY_IDS.map((d) => `${d}:${state.metaData.bestEndlessByDifficulty?.[d] ?? 0}`).join(',');
    const mapEndlessKey = ALL_MAP_IDS.map((m) => `${m}:${state.metaData.bestEndlessByMap?.[m] ?? 0}`).join(',');
    const endlessMileKey = (state.metaData.claimedEndlessMilestones ?? []).join(',');
    const codexKey = `${state.metaData.discoveredHeroes.join(',')}|${state.metaData.discoveredRunes.join(',')}|${state.metaData.discoveredEnemies.join(',')}|${state.metaData.discoveredPacts.join(',')}|${state.metaData.unlockedAchievements.join(',')}:${state.metaData.bestVictoryHp}:${state.metaData.totalBossInterrupts}:${state.metaData.bestRunPerfectUlts}:${state.metaData.bestRunPacts}`;
    const dKey = `${state.metaData.totalRuns}:${state.metaData.victories}:${state.metaData.bestWave}:${state.metaData.bestEndlessWave}:${tierEndlessKey}:${mapEndlessKey}:${endlessMileKey}:${state.metaData.totalPerfectUlts}:${state.metaData.inkShards}:${state.metaData.unlockAllOverride ? 1 : 0}:${state.activeHeroPoolCount}/${state.activeRunePoolCount}:${state.metaData.unlockedMilestones.join(',')}:${state.metaData.manualUnlockedHeroes.join(',')}:${state.metaData.pendingSpotlightHeroes.join(',')}:${state.metaData.manualUnlockedRunes.join(',')}:${state.metaData.pendingSpotlightRunes.join(',')}:${state.metaData.clearedDifficulties.join(',')}:${state.metaData.completedPuzzles.join(',')}:${codexKey}:${state.metaData.recentRuns.length}:${state.metaData.recentRuns[0]?.id ?? ''}:${dailyRecKey}:${weeklyRecKey}:${state.unlockFeedback ?? ''}:${state.replayActionNotice ?? ''}`;
    const key = `${state.activeTab}|${state.codexSubTab}|${this.heroCodexFilter}|${state.runeFilter}|${this.enemyCodexFilter}|${state.achievementFilter ?? 'all'}|${state.runMode}|${state.isCustomMode ? 1 : 0}|${state.isPuzzleMode ? 1 : 0}|${state.todayDailyDate}|${dKey}|${vKey}|${rKey}`;
    if (key === this.lastMetaKey) return;
    this.lastMetaKey = key;

    for (const btn of this.metaTabBtns) {
      const isAct = btn.dataset.metaTab === state.activeTab;
      btn.classList.toggle('primary', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }

    // Preserve user textarea draft, focus, and caret when staying on replay tab
    const prevTextareaEl =
      state.activeTab === 'replay'
        ? this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]')
        : null;
    const prevTextarea = prevTextareaEl?.value ?? null;
    const prevTextareaFocused = prevTextareaEl !== null && document.activeElement === prevTextareaEl;
    const prevSelStart = prevTextareaEl?.selectionStart ?? null;
    const prevSelEnd = prevTextareaEl?.selectionEnd ?? null;

    this.metaSearchComposing = false;
    this.metaBodyEl.innerHTML = renderMetaModalBody({
      ...state,
      heroFilter: this.heroCodexFilter,
      enemyFilter: this.enemyCodexFilter,
      searchQuery: this.metaSearchQuery,
    });
    if (state.activeTab === 'unlocks') {
      const activeSubChip = this.metaBodyEl.querySelector<HTMLElement>('.codex-overview-chip.active');
      if (activeSubChip && typeof activeSubChip.scrollIntoView === 'function') {
        activeSubChip.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }
    }
    if (prevTextarea !== null) {
      const nextTextarea = this.metaBodyEl.querySelector<HTMLTextAreaElement>('[data-role="replay-input"]');
      if (nextTextarea) {
        nextTextarea.value = prevTextarea;
        if (prevTextareaFocused) {
          nextTextarea.focus();
          if (prevSelStart !== null && prevSelEnd !== null) {
            nextTextarea.setSelectionRange(prevSelStart, prevSelEnd);
          }
        }
      }
    }
  }

  private renderSettingsModal(state: SettingsModalViewState): void {
    this.isSettingsCapturing = state.open && state.capturingAction !== null;
    this.settingsBackdropEl.classList.toggle('hidden', !state.open);
    if (!state.open) {
      this.lastSettingsKey = '';
      this.lastSettingsStructKey = '';
      return;
    }
    const s = state.settings;
    const kbKey = Object.values(s.keybindings).join(',');
    const pwaKey = state.pwa
      ? `${state.pwa.offlineStatus}:${state.pwa.isOffline ? 1 : 0}:${state.pwa.canInstall ? 1 : 0}:${state.pwa.isInstalled ? 1 : 0}`
      : 'none';
    const backupKey = state.backupSummary
      ? `${state.backupSummary.totalRuns}:${state.backupSummary.codexDiscovered}/${state.backupSummary.codexTotal}:${state.backupSummary.achievementsUnlocked}`
      : 'none';
    const structKey = `${s.quality}|${s.screenShake ? 1 : 0}|${s.showFps ? 1 : 0}|${s.highContrastSymbols ? 1 : 0}|${kbKey}|${state.capturingAction ?? ''}|${pwaKey}|${backupKey}`;
    const key = `${s.bgmVolume}|${s.bgmMuted ? 1 : 0}|${state.bgmMood ?? 'prep'}|${s.sfxVolume}|${s.muted ? 1 : 0}|${structKey}|${state.statusMessage}`;
    if (key === this.lastSettingsKey) return;
    this.lastSettingsKey = key;

    // Preserve range slider pointer drag & keyboard focus when only audio / status values changed
    if (structKey === this.lastSettingsStructKey) {
      const bgmRangeEl = this.settingsBodyEl.querySelector<HTMLInputElement>('[data-action="settings-bgm-volume"]');
      const bgmValEl = this.settingsBodyEl.querySelector<HTMLElement>('[data-role="settings-bgm-val"]');
      const bgmMoodEl = this.settingsBodyEl.querySelector<HTMLElement>('[data-role="settings-bgm-mood"]');
      const bgmMuteBtn = this.settingsBodyEl.querySelector<HTMLButtonElement>('[data-action="settings-toggle-bgm"]');
      const rangeEl = this.settingsBodyEl.querySelector<HTMLInputElement>('[data-action="settings-volume"]');
      const valEl = this.settingsBodyEl.querySelector<HTMLElement>('[data-role="settings-vol-val"]');
      const muteBtn = this.settingsBodyEl.querySelector<HTMLButtonElement>('[data-action="settings-toggle-mute"]');
      const statusEl = this.settingsBodyEl.querySelector<HTMLElement>('[data-role="settings-status"]');
      if (bgmRangeEl && bgmValEl && bgmMoodEl && bgmMuteBtn && rangeEl && valEl && muteBtn && statusEl) {
        const effectiveBgmVolume = s.bgmMuted ? 0 : s.bgmVolume;
        const bgmVolStr = String(s.bgmVolume);
        if (bgmRangeEl.value !== bgmVolStr) bgmRangeEl.value = bgmVolStr;
        bgmValEl.textContent = `${effectiveBgmVolume}%${s.bgmMuted ? '（已关）' : ''}`;
        bgmMoodEl.textContent = s.bgmMuted ? '配乐已关' : `♪ ${BGM_MOOD_LABELS[state.bgmMood ?? 'prep']}`;
        bgmMoodEl.classList.toggle('muted', s.bgmMuted);
        bgmMuteBtn.textContent = s.bgmMuted ? '开启配乐' : '关闭配乐';
        bgmMuteBtn.classList.toggle('primary', s.bgmMuted);
        bgmMuteBtn.setAttribute('aria-pressed', s.bgmMuted ? 'true' : 'false');

        const effectiveVolume = s.muted ? 0 : s.sfxVolume;
        const volStr = String(s.sfxVolume);
        if (rangeEl.value !== volStr) rangeEl.value = volStr;
        valEl.textContent = `${effectiveVolume}%${s.muted ? '（静音）' : ''}`;
        muteBtn.textContent = s.muted ? '取消静音' : '静音';
        muteBtn.classList.toggle('primary', s.muted);
        muteBtn.setAttribute('aria-pressed', s.muted ? 'true' : 'false');

        statusEl.textContent = state.statusMessage;
        statusEl.classList.toggle('hidden', state.statusMessage.length === 0);
        return;
      }
    }

    this.lastSettingsStructKey = structKey;
    this.settingsBodyEl.innerHTML = renderSettingsModalBody(state);
  }

  private renderCustomModal(state: CustomModalViewState): void {
    this.customBackdropEl.classList.toggle('hidden', !state.open);
    if (!state.open) {
      this.lastCustomKey = '';
      this.lastCustomStructKey = '';
      this.lastCustomState = null;
      return;
    }
    this.lastCustomState = state;
    const cfg = state.draftConfig;
    const structKey = `${cfg.mapId}|${cfg.difficulty}|${cfg.mutators.join(',')}|${this.customMutatorFilter}`;
    const fullKey = `${structKey}|${cfg.seed}|${state.statusMessage}`;
    if (fullKey === this.lastCustomKey) return;
    this.lastCustomKey = fullKey;

    if (structKey === this.lastCustomStructKey) {
      const seedEl = this.customBodyEl.querySelector<HTMLInputElement>('[data-role="custom-seed-input"]');
      const badgeEl = this.customBodyEl.querySelector<HTMLElement>('[data-role="custom-code-badge"]');
      const badgeBottomEl = this.customBodyEl.querySelector<HTMLElement>('[data-role="custom-code-badge-bottom"]');
      const statusEl = this.customBodyEl.querySelector<HTMLElement>('[data-role="custom-status"]');
      if (seedEl && badgeEl && statusEl) {
        if (document.activeElement !== seedEl) {
          seedEl.value = String(cfg.seed);
        }
        const encoded = encodeCustomChallengeCode(cfg);
        badgeEl.textContent = encoded;
        if (badgeBottomEl) badgeBottomEl.textContent = encoded;
        statusEl.textContent = state.statusMessage;
        statusEl.classList.toggle('hidden', state.statusMessage.length === 0);
        return;
      }
    }

    const prevCodeInput =
      this.customBodyEl.querySelector<HTMLInputElement>('[data-role="custom-code-input"]')?.value ?? '';
    this.lastCustomStructKey = structKey;
    this.customBodyEl.innerHTML = renderCustomModalBody({
      ...state,
      mutatorFilter: this.customMutatorFilter,
    });
    if (prevCodeInput) {
      const nextCodeInput = this.customBodyEl.querySelector<HTMLInputElement>(
        '[data-role="custom-code-input"]',
      );
      if (nextCodeInput) nextCodeInput.value = prevCodeInput;
    }
  }

  private renderPuzzleModal(state: PuzzleModalViewState): void {
    this.puzzleBackdropEl.classList.toggle('hidden', !state.open);
    if (!state.open) {
      this.lastPuzzleKey = '';
      this.lastPuzzleState = null;
      this.puzzleSearchComposing = false;
      return;
    }
    this.lastPuzzleState = state;
    const recSig = ALL_PUZZLE_IDS.map((id) => {
      const r = state.puzzleRecords[id];
      return r ? `${id}:${r.baseHp}:${r.perfectUlts}:${r.totalTicks}:${r.stateHash}` : '';
    }).join(',');
    const key = `${state.activePuzzleId ?? ''}|${state.completedPuzzles.join(',')}|${recSig}|${state.inkShards}|${state.statusNotice ?? ''}|${this.puzzleGalleryFilter}`;
    if (key === this.lastPuzzleKey) return;
    this.lastPuzzleKey = key;
    this.puzzleSearchComposing = false;
    this.puzzleBodyEl.innerHTML = renderPuzzleModalBody({
      ...state,
      filter: this.puzzleGalleryFilter,
      searchQuery: this.puzzleSearchQuery,
    });
  }

  private renderCheatsheetModal(state: HotkeyCheatsheetViewState): void {
    this.cheatsheetBtn.classList.toggle('primary', state.open);
    this.cheatsheetBackdropEl.classList.toggle('hidden', !state.open);
    if (!state.open) {
      this.lastCheatsheetKey = '';
      return;
    }
    const kbKey = Object.values(state.keybindings).join(',');
    const key = `${kbKey}|${state.highContrastSymbols ? 1 : 0}|${state.inReplay ? 1 : 0}`;
    if (key === this.lastCheatsheetKey) return;
    this.lastCheatsheetKey = key;
    this.cheatsheetBodyEl.innerHTML = renderHotkeyCheatsheetBody(state);
  }
}

export function shouldShowWelcomeModal(params: {
  hasReplay: boolean;
  welcomeOpen: boolean;
  phase: SimSnapshot['phase'];
  settingsOpen: boolean;
  metaOpen: boolean;
  cheatsheetOpen: boolean;
  customOpen: boolean;
  puzzleOpen: boolean;
}): boolean {
  return (
    !params.hasReplay &&
    params.welcomeOpen &&
    params.phase === 'draft' &&
    !params.settingsOpen &&
    !params.metaOpen &&
    !params.cheatsheetOpen &&
    !params.customOpen &&
    !params.puzzleOpen
  );
}

export function formatPuzzleModalTitle(): string {
  return `残局演武 · ${ALL_PUZZLE_IDS.length} 关战术破阵录`;
}

/**
 * Cache key for `renderPrepWaveIntel` — includes `mapId`, `slotIndex`, and rounded `effectiveRange`
 * so repositioning between same-terrain slots (e.g., outer `<42%` choke -> inner `>=60%` choke under
 * `mut_gate_crescendo`, or `mirror_crossing` shared highland range) always refreshes prep warnings.
 */
export function buildPrepWaveIntelCacheKey(snapshot: SimSnapshot): string {
  const hasBench = snapshot.bench.length > 0;
  const deployedSig = snapshot.heroes
    .map((h) => `${h.slotIndex}:${h.id}@${h.terrain[0]}:${Math.round(h.effectiveRange)}`)
    .join(',');
  const benchSig = snapshot.bench.map((b) => b.id).join(',');
  return [
    snapshot.mapId,
    snapshot.puzzleId ?? '',
    snapshot.wave,
    snapshot.totalWaves,
    snapshot.endlessMode ? 1 : 0,
    snapshot.difficulty,
    snapshot.endlessAffixes.join(','),
    snapshot.weeklyMutators.join(','),
    hasBench ? 1 : 0,
    deployedSig,
    benchSig,
  ].join('|');
}

export function resolveWeeklyRuleStripLabel(params: {
  isReplay: boolean;
  isCustomMode: boolean;
  runMode: RunMode;
  activeRunWeeklyKey: string;
  difficulty: DifficultyId;
  mutatorCount: number;
  replayLabel: string | null;
}): string {
  if (!params.isReplay && params.isCustomMode) return '奇局规则';
  if (params.isReplay) {
    const isCustomReplay =
      params.difficulty !== DEFAULT_DIFFICULTY_ID ||
      params.mutatorCount !== 2 ||
      Boolean(params.replayLabel && params.replayLabel.includes('奇局'));
    return isCustomReplay ? '奇局规则' : '周赛规则';
  }
  if (params.runMode === 'weekly') {
    return `周赛 ${params.activeRunWeeklyKey.slice(5)}`;
  }
  return '周赛规则';
}

export type TopModeStripKind = 'endless' | 'puzzle' | 'weekly' | 'none';

/**
 * Selects which top mode strip renders below the HUD topbar.
 * Puzzle Trials (including Block 15 #18-#20 with `weeklyMutators`) take strict precedence over
 * the standalone weekly/custom rules strip so objective/hint/buttons stay visible while mutator
 * badges render inline inside `puzzleStripEl`.
 */
export function resolveTopModeStripKind(params: {
  endlessMode: boolean;
  hasEndlessAffixes: boolean;
  hasPuzzle: boolean;
  hasWeeklyMutators: boolean;
  skyGuideActive: boolean;
}): TopModeStripKind {
  if (params.skyGuideActive) return 'none';
  if (params.endlessMode && params.hasEndlessAffixes) return 'endless';
  if (params.hasPuzzle) return 'puzzle';
  if (params.hasWeeklyMutators) return 'weekly';
  return 'none';
}

/**
 * Decides whether `.puzzle-strip-tag` should render alongside inline puzzle mutator badges:
 * - Suppresses duplicate labels when `tagLabel` already matches an active mutator name (#18/#19).
 * - Suppresses `tagLabel` in `boss-compact` mode whenever mutator badges are shown (#20) so the
 *   compact strip fits beside the boss bar at narrow desktop widths.
 */
export function shouldRenderPuzzleStripTag(
  tagLabel: string,
  activeMutatorNames: readonly string[],
  hasActiveBoss: boolean,
): boolean {
  if (activeMutatorNames.includes(tagLabel)) return false;
  if (hasActiveBoss && activeMutatorNames.length > 0) return false;
  return true;
}
