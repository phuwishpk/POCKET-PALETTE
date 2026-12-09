import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROTOCOL } from '@pocket-palette/core';
import { afterEach, expect, test, vi } from 'vitest';
import { act, closeRoom, configureLink, link, openRoom } from '../src/net/link';
import type { SocketLike } from '../src/net/link';
import { seatFor } from '../src/net/seat';

/**
 * The link against the game server itself, as a process of its own, over real sockets and on the
 * real clock. The other link tests play the server's part by hand; here nobody does.
 */

const MAIN = join(import.meta.dirname, '..', '..', 'server', 'src', 'main.ts');

interface Served {
  child: ChildProcessWithoutNullStreams;
  /** Settles when the process has stopped. */
  stopped: Promise<void>;
}

const children: ChildProcessWithoutNullStreams[] = [];
const dirs: string[] = [];

afterEach(async () => {
  closeRoom();
  for (const child of children.splice(0)) child.kill('SIGKILL');
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Wait until `check` stops throwing. */
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 20 });

/** A port nothing is listening on. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

/** Start the server and wait until it listens. */
async function serve(port: number, dataDir: string): Promise<Served> {
  const env = { PATH: process.env.PATH ?? '', PORT: String(port), HOST: '127.0.0.1', STATIC_DIR: '', DATA_DIR: dataDir, PP_LIMITS: 'off' };
  const child = spawn(process.execPath, [MAIN], { env });
  children.push(child);
  let printed = '';
  child.stdout.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  const stopped = new Promise<void>((done) => child.once('exit', () => done()));
  for (let i = 0; i < 400; i++) {
    if (printed.includes('listening on')) return { child, stopped };
    await sleep(25);
  }
  throw new Error(`the server never said it was listening:\n${printed}`);
}

/** The link on real ground. `lines` collects the sockets it opens, so a test can cut one. */
function onRealGround(port: number): WebSocket[] {
  const lines: WebSocket[] = [];
  configureLink({
    url: `ws://127.0.0.1:${port}/ws`,
    socket: (url) => {
      const ws = new WebSocket(url);
      lines.push(ws);
      return ws as unknown as SocketLike;
    },
  });
  return lines;
}

/** Another device, speaking to the server without a link of its own. */
async function device(port: number, hello: object): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((opened, failed) => {
    ws.onopen = opened;
    ws.onerror = failed;
  });
  ws.send(JSON.stringify(hello));
  return ws;
}

const names = (): string[] => link.value.view?.players.map((p) => p.name) ?? [];
const connected = (): boolean[] => link.value.view?.players.map((p) => p.connected) ?? [];

test('the link and the server itself: getting in, a refusal, a cut line, a restart, and leaving', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'pp-link-'));
  dirs.push(dataDir);
  const port = await freePort();
  const first = await serve(port, dataDir);
  const lines = onRealGround(port);

  // In: a new room, and the table as the server shows it.
  openRoom({ create: { name: 'MALI', shape: 'gem', art: null } });
  await until(() => expect(names()).toEqual(['MALI']));
  const room = link.value.room!;
  expect(room).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  expect(link.value).toMatchObject({ phase: 'on', you: 's1', watching: false, deadline: null });
  expect(seatFor(room)).toMatchObject({ you: 's1' });

  // Someone else sits down with the code, and shows up here.
  const ton = await device(port, { t: 'join', v: PROTOCOL, room, name: 'TON' });
  await until(() => expect(names()).toEqual(['MALI', 'TON']));

  // A refusal names the press it answers: two players cannot start a game.
  const id = act({ type: 'start' });
  await until(() => expect(link.value.refusal).toEqual({ id, code: 'need-players' }));
  expect(link.value.phase).toBe('on');

  // The line is cut under the page, which comes back to its seat by itself.
  lines.at(-1)!.close();
  await until(() => expect(link.value.phase).toBe('retrying'));
  expect(names()).toEqual(['MALI', 'TON']);
  await until(() => expect(link.value.phase).toBe('on'));
  expect(lines).toHaveLength(2);
  expect(link.value.you).toBe('s1');
  await until(() => expect(connected()).toEqual([true, true]));

  // The server goes down and comes up again with its rooms. The seat is still this device's.
  first.child.kill('SIGTERM');
  await until(() => expect(link.value.phase).toBe('retrying'));
  await first.stopped;
  await serve(port, dataDir);
  await until(() => expect(link.value.phase).toBe('on'));
  expect(link.value).toMatchObject({ room, you: 's1' });
  // TON's device has no link to bring it back: its seat is waiting for it.
  await until(() => expect(connected()).toEqual([true, false]));
  expect(names()).toEqual(['MALI', 'TON']);

  // Leaving gives the seat up for good.
  act({ type: 'leave' });
  await until(() => expect(link.value).toMatchObject({ phase: 'ended', room, ended: 'left' }));
  expect(seatFor(room)).toBeNull();
  ton.close();
}, 40_000);

