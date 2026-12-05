import { expect, test } from 'vitest';
import { cacheName, serviceWorkerSource } from '../scripts/sw-plugin';
import type { BuiltFile } from '../scripts/sw-plugin';

const FILES: BuiltFile[] = [
  { path: 'index.html', hash: 'aaa' },
  { path: 'assets/app-1.js', hash: 'bbb' },
  { path: 'icons/icon-192.png', hash: 'ccc' },
];
/** Where the build is served: a folder of a site, not its root. */
const SCOPE = 'https://play.example/game/';
const PAGE = 'kept:https://play.example/game/';

interface Asked {
  method?: string;
  url: string;
  mode?: string;
  cache?: string;
}

/** Runs a built service worker against a stand-in for the browser: named caches and a network that can go down. */
function boot(o: { files?: BuiltFile[]; before?: string[]; missing?: string[] } = {}) {
  const files = o.files ?? FILES;
  const stores = new Map<string, Map<string, string>>((o.before ?? []).map((name) => [name, new Map()]));
  const listeners: Record<string, (event: never) => void> = {};
  const asked: Asked[] = [];
  const calls = { skipWaiting: 0, claim: 0 };
  const net = { down: false };

  const fetch = async (request: Asked): Promise<Response> => {
    asked.push({ url: request.url, cache: request.cache });
    if (net.down) throw new TypeError('Failed to fetch');
    return new Response(`net:${request.url}`, { status: o.missing?.includes(request.url) ? 404 : 200 });
  };
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        // Like the real thing: all of them, or none.
        addAll: async (requests: Asked[]): Promise<void> => {
          const got = await Promise.all(
            requests.map(async (request) => {
              const response = await fetch(request);
              if (!response.ok) throw new TypeError(`${response.status} for ${request.url}`);
              return [request.url, `kept:${request.url}`] as const;
            }),
          );
          for (const [url, body] of got) store.set(url, body);
        },
        match: async (key: Asked | string): Promise<Response | undefined> => {
          const body = store.get(typeof key === 'string' ? key : key.url);
          return body === undefined ? undefined : new Response(body);
        },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self = {
    location: new URL('sw.js', SCOPE),
    addEventListener: (type: string, listener: (event: never) => void) => {
      listeners[type] = listener;
    },
    skipWaiting: async () => void calls.skipWaiting++,
    clients: { claim: async () => void calls.claim++ },
  };
  new Function('self', 'caches', 'fetch', serviceWorkerSource(files))(self, caches, fetch);

  const lifecycle = (type: 'install' | 'activate'): Promise<unknown> => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]!({ waitUntil: (work: Promise<unknown>) => (done = work) } as never);
    return done;
  };
  /** What the worker answers a request with: text, or null when it leaves the request to the browser. */
  const ask = async (request: Asked): Promise<string | null> => {
    let answer: Promise<Response> | null = null;
    listeners.fetch!({ request: { method: 'GET', ...request }, respondWith: (work: Promise<Response>) => (answer = Promise.resolve(work)) } as never);
    return answer === null ? null : (await (answer as Promise<Response>)).text();
  };
  return { stores, asked, calls, net, name: cacheName(files), install: () => lifecycle('install'), activate: () => lifecycle('activate'), ask };
}

test('the cache is named after everything in the build', () => {
  const name = cacheName(FILES);
  expect(name).toMatch(/^pocket-palette-[0-9a-f]{10}$/);
  expect(cacheName([...FILES].reverse())).toBe(name);
  // A file whose name stays but whose contents change (the page, an icon) is a new version too.
  expect(cacheName(FILES.map((file) => (file.path === 'index.html' ? { ...file, hash: 'zzz' } : file)))).not.toBe(name);
  expect(cacheName([...FILES, { path: 'assets/font.woff2', hash: 'ddd' }])).not.toBe(name);
  expect(cacheName(FILES.slice(1))).not.toBe(name);
});

