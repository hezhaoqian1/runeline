import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  RunelineSim,
  type SimReplay,
} from '../../src/sim';
import {
  CURRENT_BALANCE_VERSION,
  LEGACY_SHARE_CODE_PREFIX,
  MetaProgressStore,
  SHARE_CODE_PREFIX,
  decodeReplayShareCode,
  decodeReplayShareInput,
  encodeReplayShareCode,
  getDailyChallengeConfig,
  isValidDailyRecord,
  isValidRunRecord,
  parseAndVerifyReplayJson,
  validateDailyReplayConfig,
} from '../../src/meta/storage';
import {
  ACTIVE_RUN_STORAGE_KEY,
  ActiveRunSaveStore,
} from '../../src/meta/activeRunSave';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
} from '../../src/meta/backup';
import { SettingsStore } from '../../src/meta/settings';
import {
  decodeCustomChallengeCode,
  encodeCustomChallengeCode,
} from '../../src/meta/customChallenge';
import { classifyReplayRulesMode } from '../../src/meta/modeIsolation';

function createMemStorage() {
  const map = new Map<string, string>();
  return {
    getItem(k: string): string | null {
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string): void {
      map.set(k, v);
    },
    removeItem(k: string): void {
      map.delete(k);
    },
  };
}

function encodeRawRl2(bytes: number[]): string {
  const bin = String.fromCharCode(...bytes);
  return `${SHARE_CODE_PREFIX}${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
}

function encodeRawRl1(payload: unknown): string {
  const utf8 = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (let i = 0; i < utf8.length; i++) bin += String.fromCharCode(utf8[i]!);
  return `${LEGACY_SHARE_CODE_PREFIX}${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
}

describe('M15-1B-1: Data validation, canonical RL2/RLC codecs, daily guard & replay classification', () => {
  it('P1-4: enforces size cap, option sanitization, and featured ⊆ unlocked subset checks across JSON/RL1/RL2 & backups', () => {
    // 1) Oversized JSON rejected immediately by parseAndVerifyReplayJson
    const giant = `{"version":1,"stateHash":"11223344","replay":{"seed":1,"totalTicks":0,"commands":[]},"pad":"${'a'.repeat(520_000)}"}`;
    const giantRes = parseAndVerifyReplayJson(giant);
    expect(giantRes.ok).toBe(false);
    expect(giantRes.error).toContain('上限');

    // 2) featuredHeroes outside unlockedHeroes rejected across JSON, RL1, RL2, and parseAndVerifyReplayJson
    const badSubsetReplay: SimReplay = {
      seed: 101,
      totalTicks: 0,
      commands: [],
      options: {
        unlockedHeroes: [ALL_HERO_IDS[0]!, ALL_HERO_IDS[1]!],
        featuredHeroes: [ALL_HERO_IDS[15]!],
      },
    };
    const badJsonBundle = JSON.stringify({
      version: 1,
      balanceVersion: CURRENT_BALANCE_VERSION,
      stateHash: '11223344',
      replay: badSubsetReplay,
    });
    expect(decodeReplayShareInput(badJsonBundle).ok).toBe(false);
    expect(parseAndVerifyReplayJson(badJsonBundle).ok).toBe(false);
    expect(parseAndVerifyReplayJson(JSON.stringify(badSubsetReplay), '11223344').ok).toBe(false);

    const badRl1 = encodeRawRl1({
      v: 1,
      h: '11223344',
      s: 101,
      t: 0,
      o: { uh: [0, 1], fh: [15] },
      c: [],
    });
    expect(decodeReplayShareInput(badRl1).ok).toBe(false);

    const badRl2 = encodeReplayShareCode(badSubsetReplay, '11223344');
    expect(decodeReplayShareCode(badRl2).ok).toBe(false);

    // featuredRunes outside unlockedRunes also rejected
    const badRuneSubset: SimReplay = {
      seed: 102,
      totalTicks: 0,
      commands: [],
      options: {
        unlockedRunes: [ALL_RUNE_IDS[0]!, ALL_RUNE_IDS[1]!],
        featuredRunes: [ALL_RUNE_IDS[39]!],
      },
    };
    expect(
      decodeReplayShareInput(
        JSON.stringify({ version: 1, stateHash: '11223344', replay: badRuneSubset }),
      ).ok,
    ).toBe(false);
    expect(decodeReplayShareCode(encodeReplayShareCode(badRuneSubset, '11223344')).ok).toBe(false);

    // 3) isValidRunRecord & isValidDailyRecord reject empty stateHash, negative/float stats, and bad daily mapId
    const sim = new RunelineSim(7001, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      waveSet: 'm1_full',
    });
    const validRecord = {
      id: 'run-1',
      timestamp: 1796000000000,
      mode: 'standard' as const,
      seed: 7001,
      victory: false,
      waveReached: 3,
      totalWaves: 30,
      baseHp: 10,
      enemiesKilled: 40,
      ultCasts: 5,
      perfectUlts: 3,
      heroes: [{ id: 'jinge', star: 1 }],
      runes: [],
      synergies: [],
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
    };
    expect(isValidRunRecord(validRecord)).toBe(true);
    expect(isValidRunRecord({ ...validRecord, stateHash: '   ' })).toBe(false);
    expect(isValidRunRecord({ ...validRecord, waveReached: -5 })).toBe(false);
    expect(isValidRunRecord({ ...validRecord, enemiesKilled: 1.5 })).toBe(false);
    expect(
      isValidRunRecord({
        ...validRecord,
        replay: {
          ...validRecord.replay,
          options: { featuredHeroes: ALL_HERO_IDS.slice(0, 6) },
        },
      }),
    ).toBe(false);

    const dCfg = getDailyChallengeConfig('2026-12-02');
    const otherMap = dCfg.mapId === 'qingya_trail' ? 'ink_spiral' : 'qingya_trail';
    const validDaily = {
      dateKey: dCfg.dateKey,
      seed: dCfg.seed,
      mapId: dCfg.mapId,
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 18,
      perfectUlts: 12,
      stateHash: 'abcd1234',
      updatedAt: 1796000000000,
    };
    expect(isValidDailyRecord(dCfg.dateKey, validDaily)).toBe(true);
    // Legacy pre-M6-2 daily record without mapId remains valid
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, mapId: undefined })).toBe(true);
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, stateHash: '' })).toBe(false);
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, waveReached: 31 })).toBe(false);
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, baseHp: -1 })).toBe(false);
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, perfectUlts: 2.5 })).toBe(false);
    expect(isValidDailyRecord(dCfg.dateKey, { ...validDaily, mapId: otherMap })).toBe(false);

    // 4) importSaveBackupAtomic rejects tampered replay.options in recentRuns EVEN WITH a valid backup checksum
    const meta = new MetaProgressStore(createMemStorage());
    const settings = new SettingsStore(createMemStorage());
    meta.recordCompletedRun({
      mode: 'standard',
      snapshot: sim.getSnapshot(),
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
    });
    const baseData = meta.getData();
    const tamperedMeta = {
      ...baseData,
      recentRuns: [
        {
          ...baseData.recentRuns[0]!,
          replay: {
            ...baseData.recentRuns[0]!.replay,
            options: {
              waveSet: 'm1_full' as const,
              featuredHeroes: ALL_HERO_IDS.slice(0, 6), // > MAX_FEATURED_HEROES (5)
            },
          },
        },
      ],
    };
    const signedTamperedBackup = exportSaveBackupJson(tamperedMeta, settings.get());
    const importRes = importSaveBackupAtomic(signedTamperedBackup, meta, settings);
    expect(importRes.ok).toBe(false);
    if (!importRes.ok) {
      expect(importRes.error).toContain('历史战绩');
    }
  });

  it('P2-1: rejects non-canonical Base64url trailing bits, non-canonical RL2 v3 encodings, and RLC leading zeros', () => {
    const sampleReplay: SimReplay = { seed: 42, totalTicks: 0, commands: [] };
    const canonicalCode = encodeReplayShareCode(sampleReplay, 'aabbccdd');
    expect(decodeReplayShareCode(canonicalCode).ok).toBe(true);

    // 1) Non-zero trailing Base64url padding bits rejected
    const rawBody = canonicalCode.slice(SHARE_CODE_PREFIX.length);
    // Find a payload whose length % 4 !== 0 (so trailing padding bits exist)
    const padTarget = encodeRawRl2([0x2f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 0]); // 9 bytes -> 12 chars (no pad)
    expect(decodeReplayShareCode(padTarget).ok).toBe(true);
    const padCode = encodeRawRl2([0x2f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 1, 0, 0x10]); // 11 bytes -> 15 chars (2 trailing zero bits)
    expect(decodeReplayShareCode(padCode).ok).toBe(true);
    const b64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const lastCh = padCode[padCode.length - 1]!;
    const lastIdx = b64Alphabet.indexOf(lastCh);
    // Flip bit 0 (unused trailing padding bit for 11-byte base64url)
    const nonCanonicalPad = `${padCode.slice(0, -1)}${b64Alphabet[lastIdx ^ 1]!}`;
    expect(decodeReplayShareCode(nonCanonicalPad).ok).toBe(false);
    expect(rawBody.length).toBeGreaterThan(0);

    // 2) RL2 v3 HASH_U32=0 with 8-hex string or whitespace padding rejected
    const hashStr8Hex = Array.from(new TextEncoder().encode('aabbccdd'));
    expect(
      decodeReplayShareCode(encodeRawRl2([0x2b, 2, hashStr8Hex.length, ...hashStr8Hex, 42, 0, 0])).ok,
    ).toBe(false);
    const hashStrPadded = Array.from(new TextEncoder().encode(' custom-hash '));
    expect(
      decodeReplayShareCode(encodeRawRl2([0x2b, 2, hashStrPadded.length, ...hashStrPadded, 42, 0, 0])).ok,
    ).toBe(false);
    // Genuine non-8-hex trimmed hash with HASH_U32=0 still accepted
    const hashStrCustom = Array.from(new TextEncoder().encode('custom-hash'));
    expect(
      decodeReplayShareCode(encodeRawRl2([0x2b, 2, hashStrCustom.length, ...hashStrCustom, 42, 0, 0])).ok,
    ).toBe(true);

    // 3) RL2 v3 SEED_U32=0 with u32 integer float64 (or -0) rejected
    const f64 = (v: number): number[] => {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, v, true);
      return Array.from(new Uint8Array(buf));
    };
    expect(
      decodeReplayShareCode(encodeRawRl2([0x27, 2, 0xaa, 0xbb, 0xcc, 0xdd, ...f64(42), 0, 0])).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(encodeRawRl2([0x27, 2, 0xaa, 0xbb, 0xcc, 0xdd, ...f64(-0), 0, 0])).ok,
    ).toBe(false);
    // Fractional or negative seed with SEED_U32=0 remains valid
    expect(
      decodeReplayShareCode(encodeRawRl2([0x27, 2, 0xaa, 0xbb, 0xcc, 0xdd, ...f64(-5), 0, 0])).ok,
    ).toBe(true);

    // 4) RL2 v3 OPT_UH_LIST (0x80 -> LEB128 [0x80, 0x01]) with strictly increasing indices rejected,
    //    while non-increasing order ([1, 0]) remains accepted!
    expect(
      decodeReplayShareCode(
        encodeRawRl2([0x3f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 0x80, 0x01, 2, 0, 1, 0]),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(
        encodeRawRl2([0x3f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 0x80, 0x01, 2, 1, 0, 0]),
      ).ok,
    ).toBe(true);

    // OPT_UR_LIST (0x400 -> LEB128 [0x80, 0x08]) strictly increasing rejected, non-increasing accepted
    expect(
      decodeReplayShareCode(
        encodeRawRl2([0x3f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 0x80, 0x08, 2, 0, 2, 0]),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(
        encodeRawRl2([0x3f, 2, 0xaa, 0xbb, 0xcc, 0xdd, 42, 0, 0x80, 0x08, 2, 2, 0, 0]),
      ).ok,
    ).toBe(true);

    // 5) RLC 2-part and 3-part codes reject leading zeros while preserving valid canonical decode
    const code2 = encodeCustomChallengeCode({
      seed: 42,
      mapId: 'qingya_trail',
      difficulty: 'normal',
      mutators: [],
    });
    expect(decodeCustomChallengeCode(code2).ok).toBe(true);
    const [, p2a, p2b] = code2.split('-');
    expect(decodeCustomChallengeCode(`RLC-0${p2a}-${p2b}`).ok).toBe(false);
    expect(decodeCustomChallengeCode(`RLC-${p2a}-0${p2b}`).ok).toBe(false);

    const code3 = encodeCustomChallengeCode({
      seed: 42,
      mapId: 'ink_spiral',
      difficulty: 'abyss_seal',
      mutators: [ALL_WEEKLY_MUTATOR_IDS[6]!, ALL_WEEKLY_MUTATOR_IDS[7]!],
    });
    expect(code3.split('-')).toHaveLength(4);
    expect(decodeCustomChallengeCode(code3).ok).toBe(true);
    const [, p3a, p3b, p3c] = code3.split('-');
    expect(decodeCustomChallengeCode(`RLC-0${p3a}-${p3b}-${p3c}`).ok).toBe(false);
    expect(decodeCustomChallengeCode(`RLC-${p3a}-0${p3b}-${p3c}`).ok).toBe(false);
    expect(decodeCustomChallengeCode(`RLC-${p3a}-${p3b}-0${p3c}`).ok).toBe(false);

    // Forced 3-part code with mutMask === 0 accepts canonical "0" but rejects "00"
    const code3ZeroMut = encodeCustomChallengeCode(
      { seed: 42, mapId: 'qingya_trail', difficulty: 'normal', mutators: [] },
      true,
    );
    const [, z3a, z3b, z3c] = code3ZeroMut.split('-');
    expect(z3b).toBe('0');
    expect(decodeCustomChallengeCode(code3ZeroMut).ok).toBe(true);
    expect(decodeCustomChallengeCode(`RLC-${z3a}-00-${z3c}`).ok).toBe(false);
  });

  it('P2-2: enforces strict daily challenge rules across validateDailyReplayConfig, ActiveRunSaveStore, and MetaProgressStore', () => {
    const dCfg = getDailyChallengeConfig('2026-12-02');
    const wrongMap = dCfg.mapId === 'qingya_trail' ? 'youjian_ravine' : 'qingya_trail';

    const validSim = new RunelineSim(dCfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      ...(dCfg.mapId !== 'qingya_trail' ? { mapId: dCfg.mapId } : {}),
    });
    for (const h of validSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      validSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    expect(validateDailyReplayConfig(dCfg.dateKey, validSim.exportReplay()).ok).toBe(true);

    // Wrong map, ascension difficulty, weekly mutators, starterHeroes, or puzzleId all rejected
    const wrongMapSim = new RunelineSim(dCfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: wrongMap,
    });
    expect(validateDailyReplayConfig(dCfg.dateKey, wrongMapSim.exportReplay()).ok).toBe(false);

    const mutatedDailySim = new RunelineSim(dCfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: dCfg.mapId,
      weeklyMutators: ['mut_turbo_energy'],
    });
    expect(validateDailyReplayConfig(dCfg.dateKey, mutatedDailySim.exportReplay()).ok).toBe(false);

    const starterCheatSim = new RunelineSim(dCfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: dCfg.mapId,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    expect(validateDailyReplayConfig(dCfg.dateKey, starterCheatSim.exportReplay()).ok).toBe(false);

    // ActiveRunSaveStore rejects tampered daily saves on save(), load(), and restore()
    const storage = createMemStorage();
    const saveStore = new ActiveRunSaveStore(storage);
    for (const h of wrongMapSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      wrongMapSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    expect(
      saveStore.save({
        mode: 'daily',
        dailyDate: dCfg.dateKey,
        snapshot: wrongMapSim.getSnapshot(),
        stateHash: wrongMapSim.getStateHash(),
        replay: wrongMapSim.exportReplay(),
      }),
    ).toBeNull();

    // Valid daily save succeeds, then tampering stored JSON to add a mutator is rejected on load() & restore()
    const saved = saveStore.save({
      mode: 'daily',
      dailyDate: dCfg.dateKey,
      snapshot: validSim.getSnapshot(),
      stateHash: validSim.getStateHash(),
      replay: validSim.exportReplay(),
    });
    expect(saved).not.toBeNull();
    const rawSaved = JSON.parse(storage.getItem(ACTIVE_RUN_STORAGE_KEY)!);
    rawSaved.replay.options.weeklyMutators = ['mut_turbo_energy'];
    storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(rawSaved));
    expect(saveStore.load()).toBeNull();
    expect(saveStore.restore(rawSaved).ok).toBe(false);

    // MetaProgressStore.recordCompletedRun rejects wrong-map or mutated daily submission
    const meta = new MetaProgressStore(createMemStorage());
    const bogusDailyOut = meta.recordCompletedRun({
      mode: 'daily',
      dailyDate: dCfg.dateKey,
      snapshot: { ...wrongMapSim.getSnapshot(), phase: 'victory', wave: 30, baseHp: 20 },
      stateHash: wrongMapSim.getStateHash(),
      replay: wrongMapSim.exportReplay(),
    });
    expect(bogusDailyOut.isNewDailyBest).toBe(false);
    expect(meta.getDailyRecord(dCfg.dateKey)).toBeNull();
  });

  it('P2-5: classifies custom replays with 1/3 mutators or ascended difficulty as custom rather than weekly', () => {
    expect(
      classifyReplayRulesMode({
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: { puzzleId: 'pz_01_highland_antiair' },
      }),
    ).toBe('puzzle');

    expect(
      classifyReplayRulesMode({
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: {
          weeklyMutators: ['mut_turbo_energy', 'mut_horde_surge'],
          difficulty: 'normal',
        },
      }),
    ).toBe('weekly');

    // 1-mutator, 3-mutator, or high-ascension 2-mutator are Custom Challenge replays!
    expect(
      classifyReplayRulesMode({
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: { weeklyMutators: ['mut_turbo_energy'] },
      }),
    ).toBe('custom');
    expect(
      classifyReplayRulesMode({
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: {
          weeklyMutators: ['mut_turbo_energy', 'mut_horde_surge', 'mut_resonance_surge'],
        },
      }),
    ).toBe('custom');
    expect(
      classifyReplayRulesMode({
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: {
          difficulty: 'ink_tribulation',
          weeklyMutators: ['mut_turbo_energy', 'mut_horde_surge'],
        },
      }),
    ).toBe('custom');
    expect(classifyReplayRulesMode({ seed: 1, totalTicks: 0, commands: [] })).toBe('standard');
  });
});
