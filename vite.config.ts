import { defineConfig, type Plugin } from 'vite';

const PUBLIC_PRECACHE_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

function fnv1aHex(chunks: readonly (string | Uint8Array)[]): string {
  let h1 = 0x811c9dc5;
  let h2 = (0x811c9dc5 ^ 0x9e3779b9) >>> 0;
  let pos = 0;
  for (const chunk of chunks) {
    if (typeof chunk === 'string') {
      for (let i = 0; i < chunk.length; i++) {
        const ch = chunk.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= (ch + pos++) & 0xff;
        h2 = Math.imul(h2, 0x01000193) >>> 0;
      }
    } else {
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i]!;
        h1 ^= b;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= (b + pos++) & 0xff;
        h2 = Math.imul(h2, 0x01000193) >>> 0;
      }
    }
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(0, 12);
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string): Uint8Array;
}

function tryReadPublicBytes(relPath: string): Uint8Array | null {
  try {
    const proc = (
      globalThis as unknown as {
        process?: { cwd?: () => string; getBuiltinModule?: (name: string) => unknown };
      }
    ).process;
    const fsMod = proc?.getBuiltinModule?.('node:fs') as NodeFsLike | undefined;
    if (!fsMod || !proc?.cwd) return null;
    const cleanRel = relPath.replace(/^\.\//, '');
    const full = `${proc.cwd()}/public/${cleanRel}`;
    if (!fsMod.existsSync(full)) return null;
    return fsMod.readFileSync(full);
  } catch {
    return null;
  }
}

function createRunelinePwaPlugin(): Plugin {
  return {
    name: 'runeline-pwa-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const emittedKeys = Object.keys(bundle)
        .filter((name) => name !== 'sw.js' && !name.endsWith('.map'))
        .sort();
      const emittedAssets = emittedKeys.map((name) => `./${name.replace(/^\.?\//, '')}`);
      const precacheUrls = Array.from(new Set([...PUBLIC_PRECACHE_FILES, ...emittedAssets]));

      const hashInputs: (string | Uint8Array)[] = [precacheUrls.join('\n')];
      for (const key of emittedKeys) {
        const item = bundle[key];
        if (!item) continue;
        hashInputs.push(`\n::${key}::`);
        if (item.type === 'chunk') {
          hashInputs.push(item.code);
        } else if (typeof item.source === 'string' || item.source instanceof Uint8Array) {
          hashInputs.push(item.source);
        }
      }
      for (const pub of PUBLIC_PRECACHE_FILES) {
        if (pub === './' || pub === './index.html') continue;
        const bytes = tryReadPublicBytes(pub);
        if (bytes) {
          hashInputs.push(`\n::public/${pub}::`, bytes);
        }
      }

      const hash = fnv1aHex(hashInputs);
      const cacheName = `runeline-pwa-${hash}`;

      const swSource = `/* Runeline Offline PWA Service Worker (generated at build time) */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const CACHE_PREFIX = 'runeline-pwa-';
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

function toCleanResponse(res) {
  if (!res || !res.redirected) return res;
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

function isCacheableBasic200(res) {
  return Boolean(res && res.status === 200 && res.type === 'basic' && !res.redirected);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (isCacheableBasic200(res) && ct.includes('text/html')) {
            const copyIndex = res.clone();
            const copyRoot = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) =>
                  Promise.all([cache.put('./index.html', copyIndex), cache.put('./', copyRoot)]),
                )
                .catch(() => {}),
            );
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const matchIndex = await cache.match('./index.html');
          if (matchIndex && !matchIndex.redirected) return matchIndex;
          const matchRoot = await cache.match('./');
          if (matchRoot && !matchRoot.redirected) return matchRoot;
          if (matchIndex) return toCleanResponse(matchIndex);
          if (matchRoot) return toCleanResponse(matchRoot);
          return Response.error();
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(req, { cacheName: CACHE_NAME, ignoreSearch: false }).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (isCacheableBasic200(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(req, copy))
                .catch(() => {}),
            );
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req, { cacheName: CACHE_NAME, ignoreSearch: true })
            .then((alt) => alt || Response.error()),
        );
    }),
  );
});
`;

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [createRunelinePwaPlugin()],
  server: {
    host: '127.0.0.1',
    port: 16777,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 16777,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
});
