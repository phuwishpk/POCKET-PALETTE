import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { SECURITY_HEADERS, loadAssets } from '../src/static.ts';
import { fixtureDist } from './dist.ts';

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});
async function dist(): Promise<{ root: string; dist: string }> {
  const made = await fixtureDist();
  dirs.push(made.root);
  return made;
}

test('every file of the build is served under its own path, and / is the page', async () => {
  const assets = await loadAssets((await dist()).dist);
  expect([...assets.keys()].sort()).toEqual([
    '/',
    '/assets/app-1.css',
    '/assets/app-1.js',
    '/assets/font-1.woff2',
    '/favicon.svg',
    '/icons/icon-192.png',
    '/index.html',
    '/manifest.webmanifest',
    '/sw.js',
  ]);
  expect(assets.get('/')).toEqual(assets.get('/index.html'));
  expect(assets.get('/')!.body.toString()).toBe('<!doctype html><title>Pocket Palette</title>');
  expect(assets.get('/icons/icon-192.png')!.body).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});

test('each kind of file is announced as what it is', async () => {
  const assets = await loadAssets((await dist()).dist);
  const type = (path: string): string => assets.get(path)!.type;
  expect(type('/')).toBe('text/html; charset=utf-8');
  expect(type('/sw.js')).toBe('text/javascript; charset=utf-8');
  expect(type('/assets/app-1.js')).toBe('text/javascript; charset=utf-8');
  expect(type('/assets/app-1.css')).toBe('text/css; charset=utf-8');
  expect(type('/manifest.webmanifest')).toBe('application/manifest+json; charset=utf-8');
  expect(type('/favicon.svg')).toBe('image/svg+xml');
  expect(type('/icons/icon-192.png')).toBe('image/png');
  expect(type('/assets/font-1.woff2')).toBe('font/woff2');
});

test('the page and the worker are always asked for again; hashed files are kept for good', async () => {
  const assets = await loadAssets((await dist()).dist);
  const cache = (path: string): string => assets.get(path)!.cache;
  for (const path of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) expect(cache(path), path).toBe('no-cache');
  for (const path of ['/assets/app-1.js', '/assets/app-1.css', '/assets/font-1.woff2']) expect(cache(path), path).toBe('public, max-age=31536000, immutable');
  for (const path of ['/favicon.svg', '/icons/icon-192.png']) expect(cache(path), path).toBe('public, max-age=3600');
});

test('what is not part of the build is not picked up', async () => {
  const made = await dist();
  await writeFile(join(made.dist, '.env'), 'SECRET=1');
  await writeFile(join(made.dist, 'assets', '.DS_Store'), 'x');
  await mkdir(join(made.dist, '.git'));
  await writeFile(join(made.dist, '.git', 'config'), 'x');
  await symlink(join(made.root, 'package.json'), join(made.dist, 'leak.json')); // a link out of the folder
  await symlink(made.root, join(made.dist, 'up')); // and a folder that is one
  const paths = [...(await loadAssets(made.dist)).keys()];
  expect(paths).toHaveLength(9);
  expect(paths.filter((path) => /env|DS_Store|git|leak|up|package/.test(path))).toEqual([]);
});

test('a folder that does not hold the game is refused at once', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'pp-empty-'));
  dirs.push(empty);
  await expect(loadAssets(empty)).rejects.toThrow(/index\.html/);
  await expect(loadAssets(join(empty, 'nowhere'))).rejects.toThrow();
});

test('the security headers are the ones the plan names', () => {
  expect(SECURITY_HEADERS).toEqual({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws: wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
});
