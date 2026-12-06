import {
  ALL_DIFFICULTY_IDS,
  ALL_MAP_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  isValidDifficultyId,
  isValidMapId,
  isValidWeeklyMutatorId,
  type DifficultyId,
  type MapId,
  type WaveSetId,
  type WeeklyMutatorId,
} from '../sim';
import { ALL_ARCHETYPE_IDS, type BuildArchetypeId, type UltPolicy } from './bots';
import {
  formatBalanceHealthMarkdown,
  formatBalanceMatrixMarkdown,
  formatEndlessMatrixMarkdown,
  formatMapSpotlightMarkdown,
  formatMutatorMatrixMarkdown,
  formatSuiteMarkdown,
  runBalanceHealthAudit,
  runBalanceMatrix,
  runEndlessMatrix,
  runFullSuite,
  runMapSpotlight,
  runMutatorMatrix,
  type BalanceHealthThresholds,
  type MatrixSeedMode,
} from './runner';

export type CliMode =
  | 'help'
  | 'suite'
  | 'matrix'
  | 'audit'
  | 'endless'
  | 'mutators-matrix'
  | 'spotlight';

export type ParsedCliCommand =
  | { readonly mode: 'help' }
  | {
      readonly mode: 'suite';
      readonly seed: number;
      readonly runs: number;
      readonly waveSet: WaveSetId;
      readonly asJson: boolean;
    }
  | {
      readonly mode: 'matrix';
      readonly seed: number;
      readonly runs: number;
      readonly waveSet: WaveSetId;
      readonly difficulty: DifficultyId;
      readonly ultPolicy: UltPolicy;
      readonly maps?: readonly MapId[];
      readonly archetypes?: readonly BuildArchetypeId[];
      readonly weeklyMutators?: readonly WeeklyMutatorId[];
      readonly seedMode: MatrixSeedMode;
      readonly asJson: boolean;
    }
  | {
      readonly mode: 'audit';
      readonly seed: number;
      readonly runs: number;
      readonly waveSet: WaveSetId;
      readonly difficulty: DifficultyId;
      readonly ultPolicy: UltPolicy;
      readonly maps?: readonly MapId[];
      readonly archetypes?: readonly BuildArchetypeId[];
      readonly weeklyMutators?: readonly WeeklyMutatorId[];
      readonly seedMode: MatrixSeedMode;
      readonly includeSkillGap: boolean;
      readonly thresholds?: BalanceHealthThresholds;
      readonly asJson: boolean;
    }
  | {
      readonly mode: 'endless';
      readonly seed: number;
      readonly runs: number;
      readonly difficulty: DifficultyId;
      readonly ultPolicy: UltPolicy;
      readonly maxEndlessWave: number;
      readonly maps?: readonly MapId[];
      readonly archetypes?: readonly BuildArchetypeId[];
      readonly asJson: boolean;
    }
  | {
      readonly mode: 'mutators-matrix';
      readonly seed: number;
      readonly runs: number;
      readonly difficulty: DifficultyId;
      readonly ultPolicy: UltPolicy;
      readonly mapId: MapId;
      readonly archetypes?: readonly BuildArchetypeId[];
      readonly mutators?: readonly WeeklyMutatorId[];
      readonly includeBaseline: boolean;
      readonly asJson: boolean;
    }
  | {
      readonly mode: 'spotlight';
      readonly seed: number;
      readonly runs: number;
      readonly mapId: MapId;
      readonly ultPolicy: UltPolicy;
      readonly archetypes?: readonly BuildArchetypeId[];
      readonly mutators?: readonly WeeklyMutatorId[];
      readonly maxEndlessWave: number;
      readonly includeEndless: boolean;
      readonly includeMutators: boolean;
      readonly asJson: boolean;
    };

const VALID_POLICIES: readonly UltPolicy[] = ['smart_ult', 'spam_ult', 'no_ult'];
const VALID_WAVESETS: readonly WaveSetId[] = ['m0', 'm1_trial', 'm1_full'];
const VALID_ARCHETYPE_SET = new Set<string>(ALL_ARCHETYPE_IDS);
const VALID_WAVESET_SET = new Set<string>(VALID_WAVESETS);

type ExecutableCliMode = Exclude<CliMode, 'help'>;

const MODE_ALLOWED_FLAGS: Readonly<
  Record<ExecutableCliMode, { readonly bools: readonly string[]; readonly prefixes: readonly string[] }>
