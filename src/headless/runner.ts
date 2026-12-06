import {
  ALL_DIFFICULTY_IDS,
  ALL_ENDLESS_PACT_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  DIFFICULTY_DEFS,
  ENDLESS_PACT_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  WEEKLY_MUTATOR_DEFS,
  type DifficultyId,
  type EndlessPactId,
  type HeroId,
  type HeroStar,
  type MapId,
  type RuneId,
  type RunelineSimOptions,
  type Tag,
  type WaveSetId,
  type WeeklyMutatorId,
} from '../sim';
import {
  ALL_ARCHETYPE_IDS,
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
  type BuildArchetypeId,
  type PlacementPolicy,
  type UltPolicy,
} from './bots';

const BOT_REACTION_STEP_TICKS = 6; // 0.1s human reaction window for 10/30-wave batches
const CONTROLLED_STEP_TICKS = 1; // exact 60Hz tick check for controlled M0 A/B benchmark
const NO_ULT_STEP_TICKS = 15; // fast step when bot never casts ults
const MAX_TICKS_PER_WAVE = TICK_RATE * 180;

export interface SimRunConfig {
  readonly seed: number;
  readonly archetype: BuildArchetypeId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly simOptions?: RunelineSimOptions;
  /** Optional Endless wave cap (e.g. 60): upon Wave 30 victory, enters Endless and plays through this wave inclusive. */
  readonly maxEndlessWave?: number;
}

export interface SimRunResult {
  readonly seed: number;
  readonly archetype: BuildArchetypeId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly victory: boolean;
  readonly finalWave: number;
  readonly totalWaves: number;
  readonly baseHp: number;
  readonly totalTicks: number;
  readonly totalLeaks: number;
  readonly totalKills: number;
  readonly totalUltsCast: number;
  readonly perfectUlts: number;
  readonly goodUlts: number;
  readonly earlyUlts: number;
  readonly perfectRate: number;
  readonly ultsPerWave: number;
  readonly maxStarReached: HeroStar;
  readonly finalHeroes: readonly { readonly id: HeroId; readonly star: HeroStar }[];
  readonly finalRunes: readonly RuneId[];
  readonly activeSynergies: readonly { readonly tag: Tag; readonly tier: 2 | 4 | 6 }[];
  readonly enteredEndless?: boolean;
  readonly endlessPacts?: readonly EndlessPactId[];
}

export interface StatBucket {
  readonly id: string;
  readonly name: string;
  readonly picks: number;
  readonly pickRate: number;
  readonly wins: number;
  readonly winRate: number;
}

export interface ComboStatBucket extends StatBucket {
  readonly baselineWinRate: number;
  readonly lift: number;
}

export interface BatchConfig {
  readonly label: string;
  readonly seeds: readonly number[];
  readonly archetype: BuildArchetypeId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly simOptions?: RunelineSimOptions;
}

export interface BatchSummary {
  readonly label: string;
  readonly archetype: BuildArchetypeId;
  readonly archetypeName: string;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly runs: number;
  readonly wins: number;
  readonly winRate: number;
  readonly avgWave: number;
  readonly avgBaseHp: number;
  readonly avgLeaks: number;
  readonly avgUltsPerWave: number;
  readonly perfectUltRate: number;
  readonly earlyUltRate: number;
  readonly avgRunesOwned: number;
  readonly star2PlusRate: number;
  readonly heroStats: readonly StatBucket[];
  readonly runeStats: readonly StatBucket[];
  readonly synergyStats: readonly StatBucket[];
}

export interface SuiteReport {
  readonly seedCount: number;
  readonly baseSeed: number;
  readonly waveSet: WaveSetId;
  readonly roguelikeRuns: number;
  readonly roguelikeWinRate: number;
  readonly ultComparison: readonly BatchSummary[];
  readonly terrainComparison: readonly BatchSummary[];
  readonly archetypeBuilds: readonly BatchSummary[];
  readonly aggregateHeroStats: readonly StatBucket[];
  readonly aggregateRuneStats: readonly StatBucket[];
  readonly aggregateSynergyStats: readonly StatBucket[];
  readonly aggregateRuneSynergyCombos: readonly ComboStatBucket[];
  readonly aggregateRunePairCombos: readonly ComboStatBucket[];
  readonly aggregateSynergyPairCombos: readonly ComboStatBucket[];
}

export function runSingleSimulation(config: SimRunConfig): SimRunResult {
  const archetype = BUILD_ARCHETYPES[config.archetype];
  const sim = new RunelineSim(
    config.seed,
    config.simOptions ?? { enableDraft: true, enableRewards: true },
  );

  let perfectUlts = 0;
  let goodUlts = 0;
  let earlyUlts = 0;

  const baseTotalWaves = sim.getSnapshot().totalWaves;
  const targetEndlessWave =
    config.maxEndlessWave !== undefined && Number.isFinite(config.maxEndlessWave)
      ? Math.max(baseTotalWaves + 1, Math.min(200, Math.floor(config.maxEndlessWave)))
      : undefined;
  const maxPhaseSteps = (targetEndlessWave ?? baseTotalWaves) * 4 + 16;
  let guard = 0;
  while (guard++ < maxPhaseSteps) {
    const snap = sim.getSnapshot();
    if (snap.phase === 'defeat') break;
    if (snap.phase === 'victory') {
      if (targetEndlessWave !== undefined && !snap.endlessMode) {
        if (!sim.issueCommand({ type: 'enter_endless' })) break;
        continue;
      }
      break;
    }
    if (targetEndlessWave !== undefined && snap.endlessMode && snap.wave > targetEndlessWave) {
      break;
    }

    if (snap.phase === 'draft') {
      performDraft(sim, archetype);
      continue;
    }

    if (snap.phase === 'reward') {
      performRewardPick(sim, archetype);
      continue;
    }

    if (snap.phase === 'prep') {
      arrangeBoardPlacement(sim, archetype, config.placementPolicy);
      if (!sim.issueCommand({ type: 'start_wave' })) break;

      const stepSize =
        config.ultPolicy === 'no_ult'
          ? NO_ULT_STEP_TICKS
          : config.simOptions?.waveSet === 'm1_trial' || config.simOptions?.waveSet === 'm1_full'
            ? BOT_REACTION_STEP_TICKS
            : CONTROLLED_STEP_TICKS;
      let waveTicks = 0;
      while (waveTicks < MAX_TICKS_PER_WAVE) {
        sim.step(stepSize);
        waveTicks += stepSize;

        const evs = sim.drainEvents();
        for (let i = 0; i < evs.length; i++) {
          const ev = evs[i]!;
          if (ev.type === 'ult_impact') {
            if (ev.timingGrade === 'perfect') perfectUlts += 1;
            else if (ev.timingGrade === 'early') earlyUlts += 1;
            else goodUlts += 1;
          }
        }

        const cur = sim.getSnapshot();
        if (cur.phase !== 'wave') break;

        if (decideAndCastUlt(sim, config.ultPolicy)) {
          const castEvs = sim.drainEvents();
          for (let i = 0; i < castEvs.length; i++) {
            const ev = castEvs[i]!;
            if (ev.type === 'ult_impact') {
              if (ev.timingGrade === 'perfect') perfectUlts += 1;
              else if (ev.timingGrade === 'early') earlyUlts += 1;
              else goodUlts += 1;
            }
          }
          if (sim.getSnapshot().phase !== 'wave') break;
        }
      }
    }
  }

  const end = sim.getSnapshot();
  const totalImpacts = perfectUlts + goodUlts + earlyUlts;
  let maxStar: HeroStar = 1;
  for (let i = 0; i < end.heroes.length; i++) {
    const st = end.heroes[i]!.star;
    if (st > maxStar) maxStar = st;
  }
  for (let i = 0; i < end.bench.length; i++) {
    const st = end.bench[i]!.star;
    if (st > maxStar) maxStar = st;
  }

  const wavesPlayed = Math.max(
    1,
    end.endlessMode
      ? end.phase === 'defeat'
        ? end.wave
        : Math.max(end.totalWaves, end.wave - 1)
      : end.phase === 'victory'
        ? end.totalWaves
        : end.wave,
  );
  const activeSynergies: { tag: Tag; tier: 2 | 4 | 6 }[] = [];
  for (let i = 0; i < end.synergies.length; i++) {
    const s = end.synergies[i]!;
    if (s.activeTier > 0) {
      activeSynergies.push({ tag: s.tag, tier: s.activeTier as 2 | 4 | 6 });
    }
  }

  return {
    seed: config.seed,
    archetype: config.archetype,
    ultPolicy: config.ultPolicy,
    placementPolicy: config.placementPolicy,
    victory: end.phase === 'victory' || end.endlessMode,
    finalWave: end.wave,
    totalWaves: end.totalWaves,
    baseHp: end.baseHp,
    totalTicks: end.tick,
    totalLeaks: end.stats.enemiesLeaked,
    totalKills: end.stats.enemiesKilled,
    totalUltsCast: end.stats.ultCasts,
    perfectUlts,
    goodUlts,
    earlyUlts,
    perfectRate: totalImpacts > 0 ? perfectUlts / totalImpacts : 0,
    ultsPerWave: end.stats.ultCasts / wavesPlayed,
    maxStarReached: maxStar,
    finalHeroes: end.heroes.map((h) => ({ id: h.id, star: h.star })),
    finalRunes: [...end.runes],
    activeSynergies,
    ...(targetEndlessWave !== undefined
      ? {
          enteredEndless: end.endlessMode,
          endlessPacts: [...end.endlessPacts],
        }
      : {}),
  };
}

