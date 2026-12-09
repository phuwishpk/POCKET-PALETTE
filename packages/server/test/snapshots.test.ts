import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import type { SavedRoom } from '../src/room.ts';
import { fileStore, readSavedRoom } from '../src/snapshots.ts';
import { act, atPlace1, lobby, onDisk, peer } from './helpers.ts';

const dirs: string[] = [];
async function tmpDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'pp-rooms-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** A room in the middle of a round, as it is written down, under the given code. */
function saved(code = 'ABCD'): SavedRoom {
  return { ...onDisk(atPlace1(4).room), code };
}

test('a room written down reads back the same', async () => {
  const store = fileStore(await tmpDir());
  const room = saved();
  await store.save(room);
  expect(await store.loadAll()).toEqual({ rooms: [room], damaged: [] });
});

test('a folder that is not there yet is an empty one, and is made on the first save', async () => {
  const dir = join(await tmpDir(), 'data', 'rooms');
  const store = fileStore(dir);
  expect(await store.loadAll()).toEqual({ rooms: [], damaged: [] });
  await store.save(saved());
  expect(await readdir(dir)).toEqual(['ABCD.json']);
});

test('snapshot files are private and written whole', async () => {
  const dir = await tmpDir();
  const store = fileStore(dir);
  const table = atPlace1(4, { timer: 0 });
  // Fifty saves on each other's heels, the way a busy room produces them.
  const writes: Promise<void>[] = [];
  for (let i = 0; i < 50; i++) {
    if (i === 49) act(table.room, table.peers[1], { type: 'placePeg', cell: 5 });
    writes.push(store.save(onDisk(table.room)));
  }
  await Promise.all(writes);

  expect(await readdir(dir)).toEqual(['ABCD.json']); // nothing half-written is left lying about
  expect((await stat(join(dir, 'ABCD.json'))).mode & 0o777).toBe(0o600);
  const onFile = JSON.parse(await readFile(join(dir, 'ABCD.json'), 'utf8'));
  expect(onFile).toEqual(onDisk(table.room)); // and the last one written is the one that stays
  expect(onFile.state.round.pegs).toHaveLength(1);
});

test('removing a room removes its file, also when a save is still on its way', async () => {
  const outside = await tmpDir();
  const dir = join(outside, 'rooms');
  const store = fileStore(dir);
  await store.save(saved('ABCD'));
  await store.save(saved('WXYZ'));
  const late = store.save(saved('ABCD'));
  const gone = store.remove('ABCD');
  await Promise.all([late, gone]);
  expect(await readdir(dir)).toEqual(['WXYZ.json']);
  await store.remove('ABCD'); // a file that is already gone is no error
  expect(await readdir(dir)).toEqual(['WXYZ.json']);
});

test('a code is never a path: nothing outside the folder is written or removed', async () => {
  const outside = await tmpDir();
  const dir = join(outside, 'rooms');
  const store = fileStore(dir);
  await store.save(saved('ABCD'));
  await writeFile(join(outside, 'WXYZ.json'), 'not a room of ours');

  await store.remove('../WXYZ');
  await expect(store.save(saved('../EVIL'))).rejects.toThrow();
  await expect(store.save(saved('abcd'))).rejects.toThrow();
  expect((await readdir(outside)).sort()).toEqual(['WXYZ.json', 'rooms']);
  expect(await readdir(dir)).toEqual(['ABCD.json']);
});

test('a damaged snapshot file is skipped and named; the others still load', async () => {
  const dir = await tmpDir();
  const store = fileStore(dir);
  const good = saved('GQQD');
  await store.save(good);
  await writeFile(join(dir, 'AAAA.json'), '{"v":1,'); // cut off in the middle
  await writeFile(join(dir, 'BBBB.json'), '{"v":9}'); // not a room this build knows
  await writeFile(join(dir, 'CCCC.json'), JSON.stringify(saved('WXYZ'))); // says it is another room
  await writeFile(join(dir, 'DDDD.json'), JSON.stringify(saved('DDDD')) + ' '.repeat(2_000_000)); // far too big to be a room
  await writeFile(join(dir, 'ABCD.json.123.tmp'), '{"v":1,'); // left behind by a crash in mid-write
  await writeFile(join(dir, 'notes.txt'), 'not ours');
  await mkdir(join(dir, 'EEEE.json'));

  const { rooms, damaged } = await store.loadAll();
  expect(rooms).toEqual([good]);
  expect(damaged.sort()).toEqual(['AAAA.json', 'BBBB.json', 'CCCC.json', 'DDDD.json', 'EEEE.json']);
  // Half-written files are cleared away; what is not ours is left alone.
  expect((await readdir(dir)).sort()).toEqual(['AAAA.json', 'BBBB.json', 'CCCC.json', 'DDDD.json', 'EEEE.json', 'GQQD.json', 'notes.txt']);
});

