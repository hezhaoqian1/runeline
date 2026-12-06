import {
  ENEMY_DEFS,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  getPuzzleDef,
  getWaveDef,
  type GamePhase,
  type RecordedCommand,
  type RunelineSimOptions,
  type SimEvent,
  type SimReplay,
} from '../sim';
import { isValidBalanceVersion } from './balanceVersion';

export interface WaveTimelineEntry {
  readonly wave: number;
  readonly name: string;
  readonly startTick: number;
  readonly endTick: number;
  readonly durationSec: number;
  readonly isBossWave: boolean;
  readonly bossName: string | null;
  readonly cleared: boolean;
  readonly defeatedHere: boolean;
  readonly startBaseHp: number;
  readonly endBaseHp: number;
  readonly hpLost: number;
  readonly enemiesLeaked: number;
  readonly firstLeakTick: number | null;
  readonly bossInterrupts: number;
  readonly bossSkillsUninterrupted: number;
  readonly bossHpShock: number;
  readonly kills: number;
  readonly ultCasts: number;
  readonly perfectUlts: number;
  readonly earlyUlts: number;
  readonly conflictUlts: number;
}

export interface ReplayTimelineSummary {
  readonly waves: readonly WaveTimelineEntry[];
  readonly totalTicks: number;
  readonly totalHpLost: number;
  readonly totalLeaks: number;
  readonly totalBossInterrupts: number;
  readonly totalBossSkillsUninterrupted: number;
  readonly problemWaves: readonly WaveTimelineEntry[];
  readonly bossWaves: readonly WaveTimelineEntry[];
  readonly firstProblemWave: WaveTimelineEntry | null;
  readonly worstProblemWave: WaveTimelineEntry | null;
}

interface MutableWaveEntry {
  wave: number;
  name: string;
  startTick: number;
  endTick: number;
  isBossWave: boolean;
  bossName: string | null;
  cleared: boolean;
  defeatedHere: boolean;
  startBaseHp: number;
  endBaseHp: number;
  hpLost: number;
  enemiesLeaked: number;
  firstLeakTick: number | null;
  bossInterrupts: number;
  bossSkillsUninterrupted: number;
  bossHpShock: number;
  kills: number;
  ultCasts: number;
  perfectUlts: number;
  earlyUlts: number;
  conflictUlts: number;
}

const EMPTY_TIMELINE: ReplayTimelineSummary = Object.freeze({
  waves: Object.freeze([]),
  totalTicks: 0,
  totalHpLost: 0,
  totalLeaks: 0,
  totalBossInterrupts: 0,
  totalBossSkillsUninterrupted: 0,
  problemWaves: Object.freeze([]),
  bossWaves: Object.freeze([]),
  firstProblemWave: null,
  worstProblemWave: null,
});

const ANALYZE_STEP_CHUNK = 240;

export function lookupWaveBossName(
  options: RunelineSimOptions | undefined,
  wave: number,
): string | null {
  if (!Number.isInteger(wave) || wave < 1) return null;
  let groups: readonly { readonly enemyId: keyof typeof ENEMY_DEFS }[] | undefined;
  if (options?.puzzleId) {
    groups = getPuzzleDef(options.puzzleId)?.waves[wave - 1]?.groups;
  } else {
    const waveSet = options?.waveSet ?? 'm0';
    const def = getWaveDef(waveSet, wave) ?? (wave > 30 ? generateEndlessWave(wave) : undefined);
    groups = def?.groups;
  }
  if (!groups) return null;
  for (let i = 0; i < groups.length; i++) {
    const enemyDef = ENEMY_DEFS[groups[i]!.enemyId];
    if (enemyDef?.isBoss) {
      return enemyDef.name;
    }
  }
  return null;
}

/**
 * Deterministic event-driven per-wave battle timeline collector.
 * Produces identical `ReplayTimelineSummary` output whether fed incrementally from
 * live `sim.drainEvents()` or batched across `analyzeReplayTimeline(replay)`.
 */
