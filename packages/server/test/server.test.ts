import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { request } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROTOCOL } from '@pocket-palette/core';
import type { ServerMessage, View } from '@pocket-palette/core';
import { afterEach, expect, test } from 'vitest';
import WebSocket from 'ws';
import { DEFAULT_HUB_CONFIG } from '../src/hub.ts';
import { DEFAULT_LIMITS } from '../src/limits.ts';
import { clientKey, startServer } from '../src/server.ts';
import type { ServerOptions } from '../src/server.ts';
import { fixtureDist } from './dist.ts';

type Running = Awaited<ReturnType<typeof startServer>>;

const servers: Running[] = [];
const sockets: WebSocket[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  for (const s of servers.splice(0)) await s.close();
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function tmpDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'pp-server-'));
  dirs.push(dir);
  return dir;
}

/** A real server on a port of its own, with every line it logs. */
async function started(o: Partial<ServerOptions> = {}): Promise<Running & { log: string[] }> {
  const log: string[] = [];
  const s = await startServer({
    port: 0,
    host: '127.0.0.1',
    staticDir: null,
    dataDir: null,
    trustProxy: false,
    limits: DEFAULT_LIMITS,
    config: DEFAULT_HUB_CONFIG,
    pingMs: 25_000,
    log: (line) => void log.push(line),
    ...o,
  });
  servers.push(s);
  return { ...s, log };
}

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** One request, with its path sent exactly as written: nothing tidies up the dots on the way. */
function get(s: Running, path: string, o: { method?: string; headers?: Record<string, string> } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: s.port, path, method: o.method ?? 'GET', headers: o.headers, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
}

interface Client {
  ws: WebSocket;
  /** Everything the server has said so far. */
  got: ServerMessage[];
  say(message: unknown): void;
  /** The first message, already here or still to come, that `want` accepts. */
  until(want: (m: ServerMessage) => boolean): Promise<ServerMessage>;
  /** The game as shown, once it looks the way `want` says. */
  view(want: (v: View) => boolean): Promise<View>;
  /** The seat this device was given. */
  seat(): Promise<{ room: string; you: string; token: string }>;
  /** The code the connection was closed with. */
  closed: Promise<number>;
}

interface Dial {
  origin?: string;
  headers?: Record<string, string>;
  autoPong?: boolean;
  path?: string;
}