test('a saved room is taken only when every part of it is sound', () => {
  const good = saved();
  expect(readSavedRoom(good)).toEqual(good);
  expect(readSavedRoom({ ...good, extra: 1 })).toEqual(good);
  expect(readSavedRoom(onDisk(lobby(1).room))).not.toBeNull();

  const [first, ...others] = Object.entries(good.seats);
  const broken: unknown[] = [
    null,
    'ABCD',
    [],
    { ...good, v: 2 },
    { ...good, code: 'abcd' },
    { ...good, code: 'ABCDE' },
    { ...good, code: 'AB1D' }, // 1 is not in the alphabet
    { ...good, state: null },
    { ...good, state: { ...good.state, mode: 'local' } },
    { ...good, state: { ...good.state, phase: 'nonsense' } },
    { ...good, seats: null },
    { ...good, seats: Object.fromEntries(others) }, // a player with no token could never come back
    { ...good, seats: { ...good.seats, s9: first![1] } }, // a token for nobody
    { ...good, seats: { ...good.seats, [first![0]]: 'abc' } },
    { ...good, seats: { ...good.seats, [first![0]]: first![1].toUpperCase() } },
    { ...good, seats: { ...good.seats, [first![0]]: others[0]![1] } }, // one token, two seats
    { ...good, nextSeat: 4 }, // s4 is taken: the next seat would be a second s4
    { ...good, nextSeat: 5.5 },
    { ...good, nextSeat: '5' },
    { ...good, nextSeat: 2 ** 40 },
  ];
  for (const raw of broken) expect(readSavedRoom(raw), JSON.stringify(raw)?.slice(0, 80)).toBeNull();
});

test('seats in a saved room are the ones this server hands out: s1, s2, s3…', () => {
  const good = saved();
  const renamed = (id: string): unknown => {
    const text = JSON.stringify(good).replaceAll('"s2"', JSON.stringify(id));
    return JSON.parse(text);
  };
  expect(readSavedRoom(renamed('s2'))).toEqual(good);
  for (const id of ['p2', 'S2', 's02', 's0', 's-2', 's2 ', 'constructor', '__proto__', 's99999999999']) expect(readSavedRoom(renamed(id)), id).toBeNull();
});

test('the caller who walked out is still named by a seat this server handed out', () => {
  const table = atPlace1(4);
  act(table.room, table.peers[0], { type: 'leave' });
  const good = onDisk(table.room);
  expect(good.state.round).toMatchObject({ callerId: 's1', void: true });
  expect(good.state.players.map((p) => p.id)).toEqual(['s2', 's3', 's4']);
  expect(readSavedRoom(good)).toEqual(good);
  const called = (id: string): unknown => ({ ...good, state: { ...good.state, round: { ...good.state.round, callerId: id } } });
  for (const id of ['p1', 's0', 's9', 'constructor', '__proto__']) expect(readSavedRoom(called(id)), id).toBeNull();
});

test('a saved room accepts seats sharing a token only when they share a device', () => {
  const table = lobby(1);
  act(table.room, table.peers[0], { type: 'addPlayer', name: 'TON' });
  act(table.room, table.peers[0], { type: 'addPlayer', name: 'FAH' });
  const remote = peer();
  table.room.join(remote, { name: 'BOSS' });
  const good = onDisk(table.room);
  expect(good.seats.s1).toBe(good.seats.s2);
  expect(good.seats.s1).toBe(good.seats.s3);
  expect(good.seats.s4).not.toBe(good.seats.s1);
  expect(readSavedRoom(good)).toEqual(good);

  // Forging s4 to use s1's token hash without sharing s1's device (or vice versa) is rejected.
  expect(readSavedRoom({ ...good, seats: { ...good.seats, s4: good.seats.s1 } })).toBeNull();
  const splitToken = { ...good, seats: { ...good.seats, s2: good.seats.s4 } };
  expect(readSavedRoom(splitToken)).toBeNull();
});