> = {
  suite: {
    bools: ['--json'],
    prefixes: ['--seed=', '--runs=', '--waves='],
  },
  matrix: {
    bools: ['--matrix', '--json', '--independent-seeds'],
    prefixes: [
      '--seed=',
      '--runs=',
      '--waves=',
      '--difficulty=',
      '--policy=',
      '--maps=',
      '--archetypes=',
      '--mutators=',
    ],
  },
  audit: {
    bools: ['--audit', '--json', '--skill-gap', '--independent-seeds'],
    prefixes: [
      '--seed=',
      '--runs=',
      '--waves=',
      '--difficulty=',
      '--policy=',
      '--maps=',
      '--archetypes=',
      '--mutators=',
      '--min-picks=',
      '--hero-delta=',
    ],
  },
  endless: {
    bools: ['--endless', '--json'],
    prefixes: [
      '--seed=',
      '--runs=',
      '--difficulty=',
      '--policy=',
      '--max-wave=',
      '--maps=',
      '--archetypes=',
    ],
  },
  'mutators-matrix': {
    bools: ['--mutators-matrix', '--json', '--no-baseline'],
    prefixes: [
      '--seed=',
      '--runs=',
      '--difficulty=',
      '--policy=',
      '--map=',
      '--archetypes=',
      '--mutators=',
    ],
  },
  spotlight: {
    bools: ['--spotlight', '--json', '--no-endless', '--no-mutators'],
    prefixes: [
      '--seed=',
      '--runs=',
      '--map=',
      '--policy=',
      '--archetypes=',
      '--mutators=',
      '--max-wave=',
    ],
  },
};

const ALL_KNOWN_BOOL_FLAGS = new Set<string>(
  Object.values(MODE_ALLOWED_FLAGS).flatMap((spec) => spec.bools),
);
const ALL_KNOWN_PREFIXES = Array.from(
  new Set<string>(Object.values(MODE_ALLOWED_FLAGS).flatMap((spec) => spec.prefixes)),
);

function validateArgvForMode(argv: readonly string[], mode: ExecutableCliMode): void {
  const spec = MODE_ALLOWED_FLAGS[mode];
  const allowedBools = new Set<string>(spec.bools);
  const seen = new Set<string>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (allowedBools.has(token)) {
      if (seen.has(token)) {
        throw new RangeError(`Duplicate flag "${token}"`);
      }
      seen.add(token);
      continue;
    }

    const matchedPrefix = spec.prefixes.find((p) => token.startsWith(p));
    if (matchedPrefix !== undefined) {
      if (seen.has(matchedPrefix)) {
        throw new RangeError(`Duplicate flag "${matchedPrefix}..."`);
      }
      seen.add(matchedPrefix);
      continue;
    }

    const isKnownElsewhere =
      ALL_KNOWN_BOOL_FLAGS.has(token) || ALL_KNOWN_PREFIXES.some((p) => token.startsWith(p));
    if (isKnownElsewhere) {
      const modeLabel = mode === 'suite' ? 'default suite' : `--${mode}`;
      throw new RangeError(`Unsupported flag "${token}" for mode "${modeLabel}"`);
    }
    throw new RangeError(`Unknown or malformed argument "${token}" (use --flag=value syntax)`);
  }
}

function findArgValue(argv: readonly string[], prefix: string): string | undefined {
  const found = argv.find((a) => a.startsWith(prefix));
  return found !== undefined ? found.slice(prefix.length) : undefined;
}

function parseStrictInt(argv: readonly string[], prefix: string, fallback: number, min: number): number {
  const raw = findArgValue(argv, prefix);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new RangeError(`Invalid integer for ${prefix}${raw} (expected integer >= ${min})`);
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    throw new RangeError(`Out-of-range integer for ${prefix}${raw} (expected >= ${min})`);
  }
  return parsed;
}

function parseStrictRatio(
  argv: readonly string[],
  prefix: string,
  min: number,
  max: number,
): number | undefined {
  const raw = findArgValue(argv, prefix);
  if (raw === undefined) return undefined;
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new RangeError(`Invalid ratio for ${prefix}${raw} (expected number in [${min}, ${max}])`);
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new RangeError(`Out-of-range ratio for ${prefix}${raw} (expected in [${min}, ${max}])`);
  }
  return parsed;
}

