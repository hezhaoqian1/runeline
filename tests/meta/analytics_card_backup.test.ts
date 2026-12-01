import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE, getWeeklyChallengeConfig } from '../../src/sim';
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
  encodeReplayShareCode,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import { SETTINGS_STORAGE_KEY, SettingsStore } from '../../src/meta/settings';
import {
  RUNELINE_PNG_REPLAY_KEYWORD,
  computeRunAnalytics,
  embedPngTextChunk,
  extractPngTextChunk,
  isPngBytes,
} from '../../src/meta/runCard';
import {
  computeSaveBackupChecksum,
  exportSaveBackupJson,
  formatSaveBackupSummary,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';

function makeMemoryStorage(failOnKey?: { key: string; enabled: boolean }) {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failOnKey && failOnKey.enabled && k === failOnKey.key) {
        throw new Error('QuotaExceededError');
      }
      map.set(k, v);
    },
    dump: () => new Map(map),
  };
}

// Valid minimal 1x1 transparent PNG (67 bytes, valid IHDR + IDAT + IEND)
const MINIMAL_1X1_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
  0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180,
  0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function runSampleWeeklyMatch(weekKey = '2026-W49', waves = 2): { sim: RunelineSim; hash: string } {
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
  for (let w = 0; w < waves; w++) {
    if (sim.getSnapshot().phase === 'victory' || sim.getSnapshot().phase === 'defeat') break;
    if (sim.getSnapshot().phase === 'reward') performRewardPick(sim, arch);
    if (sim.getSnapshot().phase === 'prep') {
      arrangeBoardPlacement(sim, arch, 'optimal');
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 90 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
    }
  }
  return { sim, hash: sim.getStateHash() };
}

