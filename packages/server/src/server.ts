import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4, isIPv6 } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { MAX_MESSAGE_BYTES } from '@pocket-palette/core';
import type { Closed, ServerMessage } from '@pocket-palette/core';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { Hub } from './hub.ts';
import type { HubConfig } from './hub.ts';
import type { Limits } from './limits.ts';
import type { Clock, Peer } from './room.ts';
import { fileStore } from './snapshots.ts';
import { SECURITY_HEADERS, loadAssets } from './static.ts';

export interface ServerOptions {
  /** 0 = any free port. */
  port: number;
  host: string;
  /** The built game to serve, or null to serve only the socket and the health check. */
  staticDir: string | null;
  /** Where rooms are written down, or null to keep them in memory only. */
  dataDir: string | null;
  /** True when a proxy of our own stands in front and says who is really asking. */
  trustProxy: boolean;
  limits: Limits;
  config: HubConfig;
  /** How often every socket is asked whether it is still there. */
  pingMs: number;
  log?: (line: string) => void;
}

export interface RunningServer {
  /** The port actually listened on. */
  port: number;
  hub: Hub;
  /** Stop: no new connections, every room written down, every socket told to come back later. */
  close(): Promise<void>;
}

/** Why a socket was closed, in the protocol's own numbers: only a restart invites the device to try again. */
const CLOSE_CODES: Record<Closed, number> = { restart: 1012, strikes: 1008, kicked: 1000, left: 1000, replaced: 1000, expired: 1000, outdated: 1000 };
/** How long sockets get to hang up after being told to, before they are cut off. */
const CLOSE_GRACE_MS = 1_000;
const REASONS: Record<number, string> = { 403: 'Forbidden', 404: 'Not Found', 429: 'Too Many Requests' };
const TEXT = 'text/plain; charset=utf-8';

