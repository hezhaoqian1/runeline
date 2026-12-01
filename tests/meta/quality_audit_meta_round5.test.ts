import { describe, expect, it } from 'vitest';
import {
  RunelineSim,
  TICK_RATE,
  getWeeklyChallengeConfig,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
} from '../../src/headless/bots';
import {
  META_STORAGE_KEY,
  MetaProgressStore,
  evaluateLiveMilestones,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';
import { SETTINGS_STORAGE_KEY, SettingsStore } from '../../src/meta/settings';
import {
  computeSaveBackupChecksum,
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { computeRunAnalytics } from '../../src/meta/runCard';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function playTwoWeeklyWaves(weekKey: string): { sim: RunelineSim; hash: string } {
  const cfg = getWeeklyChallengeConfig(weekKey);
  const sim = new RunelineSim(cfg.seed, {
    enableDraft: true,
    enableRewards: true,
    waveSet: 'm1_full',
    ...(cfg.mapId !== 'qingya_trail' ? { mapId: cfg.mapId } : {}),
    weeklyMutators: cfg.mutators,
  });
  const arch = BUILD_ARCHETYPES.flame_choke;
  performDraft(sim, arch);
  for (let w = 0; w < 2; w++) {
    if (sim.getSnapshot().phase === 'reward') performRewardPick(sim, arch);
    if (sim.getSnapshot().phase === 'prep') {
      arrangeBoardPlacement(sim, arch, 'optimal');
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 120 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
    }
  }
  return { sim, hash: sim.getStateHash() };
}

describe('Round-5 four-dimension quality audit regressions (meta, backup, weekly & analytics)', () => {
  it('P0-3a: importSaveBackupAtomic never corrupts memory or storage when QuotaExceededError persists on 2nd+ writes', () => {
    const srcStorage = makeMemoryStorage();
    const srcMeta = new MetaProgressStore(srcStorage);
    const srcSettings = new SettingsStore(srcStorage);
    const { sim, hash } = playTwoWeeklyWaves('2026-W49');
    srcMeta.recordCompletedRun({
      mode: 'weekly',
      weeklyKey: '2026-W49',
      snapshot: sim.getSnapshot(),
      stateHash: hash,
      replay: sim.exportReplay(),
    });
    srcSettings.setBgmVolume(35);
    const backupJson = exportSaveBackupJson(srcMeta.getData(), srcSettings.get(), 1764580000000);

    const map = new Map<string, string>();
    let setCalls = 0;
    const quotaFullOnSecondWrite = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        setCalls += 1;
        if (setCalls >= 2) {
          throw new Error('QuotaExceededError');
        }
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
    const dstMeta = new MetaProgressStore(quotaFullOnSecondWrite);
    const dstSettings = new SettingsStore(quotaFullOnSecondWrite);
    const origBgmVol = dstSettings.get().bgmVolume;

    const res = importSaveBackupAtomic(backupJson, dstMeta, dstSettings);
    expect(res.ok).toBe(false);
    expect(dstMeta.getData().totalRuns).toBe(0);
    expect(quotaFullOnSecondWrite.getItem(META_STORAGE_KEY)).toBeNull();
    expect(quotaFullOnSecondWrite.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
    expect(dstSettings.get().bgmVolume).toBe(origBgmVol);

    // Pre-existing SETTINGS_STORAGE_KEY (prevRaw !== null) rolls back cleanly when META write throws
    const preMap = new Map<string, string>();
    let failMeta = false;
    const preStorage = {
      getItem: (k: string) => preMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failMeta && k === META_STORAGE_KEY) throw new Error('QuotaExceededError');
        preMap.set(k, v);
      },
      removeItem: (k: string) => {
        preMap.delete(k);
      },
    };
    const preMeta = new MetaProgressStore(preStorage);
    const preSettings = new SettingsStore(preStorage);
    preSettings.setBgmVolume(80);
    const origRawSettings = preStorage.getItem(SETTINGS_STORAGE_KEY);
    expect(origRawSettings).not.toBeNull();
    failMeta = true;
    const res2 = importSaveBackupAtomic(backupJson, preMeta, preSettings);
    expect(res2.ok).toBe(false);
    expect(preMeta.getData().totalRuns).toBe(0);
    expect(preSettings.get().bgmVolume).toBe(80);
    expect(preStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(origRawSettings);
  });

  it('P0-3b: strict backup validation enforces MAX_RECENT_RUNS (12) and full replay payload DoS/opcode checks', () => {
    const srcStorage = makeMemoryStorage();
    const srcMeta = new MetaProgressStore(srcStorage);
    const srcSettings = new SettingsStore(srcStorage);
    const { sim, hash } = playTwoWeeklyWaves('2026-W49');
    srcMeta.recordCompletedRun({
      mode: 'weekly',
      weeklyKey: '2026-W49',
      snapshot: sim.getSnapshot(),
      stateHash: hash,
      replay: sim.exportReplay(),
    });
    const baseObj = JSON.parse(
      exportSaveBackupJson(srcMeta.getData(), srcSettings.get(), 1764580000000),
    ) as {
      format: string;
      version: number;
      exportedAt: number;
      checksum: string;
      meta: Record<string, unknown>;
      settings: Record<string, unknown>;
    };
    const sign = (metaPatch: Record<string, unknown>) => {
      const m = { ...baseObj.meta, ...metaPatch };
      return JSON.stringify({
        format: baseObj.format,
        version: baseObj.version,
        exportedAt: baseObj.exportedAt,
        checksum: computeSaveBackupChecksum(m, baseObj.settings),
        meta: m,
        settings: baseObj.settings,
      });
    };

    const run0 = (baseObj.meta.recentRuns as Record<string, unknown>[])[0]!;
    // 13 recentRuns exceeds MAX_RECENT_RUNS (12)
    const tooManyRuns = Array.from({ length: 13 }, (_, idx) => ({ ...run0, id: `run-${idx}` }));
    expect(validateAndParseSaveBackup(sign({ recentRuns: tooManyRuns })).ok).toBe(false);

    // Oversized totalTicks (> 432_000) rejected
    const dosTicks = sign({
      recentRuns: [{ ...run0, replay: { seed: 1, totalTicks: 999_999, commands: [] } }],
    });
    expect(validateAndParseSaveBackup(dosTicks).ok).toBe(false);

    // Unknown replay command opcode & valid opcode with invalid params rejected
    const badOpcode = sign({
      recentRuns: [
        {
          ...run0,
          replay: { seed: 1, totalTicks: 10, commands: [{ tick: 1, command: { type: 'cheat_win' } }] },
        },
      ],
    });
    expect(validateAndParseSaveBackup(badOpcode).ok).toBe(false);

    const badSlotParam = sign({
      recentRuns: [
        {
          ...run0,
          replay: {
            seed: 1,
            totalTicks: 10,
            commands: [{ tick: 1, command: { type: 'cast_ult', slotIndex: -1 } }],
          },
        },
      ],
    });
    expect(validateAndParseSaveBackup(badSlotParam).ok).toBe(false);

    const badHeroParam = sign({
      recentRuns: [
        {
          ...run0,
          replay: {
            seed: 1,
            totalTicks: 10,
            commands: [{ tick: 1, command: { type: 'pick_draft_hero', heroId: 'bogus_hero' } }],
          },
        },
      ],
    });
    expect(validateAndParseSaveBackup(badHeroParam).ok).toBe(false);
  });

  it('P1-1: verifyWeeklyRunSubmission rejects 0-tick draft and untouched Wave-1 prep replays', () => {
    const weekKey = '2026-W49';
    const cfg = getWeeklyChallengeConfig(weekKey);
    const sim = new RunelineSim(cfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      ...(cfg.mapId !== 'qingya_trail' ? { mapId: cfg.mapId } : {}),
      weeklyMutators: cfg.mutators,
    });

    // Untouched 0-tick draft replay must NOT pass weekly verification
    expect(verifyWeeklyRunSubmission(weekKey, sim.exportReplay(), sim.getStateHash()).ok).toBe(false);

    // Completed draft (still Wave 1 prep, 0 combat ticks) must NOT pass weekly verification
    performDraft(sim, BUILD_ARCHETYPES.flame_choke);
    expect(sim.getSnapshot().phase).toBe('prep');
    expect(verifyWeeklyRunSubmission(weekKey, sim.exportReplay(), sim.getStateHash()).ok).toBe(false);
  });

  it('P1-2: computeRunAnalytics includes benched heroes with combat stats and sets mvp=null when team damage is 0', () => {
    const sim = new RunelineSim(5050, {
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['jinge', 'linyan'],
    });

    // Zero damage before combat: no hero should be marked MVP and analytics.mvp must be null
    const preAnalytics = computeRunAnalytics(sim.getSnapshot());
    expect(preAnalytics.totalHeroDamage).toBe(0);
    expect(preAnalytics.rows.every((r) => !r.isMvp)).toBe(true);
    expect(preAnalytics.mvp).toBeNull();

    // Fight Wave 1, then bench Jinge (who dealt the majority of damage)
    sim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 60 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
    }
    expect(sim.getSnapshot().phase).toBe('prep');
    const jingeDmg = sim.getSnapshot().slots[0]!.totalDamage;
    const linyanDmg = sim.getSnapshot().slots[1]!.totalDamage;
    expect(jingeDmg).toBeGreaterThan(linyanDmg);
    expect(sim.issueCommand({ type: 'move_to_bench', slotIndex: 0 })).toBe(true);

    const postAnalytics = computeRunAnalytics(sim.getSnapshot());
    const jingeRow = postAnalytics.rows.find((r) => r.heroId === 'jinge');
    expect(jingeRow).toBeDefined();
    expect(jingeRow!.benched).toBe(true);
    expect(jingeRow!.terrainLabel).toBe('备战');
    expect(postAnalytics.totalHeroDamage).toBeCloseTo(Math.round(jingeDmg + linyanDmg), -1);
    expect(postAnalytics.mvp?.heroId).toBe('jinge');
  });

  it('P2-2: evaluateLiveMilestones subtracts alreadyCountedPerfectUlts in endless continuation', () => {
    const storage = makeMemoryStorage();
    const store = new MetaProgressStore(storage);
    const sim = new RunelineSim(202612, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const baseSnap = sim.getSnapshot();
    // Simulate a finished Wave 30 victory with 6 perfect ults already recorded into meta
    store.recordCompletedRun({
      mode: 'standard',
      snapshot: {
        ...baseSnap,
        phase: 'victory',
        wave: 30,
        totalWaves: 30,
        stats: { ...baseSnap.stats, perfectUlts: 6 },
      },
      stateHash: 'abcd1234',
      replay: sim.exportReplay(),
    });
    expect(store.getData().totalPerfectUlts).toBe(6);

    // Entering Endless Wave 31 still carrying snapshot.stats.perfectUlts=6 must NOT double-count to 12!
    const endlessSnap = {
      ...baseSnap,
      phase: 'wave' as const,
      wave: 31,
      endlessMode: true,
      stats: { ...baseSnap.stats, perfectUlts: 6 },
    };
    const liveWithBase = evaluateLiveMilestones(store.getData(), endlessSnap, 6);
    expect(liveWithBase.some((m) => m.id === 'perfect_ults_10')).toBe(false);

    // Once player earns 4 NEW perfect ults in endless (total 10 in snap, delta +4 -> 6 + 4 = 10), it triggers!
    const endlessSnap10 = {
      ...endlessSnap,
      stats: { ...endlessSnap.stats, perfectUlts: 10 },
    };
    const liveAt10 = evaluateLiveMilestones(store.getData(), endlessSnap10, 6);
    expect(liveAt10.some((m) => m.id === 'perfect_ults_10')).toBe(true);
  });
});
