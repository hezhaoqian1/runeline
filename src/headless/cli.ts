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

function main(argv: readonly string[] = process.argv.slice(2)): void {
  const runs = parseIntArg(argv, '--runs=', 30, 1);
  const seed = parseIntArg(argv, '--seed=', 202611, 0);
  const asJson = argv.includes('--json');

  const report = runFullSuite(seed, runs);
  const out = asJson ? JSON.stringify(report, null, 2) : formatSuiteMarkdown(report);
  process.stdout.write(`${out}\n`);
}

main();
