import {
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  type RecordedCommand,
  type SimCommand,
  type SimEvent,
  type SimReplay,
  type SimSnapshot,
} from '../sim';
import {
  CURRENT_BALANCE_VERSION,
  formatBalanceVersionNotice,
  resolveBalanceVersion,
} from './balanceVersion';
import {
  analyzeReplayTimeline,
  findNextJumpWave,
  type ReplayTimelineSummary,
  type WaveTimelineEntry,
} from './replayTimeline';

export type ReplaySpeed = 1 | 2 | 4;

export interface ReplayPlayerState {
  readonly currentTick: number;
  readonly totalTicks: number;
  readonly progressRatio: number;
  readonly elapsedSec: number;
  readonly totalSec: number;
  readonly speed: ReplaySpeed;
  readonly paused: boolean;
  readonly finished: boolean;
  readonly executedCommands: number;
  readonly totalCommands: number;
  readonly lastActionLabel: string;
  readonly expectedHash: string | null;
  readonly finalHash: string | null;
  readonly hashMatched: boolean | null;
  readonly label: string;
  readonly balanceVersion: number;
  readonly balanceVersionMismatch: boolean;
  readonly balanceVersionNotice: string | null;
}

export interface ReplayAdvanceResult {
  readonly stepsRun: number;
  readonly events: SimEvent[];
  readonly commandsExecuted: number;
  readonly justFinished: boolean;
}

function describeCommand(cmd: SimCommand, snapAfter: SimSnapshot): string {
  switch (cmd.type) {
    case 'pick_draft_hero':
      return `开局点将 · ${HERO_DEFS[cmd.heroId]?.name ?? cmd.heroId}`;
    case 'start_wave':
      return `开启第 ${snapAfter.wave} 波`;
    case 'swap_slot':
      return `调阵换位 · #${cmd.fromSlot + 1} ⇄ #${cmd.toSlot + 1}`;
    case 'deploy_bench':
      return `备战上阵 · 符位 #${cmd.slotIndex + 1}`;
    case 'move_to_bench':
      return `移回备战 · 符位 #${cmd.slotIndex + 1}`;
    case 'recruit_hero':
      return `招募英雄 · ${HERO_DEFS[cmd.heroId]?.name ?? cmd.heroId}`;
    case 'pick_reward':
      return `三选一 · 第 ${cmd.choiceIndex + 1} 项`;
    case 'reroll_reward':
      return '重随三选一';
    case 'skip_reward':
      return '跳过三选一';
    case 'enter_endless':
      return '续战无尽余潮';
    case 'cast_ult': {
      const h = snapAfter.slots[cmd.slotIndex];
      const name = h ? HERO_DEFS[h.id].name : `#${cmd.slotIndex + 1}`;
      return `手动大招 · ${name} [#${cmd.slotIndex + 1}]`;
    }
  }
}

/**
 * Deterministic real-time spectator playback controller for any validated SimReplay.
 * Mirrors RunelineSim.replay() tick-for-tick so live watched playback produces the
 * exact bit-identical final stateHash while supporting 1x/2x/4x speed, pause,
 * jump-to-next-wave, timeline seeking, and instant restart.
 */
export class ReplayPlayer {
  private readonly replay: SimReplay;
  private readonly orderedCommands: readonly RecordedCommand[];
  private readonly expectedHash: string | null;
  private readonly label: string;
  private readonly balanceVersion: number;
  private readonly balanceVersionNotice: string | null;
  private readonly balanceVersionMismatch: boolean;
  private sim!: RunelineSim;
  private cursor = 0;
  private currentTick = 0;
  private speed: ReplaySpeed = 1;
  private paused = false;
  private finished = false;
  private lastActionLabel = '回放就绪';
  private finalHash: string | null = null;
  private hashMatched: boolean | null = null;
  private cachedTimeline: ReplayTimelineSummary | null = null;

