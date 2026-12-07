import Phaser from 'phaser';
import './ui/styles.css';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_ENEMY_IDS,
  ALL_HERO_IDS,
  ALL_PUZZLE_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_MAP_ID,
  DIFFICULTY_DEFS,
  DT,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  RUNE_DEFS,
  RUNE_SLOTS,
  RunelineSim,
  WEEKLY_MUTATOR_DEFS,
  WEEK_KEY_PATTERN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getPuzzleDef,
  getWeeklyChallengeConfig,
  getWeeklyChallengeSeed,
  isValidPuzzleId,
  isValidWeeklyMutatorId,
  normalizeWeeklyMutators,
  type DifficultyId,
  type HeroId,
  type MapId,
  type PuzzleTrialId,
  type RuneId,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
  type UltPreview,
  type WeeklyMutatorId,
} from './sim';
import { ProceduralAudio } from './audio/sfx';
import { BGM_MOOD_LABELS, ProceduralBgm, resolveBgmMood, type BgmMood } from './audio/bgm';
import {
  ActiveRunSaveStore,
  shouldSaveActiveRun,
  type ActiveRunSaveRecord,
} from './meta/activeRunSave';
import {
  canRecordAbandonedRun,
  classifyReplayRulesMode,
  isOnboardingIsolated,
} from './meta/modeIsolation';
import { PwaController } from './meta/pwa';
import {
  KEY_ACTION_LABELS,
  QUALITY_DEFS,
  REWARD_KEY_ACTIONS,
  SLOT_KEY_ACTIONS,
  SettingsStore,
  formatKeyCodeLabel,
  isBindableKeyCode,
  type KeyAction,
} from './meta/settings';
import {
  MetaProgressStore,
  ReplayPlayer,
  decodeReplayShareInput,
  encodeReplayShareCode,
  evaluateLiveMilestones,
  formatBalanceVersionNotice,
  formatImportedReplayVersionSuffix,
  getCodexProgressSummary,
  getDailyChallengeConfig,
  getDailyChallengeDateKey,
  getDailyChallengeSeed,
  getWeeklyChallengeKey,
  isDifficultyUnlocked,
  parseAndVerifyReplayJson,
  resolveBalanceVersion,
  type EndlessContinuationBase,
  type MilestoneId,
  type PuzzleClearOutcome,
  type RecordRunOutcome,
  type ReplayJsonVerifyResult,
  type RunMode,
} from './meta/storage';
import {
  WaveTimelineCollector,
  collectTimelineFromReplay,
  type ReplayTimelineSummary,
} from './meta/replayTimeline';
import {
  exportSaveBackupJson,
  formatSaveBackupSummary,
  importSaveBackupAtomic,
} from './meta/backup';
import { renderRunCardPng } from './meta/runCard';
import {
  MAX_CUSTOM_MUTATORS,
  decodeCustomChallengeCode,
  defaultCustomChallengeConfig,
  encodeCustomChallengeCode,
  normalizeCustomChallengeConfig,
  sanitizeCustomSeed,
  type CustomChallengeConfig,
} from './meta/customChallenge';
import {
  buildCustomShareUrl,
  buildReplayShareUrl,
  extractCustomCodeInput,
  extractReplayShareInput,
  parseShareDeepLink,
  stripShareParamsFromUrl,
} from './meta/shareLink';
import { BattleScene } from './render/BattleScene';
import { isTextEntryElement } from './ui/hotkeyCheatsheet';
import { HudController } from './ui/hud';
import type {
  AchievementFilter,
  CodexSubTab,
  MetaTab,
  RuneCodexFilter,
  VerifiedRunBadge,
} from './ui/metaModal';
import { OnboardingTracker } from './ui/onboarding';
import {
  LowFpsMonitor,
  canReuseCachedUltPreviews,
  getPeriodicUpdateTicks,
  shouldRefreshFocusedUltPreview,
} from './ui/perfGuard';
import {
  evaluateLiveUltTactics,
  isCanvasPointerBlocked,
  type LiveUltTactics,
} from './ui/tacticalFeedback';

const DEFAULT_SEED = 20261128;
const MAX_CATCHUP_STEPS_1X = 2;
const MAX_CATCHUP_STEPS_2X = 3;

function isUrgentUltPreviewTriggerEvent(ev: SimEvent): boolean {
  return (
    ev.type === 'wave_started' ||
    ev.type === 'wave_cleared' ||
    ev.type === 'game_over' ||
    ev.type === 'boss_skill' ||
    ev.type === 'boss_interrupted'
  );
}

function isSoftUltPreviewTriggerEvent(ev: SimEvent): boolean {
  return ev.type === 'ult_cast' || ev.type === 'ult_impact';
}

function isStructuralHudEvent(ev: SimEvent): boolean {
  return (
    isUrgentUltPreviewTriggerEvent(ev) ||
    isSoftUltPreviewTriggerEvent(ev) ||
    ev.type === 'enemy_leaked' ||
    ev.type === 'hero_starred_up' ||
    ev.type === 'rune_acquired'
  );
}

class RunelineApp {
  private sim: RunelineSim;
  private readonly audio = new ProceduralAudio();
  private readonly bgm: ProceduralBgm;
  private lastBgmSyncSig = '';
  private currentBgmMood: BgmMood = 'prep';
  private readonly settingsStore = new SettingsStore();
  private readonly lowFpsMonitor = new LowFpsMonitor();
  private readonly onboarding = new OnboardingTracker();
  private readonly isBench400 =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('bench') === '400';

  private readonly isBench400Meta =
    this.isBench400 &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('metaBench') === '1';

  private readonly meta: MetaProgressStore;
  private readonly activeRunSave = new ActiveRunSaveStore();
  private readonly scene: BattleScene;
  private readonly hud: HudController;
  private readonly pwa: PwaController;
  private readonly game: Phaser.Game;
  private destroyed = false;

  private runMode: RunMode = 'standard';
  private selectedMapId: MapId = DEFAULT_MAP_ID;
  private selectedDifficulty: DifficultyId = DEFAULT_DIFFICULTY_ID;
  private activeRunDailyDate = getDailyChallengeDateKey();
  private todayDailyDate = getDailyChallengeDateKey();
  private activeRunWeeklyKey = getWeeklyChallengeKey();
  private currentWeeklyKey = getWeeklyChallengeKey();
  private activeHeroPoolCount = ALL_HERO_IDS.length;
  private activeRunePoolCount = ALL_RUNE_IDS.length;
  private activeFeaturedRunes: readonly RuneId[] = [];
  private runRecorded = false;
  private endlessContinuationBase: EndlessContinuationBase | null = null;
  private lastRunOutcome: RecordRunOutcome | null = null;
  private endReplayStatus = '';

  private announcedLiveMilestones = new Set<MilestoneId>();
  private readonly sessionNewUnlockIds = new Set<string>();
  private liveUnlockToast = '';
  private liveUnlockToastTimer = 0;
  private lockedDiffNotice = '';
  private metaUnlockNotice = '';
  private pendingActiveSave: ActiveRunSaveRecord | null = null;
  private resumeNotice = '';
  private resumeWavePaused = false;
  private activeSaveWaveTimer = 0;

  private metaModalOpen = false;
  private metaTab: MetaTab = 'records';
  private codexSubTab: CodexSubTab = 'heroes';
  private runeFilter: RuneCodexFilter = 'all';
  private achievementFilter: AchievementFilter = 'all';
  private verifiedRunStatuses: Record<string, VerifiedRunBadge> = {};
  private replayVerifyResult: ReplayJsonVerifyResult | null = null;
  private replayActionNotice = '';

  private replayPlayer: ReplayPlayer | null = null;
  private liveTimeline!: WaveTimelineCollector;
  private endModalTimeline: ReplayTimelineSummary | null = null;
  private replayAccumulator = 0;
  private replayTheaterNotice = '';
  private replayTheaterNoticeTimer = 0;
  private replayAnalyticsOpen = false;
  private lastReplaySnap: SimSnapshot | null = null;
  private replayPausedSynced = false;

  private readonly stageShellEl: HTMLElement;
  private settingsModalOpen = false;
  private cheatsheetModalOpen = false;
  private capturingKeyAction: KeyAction | null = null;
  private settingsStatusMsg = '';
  private isCustomMode = false;
  private activeCustomConfig: CustomChallengeConfig = defaultCustomChallengeConfig(DEFAULT_SEED);
  private customModalOpen = false;
  private customDraftConfig: CustomChallengeConfig = defaultCustomChallengeConfig(DEFAULT_SEED);
  private customModalStatus = '';
  private activePuzzleId: PuzzleTrialId | null = null;
  private puzzleModalOpen = false;
  private puzzleModalStatus = '';
  private lastPuzzleOutcome: PuzzleClearOutcome | null = null;
  private welcomeOpen = false;
  private firstRunGuidedDraft = false;
  private fpsSampleFrames = 0;
  private fpsSampleMs = 0;
  private fpsLastRenderMs = 0;
  private lastMeasuredFps = 60;
  private lastMeasuredFrameMs = 16.7;

  private selectedSlot: number | null = null;
  private selectedBench: number | null = null;
  private hoveredSlot: number | null = null;
  private speedMultiplier: 1 | 2 = 1;
  private accumulator = 0;
  private lastFrameMs = 0;
  private static readonly EMPTY_EVENTS: readonly SimEvent[] = [];
  private static readonly CLOSED_BACKUP_SUMMARY = {
    totalRuns: 0,
    codexDiscovered: 0,
    codexTotal:
      ALL_HERO_IDS.length +
      ALL_RUNE_IDS.length +
      ALL_ENEMY_IDS.length +
      ALL_ENDLESS_PACT_IDS.length,
    achievementsUnlocked: 0,
  } as const;

  private hudDirtyCounter = 0;
  private ultPreviewDirtyCounter = 0;
  private ultPreviewSliceCursor = 0;
  private lastUltPreviewTick = -1;
  private lastUltPreviewSlotTicks: number[] = new Array(RUNE_SLOTS.length).fill(-1);
  private pendingFullUltPreviewRefresh = false;
  private lastUltPreviews: (UltPreview | null)[] = new Array(RUNE_SLOTS.length).fill(null);
  private lastUltTactics: (LiveUltTactics | null)[] = new Array(RUNE_SLOTS.length).fill(null);
  private lastNonWaveSnap: SimSnapshot | null = null;
  private lastWaveSnap: SimSnapshot | null = null;
  private forceWaveRefresh = false;
  private rafId = 0;