function parseWaveSet(argv: readonly string[], fallback: WaveSetId): WaveSetId {
  const raw = findArgValue(argv, '--waves=');
  if (raw === undefined) return fallback;
  if (!VALID_WAVESET_SET.has(raw)) {
    throw new RangeError(`Unknown waveSet "${raw}" (valid: ${VALID_WAVESETS.join(', ')})`);
  }
  return raw as WaveSetId;
}

function parseDifficulty(argv: readonly string[]): DifficultyId {
  const raw = findArgValue(argv, '--difficulty=');
  if (raw === undefined) return 'normal';
  if (!isValidDifficultyId(raw)) {
    throw new RangeError(`Unknown difficulty "${raw}" (valid: ${ALL_DIFFICULTY_IDS.join(', ')})`);
  }
  return raw;
}

function parsePolicy(argv: readonly string[]): UltPolicy {
  const raw = findArgValue(argv, '--policy=');
  if (raw === undefined) return 'smart_ult';
  if (!VALID_POLICIES.includes(raw as UltPolicy)) {
    throw new RangeError(`Unknown policy "${raw}" (valid: ${VALID_POLICIES.join(', ')})`);
  }
  return raw as UltPolicy;
}

function parseSingleMap(argv: readonly string[], fallback: MapId): MapId {
  const raw = findArgValue(argv, '--map=');
  if (raw === undefined) return fallback;
  if (!isValidMapId(raw)) {
    throw new RangeError(`Unknown map "${raw}" (valid: ${ALL_MAP_IDS.join(', ')})`);
  }
  return raw;
}

function parseCsvList(raw: string, flagName: string): string[] {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) {
    throw new RangeError(`Empty list provided for ${flagName}`);
  }
  return Array.from(new Set(parts));
}

function parseMapsList(argv: readonly string[]): readonly MapId[] | undefined {
  const raw = findArgValue(argv, '--maps=');
  if (raw === undefined) return undefined;
  const items = parseCsvList(raw, '--maps=');
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (!isValidMapId(item)) {
      throw new RangeError(`Unknown map "${item}" in --maps (valid: ${ALL_MAP_IDS.join(', ')})`);
    }
  }
  return items as MapId[];
}

function parseArchetypesList(argv: readonly string[]): readonly BuildArchetypeId[] | undefined {
  const raw = findArgValue(argv, '--archetypes=');
  if (raw === undefined) return undefined;
  const items = parseCsvList(raw, '--archetypes=');
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (!VALID_ARCHETYPE_SET.has(item)) {
      throw new RangeError(
        `Unknown archetype "${item}" in --archetypes (valid: ${ALL_ARCHETYPE_IDS.join(', ')})`,
      );
    }
  }
  return items as BuildArchetypeId[];
}

function parseMutatorsList(argv: readonly string[]): readonly WeeklyMutatorId[] | undefined {
  const raw = findArgValue(argv, '--mutators=');
  if (raw === undefined) return undefined;
  const items = parseCsvList(raw, '--mutators=');
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (!isValidWeeklyMutatorId(item)) {
      throw new RangeError(
        `Unknown mutator "${item}" in --mutators (valid: ${ALL_WEEKLY_MUTATOR_IDS.join(', ')})`,
      );
    }
  }
  return items as WeeklyMutatorId[];
}

export function formatCliHelp(): string {
  return [
    'Runeline Headless Simulation & Balance Telemetry CLI',
    '',
    'Modes (choose at most one; default is full A/B validation suite):',
    '  (default)           runFullSuite (--seed=202611 --runs=30 --waves=m1_trial --json)',
    '  --matrix            runBalanceMatrix across maps x archetypes',
    '                      [--difficulty=normal|ink_tribulation|abyss_seal] [--policy=smart_ult]',
    '                      [--waves=m1_full] [--maps=a,b] [--archetypes=a,b] [--mutators=a,b] [--independent-seeds]',
    '  --audit             runBalanceHealthAudit (all 21 heroes, 5 archetypes, 5 maps, runes + outlier flags)',
    '                      [all --matrix flags] [--skill-gap] [--min-picks=6] [--hero-delta=0.18]',
    '  --endless           runEndlessMatrix (W31..max-wave + 10 Endless Pacts telemetry)',
    '                      [--difficulty=normal] [--policy=smart_ult] [--max-wave=60] [--maps=...] [--archetypes=...]',
    '  --mutators-matrix   runMutatorMatrix (paired baseline vs mutators)',
    '                      [--map=mirror_crossing] [--difficulty=normal] [--mutators=...] [--no-baseline]',
    '  --spotlight         runMapSpotlight (3-tier campaign + Endless + core mutators on one map)',
    '                      [--map=mirror_crossing] [--max-wave=50] [--no-endless] [--no-mutators]',
    '  --help, -h          show this usage message',
  ].join('\n');
}