describe('M12-2: Battle Analytics, PNG Run Card Share Code Embedding & Atomic Validated Save Backup', () => {
  it('computes sorted hero damage breakdown, MVP, share percentages, and synergy summary accurately', () => {
    const { sim } = runSampleWeeklyMatch('2026-W49', 2);
    const snap = sim.getSnapshot();
    const analytics = computeRunAnalytics(snap);

    expect(analytics.rows.length).toBe(snap.heroes.length);
    expect(analytics.totalHeroDamage).toBeGreaterThan(0);
    expect(analytics.mvp).not.toBeNull();
    expect(analytics.mvp?.isMvp).toBe(true);
    expect(analytics.rows[0]?.heroId).toBe(analytics.mvp?.heroId);

    for (let i = 1; i < analytics.rows.length; i++) {
      expect(analytics.rows[i - 1]!.damage).toBeGreaterThanOrEqual(analytics.rows[i]!.damage);
      expect(analytics.rows[i]!.isMvp).toBe(false);
    }
    const shareSum = analytics.rows.reduce((s, r) => s + r.damageSharePct, 0);
    expect(shareSum).toBeGreaterThanOrEqual(96);
    expect(shareSum).toBeLessThanOrEqual(104);
  });

  it('embeds and extracts verbatim RL2 share code inside PNG tEXt chunk with CRC-32 protection and bit-exact 60Hz verification', () => {
    const { sim, hash } = runSampleWeeklyMatch('2026-W49', 2);
    const replay = sim.exportReplay();
    const shareCode = encodeReplayShareCode(replay, hash);
    expect(shareCode.startsWith('RL2-')).toBe(true);

    expect(isPngBytes(MINIMAL_1X1_PNG)).toBe(true);
    expect(extractPngTextChunk(MINIMAL_1X1_PNG, RUNELINE_PNG_REPLAY_KEYWORD)).toBeNull();

    const embedded = embedPngTextChunk(MINIMAL_1X1_PNG, RUNELINE_PNG_REPLAY_KEYWORD, shareCode);
    expect(isPngBytes(embedded)).toBe(true);
    expect(embedded.length).toBeGreaterThan(MINIMAL_1X1_PNG.length + shareCode.length);

    // Extracted RL2 share code from the PNG passes 60Hz bit-exact replay verification directly!
    const extracted = extractPngTextChunk(embedded, RUNELINE_PNG_REPLAY_KEYWORD);
    expect(extracted).toBe(shareCode);
    const verified = parseAndVerifyReplayJson(extracted!);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.stateHash).toBe(hash);

    // Re-embedding replaces previous chunk without duplication
    const reEmbedded = embedPngTextChunk(embedded, RUNELINE_PNG_REPLAY_KEYWORD, 'RL2-replaced');
    expect(extractPngTextChunk(reEmbedded, RUNELINE_PNG_REPLAY_KEYWORD)).toBe('RL2-replaced');
    expect(reEmbedded.length).toBeLessThan(embedded.length);

    // Flipping a single byte inside the tEXt chunk fails CRC-32 verification safely
    const corrupted = new Uint8Array(embedded);
    const flipIdx = MINIMAL_1X1_PNG.length - 12 + 25;
    corrupted[flipIdx] = (corrupted[flipIdx] ?? 0) ^ 0x01;
    expect(extractPngTextChunk(corrupted, RUNELINE_PNG_REPLAY_KEYWORD)).toBeNull();

    // Non-PNG / truncated / NUL-byte buffers rejected safely
    expect(isPngBytes(new Uint8Array([1, 2, 3]))).toBe(false);
    expect(extractPngTextChunk(new Uint8Array([1, 2, 3, 4]), RUNELINE_PNG_REPLAY_KEYWORD)).toBeNull();
    expect(() => embedPngTextChunk(new Uint8Array([1, 2, 3]), RUNELINE_PNG_REPLAY_KEYWORD, 'abc')).toThrow();
    expect(() => embedPngTextChunk(MINIMAL_1X1_PNG, 'Bad\x00Key', 'abc')).toThrow();
    expect(() => embedPngTextChunk(MINIMAL_1X1_PNG, RUNELINE_PNG_REPLAY_KEYWORD, 'RL2-\x00bad')).toThrow();
  });

  it('exports and restores full saves losslessly, and guarantees corrupted/tampered/failing imports NEVER overwrite good saves', () => {
    const srcStorage = makeMemoryStorage();
    const srcMeta = new MetaProgressStore(srcStorage);
    const srcSettings = new SettingsStore(srcStorage);

    // Populate a rich genuine save (weekly verified record + settings customizations)
    const { sim, hash } = runSampleWeeklyMatch('2026-W49', 2);
    srcMeta.recordCompletedRun({
      mode: 'weekly',
      weeklyKey: '2026-W49',
      snapshot: sim.getSnapshot(),
      stateHash: hash,
      replay: sim.exportReplay(),
    });
    srcSettings.setBgmVolume(35);
    srcSettings.setVolume(70);
    srcSettings.setQuality('medium');
    srcSettings.setScreenShake(false);
    srcSettings.setKeybinding('slot1', 'KeyA');

    const backupJson = exportSaveBackupJson(srcMeta.getData(), srcSettings.get(), 1764580000000);
    const parsed = validateAndParseSaveBackup(backupJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(formatSaveBackupSummary(parsed.backup)).toContain('1 局');

    // Restore into a clean target device
    const dstStorage = makeMemoryStorage();
    const dstMeta = new MetaProgressStore(dstStorage);
    const dstSettings = new SettingsStore(dstStorage);
    const importOk = importSaveBackupAtomic(backupJson, dstMeta, dstSettings);
    expect(importOk.ok).toBe(true);
    expect(dstMeta.getData().totalRuns).toBe(srcMeta.getData().totalRuns);
    expect(dstMeta.getData().inkShards).toBe(srcMeta.getData().inkShards);
    expect(dstMeta.getData().weeklyRecords['2026-W49']?.stateHash).toBe(hash);
    expect(dstSettings.get().bgmVolume).toBe(35);
    expect(dstSettings.get().screenShake).toBe(false);
    expect(dstSettings.get().keybindings.slot1).toBe('KeyA');

    // Snapshot good target state before firing adversarial / corrupted import payloads
    const goodRawMeta = dstStorage.getItem(META_STORAGE_KEY);
    const goodRawSettings = dstStorage.getItem(SETTINGS_STORAGE_KEY);
    const goodMetaSnapshot = JSON.stringify(dstMeta.getData());
    const goodSettingsSnapshot = JSON.stringify(dstSettings.get());

    const baseObj = JSON.parse(backupJson) as {
      format: string;
      version: number;
      exportedAt: number;
      checksum: string;
      meta: Record<string, unknown>;
      settings: Record<string, unknown>;
    };
    const makeSigned = (metaPatch: Record<string, unknown>, settingsPatch: Record<string, unknown> = {}) => {
      const m = { ...baseObj.meta, ...metaPatch };
      const s = { ...baseObj.settings, ...settingsPatch };
      return JSON.stringify({
        format: baseObj.format,
        version: baseObj.version,
        exportedAt: baseObj.exportedAt,
        checksum: computeSaveBackupChecksum(m, s),
        meta: m,
        settings: s,
      });
    };

    const badPayloads: string[] = [
      '',
      '{not-json',
      '[]',
      JSON.stringify({ ...baseObj, format: 'other-game' }),
      // Checksum mismatch (tampered inkShards without updating checksum)
      JSON.stringify({ ...baseObj, meta: { ...baseObj.meta, inkShards: 999999 } }),
      // Valid checksum, but invalid invariant (victories > totalRuns)
      makeSigned({ totalRuns: 1, victories: 5 }),
      // Valid checksum, unknown hero ID in codex
      makeSigned({ discoveredHeroes: ['nonexistent_hero'] }),
      // Valid checksum, tampered weekly best record waveReached
      makeSigned({
        weeklyRecords: {
          '2026-W49': {
            ...(baseObj.meta.weeklyRecords as Record<string, Record<string, unknown>>)['2026-W49'],
            waveReached: 9999,
          },
        },
      }),
      // Valid checksum, corrupted replay command tick exceeding totalTicks
      makeSigned({
        recentRuns: [
          {
            ...(baseObj.meta.recentRuns as Record<string, unknown>[])[0],
            replay: { seed: 1, totalTicks: 10, commands: [{ tick: 999, command: { type: 'start_wave' } }] },
          },
        ],
      }),
      // Valid checksum, colliding keybindings in COMBAT_GROUP
      makeSigned({}, { keybindings: { ...(baseObj.settings.keybindings as Record<string, string>), slot1: 'Digit2', slot2: 'Digit2' } }),
    ];

    for (const payload of badPayloads) {
      const res = importSaveBackupAtomic(payload, dstMeta, dstSettings);
      expect(res.ok).toBe(false);
      // Good save in BOTH memory and storage remains 100% untouched!
      expect(JSON.stringify(dstMeta.getData())).toBe(goodMetaSnapshot);
      expect(JSON.stringify(dstSettings.get())).toBe(goodSettingsSnapshot);
      expect(dstStorage.getItem(META_STORAGE_KEY)).toBe(goodRawMeta);
      expect(dstStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(goodRawSettings);
    }

    // Atomic rollback test: if writing SETTINGS_STORAGE_KEY fails (QuotaExceededError), META is rolled back!
    const failSwitch = { key: SETTINGS_STORAGE_KEY, enabled: false };
    const rollbackStorage = makeMemoryStorage(failSwitch);
    const rbMeta = new MetaProgressStore(rollbackStorage);
    const rbSettings = new SettingsStore(rollbackStorage);
    rbSettings.setBgmVolume(85);
    rbMeta.unlockHeroWithShards('xingren'); // leaves valid initial state if affordable or no-op
    const beforeRbMetaRaw = rollbackStorage.getItem(META_STORAGE_KEY);
    const beforeRbSettingsRaw = rollbackStorage.getItem(SETTINGS_STORAGE_KEY);
    const beforeRbTotalRuns = rbMeta.getData().totalRuns;

    failSwitch.enabled = true;
    const quotaFail = importSaveBackupAtomic(backupJson, rbMeta, rbSettings);
    expect(quotaFail.ok).toBe(false);
    expect(rbMeta.getData().totalRuns).toBe(beforeRbTotalRuns);
    expect(rbSettings.get().bgmVolume).toBe(85);
    expect(rollbackStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(beforeRbSettingsRaw);
    if (beforeRbMetaRaw !== null) {
      expect(rollbackStorage.getItem(META_STORAGE_KEY)).toBe(beforeRbMetaRaw);
    }
  });
});
