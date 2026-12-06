import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  HERO_DEFS,
  MAP_DEFS,
  RUNE_DEFS,
  type MapId,
} from '../../src/sim';
import {
  ALL_ARCHETYPE_IDS,
  BUILD_ARCHETYPES,
  analyzeBalanceHealth,
  executeCli,
  formatBalanceHealthMarkdown,
  formatBalanceMatrixMarkdown,
  formatCliHelp,
  makeMatrixMapSeeds,
  parseCliArgs,
  resolveBalanceHealthThresholds,
  runBalanceHealthAudit,
  runBalanceMatrix,
  type BalanceMatrixReport,
  type BalanceMatrixSummaryRow,
  type StatBucket,
} from '../../src/headless';

function makeSyntheticMatrix(overrides?: {
  overallWinRate?: number;
  totalRuns?: number;
  heroOverrides?: Partial<Record<string, { picks: number; wins: number }>>;
  archetypeWinRates?: readonly number[];
  mapWinRates?: readonly number[];
  runeOverrides?: Partial<Record<string, { picks: number; wins: number }>>;
}): BalanceMatrixReport {
  const totalRuns = overrides?.totalRuns ?? 200;
  const overallWinRate = overrides?.overallWinRate ?? 0.6;
  const totalWins = Math.round(totalRuns * overallWinRate);

  const archWrs = overrides?.archetypeWinRates ?? [0.62, 0.6, 0.58, 0.64, 0.56];
  const byArchetype: BalanceMatrixSummaryRow[] = ALL_ARCHETYPE_IDS.map((id, i) => {
    const wr = archWrs[i] ?? overallWinRate;
    const runs = Math.round(totalRuns / ALL_ARCHETYPE_IDS.length);
    return {
      id,
      name: BUILD_ARCHETYPES[id].name,
      runs,
      wins: Math.round(runs * wr),
      winRate: wr,
      avgWave: 29,
      avgBaseHp: 12,
      avgUltsPerWave: 1.5,
      perfectUltRate: 0.75,
    };
  });

  const mapWrs = overrides?.mapWinRates ?? [0.64, 0.6, 0.6, 0.58, 0.58];
  const byMap: BalanceMatrixSummaryRow[] = ALL_MAP_IDS.map((id: MapId, i) => {
    const wr = mapWrs[i] ?? overallWinRate;
    const runs = Math.round(totalRuns / ALL_MAP_IDS.length);
    return {
      id,
      name: MAP_DEFS[id].name,
      runs,
      wins: Math.round(runs * wr),
      winRate: wr,
      avgWave: 29,
      avgBaseHp: 12,
      avgUltsPerWave: 1.5,
      perfectUltRate: 0.75,
    };
  });

  const heroStats: StatBucket[] = [];
  for (const heroId of ALL_HERO_IDS) {
    const custom = overrides?.heroOverrides?.[heroId];
    if (custom && custom.picks === 0) {
      // Simulate real aggregateTelemetry omitting 0-pick heroes
      continue;
    }
    const picks = custom?.picks ?? 30;
    const wins = custom?.wins ?? Math.round(picks * overallWinRate);
    heroStats.push({
      id: heroId,
      name: HERO_DEFS[heroId].name,
      picks,
      pickRate: totalRuns > 0 ? picks / totalRuns : 0,
      wins,
      winRate: picks > 0 ? wins / picks : 0,
    });
  }

  const runeStats: StatBucket[] = ALL_RUNE_IDS.map((runeId, idx) => {
    const custom = overrides?.runeOverrides?.[runeId];
    const picks = custom?.picks ?? (idx < 12 ? 20 : 0);
    const wins = custom?.wins ?? Math.round(picks * overallWinRate);
    return {
      id: runeId,
      name: RUNE_DEFS[runeId].name,
      picks,
      pickRate: totalRuns > 0 ? picks / totalRuns : 0,
      wins,
      winRate: picks > 0 ? wins / picks : 0,
    };
  });

  return {
    baseSeed: 202630,
    runsPerCell: Math.max(1, Math.round(totalRuns / 25)),
    seedMode: 'paired',
    difficulty: 'normal',
    ultPolicy: 'smart_ult',
    placementPolicy: 'optimal',
    waveSet: 'm1_full',
    maps: [...ALL_MAP_IDS],
    archetypes: [...ALL_ARCHETYPE_IDS],
    weeklyMutators: [],
    totalRuns,
    totalWins,
    overallWinRate,
    avgWave: 29.0,
    avgUltsPerWave: 1.5,
    perfectUltRate: 0.75,
    cells: [],
    byMap,
    byArchetype,
    heroStats,
    runeStats,
    synergyStats: [],
  };
}