function dial(s: Running, o: Dial): WebSocket {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}${o.path ?? '/ws'}`, { origin: o.origin, headers: o.headers, autoPong: o.autoPong ?? true });
  sockets.push(ws);
  return ws;
}

/** A device, connected. */
function client(s: Running, o: Dial = {}): Promise<Client> {
  const ws = dial(s, o);
  const got: ServerMessage[] = [];
  const waiting = new Set<() => void>();
  ws.on('message', (data) => {
    got.push(JSON.parse(String(data)) as ServerMessage);
    for (const check of [...waiting]) check();
  });
  const until = (want: (m: ServerMessage) => boolean): Promise<ServerMessage> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(check);
        reject(new Error(`nothing like that arrived; the last message was ${JSON.stringify(got.at(-1))?.slice(0, 200)}`));
      }, 2_000);
      function check(): void {
        const found = got.find(want);
        if (found === undefined) return;
        clearTimeout(timer);
        waiting.delete(check);
        resolve(found);
      }
      waiting.add(check);
      check();
    });
  const c: Client = {
    ws,
    got,
    say: (message) => ws.send(typeof message === 'string' ? message : JSON.stringify(message)),
    until,
    view: async (want) => {
      const m = await until((sent) => sent.t === 'view' && want(sent.view));
      if (m.t !== 'view') throw new Error('unreachable');
      return m.view;
    },
    seat: async () => {
      const m = await until((sent) => sent.t === 'joined');
      if (m.t !== 'joined') throw new Error('unreachable');
      return m;
    },
    closed: new Promise((resolve) => ws.on('close', (code) => resolve(code))),
  };
  return new Promise((resolve, reject) => {
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(new Error(`the server answered ${res.statusCode}`)));
  });
}

/** Try to connect; the answer when the server will not have it. */
function refused(s: Running, o: Dial): Promise<number> {
  const ws = dial(s, o);
  return new Promise((resolve, reject) => {
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    ws.on('open', () => reject(new Error('it was let in')));
    ws.on('error', () => {});
  });
}

let lastId = 0;
const act = (c: Client, a: object): void => c.say({ t: 'act', id: ++lastId, a });

/** A room of `n` people around one table: clients[0] is the host. */
async function table(s: Running, n: number): Promise<{ room: string; clients: Client[]; tokens: string[] }> {
  const names = ['MALI', 'TON', 'FAH', 'BOSS'];
  const host = await client(s);
  host.say({ t: 'create', v: PROTOCOL, name: names[0] });
  const first = await host.seat();
  const clients = [host];
  const tokens = [first.token];
  for (let i = 1; i < n; i++) {
    const c = await client(s);
    c.say({ t: 'join', v: PROTOCOL, room: first.room, name: names[i] });
    tokens.push((await c.seat()).token);
    clients.push(c);
  }
  await host.view((v) => v.players.length === n);
  return { room: first.room, clients, tokens };
}

test('serves the built game with the right cache rules, and nothing outside it', async () => {
  const made = await fixtureDist();
  dirs.push(made.root);
  const s = await started({ staticDir: made.dist });

  const page = await get(s, '/');
  expect(page.status).toBe(200);
  expect(page.body).toBe('<!doctype html><title>Pocket Palette</title>');
  expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
  expect(page.headers['cache-control']).toBe('no-cache');
  expect((await get(s, '/sw.js')).headers['cache-control']).toBe('no-cache');
  expect((await get(s, '/assets/app-1.js')).headers['cache-control']).toBe('public, max-age=31536000, immutable');
  expect((await get(s, '/assets/app-1.js?v=2')).body).toBe('console.log(1)'); // a query changes nothing

  // Every answer carries the security headers, whatever it is.
  for (const path of ['/', '/assets/app-1.js', '/nope', '/healthz']) {
    const reply = await get(s, path);
    expect(reply.headers['content-security-policy'], path).toContain("script-src 'self'");
    expect(reply.headers['x-content-type-options'], path).toBe('nosniff');
    expect(reply.headers['referrer-policy'], path).toBe('no-referrer');
  }

  for (const path of ['/../package.json', '/%2e%2e/package.json', '/assets/../../package.json', '/..%2fpackage.json', '/package.json', '/nope', '/assets', '/assets/', '//etc/passwd', '/%00', '/%zz']) {
    const reply = await get(s, path);
    expect(reply.status, path).toBe(404);
    expect(reply.body, path).not.toContain('secret');
  }

  const head = await get(s, '/', { method: 'HEAD' });
  expect([head.status, head.body, head.headers['content-length']]).toEqual([200, '', String(page.body.length)]);
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const reply = await get(s, '/', { method });
    expect([reply.status, reply.headers.allow], method).toEqual([405, 'GET, HEAD']);
  }

  const health = await get(s, '/healthz');
  expect([health.status, health.body, health.headers['cache-control']]).toEqual([200, 'ok', 'no-store']);
});

test('with no folder to serve there is only the health check and the socket', async () => {
  const s = await started();
  expect((await get(s, '/')).status).toBe(404);
  expect((await get(s, '/healthz')).body).toBe('ok');
  expect((await get(s, '/ws')).status).toBe(426); // a plain request where a socket is expected
  expect(await refused(s, { path: '/elsewhere' })).toBe(404);
  expect(await refused(s, { path: '/ws/more' })).toBe(404);
});

test('three sockets play to the first peg', async () => {
  const s = await started();
  const { clients } = await table(s, 3);
  const [a, b, c] = clients as [Client, Client, Client];
  act(a, { type: 'start' });
  await c.view((v) => v.phase === 'pick');
  act(a, { type: 'pickTarget', index: 0 });
  act(a, { type: 'submitClue', text: 'sea' });
  await b.view((v) => v.phase === 'place1');
  act(b, { type: 'placePeg', cell: 5 });

  const seen = await Promise.all(clients.map((x) => x.view((v) => v.round !== null && v.round.pegs.length === 1)));
  expect(seen.map((v) => v.round!.pegs)).toEqual([[{ playerId: 's2', n: 1, cell: 5 }], [{ playerId: 's2', n: 1, cell: 5 }], [{ playerId: 's2', n: 1, cell: 5 }]]);
  expect(seen.map((v) => v.you)).toEqual(['s1', 's2', 's3']);
  // Only the caller is ever told the colour.
  expect(typeof seen[0]!.round!.target).toBe('number');
  for (const x of [b, c]) for (const m of x.got) if (m.t === 'view') expect(m.view.round?.target ?? null).toBeNull();
  for (const x of clients) expect(JSON.stringify(x.got)).not.toContain('"seed"');

  // A press the rules refuse comes back to the one who pressed, with its number.
  c.say({ t: 'act', id: 777, a: { type: 'start' } });
  expect(await c.until((m) => m.t === 'error')).toEqual({ t: 'error', code: 'bad-phase', id: 777 });
  c.say({ t: 'ping' });
  expect(await c.until((m) => m.t === 'pong')).toEqual({ t: 'pong' });
});

test('a message over 4 KB closes that socket only', async () => {
  const s = await started();
  const { clients } = await table(s, 3);
  const [a, b] = clients as [Client, Client, Client];
  b.say('x'.repeat(5000));
  expect(await b.closed).toBe(1009);
  expect((await a.view((v) => v.players[1]?.connected === false)).players.map((p) => p.connected)).toEqual([true, false, true]);
  a.say({ t: 'ping' });
  await a.until((m) => m.t === 'pong');
});

test('junk is answered three times, then the socket is closed for it', async () => {
  const s = await started();
  const a = await client(s);
  a.say('not json');
  a.ws.send(Buffer.from(JSON.stringify({ t: 'ping' }))); // sent as bytes, not as words: even a ping is junk that way
  a.say('[]');
  expect(await a.closed).toBe(1008);
  expect(a.got).toEqual([
    { t: 'error', code: 'bad-message' },
    { t: 'error', code: 'bad-message' },
    { t: 'error', code: 'bad-message' },
    { t: 'closed', why: 'strikes' },
  ]);
});

test('a player who is shown the door is told why before the socket closes', async () => {
  const s = await started();
  const { clients } = await table(s, 2);
  const [a, b] = clients as [Client, Client];
  act(a, { type: 'kick', playerId: 's2' });
  expect(await b.closed).toBe(1000);
  expect(b.got.at(-1)).toEqual({ t: 'closed', why: 'kicked' });
  expect((await a.view((v) => v.players.length === 1)).players.map((p) => p.id)).toEqual(['s1']);
});

test('a page from another site may not open a socket', async () => {
  const s = await started();
  const here = `127.0.0.1:${s.port}`;
  expect(await refused(s, { origin: 'https://evil.example' })).toBe(403);
  expect(await refused(s, { origin: `http://evil.example:${s.port}` })).toBe(403);
  expect(await refused(s, { origin: `http://${here}.evil.example` })).toBe(403);
  expect(await refused(s, { origin: 'null' })).toBe(403);
  expect(await refused(s, { origin: 'not an origin' })).toBe(403);
  // What a proxy says about the host counts for nothing unless the server was told there is one.
  expect(await refused(s, { origin: 'https://play.example', headers: { 'X-Forwarded-Host': 'play.example' } })).toBe(403);

  await client(s, { origin: `http://${here}` }); // the game's own page
  await client(s, { origin: `HTTP://${here.toUpperCase()}` });
  await client(s); // a program, not a page: no Origin at all

  const proxied = await started({ trustProxy: true });
  await client(proxied, { origin: 'https://play.example', headers: { 'X-Forwarded-Host': 'play.example' } });
  expect(await refused(proxied, { origin: 'https://evil.example', headers: { 'X-Forwarded-Host': 'play.example' } })).toBe(403);
});

