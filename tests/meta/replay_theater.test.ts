import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  RunelineSim,
  TICK_RATE,
  type SimReplay,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
} from '../../src/headless/bots';
import {
  LEGACY_SHARE_CODE_PREFIX,
  MetaProgressStore,
  ReplayPlayer,
  SHARE_CODE_PREFIX,
  decodeReplayShareCode,
  decodeReplayShareInput,
  encodeReplayShareCode,
  parseAndVerifyReplayJson,
  serializeReplayBundle,
} from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';

function recordSampleMatch(opts?: {
  seed?: number;
  waves?: number;
  mapId?: 'qingya_trail' | 'ink_spiral';
  difficulty?: 'normal' | 'ink_tribulation';
}): { replay: SimReplay; hash: string; sim: RunelineSim } {
  const seed = opts?.seed ?? 11011;
  const targetWaves = opts?.waves ?? 5;
  const sim = new RunelineSim(seed, {
    waveSet: 'm1_full',
    mapId: opts?.mapId ?? 'ink_spiral',
    difficulty: opts?.difficulty ?? 'normal',
    enableDraft: true,
    enableRewards: true,
    unlockedHeroes: [...ALL_HERO_IDS],
    unlockedRunes: [...ALL_RUNE_IDS],
  });
  const arch = BUILD_ARCHETYPES.flame_choke;
  performDraft(sim, arch);

  for (let w = 0; w < targetWaves; w++) {
    const snap = sim.getSnapshot();
    if (snap.phase === 'victory' || snap.phase === 'defeat') break;
    if (snap.phase === 'reward') {
      if (w === 1 && snap.rerolls > 0) {
        sim.issueCommand({ type: 'reroll_reward' });
      }
      performRewardPick(sim, arch);
    }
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
  return { replay: sim.exportReplay(), hash: sim.getStateHash(), sim };
}

describe('M11-1 & M11-2: Compact RL2/RL1 share codes, deterministic ReplayPlayer & Replay UI', () => {
  it('encodes multi-wave Map 4 replays into ultra-compact RL2 binary share codes with bit-exact decode & verification', () => {
    const { replay, hash } = recordSampleMatch({
      seed: 11021,
      waves: 5,
      mapId: 'ink_spiral',
      difficulty: 'ink_tribulation',
    });

    const rawJson = serializeReplayBundle(replay, hash);
    const code = encodeReplayShareCode(replay, hash);

    expect(code.startsWith(SHARE_CODE_PREFIX)).toBe(true);
    expect(SHARE_CODE_PREFIX).toBe('RL2-');
    expect(/\s/.test(code)).toBe(false);
    // Binary bit-packed RL2 share code must be dramatically smaller than raw JSON (< 15% for multi-wave)
    expect(code.length).toBeLessThan(Math.floor(rawJson.length * 0.2));
    expect(code.length).toBeLessThan(220);

    // Survives chat line-wrapping & whitespace
    const wrapped = `  ${code.slice(0, 32)}\n  ${code.slice(32, 64)}\r\n${code.slice(64)}  `;
    const decoded = decodeReplayShareInput(wrapped);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.format).toBe('share_code');
    expect(decoded.bundle.stateHash).toBe(hash);
    expect(decoded.bundle.replay.seed).toBe(replay.seed);
    expect(decoded.bundle.replay.totalTicks).toBe(replay.totalTicks);
    expect(decoded.bundle.replay.options?.mapId).toBe('ink_spiral');
    expect(decoded.bundle.replay.options?.difficulty).toBe('ink_tribulation');

    // Universal parseAndVerifyReplayJson accepts RL2 binary code, legacy RL1 code, AND legacy JSON bundle
    const verCode = parseAndVerifyReplayJson(wrapped);
    expect(verCode.ok).toBe(true);
    expect(verCode.hashMatched).toBe(true);
    expect(verCode.stateHash).toBe(hash);

    const verJson = parseAndVerifyReplayJson(rawJson);
    expect(verJson.ok).toBe(true);
    expect(verJson.hashMatched).toBe(true);
    expect(verJson.stateHash).toBe(hash);

    // Legacy RL1- code still decodes & verifies identically
    const legacyPayload = {
      v: 1,
      h: hash,
      s: replay.seed,
      t: replay.totalTicks,
      o: { m: 3, d: 1, w: 2, df: 1, rw: 1, uh: 'all', ur: 'all' },
      c: [] as number[][],
    };
    const zeroSim = new RunelineSim(replay.seed, {
      mapId: 'ink_spiral',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
    });
    legacyPayload.h = zeroSim.getStateHash();
    legacyPayload.t = 0;
    const legacyBytes = new TextEncoder().encode(JSON.stringify(legacyPayload));
    let bin = '';
    for (let i = 0; i < legacyBytes.length; i++) bin += String.fromCharCode(legacyBytes[i]!);
    const legacyCode = `${LEGACY_SHARE_CODE_PREFIX}${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
    const verLegacy = parseAndVerifyReplayJson(legacyCode);
    expect(verLegacy.ok).toBe(true);
    expect(verLegacy.hashMatched).toBe(true);
  });

  it('rejects malformed, tampered, truncated RL2 binary, prototype-polluting RL1/JSON, and oversized inputs cleanly', () => {
    expect(decodeReplayShareCode('NOT_RL').ok).toBe(false);
    expect(decodeReplayShareCode('RL2-!!!invalid-base64!!!').ok).toBe(false);
    expect(decodeReplayShareCode('RL1-!!!invalid-base64!!!').ok).toBe(false);
    expect(decodeReplayShareCode(`RL2-${'A'.repeat(130_000)}`).ok).toBe(false);

    const encodeRawV2Bytes = (arr: number[]): string => {
      let bin = '';
      for (const b of arr) bin += String.fromCharCode(b & 0xff);
      return `${SHARE_CODE_PREFIX}${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
    };
    // RL2 invalid version / reserved flags / truncated / trailing garbage / conflicting pool mask bits
    expect(decodeReplayShareCode(encodeRawV2Bytes([0x01, 0, 0, 0, 0, 0, 0])).ok).toBe(false);
    expect(decodeReplayShareCode(encodeRawV2Bytes([0x22, 0, 0, 0, 0, 0, 0])).ok).toBe(false);
    const { replay: sampleRep, hash: sampleHash } = recordSampleMatch({ seed: 11033, waves: 2 });
    const goodV2 = encodeReplayShareCode(sampleRep, sampleHash);
    // Truncated RL2
    expect(decodeReplayShareCode(goodV2.slice(0, goodV2.length - 4)).ok).toBe(false);
    // Trailing garbage byte appended to RL2
    expect(decodeReplayShareCode(`${goodV2}AA`).ok).toBe(false);
    // Conflicting unlockedHeroes mask bits (OPT_UH_ALL | OPT_UH_MASK) in RL2 options
    expect(
      decodeReplayShareCode(
        encodeRawV2Bytes([
          0x1e, // ver=2 | hashU32 | seedU32 | hasOpts
          0xab, 0xcd, 0x12, 0x34, // hash
          1, // seed
          0, // totalTicks
          0x60, // optMask = OPT_UH_ALL (0x20) | OPT_UH_MASK (0x40)
          0, 0, // mask bytes
          0, // cmdCount
        ]),
      ).ok,
    ).toBe(false);
    // Non-canonical (overlong) varint encodings rejected cleanly ([0x80, 0x00] for seed = 0)
    expect(
      decodeReplayShareCode(
        encodeRawV2Bytes([
          0x0e, // ver=2 | hashU32 | seedU32
          0xab, 0xcd, 0x12, 0x34,
          0x80, 0x00, // overlong 0
          0, // totalTicks
          0, // cmdCount
        ]),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(
        encodeRawV2Bytes([
          0x0e,
          0xab, 0xcd, 0x12, 0x34,
          0x81, 0x00, // overlong 1
          0,
          0,
        ]),
      ).ok,
    ).toBe(false);
    // Encoder enforces max option list sizes (prevents >16 heroes / >40 runes silent truncation)
    expect(() =>
      encodeReplayShareCode(
        {
          seed: 1,
          totalTicks: 0,
          options: { starterHeroes: new Array(17).fill(ALL_HERO_IDS[0]!) },
          commands: [],
        },
        'abcd1234',
      ),
    ).toThrow(RangeError);
    expect(() =>
      encodeReplayShareCode(
        {
          seed: 1,
          totalTicks: 0,
          options: { unlockedRunes: new Array(41).fill(ALL_RUNE_IDS[0]!) },
          commands: [],
        },
        'abcd1234',
      ),
    ).toThrow(RangeError);

    const makeRawCode = (obj: unknown): string => {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
      const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
      return `${LEGACY_SHARE_CODE_PREFIX}${b64}`;
    };
    const makeRawJsonStrCode = (jsonStr: string): string => {
      const bytes = new TextEncoder().encode(jsonStr);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
      const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
      return `${LEGACY_SHARE_CODE_PREFIX}${b64}`;
    };

    // Invalid base64url length mod 4 === 1
    expect(decodeReplayShareCode(`${SHARE_CODE_PREFIX}AAAAAAAAA`).ok).toBe(false);
    // Wrong version
    expect(decodeReplayShareCode(makeRawCode({ v: 2, h: 'abc', s: 1, t: 10, c: [] })).ok).toBe(false);
    // Negative delta tick
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[-1, 1]] })).ok,
    ).toBe(false);
    // Tick exceeding totalTicks
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[11, 1]] })).ok,
    ).toBe(false);
    // Out-of-range hero index, slot index, choice index, map index, command op
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[0, 0, 99]] })).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[0, 10, -1]] })).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[0, 2, 0, 8]] })).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[0, 6, 99]] })).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, o: { m: 99 }, c: [] })).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, c: [[0, 77]] })).ok,
    ).toBe(false);
    // Oversized starterHeroes CPU-DoS list & duplicate featuredHeroes rejected
    expect(
      decodeReplayShareCode(
        makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, o: { sh: new Array(25).fill(0) }, c: [] }),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(
        makeRawCode({ v: 1, h: 'abc', s: 1, t: 10, o: { fh: [0, 0] }, c: [] }),
      ).ok,
    ).toBe(false);
    // Real raw-JSON "__proto__" and "constructor" keys in bonusTagCounts rejected
    expect(
      decodeReplayShareCode(
        makeRawJsonStrCode('{"v":1,"h":"abc","s":1,"t":10,"o":{"bt":{"__proto__":1}},"c":[]}'),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareCode(
        makeRawJsonStrCode('{"v":1,"h":"abc","s":1,"t":10,"o":{"bt":{"constructor":1}},"c":[]}'),
      ).ok,
    ).toBe(false);

    // JSON fallback in decodeReplayShareInput enforces identical structural/DoS/option bounds
    expect(
      decodeReplayShareInput(
        JSON.stringify({ version: 1, stateHash: 'abc', replay: { seed: 1, totalTicks: 1e9, commands: [] } }),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareInput(
        JSON.stringify({ version: 1, stateHash: 'abc', replay: { seed: 1, totalTicks: 10, commands: [null] } }),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareInput(
        '{"version":1,"stateHash":"abc","replay":{"seed":1,"totalTicks":10,"options":{"bonusTagCounts":{"__proto__":1}},"commands":[]}}',
      ).ok,
    ).toBe(false);

    // Tampered stateHash fails verifyReplay
    const { replay, hash } = recordSampleMatch({ seed: 11033, waves: 2 });
    const badCode = encodeReplayShareCode(replay, 'deadbeef');
    const ver = parseAndVerifyReplayJson(badCode);
    expect(ver.ok).toBe(false);
    expect(ver.hashMatched).toBe(false);
    // overrideExpectedHash works on both share code and raw SimReplay
    expect(parseAndVerifyReplayJson(badCode, hash).ok).toBe(true);
    expect(parseAndVerifyReplayJson(JSON.stringify(replay), hash).ok).toBe(true);
  });

  it('round-trips all 11 SimCommand variants, UTF-8 bonusTagCounts, featured/starter/partial pools, Endless-length ticks, and totalTicks === 0', () => {
    const richReplay: SimReplay = {
      seed: 11055,
      totalTicks: 200_000, // > 45 min Endless-scale replay
      options: {
        mapId: 'ink_spiral',
        difficulty: 'abyss_seal',
        waveSet: 'm1_full',
        enableDraft: false,
        enableRewards: true,
        startWave: 5,
        unlockedHeroes: ['chizhu', 'jinge', 'linyan', 'moyu', 'chiwei'],
        unlockedRunes: ['rune_ink_weight', 'rune_rapid_brush', 'rune_highland_crown'],
        starterHeroes: ['jinge', 'chizhu'],
        starterRunes: ['rune_ink_weight'],
        featuredHeroes: ['moyu', 'chiwei'],
        featuredRunes: ['rune_highland_crown'],
        bonusTagCounts: { 焰: 2, 霜: 1 },
      },
      commands: [
        { tick: 0, command: { type: 'pick_draft_hero', heroId: 'chizhu' } },
        { tick: 0, command: { type: 'swap_slot', fromSlot: 0, toSlot: 3 } },
        { tick: 0, command: { type: 'move_to_bench', slotIndex: 3 } },
        { tick: 0, command: { type: 'deploy_bench', benchIndex: 0, slotIndex: 2 } },
        { tick: 0, command: { type: 'recruit_hero', heroId: 'linyan' } },
        { tick: 10, command: { type: 'start_wave' } },
        { tick: 120, command: { type: 'cast_ult', slotIndex: 2 } },
        { tick: 500, command: { type: 'reroll_reward' } },
        { tick: 500, command: { type: 'pick_reward', choiceIndex: 1 } },
        { tick: 900, command: { type: 'skip_reward' } },
        { tick: 199_999, command: { type: 'enter_endless' } },
      ],
    };

    const code = encodeReplayShareCode(richReplay, 'abcd1234');
    const decoded = decodeReplayShareCode(code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.bundle.replay).toEqual(richReplay);
    expect(decoded.bundle.stateHash).toBe('abcd1234');

    // Also verify canonical partial pools (bitmask path) + non-hex hash + float seed round-trip cleanly
    const canonicalPartialReplay: SimReplay = {
      seed: 1234.5,
      totalTicks: 120,
      options: {
        unlockedHeroes: [ALL_HERO_IDS[0]!, ALL_HERO_IDS[3]!, ALL_HERO_IDS[15]!],
        unlockedRunes: [ALL_RUNE_IDS[0]!, ALL_RUNE_IDS[17]!, ALL_RUNE_IDS[39]!],
      },
      commands: [{ tick: 10, command: { type: 'start_wave' } }],
    };
    const partialCode = encodeReplayShareCode(canonicalPartialReplay, 'custom_hash_xyz');
    const partialDec = decodeReplayShareCode(partialCode);
    expect(partialDec.ok).toBe(true);
    if (!partialDec.ok) return;
    expect(partialDec.bundle.replay).toEqual(canonicalPartialReplay);
    expect(partialDec.bundle.stateHash).toBe('custom_hash_xyz');

    // Also verify totalTicks === 0 replay initializes finished immediately
    const zeroSim = new RunelineSim(11056, { waveSet: 'm1_full', enableDraft: true, enableRewards: true });
    const zeroReplay = zeroSim.exportReplay();
    const zeroHash = zeroSim.getStateHash();
    const zeroCode = encodeReplayShareCode(zeroReplay, zeroHash);
    expect(parseAndVerifyReplayJson(zeroCode).ok).toBe(true);
    const zeroPlayer = new ReplayPlayer(zeroReplay, zeroHash);
    expect(zeroPlayer.getState().finished).toBe(true);
    expect(zeroPlayer.getState().hashMatched).toBe(true);
  });

  it('plays back bit-identically across 1x/2x/4x stepping, jumpToNextWave, seekToTick, pause, and restart', () => {
    const { replay, hash } = recordSampleMatch({ seed: 11044, waves: 4, mapId: 'ink_spiral' });

    // 1. Live stepped playback using mixed 1x/2x/4x step sizes matches exact stateHash
    const player = new ReplayPlayer(replay, hash, '太极墨涡回放');
    expect(player.getState().currentTick).toBe(0);
    expect(player.getState().finished).toBe(false);

    // Pause stops advancement cleanly
    player.setPaused(true);
    const pausedRes = player.advanceTicks(10);
    expect(pausedRes.stepsRun).toBe(0);
    expect(player.getState().currentTick).toBe(0);

    player.setPaused(false);
    expect(player.cycleSpeed()).toBe(2);
    expect(player.cycleSpeed()).toBe(4);
    expect(player.cycleSpeed()).toBe(1);

    let guard = 0;
    const chunkPattern = [1, 2, 4, 3, 2, 1];
    while (!player.getState().finished && guard < 100_000) {
      player.advanceTicks(chunkPattern[guard % chunkPattern.length]!);
      guard += 1;
    }
    const endState = player.getState();
    expect(endState.finished).toBe(true);
    expect(endState.currentTick).toBe(replay.totalTicks);
    expect(endState.finalHash).toBe(hash);
    expect(endState.hashMatched).toBe(true);
    expect(endState.executedCommands).toBe(replay.commands.length);

    // 2. jumpToNextWave lands cleanly on Wave 2, then Wave 3, then completes with exact hash
    player.restart();
    expect(player.getState().currentTick).toBe(0);
    expect(player.getSnapshot().wave).toBe(1);

    player.jumpToNextWave();
    expect(player.getSnapshot().wave).toBe(2);
    expect(player.getSnapshot().phase).toBe('wave');

    player.jumpToNextWave();
    expect(player.getSnapshot().wave).toBe(3);

    // 3. Forward and backward seekToTick match a fresh player stepped to the exact same tick
    const midTick = Math.floor(replay.totalTicks * 0.45);
    player.seekToTick(midTick);
    const midHashFromBackSeek = player.getSim().getStateHash();

    const refPlayer = new ReplayPlayer(replay, hash);
    refPlayer.advanceTicks(midTick);
    expect(midHashFromBackSeek).toBe(refPlayer.getSim().getStateHash());

    // Seek to end reaches exact finalHash
    player.seekToTick(replay.totalTicks);
    expect(player.getState().finished).toBe(true);
    expect(player.getState().finalHash).toBe(hash);
    expect(player.getState().hashMatched).toBe(true);

    // 4. Tampered or empty expectedHash flags hashMatched === false; omitted expectedHash leaves hashMatched === null
    const tampered = new ReplayPlayer(replay, '00000000');
    tampered.seekToTick(replay.totalTicks);
    expect(tampered.getState().finished).toBe(true);
    expect(tampered.getState().finalHash).toBe(hash);
    expect(tampered.getState().hashMatched).toBe(false);

    const emptyHashPlayer = new ReplayPlayer(replay, '');
    emptyHashPlayer.seekToTick(replay.totalTicks);
    expect(emptyHashPlayer.getState().hashMatched).toBe(false);

    const unverifiedPlayer = new ReplayPlayer(replay);
    unverifiedPlayer.seekToTick(replay.totalTicks);
    expect(unverifiedPlayer.getState().hashMatched).toBeNull();

    // 5. jumpToNextWave during prep/reward does NOT skip the upcoming wave
    const prepSim = new RunelineSim(11088, {
      waveSet: 'm1_full',
      mapId: 'ink_spiral',
      enableDraft: true,
      enableRewards: true,
    });
    const d = prepSim.getSnapshot().draft!;
    for (const h of d.candidates.slice(0, 3)) prepSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    // Step 15 ticks in prep before starting Wave 1, then run Wave 1, step 15 ticks in reward before Wave 2
    prepSim.step(15);
    prepSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 100 && prepSim.getSnapshot().phase === 'wave'; t++) {
      prepSim.step(1);
    }
    prepSim.step(15); // stays in reward at wave=2
    prepSim.issueCommand({ type: 'pick_reward', choiceIndex: 0 });
    prepSim.step(15); // stays in prep at wave=2
    prepSim.issueCommand({ type: 'start_wave' });
    prepSim.step(60);
    const prepReplay = prepSim.exportReplay();
    const prepHash = prepSim.getStateHash();

    const prepPlayer = new ReplayPlayer(prepReplay, prepHash);
    expect(prepPlayer.getSnapshot().phase).toBe('prep');
    expect(prepPlayer.getSnapshot().wave).toBe(1);
    // Jumping from Wave 1 prep lands on Wave 1 start (NOT Wave 2!)
    const j1 = prepPlayer.jumpToNextWave();
    expect(prepPlayer.getSnapshot().phase).toBe('wave');
    expect(prepPlayer.getSnapshot().wave).toBe(1);
    expect(j1.events.some((e) => e.type === 'wave_started' && e.wave === 1)).toBe(true);

    // Jumping from Wave 1 combat lands on Wave 2 start
    const j2 = prepPlayer.jumpToNextWave();
    expect(prepPlayer.getSnapshot().phase).toBe('wave');
    expect(prepPlayer.getSnapshot().wave).toBe(2);
    expect(j2.events.some((e) => e.type === 'wave_started' && e.wave === 2)).toBe(true);

    // Jumping on final recorded wave finishes cleanly with exact hash
    prepPlayer.jumpToNextWave();
    expect(prepPlayer.getState().finished).toBe(true);
    expect(prepPlayer.getState().hashMatched).toBe(true);
  });

  it('renders M11-2 replay watch/share actions in records tab and RL2/.runeline controls in replay tab', () => {
    const store = new MetaProgressStore(null);
    const { replay, hash, sim } = recordSampleMatch({ seed: 11099, waves: 2, mapId: 'ink_spiral' });
    store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...sim.getSnapshot(), phase: 'defeat', baseHp: 0 },
      stateHash: hash,
      replay,
    });
    const baseState = {
      open: true,
      codexSubTab: 'heroes' as const,
      runeFilter: 'all' as const,
      runMode: 'standard' as const,
      todayDailyDate: '2026-12-01',
      dailySeed: 20261201,
      metaData: store.getData(),
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      replayActionNotice: '✓ 已复制紧凑分享码（RL2）',
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    };

    const recordsHtml = renderMetaModalBody({ ...baseState, activeTab: 'records' });
    expect(recordsHtml).toContain('data-watch-run=');
    expect(recordsHtml).toContain('data-copy-run-code=');
    expect(recordsHtml).toContain('data-verify-run=');
    expect(recordsHtml).toContain('data-role="records-replay-notice"');

    const replayHtml = renderMetaModalBody({ ...baseState, activeTab: 'replay' });
    expect(replayHtml).toContain('data-action="watch-replay-input"');
    expect(replayHtml).toContain('data-action="load-current-share-code"');
    expect(replayHtml).toContain('data-action="copy-replay-input"');
    expect(replayHtml).toContain('data-action="export-replay-file"');
    expect(replayHtml).toContain('data-action="import-replay-file"');
    expect(replayHtml).toContain('data-role="replay-action-notice"');
    expect(replayHtml).toContain('RL2-');
  });
});