export class WaveTimelineCollector {
  private readonly options?: RunelineSimOptions;
  private readonly entries: MutableWaveEntry[] = [];
  private active: MutableWaveEntry | null = null;
  private currentBaseHp: number;

  constructor(initialBaseHp: number, options?: RunelineSimOptions) {
    this.currentBaseHp = Math.max(0, Math.round(initialBaseHp));
    this.options = options;
  }

  /**
   * Synchronizes base HP across inter-wave effects (e.g. Endless Pacts or repairs)
   * when no wave is currently active.
   */
  syncBaseHp(baseHp: number): void {
    if (!Number.isFinite(baseHp)) return;
    if (this.active === null) {
      this.currentBaseHp = Math.max(0, Math.round(baseHp));
    }
  }

  ingestEvents(events: readonly SimEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'wave_started': {
          if (this.active && this.active.wave !== ev.wave) {
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
            this.active = null;
          }
          const bossName = lookupWaveBossName(this.options, ev.wave);
          const entry: MutableWaveEntry = {
            wave: ev.wave,
            name: ev.name,
            startTick: ev.tick,
            endTick: ev.tick,
            isBossWave: bossName !== null,
            bossName,
            cleared: false,
            defeatedHere: false,
            startBaseHp: this.currentBaseHp,
            endBaseHp: this.currentBaseHp,
            hpLost: 0,
            enemiesLeaked: 0,
            firstLeakTick: null,
            bossInterrupts: 0,
            bossSkillsUninterrupted: 0,
            bossHpShock: 0,
            kills: 0,
            ultCasts: 0,
            perfectUlts: 0,
            earlyUlts: 0,
            conflictUlts: 0,
          };
          this.entries.push(entry);
          this.active = entry;
          break;
        }
        case 'enemy_leaked': {
          const rawLoss = Math.max(0, Math.round(ev.damage));
          const nextHp = Math.max(0, Math.round(ev.remainingHp));
          const hpLoss = Math.min(rawLoss, Math.max(0, this.currentBaseHp - nextHp));
          this.currentBaseHp = nextHp;
          if (this.active) {
            this.active.enemiesLeaked += 1;
            this.active.hpLost += hpLoss;
            if (this.active.firstLeakTick === null) {
              this.active.firstLeakTick = ev.tick;
            }
            this.active.endBaseHp = this.currentBaseHp;
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'boss_skill': {
          const rawShock = Math.max(0, Math.round(ev.gateHpShock ?? 0));
          const shock = Math.min(rawShock, this.currentBaseHp);
          if (shock > 0) {
            this.currentBaseHp = Math.max(0, this.currentBaseHp - shock);
          }
          if (this.active) {
            this.active.isBossWave = true;
            if (!this.active.bossName) {
              this.active.bossName = ENEMY_DEFS[ev.enemyType]?.name ?? null;
            }
            this.active.bossSkillsUninterrupted += 1;
            if (shock > 0) {
              this.active.bossHpShock += shock;
              this.active.hpLost += shock;
              this.active.endBaseHp = this.currentBaseHp;
            }
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'boss_interrupted': {
          if (this.active) {
            this.active.isBossWave = true;
            if (!this.active.bossName) {
              this.active.bossName = ENEMY_DEFS[ev.enemyType]?.name ?? null;
            }
            this.active.bossInterrupts += 1;
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'enemy_killed': {
          if (this.active) {
            this.active.kills += 1;
            const eDef = ENEMY_DEFS[ev.enemyType];
            if (eDef?.isBoss) {
              this.active.isBossWave = true;
              if (!this.active.bossName) this.active.bossName = eDef.name;
            }
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'ult_cast': {
          if (this.active) {
            this.active.ultCasts += 1;
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'ult_impact': {
          if (this.active) {
            if (ev.ultConflict) {
              this.active.conflictUlts += 1;
            } else if (ev.timingGrade === 'perfect') {
              this.active.perfectUlts += 1;
            } else if (ev.timingGrade === 'early') {
              this.active.earlyUlts += 1;
            }
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
          }
          break;
        }
        case 'wave_cleared': {
          this.currentBaseHp = Math.max(0, Math.round(ev.baseHp));
          if (this.active && this.active.wave === ev.wave) {
            this.active.cleared = true;
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
            this.active.endBaseHp = this.currentBaseHp;
            this.active = null;
          }
          break;
        }
        case 'game_over': {
          this.currentBaseHp = Math.max(0, Math.round(ev.baseHp));
          if (this.active) {
            if (!ev.victory) {
              this.active.defeatedHere = true;
            }
            this.active.endTick = Math.max(this.active.endTick, ev.tick);
            this.active.endBaseHp = this.currentBaseHp;
            this.active = null;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  build(
    totalTicks: number,
    finalBaseHp?: number,
    finalPhase?: GamePhase,
  ): ReplayTimelineSummary {
    const safeTotalTicks = Math.max(0, Math.round(Number.isFinite(totalTicks) ? totalTicks : 0));
    if (this.entries.length === 0) {
      return { ...EMPTY_TIMELINE, totalTicks: safeTotalTicks };
    }

    const waves: WaveTimelineEntry[] = [];
    const problemWaves: WaveTimelineEntry[] = [];
    const bossWaves: WaveTimelineEntry[] = [];
    let totalHpLost = 0;
    let totalLeaks = 0;
    let totalBossInterrupts = 0;
    let totalBossSkillsUninterrupted = 0;
    let worstProblemWave: WaveTimelineEntry | null = null;

    for (let i = 0; i < this.entries.length; i++) {
      const m = this.entries[i]!;
      const isOpenActive = m === this.active;
      const endTick = isOpenActive ? Math.max(m.endTick, safeTotalTicks) : m.endTick;
      const endBaseHp =
        isOpenActive && finalBaseHp !== undefined
          ? Math.max(0, Math.round(finalBaseHp))
          : m.endBaseHp;
      const defeatedHere = m.defeatedHere || (isOpenActive && finalPhase === 'defeat');
      const durationSec = Math.max(0, endTick - m.startTick) / TICK_RATE;

      const entry: WaveTimelineEntry = {
        wave: m.wave,
        name: m.name,
        startTick: m.startTick,
        endTick,
        durationSec,
        isBossWave: m.isBossWave,
        bossName: m.bossName,
        cleared: m.cleared,
        defeatedHere,
        startBaseHp: m.startBaseHp,
        endBaseHp,
        hpLost: m.hpLost,
        enemiesLeaked: m.enemiesLeaked,
        firstLeakTick: m.firstLeakTick,
        bossInterrupts: m.bossInterrupts,
        bossSkillsUninterrupted: m.bossSkillsUninterrupted,
        bossHpShock: m.bossHpShock,
        kills: m.kills,
        ultCasts: m.ultCasts,
        perfectUlts: m.perfectUlts,
        earlyUlts: m.earlyUlts,
        conflictUlts: m.conflictUlts,
      };
      waves.push(entry);

      totalHpLost += entry.hpLost;
      totalLeaks += entry.enemiesLeaked;
      totalBossInterrupts += entry.bossInterrupts;
      totalBossSkillsUninterrupted += entry.bossSkillsUninterrupted;

      if (entry.isBossWave) {
        bossWaves.push(entry);
      }
      if (entry.hpLost > 0 || entry.defeatedHere) {
        problemWaves.push(entry);
        if (
          worstProblemWave === null ||
          entry.hpLost > worstProblemWave.hpLost ||
          (entry.hpLost === worstProblemWave.hpLost &&
            entry.defeatedHere &&
            !worstProblemWave.defeatedHere)
        ) {
          worstProblemWave = entry;
        }
      }
    }

    return {
      waves,
      totalTicks: safeTotalTicks,
      totalHpLost,
      totalLeaks,
      totalBossInterrupts,
      totalBossSkillsUninterrupted,
      problemWaves,
      bossWaves,
      firstProblemWave: problemWaves[0] ?? null,
      worstProblemWave,
    };
  }
}

/**
 * Replays a validated `SimReplay` in fast event-only chunks to build both a live
 * `WaveTimelineCollector` (useful when restoring a mid-run save) and its summary.
 */
export function collectTimelineFromReplay(
  replay: SimReplay,
  balanceVersion?: number,
): {
  readonly collector: WaveTimelineCollector;
  readonly summary: ReplayTimelineSummary;
} {
  if (
    RunelineSim.validateReplayPayload(replay) !== null ||
    (balanceVersion !== undefined && !isValidBalanceVersion(balanceVersion))
  ) {
    const emptyCollector = new WaveTimelineCollector(0);
    return { collector: emptyCollector, summary: EMPTY_TIMELINE };
  }

  const ordered: RecordedCommand[] = [...replay.commands].sort((a, b) => a.tick - b.tick);
  const effectiveBv = balanceVersion ?? replay.options?.balanceVersion;
  const simOpts =
    effectiveBv !== undefined ? { ...replay.options, balanceVersion: effectiveBv } : replay.options;
  const sim = new RunelineSim(replay.seed, simOpts);
  const initSnap = sim.getSnapshot();
  const collector = new WaveTimelineCollector(initSnap.baseHp, replay.options);

  let cursor = 0;
  let currentTick = 0;
  const applyAtTick = (tick: number): void => {
    let appliedInterWave = false;
    while (cursor < ordered.length && ordered[cursor]!.tick === tick) {
      const cmd = ordered[cursor]!.command;
      sim.issueCommand(cmd);
      if (cmd.type === 'pick_reward' || cmd.type === 'enter_endless') {
        appliedInterWave = true;
      }
      cursor += 1;
    }
    const evs = sim.drainEvents();
    if (appliedInterWave) {
      collector.syncBaseHp(sim.getSnapshot().baseHp);
    }
    if (evs.length > 0) {
      collector.ingestEvents(evs);
    }
  };

  applyAtTick(0);

  while (currentTick < replay.totalTicks) {
    const nextCmdTick =
      cursor < ordered.length ? ordered[cursor]!.tick : replay.totalTicks;
    const targetTick = Math.min(replay.totalTicks, nextCmdTick);
    while (currentTick < targetTick) {
      const batch = Math.min(ANALYZE_STEP_CHUNK, targetTick - currentTick);
      sim.step(batch);
      currentTick += batch;
      const evs = sim.drainEvents();
      if (evs.length > 0) {
        collector.ingestEvents(evs);
      }
    }
    if (currentTick === nextCmdTick && cursor < ordered.length) {
      applyAtTick(currentTick);
    }
  }

  const finalSnap = sim.getSnapshot();
  return {
    collector,
    summary: collector.build(replay.totalTicks, finalSnap.baseHp, finalSnap.phase),
  };
}

export function analyzeReplayTimeline(
  replay: SimReplay,
  balanceVersion?: number,
): ReplayTimelineSummary {
  return collectTimelineFromReplay(replay, balanceVersion).summary;
}

/**
 * Selects the next jump target wave ahead of the current playback position,
 * wrapping cleanly back to `candidates[0]` after the last entry.
 */
export function findNextJumpWave(
  candidates: readonly WaveTimelineEntry[],
  currentTick: number,
  currentWave: number,
  phase: GamePhase,
): WaveTimelineEntry | null {
  if (candidates.length === 0) return null;
  for (let i = 0; i < candidates.length; i++) {
    const w = candidates[i]!;
    if (phase === 'draft' && w.wave >= 1) {
      return w;
    }
    if (w.wave > currentWave || (w.wave === currentWave && currentTick < w.startTick)) {
      return w;
    }
  }
  return candidates[0]!;
}