describe('Block 30: Balance Health & Outlier Diagnostic Engine + Unified Headless CLI', () => {
  it('evaluates healthy balanced matrices with OK status and accounts for all 21 registered heroes', () => {
    const healthy = makeSyntheticMatrix();
    const report = analyzeBalanceHealth(healthy, undefined, {
      smartWinRate: 0.6,
      spamWinRate: 0.4,
      winRateGap: 0.2,
      smartAvgWave: 29.1,
      spamAvgWave: 26.8,
      avgWaveGap: 2.3,
      totalRunsPerPolicy: 200,
    });

    expect(report.status).toBe('ok');
    expect(report.findings).toHaveLength(0);
    expect(report.heroRows).toHaveLength(ALL_HERO_IDS.length);
    expect(report.heroRows.every((r) => r.status === 'ok')).toBe(true);
    expect(report.archetypeSpread).toBeCloseTo(0.08, 6);
    expect(report.mapSpread).toBeCloseTo(0.06, 6);
    expect(report.topRunes).toHaveLength(8);
    expect(report.bottomRunes).toHaveLength(4); // 12 picked runes: 8 top + 4 non-overlapping bottom
    const topIds = new Set(report.topRunes.map((r) => r.id));
    expect(report.bottomRunes.every((r) => !topIds.has(r.id))).toBe(true);

    const md = formatBalanceHealthMarkdown(report);
    expect(md).toContain('[OK]');
    expect(md).toContain(`全 ${ALL_HERO_IDS.length} 英雄胜率与出场健康度`);
    expect(md).toContain('无超模、垫底或极差异常');
    expect(md).toContain('Manual Skill Gap');
  });

  it('detects overpowered, underpowered, 0-pick, low-pick+OP niche heroes, wide spreads, outlier runes, and inverted skill gap', () => {
    const skewed = makeSyntheticMatrix({
      totalRuns: 300,
      overallWinRate: 0.5,
      heroOverrides: {
        // Alert overpowered (+35pp >= 27pp)
        yanzhui: { picks: 40, wins: 34 },
        // Warn underpowered (-20pp in [-27pp, -18pp])
        jinge: { picks: 30, wins: 9 },
        // Alert 0-pick dead hero (omitted from raw heroStats, must still surface!)
        chigang: { picks: 0, wins: 0 },
        // Low-pick (<4% of 300 = 12) yet >= minHeroPicks (6) AND +40pp OP -> emits both low_pick and overpowered
        xuanshu: { picks: 10, wins: 9 },
      },
      // Spread = 0.85 - 0.25 = 0.60 (>= 0.45 alert), also individual OP/UP alerts
      archetypeWinRates: [0.85, 0.5, 0.5, 0.4, 0.25],
      // Spread = 0.72 - 0.34 = 0.38 (warn > 0.30, < 0.45)
      mapWinRates: [0.72, 0.5, 0.5, 0.44, 0.34],
      runeOverrides: {
        rune_mercy_cut: { picks: 20, wins: 18 }, // 90% (+40pp alert)
      },
    });

    const report = analyzeBalanceHealth(skewed, undefined, {
      smartWinRate: 0.48,
      spamWinRate: 0.52,
      winRateGap: -0.04,
      smartAvgWave: 28.0,
      spamAvgWave: 28.4,
      avgWaveGap: -0.4,
      totalRunsPerPolicy: 300,
    });

    expect(report.status).toBe('alert');
    expect(report.heroRows).toHaveLength(ALL_HERO_IDS.length);

    const byHero = new Map(report.heroRows.map((r) => [r.id, r]));
    expect(byHero.get('yanzhui')?.status).toBe('overpowered');
    expect(byHero.get('jinge')?.status).toBe('underpowered');
    expect(byHero.get('chigang')?.status).toBe('low_pick');
    expect(byHero.get('chigang')?.picks).toBe(0);
    expect(byHero.get('xuanshu')?.status).toBe('overpowered');

    // Findings include exact scopes, kinds, severities, and alert-before-warn ordering
    const firstWarnIdx = report.findings.findIndex((f) => f.severity === 'warn');
    const lastAlertIdx = report.findings.map((f) => f.severity).lastIndexOf('alert');
    expect(lastAlertIdx).toBeGreaterThanOrEqual(0);
    expect(firstWarnIdx).toBeGreaterThan(lastAlertIdx);

    expect(
      report.findings.some(
        (f) => f.scope === 'hero' && f.id === 'yanzhui' && f.kind === 'overpowered' && f.severity === 'alert',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'hero' && f.id === 'jinge' && f.kind === 'underpowered' && f.severity === 'warn',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'hero' && f.id === 'chigang' && f.kind === 'low_pick' && f.severity === 'alert',
      ),
    ).toBe(true);
    expect(
      report.findings.some((f) => f.scope === 'hero' && f.id === 'xuanshu' && f.kind === 'low_pick'),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'hero' && f.id === 'xuanshu' && f.kind === 'overpowered' && f.severity === 'alert',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'archetype' && f.kind === 'wide_spread' && f.severity === 'alert',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'map' && f.kind === 'wide_spread' && f.severity === 'warn',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'rune' && f.id === 'rune_mercy_cut' && f.kind === 'overpowered' && f.severity === 'alert',
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) => f.scope === 'skill_gap' && f.kind === 'skill_gap_inverted' && f.severity === 'alert',
      ),
    ).toBe(true);

    const md = formatBalanceHealthMarkdown(report);
    expect(md).toContain('[ALERT]');
    expect(md).toContain('[ALERT][skill_gap/skill_gap_inverted]');
    expect(md).toContain('0 次登场');
  });

  it('handles empty 0-run matrices and invalid threshold overrides safely without NaN', () => {
    const empty = makeSyntheticMatrix({ totalRuns: 0, overallWinRate: 0 });
    const thresholds = resolveBalanceHealthThresholds({
      minHeroPicks: -10,
      heroDeltaThreshold: Number.NaN,
      minSkillGap: 2.5,
    });
    expect(thresholds.minHeroPicks).toBe(1);
    expect(thresholds.heroDeltaThreshold).toBe(0.18);
    expect(thresholds.minSkillGap).toBe(1);

    const report = analyzeBalanceHealth(empty, thresholds, null);
    expect(report.status).toBe('ok');
    expect(report.findings).toHaveLength(0);
    expect(report.heroRows).toHaveLength(ALL_HERO_IDS.length);
    expect(Number.isNaN(report.archetypeSpread)).toBe(false);
    expect(Number.isNaN(report.mapSpread)).toBe(false);
  });

  it('guards IEEE-754 threshold boundaries, ignores 0-run rows in spread, and labels small-sample rune fallback honestly', () => {
    // P1-2: Exact IEEE-754 boundary cases (0.58 - 0.4 = 0.17999999999999994; 0.2 * 1.5 = 0.30000000000000004)
    const boundary = makeSyntheticMatrix({
      totalRuns: 200,
      overallWinRate: 0.4,
      heroOverrides: {
        // 58% vs 40% = +18.0pp exact (warn at default 0.18)
        yanzhui: { picks: 50, wins: 29 },
        // 70% vs 40% = +30.0pp exact (alert at heroDelta=0.20 * 1.5 = 0.30000000000000004)
        jinge: { picks: 50, wins: 35 },
      },
      archetypeWinRates: [0.58, 0.4, 0.4, 0.4, 0.4],
      mapWinRates: [0.58, 0.4, 0.4, 0.4, 0.4],
      runeOverrides: {
        // 62% vs 40% = +22.0pp exact (warn at default 0.22)
        rune_mercy_cut: { picks: 50, wins: 31 },
      },
    });
    const bDefault = analyzeBalanceHealth(boundary, undefined, {
      smartWinRate: 0.4,
      spamWinRate: 0.4 + 1e-16, // tiny negative float noise must NOT trigger alert
      winRateGap: -1e-16,
      smartAvgWave: 28,
      spamAvgWave: 28,
      avgWaveGap: 0,
      totalRunsPerPolicy: 200,
    });
    expect(
      bDefault.findings.some((f) => f.scope === 'hero' && f.id === 'yanzhui' && f.kind === 'overpowered'),
    ).toBe(true);
    expect(
      bDefault.findings.some((f) => f.scope === 'archetype' && f.kind === 'overpowered'),
    ).toBe(true);
    expect(bDefault.findings.some((f) => f.scope === 'map' && f.kind === 'overpowered')).toBe(true);
    expect(
      bDefault.findings.some((f) => f.scope === 'rune' && f.id === 'rune_mercy_cut' && f.kind === 'overpowered'),
    ).toBe(true);
    expect(
      bDefault.findings.find((f) => f.scope === 'skill_gap')?.severity,
    ).toBe('warn');

    const bDelta20 = analyzeBalanceHealth(boundary, { heroDeltaThreshold: 0.2 }, null);
    expect(
      bDelta20.findings.find((f) => f.scope === 'hero' && f.id === 'jinge')?.severity,
    ).toBe('alert');

    // P1-3: Zero-run archetype/map rows must NOT fabricate false wide_spread alerts
    const partial = makeSyntheticMatrix({ totalRuns: 100, overallWinRate: 0.7 });
    const withZeroRows: BalanceMatrixReport = {
      ...partial,
      byArchetype: partial.byArchetype.map((r, i) =>
        i === 0 ? { ...r, runs: 0, wins: 0, winRate: 0 } : { ...r, runs: 25, wins: 18, winRate: 0.72 },
      ),
      byMap: partial.byMap.map((r, i) =>
        i === 0 ? { ...r, runs: 0, wins: 0, winRate: 0 } : { ...r, runs: 25, wins: 17, winRate: 0.68 },
      ),
    };
    const partialHealth = analyzeBalanceHealth(withZeroRows, undefined, null);
    expect(partialHealth.archetypeSpread).toBe(0);
    expect(partialHealth.mapSpread).toBe(0);
    expect(partialHealth.findings.some((f) => f.kind === 'wide_spread')).toBe(false);

    // P1-4: Small-sample rune fallback heading must explicitly note fallback instead of claiming n>=6
    const tinyRunes = makeSyntheticMatrix({
      totalRuns: 10,
      overallWinRate: 0.6,
      runeOverrides: Object.fromEntries(
        ALL_RUNE_IDS.map((id, idx) => [id, { picks: idx < 3 ? 2 : 0, wins: idx < 3 ? 1 : 0 }]),
      ),
    });
    const tinyHealth = analyzeBalanceHealth(tinyRunes, { minRunePicks: 6 }, null);
    const tinyMd = formatBalanceHealthMarkdown(tinyHealth);
    expect(tinyMd).toContain('暂无达标 n≥6，回退展示全部已选符文');
    expect(tinyMd).not.toContain('符文表现 Top / Bottom（门槛 n≥6）');
  });

  it('reuses spam_ult primary matrix cleanly when includeSkillGap is enabled under spam_ult policy', () => {
    const spamAudit = runBalanceHealthAudit({
      baseSeed: 202631,
      runsPerCell: 1,
      difficulty: 'normal',
      ultPolicy: 'spam_ult',
      waveSet: 'm0',
      maps: ['qingya_trail'],
      archetypes: ['flame_choke'],
      includeSkillGap: true,
    });
    expect(spamAudit.matrix.ultPolicy).toBe('spam_ult');
    expect(spamAudit.skillGap).not.toBeNull();
    expect(spamAudit.skillGap!.spamWinRate).toBe(spamAudit.matrix.overallWinRate);
    expect(spamAudit.skillGap!.spamAvgWave).toBe(spamAudit.matrix.avgWave);
    expect(spamAudit.skillGap!.totalRunsPerPolicy).toBe(1);
  }, 30_000);

  it('runs deterministic real Balance Health Audits with weeklyMutators forwarding & paired skill-gap check', () => {
    const opts = {
      baseSeed: 202630,
      runsPerCell: 1,
      difficulty: 'normal' as const,
      waveSet: 'm1_trial' as const,
      maps: ['qingya_trail'] as const,
      archetypes: ['flame_choke', 'blade_highland'] as const,
      weeklyMutators: ['mut_crossfire_tempo', 'mut_crossfire_tempo'] as const,
      includeSkillGap: true,
    };

    const a = runBalanceHealthAudit(opts);
    const b = runBalanceHealthAudit(opts);
    expect(a.matrix.weeklyMutators).toEqual(['mut_crossfire_tempo']);
    expect(a.matrix.totalRuns).toBe(2);
    expect(a.heroRows).toHaveLength(ALL_HERO_IDS.length);
    expect(a.skillGap).not.toBeNull();
    expect(a.skillGap!.totalRunsPerPolicy).toBe(2);
    expect(b.matrix.overallWinRate).toBe(a.matrix.overallWinRate);
    expect(b.heroRows).toEqual(a.heroRows);
    expect(b.findings).toEqual(a.findings);
    expect(b.skillGap).toEqual(a.skillGap);

    // Non-vacuous check: weeklyMutators actually propagates into runBalanceMatrix markdown & simOptions
    const baseline = runBalanceMatrix({
      baseSeed: 202630,
      runsPerCell: 1,
      difficulty: 'normal',
      waveSet: 'm1_trial',
      maps: ['qingya_trail'],
      archetypes: ['flame_choke', 'blade_highland'],
    });
    expect(baseline.weeklyMutators).toEqual([]);
    const matrixMd = formatBalanceMatrixMarkdown(a.matrix);
    expect(matrixMd).toContain('mut=连阵交锋');
    expect(
      a.matrix.avgUltsPerWave !== baseline.avgUltsPerWave ||
        a.matrix.avgWave !== baseline.avgWave ||
        a.matrix.overallWinRate !== baseline.overallWinRate ||
        a.matrix.perfectUltRate !== baseline.perfectUltRate,
    ).toBe(true);
  }, 60_000);

  it('parses all 7 CLI modes strictly, rejects invalid/conflicting arguments, and executes JSON audit end-to-end', () => {
    expect(parseCliArgs(['--help'])).toEqual({ mode: 'help' });
    expect(parseCliArgs(['-h'])).toEqual({ mode: 'help' });
    expect(formatCliHelp()).toContain('--audit');
    expect(formatCliHelp()).toContain('--mutators-matrix');
    expect(formatCliHelp()).toContain('--spotlight');

    expect(parseCliArgs(['--seed=42', '--runs=5', '--waves=m0', '--json'])).toEqual({
      mode: 'suite',
      seed: 42,
      runs: 5,
      waveSet: 'm0',
      asJson: true,
    });

    expect(
      parseCliArgs([
        '--matrix',
        '--difficulty=ink_tribulation',
        '--policy=spam_ult',
        '--maps=qingya_trail,mirror_crossing,qingya_trail',
        '--archetypes=flame_choke,frost_shatter',
        '--mutators=mut_crossfire_tempo,mut_gate_crescendo',
      ]),
    ).toMatchObject({
      mode: 'matrix',
      difficulty: 'ink_tribulation',
      ultPolicy: 'spam_ult',
      maps: ['qingya_trail', 'mirror_crossing'],
      archetypes: ['flame_choke', 'frost_shatter'],
      weeklyMutators: ['mut_crossfire_tempo', 'mut_gate_crescendo'],
    });

    expect(
      parseCliArgs([
        '--audit',
        '--runs=4',
        '--skill-gap',
        '--min-picks=8',
        '--hero-delta=0.2',
        '--mutators=mut_gate_crescendo',
      ]),
    ).toMatchObject({
      mode: 'audit',
      runs: 4,
      includeSkillGap: true,
      weeklyMutators: ['mut_gate_crescendo'],
      thresholds: { minHeroPicks: 8, minRunePicks: 8, heroDeltaThreshold: 0.2 },
    });

    expect(parseCliArgs(['--endless', '--max-wave=55', '--difficulty=abyss_seal'])).toMatchObject({
      mode: 'endless',
      maxEndlessWave: 55,
      difficulty: 'abyss_seal',
    });

    expect(
      parseCliArgs([
        '--mutators-matrix',
        '--map=star_summit',
        '--mutators=mut_crossfire_tempo',
        '--no-baseline',
      ]),
    ).toMatchObject({
      mode: 'mutators-matrix',
      mapId: 'star_summit',
      mutators: ['mut_crossfire_tempo'],
      includeBaseline: false,
    });

    expect(
      parseCliArgs(['--spotlight', '--map=youjian_ravine', '--no-endless', '--no-mutators']),
    ).toMatchObject({
      mode: 'spotlight',
      mapId: 'youjian_ravine',
      includeEndless: false,
      includeMutators: false,
    });

    // Strict rejection on conflicting modes, unknown/typo/cross-mode/duplicate/mutually-exclusive flags & bad values
    expect(() => parseCliArgs(['--matrix', '--audit'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--skil-gap'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--map=mirror_crossing'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--mutators-matrix', '--maps=star_summit'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--spotlight', '--difficulty=abyss_seal'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--endless', '--waves=m0'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--runs', '5'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--runs=5', '--runs=10'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--runs=5', '--runs=bad'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--audit'])).toThrow(RangeError);
    expect(() =>
      parseCliArgs(['--spotlight', '--no-mutators', '--mutators=mut_crossfire_tempo']),
    ).toThrow(RangeError);
    expect(() => parseCliArgs(['--spotlight', '--no-endless', '--max-wave=50'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--difficulty=hell'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--policy=auto'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--waves=m99'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--maps=unknown_map'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--maps='])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--archetypes=bogus'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--matrix', '--mutators=mut_fake'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--endless', '--max-wave=20'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--runs=0'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--audit', '--hero-delta=1.5'])).toThrow(RangeError);

    // End-to-end CLI execution
    expect(executeCli(['--help'])).toContain('Runeline Headless Simulation');
    const jsonOut = executeCli([
      '--audit',
      '--seed=202630',
      '--runs=1',
      '--waves=m1_trial',
      '--maps=qingya_trail',
      '--archetypes=flame_choke',
      '--mutators=mut_gate_crescendo',
      '--json',
    ]);
    const parsed = JSON.parse(jsonOut) as {
      matrix: { weeklyMutators: string[]; totalRuns: number };
      heroRows: unknown[];
    };
    expect(parsed.matrix.weeklyMutators).toEqual(['mut_gate_crescendo']);
    expect(parsed.matrix.totalRuns).toBe(1);
    expect(parsed.heroRows).toHaveLength(ALL_HERO_IDS.length);
  }, 20_000);

  it('Block 33: supports --independent-seeds canonical per-map seed streams in matrix/audit/CLI while preserving paired default', () => {
    // 1) makeMatrixMapSeeds: paired shares identical seeds across maps; independent produces
    //    canonical map-index-keyed streams with zero overlap across all 5 maps
    const pairedA = makeMatrixMapSeeds(202633, 'qingya_trail', 6, 'paired');
    const pairedB = makeMatrixMapSeeds(202633, 'mirror_crossing', 6, 'paired');
    expect(pairedA).toEqual(pairedB);

    const seenIndependent = new Set<number>();
    for (const mapId of ALL_MAP_IDS) {
      const seeds = makeMatrixMapSeeds(202633, mapId, 6, 'independent');
      expect(seeds).toHaveLength(6);
      for (const s of seeds) {
        expect(seenIndependent.has(s)).toBe(false);
        seenIndependent.add(s);
      }
    }
    expect(seenIndependent.size).toBe(ALL_MAP_IDS.length * 6);

    // 2) Single-map subset matches full-map order bit-for-bit under seedMode='independent'
    const singleMirror = runBalanceMatrix({
      baseSeed: 202633,
      runsPerCell: 1,
      waveSet: 'm0',
      maps: ['mirror_crossing'],
      archetypes: ['flame_choke'],
      seedMode: 'independent',
    });
    const multiMirror = runBalanceMatrix({
      baseSeed: 202633,
      runsPerCell: 1,
      waveSet: 'm0',
      maps: ['qingya_trail', 'mirror_crossing'],
      archetypes: ['flame_choke'],
      seedMode: 'independent',
    });
    expect(singleMirror.seedMode).toBe('independent');
    expect(multiMirror.seedMode).toBe('independent');
    const mirrorFromSingle = singleMirror.cells.find((c) => c.mapId === 'mirror_crossing')!;
    const mirrorFromMulti = multiMirror.cells.find((c) => c.mapId === 'mirror_crossing')!;
    expect(mirrorFromMulti).toEqual(mirrorFromSingle);

    // 3) Markdown tags independent-seeds only when active (default paired stays unchanged)
    expect(formatBalanceMatrixMarkdown(singleMirror)).toContain('independent-seeds');
    const pairedSingle = runBalanceMatrix({
      baseSeed: 202633,
      runsPerCell: 1,
      waveSet: 'm0',
      maps: ['mirror_crossing'],
      archetypes: ['flame_choke'],
    });
    expect(pairedSingle.seedMode).toBe('paired');
    expect(formatBalanceMatrixMarkdown(pairedSingle)).not.toContain('independent-seeds');

    // 4) runBalanceHealthAudit + includeSkillGap forwards seedMode='independent' consistently
    const indAudit = runBalanceHealthAudit({
      baseSeed: 202633,
      runsPerCell: 1,
      waveSet: 'm0',
      maps: ['qingya_trail', 'mirror_crossing'],
      archetypes: ['flame_choke'],
      seedMode: 'independent',
      includeSkillGap: true,
    });
    expect(indAudit.matrix.seedMode).toBe('independent');
    expect(indAudit.skillGap).not.toBeNull();
    expect(indAudit.skillGap!.totalRunsPerPolicy).toBe(2);
    expect(formatBalanceHealthMarkdown(indAudit)).toContain('independent-seeds');

    // 5) Strict CLI parsing, mode guards, duplicate rejection & end-to-end execution
    expect(formatCliHelp()).toContain('--independent-seeds');
    expect(parseCliArgs(['--matrix'])).toMatchObject({ mode: 'matrix', seedMode: 'paired' });
    expect(parseCliArgs(['--matrix', '--independent-seeds'])).toMatchObject({
      mode: 'matrix',
      seedMode: 'independent',
    });
    expect(parseCliArgs(['--audit', '--independent-seeds'])).toMatchObject({
      mode: 'audit',
      seedMode: 'independent',
    });
    expect(() => parseCliArgs(['--independent-seeds'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--endless', '--independent-seeds'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--mutators-matrix', '--independent-seeds'])).toThrow(RangeError);
    expect(() => parseCliArgs(['--spotlight', '--independent-seeds'])).toThrow(RangeError);
    expect(() =>
      parseCliArgs(['--audit', '--independent-seeds', '--independent-seeds']),
    ).toThrow(RangeError);

    const cliJson = executeCli([
      '--audit',
      '--seed=202633',
      '--runs=1',
      '--waves=m0',
      '--maps=mirror_crossing',
      '--archetypes=flame_choke',
      '--independent-seeds',
      '--json',
    ]);
    const cliParsed = JSON.parse(cliJson) as { matrix: { seedMode: string } };
    expect(cliParsed.matrix.seedMode).toBe('independent');
  }, 30_000);
});