/** Time that only moves forward: nothing here is a date, everything is "how long since". */
const clock: Clock = {
  now: () => Math.round(performance.now()),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/** The last of a header's comma-separated values: the one our own proxy wrote. */
function lastOf(header: string | string[] | undefined): string | undefined {
  const text = Array.isArray(header) ? header.join(',') : header;
  return text?.split(',').at(-1)?.trim() || undefined;
}

/**
 * What limits are counted by for an address. IPv4: the address. IPv6: its /64, because that is
 * what one home or one phone is handed, and a count per address would be a count of nothing.
 * Anything that is not an address shares one count.
 */
export function clientKey(address: string): string {
  const text = address.trim().toLowerCase().replace(/%.*$/, '');
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  const v4 = mapped ? mapped[1]! : text;
  if (isIPv4(v4)) return v4;
  if (!isIPv6(text)) return 'unknown';
  const [head = '', tail] = text.split('::');
  const groups = head === '' ? [] : head.split(':');
  if (tail !== undefined) {
    const rest = tail === '' ? [] : tail.split(':');
    // An IPv4 address written into the end stands for two groups.
    const restLength = rest.reduce((n, group) => n + (group.includes('.') ? 2 : 1), 0);
    while (groups.length + restLength < 8) groups.push('0');
    groups.push(...rest);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * The path a request asks for, exactly as it was sent: dots are not resolved and escapes are not undone.
 * The files of the game have plain names, so anything that needs either is asking for something else.
 */
const pathOf = (url: string | undefined): string => (url ?? '').split(/[?#]/, 1)[0]!;

/** A browser says which page a socket is opened from. Only the game's own page may; a program says nothing and may. */
function fromOurPage(req: IncomingMessage, trustProxy: boolean): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const ours = [req.headers.host, trustProxy ? lastOf(req.headers['x-forwarded-host']) : undefined];
  return host !== '' && ours.some((name) => name !== undefined && name.toLowerCase() === host);
}

export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const log = o.log ?? (() => {});
  const assets = o.staticDir === null ? null : await loadAssets(o.staticDir);
  const hub = new Hub({ clock, limits: o.limits, config: o.config, store: o.dataDir === null ? null : fileStore(o.dataDir), log });
  const restored = await hub.restore();
  if (restored > 0) log(`${restored} room(s) restored`);

  /** Answer a request. (To a HEAD request node sends the headers and keeps the body back by itself.) */
  function answer(res: ServerResponse, status: number, headers: Record<string, string>, body: string | Buffer): void {
    res.writeHead(status, { ...SECURITY_HEADERS, ...headers, 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  }

  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return answer(res, 405, { 'Content-Type': TEXT, Allow: 'GET, HEAD', Connection: 'close' }, 'method not allowed');
    const path = pathOf(req.url);
    if (path === '/healthz') return answer(res, 200, { 'Content-Type': TEXT, 'Cache-Control': 'no-store' }, 'ok');
    if (path === '/ws') return answer(res, 426, { 'Content-Type': TEXT, Upgrade: 'websocket' }, 'this address takes websockets only');
    const asset = assets?.get(path);
    if (asset === undefined) return answer(res, 404, { 'Content-Type': TEXT, 'Cache-Control': 'no-store' }, 'not found');
    answer(res, 200, { 'Content-Type': asset.type, 'Cache-Control': asset.cache }, asset.body);
  });

  // ── sockets ───────────────────────────────────────────────────────────────

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  /** Every open socket, and whether it has answered the last ping. */
  const answered = new Map<WebSocket, boolean>();
  let allGone: (() => void) | null = null;

  function turnAway(socket: Duplex, status: number): void {
    socket.end(`HTTP/1.1 ${status} ${REASONS[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  server.on('upgrade', (req, socket, head) => {
    // A connection that breaks in the middle of saying hello is nobody's news.
    socket.on('error', () => {});
    if (pathOf(req.url) !== '/ws') return turnAway(socket, 404);
    if (!fromOurPage(req, o.trustProxy)) return turnAway(socket, 403);

    let ws: WebSocket | null = null;
    const peer: Peer = {
      send(m) {
        try {
          if (ws !== null && ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
        } catch {
          // A socket that cannot be written to is on its way out; its close is what the hub hears.
        }
      },
      close(why) {
        if (ws === null) return void socket.destroy();
        try {
          const goodbye: ServerMessage = { t: 'closed', why };
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(goodbye));
          ws.close(CLOSE_CODES[why], why);
        } catch {
          ws.terminate();
        }
      },
    };
    const address = (o.trustProxy ? lastOf(req.headers['x-forwarded-for']) : undefined) ?? req.socket.remoteAddress ?? '';
    const session = hub.connect(clientKey(address), peer);
    if (session === null) return turnAway(socket, 429);
    // However the connection ends (a failed handshake included), the hub hears of it exactly here.
    socket.once('close', () => session.end());

    wss.handleUpgrade(req, socket, head, (opened) => {
      ws = opened;
      answered.set(opened, true);
      opened.on('pong', () => answered.set(opened, true));
      // Bytes are not words: they count as junk, like anything else that is not a message.
      opened.on('message', (data, isBinary) => session.receive(isBinary ? '' : String(data)));
      // An error (a message over the size limit, a reset) is followed by the close; it must only not go unheard.
      opened.on('error', () => {});
      opened.on('close', () => {
        answered.delete(opened);
        if (answered.size === 0) allGone?.();
      });
    });
  });

  // A socket can die without a word (a phone walks out of reach). Whoever does not answer one ping by the next is cut off.
  const heartbeat = setInterval(() => {
    for (const [ws, alive] of answered) {
      if (!alive) {
        ws.terminate();
        continue;
      }
      answered.set(ws, false);
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, o.pingMs);

  let closed: Promise<void> | null = null;
  async function stop(): Promise<void> {
    clearInterval(heartbeat);
    const stopped = new Promise<void>((resolve) => server.close(() => resolve()));
    await hub.shutdown('restart');
    // Every socket has been told. Give them a moment to hang up; then cut off whoever has not.
    if (answered.size > 0) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([new Promise<void>((resolve) => (allGone = resolve)), new Promise<void>((resolve) => (timer = setTimeout(resolve, CLOSE_GRACE_MS)))]);
      clearTimeout(timer);
    }
    for (const ws of answered.keys()) ws.terminate();
    server.closeAllConnections();
    await stopped;
  }

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(o.port, o.host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (e) {
    // The port could not be had: leave nothing running behind.
    clearInterval(heartbeat);
    await hub.shutdown('restart');
    throw e;
  }

  return { port: (server.address() as AddressInfo).port, hub, close: () => (closed ??= stop()) };
}
