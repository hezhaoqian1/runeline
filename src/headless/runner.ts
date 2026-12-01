import {
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type DifficultyId,
  type HeroId,
  type HeroStar,
  type MapId,
  type RuneId,
  type RunelineSimOptions,
  type Tag,
  type WaveSetId,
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

  const maxPhaseSteps = sim.getSnapshot().totalWaves * 4 + 8;
  let guard = 0;
  while (guard++ < maxPhaseSteps) {
    const snap = sim.getSnapshot();
    if (snap.phase === 'victory' || snap.phase === 'defeat') break;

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

  const wavesPlayed = Math.max(1, end.phase === 'victory' ? end.totalWaves : end.wave);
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
    victory: end.phase === 'victory',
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
