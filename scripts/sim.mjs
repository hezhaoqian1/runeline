import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const entryPath = fileURLToPath(new URL('../src/headless/cli.ts', import.meta.url));
const built = buildSync({
  entryPoints: [entryPath],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  write: false,
});

const code = built.outputFiles[0].text;
const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
await import(dataUrl);
