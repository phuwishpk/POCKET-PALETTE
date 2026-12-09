import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROTOCOL } from '@pocket-palette/core';
import { afterEach, expect, test } from 'vitest';
import WebSocket from 'ws';

const MAIN = join(import.meta.dirname, '..', 'src', 'main.ts');

const children: ChildProcessWithoutNullStreams[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const child of children.splice(0)) child.kill('SIGKILL');
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

interface Started {
  child: ChildProcessWithoutNullStreams;
  /** Everything the process has printed, both streams. */
  output: () => string;
  /** The exit code, once it has stopped. */
  exit: Promise<number | null>;
}

/** The server as a process of its own, the way it runs on a machine: settings come from the environment. */
function run(env: Record<string, string>): Started {
  const child = spawn(process.execPath, [MAIN], { env: { PATH: process.env.PATH ?? '', ...env } });
  children.push(child);
  let printed = '';
  child.stdout.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  return { child, output: () => printed, exit: new Promise((resolve) => child.on('exit', (code) => resolve(code))) };
}

async function portOf(s: Started): Promise<number> {
  for (let i = 0; i < 200; i++) {
    const m = /listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(s.output());
    if (m) return Number(m[1]);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`the server never said it was listening:\n${s.output()}`);
}

test('the process starts from its environment, saves its rooms on SIGTERM and exits cleanly', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'pp-main-'));
  dirs.push(dataDir);
  const s = run({ PORT: '0', HOST: '127.0.0.1', STATIC_DIR: '', DATA_DIR: dataDir, PP_LIMITS: 'off' });
  const port = await portOf(s);
  expect(await (await fetch(`http://127.0.0.1:${port}/healthz`)).text()).toBe('ok');

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const said: { t: string; room?: string; why?: string }[] = [];
  ws.on('message', (data) => said.push(JSON.parse(String(data))));
  await new Promise((resolve) => ws.on('open', resolve));
  ws.send(JSON.stringify({ t: 'create', v: PROTOCOL, name: 'MALI' }));
  const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
  while (!said.some((m) => m.t === 'view')) await new Promise((resolve) => setTimeout(resolve, 10));
  const room = said.find((m) => m.t === 'joined')!.room!;

  s.child.kill('SIGTERM');
  expect(await s.exit).toBe(0);
  expect(await closed).toBe(1012);
  expect(said.at(-1)).toEqual({ t: 'closed', why: 'restart' });
  expect(await readdir(dataDir)).toEqual([`${room}.json`]);
  expect(s.output()).not.toContain('MALI');
});

test('a setting that makes no sense stops the process with a line that says which', async () => {
  for (const [name, value] of [
    ['PORT', 'eighty'],
    ['PORT', '70000'],
    ['TRUST_PROXY', 'maybe'],
    ['PP_LIMITS', 'none'],
    ['PP_GRACE_MS', '-5'],
    ['PP_ROOMS', 'lots'],
    ['PP_SOCKETS_PER_IP', '0'],
    ['PP_EXPIRE_MS', '1.5'],
  ] as const) {
    const s = run({ PORT: '0', HOST: '127.0.0.1', STATIC_DIR: '', [name]: value });
    expect(await s.exit, `${name}=${value}`).toBe(1);
    expect(s.output(), `${name}=${value}`).toContain(`${name} must be`);
    expect(s.output()).not.toContain('listening');
  }
  const s = run({ PORT: '0', HOST: '127.0.0.1', STATIC_DIR: join(tmpdir(), 'pp-no-such-folder') });
  expect(await s.exit).toBe(1);
  expect(s.output()).toContain('STATIC_DIR');
});

test('a limit set in the environment is the one the server keeps', async () => {
  const s = run({ PORT: '0', HOST: '127.0.0.1', STATIC_DIR: '', PP_ROOMS: '1' });
  const port = await portOf(s);
  const answers: string[] = [];
  for (const name of ['MALI', 'TON']) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const first = new Promise<{ t: string; code?: string }>((resolve) => ws.once('message', (data) => resolve(JSON.parse(String(data)))));
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(JSON.stringify({ t: 'create', v: PROTOCOL, name }));
    const m = await first;
    answers.push(m.t === 'error' ? `error ${m.code}` : m.t);
  }
  expect(answers).toEqual(['joined', 'error busy']);
});