export function parseCliArgs(argv: readonly string[]): ParsedCliCommand {
  if (argv.includes('--help') || argv.includes('-h')) {
    return { mode: 'help' };
  }

  const modeFlags: ExecutableCliMode[] = [];
  if (argv.includes('--matrix')) modeFlags.push('matrix');
  if (argv.includes('--audit')) modeFlags.push('audit');
  if (argv.includes('--endless')) modeFlags.push('endless');
  if (argv.includes('--mutators-matrix')) modeFlags.push('mutators-matrix');
  if (argv.includes('--spotlight')) modeFlags.push('spotlight');

  if (modeFlags.length > 1) {
    throw new RangeError(
      `Conflicting mode flags: ${modeFlags.map((m) => `--${m}`).join(', ')} (choose at most one)`,
    );
  }

  const mode: ExecutableCliMode = modeFlags[0] ?? 'suite';
  validateArgvForMode(argv, mode);

  const seed = parseStrictInt(argv, '--seed=', 202611, 0);
  const asJson = argv.includes('--json');

  if (mode === 'suite') {
    return {
      mode: 'suite',
      seed,
      runs: parseStrictInt(argv, '--runs=', 30, 1),
      waveSet: parseWaveSet(argv, 'm1_trial'),
      asJson,
    };
  }

  if (mode === 'matrix') {
    return {
      mode: 'matrix',
      seed,
      runs: parseStrictInt(argv, '--runs=', 10, 1),
      waveSet: parseWaveSet(argv, 'm1_full'),
      difficulty: parseDifficulty(argv),
      ultPolicy: parsePolicy(argv),
      maps: parseMapsList(argv),
      archetypes: parseArchetypesList(argv),
      weeklyMutators: parseMutatorsList(argv),
      seedMode: argv.includes('--independent-seeds') ? 'independent' : 'paired',
      asJson,
    };
  }

  if (mode === 'audit') {
    const minPicksRaw = findArgValue(argv, '--min-picks=');
    const minPicks =
      minPicksRaw !== undefined ? parseStrictInt(argv, '--min-picks=', 6, 1) : undefined;
    const heroDelta = parseStrictRatio(argv, '--hero-delta=', 0.01, 1);
    const thresholds: BalanceHealthThresholds | undefined =
      minPicks !== undefined || heroDelta !== undefined
        ? {
            ...(minPicks !== undefined ? { minHeroPicks: minPicks, minRunePicks: minPicks } : {}),
            ...(heroDelta !== undefined ? { heroDeltaThreshold: heroDelta } : {}),
          }
        : undefined;
    return {
      mode: 'audit',
      seed,
      runs: parseStrictInt(argv, '--runs=', 10, 1),
      waveSet: parseWaveSet(argv, 'm1_full'),
      difficulty: parseDifficulty(argv),
      ultPolicy: parsePolicy(argv),
      maps: parseMapsList(argv),
      archetypes: parseArchetypesList(argv),
      weeklyMutators: parseMutatorsList(argv),
      seedMode: argv.includes('--independent-seeds') ? 'independent' : 'paired',
      includeSkillGap: argv.includes('--skill-gap'),
      thresholds,
      asJson,
    };
  }

  if (mode === 'endless') {
    return {
      mode: 'endless',
      seed,
      runs: parseStrictInt(argv, '--runs=', 6, 1),
      difficulty: parseDifficulty(argv),
      ultPolicy: parsePolicy(argv),
      maxEndlessWave: parseStrictInt(argv, '--max-wave=', 60, 31),
      maps: parseMapsList(argv),
      archetypes: parseArchetypesList(argv),
      asJson,
    };
  }

  if (mode === 'mutators-matrix') {
    return {
      mode: 'mutators-matrix',
      seed,
      runs: parseStrictInt(argv, '--runs=', 6, 1),
      difficulty: parseDifficulty(argv),
      ultPolicy: parsePolicy(argv),
      mapId: parseSingleMap(argv, 'mirror_crossing'),
      archetypes: parseArchetypesList(argv),
      mutators: parseMutatorsList(argv),
      includeBaseline: !argv.includes('--no-baseline'),
      asJson,
    };
  }

  // mode === 'spotlight'
  const includeEndless = !argv.includes('--no-endless');
  const includeMutators = !argv.includes('--no-mutators');
  const mutators = parseMutatorsList(argv);
  if (!includeMutators && mutators !== undefined) {
    throw new RangeError('Conflicting flags: --no-mutators cannot be combined with --mutators=');
  }
  if (!includeEndless && findArgValue(argv, '--max-wave=') !== undefined) {
    throw new RangeError('Conflicting flags: --no-endless cannot be combined with --max-wave=');
  }
  return {
    mode: 'spotlight',
    seed,
    runs: parseStrictInt(argv, '--runs=', 4, 1),
    mapId: parseSingleMap(argv, 'mirror_crossing'),
    ultPolicy: parsePolicy(argv),
    archetypes: parseArchetypesList(argv),
    mutators,
    maxEndlessWave: parseStrictInt(argv, '--max-wave=', 50, 31),
    includeEndless,
    includeMutators,
    asJson,
  };
}

