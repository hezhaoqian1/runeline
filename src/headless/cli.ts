import { executeCli } from './cliCore';

declare const process: {
  readonly argv: readonly string[];
  exitCode?: number;
  readonly stdout: { write(chunk: string): void };
  readonly stderr: { write(chunk: string): void };
};

function main(argv: readonly string[] = process.argv.slice(2)): void {
  try {
    const out = executeCli(argv);
    process.stdout.write(`${out}\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\nRun with --help for usage.\n`);
    process.exitCode = 1;
  }
}

main();
