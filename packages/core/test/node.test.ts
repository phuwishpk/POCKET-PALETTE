import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

// The room server runs these files with node itself: nothing bundles or rewrites them on the way.
test('the rules run under plain node', () => {
  const script = [
    "import { apply, createGame, viewFor } from '@pocket-palette/core';",
    "const lobby = createGame({ mode: 'online', seed: 1 });",
    "const joined = apply(lobby, { type: 'join', playerId: 'a', name: 'MALI' });",
    "console.log(JSON.stringify(viewFor(joined.state, 'a').players.map((p) => p.name)));",
  ].join('\n');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  expect(out.trim()).toBe('["MALI"]');
});
