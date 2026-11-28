import type { WaveSetId } from '../sim';
import { formatSuiteMarkdown, runFullSuite } from './runner';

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

function parseWaveSetArg(argv: readonly string[]): WaveSetId {
  const found = argv.find((a) => a.startsWith('--waves='));
  if (!found) return 'm1_trial';
  const raw = found.slice('--waves='.length);
  if (raw === 'm0' || raw === 'm1_trial' || raw === 'm1_full') return raw;
  return 'm1_trial';
}

function main(argv: readonly string[] = process.argv.slice(2)): void {
  const runs = parseIntArg(argv, '--runs=', 30, 1);
  const seed = parseIntArg(argv, '--seed=', 202611, 0);
  const waveSet = parseWaveSetArg(argv);
  const asJson = argv.includes('--json');

  const report = runFullSuite(seed, runs, waveSet);
  const out = asJson ? JSON.stringify(report, null, 2) : formatSuiteMarkdown(report);
  process.stdout.write(`${out}\n`);
}

main();
