import type { DifficultyId, WaveSetId } from '../sim';
import type { UltPolicy } from './bots';
import {
  formatBalanceMatrixMarkdown,
  formatSuiteMarkdown,
  runBalanceMatrix,
  runFullSuite,
} from './runner';

declare const process: {
  readonly argv: readonly string[];
  readonly stdout: { write(chunk: string): void };
};

function parseIntArg(argv: readonly string[], prefix: string, fallback: number, min = 1): number {
  const found = argv.find((a) => a.startsWith(prefix));
  if (!found) return fallback;
  const raw = found.slice(prefix.length);
  if (!/^\d+$/.test(raw)) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= min ? parsed : fallback;
}

function parseWaveSetArg(argv: readonly string[], fallback: WaveSetId): WaveSetId {
  const found = argv.find((a) => a.startsWith('--waves='));
  if (!found) return fallback;
  const raw = found.slice('--waves='.length);
  if (raw === 'm0' || raw === 'm1_trial' || raw === 'm1_full') return raw;
  return fallback;
}

function parseDifficultyArg(argv: readonly string[]): DifficultyId {
  const found = argv.find((a) => a.startsWith('--difficulty='));
  if (!found) return 'normal';
  const raw = found.slice('--difficulty='.length);
  if (raw === 'normal' || raw === 'ink_tribulation' || raw === 'abyss_seal') return raw;
  return 'normal';
}

function parsePolicyArg(argv: readonly string[]): UltPolicy {
  const found = argv.find((a) => a.startsWith('--policy='));
  if (!found) return 'smart_ult';
  const raw = found.slice('--policy='.length);
  if (raw === 'smart_ult' || raw === 'spam_ult' || raw === 'no_ult') return raw;
  return 'smart_ult';
}

function main(argv: readonly string[] = process.argv.slice(2)): void {
  const isMatrix = argv.includes('--matrix');
  const seed = parseIntArg(argv, '--seed=', 202611, 0);
  const asJson = argv.includes('--json');

  if (isMatrix) {
    const runs = parseIntArg(argv, '--runs=', 10, 1);
    const waveSet = parseWaveSetArg(argv, 'm1_full');
    const difficulty = parseDifficultyArg(argv);
    const ultPolicy = parsePolicyArg(argv);
    const report = runBalanceMatrix({
      baseSeed: seed,
      runsPerCell: runs,
      difficulty,
      ultPolicy,
      waveSet,
    });
    const out = asJson ? JSON.stringify(report, null, 2) : formatBalanceMatrixMarkdown(report);
    process.stdout.write(`${out}\n`);
    return;
  }

  const runs = parseIntArg(argv, '--runs=', 30, 1);
  const waveSet = parseWaveSetArg(argv, 'm1_trial');
  const report = runFullSuite(seed, runs, waveSet);
  const out = asJson ? JSON.stringify(report, null, 2) : formatSuiteMarkdown(report);
  process.stdout.write(`${out}\n`);
}

main();
