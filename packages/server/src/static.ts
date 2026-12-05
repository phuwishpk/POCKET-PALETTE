import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';

/** One file of the built game, ready to be sent. */
export interface Asset {
  body: Buffer;
  /** Its `Content-Type`. */
  type: string;
  /** Its `Cache-Control`. */
  cache: string;
}

/** Sent with every answer: the page may load and talk to its own origin and nothing else, and nobody may frame it. */
export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws: wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** A new build must be noticed at once: these are asked for again every time. */
const ALWAYS_ASKED_AGAIN = new Set(['/index.html', '/sw.js', '/manifest.webmanifest']);

function cacheFor(path: string): string {
  if (ALWAYS_ASKED_AGAIN.has(path)) return 'no-cache';
  // The build puts a hash of the content in these names: a changed file is a new name.
  if (path.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=3600';
}

/**
 * Read the built game into memory, once: every file under `dir`, by the path it is asked for
 * (`/assets/app.js`), and the page itself under `/` as well.
 * Requests are answered from this map alone. No path from a request is ever joined to a folder
 * on disk, so there is nothing a request can reach that is not listed here.
 */
export async function loadAssets(dir: string): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  async function walk(folder: string, prefix: string): Promise<void> {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      // Hidden files are never part of a build; a link is whatever it points at, which is not in the build either.
      if (entry.name.startsWith('.')) continue;
      const path = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await walk(join(folder, entry.name), path);
      else if (entry.isFile()) assets.set(path, { body: await readFile(join(folder, entry.name)), type: TYPES[extname(entry.name).toLowerCase()] ?? 'application/octet-stream', cache: cacheFor(path) });
    }
  }
  await walk(dir, '');
  const page = assets.get('/index.html');
  if (page === undefined) throw new Error(`${dir} has no index.html: it is not a built game`);
  assets.set('/', page);
  return assets;
}