  constructor(
    replay: SimReplay,
    expectedHash?: string,
    label = '',
    balanceVersion?: number,
    precomputedTimeline?: ReplayTimelineSummary | null,
  ) {
    if (!Number.isInteger(replay.totalTicks) || replay.totalTicks < 0) {
      throw new RangeError(`Invalid replay totalTicks: ${replay.totalTicks}`);
    }
    this.replay = replay;
    this.expectedHash = expectedHash === undefined ? null : expectedHash.trim();
    this.label = label;
    this.balanceVersion = resolveBalanceVersion(
      balanceVersion ?? replay.options?.balanceVersion ?? CURRENT_BALANCE_VERSION,
    );
    this.balanceVersionNotice = formatBalanceVersionNotice(this.balanceVersion);
    this.balanceVersionMismatch = this.balanceVersionNotice !== null;
    this.cachedTimeline =
      precomputedTimeline && precomputedTimeline.totalTicks === replay.totalTicks
        ? precomputedTimeline
        : null;
    const ordered = [...replay.commands].sort((a, b) => a.tick - b.tick);
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i]!.tick;
      if (!Number.isInteger(t) || t < 0 || t > replay.totalTicks) {
        throw new RangeError(`Invalid replay command tick: ${t}`);
      }
    }
    this.orderedCommands = ordered;
    this.resetInternal();
  }

  private resetInternal(): void {
    this.sim = new RunelineSim(this.replay.seed, {
      ...this.replay.options,
      balanceVersion: this.balanceVersion,
    });
    this.cursor = 0;
    this.currentTick = 0;
    this.finished = false;
    this.finalHash = null;
    this.hashMatched = null;
    this.lastActionLabel = '回放开局';

    // Apply all tick-0 commands (draft picks, initial swaps, wave 1 start) identically to RunelineSim.replay()
    this.applyCommandsAtCurrentTick(true);
    if (this.replay.totalTicks === 0) {
      this.finalizePlayback();
    }
  }

  private applyCommandsAtCurrentTick(recordLabel: boolean): { executed: number; startedWave: boolean } {
    let executed = 0;
    let startedWave = false;
    while (
      this.cursor < this.orderedCommands.length &&
      this.orderedCommands[this.cursor]!.tick === this.currentTick
    ) {
      const cmd = this.orderedCommands[this.cursor]!.command;
      const accepted = this.sim.issueCommand(cmd);
      if (accepted && cmd.type === 'start_wave') startedWave = true;
      this.cursor += 1;
      executed += 1;
      if (recordLabel) {
        this.lastActionLabel = describeCommand(cmd, this.sim.getRenderSnapshot());
      }
    }
    return { executed, startedWave };
  }

  private finalizePlayback(): void {
    this.finished = true;
    this.finalHash = this.sim.getStateHash();
    if (this.expectedHash === null) {
      this.hashMatched = null;
      this.lastActionLabel = '回放完毕（未校验哈希）';
      return;
    }
    this.hashMatched = this.expectedHash.length > 0 && this.finalHash === this.expectedHash;
    this.lastActionLabel = this.hashMatched
      ? '回放完毕 · 哈希校验一致 ✓'
      : this.balanceVersionMismatch
        ? '回放完毕 · 跨版本结果差异（非故障）'
        : '回放完毕 · 哈希不匹配 ✗';
  }

  getSim(): RunelineSim {
    return this.sim;
  }

  getReplay(): SimReplay {
    return this.replay;
  }

  getSnapshot(): SimSnapshot {
    return this.sim.getSnapshot();
  }

  /**
   * Lazily computes and caches the full deterministic per-wave battle timeline
   * (leaks, HP loss, boss interrupts, ult timing breakdown) for this replay.
   */
  getTimeline(): ReplayTimelineSummary {
    if (!this.cachedTimeline) {
      this.cachedTimeline = analyzeReplayTimeline(this.replay, this.balanceVersion);
    }
    return this.cachedTimeline;
  }

  getState(): ReplayPlayerState {
    const totalTicks = this.replay.totalTicks;
    return {
      currentTick: this.currentTick,
      totalTicks,
      progressRatio: totalTicks > 0 ? Math.min(1, this.currentTick / totalTicks) : 1,
      elapsedSec: this.currentTick / TICK_RATE,
      totalSec: totalTicks / TICK_RATE,
      speed: this.speed,
      paused: this.paused,
      finished: this.finished,
      executedCommands: this.cursor,
      totalCommands: this.orderedCommands.length,
      lastActionLabel: this.lastActionLabel,
      expectedHash: this.expectedHash,
      finalHash: this.finalHash,
      hashMatched: this.hashMatched,
      label: this.label,
      balanceVersion: this.balanceVersion,
      balanceVersionMismatch: this.balanceVersionMismatch,
      balanceVersionNotice: this.balanceVersionNotice,
    };
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  togglePaused(): boolean {
    if (this.finished) {
      this.restart();
      this.paused = false;
      return false;
    }
    this.paused = !this.paused;
    return this.paused;
  }

  setSpeed(speed: ReplaySpeed): void {
    this.speed = speed;
  }

  cycleSpeed(): ReplaySpeed {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
    return this.speed;
  }

  restart(): SimEvent[] {
    this.resetInternal();
    this.paused = false;
    return this.sim.drainEvents();
  }

  /**
   * Advances playback by up to `maxSteps` deterministic 60Hz ticks, executing recorded commands
   * at their exact ticks and returning drained events for live BattleScene/Audio sync.
   */
  advanceTicks(maxSteps: number): ReplayAdvanceResult {
    const safeSteps = Number.isFinite(maxSteps) ? Math.floor(maxSteps) : 0;
    if (this.paused || this.finished || safeSteps <= 0) {
      return { stepsRun: 0, events: [], commandsExecuted: 0, justFinished: false };
    }
    const targetSteps = Math.min(safeSteps, this.replay.totalTicks - this.currentTick);
    let stepsRun = 0;
    let commandsExecuted = 0;
    for (let i = 0; i < targetSteps; i++) {
      this.sim.step(1);
      this.currentTick += 1;
      stepsRun += 1;
      commandsExecuted += this.applyCommandsAtCurrentTick(true).executed;
    }
    const events = this.sim.drainEvents();
    let justFinished = false;
    if (this.currentTick >= this.replay.totalTicks && !this.finished) {
      this.finalizePlayback();
      justFinished = true;
    }
    return { stepsRun, events, commandsExecuted, justFinished };
  }

  /**
   * Fast-forwards cleanly to the start of the upcoming combat wave (or end of replay).
   * - If currently in `draft`/`prep`/`reward`, stops at the start of `startWave` (>= startWave).
   * - If currently in `wave`, stops at the start of the next wave (> startWave).
   * Drains skipped ticks before stepping so only the landing tick's events are returned.
   */
  jumpToNextWave(): ReplayAdvanceResult {
    if (this.finished) {
      return { stepsRun: 0, events: [], commandsExecuted: 0, justFinished: false };
    }
    const startPhase = this.sim.getPhase();
    const startWave = this.sim.getSnapshot().wave;
    let stepsRun = 0;
    let commandsExecuted = 0;
    while (this.currentTick < this.replay.totalTicks) {
      // Drain prior skipped-tick events before stepping so BattleScene/Audio receive ONLY the landing tick's events
      this.sim.drainEvents();
      this.sim.step(1);
      this.currentTick += 1;
      stepsRun += 1;
      const applied = this.applyCommandsAtCurrentTick(false);
      commandsExecuted += applied.executed;
      if (applied.startedWave && this.sim.getPhase() === 'wave') {
        const snap = this.sim.getSnapshot();
        const reachedTarget = startPhase !== 'wave' ? snap.wave >= startWave : snap.wave > startWave;
        if (reachedTarget) {
          this.lastActionLabel = `跳转至第 ${snap.wave} 波`;
          break;
        }
      }
    }
    const events = this.sim.drainEvents();
    let justFinished = false;
    if (this.currentTick >= this.replay.totalTicks && !this.finished) {
      this.finalizePlayback();
      justFinished = true;
    }
    return { stepsRun, events, commandsExecuted, justFinished };
  }

  /**
   * Seeks bit-exactly to any tick in [0, totalTicks] by fast-forwarding from current tick
   * (or from tick 0 when seeking backward), returning only landing-tick events.
   */
  seekToTick(rawTargetTick: number, customActionLabel?: string): ReplayAdvanceResult {
    const clamped = Math.max(
      0,
      Math.min(this.replay.totalTicks, Math.round(Number.isFinite(rawTargetTick) ? rawTargetTick : 0)),
    );
    const rewound = clamped < this.currentTick;
    if (rewound) {
      this.resetInternal();
    }
    let stepsRun = 0;
    let commandsExecuted = 0;
    while (this.currentTick < clamped) {
      this.sim.drainEvents();
      this.sim.step(1);
      this.currentTick += 1;
      stepsRun += 1;
      commandsExecuted += this.applyCommandsAtCurrentTick(false).executed;
    }
    const events = this.sim.drainEvents();
    let justFinished = false;
    if (this.currentTick >= this.replay.totalTicks) {
      if (!this.finished) {
        this.finalizePlayback();
        justFinished = true;
      }
    } else {
      const snap = this.sim.getSnapshot();
      this.lastActionLabel = customActionLabel ?? `定位至第 ${snap.wave} 波`;
    }
    return { stepsRun, events, commandsExecuted, justFinished };
  }

  /**
   * Jumps bit-exactly to the start tick of a specific combat wave number.
   */
  jumpToWave(waveNumber: number): {
    readonly result: ReplayAdvanceResult;
    readonly target: WaveTimelineEntry | null;
  } {
    const target = this.getTimeline().waves.find((w) => w.wave === waveNumber) ?? null;
    if (!target) {
      return {
        result: { stepsRun: 0, events: [], commandsExecuted: 0, justFinished: false },
        target: null,
      };
    }
    const tag = target.defeatedHere
      ? '（失守波）'
      : target.hpLost > 0
        ? `（掉血 -${target.hpLost} 命）`
        : target.isBossWave && target.bossName
          ? `（首领·${target.bossName}）`
          : '';
    const result = this.seekToTick(target.startTick, `跳至第 ${target.wave} 波${tag}`);
    return { result, target };
  }

  /**
   * Cycles to the next wave with HP loss / defeat (wrapping to the first problem wave).
   */
  jumpToNextProblemWave(): {
    readonly result: ReplayAdvanceResult;
    readonly target: WaveTimelineEntry | null;
  } {
    const timeline = this.getTimeline();
    const snap = this.sim.getSnapshot();
    const target = findNextJumpWave(timeline.problemWaves, this.currentTick, snap.wave, snap.phase);
    if (!target) {
      return {
        result: { stepsRun: 0, events: [], commandsExecuted: 0, justFinished: false },
        target: null,
      };
    }
    const suffix = target.defeatedHere
      ? target.hpLost > 0
        ? `（掉血 -${target.hpLost} 命 · 失守）`
        : '（失守波）'
      : `（掉血 -${target.hpLost} 命）`;
    const result = this.seekToTick(target.startTick, `跳至问题波 W${target.wave}${suffix}`);
    return { result, target };
  }

  /**
   * Cycles to the next Boss wave (used when a run is flawless with 0 HP lost).
   */
  jumpToNextBossWave(): {
    readonly result: ReplayAdvanceResult;
    readonly target: WaveTimelineEntry | null;
  } {
    const timeline = this.getTimeline();
    const snap = this.sim.getSnapshot();
    const target = findNextJumpWave(timeline.bossWaves, this.currentTick, snap.wave, snap.phase);
    if (!target) {
      return {
        result: { stepsRun: 0, events: [], commandsExecuted: 0, justFinished: false },
        target: null,
      };
    }
    const bossLabel = target.bossName ? ` · ${target.bossName}` : '';
    const result = this.seekToTick(target.startTick, `跳至首领波 W${target.wave}${bossLabel}`);
    return { result, target };
  }
}