test('installing keeps every file of the build, the page under the address of its folder', async () => {
  const sw = boot();
  await sw.install();
  expect([...sw.stores.get(sw.name)!.keys()].sort()).toEqual([`${SCOPE}`, `${SCOPE}assets/app-1.js`, `${SCOPE}icons/icon-192.png`]);
  // Straight from the server, never a copy the browser kept from the version before.
  expect(sw.asked.map((request) => request.cache)).toEqual(['reload', 'reload', 'reload']);
  expect(sw.calls.skipWaiting).toBe(1);
});

test('a build that cannot be fetched whole is not installed', async () => {
  const sw = boot({ missing: [`${SCOPE}assets/app-1.js`] });
  await expect(sw.install()).rejects.toThrow('404');
  expect(sw.stores.get(sw.name)?.size ?? 0).toBe(0);
  expect(sw.calls.skipWaiting).toBe(0);
});

test('activating clears older versions away and nothing else', async () => {
  const sw = boot({ before: ['pocket-palette-0000000000', 'someone-else'] });
  await sw.install();
  await sw.activate();
  expect([...sw.stores.keys()].sort()).toEqual([sw.name, 'someone-else'].sort());
  expect(sw.calls.claim).toBe(1);
});

test('a kept file is answered without the network', async () => {
  const sw = boot();
  await sw.install();
  sw.asked.length = 0;
  expect(await sw.ask({ url: `${SCOPE}assets/app-1.js` })).toBe(`kept:${SCOPE}assets/app-1.js`);
  expect(sw.asked).toEqual([]);
});

test('opening the app is answered with the kept page, whatever follows in the address', async () => {
  const sw = boot();
  await sw.install();
  sw.asked.length = 0;
  sw.net.down = true;
  expect(await sw.ask({ url: SCOPE, mode: 'navigate' })).toBe(PAGE);
  expect(await sw.ask({ url: `${SCOPE}?source=homescreen`, mode: 'navigate' })).toBe(PAGE);
  expect(await sw.ask({ url: `${SCOPE}index.html`, mode: 'navigate' })).toBe(PAGE);
  expect(sw.asked).toEqual([]);
});

test('what was not kept comes from the network', async () => {
  const sw = boot();
  await sw.install();
  expect(await sw.ask({ url: `${SCOPE}extra.json` })).toBe(`net:${SCOPE}extra.json`);
  expect(await sw.ask({ url: `${SCOPE}elsewhere`, mode: 'navigate' })).toBe(`net:${SCOPE}elsewhere`);
});

test('offline, an address inside the app that was never kept opens the app', async () => {
  const sw = boot();
  await sw.install();
  sw.net.down = true;
  expect(await sw.ask({ url: `${SCOPE}elsewhere`, mode: 'navigate' })).toBe(PAGE);
  // Anything else that is missing fails as it would without a worker.
  await expect(sw.ask({ url: `${SCOPE}extra.json` })).rejects.toThrow('Failed to fetch');
});

test('requests that are not the app\'s to answer are left to the browser', async () => {
  const sw = boot();
  await sw.install();
  sw.asked.length = 0;
  expect(await sw.ask({ url: `${SCOPE}assets/app-1.js`, method: 'POST' })).toBeNull();
  expect(await sw.ask({ url: 'https://elsewhere.example/assets/app-1.js' })).toBeNull();
  // Live play talks to the game server itself.
  expect(await sw.ask({ url: `${SCOPE}ws` })).toBeNull();
  expect(await sw.ask({ url: `${SCOPE}ws?room=ABCD` })).toBeNull();
  expect(sw.asked).toEqual([]);
});

test('the worker carries the name of its build and no address of its own', () => {
  // It reads where it is served from when it runs, so the same build works in any folder.
  const source = serviceWorkerSource(FILES);
  expect(source).toContain(cacheName(FILES));
  expect(source).not.toMatch(/https?:/);
});