export function executeCli(argv: readonly string[]): string {
  const cmd = parseCliArgs(argv);
  if (cmd.mode === 'help') {
    return formatCliHelp();
  }
  if (cmd.mode === 'suite') {
    const report = runFullSuite(cmd.seed, cmd.runs, cmd.waveSet);
    return cmd.asJson ? JSON.stringify(report, null, 2) : formatSuiteMarkdown(report);
  }
  if (cmd.mode === 'matrix') {
    const report = runBalanceMatrix({
      baseSeed: cmd.seed,
      runsPerCell: cmd.runs,
      waveSet: cmd.waveSet,
      difficulty: cmd.difficulty,
      ultPolicy: cmd.ultPolicy,
      maps: cmd.maps,
      archetypes: cmd.archetypes,
      weeklyMutators: cmd.weeklyMutators,
      seedMode: cmd.seedMode,
    });
    return cmd.asJson ? JSON.stringify(report, null, 2) : formatBalanceMatrixMarkdown(report);
  }
  if (cmd.mode === 'audit') {
    const report = runBalanceHealthAudit({
      baseSeed: cmd.seed,
      runsPerCell: cmd.runs,
      waveSet: cmd.waveSet,
      difficulty: cmd.difficulty,
      ultPolicy: cmd.ultPolicy,
      maps: cmd.maps,
      archetypes: cmd.archetypes,
      weeklyMutators: cmd.weeklyMutators,
      seedMode: cmd.seedMode,
      includeSkillGap: cmd.includeSkillGap,
      thresholds: cmd.thresholds,
    });
    return cmd.asJson ? JSON.stringify(report, null, 2) : formatBalanceHealthMarkdown(report);
  }
  if (cmd.mode === 'endless') {
    const report = runEndlessMatrix({
      baseSeed: cmd.seed,
      runsPerCell: cmd.runs,
      difficulty: cmd.difficulty,
      ultPolicy: cmd.ultPolicy,
      maxEndlessWave: cmd.maxEndlessWave,
      maps: cmd.maps,
      archetypes: cmd.archetypes,
    });
    return cmd.asJson ? JSON.stringify(report, null, 2) : formatEndlessMatrixMarkdown(report);
  }
  if (cmd.mode === 'mutators-matrix') {
    const report = runMutatorMatrix({
      baseSeed: cmd.seed,
      runsPerArchetype: cmd.runs,
      difficulty: cmd.difficulty,
      ultPolicy: cmd.ultPolicy,
      mapId: cmd.mapId,
      archetypes: cmd.archetypes,
      mutators: cmd.mutators,
      includeBaseline: cmd.includeBaseline,
    });
    return cmd.asJson ? JSON.stringify(report, null, 2) : formatMutatorMatrixMarkdown(report);
  }
  const report = runMapSpotlight({
    baseSeed: cmd.seed,
    runsPerArchetype: cmd.runs,
    mapId: cmd.mapId,
    ultPolicy: cmd.ultPolicy,
    archetypes: cmd.archetypes,
    mutators: cmd.includeMutators ? cmd.mutators : [],
    maxEndlessWave: cmd.maxEndlessWave,
    includeEndless: cmd.includeEndless,
  });
  return cmd.asJson ? JSON.stringify(report, null, 2) : formatMapSpotlightMarkdown(report);
}
