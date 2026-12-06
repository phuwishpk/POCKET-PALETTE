import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { kindOf, placeOf } from './failure.ts';
import { DEFAULT_HUB_CONFIG } from './hub.ts';
import { limitsFrom } from './limits.ts';
import { startServer } from './server.ts';

/**
 * The server as a process: settings come from the environment, lines go to the console.
 *
 *   PORT          port to listen on (8080; 0 = any free one)
 *   HOST          address to listen on (0.0.0.0)
 *   STATIC_DIR    the built game to serve; empty = none; unset = packages/client/dist when it has been built
 *   DATA_DIR      folder where rooms are written down, so a restart does not end them; unset = not written
 *   TRUST_PROXY   1 when a reverse proxy of your own stands in front (it then says who is asking); 0 otherwise
 *   PP_LIMITS     default | off (off lifts the per-address limits: for tests that play every part from one machine)
 *   PP_ROOMS, PP_SOCKETS_PER_IP, PP_CREATES, PP_MISSES, PP_MESSAGES, PP_WATCHERS
 *                 one limit each, over the usual ones (see limits.ts): for a server whose visitors share an address
 *   PP_GRACE_MS   how long a seat waits for a player whose connection dropped (30000)
 *   PP_EXPIRE_MS  how long a room nobody is connected to is kept (1800000)
 */

const env = process.env;

function refuse(line: string): never {
  console.error(line);
  process.exit(1);
}

function whole(name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  if (!/^\d{1,12}$/.test(raw) || Number(raw) < min || Number(raw) > max) refuse(`${name} must be a whole number from ${min} to ${max}, not "${raw}"`);
  return Number(raw);
}

function oneOf<T extends string>(name: string, fallback: T, choices: readonly T[]): T {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const found = choices.find((choice) => choice === raw);
  if (found === undefined) refuse(`${name} must be one of ${choices.join(', ')}, not "${raw}"`);
  return found;
}

const port = whole('PORT', 8080, 0, 65_535);
const host = env.HOST || '0.0.0.0';
const trustProxy = oneOf('TRUST_PROXY', '0', ['0', '1']) === '1';
const limits = (() => {
  try {
    return limitsFrom(env);
  } catch (e) {
    // The message is this program's own and quotes a setting, never a player.
    refuse(e instanceof Error ? e.message : 'the limits make no sense');
  }
})();
const graceMs = whole('PP_GRACE_MS', DEFAULT_HUB_CONFIG.graceMs, 0, 3_600_000);
const expireMs = whole('PP_EXPIRE_MS', DEFAULT_HUB_CONFIG.expireMs, 1_000, 604_800_000);
const dataDir = env.DATA_DIR || null;

/** The game as built in this checkout, when it has been. */
const built = join(import.meta.dirname, '..', '..', 'client', 'dist');
const staticDir = env.STATIC_DIR === undefined ? (existsSync(join(built, 'index.html')) ? built : null) : env.STATIC_DIR || null;
if (staticDir !== null && !existsSync(join(staticDir, 'index.html'))) refuse(`STATIC_DIR is ${staticDir}, and there is no index.html in it. Build the game first (npm run build), or leave STATIC_DIR empty to serve none.`);

const log = (line: string): void => console.log(line);

// Whatever slips through everything else: said by kind and place (an error's message may quote a player), then stop.
// Whoever runs the process starts it again, and the rooms come back from DATA_DIR.
function crash(e: unknown): never {
  console.error(`stopped by a failure (${kindOf(e)}${placeOf(e)})`);
  process.exit(1);
}
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

const server = await startServer({ port, host, staticDir, dataDir, trustProxy, limits, config: { ...DEFAULT_HUB_CONFIG, graceMs, expireMs }, pingMs: 25_000, log }).catch((e: unknown) => {
  const kind = kindOf(e);
  refuse(kind === 'EADDRINUSE' ? `PORT ${port} is already in use on ${host}` : kind === 'EACCES' ? `PORT ${port} may not be opened on ${host} by this user` : `could not start (${kind}${placeOf(e)})`);
});

log(staticDir === null ? 'serving no pages: the socket and the health check only' : `serving the game from ${staticDir}`);
log(dataDir === null ? 'rooms are kept in memory only (no DATA_DIR): a restart ends them' : `rooms are written to ${dataDir}`);
if (env.PP_LIMITS === 'off') log('the per-address limits are OFF (PP_LIMITS=off): for tests only');
if (trustProxy) log('trusting the proxy in front for the address of each visitor (TRUST_PROXY=1)');
log(`listening on http://${host.includes(':') ? `[${host}]` : host}:${server.port}`);

let stopping = false;
function stop(): void {
  // Asked a second time: now.
  if (stopping) process.exit(1);
  stopping = true;
  log('stopping: saving rooms and telling every device to come back');
  // If something hangs, do not outstay the patience of whoever asked (a container is killed after ten seconds).
  setTimeout(() => process.exit(1), 8_000).unref();
  void server.close().then(() => process.exit(0));
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