test('an address gets so many sockets; behind a proxy the address is the one the proxy saw', async () => {
  const limits = { ...DEFAULT_LIMITS, socketsPerIp: 1 };
  const direct = await started({ limits });
  const first = await client(direct, { headers: { 'X-Forwarded-For': '1.1.1.1' } });
  // With no proxy in front, what the header claims counts for nothing: both come from this machine.
  expect(await refused(direct, { headers: { 'X-Forwarded-For': '2.2.2.2' } })).toBe(429);
  first.ws.close();
  await first.closed;
  await client(direct); // the place is free again

  const proxied = await started({ limits, trustProxy: true });
  await client(proxied, { headers: { 'X-Forwarded-For': '1.1.1.1' } });
  await client(proxied, { headers: { 'X-Forwarded-For': '9.9.9.9, 2.2.2.2' } });
  // Only the last address was written by our own proxy; the ones before it are the visitor's word.
  expect(await refused(proxied, { headers: { 'X-Forwarded-For': '3.3.3.3, 1.1.1.1' } })).toBe(429);
  expect(await refused(proxied, { headers: { 'X-Forwarded-For': '2.2.2.2' } })).toBe(429);
  await client(proxied, { headers: { 'X-Forwarded-For': '2.2.2.2, 3.3.3.3' } });
  await client(proxied); // no header at all: then it is whoever is at the other end of the socket
  expect(await refused(proxied, {})).toBe(429);
  expect(direct.log.concat(proxied.log).join('\n')).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
});

