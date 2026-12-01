import { describe, expect, it } from 'vitest';
import {
  ALL_DIFFICULTY_IDS,
  ALL_MAP_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  RunelineSim,
  TICK_RATE,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
} from '../../src/headless/bots';
import {
  MetaProgressStore,
  encodeReplayShareCode,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import {
  CUSTOM_CODE_PREFIX,
  MAX_CUSTOM_MUTATORS,
  RLC_WIRE_LIMITS,
  decodeCustomChallengeCode,
  defaultCustomChallengeConfig,
  encodeCustomChallengeCode,
  normalizeCustomChallengeConfig,
  sanitizeCustomSeed,
  type CustomChallengeConfig,
} from '../../src/meta/customChallenge';
import { renderCustomModalBody } from '../../src/ui/customModal';

describe('M12-3: Custom Challenge Workshop (RLC Puzzle Codes & Sandbox Determinism)', () => {
  it('round-trips short RLC puzzle codes across all maps, ascensions, seeds, and 0..3 mutators with checksum validation', () => {
    const cases: CustomChallengeConfig[] = [
      defaultCustomChallengeConfig(1),
      {
        seed: 20261201,
        mapId: 'ink_spiral',
        difficulty: 'abyss_seal',
        mutators: ['mut_turbo_energy', 'mut_glass_cannon', 'mut_horde_surge'],
      },
      {
        seed: 999_999_999,
        mapId: 'star_summit',
        difficulty: 'ink_tribulation',
        mutators: ['mut_overclock_boss'],
      },
      {
        seed: 424242,
        mapId: 'youjian_ravine',
        difficulty: 'normal',
        mutators: ['mut_choke_mastery', 'mut_rich_reroll'],
      },
    ];

    for (const cfg of cases) {
      const code = encodeCustomChallengeCode(cfg);
      expect(code.startsWith(CUSTOM_CODE_PREFIX)).toBe(true);
      expect(code.length).toBeLessThanOrEqual(17);

      // Lowercase / whitespace tolerant decode
      const dec = decodeCustomChallengeCode(`  ${code.toLowerCase()}  `);
      expect(dec.ok).toBe(true);
      if (!dec.ok) continue;
      expect(dec.config).toEqual(normalizeCustomChallengeConfig(cfg));
    }

    // Cover every single map & difficulty combination
    for (const mapId of ALL_MAP_IDS) {
      for (const difficulty of ALL_DIFFICULTY_IDS) {
        const code = encodeCustomChallengeCode({ seed: 123456, mapId, difficulty, mutators: [] });
        const dec = decodeCustomChallengeCode(code);
        expect(dec.ok).toBe(true);
        if (dec.ok) {
          expect(dec.config.mapId).toBe(mapId);
          expect(dec.config.difficulty).toBe(difficulty);
        }
      }
    }

    // Checksum catches single-character typo cleanly
    const valid = encodeCustomChallengeCode(cases[1]!);
    const lastChar = valid[valid.length - 1]!;
    const flipped = valid.slice(0, -1) + (lastChar === 'A' ? 'B' : 'A');
    expect(decodeCustomChallengeCode(flipped).ok).toBe(false);

    // Malformed / oversized / invalid-prefix / >3 mutators rejected cleanly
    expect(decodeCustomChallengeCode('').ok).toBe(false);
    expect(decodeCustomChallengeCode('RL2-AAAA').ok).toBe(false);
    expect(decodeCustomChallengeCode('RLC-ONLYONE').ok).toBe(false);
    expect(decodeCustomChallengeCode('RLC-$$$-123').ok).toBe(false);
    expect(decodeCustomChallengeCode('RLC-0-0').ok).toBe(false);

    // Normalization caps mutators at MAX_CUSTOM_MUTATORS (3) and deduplicates
    const capped = normalizeCustomChallengeConfig({
      seed: -999,
      mutators: [...ALL_WEEKLY_MUTATOR_IDS],
    });
    expect(capped.seed).toBe(999);
    expect(capped.mutators).toHaveLength(MAX_CUSTOM_MUTATORS);
    expect(sanitizeCustomSeed('not-a-number', 777)).toBe(777);
    expect(sanitizeCustomSeed('', 777)).toBe(777);
    expect(sanitizeCustomSeed('   ', 777)).toBe(777);
    expect(sanitizeCustomSeed(0)).toBe(1);
  });

  it('plays a 3-mutator custom challenge deterministically and round-trips bit-exact 60Hz RL2 replay', () => {
    const cfg: CustomChallengeConfig = {
      seed: 88481234,
      mapId: 'ink_spiral',
      difficulty: 'ink_tribulation',
      mutators: ['mut_turbo_energy', 'mut_glass_cannon', 'mut_horde_surge'],
    };
    const sim = new RunelineSim(cfg.seed, {
      enableDraft: true,
      enableRewards: true,
      waveSet: 'm1_full',
      mapId: cfg.mapId,
      difficulty: cfg.difficulty,
      weeklyMutators: cfg.mutators,
    });
    const arch = BUILD_ARCHETYPES.flame_choke;
    performDraft(sim, arch);
    arrangeBoardPlacement(sim, arch, 'optimal');
    sim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 60 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      decideAndCastUlt(sim, 'smart_ult');
    }

    const snap = sim.getSnapshot();
    expect(snap.mapId).toBe('ink_spiral');
    expect(snap.difficulty).toBe('ink_tribulation');
    expect(snap.weeklyMutators).toEqual(cfg.mutators);
    expect(snap.maxBaseHp).toBe(8); // ink_tribulation (16) halved by mut_glass_cannon

    const hash = sim.getStateHash();
    const code = encodeReplayShareCode(sim.exportReplay(), hash);
    const ver = parseAndVerifyReplayJson(code);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
    expect(ver.stateHash).toBe(hash);
  });

  it('renders custom workshop modal HTML with all 4 maps, 3 tiers, 6 mutators, RLC badge, and limit disabling', () => {
    const html = renderCustomModalBody({
      open: true,
      draftConfig: {
        seed: 556677,
        mapId: 'ink_spiral',
        difficulty: 'abyss_seal',
        mutators: ['mut_turbo_energy', 'mut_glass_cannon', 'mut_horde_surge'],
      },
      statusMessage: '✓ 测试状态提示',
    });
    const expectedCode = encodeCustomChallengeCode({
      seed: 556677,
      mapId: 'ink_spiral',
      difficulty: 'abyss_seal',
      mutators: ['mut_turbo_energy', 'mut_glass_cannon', 'mut_horde_surge'],
    });
    expect(html).toContain(expectedCode);
    expect(html).toContain('太极墨涡 ✓');
    expect(html).toContain('3层·绝境 ✓');
    expect(html).toContain('已选 3 / 3');
    expect(html).toContain('disabled'); // remaining 3 unselected mutators disabled at 3/3
    expect(html).toContain('不写入');
    expect(html).toContain('✓ 测试状态提示');
  });

  it('M13-1: suppresses "按新卡池重开" in MetaModal unlocks tab while inside Custom Challenge sandbox', () => {
    const store = new MetaProgressStore(null);
    const baseState = {
      open: true,
      activeTab: 'unlocks' as const,
      codexSubTab: 'heroes' as const,
      runeFilter: 'all' as const,
      runMode: 'standard' as const,
      todayDailyDate: '2026-12-01',
      dailySeed: 123456,
      metaData: store.getData(),
      unlockedHeroCount: store.getUnlockedHeroCount(),
      unlockedRuneCount: store.getUnlockedRuneCount(),
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    };

    // Standard mode with pool mismatch still shows restart prompt
    const stdHtml = renderMetaModalBody({ ...baseState, isCustomMode: false });
    expect(stdHtml).toContain('按新卡池重开');

    // Custom sandbox mode uses full fair pool intentionally -> MUST NOT prompt to restart standard pool
    const customHtml = renderMetaModalBody({ ...baseState, isCustomMode: true });
    expect(customHtml).not.toContain('按新卡池重开');
  });

  it('M14-3: supports extended 3-part RLC codes for 8+ mutators/maps/ascensions with strict checksum & bounds validation', () => {
    expect(RLC_WIRE_LIMITS.maxMutators).toBeGreaterThanOrEqual(30);
    expect(RLC_WIRE_LIMITS.maxMaps).toBeGreaterThanOrEqual(8);
    expect(RLC_WIRE_LIMITS.maxDifficulties).toBeGreaterThanOrEqual(8);

    const cfg: CustomChallengeConfig = {
      seed: 20261202,
      mapId: 'ink_spiral',
      difficulty: 'abyss_seal',
      mutators: [ALL_WEEKLY_MUTATOR_IDS[0]!, ALL_WEEKLY_MUTATOR_IDS[3]!, ALL_WEEKLY_MUTATOR_IDS[5]!],
    };
    const extCode = encodeCustomChallengeCode(cfg, true);
    expect(extCode.startsWith(CUSTOM_CODE_PREFIX)).toBe(true);
    expect(extCode.slice(CUSTOM_CODE_PREFIX.length).split('-')).toHaveLength(3);
    expect(extCode.length).toBeLessThanOrEqual(20);

    const dec = decodeCustomChallengeCode(` ${extCode.toLowerCase()} `);
    expect(dec.ok).toBe(true);
    if (dec.ok) {
      expect(dec.config).toEqual(normalizeCustomChallengeConfig(cfg));
    }

    // Single-char typo caught by 6-bit FNV checksum
    const parts = extCode.slice(CUSTOM_CODE_PREFIX.length).split('-');
    const mutatedMut = parts[1] === '1' ? '2' : '1';
    expect(decodeCustomChallengeCode(`${CUSTOM_CODE_PREFIX}${parts[0]}-${mutatedMut}-${parts[2]}`).ok).toBe(false);
    // 4-part malformed code rejected
    expect(decodeCustomChallengeCode(`${extCode}-EXTRA`).ok).toBe(false);

    // Verbatim frozen pre-M14-3 (eefaac2) RLC v1 codes decode identically and re-encode bit-for-bit identical
    const frozenLegacyRlcV1: readonly { code: string; expected: CustomChallengeConfig }[] = [
      {
        code: 'RLC-FV-C29N5',
        expected: {
          seed: 20261201,
          mapId: 'ink_spiral',
          difficulty: 'abyss_seal',
          mutators: ['mut_turbo_energy', 'mut_glass_cannon', 'mut_horde_surge'],
        },
      },
      {
        code: 'RLC-39I-GJDGXR',
        expected: {
          seed: 999_999_999,
          mapId: 'star_summit',
          difficulty: 'ink_tribulation',
          mutators: ['mut_overclock_boss'],
        },
      },
      {
        code: 'RLC-BB5-93CI',
        expected: {
          seed: 424242,
          mapId: 'youjian_ravine',
          difficulty: 'normal',
          mutators: ['mut_choke_mastery', 'mut_rich_reroll'],
        },
      },
    ];
    for (const tc of frozenLegacyRlcV1) {
      const parsed = decodeCustomChallengeCode(tc.code);
      expect(parsed.ok, tc.code).toBe(true);
      if (parsed.ok) {
        expect(parsed.config).toEqual(tc.expected);
        expect(encodeCustomChallengeCode(parsed.config)).toBe(tc.code);
      }
    }
  });
});
