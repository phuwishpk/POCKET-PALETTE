import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

/** One file of the finished build: where it is served from (relative, with `/`) and a hash of what is in it. */
export interface BuiltFile {
  path: string;
  hash: string;
}

const PREFIX = 'pocket-palette-';

/**
 * The name of the cache a build is kept in. Any change to the build - a file added, taken away,
 * or with other contents under the same name - gives another name, and so a fresh copy of everything.
 */
export function cacheName(files: readonly BuiltFile[]): string {
  const list = files.map((file) => `${file.path}\0${file.hash}\n`).sort();
  return PREFIX + createHash('sha256').update(list.join('')).digest('hex').slice(0, 10);
}

/**
 * The service worker for a build: it keeps every file on the device when it is installed,
 * so the game opens and plays with no network at all.
 * It finds out where it is served from when it runs: the build works from any folder.
 */
export function serviceWorkerSource(files: readonly BuiltFile[]): string {
  // The page is asked for by the address of its folder; no server answers that with a redirect.
  const urls = files.map((file) => (file.path === 'index.html' ? './' : file.path)).sort();
  return `// Made by the build (scripts/sw-plugin.ts). Edit it there.
const CACHE = ${JSON.stringify(cacheName(files))};
const PREFIX = ${JSON.stringify(PREFIX)};
const FILES = ${JSON.stringify(urls)};

const scope = new URL('./', self.location.href);
const PAGE = scope.href;
/** Live play talks to the game server itself. */
const LIVE = new URL('ws', scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 'reload': straight from the server, never a copy the browser kept from the version before.
      .then((cache) => cache.addAll(FILES.map((file) => new Request(new URL(file, scope), { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === LIVE) return;
  event.respondWith(answer(request, url));
});

async function answer(request, url) {
  const cache = await caches.open(CACHE);
  const opening = request.mode === 'navigate';
  // Opening the app is always its one page, whatever follows the "?" in the address.
  const isPage = opening && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
  const kept = await cache.match(isPage ? PAGE : request, { ignoreVary: true });
  if (kept) return kept;
  try {
    return await fetch(request);
  } catch (error) {
    // Offline, and some other address inside the app was asked for: the app is the best answer there is.
    const page = opening ? await cache.match(PAGE) : undefined;
    if (page) return page;
    throw error;
  }
}
`;
}

/** Every file under `dir`, as paths relative to it. */
async function filesUnder(dir: string, base = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const at = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await filesUnder(path.join(dir, entry.name), at)));
    else found.push(at);
  }
  return found;
}

/** Not for the device: the worker itself, source maps, and files the system or the tools leave behind. */
const skipped = (file: string): boolean => file === 'sw.js' || file.endsWith('.map') || file.split('/').some((part) => part.startsWith('.'));

/**
 * Writes `sw.js` beside the finished build, listing every file in it
 * (the bundle and what came from the public folder alike).
 */
export function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'pocket-palette:service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const paths = (await filesUnder(outDir).catch(() => [])).filter((file) => !skipped(file));
      // A build that failed leaves no page behind, and gets no worker.
      if (!paths.includes('index.html')) return;
      const files = await Promise.all(
        paths.map(async (file) => ({ path: file, hash: createHash('sha256').update(await readFile(path.join(outDir, file))).digest('hex') })),
      );
      await writeFile(path.join(outDir, 'sw.js'), serviceWorkerSource(files));
    },
  };
}
