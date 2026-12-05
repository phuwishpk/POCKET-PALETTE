import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A folder shaped like the built game: `<root>/dist`, with a file beside it (`<root>/package.json`)
 * that is not part of the game and must never be served. Returns both paths; the caller removes `root`.
 */
export async function fixtureDist(): Promise<{ root: string; dist: string }> {
  const root = await mkdtemp(join(tmpdir(), 'pp-dist-'));
  const dist = join(root, 'dist');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await mkdir(join(dist, 'icons'));
  await writeFile(join(root, 'package.json'), '{"secret":true}');
  await writeFile(join(dist, 'index.html'), '<!doctype html><title>Pocket Palette</title>');
  await writeFile(join(dist, 'sw.js'), '// worker');
  await writeFile(join(dist, 'manifest.webmanifest'), '{"name":"Pocket Palette"}');
  await writeFile(join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(dist, 'assets', 'app-1.js'), 'console.log(1)');
  await writeFile(join(dist, 'assets', 'app-1.css'), 'body{}');
  await writeFile(join(dist, 'assets', 'font-1.woff2'), Buffer.from([1, 2, 3]));
  await writeFile(join(dist, 'icons', 'icon-192.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return { root, dist };
}
