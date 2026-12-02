import { describe, expect, it } from 'vitest';
import {
  RunelineSim,
  TICK_RATE,
  type SimReplay,
} from '../../src/sim';
import {
  WaveTimelineCollector,
  analyzeReplayTimeline,
  findNextJumpWave,
  lookupWaveBossName,
} from '../../src/meta/replayTimeline';
import { ReplayPlayer } from '../../src/meta/replayPlayer';
import { renderWaveTimelineHtml } from '../../src/ui/hud';

function runSimWithLiveCollector(sim: RunelineSim, maxTicks: number, castUlts = false) {
  const initSnap = sim.getSnapshot();
  const collector = new WaveTimelineCollector(initSnap.baseHp, sim.exportReplay().options);
  let ticks = 0;
  while (ticks < maxTicks) {
    const snap = sim.getSnapshot();
    if (snap.phase === 'victory' || snap.phase === 'defeat') break;
    if (snap.phase === 'prep') {
      sim.issueCommand({ type: 'start_wave' });
      const evs = sim.drainEvents();
      collector.ingestEvents(evs);
    } else if (snap.phase === 'reward') {
      sim.issueCommand({ type: 'pick_reward', choiceIndex: 0 });
      const evs = sim.drainEvents();
      collector.ingestEvents(evs);
      collector.syncBaseHp(sim.getSnapshot().baseHp);
    } else if (snap.phase === 'wave') {
      if (castUlts) {
        for (let slot = 0; slot < snap.slots.length; slot++) {
          const h = snap.slots[slot];
          if (!h || h.energy < h.maxEnergy) continue;
          const prev = sim.previewUlt(slot);
          if (prev && (prev.willInterruptBoss || prev.grade === 'perfect')) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: slot });
          }
        }
      }
      sim.step(10);
      ticks += 10;
      const evs = sim.drainEvents();
      if (evs.length > 0) collector.ingestEvents(evs);
    } else {
      break;
    }
  }
  const finalSnap = sim.getSnapshot();
  return {
    liveSummary: collector.build(finalSnap.tick, finalSnap.baseHp, finalSnap.phase),
    replay: sim.exportReplay(),
    stateHash: sim.getStateHash(),
    finalSnap,
  };
}