function buildBuckets(
  counts: Map<string, { name: string; picks: number; wins: number }>,
  totalRuns: number,
): StatBucket[] {
  return [...counts.entries()]
    .map(([id, v]) => ({
      id,
      name: v.name,
      picks: v.picks,
      pickRate: totalRuns > 0 ? v.picks / totalRuns : 0,
      wins: v.wins,
      winRate: v.picks > 0 ? v.wins / v.picks : 0,
    }))
    .sort(
      (a, b) =>
        (b.picks > 0 ? 1 : 0) - (a.picks > 0 ? 1 : 0) ||
        b.winRate - a.winRate ||
        b.picks - a.picks ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

function buildComboBuckets(
  counts: Map<string, { name: string; picks: number; wins: number }>,
  totalRuns: number,
  baselineWinRate: number,
): ComboStatBucket[] {
  return [...counts.entries()]
    .map(([id, v]) => {
      const winRate = v.picks > 0 ? v.wins / v.picks : 0;
      return {
        id,
        name: v.name,
        picks: v.picks,
        pickRate: totalRuns > 0 ? v.picks / totalRuns : 0,
        wins: v.wins,
        winRate,
        baselineWinRate,
        lift: winRate - baselineWinRate,
      };
    })
    .sort(
      (a, b) =>
        b.winRate - a.winRate ||
        b.picks - a.picks ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

function aggregateTelemetry(results: readonly SimRunResult[]): {
  heroStats: StatBucket[];
  runeStats: StatBucket[];
  synergyStats: StatBucket[];
  runeSynergyCombos: ComboStatBucket[];
  runePairCombos: ComboStatBucket[];
  synergyPairCombos: ComboStatBucket[];
  baselineWinRate: number;
} {
  const heroMap = new Map<string, { name: string; picks: number; wins: number }>();
  const runeMap = new Map<string, { name: string; picks: number; wins: number }>();
  const synMap = new Map<string, { name: string; picks: number; wins: number }>();
  const runeSynMap = new Map<string, { name: string; picks: number; wins: number }>();
  const runePairMap = new Map<string, { name: string; picks: number; wins: number }>();
  const synPairMap = new Map<string, { name: string; picks: number; wins: number }>();

  // Pre-seed all 40 runes so even 0-pick runes appear transparently in the audit table
  for (let i = 0; i < ALL_RUNE_IDS.length; i++) {
    const id = ALL_RUNE_IDS[i]!;
    runeMap.set(id, { name: RUNE_DEFS[id].name, picks: 0, wins: 0 });
  }

  let totalWins = 0;
  for (const r of results) {
    if (r.victory) totalWins += 1;

    const seenHeroes = new Set<HeroId>();
    for (const h of r.finalHeroes) {
      if (seenHeroes.has(h.id)) continue;
      seenHeroes.add(h.id);
      const cur = heroMap.get(h.id) ?? { name: HERO_DEFS[h.id].name, picks: 0, wins: 0 };
      cur.picks += 1;
      if (r.victory) cur.wins += 1;
      heroMap.set(h.id, cur);
    }

    for (const runeId of r.finalRunes) {
      const cur = runeMap.get(runeId) ?? { name: RUNE_DEFS[runeId].name, picks: 0, wins: 0 };
      cur.picks += 1;
      if (r.victory) cur.wins += 1;
      runeMap.set(runeId, cur);
    }

    const synKeys: string[] = [];
    for (const syn of r.activeSynergies) {
      const key = `${syn.tag}(${syn.tier})`;
      synKeys.push(key);
      const cur = synMap.get(key) ?? { name: key, picks: 0, wins: 0 };
      cur.picks += 1;
      if (r.victory) cur.wins += 1;
      synMap.set(key, cur);
    }

    // Rune × Synergy combinations
    for (let i = 0; i < r.finalRunes.length; i++) {
      const runeId = r.finalRunes[i]!;
      const runeName = RUNE_DEFS[runeId].name;
      for (let j = 0; j < synKeys.length; j++) {
        const synKey = synKeys[j]!;
        const comboId = `${runeId}+${synKey}`;
        const cur = runeSynMap.get(comboId) ?? {
          name: `${runeName} + ${synKey}`,
          picks: 0,
          wins: 0,
        };
        cur.picks += 1;
        if (r.victory) cur.wins += 1;
        runeSynMap.set(comboId, cur);
      }
    }

    // Unordered Rune × Rune pairs
    const sortedRunes = [...r.finalRunes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (let i = 0; i < sortedRunes.length; i++) {
      const a = sortedRunes[i]!;
      for (let j = i + 1; j < sortedRunes.length; j++) {
        const b = sortedRunes[j]!;
        const pairId = `${a}+${b}`;
        const cur = runePairMap.get(pairId) ?? {
          name: `${RUNE_DEFS[a].name} + ${RUNE_DEFS[b].name}`,
          picks: 0,
          wins: 0,
        };
        cur.picks += 1;
        if (r.victory) cur.wins += 1;
        runePairMap.set(pairId, cur);
      }
    }

    // Unordered Synergy × Synergy pairs
    const sortedSyns = [...synKeys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (let i = 0; i < sortedSyns.length; i++) {
      const a = sortedSyns[i]!;
      for (let j = i + 1; j < sortedSyns.length; j++) {
        const b = sortedSyns[j]!;
        const pairId = `${a}+${b}`;
        const cur = synPairMap.get(pairId) ?? {
          name: `${a} + ${b}`,
          picks: 0,
          wins: 0,
        };
        cur.picks += 1;
        if (r.victory) cur.wins += 1;
        synPairMap.set(pairId, cur);
      }
    }
  }

  const totalRuns = results.length;
  const baselineWinRate = totalRuns > 0 ? totalWins / totalRuns : 0;
  return {
    heroStats: buildBuckets(heroMap, totalRuns),
    runeStats: buildBuckets(runeMap, totalRuns),
    synergyStats: buildBuckets(synMap, totalRuns),
    runeSynergyCombos: buildComboBuckets(runeSynMap, totalRuns, baselineWinRate),
    runePairCombos: buildComboBuckets(runePairMap, totalRuns, baselineWinRate),
    synergyPairCombos: buildComboBuckets(synPairMap, totalRuns, baselineWinRate),
    baselineWinRate,
  };
}

export function runBatchSimulation(config: BatchConfig): {
  summary: BatchSummary;
  results: SimRunResult[];
} {
  const results: SimRunResult[] = [];
  for (let i = 0; i < config.seeds.length; i++) {
    results.push(
      runSingleSimulation({
        seed: config.seeds[i]!,
        archetype: config.archetype,
        ultPolicy: config.ultPolicy,
        placementPolicy: config.placementPolicy,
        simOptions: config.simOptions,
      }),
    );
  }

  const runs = results.length;
  let wins = 0;
  let sumWave = 0;
  let sumHp = 0;
  let sumLeaks = 0;
  let sumUltsPerWave = 0;
  let sumPerfect = 0;
  let sumEarly = 0;
  let sumImpacts = 0;
  let sumRunes = 0;
  let star2Plus = 0;

  for (const r of results) {
    if (r.victory) wins += 1;
    sumWave += r.finalWave;
    sumHp += r.baseHp;
    sumLeaks += r.totalLeaks;
    sumUltsPerWave += r.ultsPerWave;
    sumPerfect += r.perfectUlts;
    sumEarly += r.earlyUlts;
    sumImpacts += r.perfectUlts + r.goodUlts + r.earlyUlts;
    sumRunes += r.finalRunes.length;
    if (r.maxStarReached >= 2) star2Plus += 1;
  }

  const telemetry = aggregateTelemetry(results);

  const summary: BatchSummary = {
    label: config.label,
    archetype: config.archetype,
    archetypeName: BUILD_ARCHETYPES[config.archetype].name,
    ultPolicy: config.ultPolicy,
    placementPolicy: config.placementPolicy,
    runs,
    wins,
    winRate: runs > 0 ? wins / runs : 0,
    avgWave: runs > 0 ? sumWave / runs : 0,
    avgBaseHp: runs > 0 ? sumHp / runs : 0,
    avgLeaks: runs > 0 ? sumLeaks / runs : 0,
    avgUltsPerWave: runs > 0 ? sumUltsPerWave / runs : 0,
    perfectUltRate: sumImpacts > 0 ? sumPerfect / sumImpacts : 0,
    earlyUltRate: sumImpacts > 0 ? sumEarly / sumImpacts : 0,
    avgRunesOwned: runs > 0 ? sumRunes / runs : 0,
    star2PlusRate: runs > 0 ? star2Plus / runs : 0,
    heroStats: telemetry.heroStats,
    runeStats: telemetry.runeStats,
    synergyStats: telemetry.synergyStats,
  };

  return { summary, results };
}

export function makeSeedList(baseSeed: number, count: number): number[] {
  const seeds: number[] = [];
  for (let i = 0; i < count; i++) {
    seeds.push(baseSeed + i * 97);
  }
  return seeds;
}

/**
 * Runs the full validation suite:
 * 1. Controlled Ult-Timing A/B (same 3-starter squad, no rewards): smart_ult vs spam_ult vs no_ult
 * 2. Controlled Terrain-Placement A/B (same 3-starter squad, smart_ult): optimal vs mismatched
 * 3. Full Roguelike 5-Build Comparison (5-choose-3 draft + 3-choose-1 rewards + 40 original runes)
 */
export function runFullSuite(
  baseSeed = 202611,
  seedCount = 30,
  waveSet: WaveSetId = 'm1_trial',
): SuiteReport {
  const seeds = makeSeedList(baseSeed, seedCount);
  const controlledOpts: RunelineSimOptions = {
    starterHeroes: ['jinge', 'chizhu', 'linyan'],
    enableDraft: false,
    enableRewards: false,
  };

  const ultComparison: BatchSummary[] = [
    runBatchSimulation({
      label: '看准破阵绝机 (smart_ult)',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary,
    runBatchSimulation({
      label: '见亮乱放大招 (spam_ult)',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'spam_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary,
    runBatchSimulation({
      label: '全程不放大招 (no_ult)',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'no_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary,
  ];

  const terrainComparison: BatchSummary[] = [
    ultComparison[0]!,
    runBatchSimulation({
      label: '反地形错位摆法 (mismatched)',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'smart_ult',
      placementPolicy: 'mismatched',
      simOptions: controlledOpts,
    }).summary,
  ];

  const archetypeBuilds: BatchSummary[] = [];
  const allRoguelikeResults: SimRunResult[] = [];
  const roguelikeOpts: RunelineSimOptions = {
    enableDraft: true,
    enableRewards: true,
    waveSet,
  };
  for (const arch of ALL_ARCHETYPE_IDS) {
    const batch = runBatchSimulation({
      label: BUILD_ARCHETYPES[arch].name,
      seeds,
      archetype: arch,
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
      simOptions: roguelikeOpts,
    });
    archetypeBuilds.push(batch.summary);
    allRoguelikeResults.push(...batch.results);
  }

  const waveLabel = waveSet === 'm1_full' ? '30波' : waveSet === 'm1_trial' ? '10波' : '5波';
  // Roguelike baselines: spam_ult, no_ult, and mismatched terrain on identical seeds
  const roguelikeSpam = runBatchSimulation({
    label: `${waveLabel}对照·见亮乱放 (spam_ult)`,
    seeds,
    archetype: 'flame_choke',
    ultPolicy: 'spam_ult',
    placementPolicy: 'optimal',
    simOptions: roguelikeOpts,
  }).summary;
  const roguelikeMismatched = runBatchSimulation({
    label: `${waveLabel}对照·错位地形 (mismatched)`,
    seeds,
    archetype: 'flame_choke',
    ultPolicy: 'smart_ult',
    placementPolicy: 'mismatched',
    simOptions: roguelikeOpts,
  }).summary;
  const roguelikeNoUlt = runBatchSimulation({
    label: `${waveLabel}对照·不放大招 (no_ult)`,
    seeds,
    archetype: 'flame_choke',
    ultPolicy: 'no_ult',
    placementPolicy: 'optimal',
    simOptions: roguelikeOpts,
  }).summary;

  const agg = aggregateTelemetry(allRoguelikeResults);

  return {
    seedCount,
    baseSeed,
    waveSet,
    roguelikeRuns: allRoguelikeResults.length,
    roguelikeWinRate: agg.baselineWinRate,
    ultComparison,
    terrainComparison,
    archetypeBuilds: [...archetypeBuilds, roguelikeSpam, roguelikeMismatched, roguelikeNoUlt],
    aggregateHeroStats: agg.heroStats,
    aggregateRuneStats: agg.runeStats,
    aggregateSynergyStats: agg.synergyStats,
    aggregateRuneSynergyCombos: agg.runeSynergyCombos,
    aggregateRunePairCombos: agg.runePairCombos,
    aggregateSynergyPairCombos: agg.synergyPairCombos,
  };
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function signedPct(v: number): string {
  const s = (v * 100).toFixed(1);
  return v >= 0 ? `+${s}%` : `${s}%`;
}

export function formatSuiteMarkdown(report: SuiteReport): string {
  const waveCountLabel = report.waveSet === 'm1_full' ? '30波完整战役' : report.waveSet === 'm1_trial' ? '10波构筑试炼' : '5波构筑试炼';
  const lines: string[] = [];
  lines.push(
    `# Runeline Headless Simulation Report (baseSeed=${report.baseSeed}, n=${report.seedCount}/group, waveSet=${report.waveSet}, roguelike=${report.roguelikeRuns} runs, avgWR=${pct(report.roguelikeWinRate)})`,
  );
  lines.push('');
  lines.push('## 1. 手动大招时机与三地形对照（同开局3将·无奖励压测，5波）');
  lines.push('| 策略 | 胜率 | 均残血 | 均漏怪 | 均大招/波 | 破阵绝机率 | 过早散阵率 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const b of [...report.ultComparison, report.terrainComparison[1]!]) {
    lines.push(
      `| ${b.label} | ${pct(b.winRate)} (${b.wins}/${b.runs}) | ${b.avgBaseHp.toFixed(1)} | ${b.avgLeaks.toFixed(1)} | ${b.avgUltsPerWave.toFixed(2)} | ${pct(b.perfectUltRate)} | ${pct(b.earlyUltRate)} |`,
    );
  }

  lines.push('');
  lines.push(`## 2. ${waveCountLabel}（5选3开局 + 波后3选1奖励 + 40原创符文，5流派与对照）`);
  lines.push('| 流派 | 胜率 | 均波次 | 均残血 | 均漏怪 | 均大招/波 | 破阵绝机率 | 均符文数 | 升2★率 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const b of report.archetypeBuilds) {
    lines.push(
      `| ${b.label} | ${pct(b.winRate)} (${b.wins}/${b.runs}) | ${b.avgWave.toFixed(1)} | ${b.avgBaseHp.toFixed(1)} | ${b.avgLeaks.toFixed(1)} | ${b.avgUltsPerWave.toFixed(2)} | ${pct(b.perfectUltRate)} | ${b.avgRunesOwned.toFixed(1)} | ${pct(b.star2PlusRate)} |`,
    );
  }

  lines.push('');
  lines.push('## 3. 40原创符文出场率与胜率统计（全构筑局汇总）');
  lines.push('| 符文 | 选取次数 | 出场率 | 胜率 |');
  lines.push('|---|---:|---:|---:|');
  for (const r of report.aggregateRuneStats) {
    const wr = r.picks > 0 ? pct(r.winRate) : '-';
    lines.push(`| ${r.name} | ${r.picks} | ${pct(r.pickRate)} | ${wr} |`);
  }

  lines.push('');
  lines.push('## 4. 羁绊阶数胜率统计');
  lines.push('| 羁绊阶 | 激活局数 | 出场率 | 胜率 |');
  lines.push('|---|---:|---:|---:|');
  for (const s of report.aggregateSynergyStats) {
    lines.push(`| ${s.name} | ${s.picks} | ${pct(s.pickRate)} | ${pct(s.winRate)} |`);
  }

  lines.push('');
  lines.push('## 5. 16英雄胜率统计（Top/Bottom 检查超模）');
  lines.push('| 英雄 | 登场局数 | 出场率 | 胜率 |');
  lines.push('|---|---:|---:|---:|');
  for (const h of report.aggregateHeroStats) {
    lines.push(`| ${h.name} | ${h.picks} | ${pct(h.pickRate)} | ${pct(h.winRate)} |`);
  }

  const minSamples = Math.max(1, Math.min(20, Math.floor(report.roguelikeRuns * 0.02)));
  const topRuneSyns = report.aggregateRuneSynergyCombos
    .filter((c) => c.picks >= minSamples)
    .slice(0, 25);
  lines.push('');
  lines.push(`## 6. 符文 × 羁绊组合 Top 25（样本 ≥${minSamples} 局，排查离谱组合）`);
  lines.push('| 符文 + 羁绊阶 | 同场局数 | 出场率 | 胜率 | 超基线 |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const c of topRuneSyns) {
    lines.push(`| ${c.name} | ${c.picks} | ${pct(c.pickRate)} | ${pct(c.winRate)} | ${signedPct(c.lift)} |`);
  }

  const topRunePairs = report.aggregateRunePairCombos
    .filter((c) => c.picks >= Math.max(1, Math.floor(minSamples * 0.6)))
    .slice(0, 15);
  lines.push('');
  lines.push(`## 7. 双符文组合 Top 15（样本 ≥${Math.max(1, Math.floor(minSamples * 0.6))} 局）`);
  lines.push('| 双符文组合 | 同场局数 | 出场率 | 胜率 | 超基线 |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const c of topRunePairs) {
    lines.push(`| ${c.name} | ${c.picks} | ${pct(c.pickRate)} | ${pct(c.winRate)} | ${signedPct(c.lift)} |`);
  }

  const topSynPairs = report.aggregateSynergyPairCombos
    .filter((c) => c.picks >= minSamples)
    .slice(0, 15);
  lines.push('');
  lines.push(`## 8. 双羁绊组合 Top 15（样本 ≥${minSamples} 局）`);
  lines.push('| 双羁绊组合 | 同场局数 | 出场率 | 胜率 | 超基线 |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const c of topSynPairs) {
    lines.push(`| ${c.name} | ${c.picks} | ${pct(c.pickRate)} | ${pct(c.winRate)} | ${signedPct(c.lift)} |`);
  }

  return lines.join('\n');
}

export interface BalanceMatrixOptions {
  readonly baseSeed?: number;
  readonly runsPerCell?: number;
  readonly difficulty?: DifficultyId;
  readonly ultPolicy?: UltPolicy;
  readonly placementPolicy?: PlacementPolicy;
  readonly waveSet?: WaveSetId;
  readonly maps?: readonly MapId[];
  readonly archetypes?: readonly BuildArchetypeId[];
}

export interface BalanceMatrixCell {
  readonly mapId: MapId;
  readonly mapName: string;
  readonly archetype: BuildArchetypeId;
  readonly archetypeName: string;
  readonly runs: number;
  readonly wins: number;
  readonly winRate: number;
  readonly avgWave: number;
  readonly avgBaseHp: number;
  readonly avgUltsPerWave: number;
  readonly perfectUltRate: number;
}

export interface BalanceMatrixSummaryRow {
  readonly id: string;
  readonly name: string;
  readonly runs: number;
  readonly wins: number;
  readonly winRate: number;
  readonly avgWave: number;
  readonly avgBaseHp: number;
  readonly avgUltsPerWave: number;
  readonly perfectUltRate: number;
}

export interface BalanceMatrixReport {
  readonly baseSeed: number;
  readonly runsPerCell: number;
  readonly difficulty: DifficultyId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly waveSet: WaveSetId;
  readonly maps: readonly MapId[];
  readonly archetypes: readonly BuildArchetypeId[];
  readonly totalRuns: number;
  readonly totalWins: number;
  readonly overallWinRate: number;
  readonly avgWave: number;
  readonly avgUltsPerWave: number;
  readonly perfectUltRate: number;
  readonly cells: readonly BalanceMatrixCell[];
  readonly byMap: readonly BalanceMatrixSummaryRow[];
  readonly byArchetype: readonly BalanceMatrixSummaryRow[];
  readonly heroStats: readonly StatBucket[];
  readonly runeStats: readonly StatBucket[];
  readonly synergyStats: readonly StatBucket[];
}

function summarizeRuns(id: string, name: string, results: readonly SimRunResult[]): BalanceMatrixSummaryRow {
  const runs = results.length;
  let wins = 0;
  let sumWave = 0;
  let sumHp = 0;
  let sumUlts = 0;
  let sumPerfect = 0;
  let sumImpacts = 0;
  for (let i = 0; i < runs; i++) {
    const r = results[i]!;
    if (r.victory) wins += 1;
    sumWave += r.finalWave;
    sumHp += r.baseHp;
    sumUlts += r.ultsPerWave;
    sumPerfect += r.perfectUlts;
    sumImpacts += r.perfectUlts + r.goodUlts + r.earlyUlts;
  }
  return {
    id,
    name,
    runs,
    wins,
    winRate: runs > 0 ? wins / runs : 0,
    avgWave: runs > 0 ? sumWave / runs : 0,
    avgBaseHp: runs > 0 ? sumHp / runs : 0,
    avgUltsPerWave: runs > 0 ? sumUlts / runs : 0,
    perfectUltRate: sumImpacts > 0 ? sumPerfect / sumImpacts : 0,
  };
}

/**
 * Runs a deterministic cross-map × archetype balance matrix on the chosen difficulty and ult policy.
 */
export function runBalanceMatrix(opts: BalanceMatrixOptions = {}): BalanceMatrixReport {
  const baseSeed = opts.baseSeed ?? 202611;
  const rawRuns = opts.runsPerCell ?? 10;
  const runsPerCell = Number.isFinite(rawRuns) ? Math.max(1, Math.floor(rawRuns)) : 10;
  const difficulty: DifficultyId = opts.difficulty ?? 'normal';
  const ultPolicy: UltPolicy = opts.ultPolicy ?? 'smart_ult';
  const placementPolicy: PlacementPolicy = opts.placementPolicy ?? 'optimal';
  const waveSet: WaveSetId = opts.waveSet ?? 'm1_full';
  const maps: readonly MapId[] =
    opts.maps && opts.maps.length > 0 ? Array.from(new Set(opts.maps)) : [...ALL_MAP_IDS];
  const archetypes: readonly BuildArchetypeId[] =
    opts.archetypes && opts.archetypes.length > 0
      ? Array.from(new Set(opts.archetypes))
      : [...ALL_ARCHETYPE_IDS];
  const seeds = makeSeedList(baseSeed, runsPerCell);

  const cells: BalanceMatrixCell[] = [];
  const allResults: SimRunResult[] = [];
  const resultsByMap = new Map<MapId, SimRunResult[]>();
  const resultsByArch = new Map<BuildArchetypeId, SimRunResult[]>();

  for (let m = 0; m < maps.length; m++) {
    const mapId = maps[m]!;
    resultsByMap.set(mapId, []);
  }
  for (let a = 0; a < archetypes.length; a++) {
    const arch = archetypes[a]!;
    resultsByArch.set(arch, []);
  }

  for (let m = 0; m < maps.length; m++) {
    const mapId = maps[m]!;
    for (let a = 0; a < archetypes.length; a++) {
      const arch = archetypes[a]!;
      const batch = runBatchSimulation({
        label: `${MAP_DEFS[mapId].name} × ${BUILD_ARCHETYPES[arch].name}`,
        seeds,
        archetype: arch,
        ultPolicy,
        placementPolicy,
        simOptions: {
          enableDraft: true,
          enableRewards: true,
          waveSet,
          mapId,
          difficulty,
        },
      });
      cells.push({
        mapId,
        mapName: MAP_DEFS[mapId].name,
        archetype: arch,
        archetypeName: BUILD_ARCHETYPES[arch].name,
        runs: batch.summary.runs,
        wins: batch.summary.wins,
        winRate: batch.summary.winRate,
        avgWave: batch.summary.avgWave,
        avgBaseHp: batch.summary.avgBaseHp,
        avgUltsPerWave: batch.summary.avgUltsPerWave,
        perfectUltRate: batch.summary.perfectUltRate,
      });
      allResults.push(...batch.results);
      resultsByMap.get(mapId)!.push(...batch.results);
      resultsByArch.get(arch)!.push(...batch.results);
    }
  }

  const overall = summarizeRuns('overall', '总计', allResults);
  const byMap = maps.map((mapId) => summarizeRuns(mapId, MAP_DEFS[mapId].name, resultsByMap.get(mapId)!));
  const byArchetype = archetypes.map((arch) =>
    summarizeRuns(arch, BUILD_ARCHETYPES[arch].name, resultsByArch.get(arch)!),
  );
  const agg = aggregateTelemetry(allResults);

  return {
    baseSeed,
    runsPerCell,
    difficulty,
    ultPolicy,
    placementPolicy,
    waveSet,
    maps,
    archetypes,
    totalRuns: overall.runs,
    totalWins: overall.wins,
    overallWinRate: overall.winRate,
    avgWave: overall.avgWave,
    avgUltsPerWave: overall.avgUltsPerWave,
    perfectUltRate: overall.perfectUltRate,
    cells,
    byMap,
    byArchetype,
    heroStats: agg.heroStats,
    runeStats: agg.runeStats,
    synergyStats: agg.synergyStats,
  };
}

export function formatBalanceMatrixMarkdown(report: BalanceMatrixReport): string {
  const diffLabel = DIFFICULTY_DEFS[report.difficulty].name;
  const lines: string[] = [];
  lines.push(
    `# Runeline Balance Matrix (${diffLabel} / ${report.difficulty} · ${report.ultPolicy} · ${report.waveSet} · n=${report.runsPerCell}/cell · total=${report.totalRuns})`,
  );
  lines.push('');
  lines.push(
    `Overall WR: **${pct(report.overallWinRate)}** (${report.totalWins}/${report.totalRuns}) | avgWave: W${report.avgWave.toFixed(1)} | avgUlts/W: ${report.avgUltsPerWave.toFixed(2)} | perfectRate: ${pct(report.perfectUltRate)}`,
  );
  lines.push('');

  const cellMap = new Map<string, BalanceMatrixCell>();
  for (let i = 0; i < report.cells.length; i++) {
    const c = report.cells[i]!;
    cellMap.set(`${c.mapId}::${c.archetype}`, c);
  }

  const header = ['山道 \\ 流派', ...report.archetypes.map((a) => BUILD_ARCHETYPES[a].name), '山道均值'];
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`|${header.map((_, idx) => (idx === 0 ? '---' : '---:')).join('|')}|`);
  for (let m = 0; m < report.maps.length; m++) {
    const mapId = report.maps[m]!;
    const mapRow = report.byMap[m]!;
    const vals = report.archetypes.map((arch) => {
      const c = cellMap.get(`${mapId}::${arch}`);
      return c ? `${pct(c.winRate)} (W${c.avgWave.toFixed(1)})` : '-';
    });
    lines.push(`| ${mapRow.name} | ${vals.join(' | ')} | ${pct(mapRow.winRate)} (W${mapRow.avgWave.toFixed(1)}) |`);
  }
  const archVals = report.byArchetype.map((a) => `${pct(a.winRate)} (W${a.avgWave.toFixed(1)})`);
  lines.push(`| **流派均值** | ${archVals.join(' | ')} | **${pct(report.overallWinRate)}** |`);

  lines.push('');
  lines.push('## 英雄胜率（按胜率排序）');
  lines.push('| 英雄 | 登场 | 出场率 | 胜率 |');
  lines.push('|---|---:|---:|---:|');
  for (const h of report.heroStats) {
    lines.push(`| ${h.name} | ${h.picks} | ${pct(h.pickRate)} | ${pct(h.winRate)} |`);
  }

  lines.push('');
  lines.push('## 羁绊胜率');
  lines.push('| 羁绊阶 | 激活 | 出场率 | 胜率 |');
  lines.push('|---|---:|---:|---:|');
  for (const s of report.synergyStats) {
    lines.push(`| ${s.name} | ${s.picks} | ${pct(s.pickRate)} | ${pct(s.winRate)} |`);
  }

  const pickedRunes = report.runeStats.filter((r) => r.picks > 0);
  if (pickedRunes.length > 0) {
    lines.push('');
    lines.push('## 符文 Top / Bottom');
    lines.push('| 符文 | 选取 | 出场率 | 胜率 |');
    lines.push('|---|---:|---:|---:|');
    const shown = pickedRunes.length <= 16 ? pickedRunes : [...pickedRunes.slice(0, 8), ...pickedRunes.slice(-8)];
    for (const r of shown) {
      lines.push(`| ${r.name} | ${r.picks} | ${pct(r.pickRate)} | ${pct(r.winRate)} |`);
    }
  }

  return lines.join('\n');
}

export interface EndlessMatrixOptions {
  readonly baseSeed?: number;
  readonly runsPerCell?: number;
  readonly difficulty?: DifficultyId;
  readonly ultPolicy?: UltPolicy;
  readonly placementPolicy?: PlacementPolicy;
  /** Maximum Endless wave played inclusive (clamped 31..120, default 60). */
  readonly maxEndlessWave?: number;
  readonly maps?: readonly MapId[];
  readonly archetypes?: readonly BuildArchetypeId[];
}

export interface EndlessMatrixSummaryRow {
  readonly id: string;
  readonly name: string;
  readonly runs: number;
  readonly campaignClears: number;
  readonly campaignClearRate: number;
  readonly avgFinalWave: number;
  readonly avgEndlessWave: number;
  readonly maxWave: number;
  readonly reachW40Rate: number;
  readonly reachW50Rate: number;
  readonly clearTwinBossW50Rate: number;
  readonly reachW60Rate: number;
}

export interface EndlessMatrixCell extends EndlessMatrixSummaryRow {
  readonly mapId: MapId;
  readonly mapName: string;
  readonly archetype: BuildArchetypeId;
  readonly archetypeName: string;
}

export interface EndlessPactStatBucket {
  readonly id: EndlessPactId;
  readonly name: string;
  readonly picks: number;
  readonly pickRate: number;
  readonly avgFinalWave: number;
  readonly clearTwinBossRate: number;
}

export interface EndlessMatrixReport {
  readonly baseSeed: number;
  readonly runsPerCell: number;
  readonly difficulty: DifficultyId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly maxEndlessWave: number;
  readonly maps: readonly MapId[];
  readonly archetypes: readonly BuildArchetypeId[];
  readonly overall: EndlessMatrixSummaryRow;
  readonly cells: readonly EndlessMatrixCell[];
  readonly byMap: readonly EndlessMatrixSummaryRow[];
  readonly byArchetype: readonly EndlessMatrixSummaryRow[];
  readonly pactStats: readonly EndlessPactStatBucket[];
  readonly heroStats: readonly StatBucket[];
}

function summarizeEndlessRuns(
  id: string,
  name: string,
  results: readonly SimRunResult[],
): EndlessMatrixSummaryRow {
  const runs = results.length;
  let campaignClears = 0;
  let sumAllWave = 0;
  let sumEndlessWave = 0;
  let maxWave = 0;
  let reachW40 = 0;
  let reachW50 = 0;
  let clearW50 = 0;
  let reachW60 = 0;

  for (let i = 0; i < runs; i++) {
    const r = results[i]!;
    sumAllWave += r.finalWave;
    if (r.finalWave > maxWave) maxWave = r.finalWave;
    if (r.enteredEndless) {
      campaignClears += 1;
      sumEndlessWave += r.finalWave;
    }
    if (r.finalWave >= 40) reachW40 += 1;
    if (r.finalWave >= 50) reachW50 += 1;
    if (r.finalWave >= 51) clearW50 += 1;
    if (r.finalWave >= 60) reachW60 += 1;
  }

  return {
    id,
    name,
    runs,
    campaignClears,
    campaignClearRate: runs > 0 ? campaignClears / runs : 0,
    avgFinalWave: runs > 0 ? sumAllWave / runs : 0,
    avgEndlessWave: campaignClears > 0 ? sumEndlessWave / campaignClears : 0,
    maxWave,
    reachW40Rate: runs > 0 ? reachW40 / runs : 0,
    reachW50Rate: runs > 0 ? reachW50 / runs : 0,
    clearTwinBossW50Rate: runs > 0 ? clearW50 / runs : 0,
    reachW60Rate: runs > 0 ? reachW60 / runs : 0,
  };
}

/**
 * Runs a deterministic cross-map × archetype Endless Mode (W31..maxEndlessWave) telemetry matrix,
 * reporting campaign clear rate, Endless depth, W50 Twin-Boss clear rate, and Endless Pact impact.
 */
export function runEndlessMatrix(opts: EndlessMatrixOptions = {}): EndlessMatrixReport {
  const baseSeed = opts.baseSeed ?? 202617;
  const rawRuns = opts.runsPerCell ?? 4;
  const runsPerCell = Number.isFinite(rawRuns) ? Math.max(1, Math.floor(rawRuns)) : 4;
  const difficulty: DifficultyId = opts.difficulty ?? 'normal';
  const ultPolicy: UltPolicy = opts.ultPolicy ?? 'smart_ult';
  const placementPolicy: PlacementPolicy = opts.placementPolicy ?? 'optimal';
  const rawMaxWave = opts.maxEndlessWave ?? 60;
  const maxEndlessWave = Number.isFinite(rawMaxWave)
    ? Math.max(31, Math.min(120, Math.floor(rawMaxWave)))
    : 60;
  const maps: readonly MapId[] =
    opts.maps && opts.maps.length > 0 ? Array.from(new Set(opts.maps)) : [...ALL_MAP_IDS];
  const archetypes: readonly BuildArchetypeId[] =
    opts.archetypes && opts.archetypes.length > 0
      ? Array.from(new Set(opts.archetypes))
      : [...ALL_ARCHETYPE_IDS];
  const seeds = makeSeedList(baseSeed, runsPerCell);

  const cells: EndlessMatrixCell[] = [];
  const allResults: SimRunResult[] = [];
  const resultsByMap = new Map<MapId, SimRunResult[]>();
  const resultsByArch = new Map<BuildArchetypeId, SimRunResult[]>();

  for (const mapId of maps) resultsByMap.set(mapId, []);
  for (const arch of archetypes) resultsByArch.set(arch, []);

  for (const mapId of maps) {
    for (const arch of archetypes) {
      const cellResults: SimRunResult[] = [];
      for (let i = 0; i < seeds.length; i++) {
        cellResults.push(
          runSingleSimulation({
            seed: seeds[i]!,
            archetype: arch,
            ultPolicy,
            placementPolicy,
            maxEndlessWave,
            simOptions: {
              enableDraft: true,
              enableRewards: true,
              waveSet: 'm1_full',
              mapId,
              difficulty,
            },
          }),
        );
      }
      const summary = summarizeEndlessRuns(
        `${mapId}::${arch}`,
        `${MAP_DEFS[mapId].name} × ${BUILD_ARCHETYPES[arch].name}`,
        cellResults,
      );
      cells.push({
        ...summary,
        mapId,
        mapName: MAP_DEFS[mapId].name,
        archetype: arch,
        archetypeName: BUILD_ARCHETYPES[arch].name,
      });
      allResults.push(...cellResults);
      resultsByMap.get(mapId)!.push(...cellResults);
      resultsByArch.get(arch)!.push(...cellResults);
    }
  }

  const overall = summarizeEndlessRuns('overall', '总计', allResults);
  const byMap = maps.map((mapId) =>
    summarizeEndlessRuns(mapId, MAP_DEFS[mapId].name, resultsByMap.get(mapId)!),
  );
  const byArchetype = archetypes.map((arch) =>
    summarizeEndlessRuns(arch, BUILD_ARCHETYPES[arch].name, resultsByArch.get(arch)!),
  );

  // Aggregate Endless Pact pick frequency & average depth across runs that entered Endless
  const pactCounts = new Map<
    EndlessPactId,
    { picks: number; sumWave: number; clearTwinBoss: number }
  >();
  for (const pid of ALL_ENDLESS_PACT_IDS) {
    pactCounts.set(pid, { picks: 0, sumWave: 0, clearTwinBoss: 0 });
  }
  for (let i = 0; i < allResults.length; i++) {
    const r = allResults[i]!;
    if (!r.enteredEndless || !r.endlessPacts || r.endlessPacts.length === 0) continue;
    const seen = new Set<EndlessPactId>(r.endlessPacts);
    for (const pid of seen) {
      const bucket = pactCounts.get(pid);
      if (!bucket) continue;
      bucket.picks += 1;
      bucket.sumWave += r.finalWave;
      if (r.finalWave >= 51) bucket.clearTwinBoss += 1;
    }
  }
  const endlessEntries = overall.campaignClears;
  const pactStats: EndlessPactStatBucket[] = ALL_ENDLESS_PACT_IDS.map((pid) => {
    const b = pactCounts.get(pid)!;
    return {
      id: pid,
      name: ENDLESS_PACT_DEFS[pid].name,
      picks: b.picks,
      pickRate: endlessEntries > 0 ? b.picks / endlessEntries : 0,
      avgFinalWave: b.picks > 0 ? b.sumWave / b.picks : 0,
      clearTwinBossRate: b.picks > 0 ? b.clearTwinBoss / b.picks : 0,
    };
  }).sort(
    (a, b) =>
      (b.picks > 0 ? 1 : 0) - (a.picks > 0 ? 1 : 0) ||
      b.avgFinalWave - a.avgFinalWave ||
      b.picks - a.picks ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const agg = aggregateTelemetry(allResults);
  return {
    baseSeed,
    runsPerCell,
    difficulty,
    ultPolicy,
    placementPolicy,
    maxEndlessWave,
    maps,
    archetypes,
    overall,
    cells,
    byMap,
    byArchetype,
    pactStats,
    heroStats: agg.heroStats,
  };
}

export function formatEndlessMatrixMarkdown(report: EndlessMatrixReport): string {
  const diffLabel = DIFFICULTY_DEFS[report.difficulty].name;
  const o = report.overall;
  const lines: string[] = [];
  lines.push(
    `# Runeline Endless Matrix (${diffLabel} / ${report.difficulty} · ${report.ultPolicy} · maxW=${report.maxEndlessWave} · n=${report.runsPerCell}/cell · total=${o.runs})`,
  );
  lines.push('');
  lines.push(
    `Campaign WR: **${pct(o.campaignClearRate)}** (${o.campaignClears}/${o.runs}) | AvgEndlessW: **W${o.avgEndlessWave.toFixed(1)}** | MaxW: **W${o.maxWave}** | W40+: ${pct(o.reachW40Rate)} | W50+: ${pct(o.reachW50Rate)} | 双王破关(W51+): ${pct(o.clearTwinBossW50Rate)} | W60+: ${pct(o.reachW60Rate)}`,
  );
  lines.push('');

  const cellMap = new Map<string, EndlessMatrixCell>();
  for (let i = 0; i < report.cells.length; i++) {
    const c = report.cells[i]!;
    cellMap.set(`${c.mapId}::${c.archetype}`, c);
  }

  const header = ['山道 \\ 流派', ...report.archetypes.map((a) => BUILD_ARCHETYPES[a].name), '山道无尽'];
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`|${header.map((_, idx) => (idx === 0 ? '---' : '---:')).join('|')}|`);
  for (let m = 0; m < report.maps.length; m++) {
    const mapId = report.maps[m]!;
    const mapRow = report.byMap[m]!;
    const vals = report.archetypes.map((arch) => {
      const c = cellMap.get(`${mapId}::${arch}`);
      if (!c) return '-';
      const endTag =
        c.campaignClears > 0
          ? `W${c.avgEndlessWave.toFixed(1)}/max${c.maxWave}`
          : `W${c.avgFinalWave.toFixed(1)}`;
      return `${pct(c.campaignClearRate)} (${endTag})`;
    });
    const mapEndTag =
      mapRow.campaignClears > 0
        ? `W${mapRow.avgEndlessWave.toFixed(1)}/max${mapRow.maxWave}`
        : `W${mapRow.avgFinalWave.toFixed(1)}`;
    lines.push(
      `| ${mapRow.name} | ${vals.join(' | ')} | ${pct(mapRow.campaignClearRate)} (${mapEndTag}) |`,
    );
  }
  const archVals = report.byArchetype.map((a) => {
    const endTag =
      a.campaignClears > 0
        ? `W${a.avgEndlessWave.toFixed(1)}/max${a.maxWave}`
        : `W${a.avgFinalWave.toFixed(1)}`;
    return `${pct(a.campaignClearRate)} (${endTag})`;
  });
  const overallTag =
    o.campaignClears > 0
      ? `W${o.avgEndlessWave.toFixed(1)} / max${o.maxWave}`
      : `W${o.avgFinalWave.toFixed(1)} / max${o.maxWave}`;
  lines.push(`| **流派均值** | ${archVals.join(' | ')} | **${overallTag}** |`);

  lines.push('');
  lines.push('## 无尽奇策深度表现');
  lines.push('| 无尽奇策 | 选用 | 选用率 | 均波次 | 双王破关(W51+) |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const p of report.pactStats) {
    const waveStr = p.picks > 0 ? `W${p.avgFinalWave.toFixed(1)}` : '-';
    const twinStr = p.picks > 0 ? pct(p.clearTwinBossRate) : '-';
    lines.push(`| ${p.name} | ${p.picks} | ${pct(p.pickRate)} | ${waveStr} | ${twinStr} |`);
  }

  return lines.join('\n');
}

// ===== Block 21: Weekly/Custom Mutator Balance Matrix (all 18 mutators × Map #5 / any map) =====

export interface MutatorArchetypeBreakdown {
  readonly archetype: BuildArchetypeId;
  readonly name: string;
  readonly runs: number;
  readonly victories: number;
  readonly winRate: number;
  readonly avgFinalWave: number;
}

export interface MutatorBalanceRow {
  readonly mutatorId: WeeklyMutatorId | null;
  readonly name: string;
  readonly runs: number;
  readonly victories: number;
  readonly winRate: number;
  readonly avgFinalWave: number;
  readonly avgRemainingHp: number;
  readonly avgPerfectUlts: number;
  readonly avgTotalUlts: number;
  readonly winRateDelta: number | null;
  readonly avgWaveDelta: number | null;
  readonly byArchetype: readonly MutatorArchetypeBreakdown[];
}

export interface MutatorMatrixOptions {
  readonly baseSeed?: number;
  readonly runsPerArchetype?: number;
  readonly mapId?: MapId;
  readonly difficulty?: DifficultyId;
  readonly ultPolicy?: UltPolicy;
  readonly placementPolicy?: PlacementPolicy;
  readonly mutators?: readonly WeeklyMutatorId[];
  readonly archetypes?: readonly BuildArchetypeId[];
  readonly includeBaseline?: boolean;
}

export interface MutatorMatrixReport {
  readonly baseSeed: number;
  readonly runsPerArchetype: number;
  readonly mapId: MapId;
  readonly mapName: string;
  readonly difficulty: DifficultyId;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly archetypes: readonly BuildArchetypeId[];
  readonly mutators: readonly WeeklyMutatorId[];
  readonly baseline: MutatorBalanceRow | null;
  readonly rows: readonly MutatorBalanceRow[];
}

function summarizeMutatorRow(
  mutatorId: WeeklyMutatorId | null,
  name: string,
  archetypes: readonly BuildArchetypeId[],
  resultsByArch: ReadonlyMap<BuildArchetypeId, readonly SimRunResult[]>,
  baseline: MutatorBalanceRow | null,
): MutatorBalanceRow {
  let runs = 0;
  let victories = 0;
  let sumWave = 0;
  let sumHp = 0;
  let sumPerfect = 0;
  let sumUlts = 0;
  const byArchetype: MutatorArchetypeBreakdown[] = [];

  for (let a = 0; a < archetypes.length; a++) {
    const arch = archetypes[a]!;
    const list = resultsByArch.get(arch) ?? [];
    let aVic = 0;
    let aWave = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i]!;
      runs += 1;
      if (r.victory) {
        victories += 1;
        aVic += 1;
      }
      sumWave += r.finalWave;
      aWave += r.finalWave;
      sumHp += r.baseHp;
      sumPerfect += r.perfectUlts;
      sumUlts += r.totalUltsCast;
    }
    byArchetype.push({
      archetype: arch,
      name: BUILD_ARCHETYPES[arch].name,
      runs: list.length,
      victories: aVic,
      winRate: list.length > 0 ? aVic / list.length : 0,
      avgFinalWave: list.length > 0 ? aWave / list.length : 0,
    });
  }

  const winRate = runs > 0 ? victories / runs : 0;
  const avgFinalWave = runs > 0 ? sumWave / runs : 0;
  return {
    mutatorId,
    name,
    runs,
    victories,
    winRate,
    avgFinalWave,
    avgRemainingHp: runs > 0 ? sumHp / runs : 0,
    avgPerfectUlts: runs > 0 ? sumPerfect / runs : 0,
    avgTotalUlts: runs > 0 ? sumUlts / runs : 0,
    winRateDelta: baseline ? winRate - baseline.winRate : null,
    avgWaveDelta: baseline ? avgFinalWave - baseline.avgFinalWave : null,
    byArchetype,
  };
}

/**
 * Benchmarks Weekly/Custom Mutators (default: all 14 mutators on Map #5 mirror_crossing)
 * against a paired no-mutator baseline across identical seeds and archetypes, measuring
 * win-rate delta, wave delta, perfect-ult tempo, and per-archetype synergy spread.
 */
export function runMutatorMatrix(opts: MutatorMatrixOptions = {}): MutatorMatrixReport {
  const baseSeed = opts.baseSeed ?? 202621;
  const rawRuns = opts.runsPerArchetype ?? 2;
  const runsPerArchetype = Number.isFinite(rawRuns) ? Math.max(1, Math.floor(rawRuns)) : 2;
  const mapId: MapId = opts.mapId ?? 'mirror_crossing';
  const difficulty: DifficultyId = opts.difficulty ?? 'normal';
  const ultPolicy: UltPolicy = opts.ultPolicy ?? 'smart_ult';
  const placementPolicy: PlacementPolicy = opts.placementPolicy ?? 'optimal';
  const includeBaseline = opts.includeBaseline ?? true;
  const archetypes: readonly BuildArchetypeId[] =
    opts.archetypes && opts.archetypes.length > 0
      ? Array.from(new Set(opts.archetypes))
      : [...ALL_ARCHETYPE_IDS];
  const mutators: readonly WeeklyMutatorId[] =
    opts.mutators && opts.mutators.length > 0
      ? Array.from(new Set(opts.mutators))
      : [...ALL_WEEKLY_MUTATOR_IDS];
  const seeds = makeSeedList(baseSeed, runsPerArchetype);

  const runBatchForMutator = (
    mutId: WeeklyMutatorId | null,
    baseline: MutatorBalanceRow | null,
  ): MutatorBalanceRow => {
    const byArch = new Map<BuildArchetypeId, SimRunResult[]>();
    for (const arch of archetypes) {
      const list: SimRunResult[] = [];
      for (let i = 0; i < seeds.length; i++) {
        list.push(
          runSingleSimulation({
            seed: seeds[i]!,
            archetype: arch,
            ultPolicy,
            placementPolicy,
            simOptions: {
              enableDraft: true,
              enableRewards: true,
              waveSet: 'm1_full',
              mapId,
              difficulty,
              ...(mutId ? { weeklyMutators: [mutId] } : {}),
            },
          }),
        );
      }
      byArch.set(arch, list);
    }
    return summarizeMutatorRow(
      mutId,
      mutId ? WEEKLY_MUTATOR_DEFS[mutId].name : '基准（无奇局）',
      archetypes,
      byArch,
      baseline,
    );
  };

  const baseline = includeBaseline ? runBatchForMutator(null, null) : null;
  const rows = mutators
    .map((mutId) => runBatchForMutator(mutId, baseline))
    .sort(
      (a, b) =>
        b.winRate - a.winRate ||
        b.avgFinalWave - a.avgFinalWave ||
        ((a.mutatorId ?? '') < (b.mutatorId ?? '') ? -1 : (a.mutatorId ?? '') > (b.mutatorId ?? '') ? 1 : 0),
    );

  return {
    baseSeed,
    runsPerArchetype,
    mapId,
    mapName: MAP_DEFS[mapId].name,
    difficulty,
    ultPolicy,
    placementPolicy,
    archetypes,
    mutators,
    baseline,
    rows,
  };
}

function fmtSignedPp(delta: number | null): string {
  if (delta === null) return '-';
  const pp = Number((delta * 100).toFixed(1)) || 0;
  return `${pp >= 0 ? '+' : ''}${pp.toFixed(1)}pp`;
}

function fmtSignedWave(delta: number | null): string {
  if (delta === null) return '-';
  const w = Number(delta.toFixed(2)) || 0;
  return `${w >= 0 ? '+' : ''}${w.toFixed(2)}W`;
}

export function formatMutatorMatrixMarkdown(report: MutatorMatrixReport): string {
  const diffLabel = DIFFICULTY_DEFS[report.difficulty].name;
  const totalRuns =
    (report.baseline ? report.baseline.runs : 0) +
    report.rows.reduce((sum, r) => sum + r.runs, 0);
  const lines: string[] = [];
  lines.push(
    `# Runeline Mutator Matrix (${report.mapName} · ${diffLabel} / ${report.difficulty} · ${report.ultPolicy} · n=${report.runsPerArchetype}/arch · total=${totalRuns})`,
  );
  lines.push('');
  if (report.baseline) {
    const b = report.baseline;
    lines.push(
      `Baseline (无奇局): **${pct(b.winRate)}** (${b.victories}/${b.runs}) | AvgW: **${b.avgFinalWave.toFixed(2)}** | AvgHP: ${b.avgRemainingHp.toFixed(1)} | AvgPerfUlt: ${b.avgPerfectUlts.toFixed(1)}`,
    );
    lines.push('');
  }

  const header = [
    '奇局规则',
    '胜率',
    '胜率差',
    '均波',
    '均波差',
    '均绝机',
    ...report.archetypes.map((a) => BUILD_ARCHETYPES[a].name),
  ];
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`|${header.map((_, idx) => (idx === 0 ? '---' : '---:')).join('|')}|`);

  for (let i = 0; i < report.rows.length; i++) {
    const r = report.rows[i]!;
    const archCols = r.byArchetype.map((a) => `${pct(a.winRate)} (W${a.avgFinalWave.toFixed(1)})`);
    lines.push(
      `| ${r.name} | ${pct(r.winRate)} | ${fmtSignedPp(r.winRateDelta)} | ${r.avgFinalWave.toFixed(2)} | ${fmtSignedWave(r.avgWaveDelta)} | ${r.avgPerfectUlts.toFixed(1)} | ${archCols.join(' | ')} |`,
    );
  }

  return lines.join('\n');
}

// ===== Block 24: Single-Map Full-Spectrum Spotlight Report (3-Tier Campaign × Endless W60 × Key Mutators) =====

export const DEFAULT_SPOTLIGHT_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_aftershock_pulse',
  'mut_bastion_fervor',
  'mut_overcharge_tide',
  'mut_ideal_resonance',
  'mut_chain_detonation',
  'mut_execution_window',
  'mut_crossfire_tempo',
  'mut_gate_crescendo',
];

export interface MapSpotlightTierSummary {
  readonly difficulty: DifficultyId;
  readonly name: string;
  readonly runs: number;
  readonly victories: number;
  readonly winRate: number;
  readonly avgFinalWave: number;
  readonly avgBaseHp: number;
  readonly avgPerfectUlts: number;
  readonly byArchetype: readonly MutatorArchetypeBreakdown[];
}

export interface MapSpotlightOptions {
  readonly mapId?: MapId;
  readonly baseSeed?: number;
  readonly runsPerArchetype?: number;
  readonly difficulties?: readonly DifficultyId[];
  readonly archetypes?: readonly BuildArchetypeId[];
  readonly includeEndless?: boolean;
  readonly endlessDifficulty?: DifficultyId;
  readonly maxEndlessWave?: number;
  readonly mutators?: readonly WeeklyMutatorId[];
  readonly mutatorDifficulty?: DifficultyId;
  readonly ultPolicy?: UltPolicy;
  readonly placementPolicy?: PlacementPolicy;
}

export interface MapSpotlightReport {
  readonly mapId: MapId;
  readonly mapName: string;
  readonly baseSeed: number;
  readonly runsPerArchetype: number;
  readonly ultPolicy: UltPolicy;
  readonly placementPolicy: PlacementPolicy;
  readonly archetypes: readonly BuildArchetypeId[];
  readonly tiers: readonly MapSpotlightTierSummary[];
  readonly endless: EndlessMatrixReport | null;
  readonly mutatorMatrix: MutatorMatrixReport | null;
}

/**
 * Generates an integrated single-map diagnostic dossier (default: Map #5 mirror_crossing),
 * combining multi-tier campaign balance, Endless W31-W60+ depth, and flagship mutator deltas
 * under a single deterministic seed schedule.
 */
export function runMapSpotlight(opts: MapSpotlightOptions = {}): MapSpotlightReport {
  const mapId: MapId = opts.mapId ?? 'mirror_crossing';
  const baseSeed = opts.baseSeed ?? 202624;
  const rawRuns = opts.runsPerArchetype ?? 2;
  const runsPerArchetype = Number.isFinite(rawRuns) ? Math.max(1, Math.floor(rawRuns)) : 2;
  const ultPolicy: UltPolicy = opts.ultPolicy ?? 'smart_ult';
  const placementPolicy: PlacementPolicy = opts.placementPolicy ?? 'optimal';
  const difficulties: readonly DifficultyId[] =
    opts.difficulties && opts.difficulties.length > 0
      ? Array.from(new Set(opts.difficulties))
      : [...ALL_DIFFICULTY_IDS];
  const archetypes: readonly BuildArchetypeId[] =
    opts.archetypes && opts.archetypes.length > 0
      ? Array.from(new Set(opts.archetypes))
      : [...ALL_ARCHETYPE_IDS];
  const includeEndless = opts.includeEndless ?? true;
  const endlessDifficulty: DifficultyId = opts.endlessDifficulty ?? 'normal';
  const maxEndlessWave = opts.maxEndlessWave ?? 60;
  const mutators: readonly WeeklyMutatorId[] =
    opts.mutators !== undefined
      ? Array.from(new Set(opts.mutators))
      : [...DEFAULT_SPOTLIGHT_MUTATORS];
  const mutatorDifficulty: DifficultyId = opts.mutatorDifficulty ?? 'normal';

  const seeds = makeSeedList(baseSeed, runsPerArchetype);
  const tiers: MapSpotlightTierSummary[] = [];

  for (let d = 0; d < difficulties.length; d++) {
    const diff = difficulties[d]!;
    const resultsByArch = new Map<BuildArchetypeId, SimRunResult[]>();
    for (let a = 0; a < archetypes.length; a++) {
      const arch = archetypes[a]!;
      const list: SimRunResult[] = [];
      for (let i = 0; i < seeds.length; i++) {
        list.push(
          runSingleSimulation({
            seed: seeds[i]!,
            archetype: arch,
            ultPolicy,
            placementPolicy,
            simOptions: {
              enableDraft: true,
              enableRewards: true,
              waveSet: 'm1_full',
              mapId,
              difficulty: diff,
            },
          }),
        );
      }
      resultsByArch.set(arch, list);
    }
    const row = summarizeMutatorRow(null, DIFFICULTY_DEFS[diff].name, archetypes, resultsByArch, null);
    tiers.push({
      difficulty: diff,
      name: DIFFICULTY_DEFS[diff].name,
      runs: row.runs,
      victories: row.victories,
      winRate: row.winRate,
      avgFinalWave: row.avgFinalWave,
      avgBaseHp: row.avgRemainingHp,
      avgPerfectUlts: row.avgPerfectUlts,
      byArchetype: row.byArchetype,
    });
  }

  const endless = includeEndless
    ? runEndlessMatrix({
        baseSeed,
        runsPerCell: runsPerArchetype,
        difficulty: endlessDifficulty,
        ultPolicy,
        placementPolicy,
        maxEndlessWave,
        maps: [mapId],
        archetypes,
      })
    : null;

  const mutatorMatrix =
    mutators.length > 0
      ? runMutatorMatrix({
          baseSeed,
          runsPerArchetype,
          mapId,
          difficulty: mutatorDifficulty,
          ultPolicy,
          placementPolicy,
          mutators,
          archetypes,
          includeBaseline: true,
        })
      : null;

  return {
    mapId,
    mapName: MAP_DEFS[mapId].name,
    baseSeed,
    runsPerArchetype,
    ultPolicy,
    placementPolicy,
    archetypes,
    tiers,
    endless,
    mutatorMatrix,
  };
}

export function formatMapSpotlightMarkdown(report: MapSpotlightReport): string {
  const lines: string[] = [];
  lines.push(
    `# Runeline Map Spotlight: ${report.mapName} (${report.mapId} · ${report.ultPolicy} · n=${report.runsPerArchetype}/arch)`,
  );
  lines.push('');
  lines.push('## 1. 三档正战表现');
  const tierHeader = [
    '难度',
    '胜率',
    '均波',
    '均残血',
    '均绝机',
    ...report.archetypes.map((a) => BUILD_ARCHETYPES[a].name),
  ];
  lines.push(`| ${tierHeader.join(' | ')} |`);
  lines.push(`|${tierHeader.map((_, idx) => (idx === 0 ? '---' : '---:')).join('|')}|`);
  for (let i = 0; i < report.tiers.length; i++) {
    const t = report.tiers[i]!;
    const archCols = t.byArchetype.map((a) => `${pct(a.winRate)} (W${a.avgFinalWave.toFixed(1)})`);
    lines.push(
      `| ${t.name} | ${pct(t.winRate)} (${t.victories}/${t.runs}) | ${t.avgFinalWave.toFixed(2)} | ${t.avgBaseHp.toFixed(1)} | ${t.avgPerfectUlts.toFixed(1)} | ${archCols.join(' | ')} |`,
    );
  }

  if (report.endless) {
    const o = report.endless.overall;
    const diffLabel = DIFFICULTY_DEFS[report.endless.difficulty].name;
    const avgEndStr = o.campaignClears > 0 ? `W${o.avgEndlessWave.toFixed(1)}` : '-';
    lines.push('');
    lines.push(`## 2. 无尽余潮深潜 (${diffLabel} · maxW=${report.endless.maxEndlessWave})`);
    lines.push(
      `Campaign WR: **${pct(o.campaignClearRate)}** (${o.campaignClears}/${o.runs}) | AvgEndlessW: **${avgEndStr}** | MaxW: **W${o.maxWave}** | W40+: ${pct(o.reachW40Rate)} | W50+: ${pct(o.reachW50Rate)} | 双王破关(W51+): ${pct(o.clearTwinBossW50Rate)}`,
    );
    lines.push('');
    lines.push('| 流派 | 正战通关 | 无尽均深 | 最深波次 | W40+ | W50+ |');
    lines.push('|---|---:|---:|---:|---:|---:|');
    for (let i = 0; i < report.endless.byArchetype.length; i++) {
      const a = report.endless.byArchetype[i]!;
      const aAvgStr = a.campaignClears > 0 ? `W${a.avgEndlessWave.toFixed(1)}` : '-';
      lines.push(
        `| ${a.name} | ${pct(a.campaignClearRate)} | ${aAvgStr} | W${a.maxWave} | ${pct(a.reachW40Rate)} | ${pct(a.reachW50Rate)} |`,
      );
    }
  }

  if (report.mutatorMatrix) {
    const m = report.mutatorMatrix;
    const diffLabel = DIFFICULTY_DEFS[m.difficulty].name;
    lines.push('');
    lines.push(`## 3. 核心奇局对照 (${diffLabel})`);
    if (m.baseline) {
      lines.push(
        `Baseline (无奇局): **${pct(m.baseline.winRate)}** (${m.baseline.victories}/${m.baseline.runs}) | AvgW: **${m.baseline.avgFinalWave.toFixed(2)}** | AvgPerfUlt: ${m.baseline.avgPerfectUlts.toFixed(1)}`,
      );
      lines.push('');
    }
    lines.push('| 奇局规则 | 胜率 | 胜率差 | 均波 | 均波差 | 均绝机 |');
    lines.push('|---|---:|---:|---:|---:|---:|');
    for (let i = 0; i < m.rows.length; i++) {
      const r = m.rows[i]!;
      lines.push(
        `| ${r.name} | ${pct(r.winRate)} | ${fmtSignedPp(r.winRateDelta)} | ${r.avgFinalWave.toFixed(2)} | ${fmtSignedWave(r.avgWaveDelta)} | ${r.avgPerfectUlts.toFixed(1)} |`,
      );
    }
  }

  return lines.join('\n');
}