test('a handshake that fails does not keep the place of its address', async () => {
  const s = await started({ limits: { ...DEFAULT_LIMITS, socketsPerIp: 1 } });
  // Asks for a socket, but without the key every real one sends.
  const broken = await get(s, '/ws', { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13' } });
  expect(broken.status).toBe(400);
  await client(s);
  expect(await refused(s, {})).toBe(429);
});

test('a port that is taken is said so, and nothing is left running', async () => {
  const s = await started();
  const timers = (): number => process.getActiveResourcesInfo().filter((kind) => kind === 'Timeout').length;
  const before = timers();
  await expect(started({ port: s.port })).rejects.toMatchObject({ code: 'EADDRINUSE' });
  expect(timers()).toBe(before);
  expect((await get(s, '/healthz')).body).toBe('ok');
});

test('one home is one address, also when every device in it has its own', () => {
  expect(clientKey('203.0.113.9')).toBe('203.0.113.9');
  expect(clientKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
  expect(clientKey(' 203.0.113.9 ')).toBe('203.0.113.9');
  // IPv6: a household is handed a whole /64, so that is what is counted.
  expect(clientKey('2001:db8:12:34:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:12:34::/64');
  expect(clientKey('2001:0DB8:0012:0034::1')).toBe('2001:db8:12:34::/64');
  expect(clientKey('2001:db8:12:35::1')).toBe('2001:db8:12:35::/64');
  expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(clientKey('::1')).toBe('0:0:0:0::/64');
  expect(clientKey('fe80::1%en0')).toBe('fe80:0:0:0::/64');
  // Whatever cannot be read as an address shares one count with everything else that cannot.
  for (const odd of ['', 'unknown', 'localhost', '1.2.3', '1.2.3.4.5', ':::', 'MALI']) expect(clientKey(odd), odd).toBe('unknown');
});

test('a socket that stops answering pings is dropped and its seat waits for the player', async () => {
  const s = await started({ pingMs: 50 });
  const host = await client(s);
  host.say({ t: 'create', v: PROTOCOL, name: 'MALI' });
  const { room } = await host.seat();
  const silent = await client(s, { autoPong: false });
  silent.say({ t: 'join', v: PROTOCOL, room, name: 'TON' });
  const { token, you } = await silent.seat();
  await host.view((v) => v.players.length === 2);

  expect(await silent.closed).toBe(1006); // cut off, not said goodbye to
  expect((await host.view((v) => v.players[1]?.connected === false)).players[1]).toMatchObject({ id: you, connected: false, away: false });
  expect(host.ws.readyState).toBe(WebSocket.OPEN); // the one that answers stays

  const back = await client(s);
  back.say({ t: 'resume', v: PROTOCOL, room, token });
  expect((await back.seat()).you).toBe(you);
  await host.view((v) => v.players[1]?.connected === true && host.got.filter((m) => m.t === 'view').length > 3);
});

test('shutting down saves every room and tells the sockets to come back', async () => {
  const dataDir = await tmpDir();
  const one = await started({ dataDir });
  const { room, clients, tokens } = await table(one, 3);
  act(clients[0]!, { type: 'start' });
  await clients[2]!.view((v) => v.phase === 'pick');
  await one.close();
  expect(await Promise.all(clients.map((c) => c.closed))).toEqual([1012, 1012, 1012]);
  for (const c of clients) expect(c.got.at(-1)).toEqual({ t: 'closed', why: 'restart' });
  expect(await readdir(dataDir)).toEqual([`${room}.json`]);
  await expect(get(one, '/healthz')).rejects.toThrow(); // nothing listens there any more
  await one.close(); // asked twice: no harm

  const two = await started({ dataDir });
  expect(two.log).toContain('1 room(s) restored');
  const back = await client(two);
  back.say({ t: 'resume', v: PROTOCOL, room, token: tokens[1] });
  expect((await back.seat()).you).toBe('s2');
  expect((await back.view(() => true)).phase).toBe('pick');
});