describe('M15-2: Per-wave battle timeline & ReplayPlayer jump-to-wave/problem-wave', () => {
  it('produces bit-identical per-wave summaries from live WaveTimelineCollector vs batch analyzeReplayTimeline', () => {
    // 1-hero M0 run guarantees leaks across multiple waves so problemWaves & worstProblemWave are exercised
    const sim = new RunelineSim(150201, {
      starterHeroes: ['jinge'],
      waveSet: 'm0',
      enableDraft: false,
      enableRewards: false,
    });
    const { liveSummary, replay, finalSnap } = runSimWithLiveCollector(sim, TICK_RATE * 180, true);
    const batchSummary = analyzeReplayTimeline(replay);

    expect(batchSummary.waves.length).toBeGreaterThanOrEqual(2);
    expect(batchSummary).toEqual(liveSummary);
    expect(batchSummary.totalLeaks).toBe(finalSnap.stats.enemiesLeaked);
    expect(batchSummary.totalHpLost).toBeGreaterThan(0);
    expect(batchSummary.problemWaves.length).toBeGreaterThanOrEqual(1);
    expect(batchSummary.worstProblemWave).not.toBeNull();
    expect(batchSummary.firstProblemWave).toBe(batchSummary.problemWaves[0]);
  });

  it('tracks Boss waves, Boss interrupts, and Ascension Boss gateHpShock accurately on Puzzle #3', () => {
    expect(lookupWaveBossName({ puzzleId: 'pz_03_boss_interrupt' }, 1)).toBe('镇崖石王');

    // Passive run: Boss casts uninterrupted skill (causing gateHpShock / shield shock) and eventually defeats gate
    const passiveSim = new RunelineSim(130303, { puzzleId: 'pz_03_boss_interrupt' });
    const passiveRes = runSimWithLiveCollector(passiveSim, TICK_RATE * 120, false);
    const passiveTl = analyzeReplayTimeline(passiveRes.replay);
    expect(passiveTl).toEqual(passiveRes.liveSummary);
    expect(passiveTl.waves).toHaveLength(1);
    expect(passiveTl.waves[0]!.isBossWave).toBe(true);
    expect(passiveTl.waves[0]!.bossName).toBe('镇崖石王');
    expect(passiveTl.waves[0]!.bossSkillsUninterrupted).toBeGreaterThanOrEqual(1);
    expect(passiveTl.problemWaves).toHaveLength(1);
    expect(passiveTl.bossWaves).toHaveLength(1);

    // Active boss-interrupt run: interrupts Boss telegraph and wins with 0 HP lost
    const winSim = new RunelineSim(130303, { puzzleId: 'pz_03_boss_interrupt' });
    winSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 90; t++) {
      const snap = winSim.getSnapshot();
      if (snap.phase === 'victory' || snap.phase === 'defeat') break;
      for (let s = 0; s < snap.slots.length; s++) {
        const h = snap.slots[s];
        if (!h || h.energy < h.maxEnergy) continue;
        const p = winSim.previewUlt(s);
        if (p && (p.willInterruptBoss || p.grade === 'perfect')) {
          winSim.issueCommand({ type: 'cast_ult', slotIndex: s });
        }
      }
      winSim.step(1);
    }
    const winSnap = winSim.getSnapshot();
    const winTl = analyzeReplayTimeline(winSim.exportReplay());
    expect(winTl.waves).toHaveLength(1);
    expect(winTl.waves[0]!.isBossWave).toBe(true);
    expect(winTl.totalBossInterrupts).toBeGreaterThanOrEqual(1);
    if (winSnap.phase === 'victory' && winSnap.baseHp === winSnap.maxBaseHp) {
      expect(winTl.totalHpLost).toBe(0);
      expect(winTl.problemWaves).toHaveLength(0);
    }
  });

  it('caches timeline on ReplayPlayer, cycles problem/boss waves cleanly, and preserves bit-exact final stateHash after jumps', () => {
    // 2-hero M0 run (with ults) reaches later waves & leaks on multiple waves
    const sim = new RunelineSim(150203, {
      starterHeroes: ['jinge', 'linyan'],
      waveSet: 'm0',
      enableDraft: false,
      enableRewards: false,
    });
    const { replay, stateHash } = runSimWithLiveCollector(sim, TICK_RATE * 200, true);
    const player = new ReplayPlayer(replay, stateHash, '分波测试');

    const tl1 = player.getTimeline();
    const tl2 = player.getTimeline();
    expect(tl1).toBe(tl2); // lazily computed & cached
    expect(tl1.waves.length).toBeGreaterThanOrEqual(2);

    // Jump to Wave 2 directly
    const w2 = tl1.waves[1]!;
    const j2 = player.jumpToWave(w2.wave);
    expect(j2.target?.wave).toBe(w2.wave);
    expect(player.getState().currentTick).toBe(w2.startTick);
    expect(player.getSnapshot().wave).toBe(w2.wave);

    // Jump backward to Wave 1 via jumpToWave
    const w1 = tl1.waves[0]!;
    const j1 = player.jumpToWave(w1.wave);
    expect(j1.target?.wave).toBe(w1.wave);
    expect(player.getState().currentTick).toBe(w1.startTick);

    // Cycle problem waves (or boss waves if flawless) and verify wrap-around
    if (tl1.problemWaves.length > 0) {
      const visited: number[] = [];
      for (let i = 0; i < tl1.problemWaves.length + 1; i++) {
        const res = player.jumpToNextProblemWave();
        expect(res.target).not.toBeNull();
        visited.push(res.target!.wave);
      }
      expect(visited[visited.length - 1]).toBe(visited[0]); // wrapped cleanly
    } else if (tl1.bossWaves.length > 0) {
      const res = player.jumpToNextBossWave();
      expect(res.target?.isBossWave).toBe(true);
    }

    // Advance from arbitrary jumped position to end and confirm bit-exact stateHash!
    player.advanceTicks(replay.totalTicks + 10);
    const finalState = player.getState();
    expect(finalState.finished).toBe(true);
    expect(finalState.hashMatched).toBe(true);
    expect(finalState.finalHash).toBe(stateHash);
  });

  it('renders interactive wave timeline HTML safely and handles invalid/empty replays gracefully', () => {
    const empty = analyzeReplayTimeline({
      seed: Number.NaN,
      totalTicks: -1,
      commands: [],
    } as unknown as SimReplay);
    expect(empty.waves).toEqual([]);
    expect(renderWaveTimelineHtml(empty, 'end')).toBe('');

    const sim = new RunelineSim(150209, {
      starterHeroes: ['jinge'],
      waveSet: 'm0',
      enableDraft: false,
      enableRewards: false,
    });
    const { liveSummary, finalSnap } = runSimWithLiveCollector(sim, TICK_RATE * 300, false);
    expect(finalSnap.phase).toBe('defeat');
    // Overkill leak clamping: totalHpLost across a defeat run without heals never exceeds starting maxBaseHp
    expect(liveSummary.totalHpLost).toBe(finalSnap.maxBaseHp);

    const endHtml = renderWaveTimelineHtml(liveSummary, 'end');
    expect(endHtml).toContain('data-role="wave-timeline-section"');
    expect(endHtml).toContain('data-jump-wave-tick=');
    expect(endHtml).toContain('复盘最大掉血波');
    expect(endHtml).toContain('is-leak');
    expect(endHtml).toContain('is-defeat');

    const activeWave = liveSummary.waves[0]!.wave;
    const replayHtml = renderWaveTimelineHtml(liveSummary, 'replay', activeWave);
    expect(replayHtml).toContain('跳至最大掉血波');
    expect(replayHtml).toContain('is-current');

    // findNextJumpWave returns null for empty candidates
    expect(findNextJumpWave([], 0, 1, 'prep')).toBeNull();
  });
});