  constructor(mount: HTMLElement) {
    if (this.isBench400Meta) {
      const mem = new Map<string, string>();
      this.meta = new MetaProgressStore({
        getItem: (k) => mem.get(k) ?? null,
        setItem: (k, v) => {
          mem.set(k, v);
        },
        removeItem: (k) => {
          mem.delete(k);
        },
      });
    } else {
      this.meta = new MetaProgressStore();
    }
    mount.innerHTML = `
      <div class="stage-shell">
        <div class="canvas-host"></div>
        <div class="hud-layer"></div>
      </div>
    `;

    this.stageShellEl = mount.querySelector('.stage-shell') as HTMLElement;
    const canvasHost = mount.querySelector('.canvas-host') as HTMLElement;
    const hudHost = mount.querySelector('.hud-layer') as HTMLElement;

    this.pendingActiveSave = this.isBench400 ? null : this.activeRunSave.load();
    const isFreshSave = !this.isBench400 && !this.pendingActiveSave && this.meta.getData().totalRuns === 0;
    this.welcomeOpen = isFreshSave && !this.onboarding.isWelcomeSeen();
    this.firstRunGuidedDraft = isFreshSave && this.onboarding.isEnabled();
    this.sim = this.createRunSim(DEFAULT_SEED);
    this.liveTimeline = this.createLiveTimeline(this.sim);
    this.endModalTimeline = null;

    this.scene = new BattleScene({
      onSlotClick: (slotIndex) => this.handleCanvasSlotClick(slotIndex),
      onSlotHover: (slotIndex) => {
        if (this.isCanvasInputBlocked() || (this.resumeWavePaused && this.replayPlayer === null)) {
          if (this.hoveredSlot !== null) {
            this.hoveredSlot = null;
            this.syncSceneSelection();
            this.renderHudNow(true);
          }
          return;
        }
        if (this.hoveredSlot === slotIndex) return;
        this.hoveredSlot = slotIndex;
        this.syncSceneSelection();
        this.renderHudNow(true);
      },
    });

    this.hud = new HudController(hudHost, {
      onStartWave: () => this.startWave(),
      onToggleSpeed: () => this.toggleSpeed(),
      onToggleMute: () => {
        const next = this.settingsStore.toggleMute();
        this.applyAudioSettings();
        if (!next.muted) {
          this.audio.unlock();
        }
        this.settingsStatusMsg = next.muted ? '已静音全部战斗音效' : `已取消静音（音效音量 ${next.sfxVolume}%）`;
        this.renderHudNow();
      },
      onSetBgmVolume: (volume) => {
        const next = this.settingsStore.setBgmVolume(volume);
        this.applyAudioSettings();
        if (!next.bgmMuted) {
          this.audio.unlock(true);
        }
        this.settingsStatusMsg = next.bgmMuted ? '背景配乐已调至 0%（已关闭）' : '';
        this.renderHudNow();
      },
      onToggleBgmMute: () => {
        const next = this.settingsStore.toggleBgmMute();
        this.applyAudioSettings();
        if (!next.bgmMuted) {
          this.audio.unlock(true);
        }
        this.settingsStatusMsg = next.bgmMuted
          ? '已关闭背景配乐（战斗音效不受影响）'
          : `♪ 已开启国风动态配乐（音量 ${next.bgmVolume}%）`;
        this.renderHudNow();
      },
      onTestBgm: () => {
        let cur = this.settingsStore.get();
        if (cur.bgmMuted || cur.bgmVolume === 0) {
          cur = this.settingsStore.setBgmMuted(false);
          this.applyAudioSettings();
        }
        this.audio.unlock(true, () => {
          this.bgm.playTestPhrase();
        });
        this.settingsStatusMsg = `♪ 已试听国风五声古琴配乐（${BGM_MOOD_LABELS[this.currentBgmMood]} · ${cur.bgmVolume}%）`;
        this.renderHudNow();
      },
      onOpenSettings: () => {
        this.blurActiveElement();
        this.metaModalOpen = false;
        this.customModalOpen = false;
        this.puzzleModalOpen = false;
        this.cheatsheetModalOpen = false;
        this.settingsModalOpen = true;
        this.capturingKeyAction = null;
        this.settingsStatusMsg = '';
        this.renderHudNow();
      },
      onCloseSettings: () => this.closeSettingsModal(),
      onSetVolume: (volume) => {
        const next = this.settingsStore.setVolume(volume);
        this.applyAudioSettings();
        this.settingsStatusMsg = next.muted ? '战斗音效已调至 0%（静音）' : '';
        this.renderHudNow();
      },
      onTestSfx: () => {
        let cur = this.settingsStore.get();
        if (cur.muted || cur.sfxVolume === 0) {
          cur = this.settingsStore.setMuted(false);
          this.applyAudioSettings();
        }
        this.audio.playTestCue();
        this.settingsStatusMsg = `♪ 已播放试听音效（当前音量 ${cur.sfxVolume}%）`;
        this.renderHudNow();
      },
      onSetQuality: (quality) => {
        this.settingsStore.setQuality(quality);
        this.lowFpsMonitor.onQualityChanged(quality);
        this.applySceneSettings();
        this.settingsStatusMsg = `✓ 已切换至「${QUALITY_DEFS[quality].label}」档位`;
        this.renderHudNow();
      },
      onToggleScreenShake: () => {
        const cur = this.settingsStore.get();
        const next = this.settingsStore.setScreenShake(!cur.screenShake);
        this.applySceneSettings();
        this.settingsStatusMsg = next.screenShake
          ? '已关闭「减少屏幕震动」（恢复战斗镜头晃动）'
          : '✓ 已开启「减少屏幕震动」（关闭战斗镜头晃动）';
        this.renderHudNow();
      },
      onToggleShowFps: () => {
        const cur = this.settingsStore.get();
        const next = this.settingsStore.setShowFps(!cur.showFps);
        this.hud.updateFps(this.lastMeasuredFps, this.lastMeasuredFrameMs, next.showFps);
        this.settingsStatusMsg = next.showFps ? '✓ 已开启实时帧率显示 (FPS)' : '已隐藏帧率显示';
        this.renderHudNow();
      },
      onToggleHighContrastSymbols: () => {
        const cur = this.settingsStore.get();
        const next = this.settingsStore.setHighContrastSymbols(!cur.highContrastSymbols);
        this.applyA11ySettings();
        this.settingsStatusMsg = next.highContrastSymbols
          ? '✓ 已开启高对比形状符号模式（◆玄青 / ▲流金 / ●朱砂，△高台 / ◇隘口 / ○泉眼）'
          : '已关闭高对比形状符号模式';
        this.renderHudNow();
      },
      onOpenCheatsheet: () => this.openCheatsheetModal(),
      onCloseCheatsheet: () => this.closeCheatsheetModal(),
      onStartRebind: (action) => {
        if (this.capturingKeyAction === action) {
          this.capturingKeyAction = null;
          this.settingsStatusMsg = '已取消改键';
        } else {
          this.capturingKeyAction = action;
          this.settingsStatusMsg = `请按下新按键绑定「${KEY_ACTION_LABELS[action]}」（Esc 取消）`;
        }
        this.renderHudNow();
      },
      onResetKeybindings: () => {
        this.settingsStore.resetKeybindings();
        this.capturingKeyAction = null;
        this.applySceneSettings();
        this.settingsStatusMsg = '✓ 已恢复全部默认快捷键';
        this.renderHudNow();
      },
      onResetAllSettings: () => {
        this.settingsStore.resetAll();
        this.lowFpsMonitor.onQualityChanged(this.settingsStore.get().quality);
        this.capturingKeyAction = null;
        this.applySettingsToRuntime();
        this.audio.unlock();
        this.settingsStatusMsg = '✓ 已恢复全部默认设置';
        this.renderHudNow();
      },
      onInstallPwa: () => {
        this.audio.unlock();
        void this.pwa.promptInstall().then((outcome) => {
          if (this.destroyed) return;
          if (outcome === 'accepted') {
            this.audio.playSwap();
            this.settingsStatusMsg = '✓ 已安装为桌面应用！可从桌面或开始菜单直接离线启动';
          } else if (outcome === 'dismissed') {
            this.settingsStatusMsg = '已取消安装（稍后仍可随时在设置或地址栏安装）';
          }
          this.renderHudNow();
        });
      },
      onExportSaveBackup: () => this.exportSaveBackup(),
      onImportSaveBackup: (rawJson, fileName) => this.importSaveBackup(rawJson, fileName),
      onToggleGuide: () => {
        if (this.replayPlayer !== null) return;
        if (this.onboarding.isEnabled()) {
          this.onboarding.dismiss();
          this.firstRunGuidedDraft = false;
        } else {
          this.onboarding.resetAndShow();
        }
        this.renderHudNow();
      },
      onDismissGuide: () => {
        if (this.replayPlayer !== null) return;
        this.onboarding.dismiss();
        this.firstRunGuidedDraft = false;
        this.renderHudNow();
      },
      onToggleDaily: () => this.toggleDailyMode(),
      onStartDaily: () => this.startDailyChallenge(),
      onToggleWeekly: () => this.toggleWeeklyMode(),
      onStartWeekly: () => this.startWeeklyChallenge(),
      onWatchWeeklyBest: (weekKey) => this.watchWeeklyBest(weekKey),
      onCopyWeeklyBestCode: (weekKey) => this.copyWeeklyBestShareCode(weekKey),
      onOpenCustomModal: () => this.openCustomModal(),
      onCloseCustomModal: () => this.closeCustomModal(),
      onCustomSelectMap: (mapId) => {
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          mapId,
        });
        this.customModalStatus = '';
        this.renderHudNow();
      },
      onCustomSelectDiff: (difficulty) => {
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          difficulty,
        });
        this.customModalStatus = '';
        this.renderHudNow();
      },
      onCustomToggleMutator: (mutatorId) => {
        if (!isValidWeeklyMutatorId(mutatorId)) return;
        const cur = this.customDraftConfig.mutators;
        const exists = cur.includes(mutatorId);
        let next: WeeklyMutatorId[];
        if (exists) {
          next = cur.filter((id) => id !== mutatorId);
        } else if (cur.length < MAX_CUSTOM_MUTATORS) {
          next = normalizeWeeklyMutators([...cur, mutatorId]);
        } else {
          this.audio.playInvalid();
          this.customModalStatus = `最多同时启用 ${MAX_CUSTOM_MUTATORS} 条特殊规则`;
          this.renderHudNow();
          return;
        }
        this.audio.playSwap();
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          mutators: next,
        });
        this.customModalStatus = '';
        this.renderHudNow();
      },
      onCustomRandomMutators: () => {
        this.audio.unlock();
        this.audio.playSwap();
        const pool = [...ALL_WEEKLY_MUTATOR_IDS];
        const curKey = this.customDraftConfig.mutators.join(',');
        let picked: WeeklyMutatorId[] = [];
        for (let attempt = 0; attempt < 6; attempt++) {
          const idxA = Math.floor(Math.random() * pool.length);
          let idxB = Math.floor(Math.random() * (pool.length - 1));
          if (idxB >= idxA) idxB += 1;
          picked = normalizeWeeklyMutators([pool[idxA]!, pool[idxB]!]);
          if (picked.join(',') !== curKey) break;
        }
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          mutators: picked,
        });
        const names = picked.map((id) => WEEKLY_MUTATOR_DEFS[id].name).join(' + ');
        this.customModalStatus = `🎲 已随机抽取双规：${names}`;
        this.renderHudNow();
      },
      onCustomClearMutators: () => {
        if (this.customDraftConfig.mutators.length === 0) return;
        this.audio.unlock();
        this.audio.playSwap();
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          mutators: [],
        });
        this.customModalStatus = '已清空特殊规则';
        this.renderHudNow();
      },
      onCustomSetSeed: (seed) => {
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          seed: sanitizeCustomSeed(seed, this.customDraftConfig.seed),
        });
        this.customModalStatus = '';
        this.renderHudNow();
      },
      onCustomRandomSeed: () => {
        this.audio.unlock();
        this.audio.playSwap();
        const nextSeed = sanitizeCustomSeed(
          ((Math.imul(this.customDraftConfig.seed, 1664525) + 1013904223 + (Date.now() & 0xffff)) >>> 0) %
            999_999_999,
        );
        this.customDraftConfig = normalizeCustomChallengeConfig({
          ...this.customDraftConfig,
          seed: nextSeed,
        });
        this.customModalStatus = `🎲 已生成新随机种子 #${nextSeed}`;
        this.renderHudNow();
      },
      onCustomCopyCode: () => this.copyCustomChallengeCode(),
      onCustomCopyLink: () => this.copyCustomChallengeShareLink(),
      onCustomApplyCode: (rawCode) => this.applyCustomChallengeCode(rawCode),
      onStartCustomChallenge: () => this.startCustomChallenge(),
      onExitCustomMode: () => this.exitCustomMode(),
      onOpenPuzzleModal: () => this.openPuzzleModal(),
      onClosePuzzleModal: () => this.closePuzzleModal(),
      onStartPuzzleTrial: (puzzleId) => this.startPuzzleTrial(puzzleId),
      onStartNextPuzzle: () => this.startNextPuzzleTrial(),
      onExitPuzzleMode: () => this.exitPuzzleMode(),
      onWatchPuzzleBest: (puzzleId) => this.watchPuzzleBest(puzzleId),
      onCopyPuzzleBestCode: (puzzleId) => this.copyPuzzleBestCode(puzzleId),
      onOpenMeta: (tab, codexSubTab) => {
        if (this.replayPlayer !== null) return;
        this.blurActiveElement();
        if (tab) this.metaTab = tab;
        if (codexSubTab) this.codexSubTab = codexSubTab;
        this.settingsModalOpen = false;
        this.customModalOpen = false;
        this.puzzleModalOpen = false;
        this.cheatsheetModalOpen = false;
        this.capturingKeyAction = null;
        this.metaModalOpen = true;
        this.todayDailyDate = getDailyChallengeDateKey();
        this.currentWeeklyKey = getWeeklyChallengeKey();
        this.renderHudNow();
      },
      onCloseMeta: () => this.closeMetaModal(),
      onSwitchMetaTab: (tab) => {
        this.metaTab = tab;
        this.metaUnlockNotice = '';
        this.replayActionNotice = '';
        this.replayVerifyResult = null;
        this.renderHudNow();
      },
      onSwitchCodexSubTab: (subTab) => {
        this.codexSubTab = subTab;
        this.renderHudNow();
      },
      onSwitchRuneFilter: (filter) => {
        this.runeFilter = filter;
        this.renderHudNow();
      },
      onSwitchAchievementFilter: (filter) => {
        this.achievementFilter = filter;
        this.renderHudNow();
      },
      onUnlockHero: (heroId) => {
        if (this.replayPlayer !== null) return;
        this.audio.unlock();
        const res = this.meta.unlockHeroWithShards(heroId);
        if (res.ok) {
          this.audio.playSwap();
          this.sessionNewUnlockIds.add(heroId);
          const cta =
            this.meta.getPendingSpotlightRunes().length > 0 ? '携新解锁重开一局' : '携新英雄重开一局';
          this.metaUnlockNotice = `✓ 已消耗 ${res.cost} 墨晶永久解锁英雄「${HERO_DEFS[heroId].name}」（剩余 ${res.remainingShards} 墨晶）！点击上方「${cta}」或重开即可在点将台看到它。`;
        } else {
          this.audio.playInvalid();
          this.metaUnlockNotice = res.reason ?? '暂时无法解锁该英雄';
        }
        this.renderHudNow();
      },
      onUnlockRune: (runeId) => {
        if (this.replayPlayer !== null) return;
        this.audio.unlock();
        const res = this.meta.unlockRuneWithShards(runeId);
        if (res.ok) {
          this.audio.playSwap();
          this.sessionNewUnlockIds.add(runeId);
          const cta =
            this.meta.getPendingSpotlightHeroes().length > 0 ? '携新解锁重开一局' : '携新符文重开一局';
          this.metaUnlockNotice = `✓ 已消耗 ${res.cost} 墨晶永久解锁符文「${RUNE_DEFS[runeId].name}」（剩余 ${res.remainingShards} 墨晶）！点击上方「${cta}」或重开即可在开局看到它并于首波三选一亮相。`;
        } else {
          this.audio.playInvalid();
          this.metaUnlockNotice = res.reason ?? '暂时无法解锁该符文';
        }
        this.renderHudNow();
      },
      onToggleUnlockAll: () => {
        if (this.replayPlayer !== null) return;
        const next = !this.meta.getData().unlockAllOverride;
        this.meta.setUnlockAllOverride(next);
        this.lockedDiffNotice = '';
        this.metaUnlockNotice = '';
        if (!isDifficultyUnlocked(this.meta.getData(), this.selectedDifficulty)) {
          this.selectedDifficulty = DEFAULT_DIFFICULTY_ID;
        }
        const snap = this.sim.getSnapshot();
        // If player hasn't picked a draft hero yet OR disabling override locked the active draft tier, immediately restart Draft
        if (
          !this.isCustomMode &&
          this.activePuzzleId === null &&
          this.runMode === 'standard' &&
          snap.phase === 'draft' &&
          snap.draft &&
          (snap.draft.picked.length === 0 || !isDifficultyUnlocked(this.meta.getData(), snap.difficulty))
        ) {
          this.clearSavedRunIfProgressed(snap);
          this.startFreshRun(this.sim.seed, 'standard');
        } else {
          this.renderHudNow();
        }
      },
      onApplyPoolRestart: () => {
        if (this.replayPlayer !== null) return;
        this.metaModalOpen = false;
        this.recordProgressBeforeAbandon();
        this.isCustomMode = false;
        this.activePuzzleId = null;
        this.runMode = 'standard';
        this.startFreshRun((this.sim.seed + 7919) >>> 0, 'standard');
      },
      onVerifyRecordedRun: (runId) => {
        const run = this.meta.getData().recentRuns.find((r) => r.id === runId);
        if (!run) return;
        const runBalanceVersion = resolveBalanceVersion(
          run.balanceVersion ?? run.replay.options?.balanceVersion,
        );
        const res = RunelineSim.verifyReplay(run.replay, run.stateHash, runBalanceVersion);
        const versionNotice = formatBalanceVersionNotice(runBalanceVersion);
        const pruned: Record<string, VerifiedRunBadge> = {};
        const validIds = new Set(this.meta.getData().recentRuns.map((r) => r.id));
        for (const [k, v] of Object.entries(this.verifiedRunStatuses)) {
          if (validIds.has(k)) pruned[k] = v;
        }
        const isVersionHashDivergence = Boolean(
          versionNotice &&
            !res.ok &&
            res.hashMatched === false &&
            res.totalWaves > 0 &&
            res.stateHash.length > 0,
        );
        pruned[runId] = isVersionHashDivergence
          ? {
              ok: false,
              warn: true,
              text: `⚠ ${versionNotice}`,
            }
          : versionNotice && res.ok
            ? {
                ok: true,
                text: `✓ 兼容一致 #${res.stateHash.slice(0, 8)} (v${runBalanceVersion})`,
              }
            : {
                ok: res.ok,
                text: res.ok
                  ? `✓ 一致 #${res.stateHash.slice(0, 8)}`
                  : `✗ ${res.error ?? '校验失败'}`,
              };
        this.verifiedRunStatuses = pruned;
        this.renderHudNow();
      },
      onWatchRecordedRun: (runId) => this.watchRecordedRun(runId),
      onCopyRecordedRunCode: (runId) => this.copyRecordedRunShareCode(runId),
      onVerifyReplayJson: (rawJson) => {
        this.replayActionNotice = '';
        this.replayVerifyResult = parseAndVerifyReplayJson(extractReplayShareInput(rawJson));
        this.renderHudNow();
      },
      onWatchReplayInput: (rawInput) => this.watchReplayInput(rawInput),
      onLoadCurrentShareCode: () => this.loadCurrentShareCode(),
      onCopyReplayInput: (rawText) => this.copyReplayInput(rawText),
      onExportReplayFile: (rawInput) => this.exportReplayFile(rawInput),
      onImportReplayFileContent: (content, fileName, fromPng) =>
        this.importReplayFileContent(content, fileName, fromPng),
      onWatchCurrentReplay: () => this.watchCurrentReplay(),
      onCopyCurrentReplay: () => this.copyCurrentReplay(),
      onCopyCurrentReplayLink: () => this.copyCurrentReplayShareLink(),
      onExportCurrentRunCard: () => this.exportCurrentRunCard(),
      onVerifyCurrentRun: () => {
        const hash = this.sim.getStateHash();
        const res = RunelineSim.verifyReplay(
          this.sim.exportReplay(),
          hash,
          this.sim.getBalanceVersion(),
        );
        this.endReplayStatus = res.ok
          ? `✓ 比特级重放一致 (#${res.stateHash.slice(0, 8)})`
          : `✗ 校验失败：${res.error ?? ''}`;
        this.renderHudNow();
      },
      onReplayTogglePause: () => this.toggleReplayPause(),
      onReplayCycleSpeed: () => this.cycleReplaySpeed(),
      onReplayNextWave: () => this.jumpReplayNextWave(),
      onReplayJumpProblemWave: () => this.jumpReplayProblemOrBossWave(),
      onReplayJumpToTick: (tick, wave) => this.jumpReplayToWaveTick(tick, wave),
      onReplayRestart: () => this.restartReplay(),
      onReplaySeekRatio: (ratio, preserveFocus) => this.seekReplayRatio(ratio, preserveFocus),
      onReplayCopyCode: () => this.copyActiveReplayShareCode(),
      onReplayCopyLink: () => this.copyActiveReplayShareLink(),
      onReplayToggleAnalytics: () => {
        if (!this.replayPlayer) return;
        this.replayAnalyticsOpen = !this.replayAnalyticsOpen;
        this.renderHudNow();
      },
      onReplayExportCard: () => this.exportReplayRunCard(),
      onReplayExit: () => this.exitReplayPlayback(),
      onEndJumpToWave: (tick, wave) => this.watchCurrentReplay(tick, wave),
      onEnterEndless: () => this.enterEndless(),
      onSelectMap: (mapId) => this.selectMap(mapId),
      onSelectDifficulty: (difficulty) => this.selectDifficulty(difficulty),
      onRestart: (newSeed) => this.restart(newSeed),
      onSlotButtonClick: (slotIndex) => this.handleSlotButtonClick(slotIndex),
      onSlotButtonHover: (slotIndex) => {
        if (this.hoveredSlot === slotIndex) return;
        this.hoveredSlot = slotIndex;
        this.syncSceneSelection();
        this.renderHudNow(true);
      },
      onPickDraftHero: (heroId) => this.pickDraftHero(heroId),
      onPickReward: (choiceIndex) => this.pickReward(choiceIndex),
      onRerollReward: () => this.rerollReward(),
      onSkipReward: () => this.skipReward(),
      onBenchClick: (benchIndex) => this.handleBenchClick(benchIndex),
      onMoveToBench: (slotIndex) => this.moveToBench(slotIndex),
      onResumeActiveRun: () => this.resumeActiveRun(),
      onDiscardActiveRun: () => this.discardActiveRun(),
      onContinueResumedWave: () => this.unpauseResumedWave(),
      onWelcomeStartGuided: () => this.dismissWelcome(true),
      onWelcomeStartFull: () => this.dismissWelcome(false),
      onExpandDraftSetup: () => {
        if (this.replayPlayer !== null) return;
        this.audio.unlock();
        this.audio.playSwap();
        this.firstRunGuidedDraft = false;
        this.renderHudNow();
      },
      onApplyLowQuality: () => {
        this.audio.unlock();
        this.audio.playSwap();
        this.settingsStore.setQuality('low');
        this.lowFpsMonitor.onQualityChanged('low');
        this.applySceneSettings();
        this.renderHudNow();
      },
      onDismissLowFpsSuggestion: () => {
        this.lowFpsMonitor.dismiss();
        this.syncLowFpsBanner();
      },
    });

    this.pwa = new PwaController(() => {
      if (!this.destroyed && this.settingsModalOpen) {
        this.renderHudNow();
      }
    });

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: canvasHost,
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
      backgroundColor: '#efe7d6',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [this.scene],
    });

    this.bgm = new ProceduralBgm(() => this.audio.getContext());
    this.audio.setOnContextReady(() => this.syncBgmState(undefined, true));
    this.applySettingsToRuntime();
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('pagehide', this.handlePageHide);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.applyInitialShareDeepLink();
    this.renderHudNow();
    const now = performance.now();
    this.lastFrameMs = now;
    this.fpsLastRenderMs = now;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private applyAudioSettings(): void {
    const s = this.settingsStore.get();
    this.audio.setVolume(s.sfxVolume / 100);
    this.audio.setMuted(s.muted);
    this.audio.setExternalActive(!s.bgmMuted && s.bgmVolume > 0);
    this.bgm.setVolume(s.bgmVolume / 100);
    this.bgm.setMuted(s.bgmMuted);
    this.syncBgmState(undefined, true);
  }

  private syncBgmState(snap?: SimSnapshot, force = false): void {
    if (this.destroyed || !this.bgm) return;
    const activeSnap =
      snap ??
      (this.replayPlayer !== null
        ? (this.lastReplaySnap ?? this.replayPlayer.getSim().getSnapshot())
        : (this.sim.getPhase() === 'wave'
            ? (this.lastWaveSnap ?? this.sim.getSnapshot())
            : (this.lastNonWaveSnap ?? this.sim.getSnapshot())));
    const hasBoss =
      activeSnap.phase === 'wave' &&
      (activeSnap.anyBossTelegraph ||
        (activeSnap.activeBoss !== undefined
          ? activeSnap.activeBoss !== null
          : activeSnap.enemies.some((e) => e.isBoss)));
    const mood = resolveBgmMood({
      phase: activeSnap.phase,
      hasBoss,
      hasBossTelegraph: activeSnap.anyBossTelegraph,
    });
    this.currentBgmMood = mood;
    const paused =
      this.isBench400 ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden');
    const ducked =
      this.settingsModalOpen ||
      this.cheatsheetModalOpen ||
      this.metaModalOpen ||
      this.customModalOpen ||
      this.puzzleModalOpen ||
      this.resumeWavePaused ||
      Boolean(this.replayPlayer?.getState().paused);
    const sig = `${mood}|${paused ? 1 : 0}|${ducked ? 1 : 0}|${activeSnap.anyBossTelegraph ? 1 : 0}`;
    if (!force && sig === this.lastBgmSyncSig) return;
    this.lastBgmSyncSig = sig;
    this.bgm.syncState({
      mood,
      paused,
      ducked,
      bossTelegraph: activeSnap.anyBossTelegraph,
    });
  }

  private applySceneSettings(): void {
    const s = this.settingsStore.get();
    this.scene.setRenderSettings(s.quality, s.screenShake);
    this.scene.setSlotHotkeyLabels(
      SLOT_KEY_ACTIONS.map((a) => formatKeyCodeLabel(s.keybindings[a])),
    );
    if (this.replayPlayer !== null) {
      this.replayPausedSynced = false;
    }
  }

  private syncLowFpsBanner(): void {
    const state = this.lowFpsMonitor.getState();
    const modalBlocking =
      this.metaModalOpen ||
      this.settingsModalOpen ||
      this.cheatsheetModalOpen ||
      this.customModalOpen ||
      this.puzzleModalOpen ||
      this.welcomeOpen ||
      this.replayPlayer !== null;
    this.hud.updateLowFpsSuggestion(state.suggestLowQuality && !modalBlocking, state.measuredFps);
  }

  private applyA11ySettings(): void {
    this.stageShellEl.classList.toggle('a11y-symbols', this.settingsStore.get().highContrastSymbols);
  }

  private applySettingsToRuntime(): void {
    this.applyAudioSettings();
    this.applySceneSettings();
    this.applyA11ySettings();
    this.hud.updateFps(this.lastMeasuredFps, this.lastMeasuredFrameMs, this.settingsStore.get().showFps);
    this.syncLowFpsBanner();
  }

  private applyInitialShareDeepLink(): void {
    if (this.isBench400 || typeof window === 'undefined') return;
    const target = parseShareDeepLink(window.location.search, window.location.hash);
    if (!target) return;

    const cleanedUrl = stripShareParamsFromUrl(window.location.href);
    if (cleanedUrl) {
      try {
        window.history.replaceState(null, '', cleanedUrl);
      } catch {
        // Ignore history restrictions in sandboxed iframes/file URLs
      }
    }

    if (target.kind === 'custom') {
      const res = decodeCustomChallengeCode(target.code);
      this.welcomeOpen = false;
      this.metaModalOpen = false;
      this.settingsModalOpen = false;
      this.cheatsheetModalOpen = false;
      this.puzzleModalOpen = false;
      this.customModalOpen = true;
      if (res.ok) {
        this.customDraftConfig = res.config;
        this.customModalStatus = `✓ 已从分享链接载入奇局 ${encodeCustomChallengeCode(res.config)}（${MAP_DEFS[res.config.mapId].name} · ${DIFFICULTY_DEFS[res.config.difficulty].tierLabel} · ${res.config.mutators.length} 条规则），点右上「▶ 启动自定奇局」即刻同题开打`;
      } else {
        this.customModalStatus = `✗ 分享链接中的奇局题面码无效：${res.error}`;
      }
      return;
    }

    const decoded = decodeReplayShareInput(target.code);
    this.welcomeOpen = false;
    if (!decoded.ok) {
      this.metaModalOpen = true;
      this.metaTab = 'replay';
      this.replayActionNotice = '';
      this.replayVerifyResult = {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        isStandardRules: false,
        error: `分享链接中的回放码无效：${decoded.error}`,
      };
      return;
    }
    const label = this.formatReplayLabel(decoded.bundle.replay, '分享链接回放');
    this.startReplayPlayback(
      decoded.bundle.replay,
      decoded.bundle.stateHash,
      label,
      resolveBalanceVersion(decoded.bundle.balanceVersion),
      undefined,
      undefined,
      undefined,
      true,
    );
    if (this.replayPlayer !== null) {
      this.replayTheaterNotice = '✓ 已从分享链接载入 60Hz 回放（退出可返回本地进度）';
      this.replayTheaterNoticeTimer = 5.0;
    }
  }

  private toggleSpeed(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
    this.renderHudNow();
  }

  private blurActiveElement(): void {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  private dismissWelcome(guidedDraft: boolean): void {
    if (this.replayPlayer !== null) return;
    this.blurActiveElement();
    this.audio.unlock();
    this.audio.playSwap();
    this.onboarding.markWelcomeSeen();
    this.welcomeOpen = false;
    this.firstRunGuidedDraft = guidedDraft;
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private closeSettingsModal(): void {
    this.blurActiveElement();
    this.settingsModalOpen = false;
    this.capturingKeyAction = null;
    this.settingsStatusMsg = '';
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private openCheatsheetModal(): void {
    if (this.cheatsheetModalOpen) {
      this.closeCheatsheetModal();
      return;
    }
    this.blurActiveElement();
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.capturingKeyAction = null;
    this.cheatsheetModalOpen = true;
    this.renderHudNow();
  }

  private closeCheatsheetModal(): void {
    this.blurActiveElement();
    this.cheatsheetModalOpen = false;
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private createRunSim(seed: number, mode: RunMode = this.runMode): RunelineSim {
    if (this.isBench400) {
      this.activeHeroPoolCount = ALL_HERO_IDS.length;
      this.activeRunePoolCount = ALL_RUNE_IDS.length;
      this.activeFeaturedRunes = [];
      return new RunelineSim(seed, {
        waveSet: 'stress_400',
        enableDraft: false,
        enableRewards: false,
        starterHeroes: [
          'jinge',
          'chizhu',
          'linyan',
          'bingzhang',
          'yanzhui',
          'xingren',
          'luodun',
          'moyu',
        ],
      });
    }
    if (this.activePuzzleId !== null) {
      const def = getPuzzleDef(this.activePuzzleId)!;
      this.activeHeroPoolCount = ALL_HERO_IDS.length;
      this.activeRunePoolCount = ALL_RUNE_IDS.length;
      this.activeFeaturedRunes = [];
      return new RunelineSim(def.seed, { puzzleId: def.id });
    }
    if (this.isCustomMode) {
      const cfg = normalizeCustomChallengeConfig(this.activeCustomConfig);
      this.activeHeroPoolCount = ALL_HERO_IDS.length;
      this.activeRunePoolCount = ALL_RUNE_IDS.length;
      this.activeFeaturedRunes = [];
      return new RunelineSim(cfg.seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: [...ALL_HERO_IDS],
        unlockedRunes: [...ALL_RUNE_IDS],
        ...(cfg.mapId !== DEFAULT_MAP_ID ? { mapId: cfg.mapId } : {}),
        ...(cfg.difficulty !== DEFAULT_DIFFICULTY_ID ? { difficulty: cfg.difficulty } : {}),
        ...(cfg.mutators.length > 0 ? { weeklyMutators: cfg.mutators } : {}),
      });
    }
    if (mode === 'daily') {
      const dailyCfg = getDailyChallengeConfig(this.activeRunDailyDate);
      this.activeHeroPoolCount = ALL_HERO_IDS.length;
      this.activeRunePoolCount = ALL_RUNE_IDS.length;
      this.activeFeaturedRunes = [];
      return new RunelineSim(seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: [...ALL_HERO_IDS],
        unlockedRunes: [...ALL_RUNE_IDS],
        ...(dailyCfg.mapId !== DEFAULT_MAP_ID ? { mapId: dailyCfg.mapId } : {}),
      });
    }
    if (mode === 'weekly') {
      const weeklyCfg = getWeeklyChallengeConfig(this.activeRunWeeklyKey);
      this.activeHeroPoolCount = ALL_HERO_IDS.length;
      this.activeRunePoolCount = ALL_RUNE_IDS.length;
      this.activeFeaturedRunes = [];
      return new RunelineSim(seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
        unlockedHeroes: [...ALL_HERO_IDS],
        unlockedRunes: [...ALL_RUNE_IDS],
        ...(weeklyCfg.mapId !== DEFAULT_MAP_ID ? { mapId: weeklyCfg.mapId } : {}),
        weeklyMutators: weeklyCfg.mutators,
      });
    }
    const unlockedHeroes = this.meta.getUnlockedHeroes();
    const unlockedRunes = this.meta.getUnlockedRunes();
    const featuredHeroes = this.meta.getPendingSpotlightHeroes();
    const featuredRunes = this.meta.getPendingSpotlightRunes().slice(0, 3);
    this.activeHeroPoolCount = unlockedHeroes.length;
    this.activeRunePoolCount = unlockedRunes.length;
    this.activeFeaturedRunes = featuredRunes;
    return new RunelineSim(seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      ...(this.selectedMapId !== DEFAULT_MAP_ID ? { mapId: this.selectedMapId } : {}),
      ...(this.selectedDifficulty !== DEFAULT_DIFFICULTY_ID
        ? { difficulty: this.selectedDifficulty }
        : {}),
      unlockedHeroes,
      unlockedRunes,
      ...(featuredHeroes.length > 0 ? { featuredHeroes } : {}),
      ...(featuredRunes.length > 0 ? { featuredRunes } : {}),
    });
  }

  private readonly handlePageHide = (): void => {
    this.persistActiveRunNow();
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.persistActiveRunNow();
    } else if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (this.audio.getContext() !== null) {
        this.audio.unlock();
      }
    }
    this.syncBgmState(undefined, true);
  };

  private clearSavedRunIfProgressed(snap?: SimSnapshot, commandCount?: number): void {
    // Pass isReplay: false so watching a replay never blocks saving/clearing the underlying standard run
    if (isOnboardingIsolated({ ...this.getModeIsolationState(), isReplay: false })) return;
    const curSnap = snap ?? this.sim.getSnapshot();
    if (curSnap.puzzleId !== undefined) return;
    const cmds = commandCount ?? this.sim.exportReplay().commands.length;
    if (shouldSaveActiveRun(curSnap, cmds)) {
      this.activeRunSave.clear();
      this.pendingActiveSave = null;
    }
  }

  private persistActiveRunNow(snap?: SimSnapshot): void {
    this.activeSaveWaveTimer = 0;
    // Early-exit before getSnapshot() so bench400/custom/puzzle tab-hides never clone a 400-enemy snapshot
    if (isOnboardingIsolated({ ...this.getModeIsolationState(), isReplay: false })) return;
    const curSnap = snap ?? this.sim.getSnapshot();
    if (curSnap.puzzleId !== undefined) return;
    const replay = this.sim.exportReplay();
    if (!shouldSaveActiveRun(curSnap, replay.commands.length)) {
      return;
    }
    const saved = this.activeRunSave.save({
      mode: this.runMode,
      ...(this.runMode === 'daily' ? { dailyDate: this.activeRunDailyDate } : {}),
      ...(this.runMode === 'weekly' ? { weeklyKey: this.activeRunWeeklyKey } : {}),
      snapshot: curSnap,
      stateHash: this.sim.getStateHash(),
      replay,
      balanceVersion: this.sim.getBalanceVersion(),
      ...(this.endlessContinuationBase ? { endlessContinuationBase: this.endlessContinuationBase } : {}),
    });
    if (saved) {
      this.pendingActiveSave = null;
      this.resumeNotice = '';
    }
  }

  private resumeActiveRun(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const record = this.pendingActiveSave;
    if (!record) return;

    const restored = this.activeRunSave.restore(record);
    if (!restored.ok) {
      this.activeRunSave.clear();
      this.pendingActiveSave = null;
      this.resumeNotice = `旧存档校验失败已自动清理（${restored.error}）`;
      this.audio.playInvalid();
      this.renderHudNow();
      return;
    }

    const snap = restored.sim.getSnapshot();
    this.sim = restored.sim;
    this.liveTimeline = collectTimelineFromReplay(
      restored.record.replay,
      restored.record.balanceVersion ?? restored.sim.getBalanceVersion(),
    ).collector;
    this.endModalTimeline = null;
    this.runMode = record.mode;
    this.todayDailyDate = getDailyChallengeDateKey();
    this.activeRunDailyDate = record.dailyDate ?? this.todayDailyDate;
    this.currentWeeklyKey = getWeeklyChallengeKey();
    this.activeRunWeeklyKey = record.weeklyKey ?? this.currentWeeklyKey;
    if (record.mode === 'standard') {
      this.selectedMapId = snap.mapId;
      if (isDifficultyUnlocked(this.meta.getData(), snap.difficulty)) {
        this.selectedDifficulty = snap.difficulty;
      }
    }
    const opt = record.replay.options;
    const isFairChallenge = record.mode === 'daily' || record.mode === 'weekly';
    this.activeHeroPoolCount = opt?.unlockedHeroes?.length ?? ALL_HERO_IDS.length;
    this.activeRunePoolCount = opt?.unlockedRunes?.length ?? ALL_RUNE_IDS.length;
    this.activeFeaturedRunes = isFairChallenge ? [] : (opt?.featuredRunes ? [...opt.featuredRunes] : []);
    this.endlessContinuationBase = record.endlessContinuationBase
      ? { ...record.endlessContinuationBase }
      : null;
    this.runRecorded = false;
    this.lastRunOutcome = null;
    this.endReplayStatus = '';
    this.replayVerifyResult = null;
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.cheatsheetModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.lastPuzzleOutcome = null;
    this.welcomeOpen = false;
    this.capturingKeyAction = null;
    this.pendingActiveSave = null;
    this.resumeNotice = '';
    this.lockedDiffNotice = '';
    this.metaUnlockNotice = '';
    this.liveUnlockToast = '';
    this.liveUnlockToastTimer = 0;
    this.announcedLiveMilestones = new Set(
      evaluateLiveMilestones(
        this.meta.getData(),
        snap,
        this.endlessContinuationBase?.perfectUlts ?? 0,
      ).map((m) => m.id),
    );
    this.selectedSlot = null;
    this.selectedBench = null;
    this.accumulator = 0;
    this.hudDirtyCounter = 0;
    this.ultPreviewDirtyCounter = 0;
    this.invalidateUltPreviewCache(true);
    this.pendingFullUltPreviewRefresh = false;
    this.activeSaveWaveTimer = 0;
    this.lastWaveSnap = snap.phase === 'wave' ? snap : null;
    this.forceWaveRefresh = false;
    this.resumeWavePaused = snap.phase === 'wave';
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.scene.setSelection(null, this.hoveredSlot);
    this.audio.playSwap();
    this.flushEventsAndRender(0);
  }

  private discardActiveRun(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.activeRunSave.clear();
    this.pendingActiveSave = null;
    this.resumeNotice = '';
    this.audio.playSwap();
    this.renderHudNow();
  }

  private unpauseResumedWave(): void {
    if (this.replayPlayer !== null || !this.resumeWavePaused) return;
    this.audio.unlock();
    this.resumeWavePaused = false;
    this.accumulator = 0;
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private getModeIsolationState() {
    return {
      isBench400: this.isBench400,
      isCustomMode: this.isCustomMode,
      activePuzzleId: this.activePuzzleId,
      isReplay: this.replayPlayer !== null,
    };
  }

  private recordProgressBeforeAbandon(): void {
    const snap = this.sim.getSnapshot();
    if (!canRecordAbandonedRun({ ...this.getModeIsolationState(), runRecorded: this.runRecorded }, snap)) {
      return;
    }
    if (snap.phase === 'victory' || snap.phase === 'defeat') {
      this.maybeRecordFinishedRun(snap);
      return;
    }
    const replay = this.sim.exportReplay();
    // If player is abandoning a real progressed run (not peeking on untouched Draft), clear its active save
    this.clearSavedRunIfProgressed(snap, replay.commands.length);
    // Preserve earned milestones (e.g. clearing Wave 5 boss or 10 perfect ults) if player restarts mid-run!
    if (snap.wave >= 2 || snap.stats.ultCasts > 0) {
      this.runRecorded = true;
      const outcome = this.meta.recordCompletedRun({
        mode: this.runMode,
        ...(this.runMode === 'daily' ? { dailyDate: this.activeRunDailyDate } : {}),
        ...(this.runMode === 'weekly' ? { weeklyKey: this.activeRunWeeklyKey } : {}),
        ...(this.endlessContinuationBase ? { continuationBase: this.endlessContinuationBase } : {}),
        snapshot: { ...snap, phase: 'defeat', baseHp: 0 },
        stateHash: this.sim.getStateHash(),
        replay,
      });
      this.recordSessionNewUnlocks(outcome);
    }
  }

  private recordSessionNewUnlocks(outcome: RecordRunOutcome): void {
    for (const id of outcome.newlyUnlockedHeroes) this.sessionNewUnlockIds.add(id);
    for (const id of outcome.newlyUnlockedRunes) this.sessionNewUnlockIds.add(id);
  }

  private toggleDailyMode(): void {
    if (this.replayPlayer !== null) return;
    if (this.runMode !== 'daily') {
      // Delegate directly so sandbox flags are never cleared before startDailyChallenge() calls recordProgressBeforeAbandon()
      this.startDailyChallenge();
      return;
    }
    this.audio.unlock();
    this.metaModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.welcomeOpen = false;
    this.recordProgressBeforeAbandon();
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.todayDailyDate = getDailyChallengeDateKey();
    this.runMode = 'standard';
    this.startFreshRun(DEFAULT_SEED, 'standard');
  }

  private startDailyChallenge(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.metaModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.welcomeOpen = false;
    this.recordProgressBeforeAbandon();
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.todayDailyDate = getDailyChallengeDateKey();
    this.activeRunDailyDate = this.todayDailyDate;
    this.runMode = 'daily';
    this.startFreshRun(getDailyChallengeSeed(this.activeRunDailyDate), 'daily');
  }

  private toggleWeeklyMode(): void {
    if (this.replayPlayer !== null) return;
    if (this.runMode !== 'weekly') {
      // Delegate directly so sandbox flags are never cleared before startWeeklyChallenge() calls recordProgressBeforeAbandon()
      this.startWeeklyChallenge();
      return;
    }
    this.audio.unlock();
    this.metaModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.welcomeOpen = false;
    this.recordProgressBeforeAbandon();
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.currentWeeklyKey = getWeeklyChallengeKey();
    this.runMode = 'standard';
    this.startFreshRun(DEFAULT_SEED, 'standard');
  }

  private startWeeklyChallenge(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.metaModalOpen = false;
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.welcomeOpen = false;
    this.recordProgressBeforeAbandon();
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.currentWeeklyKey = getWeeklyChallengeKey();
    this.activeRunWeeklyKey = this.currentWeeklyKey;
    this.runMode = 'weekly';
    this.startFreshRun(getWeeklyChallengeSeed(this.activeRunWeeklyKey), 'weekly');
  }

  private openCustomModal(): void {
    if (this.replayPlayer !== null) return;
    this.blurActiveElement();
    this.audio.unlock();
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.cheatsheetModalOpen = false;
    this.puzzleModalOpen = false;
    this.welcomeOpen = false;
    this.capturingKeyAction = null;
    this.customDraftConfig = this.isCustomMode
      ? normalizeCustomChallengeConfig(this.activeCustomConfig)
      : normalizeCustomChallengeConfig({
          seed: this.sim.seed,
          mapId: this.selectedMapId,
          difficulty: this.selectedDifficulty,
          mutators: this.customDraftConfig.mutators,
        });
    this.customModalStatus = '';
    this.customModalOpen = true;
    this.renderHudNow();
  }

  private closeCustomModal(): void {
    this.blurActiveElement();
    this.customModalOpen = false;
    this.customModalStatus = '';
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private copyCustomChallengeCode(): void {
    const cfg = this.customModalOpen ? this.customDraftConfig : this.activeCustomConfig;
    const code = encodeCustomChallengeCode(cfg);
    this.copyTextToClipboard(
      code,
      () => {
        this.audio.playSwap();
        if (this.customModalOpen) {
          this.customModalStatus = `✓ 已复制奇局题面码 ${code}，发给好友在「⚙ 奇局」粘贴即可同题开打`;
        } else {
          this.resumeNotice = `✓ 已复制奇局题面码 ${code}`;
        }
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        if (this.customModalOpen) {
          this.customModalStatus = `剪贴板受限，请直接抄录上方题面码：${code}`;
        }
        this.renderHudNow();
      },
    );
  }

  private copyCustomChallengeShareLink(): void {
    const fromModal = this.customModalOpen;
    const cfg = fromModal ? this.customDraftConfig : this.activeCustomConfig;
    const code = encodeCustomChallengeCode(cfg);
    const built = buildCustomShareUrl(window.location.href, code);
    if (!built.ok) {
      this.audio.playInvalid();
      if (fromModal) {
        this.customModalStatus = `✗ ${built.reason}（题面码：${code}）`;
      }
      this.renderHudNow();
      return;
    }
    this.copyTextToClipboard(
      built.url,
      () => {
        this.audio.playSwap();
        if (fromModal) {
          if (this.customModalOpen) {
            this.customModalStatus = `✓ 已复制奇局直达链接（${code}），好友点开即可直接载入同题开打`;
          }
        } else {
          this.resumeNotice = `✓ 已复制奇局分享链接（${code}）`;
        }
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        if (fromModal && this.customModalOpen) {
          this.customModalStatus = `剪贴板受限，请直接复制上方题面码：${code}`;
        }
        this.renderHudNow();
      },
    );
  }

  private applyCustomChallengeCode(rawCode: string): void {
    const res = decodeCustomChallengeCode(extractCustomCodeInput(rawCode));
    if (!res.ok) {
      this.audio.playInvalid();
      this.customModalStatus = `✗ 解析失败：${res.error}`;
      this.renderHudNow();
      return;
    }
    this.audio.playSwap();
    this.customDraftConfig = res.config;
    this.customModalStatus = `✓ 已载入奇局 ${encodeCustomChallengeCode(res.config)}（${MAP_DEFS[res.config.mapId].name} · ${DIFFICULTY_DEFS[res.config.difficulty].tierLabel} · ${res.config.mutators.length} 条规则）`;
    this.renderHudNow();
  }

  private startCustomChallenge(): void {
    if (this.replayPlayer !== null) return;
    this.blurActiveElement();
    this.audio.unlock();
    this.recordProgressBeforeAbandon();
    this.activeCustomConfig = normalizeCustomChallengeConfig(this.customDraftConfig);
    this.isCustomMode = true;
    this.activePuzzleId = null;
    this.runMode = 'standard';
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.cheatsheetModalOpen = false;
    this.welcomeOpen = false;
    this.customModalStatus = '';
    this.audio.playSwap();
    this.startFreshRun(this.activeCustomConfig.seed, 'standard');
  }

  private exitCustomMode(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.runMode = 'standard';
    this.customModalOpen = false;
    this.puzzleModalOpen = false;
    this.audio.playSwap();
    this.startFreshRun(DEFAULT_SEED, 'standard');
  }

  private openPuzzleModal(): void {
    if (this.replayPlayer !== null) return;
    this.blurActiveElement();
    this.audio.unlock();
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.cheatsheetModalOpen = false;
    this.customModalOpen = false;
    this.welcomeOpen = false;
    this.capturingKeyAction = null;
    this.puzzleModalStatus = '';
    this.puzzleModalOpen = true;
    this.renderHudNow();
  }

  private closePuzzleModal(): void {
    this.blurActiveElement();
    this.puzzleModalOpen = false;
    this.puzzleModalStatus = '';
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private startPuzzleTrial(puzzleId: PuzzleTrialId): void {
    if (this.replayPlayer !== null) return;
    if (!isValidPuzzleId(puzzleId)) return;
    const def = getPuzzleDef(puzzleId)!;
    this.blurActiveElement();
    this.audio.unlock();
    this.recordProgressBeforeAbandon();
    this.isCustomMode = false;
    this.activePuzzleId = def.id;
    this.runMode = 'standard';
    this.puzzleModalOpen = false;
    this.customModalOpen = false;
    this.metaModalOpen = false;
    this.settingsModalOpen = false;
    this.cheatsheetModalOpen = false;
    this.welcomeOpen = false;
    this.audio.playSwap();
    this.startFreshRun(def.seed, 'standard');
  }

  private startNextPuzzleTrial(): void {
    if (this.replayPlayer !== null) return;
    if (this.activePuzzleId === null) {
      this.openPuzzleModal();
      return;
    }
    const idx = ALL_PUZZLE_IDS.indexOf(this.activePuzzleId);
    const nextId = idx >= 0 && idx + 1 < ALL_PUZZLE_IDS.length ? ALL_PUZZLE_IDS[idx + 1]! : null;
    if (nextId) {
      this.startPuzzleTrial(nextId);
    } else {
      this.openPuzzleModal();
    }
  }

  private exitPuzzleMode(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.activePuzzleId = null;
    this.isCustomMode = false;
    this.puzzleModalOpen = false;
    this.puzzleModalStatus = '';
    this.runMode = 'standard';
    this.audio.playSwap();
    this.startFreshRun(DEFAULT_SEED, 'standard');
  }

  private watchPuzzleBest(puzzleId: PuzzleTrialId): void {
    if (this.replayPlayer !== null || !isValidPuzzleId(puzzleId)) return;
    const records = this.meta.getData().puzzleRecords;
    if (!records || !Object.prototype.hasOwnProperty.call(records, puzzleId)) return;
    const rec = records[puzzleId];
    if (!rec) return;
    const label = this.formatReplayLabel(rec.replay, '最佳破阵');
    this.startReplayPlayback(
      rec.replay,
      rec.stateHash,
      label,
      resolveBalanceVersion(rec.balanceVersion ?? rec.replay.options?.balanceVersion),
    );
  }

  private copyPuzzleBestCode(puzzleId: PuzzleTrialId): void {
    if (!isValidPuzzleId(puzzleId)) return;
    const records = this.meta.getData().puzzleRecords;
    if (!records || !Object.prototype.hasOwnProperty.call(records, puzzleId)) return;
    const rec = records[puzzleId];
    const def = getPuzzleDef(puzzleId);
    if (!rec || !def) return;
    const encoded = this.tryEncodeShareCode(
      rec.replay,
      rec.stateHash,
      resolveBalanceVersion(rec.balanceVersion ?? rec.replay.options?.balanceVersion),
    );
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.puzzleModalStatus = `✗ 无法生成 #${def.index} 分享码：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    this.copyTextToClipboard(
      encoded.code,
      () => {
        this.audio.playSwap();
        this.puzzleModalStatus = `✓ 已复制残局 #${def.index}「${def.title}」最佳破阵分享码（${encoded.code.length} 字 RL2），可在「战绩 → 回放与分享」直接粘贴复播`;
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        this.puzzleModalStatus = `剪贴板受限，请通过结算页「复制分享码」导出（${encoded.code.length} 字）`;
        this.renderHudNow();
      },
    );
  }

  private watchWeeklyBest(weekKey: string): void {
    if (this.replayPlayer !== null) return;
    if (!WEEK_KEY_PATTERN.test(weekKey)) return;
    const weeklyRecords = this.meta.getData().weeklyRecords;
    if (!weeklyRecords || !Object.prototype.hasOwnProperty.call(weeklyRecords, weekKey)) return;
    const rec = weeklyRecords[weekKey];
    if (!rec) return;
    const label = this.formatReplayLabel(rec.replay, '周赛最佳', undefined, rec.weekKey);
    this.startReplayPlayback(
      rec.replay,
      rec.stateHash,
      label,
      resolveBalanceVersion(rec.balanceVersion ?? rec.replay.options?.balanceVersion),
    );
  }

  private copyWeeklyBestShareCode(weekKey: string): void {
    if (this.replayPlayer !== null) return;
    if (!WEEK_KEY_PATTERN.test(weekKey)) return;
    const weeklyRecords = this.meta.getData().weeklyRecords;
    if (!weeklyRecords || !Object.prototype.hasOwnProperty.call(weeklyRecords, weekKey)) return;
    const rec = weeklyRecords[weekKey];
    if (!rec) return;
    const encoded = this.tryEncodeShareCode(
      rec.replay,
      rec.stateHash,
      resolveBalanceVersion(rec.balanceVersion ?? rec.replay.options?.balanceVersion),
    );
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayActionNotice = `✗ 无法生成周赛分享码：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    const code = encoded.code;
    this.copyTextToClipboard(
      code,
      () => {
        this.audio.playSwap();
        this.replayActionNotice = `✓ 已复制周赛 ${rec.weekKey} 最佳成绩分享码（${code.length} 字 · RL2 · 已过回放复核）`;
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        this.replayActionNotice = '剪贴板受限，可观看周赛回放或在「回放与分享」导出 .runeline 文件';
        this.renderHudNow();
      },
    );
  }

  private copyTextToClipboard(text: string, onOk: () => void, onFail: () => void): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          if (this.destroyed) return;
          onOk();
        })
        .catch(() => {
          if (this.destroyed) return;
          onFail();
        });
    } else {
      onFail();
    }
  }

  private formatReplayLabel(
    replay: SimReplay,
    prefix = '',
    dailyDate?: string,
    weeklyKey?: string,
  ): string {
    if (replay.options?.puzzleId && isValidPuzzleId(replay.options.puzzleId)) {
      const pDef = getPuzzleDef(replay.options.puzzleId)!;
      const mapName = MAP_DEFS[pDef.mapId]?.name ?? pDef.mapId;
      const diffLabel = DIFFICULTY_DEFS[pDef.difficulty]?.tierLabel ?? pDef.difficulty;
      return [
        prefix ? `${prefix}·残局 #${pDef.index}「${pDef.title}」` : `残局 #${pDef.index}「${pDef.title}」`,
        mapName,
        diffLabel,
      ].join(' · ');
    }
    const mapId = replay.options?.mapId ?? DEFAULT_MAP_ID;
    const diffId = replay.options?.difficulty ?? DEFAULT_DIFFICULTY_ID;
    const mapName = MAP_DEFS[mapId]?.name ?? mapId;
    const diffLabel = DIFFICULTY_DEFS[diffId]?.tierLabel ?? diffId;
    const inferred = classifyReplayRulesMode(replay, dailyDate, weeklyKey);
    const head = weeklyKey
      ? `周赛 ${weeklyKey.slice(5)}`
      : dailyDate
        ? `每日 ${dailyDate.slice(5)}`
        : inferred === 'weekly'
          ? `${prefix || '分享'}·周赛`
          : inferred === 'custom'
            ? `${prefix || '分享'}·奇局`
            : prefix;
    return [head, mapName, diffLabel, `#${replay.seed}`].filter(Boolean).join(' · ');
  }

  private tryEncodeShareCode(
    replay: SimReplay,
    stateHash: string,
    balanceVersion?: number,
  ): { ok: true; code: string } | { ok: false; error: string } {
    try {
      return { ok: true, code: encodeReplayShareCode(replay, stateHash, balanceVersion) };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '回放数据超出编码范围',
      };
    }
  }

  private copyCurrentReplay(): void {
    const activeSim = this.sim;
    const encoded = this.tryEncodeShareCode(activeSim.exportReplay(), activeSim.getStateHash());
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.endReplayStatus = `✗ 无法生成分享码：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    const code = encoded.code;
    this.copyTextToClipboard(
      code,
      () => {
        if (this.sim !== activeSim) return;
        this.endReplayStatus = `✓ 已复制紧凑分享码（${code.length} 字 · RL2），好友粘贴即可 60Hz 原帧观战`;
        this.renderHudNow();
      },
      () => {
        if (this.sim !== activeSim) return;
        this.endReplayStatus = '剪贴板受限，请在「山径纪略 → 回放与分享」生成并复制';
        this.renderHudNow();
      },
    );
  }

  private copyCurrentReplayShareLink(): void {
    const activeSim = this.sim;
    const encoded = this.tryEncodeShareCode(activeSim.exportReplay(), activeSim.getStateHash());
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.endReplayStatus = `✗ 无法生成分享链接：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    const built = buildReplayShareUrl(window.location.href, encoded.code);
    if (!built.ok) {
      this.audio.playInvalid();
      this.endReplayStatus = `✗ ${built.reason}`;
      this.renderHudNow();
      return;
    }
    this.copyTextToClipboard(
      built.url,
      () => {
        if (this.sim !== activeSim) return;
        this.audio.playSwap();
        this.endReplayStatus = `✓ 已复制直达回放链接（${built.url.length} 字），好友点开即自动播放 60Hz 回放`;
        this.renderHudNow();
      },
      () => {
        if (this.sim !== activeSim) return;
        this.endReplayStatus = '剪贴板受限，请点击「复制分享码」或在战绩页导出 .runeline';
        this.renderHudNow();
      },
    );
  }

  private loadCurrentShareCode(): string {
    const encoded = this.tryEncodeShareCode(this.sim.exportReplay(), this.sim.getStateHash());
    this.replayVerifyResult = null;
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayActionNotice = `✗ 无法生成分享码：${encoded.error}`;
      this.renderHudNow();
      return '';
    }
    const code = encoded.code;
    this.replayActionNotice = `✓ 已生成当前局紧凑分享码（${code.length} 字 · RL2），点「一键复制」或「导出 .runeline」即可分享`;
    this.renderHudNow();
    return code;
  }

  private copyReplayInput(rawText: string): void {
    const trimmed = rawText.trim();
    if (!trimmed) {
      this.audio.playInvalid();
      this.replayActionNotice = '文本框为空，请先点击「生成当前局分享码」或粘贴回放内容';
      this.renderHudNow();
      return;
    }
    this.copyTextToClipboard(
      trimmed,
      () => {
        this.audio.playSwap();
        this.replayActionNotice = `✓ 已复制到剪贴板（${trimmed.length} 字）`;
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        this.replayActionNotice = '剪贴板受限，请手动全选文本框内容复制（或导出 .runeline 文件）';
        this.renderHudNow();
      },
    );
  }

  private exportReplayFile(rawInput: string): void {
    let code: string;
    let seed: number;
    const trimmed = extractReplayShareInput(rawInput);
    if (trimmed) {
      const decoded = decodeReplayShareInput(trimmed);
      if (!decoded.ok) {
        this.audio.playInvalid();
        this.replayActionNotice = `✗ 无法导出：${decoded.error}`;
        this.renderHudNow();
        return;
      }
      const encoded = this.tryEncodeShareCode(
        decoded.bundle.replay,
        decoded.bundle.stateHash,
        resolveBalanceVersion(decoded.bundle.balanceVersion),
      );
      if (!encoded.ok) {
        this.audio.playInvalid();
        this.replayActionNotice = `✗ 无法导出：${encoded.error}`;
        this.renderHudNow();
        return;
      }
      code = encoded.code;
      seed = decoded.bundle.replay.seed;
    } else {
      const rep = this.sim.exportReplay();
      const encoded = this.tryEncodeShareCode(rep, this.sim.getStateHash());
      if (!encoded.ok) {
        this.audio.playInvalid();
        this.replayActionNotice = `✗ 无法导出：${encoded.error}`;
        this.renderHudNow();
        return;
      }
      code = encoded.code;
      seed = rep.seed;
    }
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
      return;
    }
    const blob = new Blob([`${code}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `runeline-replay-${seed}.runeline`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.audio.playSwap();
    this.replayActionNotice = `✓ 已导出回放文件 runeline-replay-${seed}.runeline（${code.length} 字）`;
    this.renderHudNow();
  }

  private triggerBlobDownload(blob: Blob, fileName: string): void {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private exportSaveBackup(): void {
    if (typeof Blob === 'undefined') return;
    const json = exportSaveBackupJson(this.meta.getData(), this.settingsStore.get());
    const dateStamp = getDailyChallengeDateKey();
    const fileName = `runeline-save-${dateStamp}.json`;
    this.triggerBlobDownload(new Blob([`${json}\n`], { type: 'application/json;charset=utf-8' }), fileName);
    this.audio.playSwap();
    this.settingsStatusMsg = `✓ 已导出全量存档备份 ${fileName}（含 8 位校验和）`;
    this.renderHudNow();
  }

  private importSaveBackup(rawJson: string, fileName: string): void {
    if (this.replayPlayer !== null) {
      this.audio.playInvalid();
      this.settingsStatusMsg = '请先退出回放观战后再导入存档备份';
      this.renderHudNow();
      return;
    }
    if (!rawJson.trim()) {
      this.audio.playInvalid();
      this.settingsStatusMsg = `✗ 导入已拦截，原存档完好无损：文件「${fileName}」为空、无法读取或超过 1.5MB 上限`;
      this.renderHudNow();
      return;
    }
    const res = importSaveBackupAtomic(rawJson, this.meta, this.settingsStore);
    if (!res.ok) {
      this.audio.playInvalid();
      this.settingsStatusMsg = `✗ 导入已拦截，原存档完好无损：${res.error}`;
      this.renderHudNow();
      return;
    }
    this.verifiedRunStatuses = {};
    this.metaUnlockNotice = '';
    this.lockedDiffNotice = '';
    this.lastPuzzleOutcome = null;
    this.puzzleModalStatus = '';
    this.activeRunSave.clear();
    this.pendingActiveSave = null;
    this.announcedLiveMilestones.clear();
    this.sessionNewUnlockIds.clear();
    this.capturingKeyAction = null;
    if (!isDifficultyUnlocked(this.meta.getData(), this.selectedDifficulty)) {
      this.selectedDifficulty = DEFAULT_DIFFICULTY_ID;
    }
    this.applySettingsToRuntime();
    this.lowFpsMonitor.onQualityChanged(this.settingsStore.get().quality);
    this.audio.unlock();
    this.audio.playSwap();
    this.settingsStatusMsg = `✓ 校验通过，已恢复存档（${formatSaveBackupSummary(res.backup)}）`;
    // Always reset into a clean standard run aligned with the restored save so no stale live run,
    // endlessContinuationBase, locked difficulty, end-screen outcome, or welcome overlay leaks across profiles
    this.isCustomMode = false;
    this.activePuzzleId = null;
    this.runMode = 'standard';
    this.welcomeOpen = false;
    this.firstRunGuidedDraft = false;
    this.startFreshRun(DEFAULT_SEED, 'standard');
  }

  private exportCurrentRunCard(): void {
    const activeSim = this.sim;
    const snap = activeSim.getSnapshot();
    const rep = activeSim.exportReplay();
    const hash = activeSim.getStateHash();
    const encoded = this.tryEncodeShareCode(rep, hash);
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.endReplayStatus = `✗ 无法生成战绩图：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    this.endReplayStatus = '正在绘制宣纸水墨战绩图 PNG…';
    this.renderHudNow();
    void renderRunCardPng({
      snapshot: snap,
      mode: snap.puzzleId ? 'puzzle' : this.isCustomMode ? 'custom' : this.runMode,
      ...(!snap.puzzleId && this.isCustomMode
        ? { customCode: encodeCustomChallengeCode(this.activeCustomConfig) }
        : {}),
      ...(!snap.puzzleId && !this.isCustomMode && this.runMode === 'daily'
        ? { dailyDate: this.activeRunDailyDate }
        : {}),
      ...(!snap.puzzleId && !this.isCustomMode && this.runMode === 'weekly'
        ? { weeklyKey: this.activeRunWeeklyKey }
        : {}),
      stateHash: hash,
      shareCode: encoded.code,
    })
      .then((out) => {
        if (this.destroyed || this.sim !== activeSim) return;
        const modeSlug = snap.puzzleId
          ? `puzzle-${snap.puzzleId}`
          : this.isCustomMode
            ? 'custom'
            : this.runMode;
        const fileName = `runeline-card-${modeSlug}-w${snap.wave}-${hash.slice(0, 6)}.png`;
        this.triggerBlobDownload(out.blob, fileName);
        this.audio.playSwap();
        this.endReplayStatus = `✓ 已导出宣纸战绩图 ${fileName}（内嵌 ${out.shareCode.length} 字可用 RL2 分享码，可直接导入本图观战）`;
        this.renderHudNow();
      })
      .catch((err) => {
        if (this.destroyed || this.sim !== activeSim) return;
        this.audio.playInvalid();
        this.endReplayStatus = `✗ 导出战绩图失败：${err instanceof Error ? err.message : '未知错误'}`;
        this.renderHudNow();
      });
  }

  private exportReplayRunCard(): void {
    if (!this.replayPlayer) return;
    const activePlayer = this.replayPlayer;
    const rep = activePlayer.getReplay();
    const st = activePlayer.getState();
    const hash =
      st.expectedHash ??
      st.finalHash ??
      RunelineSim.verifyReplay(rep, undefined, st.balanceVersion).stateHash;
    const encoded = this.tryEncodeShareCode(rep, hash, st.balanceVersion);
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayTheaterNotice = `✗ 导出战绩图失败：${encoded.error}`;
      this.replayTheaterNoticeTimer = 3.5;
      this.renderHudNow();
      return;
    }
    const snap = this.lastReplaySnap ?? activePlayer.getSim().getSnapshot();
    const inferredMode = classifyReplayRulesMode(rep);
    void renderRunCardPng({
      snapshot: snap,
      mode: inferredMode,
      stateHash: hash,
      shareCode: encoded.code,
    })
      .then((out) => {
        if (this.destroyed || this.replayPlayer !== activePlayer) return;
        const fileName = `runeline-card-replay-w${snap.wave}-${hash.slice(0, 6)}.png`;
        this.triggerBlobDownload(out.blob, fileName);
        this.audio.playSwap();
        this.replayTheaterNotice = `✓ 已导出战绩图 PNG（含 ${out.shareCode.length} 字 RL2 码）`;
        this.replayTheaterNoticeTimer = 4.0;
        this.renderHudNow();
      })
      .catch((err) => {
        if (this.destroyed || this.replayPlayer !== activePlayer) return;
        this.audio.playInvalid();
        this.replayTheaterNotice = `✗ 导出战绩图失败：${err instanceof Error ? err.message : '未知错误'}`;
        this.replayTheaterNoticeTimer = 3.5;
        this.renderHudNow();
      });
  }

  private importReplayFileContent(
    content: string,
    fileName: string,
    fromPng = false,
  ): string | null {
    const trimmed = extractReplayShareInput(content);
    if (!trimmed) {
      this.audio.playInvalid();
      this.replayActionNotice = fromPng
        ? `✗ 导入失败：图片「${fileName}」不含《符阵一线》内嵌分享码（或已被转存压缩丢失元数据 / 超过 4MB）`
        : `✗ 导入失败：文件「${fileName}」为空、无法读取或超出 512KB 体积上限`;
      this.renderHudNow();
      return null;
    }
    const decoded = decodeReplayShareInput(trimmed);
    if (!decoded.ok) {
      this.audio.playInvalid();
      this.replayVerifyResult = null;
      this.replayActionNotice = `✗ 导入「${fileName}」失败：${decoded.error}`;
      this.renderHudNow();
      return null;
    }
    const replayBalanceVersion = resolveBalanceVersion(decoded.bundle.balanceVersion);
    const encoded = this.tryEncodeShareCode(
      decoded.bundle.replay,
      decoded.bundle.stateHash,
      replayBalanceVersion,
    );
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayActionNotice = `✗ 导入「${fileName}」失败：${encoded.error}`;
      this.renderHudNow();
      return null;
    }
    const compactCode = encoded.code;
    this.audio.playSwap();
    const rawVerify = RunelineSim.verifyReplay(
      decoded.bundle.replay,
      decoded.bundle.stateHash,
      replayBalanceVersion,
    );
    const versionNotice = formatBalanceVersionNotice(replayBalanceVersion);
    this.replayVerifyResult = {
      ...rawVerify,
      balanceVersion: replayBalanceVersion,
      balanceMismatch: versionNotice !== null,
      ...(versionNotice ? { balanceNotice: versionNotice } : {}),
    };
    const versionSuffix = formatImportedReplayVersionSuffix(replayBalanceVersion, rawVerify);
    this.replayActionNotice = fromPng
      ? `✓ 已从战绩图 PNG「${fileName}」提取完整分享码（${compactCode.length} 字 · ${decoded.bundle.replay.commands.length} 次操作），点击「▶ 立即观看回放」即可观战${versionSuffix}`
      : `✓ 已导入「${fileName}」（${compactCode.length} 字 · ${decoded.bundle.replay.commands.length} 次操作），点击「▶ 立即观看回放」即可观战${versionSuffix}`;
    this.renderHudNow();
    return compactCode;
  }

  private copyRecordedRunShareCode(runId: string): void {
    const run = this.meta.getData().recentRuns.find((r) => r.id === runId);
    if (!run) return;
    const encoded = this.tryEncodeShareCode(
      run.replay,
      run.stateHash,
      resolveBalanceVersion(run.balanceVersion ?? run.replay.options?.balanceVersion),
    );
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayActionNotice = `✗ 无法生成该局分享码：${encoded.error}`;
      this.renderHudNow();
      return;
    }
    const code = encoded.code;
    this.copyTextToClipboard(
      code,
      () => {
        this.audio.playSwap();
        this.replayActionNotice = `✓ 已复制战绩分享码（种子 #${run.seed} · ${code.length} 字 · RL2），好友在「回放与分享」粘贴即可观战`;
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        this.replayActionNotice = '剪贴板受限，可切至「回放与分享」生成或导出 .runeline 文件';
        this.renderHudNow();
      },
    );
  }

  private copyActiveReplayShareCode(): void {
    if (!this.replayPlayer) return;
    const st = this.replayPlayer.getState();
    const hash = st.expectedHash ?? st.finalHash ?? this.replayPlayer.getSim().getStateHash();
    const encoded = this.tryEncodeShareCode(this.replayPlayer.getReplay(), hash, st.balanceVersion);
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayTheaterNotice = `✗ 编码失败：${encoded.error}`;
      this.replayTheaterNoticeTimer = 3.5;
      this.renderHudNow();
      return;
    }
    const code = encoded.code;
    this.copyTextToClipboard(
      code,
      () => {
        this.audio.playSwap();
        this.replayTheaterNotice = `✓ 已复制分享码 (${code.length}字)`;
        this.replayTheaterNoticeTimer = 3.5;
        this.renderHudNow();
      },
      () => {
        this.audio.playInvalid();
        this.replayTheaterNotice = '剪贴板受限，请在「回放与分享」导出';
        this.replayTheaterNoticeTimer = 3.5;
        this.renderHudNow();
      },
    );
  }

  private copyActiveReplayShareLink(): void {
    const activePlayer = this.replayPlayer;
    if (!activePlayer) return;
    const st = activePlayer.getState();
    const hash = st.expectedHash ?? st.finalHash ?? activePlayer.getSim().getStateHash();
    const encoded = this.tryEncodeShareCode(activePlayer.getReplay(), hash, st.balanceVersion);
    if (!encoded.ok) {
      this.audio.playInvalid();
      this.replayTheaterNotice = `✗ 编码失败：${encoded.error}`;
      this.replayTheaterNoticeTimer = 3.5;
      this.renderHudNow();
      return;
    }
    const built = buildReplayShareUrl(window.location.href, encoded.code);
    if (!built.ok) {
      this.audio.playInvalid();
      this.replayTheaterNotice = `✗ ${built.reason}`;
      this.replayTheaterNoticeTimer = 3.5;
      this.renderHudNow();
      return;
    }
    this.copyTextToClipboard(
      built.url,
      () => {
        if (this.replayPlayer !== activePlayer) return;
        this.audio.playSwap();
        this.replayTheaterNotice = `✓ 已复制直达回放链接 (${built.url.length}字)`;
        this.replayTheaterNoticeTimer = 3.5;
        this.renderHudNow();
      },
      () => {
        if (this.replayPlayer !== activePlayer) return;
        this.audio.playInvalid();
        this.replayTheaterNotice = '剪贴板受限，请点「📋 分享码」或导出 .runeline';
        this.replayTheaterNoticeTimer = 3.5;
        this.renderHudNow();
      },
    );
  }

  private watchCurrentReplay(initialSeekTick?: number, initialWaveNumber?: number): void {
    const rep = this.sim.exportReplay();
    const hash = this.sim.getStateHash();
    const label = this.formatReplayLabel(
      rep,
      '本局回放',
      this.runMode === 'daily' ? this.activeRunDailyDate : undefined,
      this.runMode === 'weekly' ? this.activeRunWeeklyKey : undefined,
    );
    const snap = this.sim.getSnapshot();
    const precomputed =
      this.endModalTimeline && this.endModalTimeline.totalTicks === rep.totalTicks
        ? this.endModalTimeline
        : this.liveTimeline.build(rep.totalTicks, snap.baseHp, snap.phase);
    this.startReplayPlayback(
      rep,
      hash,
      label,
      this.sim.getBalanceVersion(),
      initialSeekTick,
      initialWaveNumber,
      precomputed,
    );
  }

  private watchRecordedRun(runId: string): void {
    const run = this.meta.getData().recentRuns.find((r) => r.id === runId);
    if (!run) return;
    const label = this.formatReplayLabel(
      run.replay,
      run.victory ? '通关战绩' : '历史战绩',
      run.mode === 'daily' ? run.dailyDate : undefined,
      run.mode === 'weekly' ? run.weeklyKey : undefined,
    );
    this.startReplayPlayback(
      run.replay,
      run.stateHash,
      label,
      resolveBalanceVersion(run.balanceVersion ?? run.replay.options?.balanceVersion),
    );
  }

  private watchReplayInput(rawInput: string): void {
    const decoded = decodeReplayShareInput(extractReplayShareInput(rawInput));
    if (!decoded.ok) {
      this.audio.playInvalid();
      this.replayActionNotice = '';
      this.replayVerifyResult = {
        ok: false,
        stateHash: '',
        phase: 'prep',
        wave: 0,
        totalWaves: 0,
        baseHp: 0,
        victory: false,
        hashMatched: false,
        isStandardRules: false,
        error: decoded.error,
      };
      this.renderHudNow();
      return;
    }
    const label = this.formatReplayLabel(decoded.bundle.replay, '分享回放');
    this.startReplayPlayback(
      decoded.bundle.replay,
      decoded.bundle.stateHash,
      label,
      resolveBalanceVersion(decoded.bundle.balanceVersion),
    );
  }

  private startReplayPlayback(
    replay: SimReplay,
    expectedHash: string | undefined,
    label: string,
    balanceVersion?: number,
    initialSeekTick?: number,
    initialWaveNumber?: number,
    precomputedTimeline?: ReplayTimelineSummary | null,
    silent = false,
  ): void {
    this.blurActiveElement();
    if (!silent) {
      this.audio.unlock();
    }
    try {
      const player = new ReplayPlayer(
        replay,
        expectedHash,
        label,
        balanceVersion,
        precomputedTimeline,
      );
      this.replayPlayer = player;
      this.replayAccumulator = 0;
      this.replayTheaterNotice = '';
      this.replayTheaterNoticeTimer = 0;
      this.replayAnalyticsOpen = false;
      this.replayActionNotice = '';
      this.replayVerifyResult = null;
      this.metaModalOpen = false;
      this.settingsModalOpen = false;
      this.cheatsheetModalOpen = false;
      this.customModalOpen = false;
      this.puzzleModalOpen = false;
      this.welcomeOpen = false;
      this.capturingKeyAction = null;
      this.selectedSlot = null;
      this.selectedBench = null;
      this.hudDirtyCounter = 0;
      this.ultPreviewDirtyCounter = 0;
      this.invalidateUltPreviewCache(true);
      this.pendingFullUltPreviewRefresh = false;
      this.lastFrameMs = performance.now();
      this.scene.resetEffects();
      this.scene.setSelection(null, this.hoveredSlot, null);
      if (!silent) {
        this.audio.playSwap();
      }
      let initEvents: readonly SimEvent[];
      if (initialWaveNumber !== undefined && Number.isInteger(initialWaveNumber)) {
        const jump = player.jumpToWave(initialWaveNumber);
        initEvents = jump.target
          ? jump.result.events
          : initialSeekTick !== undefined
            ? player.seekToTick(initialSeekTick, `跳至第 ${initialWaveNumber} 波`).events
            : player.getSim().drainEvents();
      } else if (initialSeekTick !== undefined && Number.isFinite(initialSeekTick)) {
        initEvents = player.seekToTick(initialSeekTick).events;
      } else {
        initEvents = player.getSim().drainEvents();
      }
      this.syncReplayVisuals(initEvents, 0);
    } catch (err) {
      if (!silent) {
        this.audio.playInvalid();
      }
      const msg = `✗ 无法启动回放：${err instanceof Error ? err.message : '数据格式异常'}`;
      this.replayActionNotice = msg;
      if (silent) {
        this.metaModalOpen = true;
        this.metaTab = 'replay';
      } else if (this.puzzleModalOpen) {
        this.puzzleModalStatus = msg;
      }
      this.renderHudNow();
    }
  }

  private exitReplayPlayback(): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.replayPlayer = null;
    this.lastReplaySnap = null;
    this.replayPausedSynced = false;
    this.replayAccumulator = 0;
    this.replayTheaterNotice = '';
    this.replayTheaterNoticeTimer = 0;
    this.replayAnalyticsOpen = false;
    this.selectedSlot = null;
    this.selectedBench = null;
    this.lastNonWaveSnap = null;
    this.lastWaveSnap = null;
    this.hudDirtyCounter = 0;
    this.ultPreviewDirtyCounter = 0;
    this.invalidateUltPreviewCache(true);
    this.pendingFullUltPreviewRefresh = false;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.scene.setSelection(null, this.hoveredSlot, null);
    this.audio.playSwap();
    const snap = this.sim.getSnapshot();
    const ultPreviews = this.computeUltPreviewsForSim(this.sim, snap);
    this.scene.syncState(snap, RunelineApp.EMPTY_EVENTS, 0, ultPreviews, this.lastUltTactics);
    this.hud.render(snap, this.hudOptions(snap, ultPreviews));
    this.syncLowFpsBanner();
  }

  private toggleReplayPause(): void {
    if (!this.replayPlayer) return;
    if (this.replayPlayer.getState().finished) {
      this.restartReplay();
      return;
    }
    this.blurActiveElement();
    this.audio.unlock();
    this.replayPlayer.togglePaused();
    this.replayPausedSynced = false;
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.renderHudNow();
  }

  private cycleReplaySpeed(): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.audio.unlock();
    this.replayPlayer.cycleSpeed();
    this.replayAccumulator = 0;
    this.renderHudNow();
  }

  private jumpReplayNextWave(): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.audio.unlock();
    const res = this.replayPlayer.jumpToNextWave();
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.audio.playSwap();
    this.syncReplayVisuals(res.events, 0);
  }

  private jumpReplayProblemOrBossWave(): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.audio.unlock();
    const tl = this.replayPlayer.getTimeline();
    const jump =
      tl.problemWaves.length > 0
        ? this.replayPlayer.jumpToNextProblemWave()
        : this.replayPlayer.jumpToNextBossWave();
    if (!jump.target) {
      this.audio.playInvalid();
      return;
    }
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.audio.playSwap();
    this.syncReplayVisuals(jump.result.events, 0);
  }

  private jumpReplayToWaveTick(targetTick: number, waveNumber: number): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.audio.unlock();
    const jump = this.replayPlayer.jumpToWave(waveNumber);
    const res = jump.target
      ? jump.result
      : this.replayPlayer.seekToTick(targetTick, `跳至第 ${waveNumber} 波`);
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.audio.playSwap();
    this.syncReplayVisuals(res.events, 0);
  }

  private seekReplayRatio(ratio: number, preserveFocus = false): void {
    if (!this.replayPlayer) return;
    if (!preserveFocus) {
      this.blurActiveElement();
    }
    this.audio.unlock();
    const totalTicks = this.replayPlayer.getState().totalTicks;
    const targetTick = Math.round(Math.max(0, Math.min(1, ratio)) * totalTicks);
    const res = this.replayPlayer.seekToTick(targetTick);
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.syncReplayVisuals(res.events, 0);
  }

  private restartReplay(): void {
    if (!this.replayPlayer) return;
    this.blurActiveElement();
    this.audio.unlock();
    const events = this.replayPlayer.restart();
    this.replayAccumulator = 0;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.audio.playSwap();
    this.syncReplayVisuals(events, 0);
  }

  private syncReplayVisuals(events: readonly SimEvent[], dtSec: number): void {
    if (!this.replayPlayer) return;
    const rSim = this.replayPlayer.getSim();
    const snap = rSim.getSnapshot();
    this.lastReplaySnap = snap;
    this.replayPausedSynced = false;
    const ultPreviews = this.computeUltPreviewsForSim(rSim, snap);
    this.hudDirtyCounter = 0;
    this.ultPreviewDirtyCounter = 0;
    this.hud.invalidateReplayAnalytics();
    if (events.length > 0) {
      this.audio.playEvents(events);
    }
    this.scene.syncState(snap, events, dtSec, ultPreviews, this.lastUltTactics);
    this.hud.render(snap, this.hudOptions(snap, ultPreviews));
    this.syncLowFpsBanner();
  }

  private maybeRecordFinishedRun(snap: SimSnapshot, events?: readonly SimEvent[]): void {
    const puzzleId = this.activePuzzleId ?? snap.puzzleId ?? null;
    if (puzzleId !== null) {
      if (this.runRecorded || (snap.phase !== 'victory' && snap.phase !== 'defeat')) return;
      this.runRecorded = true;
      this.lastPuzzleOutcome =
        snap.phase === 'victory'
          ? this.meta.recordPuzzleClear(
              puzzleId,
              this.sim.exportReplay(),
              this.sim.getStateHash(),
            )
          : null;
      return;
    }
    if (this.runRecorded) return;
    if (snap.phase !== 'victory' && snap.phase !== 'defeat') return;
    if (this.isBench400 || this.isCustomMode) {
      this.runRecorded = true;
      return;
    }
    this.runRecorded = true;
    this.activeRunSave.clear();
    this.pendingActiveSave = null;
    this.lastRunOutcome = this.meta.recordCompletedRun({
      mode: this.runMode,
      ...(this.runMode === 'daily' ? { dailyDate: this.activeRunDailyDate } : {}),
      ...(this.runMode === 'weekly' ? { weeklyKey: this.activeRunWeeklyKey } : {}),
      ...(this.endlessContinuationBase ? { continuationBase: this.endlessContinuationBase } : {}),
      snapshot: snap,
      ...(events && events.length > 0 ? { events } : {}),
      stateHash: this.sim.getStateHash(),
      replay: this.sim.exportReplay(),
    });
    this.recordSessionNewUnlocks(this.lastRunOutcome);
  }

  private selectMap(mapId: MapId): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    if (this.runMode !== 'standard' || this.isCustomMode || this.activePuzzleId !== null || this.isBench400) return;
    if (this.selectedMapId === mapId) return;
    const snap = this.sim.getSnapshot();
    if (snap.phase !== 'draft') return;
    this.clearSavedRunIfProgressed(snap);
    this.selectedMapId = mapId;
    this.audio.playSwap();
    this.startFreshRun(this.sim.seed, 'standard');
  }

  private selectDifficulty(difficulty: DifficultyId): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    if (this.runMode !== 'standard' || this.isCustomMode || this.activePuzzleId !== null || this.isBench400) return;
    const snap = this.sim.getSnapshot();
    if (snap.phase !== 'draft') return;
    if (!isDifficultyUnlocked(this.meta.getData(), difficulty)) {
      const def = DIFFICULTY_DEFS[difficulty];
      this.lockedDiffNotice = `🔒 ${def.tierLabel} 尚未解锁：${def.unlockConditionDesc} · 词缀：${def.shortDesc}`;
      this.audio.playInvalid();
      this.renderHudNow();
      return;
    }
    this.lockedDiffNotice = '';
    this.meta.markSpotlightDifficultySeen(difficulty);
    if (this.selectedDifficulty === difficulty && snap.difficulty === difficulty) {
      this.renderHudNow();
      return;
    }
    this.clearSavedRunIfProgressed(snap);
    this.selectedDifficulty = difficulty;
    this.audio.playSwap();
    this.startFreshRun(this.sim.seed, 'standard');
  }

  private closeMetaModal(): void {
    this.blurActiveElement();
    this.metaModalOpen = false;
    this.metaUnlockNotice = '';
    this.replayActionNotice = '';
    this.replayVerifyResult = null;
    this.lastFrameMs = performance.now();
    if (this.replayPlayer !== null) {
      this.renderHudNow();
      return;
    }
    const snap = this.sim.getSnapshot();
    const unlockedHeroCount = this.meta.getUnlockedHeroes().length;
    const unlockedRuneCount = this.meta.getUnlockedRunes().length;
    // If player unlocked a hero/rune while still on an untouched Draft screen and hit Esc/关闭,
    // immediately refresh Draft so their new unlock spotlights right away without hunting for a restart button.
    if (
      !this.isCustomMode &&
      this.activePuzzleId === null &&
      this.runMode === 'standard' &&
      snap.phase === 'draft' &&
      snap.draft &&
      snap.draft.picked.length === 0 &&
      (this.activeHeroPoolCount !== unlockedHeroCount || this.activeRunePoolCount !== unlockedRuneCount)
    ) {
      this.startFreshRun(this.sim.seed, 'standard');
      return;
    }
    this.renderHudNow();
  }

  private enterEndless(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    if (this.runMode !== 'standard' || this.isCustomMode || this.activePuzzleId !== null) return;
    const snap = this.sim.getSnapshot();
    if (snap.phase !== 'victory' || snap.endlessMode || snap.totalWaves !== 30) return;

    this.maybeRecordFinishedRun(snap);
    const prevRecord = this.lastRunOutcome?.record;
    if (prevRecord) {
      this.endlessContinuationBase = {
        recordId: prevRecord.id,
        enemiesKilled: prevRecord.enemiesKilled,
        perfectUlts: prevRecord.perfectUlts,
      };
    }

    if (this.sim.issueCommand({ type: 'enter_endless' })) {
      this.runRecorded = false;
      this.lastRunOutcome = null;
      this.endModalTimeline = null;
      this.endReplayStatus = '';
      this.audio.playSwap();
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private syncLiveDiscoveries(
    snap: SimSnapshot,
    events: readonly SimEvent[] = [],
    scanEnemies = true,
  ): boolean {
    if (
      (this.isBench400 && !this.isBench400Meta) ||
      this.isCustomMode ||
      this.activePuzzleId !== null ||
      this.runRecorded ||
      snap.phase === 'victory' ||
      snap.phase === 'defeat'
    ) {
      return false;
    }
    const out = this.meta.recordLiveDiscovery(snap, events, {
      alreadyCountedPerfectUlts: this.endlessContinuationBase?.perfectUlts ?? 0,
      scanEnemies,
    });
    if (!out.changed) {
      return false;
    }
    if (out.newlyUnlockedAchievements.length > 0) {
      const titles = out.newlyUnlockedAchievements.map((a) => `「${a.title}」`).join(' ');
      this.liveUnlockToast = `🏆 达成成就 ${titles}：获赠 +${out.achievementShardsEarned} 墨晶（已自动入账）`;
      this.liveUnlockToastTimer = 5.4;
      return true;
    }
    if (this.liveUnlockToastTimer <= 0) {
      const bossId = out.newlyDiscoveredEnemies.find((id) => ENEMY_DEFS[id].isBoss);
      if (bossId) {
        this.liveUnlockToast = `✦ 图鉴点亮：首领「${ENEMY_DEFS[bossId].name}」已录入山魅图鉴`;
        this.liveUnlockToastTimer = 4.0;
        return true;
      }
      const pactId = out.newlyDiscoveredPacts[0];
      if (pactId) {
        this.liveUnlockToast = `✦ 图鉴点亮：无尽奇策「${ENDLESS_PACT_DEFS[pactId].name}」已录入图鉴`;
        this.liveUnlockToastTimer = 4.0;
        return true;
      }
    }
    return false;
  }

  private checkLiveMilestoneToast(snap: SimSnapshot): void {
    if (
      (this.isBench400 && !this.isBench400Meta) ||
      this.isCustomMode ||
      this.activePuzzleId !== null ||
      snap.phase === 'victory' ||
      snap.phase === 'defeat'
    ) {
      this.liveUnlockToast = '';
      this.liveUnlockToastTimer = 0;
      return;
    }
    const reached = evaluateLiveMilestones(
      this.meta.getData(),
      snap,
      this.endlessContinuationBase?.perfectUlts ?? 0,
    ).filter((m) => !this.announcedLiveMilestones.has(m.id));
    if (reached.length === 0) return;
    for (const m of reached) this.announcedLiveMilestones.add(m.id);
    const titles = reached.map((m) => `「${m.title}」`).join(' ');
    const heroNames = [
      ...new Set(
        reached
          .flatMap((m) => m.rewardHeroes)
          .filter((id) => !this.meta.isHeroPermanentlyUnlocked(id)),
      ),
    ]
      .map((id) => HERO_DEFS[id].name)
      .join('、');
    const runeCount = new Set(
      reached
        .flatMap((m) => m.rewardRunes)
        .filter((id) => !this.meta.isRunePermanentlyUnlocked(id)),
    ).size;
    const rewardParts = [
      heroNames ? `英雄 ${heroNames}` : '',
      runeCount > 0 ? `${runeCount} 块符文` : '',
    ].filter(Boolean);
    const milestoneMsg =
      rewardParts.length > 0
        ? `✦ 达成里程碑 ${titles}：解锁 ${rewardParts.join(' + ')}（本局结束后永久入池）`
        : `✦ 达成里程碑 ${titles}：本局结算额外获赠 +${reached.length * 30} 墨晶`;
    if (this.liveUnlockToastTimer > 0 && this.liveUnlockToast.startsWith('🏆')) {
      this.liveUnlockToast = `${this.liveUnlockToast} ｜ 里程碑 ${titles}`;
    } else {
      this.liveUnlockToast = milestoneMsg;
    }
    this.liveUnlockToastTimer = Math.max(this.liveUnlockToastTimer, 5.0);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;

    const isTextEntry = isTextEntryElement(event.target);
    const isCheatsheetKey =
      !isTextEntry && (event.key === '?' || (event.code === 'Slash' && event.shiftKey));

    if (this.cheatsheetModalOpen) {
      if (event.code === 'Escape' || event.key === 'Escape' || isCheatsheetKey) {
        event.preventDefault();
        this.closeCheatsheetModal();
      }
      return;
    }

    if (isCheatsheetKey && !(this.settingsModalOpen && this.capturingKeyAction !== null)) {
      event.preventDefault();
      this.openCheatsheetModal();
      return;
    }

    if (this.puzzleModalOpen) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.code === 'Escape' || event.key === 'Escape') {
        event.preventDefault();
        if (!this.hud.clearActiveModalSearch(event.target)) {
          this.closePuzzleModal();
        }
      }
      return;
    }
    if (this.customModalOpen) {
      if (event.code === 'Escape' || event.key === 'Escape') {
        event.preventDefault();
        this.closeCustomModal();
      }
      return;
    }
    if (this.settingsModalOpen) {
      if (this.capturingKeyAction !== null) {
        event.preventDefault();
        if (event.code === 'Escape' || event.key === 'Escape') {
          this.capturingKeyAction = null;
          this.settingsStatusMsg = '已取消改键';
          this.renderHudNow();
          return;
        }
        if (!isBindableKeyCode(event.code)) {
          this.audio.playInvalid();
          this.settingsStatusMsg = '该按键暂不支持绑定（请使用字母、数字、空格、回车、方向键或标点键）';
          this.renderHudNow();
          return;
        }
        const action = this.capturingKeyAction;
        const res = this.settingsStore.setKeybinding(action, event.code);
        this.capturingKeyAction = null;
        if (res.ok) {
          this.audio.unlock();
          this.audio.playSwap();
          this.applySceneSettings();
          const newLabel = formatKeyCodeLabel(event.code);
          this.settingsStatusMsg = res.swappedWith
            ? `✓ 已将「${KEY_ACTION_LABELS[action]}」设为 [${newLabel}]（与「${KEY_ACTION_LABELS[res.swappedWith]}」自动互换）`
            : `✓ 已将「${KEY_ACTION_LABELS[action]}」设为 [${newLabel}]`;
        } else {
          this.audio.playInvalid();
          this.settingsStatusMsg = '改键失败，请重试';
        }
        this.renderHudNow();
        return;
      }
      if (event.key === 'Escape') {
        this.closeSettingsModal();
      }
      return;
    }

    if (this.metaModalOpen) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.code === 'Escape' || event.key === 'Escape') {
        event.preventDefault();
        if (!this.hud.clearActiveModalSearch(event.target)) {
          this.closeMetaModal();
        }
      }
      return;
    }

    if (this.replayPlayer !== null) {
      if (
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLInputElement
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        this.toggleReplayPause();
      } else if (event.code === 'ArrowRight' || event.code === 'KeyN') {
        event.preventDefault();
        this.jumpReplayNextWave();
      } else if (event.code === 'KeyR') {
        event.preventDefault();
        this.restartReplay();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.exitReplayPlayback();
      }
      return;
    }

    const kb = this.settingsStore.get().keybindings;

    if (this.welcomeOpen) {
      if ((event.key === 'Enter' || event.code === 'Space') && event.target instanceof HTMLButtonElement) {
        return;
      }
      if (
        event.code === kb.startWave ||
        event.code === 'Space' ||
        event.key === 'Enter' ||
        event.key === 'Escape'
      ) {
        event.preventDefault();
        this.dismissWelcome(true);
      }
      return;
    }

    if (this.resumeWavePaused) {
      if (event.code === kb.startWave || event.code === 'Space' || event.key === 'Enter') {
        event.preventDefault();
        this.unpauseResumedWave();
      }
      return;
    }

    const phase = this.sim.getPhase();

    if (phase === 'draft') {
      const draft = this.sim.getSnapshot().draft;
      if (draft && event.key >= '1' && event.key <= '5') {
        const heroId = draft.candidates[Number(event.key) - 1];
        if (heroId) this.pickDraftHero(heroId);
      }
      return;
    }

    if (phase === 'reward') {
      for (let i = 0; i < REWARD_KEY_ACTIONS.length; i++) {
        if (event.code === kb[REWARD_KEY_ACTIONS[i]!]) {
          event.preventDefault();
          this.pickReward(i);
          return;
        }
      }
      if (event.code === kb.rerollReward) {
        event.preventDefault();
        this.rerollReward();
        return;
      }
      // Keep Digit1..Digit3 quick-pick fallback when not explicitly bound to reroll/another reward slot
      if (event.key === '1') {
        this.pickReward(0);
      } else if (event.key === '2') {
        this.pickReward(1);
      } else if (event.key === '3') {
        this.pickReward(2);
      }
      return;
    }

    if (phase !== 'prep' && phase !== 'wave') return;

    for (let i = 0; i < SLOT_KEY_ACTIONS.length; i++) {
      if (event.code === kb[SLOT_KEY_ACTIONS[i]!]) {
        event.preventDefault();
        this.audio.unlock();
        if (phase === 'wave') {
          this.tryCastUlt(i);
        } else if (phase === 'prep') {
          this.handlePrepSlotSelect(i);
        }
        return;
      }
    }

    if (event.code === kb.startWave) {
      event.preventDefault();
      this.startWave();
      return;
    }

    if (event.code === kb.toggleSpeed) {
      event.preventDefault();
      this.toggleSpeed();
      return;
    }

    if (event.key === 'Escape') {
      this.selectedSlot = null;
      this.selectedBench = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.renderHudNow();
    }
  };

  private pickDraftHero(heroId: HeroId): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const prevDraft = this.sim.getSnapshot().draft;
    const prevCandidates = prevDraft ? [...prevDraft.candidates] : [];
    if (this.sim.issueCommand({ type: 'pick_draft_hero', heroId })) {
      this.audio.playSwap();
      if (
        !this.isCustomMode &&
        this.runMode === 'standard' &&
        this.sim.getPhase() === 'prep' &&
        prevCandidates.length > 0
      ) {
        this.meta.markSpotlightHeroesSeen(prevCandidates);
      }
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private getOfferedRewardRunes(): RuneId[] {
    return this.sim
      .getSnapshot()
      .rewardChoices.map((c) => c.runeId)
      .filter((id): id is RuneId => id !== undefined);
  }

  private pickReward(choiceIndex: number): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const offeredRunes = this.getOfferedRewardRunes();
    if (this.sim.issueCommand({ type: 'pick_reward', choiceIndex })) {
      this.audio.playSwap();
      if (!this.isCustomMode && this.runMode === 'standard' && offeredRunes.length > 0) {
        this.meta.markSpotlightRunesSeen(offeredRunes);
      }
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private rerollReward(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const offeredRunes = this.getOfferedRewardRunes();
    if (this.sim.issueCommand({ type: 'reroll_reward' })) {
      this.audio.playSwap();
      if (!this.isCustomMode && this.runMode === 'standard' && offeredRunes.length > 0) {
        this.meta.markSpotlightRunesSeen(offeredRunes);
      }
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private skipReward(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const offeredRunes = this.getOfferedRewardRunes();
    if (this.sim.issueCommand({ type: 'skip_reward' })) {
      if (!this.isCustomMode && this.runMode === 'standard' && offeredRunes.length > 0) {
        this.meta.markSpotlightRunesSeen(offeredRunes);
      }
      this.flushEventsAndRender(0);
    }
  }

  private syncSceneSelection(snap?: SimSnapshot): void {
    if (this.replayPlayer !== null) {
      this.replayPausedSynced = false;
    }
    if (this.selectedSlot === null && this.selectedBench === null) {
      this.scene.setSelection(null, this.hoveredSlot, null);
      return;
    }
    const curSnap =
      snap ??
      (this.replayPlayer
        ? (this.lastReplaySnap ?? this.replayPlayer.getSim().getRenderSnapshot())
        : (this.lastWaveSnap ?? this.lastNonWaveSnap ?? this.sim.getSnapshot()));
    const selectedHeroId: HeroId | null =
      this.selectedSlot !== null
        ? (curSnap.slots[this.selectedSlot]?.id ?? null)
        : this.selectedBench !== null
          ? (curSnap.bench[this.selectedBench]?.id ?? null)
          : null;
    this.scene.setSelection(this.selectedSlot, this.hoveredSlot, selectedHeroId);
  }

  private handleBenchClick(benchIndex: number): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const snap = this.sim.getSnapshot();
    if (snap.phase !== 'prep') return;
    this.selectedSlot = null;
    this.selectedBench = this.selectedBench === benchIndex ? null : benchIndex;
    this.syncSceneSelection(snap);
    this.renderHudNow();
  }

  private moveToBench(slotIndex: number): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    if (this.sim.issueCommand({ type: 'move_to_bench', slotIndex })) {
      this.audio.playSwap();
      this.selectedSlot = null;
      this.selectedBench = null;
      this.scene.setSelection(null, this.hoveredSlot, null);
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private isCanvasInputBlocked(): boolean {
    const activePhase = this.replayPlayer !== null ? undefined : this.sim.getPhase();
    return isCanvasPointerBlocked({
      welcomeOpen: this.welcomeOpen,
      metaModalOpen: this.metaModalOpen,
      settingsModalOpen: this.settingsModalOpen,
      cheatsheetModalOpen: this.cheatsheetModalOpen,
      customModalOpen: this.customModalOpen,
      puzzleModalOpen: this.puzzleModalOpen,
      phase: activePhase,
    });
  }

  private handleCanvasSlotClick(slotIndex: number): void {
    if (this.isCanvasInputBlocked()) return;
    if (this.replayPlayer !== null) {
      if (slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
        this.selectedSlot = null;
      } else {
        this.selectedSlot = this.selectedSlot === slotIndex ? null : slotIndex;
      }
      this.syncSceneSelection();
      this.renderHudNow(true);
      return;
    }
    if (this.resumeWavePaused) return;
    this.audio.unlock();
    if (slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
      this.selectedSlot = null;
      this.selectedBench = null;
      this.scene.setSelection(null, this.hoveredSlot, null);
      this.renderHudNow(true);
      return;
    }

    const phase = this.sim.getPhase();
    if (phase === 'prep') {
      this.handlePrepSlotSelect(slotIndex);
      return;
    }

    if (phase === 'wave') {
      const snap =
        !this.forceWaveRefresh &&
        this.lastWaveSnap !== null &&
        this.lastWaveSnap.tick === this.sim.getTick()
          ? this.lastWaveSnap
          : this.sim.getRenderSnapshot();
      const hero = snap.slots[slotIndex];
      if (hero && hero.energy >= hero.maxEnergy) {
        this.tryCastUlt(slotIndex);
      } else {
        this.selectedSlot = this.selectedSlot === slotIndex ? null : slotIndex;
        this.syncSceneSelection(snap);
        this.renderHudNow(true);
      }
    }
  }

  private handleSlotButtonClick(slotIndex: number): void {
    if (this.isCanvasInputBlocked()) return;
    if (this.replayPlayer !== null) {
      this.selectedSlot = this.selectedSlot === slotIndex ? null : slotIndex;
      this.syncSceneSelection();
      this.renderHudNow(true);
      return;
    }
    if (this.resumeWavePaused) return;
    this.audio.unlock();
    const phase = this.sim.getPhase();
    if (phase === 'prep') {
      this.handlePrepSlotSelect(slotIndex);
    } else if (phase === 'wave') {
      this.tryCastUlt(slotIndex);
    }
  }

  private handlePrepSlotSelect(slotIndex: number): void {
    const snap = this.sim.getSnapshot();
    if (this.selectedBench !== null) {
      const ok = this.sim.issueCommand({
        type: 'deploy_bench',
        benchIndex: this.selectedBench,
        slotIndex,
      });
      if (ok) {
        this.audio.playSwap();
      } else {
        this.audio.playInvalid();
      }
      this.selectedBench = null;
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot, null);
      this.flushEventsAndRender(0);
      return;
    }

    if (this.selectedSlot === null) {
      if (snap.slots[slotIndex]) {
        this.selectedSlot = slotIndex;
        this.syncSceneSelection(snap);
        this.renderHudNow();
      }
      return;
    }

    if (this.selectedSlot === slotIndex) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot, null);
      this.renderHudNow();
      return;
    }

    const ok = this.sim.issueCommand({
      type: 'swap_slot',
      fromSlot: this.selectedSlot,
      toSlot: slotIndex,
    });
    if (ok) {
      this.audio.playSwap();
      if (!isOnboardingIsolated(this.getModeIsolationState(), snap)) {
        this.onboarding.recordSwap();
      }
    } else {
      this.audio.playInvalid();
    }
    this.selectedSlot = null;
    this.scene.setSelection(null, this.hoveredSlot, null);
    this.flushEventsAndRender(0);
  }

  private startWave(): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    const ok = this.sim.issueCommand({ type: 'start_wave' });
    if (ok) {
      this.selectedSlot = null;
      this.selectedBench = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.flushEventsAndRender(0);
    }
  }

  private invalidateUltPreviewCache(clearEntries = false): void {
    this.lastUltPreviewTick = -1;
    this.lastUltPreviewSlotTicks.fill(-1);
    if (clearEntries) {
      this.lastUltPreviews.fill(null);
      this.lastUltTactics.fill(null);
    }
  }

  private tryCastUlt(slotIndex: number): void {
    if (this.replayPlayer !== null) return;
    const ok = this.sim.issueCommand({ type: 'cast_ult', slotIndex });
    if (ok) {
      // Clear ALL slots' cached previews immediately: casting any ult mutates ultResonanceTimer,
      // ultResonanceComboUsed, ultSetupTimer, and normalComboPayoffCooldown for every other ready hero.
      this.invalidateUltPreviewCache(true);
      if (this.sim.getPhase() !== 'wave') {
        this.pendingFullUltPreviewRefresh = false;
        this.flushEventsAndRender(0);
      } else {
        // Coalesce active-wave render into the next rAF to prevent synchronous double snapshot/text-upload spikes;
        // on dense swarms (>60 enemies) without an active Boss telegraph, stagger full-board recompute by 1 sim tick (~16ms)
        const periodicTicks = getPeriodicUpdateTicks(this.settingsStore.get().quality);
        this.forceWaveRefresh = true;
        this.pendingFullUltPreviewRefresh = true;
        this.hudDirtyCounter = periodicTicks;
        const denseNonBoss =
          this.lastWaveSnap !== null &&
          this.lastWaveSnap.enemies.length > 60 &&
          !this.lastWaveSnap.anyBossTelegraph;
        this.ultPreviewDirtyCounter = denseNonBoss ? Math.max(0, periodicTicks - 1) : periodicTicks;
      }
    } else {
      this.audio.playInvalid();
    }
  }

  private restart(newSeed: boolean): void {
    if (this.replayPlayer !== null) return;
    this.audio.unlock();
    this.recordProgressBeforeAbandon();
    if (this.activePuzzleId !== null) {
      if (!newSeed) {
        const def = getPuzzleDef(this.activePuzzleId)!;
        this.startFreshRun(def.seed, 'standard');
      } else {
        this.exitPuzzleMode();
      }
      return;
    }
    if (this.isCustomMode) {
      if (!newSeed) {
        this.startFreshRun(this.activeCustomConfig.seed, 'standard');
      } else {
        this.isCustomMode = false;
        this.runMode = 'standard';
        this.startFreshRun(DEFAULT_SEED, 'standard');
      }
      return;
    }
    if (this.runMode === 'weekly' && !newSeed) {
      this.startFreshRun(getWeeklyChallengeSeed(this.activeRunWeeklyKey), 'weekly');
      return;
    }
    if (this.runMode === 'daily' && !newSeed) {
      // Preserve active daily run's seed when replaying same seed
      this.startFreshRun(getDailyChallengeSeed(this.activeRunDailyDate), 'daily');
      return;
    }
    this.runMode = 'standard';
    const nextSeed = newSeed ? ((this.sim.seed + 7919) >>> 0) : this.sim.seed;
    this.startFreshRun(nextSeed, 'standard');
  }

  private createLiveTimeline(sim: RunelineSim): WaveTimelineCollector {
    const snap = sim.getSnapshot();
    return new WaveTimelineCollector(snap.baseHp, sim.exportReplay().options);
  }

  private syncLiveTimeline(snap: SimSnapshot, events: readonly SimEvent[]): void {
    if (events.length > 0) {
      this.liveTimeline.ingestEvents(events);
    }
    if (snap.phase !== 'wave') {
      this.liveTimeline.syncBaseHp(snap.baseHp);
    }
    if ((snap.phase === 'victory' || snap.phase === 'defeat') && this.endModalTimeline === null) {
      this.endModalTimeline = this.liveTimeline.build(snap.tick, snap.baseHp, snap.phase);
    }
  }

  private startFreshRun(seed: number, mode: RunMode): void {
    this.sim = this.createRunSim(seed, mode);
    this.liveTimeline = this.createLiveTimeline(this.sim);
    this.endModalTimeline = null;
    this.runRecorded = false;
    this.endlessContinuationBase = null;
    this.lastRunOutcome = null;
    this.lastPuzzleOutcome = null;
    this.endReplayStatus = '';
    this.replayVerifyResult = null;
    this.announcedLiveMilestones.clear();
    this.liveUnlockToast = '';
    this.liveUnlockToastTimer = 0;
    this.lockedDiffNotice = '';
    this.metaUnlockNotice = '';
    this.resumeNotice = '';
    this.resumeWavePaused = false;
    this.activeSaveWaveTimer = 0;
    this.selectedSlot = null;
    this.selectedBench = null;
    this.accumulator = 0;
    this.hudDirtyCounter = 0;
    this.ultPreviewDirtyCounter = 0;
    this.invalidateUltPreviewCache(true);
    this.pendingFullUltPreviewRefresh = false;
    this.lastWaveSnap = null;
    this.forceWaveRefresh = false;
    this.lastFrameMs = performance.now();
    this.scene.resetEffects();
    this.scene.setSelection(null, this.hoveredSlot);
    this.flushEventsAndRender(0);
  }

  private computeUltPreviewsForSim(
    sim: RunelineSim,
    snap: SimSnapshot,
    allowDenseSlice = false,
  ): (UltPreview | null)[] {
    if (snap.phase !== 'wave' || snap.enemies.length === 0) {
      this.lastUltPreviews = new Array(RUNE_SLOTS.length).fill(null);
      this.lastUltTactics = new Array(RUNE_SLOTS.length).fill(null);
      this.lastUltPreviewSlotTicks.fill(-1);
      this.lastUltPreviewTick = -1;
      this.pendingFullUltPreviewRefresh = false;
      return this.lastUltPreviews;
    }

    // Time-slice dense-swarm (>=81 enemies) periodic preview scans to <=2 round-robin ready slots (+ focused slot)
    // while keeping Boss telegraphs, urgent events, post-ult full refreshes, and light waves 100% full-board instant.
    if (
      allowDenseSlice &&
      snap.enemies.length > 80 &&
      !snap.anyBossTelegraph &&
      this.lastUltPreviews.length === RUNE_SLOTS.length &&
      this.lastUltTactics.length === RUNE_SLOTS.length
    ) {
      const previews = this.lastUltPreviews.slice();
      const tactics = this.lastUltTactics.slice();
      const readySlots: number[] = [];
      for (let i = 0; i < RUNE_SLOTS.length; i++) {
        const h = snap.slots[i];
        if (h && h.energy >= h.maxEnergy) {
          readySlots.push(i);
        } else {
          previews[i] = null;
          tactics[i] = null;
          this.lastUltPreviewSlotTicks[i] = -1;
        }
      }
      const toRefresh: number[] = [];
      const focusSlot = this.hoveredSlot ?? this.selectedSlot;
      if (focusSlot !== null && readySlots.includes(focusSlot)) {
        toRefresh.push(focusSlot);
      }
      if (readySlots.length > 0) {
        const budget = Math.min(2, readySlots.length);
        for (let k = 0; k < budget; k++) {
          const slot = readySlots[(this.ultPreviewSliceCursor + k) % readySlots.length]!;
          if (!toRefresh.includes(slot)) toRefresh.push(slot);
        }
        this.ultPreviewSliceCursor = (this.ultPreviewSliceCursor + budget) % readySlots.length;
      }
      // Also backfill any newly-ready slot that currently has null preview so no ready card stays blank
      for (let i = 0; i < readySlots.length && toRefresh.length < 3; i++) {
        const slot = readySlots[i]!;
        if (previews[slot] === null && !toRefresh.includes(slot)) {
          toRefresh.push(slot);
        }
      }
      for (let i = 0; i < toRefresh.length; i++) {
        const slot = toRefresh[i]!;
        const p = sim.previewUlt(slot);
        previews[slot] = p;
        tactics[slot] = p ? evaluateLiveUltTactics(snap, p) : null;
        this.lastUltPreviewSlotTicks[slot] = snap.tick;
      }
      this.lastUltPreviews = previews;
      this.lastUltTactics = tactics;
      this.lastUltPreviewTick = snap.tick;
      return previews;
    }

    const previews: (UltPreview | null)[] = new Array(RUNE_SLOTS.length).fill(null);
    const tactics: (LiveUltTactics | null)[] = new Array(RUNE_SLOTS.length).fill(null);
    for (let i = 0; i < RUNE_SLOTS.length; i++) {
      const h = snap.slots[i];
      if (h && h.energy >= h.maxEnergy) {
        const p = sim.previewUlt(i);
        previews[i] = p;
        tactics[i] = p ? evaluateLiveUltTactics(snap, p) : null;
        this.lastUltPreviewSlotTicks[i] = snap.tick;
      } else {
        this.lastUltPreviewSlotTicks[i] = -1;
      }
    }
    this.lastUltPreviews = previews;
    this.lastUltTactics = tactics;
    this.lastUltPreviewTick = snap.tick;
    this.pendingFullUltPreviewRefresh = false;
    return previews;
  }

  private computeUltPreviews(snap: SimSnapshot, allowDenseSlice = false): (UltPreview | null)[] {
    return this.computeUltPreviewsForSim(this.sim, snap, allowDenseSlice);
  }

  private flushEventsAndRender(dtSec: number): void {
    const events = this.sim.drainEvents();
    const snap = this.sim.getSnapshot();
    this.syncLiveTimeline(snap, events);
    this.lastNonWaveSnap = snap.phase === 'wave' ? null : snap;
    this.lastWaveSnap = snap.phase === 'wave' ? snap : null;
    this.forceWaveRefresh = false;
    this.maybeRecordFinishedRun(snap, events);
    this.syncLiveDiscoveries(snap, events);
    this.checkLiveMilestoneToast(snap);
    if (!isOnboardingIsolated(this.getModeIsolationState(), snap)) {
      this.onboarding.syncFromSnapshot(snap, events);
    }
    const ultPreviews = this.computeUltPreviews(snap);
    this.hudDirtyCounter = 0;
    this.ultPreviewDirtyCounter = 0;
    if (events.some((e) => e.type === 'wave_cleared' || e.type === 'game_over')) {
      this.selectedSlot = null;
      this.selectedBench = null;
      this.scene.setSelection(null, this.hoveredSlot);
    }
    this.audio.playEvents(events);
    this.scene.syncState(snap, events, dtSec, ultPreviews, this.lastUltTactics);
    this.hud.render(snap, this.hudOptions(snap, ultPreviews));
    this.syncLowFpsBanner();
    this.persistActiveRunNow(snap);
  }

  private renderHudNow(isHoverOnly = false): void {
    if (this.replayPlayer !== null) {
      const rSim = this.replayPlayer.getSim();
      const snap = this.lastReplaySnap ?? (this.lastReplaySnap = rSim.getRenderSnapshot());
      const quality = this.settingsStore.get().quality;
      let ultPreviews: (UltPreview | null)[];
      if (
        !this.forceWaveRefresh &&
        snap.phase === 'wave' &&
        canReuseCachedUltPreviews(this.lastUltPreviewTick, snap.tick, quality) &&
        this.lastUltPreviews.length === RUNE_SLOTS.length
      ) {
        ultPreviews = this.lastUltPreviews;
        const focus = this.hoveredSlot;
        if (
          focus !== null &&
          snap.enemies.length > 0 &&
          snap.slots[focus] &&
          snap.slots[focus]!.energy >= snap.slots[focus]!.maxEnergy &&
          shouldRefreshFocusedUltPreview(
            this.lastUltPreviewSlotTicks[focus] ?? -1,
            snap.tick,
            quality,
            ultPreviews[focus] !== null,
          )
        ) {
          const p = rSim.previewUlt(focus);
          const nextPreviews = ultPreviews.slice();
          nextPreviews[focus] = p;
          this.lastUltPreviews = nextPreviews;
          ultPreviews = nextPreviews;
          const nextTactics = this.lastUltTactics.slice();
          nextTactics[focus] = p ? evaluateLiveUltTactics(snap, p) : null;
          this.lastUltTactics = nextTactics;
          this.lastUltPreviewSlotTicks[focus] = snap.tick;
        }
      } else {
        ultPreviews = this.computeUltPreviewsForSim(rSim, snap, snap.phase === 'wave');
        this.ultPreviewDirtyCounter = 0;
      }
      this.hud.render(snap, this.hudOptions(snap, ultPreviews));
      this.syncLowFpsBanner();
      return;
    }
    const livePhase = this.sim.getPhase();
    const snap =
      !this.forceWaveRefresh &&
      livePhase === 'wave' &&
      this.lastWaveSnap !== null &&
      this.lastWaveSnap.tick === this.sim.getTick()
        ? this.lastWaveSnap
        : livePhase === 'wave'
          ? this.sim.getRenderSnapshot()
          : this.sim.getSnapshot();
    this.lastNonWaveSnap = snap.phase === 'wave' ? null : snap;
    this.lastWaveSnap = snap.phase === 'wave' ? snap : null;
    if (!isHoverOnly) {
      this.maybeRecordFinishedRun(snap);
      this.syncLiveDiscoveries(snap, RunelineApp.EMPTY_EVENTS);
      this.checkLiveMilestoneToast(snap);
      if (!isOnboardingIsolated(this.getModeIsolationState(), snap)) {
        this.onboarding.syncFromSnapshot(snap);
      }
    }
    const quality = this.settingsStore.get().quality;
    let ultPreviews: (UltPreview | null)[];
    if (
      !this.forceWaveRefresh &&
      snap.phase === 'wave' &&
      canReuseCachedUltPreviews(this.lastUltPreviewTick, snap.tick, quality) &&
      this.lastUltPreviews.length === RUNE_SLOTS.length
    ) {
      ultPreviews = this.lastUltPreviews;
      const focus = this.hoveredSlot;
      if (
        focus !== null &&
        snap.enemies.length > 0 &&
        snap.slots[focus] &&
        snap.slots[focus]!.energy >= snap.slots[focus]!.maxEnergy &&
        shouldRefreshFocusedUltPreview(
          this.lastUltPreviewSlotTicks[focus] ?? -1,
          snap.tick,
          quality,
          ultPreviews[focus] !== null,
        )
      ) {
        const p = this.sim.previewUlt(focus);
        const nextPreviews = ultPreviews.slice();
        nextPreviews[focus] = p;
        this.lastUltPreviews = nextPreviews;
        ultPreviews = nextPreviews;
        const nextTactics = this.lastUltTactics.slice();
        nextTactics[focus] = p ? evaluateLiveUltTactics(snap, p) : null;
        this.lastUltTactics = nextTactics;
        this.lastUltPreviewSlotTicks[focus] = snap.tick;
      }
    } else {
      ultPreviews = this.computeUltPreviews(snap, snap.phase === 'wave');
      this.ultPreviewDirtyCounter = 0;
    }
    this.hud.render(snap, this.hudOptions(snap, ultPreviews));
    this.syncLowFpsBanner();
  }

  private hudOptions(snap: SimSnapshot, ultPreviews: readonly (UltPreview | null)[]) {
    const settings = this.settingsStore.get();
    const isReplay = this.replayPlayer !== null;
    const modalBlocking =
      this.metaModalOpen ||
      this.settingsModalOpen ||
      this.cheatsheetModalOpen ||
      this.customModalOpen ||
      this.puzzleModalOpen ||
      this.welcomeOpen ||
      isReplay;
    const hidePrepTipForSwap =
      snap.phase === 'prep' &&
      snap.wave === 2 &&
      (this.selectedSlot !== null || this.selectedBench !== null);
    this.syncBgmState(snap);
    return {
      selectedSlot: this.selectedSlot,
      selectedBench: isReplay ? null : this.selectedBench,
      hoveredSlot: this.hoveredSlot,
      speedMultiplier: this.speedMultiplier,
      muted:
        (settings.muted || settings.sfxVolume === 0) &&
        (settings.bgmMuted || settings.bgmVolume === 0),
      guideEnabled: this.onboarding.isEnabled(),
      guideTip:
        modalBlocking || hidePrepTipForSwap || isOnboardingIsolated(this.getModeIsolationState(), snap)
          ? null
          : this.onboarding.getActiveTip(snap, ultPreviews, settings.keybindings),
      welcomeOpen: this.welcomeOpen,
      firstRunGuidedDraft: this.firstRunGuidedDraft,
      runMode: this.runMode,
      activeRunDailyDate: this.activeRunDailyDate,
      activeRunWeeklyKey: this.activeRunWeeklyKey,
      isCustomMode: this.isCustomMode,
      activeCustomConfig: this.activeCustomConfig,
      customModal: {
        open: this.customModalOpen,
        draftConfig: this.customDraftConfig,
        statusMessage: this.customModalStatus,
      },
      lastPuzzleOutcome: this.lastPuzzleOutcome,
      puzzleModal: {
        open: this.puzzleModalOpen,
        activePuzzleId: this.activePuzzleId,
        completedPuzzles: this.meta.getData().completedPuzzles,
        puzzleRecords: this.meta.getData().puzzleRecords,
        inkShards: this.meta.getData().inkShards,
        statusNotice: this.puzzleModalStatus,
      },
      activeHeroPoolCount: this.activeHeroPoolCount,
      activeRunePoolCount: this.activeRunePoolCount,
      activeFeaturedRunes: this.activeFeaturedRunes,
      sessionNewUnlockIds: this.sessionNewUnlockIds,
      liveUnlockToast: modalBlocking ? '' : this.liveUnlockToast,
      lockedDifficultyNotice: this.lockedDiffNotice,
      pendingActiveSave: this.pendingActiveSave?.summary ?? null,
      resumeNotice: this.resumeNotice,
      resumeWavePaused: this.resumeWavePaused,
      lastRunOutcome: this.lastRunOutcome,
      endReplayStatus: this.endReplayStatus,
      replayState: this.replayPlayer ? this.replayPlayer.getState() : null,
      replayTheaterNotice: this.replayTheaterNotice,
      replayAnalyticsOpen: this.replayAnalyticsOpen,
      runTimeline: this.replayPlayer
        ? this.replayPlayer.getTimeline()
        : snap.phase === 'victory' || snap.phase === 'defeat'
          ? this.endModalTimeline
          : null,
      metaModal: {
        open: this.metaModalOpen,
        activeTab: this.metaTab,
        codexSubTab: this.codexSubTab,
        runeFilter: this.runeFilter,
        achievementFilter: this.achievementFilter,
        runMode: this.runMode,
        isCustomMode: this.isCustomMode,
        isPuzzleMode: this.activePuzzleId !== null,
        todayDailyDate: this.todayDailyDate,
        dailySeed: getDailyChallengeSeed(this.todayDailyDate),
        currentWeeklyKey: this.currentWeeklyKey,
        metaData: this.meta.getData(),
        unlockedHeroCount: this.meta.getUnlockedHeroCount(),
        unlockedRuneCount: this.meta.getUnlockedRuneCount(),
        activeHeroPoolCount: this.activeHeroPoolCount,
        activeRunePoolCount: this.activeRunePoolCount,
        unlockFeedback: this.metaUnlockNotice,
        replayActionNotice: this.replayActionNotice,
        verifiedRunStatuses: this.verifiedRunStatuses,
        replayVerifyResult: this.replayVerifyResult,
      },
      settingsModal: {
        open: this.settingsModalOpen,
        settings,
        capturingAction: this.capturingKeyAction,
        statusMessage: this.settingsStatusMsg,
        pwa: this.pwa.getState(),
        bgmMood: this.currentBgmMood,
        backupSummary: this.settingsModalOpen
          ? (() => {
              const md = this.meta.getData();
              const codex = getCodexProgressSummary(md);
              return {
                totalRuns: md.totalRuns,
                codexDiscovered: codex.totalDiscovered,
                codexTotal: codex.totalItems,
                achievementsUnlocked: md.unlockedAchievements.length,
              };
            })()
          : RunelineApp.CLOSED_BACKUP_SUMMARY,
      },
      cheatsheetModal: {
        open: this.cheatsheetModalOpen,
        keybindings: settings.keybindings,
        highContrastSymbols: settings.highContrastSymbols,
        inReplay: isReplay,
      },
      keybindings: settings.keybindings,
      ultPreviews,
      ultTactics: this.lastUltTactics,
    };
  }

  private readonly loop = (nowMs: number): void => {
    const frameDeltaMs = Math.max(0, nowMs - this.lastFrameMs);
    const rawDt = Math.min(0.05, frameDeltaMs / 1000);
    this.lastFrameMs = nowMs;

    const curSettings = this.settingsStore.get();
    if (frameDeltaMs > 0 && frameDeltaMs < 1000) {
      this.fpsSampleFrames += 1;
      this.fpsSampleMs += frameDeltaMs;
      if (nowMs - this.fpsLastRenderMs >= 500) {
        const avgMs = this.fpsSampleMs / Math.max(1, this.fpsSampleFrames);
        const fps = avgMs > 0 ? 1000 / avgMs : 60;
        this.lastMeasuredFps = fps;
        this.lastMeasuredFrameMs = avgMs;
        this.fpsSampleFrames = 0;
        this.fpsSampleMs = 0;
        this.fpsLastRenderMs = nowMs;
        this.hud.updateFps(fps, avgMs, curSettings.showFps);
        const inActiveWave =
          !(typeof document !== 'undefined' && document.hidden) &&
          !this.metaModalOpen &&
          !this.settingsModalOpen &&
          !this.cheatsheetModalOpen &&
          !this.customModalOpen &&
          !this.puzzleModalOpen &&
          !this.welcomeOpen &&
          !this.resumeWavePaused &&
          !this.replayPlayer &&
          this.sim.getPhase() === 'wave';
        this.lowFpsMonitor.sample(fps, inActiveWave, curSettings.quality);
        this.syncLowFpsBanner();
      }
    }

    if (
      this.metaModalOpen ||
      this.settingsModalOpen ||
      this.cheatsheetModalOpen ||
      this.customModalOpen ||
      this.puzzleModalOpen ||
      this.welcomeOpen
    ) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    if (this.replayPlayer !== null) {
      if (this.replayTheaterNoticeTimer > 0) {
        this.replayTheaterNoticeTimer = Math.max(0, this.replayTheaterNoticeTimer - rawDt);
        if (this.replayTheaterNoticeTimer === 0) {
          this.replayTheaterNotice = '';
          this.renderHudNow();
        }
      }
      const rs = this.replayPlayer.getState();
      if (rs.paused || rs.finished) {
        this.replayAccumulator = 0;
        if (!this.replayPausedSynced) {
          this.replayPausedSynced = true;
          const rSnap = this.lastReplaySnap ?? (this.lastReplaySnap = this.replayPlayer.getSnapshot());
          this.scene.syncState(rSnap, RunelineApp.EMPTY_EVENTS, 0, this.lastUltPreviews, this.lastUltTactics);
        }
        this.rafId = requestAnimationFrame(this.loop);
        return;
      }
      this.replayPausedSynced = false;

      this.replayAccumulator += rawDt * rs.speed;
      const maxCatchup = rs.speed === 4 ? 6 : rs.speed === 2 ? 3 : 2;
      const wantedSteps = Math.min(maxCatchup, Math.floor(this.replayAccumulator / DT));
      if (wantedSteps <= 0) {
        if (curSettings.quality !== 'low') {
          const rSnap =
            this.lastReplaySnap ?? (this.lastReplaySnap = this.replayPlayer.getSim().getRenderSnapshot());
          this.scene.syncState(rSnap, RunelineApp.EMPTY_EVENTS, rawDt, this.lastUltPreviews, this.lastUltTactics);
        }
        this.rafId = requestAnimationFrame(this.loop);
        return;
      }
      this.replayAccumulator -= wantedSteps * DT;
      if (wantedSteps >= maxCatchup && this.replayAccumulator >= DT) {
        this.replayAccumulator = 0;
      }

      const res = this.replayPlayer.advanceTicks(wantedSteps);
      const rSim = this.replayPlayer.getSim();
      const rSnap = rSim.getRenderSnapshot();
      this.lastReplaySnap = rSnap;
      const periodicTicks = getPeriodicUpdateTicks(curSettings.quality);
      this.hudDirtyCounter += Math.max(1, res.stepsRun);
      this.ultPreviewDirtyCounter += Math.max(1, res.stepsRun);
      let hasStructural = res.commandsExecuted > 0 || res.justFinished;
      for (let i = 0; i < res.events.length; i++) {
        if (isStructuralHudEvent(res.events[i]!)) {
          hasStructural = true;
          break;
        }
      }
      if (
        this.ultPreviewDirtyCounter >= periodicTicks ||
        hasStructural ||
        rSnap.phase !== 'wave'
      ) {
        this.ultPreviewDirtyCounter = 0;
        this.computeUltPreviewsForSim(rSim, rSnap, !hasStructural);
      }
      if (res.events.length > 0) {
        this.audio.playEvents(res.events);
      }
      const visualDt = res.stepsRun > 0 ? res.stepsRun * DT : rawDt;
      this.scene.syncState(rSnap, res.events, visualDt, this.lastUltPreviews, this.lastUltTactics);
      if (hasStructural || this.hudDirtyCounter >= periodicTicks) {
        this.hudDirtyCounter = 0;
        this.hud.render(rSnap, this.hudOptions(rSnap, this.lastUltPreviews));
      }
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    if (this.resumeWavePaused) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    if (this.liveUnlockToastTimer > 0) {
      this.liveUnlockToastTimer = Math.max(0, this.liveUnlockToastTimer - rawDt);
      if (this.liveUnlockToastTimer === 0) {
        this.liveUnlockToast = '';
        this.renderHudNow();
      }
    }

    // Only advance simulation ticks during active combat waves; still sync Phaser scene so prep hover rings & wave-clear banners animate smoothly!
    if (this.sim.getPhase() !== 'wave') {
      this.accumulator = 0;
      this.lastWaveSnap = null;
      this.forceWaveRefresh = false;
      const preSnap = this.lastNonWaveSnap ?? (this.lastNonWaveSnap = this.sim.getSnapshot());
      this.scene.syncState(preSnap, RunelineApp.EMPTY_EVENTS, rawDt);
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    const scaledDt = rawDt * this.speedMultiplier;
    this.accumulator += scaledDt;

    const maxCatchup = this.speedMultiplier === 2 ? MAX_CATCHUP_STEPS_2X : MAX_CATCHUP_STEPS_1X;
    let steps = 0;
    while (this.accumulator >= DT && steps < maxCatchup) {
      this.sim.step(1);
      this.accumulator -= DT;
      steps += 1;
      if (this.sim.getPhase() !== 'wave') break;
    }
    if (steps >= maxCatchup && this.accumulator >= DT) {
      this.accumulator = 0;
    }

    // On high-refresh displays (e.g. 120Hz), skip cloning 400+ enemy snapshots when 0 sim ticks ran and no manual command is pending;
    // on 'low' (流畅省电), also skip redundant full scene sync when 0 sim ticks advanced!
    if (steps === 0 && !this.forceWaveRefresh && this.lastWaveSnap !== null) {
      if (curSettings.quality !== 'low') {
        this.scene.syncState(this.lastWaveSnap, RunelineApp.EMPTY_EVENTS, rawDt, this.lastUltPreviews, this.lastUltTactics);
      }
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    this.forceWaveRefresh = false;

    const events: SimEvent[] = this.sim.drainEvents();
    const snap = this.sim.getRenderSnapshot();
    this.syncLiveTimeline(snap, events);
    this.lastNonWaveSnap = snap.phase === 'wave' ? null : snap;
    this.lastWaveSnap = snap.phase === 'wave' ? snap : null;
    this.maybeRecordFinishedRun(snap, events);
    if (!isOnboardingIsolated(this.getModeIsolationState(), snap)) {
      this.onboarding.syncFromSnapshot(snap, events);
    }

    let hasStructural = false;
    let hasWaveCleared = false;
    let hasUrgentUltPreviewTrigger = false;
    let hasSoftUltPreviewTrigger = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (ev.type === 'wave_cleared' || ev.type === 'game_over') {
        if (ev.type === 'wave_cleared') hasWaveCleared = true;
        this.selectedSlot = null;
        this.selectedBench = null;
        this.scene.setSelection(null, this.hoveredSlot);
      }
      if (isStructuralHudEvent(ev)) {
        hasStructural = true;
      }
      if (isUrgentUltPreviewTriggerEvent(ev)) {
        hasUrgentUltPreviewTrigger = true;
      } else if (isSoftUltPreviewTriggerEvent(ev)) {
        hasSoftUltPreviewTrigger = true;
      }
    }

    // Pace HUD and cluster ult previews by sim ticks scaled to graphics quality (15Hz high / 10Hz medium / 7.5Hz low)
    const periodicTicks = getPeriodicUpdateTicks(curSettings.quality);
    const tickAdvance = Math.max(1, steps);
    this.hudDirtyCounter += tickAdvance;
    this.ultPreviewDirtyCounter += tickAdvance;
    const periodicHudTick = this.hudDirtyCounter >= periodicTicks;
    const periodicUltTick = this.ultPreviewDirtyCounter >= periodicTicks;

    // Throttle live codex enemy-array scanning & milestone checks off 60Hz steady-state frames while
    // still recording event-driven interrupts/achievements on the exact tick they occur.
    if (periodicHudTick || hasStructural) {
      if (this.syncLiveDiscoveries(snap, events, periodicHudTick)) {
        hasStructural = true;
      }
      this.checkLiveMilestoneToast(snap);
    }

    let refreshHudNow = hasStructural || periodicHudTick;
    const deferDenseUltPreview =
      hasSoftUltPreviewTrigger &&
      !hasUrgentUltPreviewTrigger &&
      !snap.anyBossTelegraph &&
      snap.phase === 'wave' &&
      snap.enemies.length > 60 &&
      this.lastUltPreviews.length === snap.slots.length;
    if (deferDenseUltPreview) {
      // Clear stale pre-ult previews immediately (never show outdated 破阵绝机/连招免冲 badges during the 1-tick stagger)
      // and schedule a full-board preview + HUD repaint on the very next sim tick (~16ms).
      this.invalidateUltPreviewCache(true);
      this.pendingFullUltPreviewRefresh = true;
      this.ultPreviewDirtyCounter = Math.max(0, periodicTicks - 1);
    } else {
      const runFullPendingRefresh = this.pendingFullUltPreviewRefresh && snap.phase === 'wave';
      if (
        runFullPendingRefresh ||
        periodicUltTick ||
        hasUrgentUltPreviewTrigger ||
        hasSoftUltPreviewTrigger ||
        this.lastUltPreviews.length !== snap.slots.length ||
        snap.phase !== 'wave'
      ) {
        this.ultPreviewDirtyCounter = 0;
        const allowDenseSlice =
          !runFullPendingRefresh &&
          !hasUrgentUltPreviewTrigger &&
          !hasSoftUltPreviewTrigger &&
          snap.phase === 'wave';
        this.computeUltPreviews(snap, allowDenseSlice);
        if (runFullPendingRefresh) {
          refreshHudNow = true;
        }
      }
    }
    const ultPreviews = this.lastUltPreviews;

    this.audio.playEvents(events);
    const visualDt = steps > 0 ? steps * DT : rawDt;
    this.scene.syncState(snap, events, visualDt, ultPreviews, this.lastUltTactics);

    if (refreshHudNow) {
      this.hudDirtyCounter = 0;
      this.hud.render(snap, this.hudOptions(snap, ultPreviews));
    }

    // Avoid synchronous main-thread getStateHash() + localStorage stalls during dense active waves (>40 enemies);
    // wave_cleared, pause, visibilitychange, pagehide, and destroy still persist immediately.
    if (snap.phase === 'wave') {
      if (snap.enemies.length <= 40) {
        this.activeSaveWaveTimer += steps * DT;
        if (this.activeSaveWaveTimer >= 15.0) {
          this.activeSaveWaveTimer = 0;
          this.persistActiveRunNow(snap);
        }
      }
    } else if (hasWaveCleared) {
      this.persistActiveRunNow(snap);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  destroy(): void {
    this.destroyed = true;
    this.persistActiveRunNow();
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('pagehide', this.handlePageHide);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.pwa.destroy();
    this.hud.destroy();
    this.bgm.destroy();
    this.audio.destroy();
    this.game.destroy(true);
  }
}

const mount = document.getElementById('app');
if (mount) {
  const app = new RunelineApp(mount);
  window.addEventListener('beforeunload', () => app.destroy(), { once: true });
}