test('a code nobody has a room for, and a server that is not there', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'pp-link-'));
  dirs.push(dataDir);
  const port = await freePort();
  const server = await serve(port, dataDir);
  onRealGround(port);

  openRoom({ join: 'ZZZZ', me: { name: 'TON' } });
  await until(() => expect(link.value).toMatchObject({ phase: 'ended', room: 'ZZZZ', ended: 'no-room' }));

  openRoom({ watch: 'ZZZZ' });
  await until(() => expect(link.value).toMatchObject({ phase: 'ended', ended: 'no-room' }));

  server.child.kill('SIGTERM');
  await server.stopped;
  openRoom({ create: { name: 'TON' } });
  await until(() => expect(link.value).toMatchObject({ phase: 'ended', room: null, ended: 'unreachable' }));
}, 40_000);

test('hybrid game over real sockets: three players on one link and one online player play rounds across reconnect and restart', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'pp-hybrid-'));
  dirs.push(dataDir);
  const port = await freePort();
  const first = await serve(port, dataDir);
  const lines = onRealGround(port);

  // Shared device opens the room as MALI and adds TON and FAH on the same connection.
  openRoom({ create: { name: 'MALI', shape: 'orb', art: null } });
  await until(() => expect(names()).toEqual(['MALI']));
  const room = link.value.room!;
  act({ type: 'addPlayer', name: 'TON', shape: 'cube', art: null });
  act({ type: 'addPlayer', name: 'FAH', shape: 'pyra', art: null });
  await until(() => expect(link.value.view?.yours).toEqual(['s1', 's2', 's3']));

  // Remote device joins as BOSS and records every frame from the server.
  const remoteFrames: { t: string; view?: { phase: string; yours: string[]; round: { callerId: string; target: number | null; options: number[] | null; turnId: string | null } | null } }[] = [];
  const boss = await device(port, { t: 'join', v: PROTOCOL, room, name: 'BOSS', shape: 'gem', art: null });
  boss.onmessage = (e) => remoteFrames.push(JSON.parse(String(e.data)));
  await until(() => expect(names()).toEqual(['MALI', 'TON', 'FAH', 'BOSS']));

  // Configure 1 clue per round and start.
  act({ type: 'setSettings', settings: { clues: 1, timer: 0, goal: 20 } });
  act({ type: 'start' });
  await until(() => expect(link.value.view?.phase).toBe('pick'));

  // Round 1: MALI (s1, on shared device) calls. BOSS never sees options or target before reveal.
  expect(link.value.view?.round?.options).toHaveLength(3);
  const r1Target = link.value.view!.round!.options![0]!;
  act({ type: 'pickTarget', index: 0, as: 's1' });
  await until(() => expect(link.value.view?.phase).toBe('clue1'));
  act({ type: 'submitClue', text: 'ทะเล', as: 's1' });
  await until(() => expect(link.value.view?.phase).toBe('place1'));

  const secretToBoss = remoteFrames.filter(
    (m) => m.t === 'view' && m.view && m.view.phase !== 'reveal' && m.view.round !== null && (m.view.round.target !== null || m.view.round.options !== null),
  );
  expect(secretToBoss).toEqual([]);

  // TON (s2) and FAH (s3) place from the shared device; BOSS (s4) places from the remote socket.
  act({ type: 'placePeg', cell: r1Target, as: 's2' });
  await until(() => expect(link.value.view?.round?.turnId).toBe('s3'));
  act({ type: 'placePeg', cell: (r1Target + 1) % 288, as: 's3' });
  await until(() => expect(link.value.view?.round?.turnId).toBe('s4'));
  boss.send(JSON.stringify({ t: 'act', id: 1, a: { type: 'placePeg', cell: (r1Target + 2) % 288 } }));
  await until(() => expect(link.value.view?.phase).toBe('reveal'));

  // Cut the shared device's socket and verify all three seats reconnect under the one stored token.
  lines.at(-1)!.close();
  await until(() => expect(link.value.phase).toBe('retrying'));
  await until(() => expect(link.value.phase).toBe('on'));
  await until(() => expect(connected()).toEqual([true, true, true, true]));
  expect(link.value.view?.yours).toEqual(['s1', 's2', 's3']);

  // Restart the server process and verify snapshot restoration brings back all three shared seats.
  first.child.kill('SIGTERM');
  await until(() => expect(link.value.phase).toBe('retrying'));
  await first.stopped;
  await serve(port, dataDir);
  await until(() => expect(link.value.phase).toBe('on'));
  await until(() => expect(link.value.view?.yours).toEqual(['s1', 's2', 's3']));
  expect(connected().slice(0, 3)).toEqual([true, true, true]);
  boss.close();
}, 40_000);
