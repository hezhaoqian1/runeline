import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE } from '../../src/sim';
import {
  ACTIVE_RUN_STORAGE_KEY,
  ActiveRunSaveStore,
  formatActiveRunPhaseLabel,
  formatSavedTimestamp,
  shouldSaveActiveRun,
  type ActiveRunStorageLike,
} from '../../src/meta/activeRunSave';
import {
  MetaProgressStore,
  getDailyChallengeConfig,
} from '../../src/meta/storage';

class MemoryActiveStorage implements ActiveRunStorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('M7-2: Mid-run deterministic auto-save & resume', () => {
  it('skips untouched initial Draft and saves/restores mid-Draft, Prep, mid-Wave, and Reward (post-reroll) bit-exact', () => {
    const storage = new MemoryActiveStorage();
    const store = new ActiveRunSaveStore(storage);

    const sim = new RunelineSim(20261130, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: 'star_summit',
      difficulty: 'normal',
    });

    // 1. Untouched Draft (0 picks, tick 0) must NOT create a nagging resume save
    expect(shouldSaveActiveRun(sim.getSnapshot(), sim.exportReplay().commands.length)).toBe(false);
    expect(
      store.save({
        mode: 'standard',
        snapshot: sim.getSnapshot(),
        stateHash: sim.getStateHash(),
        replay: sim.exportReplay(),
      }),
    ).toBeNull();
    expect(store.load()).toBeNull();

    // 2. Picking 1 hero in Draft becomes saveable & restores exact mid-draft state
    const cands = sim.getSnapshot().draft!.candidates;
    expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: cands[0]! })).toBe(true);
    const savedDraft = store.save({
      mode: 'standard',
      snapshot: sim.getSnapshot(),
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1796030000000,
    });
    expect(savedDraft).not.toBeNull();
    expect(formatActiveRunPhaseLabel(savedDraft!.summary)).toBe('点将中');

    const loadedDraft = store.load();
    expect(loadedDraft).not.toBeNull();
    const restoredDraft = store.restore(loadedDraft!);
    expect(restoredDraft.ok).toBe(true);
    if (!restoredDraft.ok) return;
    expect(restoredDraft.sim.getStateHash()).toBe(sim.getStateHash());
    expect(restoredDraft.sim.getSnapshot().draft?.picked).toEqual([cands[0]]);

    // 3. Finish Draft + Swap in Prep + Start Wave 1 + Mid-Wave exit save & resume
    expect(restoredDraft.sim.issueCommand({ type: 'pick_draft_hero', heroId: cands[1]! })).toBe(true);
    expect(restoredDraft.sim.issueCommand({ type: 'pick_draft_hero', heroId: cands[2]! })).toBe(true);
    expect(restoredDraft.sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(true);
    expect(restoredDraft.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    restoredDraft.sim.step(TICK_RATE * 6);
    restoredDraft.sim.drainEvents();

    const midWaveSnap = restoredDraft.sim.getSnapshot();
    expect(midWaveSnap.phase).toBe('wave');
    expect(midWaveSnap.enemies.length).toBeGreaterThan(0);

    const savedWave = store.save({
      mode: 'standard',
      snapshot: midWaveSnap,
      stateHash: restoredDraft.sim.getStateHash(),
      replay: restoredDraft.sim.exportReplay(),
      nowMs: 1796030060000,
    });
    expect(savedWave?.summary.phase).toBe('wave');
    expect(formatActiveRunPhaseLabel(savedWave!.summary)).toBe('战中暂停');

    // Fresh store instance (simulates browser close + reopen) restores EXACT mid-wave tick & enemy state!
    const reopenedStore = new ActiveRunSaveStore(storage);
    const loadedWave = reopenedStore.load();
    expect(loadedWave).not.toBeNull();
    const restoredWave = reopenedStore.restore(loadedWave!);
    expect(restoredWave.ok).toBe(true);
    if (!restoredWave.ok) return;
    expect(restoredWave.sim.getStateHash()).toBe(restoredDraft.sim.getStateHash());
    expect(restoredWave.sim.getSnapshot().enemies.length).toBe(midWaveSnap.enemies.length);
    expect(restoredWave.sim.getSnapshot().mapId).toBe('star_summit');

    // 4. Continue restored mid-wave run until Wave 1 clears -> Reward + Reroll -> Save & Resume again!
    for (let i = 0; i < TICK_RATE * 70 && restoredWave.sim.getSnapshot().phase === 'wave'; i++) {
      restoredWave.sim.step(1);
    }
    expect(restoredWave.sim.getSnapshot().phase).toBe('reward');
    expect(restoredWave.sim.issueCommand({ type: 'reroll_reward' })).toBe(true);
    const rerolledChoices = restoredWave.sim.getSnapshot().rewardChoices;

    const savedReward = reopenedStore.save({
      mode: 'standard',
      snapshot: restoredWave.sim.getSnapshot(),
      stateHash: restoredWave.sim.getStateHash(),
      replay: restoredWave.sim.exportReplay(),
    });
    expect(savedReward?.summary.phase).toBe('reward');
    expect(formatActiveRunPhaseLabel(savedReward!.summary)).toBe('三选一');

    const restoredReward = new ActiveRunSaveStore(storage).restore(new ActiveRunSaveStore(storage).load()!);
    expect(restoredReward.ok).toBe(true);
    if (!restoredReward.ok) return;
    expect(restoredReward.sim.getSnapshot().phase).toBe('reward');
    expect(restoredReward.sim.getSnapshot().rewardChoices).toEqual(rerolledChoices);

    // Pick reward and verify the ENTIRE stitched replay from Tick 0 still passes verifyReplay bit-exact!
    expect(restoredReward.sim.issueCommand({ type: 'pick_reward', choiceIndex: 0 })).toBe(true);
    expect(restoredReward.sim.getSnapshot().phase).toBe('prep');
    expect(restoredReward.sim.getSnapshot().wave).toBe(2);
    const finalCheck = RunelineSim.verifyReplay(
      restoredReward.sim.exportReplay(),
      restoredReward.sim.getStateHash(),
    );
    expect(finalCheck.ok).toBe(true);
    expect(finalCheck.hashMatched).toBe(true);
    expect(finalCheck.isStandardRules).toBe(true);

    reopenedStore.clear();
    expect(reopenedStore.load()).toBeNull();
  });

  it('preserves Daily Challenge date/map/seed and Endless continuationBase across reload without double-counting meta stats', () => {
    const storage = new MemoryActiveStorage();
    const store = new ActiveRunSaveStore(storage);

    // 1. Daily Challenge mid-run save preserves exact dailyDate & rotated map
    const dailyCfg = getDailyChallengeConfig('2026-12-01');
    const dailySim = new RunelineSim(dailyCfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: dailyCfg.mapId,
    });
    for (const h of dailySim.getSnapshot().draft!.candidates.slice(0, 3)) {
      dailySim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    const savedDaily = store.save({
      mode: 'daily',
      dailyDate: dailyCfg.dateKey,
      snapshot: dailySim.getSnapshot(),
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
    });
    expect(savedDaily).not.toBeNull();
    const restoredDaily = new ActiveRunSaveStore(storage).restore(new ActiveRunSaveStore(storage).load()!);
    expect(restoredDaily.ok).toBe(true);
    if (!restoredDaily.ok) return;
    expect(restoredDaily.record.mode).toBe('daily');
    expect(restoredDaily.record.dailyDate).toBe('2026-12-01');
    expect(restoredDaily.sim.getSnapshot().mapId).toBe(dailyCfg.mapId);
    expect(restoredDaily.sim.getStateHash()).toBe(dailySim.getStateHash());

    // 2. Endless continuationBase round-trips cleanly so meta stats are never duplicated on resume
    const metaStorage = new MemoryActiveStorage();
    const meta = new MetaProgressStore(metaStorage);
    const endlessSim = new RunelineSim(7777, {
      waveSet: 'm1_full',
      startWave: 30,
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'bingzhang', 'yanzhui'],
    });
    const fakeWin = { ...endlessSim.getSnapshot(), phase: 'victory' as const, wave: 30 };
    const winOut = meta.recordCompletedRun({
      mode: 'standard',
      snapshot: fakeWin,
      stateHash: endlessSim.getStateHash(),
      replay: endlessSim.exportReplay(),
      nowMs: 1796031000000,
    });
    const contBase = {
      recordId: winOut.record.id,
      enemiesKilled: winOut.record.enemiesKilled,
      perfectUlts: winOut.record.perfectUlts,
    };

    const prepSim = new RunelineSim(7778, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const savedCont = store.save({
      mode: 'standard',
      snapshot: prepSim.getSnapshot(),
      stateHash: prepSim.getStateHash(),
      replay: prepSim.exportReplay(),
      endlessContinuationBase: contBase,
    });
    expect(savedCont?.endlessContinuationBase).toEqual(contBase);
    const loadedCont = new ActiveRunSaveStore(storage).load();
    expect(loadedCont?.endlessContinuationBase).toEqual(contBase);
  });

  it('rejects tampered hashes, corrupted JSON, mismatched daily seeds, and already-finished replays safely', () => {
    const storage = new MemoryActiveStorage();
    const store = new ActiveRunSaveStore(storage);

    // Corrupted JSON -> load returns null safely
    storage.setItem(ACTIVE_RUN_STORAGE_KEY, '{broken-json');
    expect(store.load()).toBeNull();

    // Tampered hash -> restore fails gracefully
    const sim = new RunelineSim(5151, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
    });
    sim.issueCommand({ type: 'pick_draft_hero', heroId: sim.getSnapshot().draft!.candidates[0]! });
    const saved = store.save({
      mode: 'standard',
      snapshot: sim.getSnapshot(),
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
    })!;
    const tampered = { ...saved, stateHash: 'deadbeef' };
    const resTampered = store.restore(tampered);
    expect(resTampered.ok).toBe(false);

    // Mismatched daily date/seed -> rejected by save() and load()
    expect(
      store.save({
        mode: 'daily',
        dailyDate: '2026-11-30',
        snapshot: sim.getSnapshot(),
        stateHash: sim.getStateHash(),
        replay: sim.exportReplay(),
      }),
    ).toBeNull();

    // Already-finished replay (defeat) -> rejected by both save() and restore()
    const finishedSim = new RunelineSim(7171, {
      enableDraft: false,
      enableRewards: false,
      waveSet: 'm1_full',
      starterHeroes: [],
    });
    for (let guard = 0; guard < 10 && finishedSim.getPhase() !== 'defeat'; guard++) {
      if (finishedSim.getPhase() === 'prep') {
        finishedSim.issueCommand({ type: 'start_wave' });
      }
      for (let t = 0; t < 4000 && finishedSim.getPhase() === 'wave'; t++) {
        finishedSim.step();
      }
    }
    const finishedSnap = finishedSim.getSnapshot();
    expect(finishedSnap.phase).toBe('defeat');
    const finishedReplay = finishedSim.exportReplay();
    const finishedHash = finishedSim.getStateHash();
    expect(
      store.save({
        mode: 'standard',
        snapshot: finishedSnap,
        stateHash: finishedHash,
        replay: finishedReplay,
      }),
    ).toBeNull();
    const finishedRecord = {
      ...saved,
      stateHash: finishedHash,
      replay: finishedReplay,
    };
    const resFinished = store.restore(finishedRecord);
    expect(resFinished.ok).toBe(false);
    if (!resFinished.ok) {
      expect(resFinished.error).toContain('已结束');
    }

    // Timestamp formatter (same day vs earlier day)
    const now = new Date(2026, 10, 30, 18, 30, 0).getTime();
    const sameDay = new Date(2026, 10, 30, 9, 5, 0).getTime();
    const prevDay = new Date(2026, 10, 29, 22, 15, 0).getTime();
    expect(formatSavedTimestamp(sameDay, now)).toBe('09:05');
    expect(formatSavedTimestamp(prevDay, now)).toBe('11-29 22:15');
  });
});
