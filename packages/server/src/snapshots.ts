import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readGameState, readRoomCode } from '@pocket-palette/core';
import type { SavedRoom } from './room.ts';

/** What was found on disk: the rooms that are sound, and the names of the files that are not. */
export interface Loaded {
  rooms: SavedRoom[];
  damaged: string[];
}

/** Where rooms are written down, so that a restart does not end the games in progress. */
export interface SnapshotStore {
  save(room: SavedRoom): Promise<void>;
  remove(code: string): Promise<void>;
  loadAll(): Promise<Loaded>;
}

/** A room is a few kilobytes. Anything much larger in the folder is not one. */
const MAX_FILE_BYTES = 64 * 1024;
/** Seats are numbered as they are handed out; this many will never be. */
const MAX_NEXT_SEAT = 1_000_000_000;
const SEAT = /^s[1-9][0-9]{0,8}$/;
const HASH = /^[0-9a-f]{64}$/;
/** A file that was being written when the server stopped. */
const HALF_WRITTEN = /^[A-Z2-9]{4}\.json\.[A-Za-z0-9-]+\.tmp$/;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCode = (x: unknown): x is string => typeof x === 'string' && readRoomCode(x) === x;

/**
 * A room as it was written down, rebuilt part by part, or null when it could not be reopened as it is.
 * A file on disk is no more trusted than a message from a stranger: it may be cut short, edited or from another build.
 */
export function readSavedRoom(raw: unknown): SavedRoom | null {
  if (!isRecord(raw) || raw.v !== 1 || !isCode(raw.code) || !isRecord(raw.seats)) return null;
  const nextSeat = raw.nextSeat;
  if (typeof nextSeat !== 'number' || !Number.isInteger(nextSeat) || nextSeat < 1 || nextSeat > MAX_NEXT_SEAT) return null;
  const state = readGameState(raw.state, 'online');
  if (state === null) return null;

  /** Only seats this server has handed out: s1, s2, s3… and never one it has yet to give. */
  const handedOut = (id: string): boolean => SEAT.test(id) && Number(id.slice(1)) < nextSeat;

  const seats: Record<string, string> = {};
  const deviceOfHash = new Map<string, string>();
  const hashOfDevice = new Map<string, string>();
  for (const { id, device } of state.players) {
    const hash = Object.hasOwn(raw.seats, id) ? raw.seats[id] : undefined;
    // Without the hash of their token a player could never come back; seats share a token iff they share a device.
    if (!handedOut(id) || device === null || !handedOut(device) || typeof hash !== 'string' || !HASH.test(hash)) return null;
    const knownDevice = deviceOfHash.get(hash);
    const knownHash = hashOfDevice.get(device);
    if ((knownDevice !== undefined && knownDevice !== device) || (knownHash !== undefined && knownHash !== hash)) return null;
    deviceOfHash.set(hash, device);
    hashOfDevice.set(device, hash);
    seats[id] = hash;
  }
  if (Object.keys(raw.seats).length !== state.players.length) return null;
  // A caller who walked out is still named by the round they called.
  if (state.round && !handedOut(state.round.callerId)) return null;

  return { v: 1, code: raw.code, state, seats, nextSeat };
}

/**
 * Rooms as files: `<dir>/<CODE>.json`, readable by the server's own user only.
 * A file is written under another name first and then renamed, so what is on disk is always a whole room;
 * and what happens to one room happens in the order it was asked for.
 */
export function fileStore(dir: string): SnapshotStore {
  const last = new Map<string, Promise<void>>();
  let written = 0;

  /** Run `job` once everything asked earlier for this room is over, however that went. */
  function inTurn(code: string, job: () => Promise<void>): Promise<void> {
    const run = (last.get(code) ?? Promise.resolve()).then(job);
    const settled = run.catch(() => {});
    last.set(code, settled);
    void settled.then(() => {
      if (last.get(code) === settled) last.delete(code);
    });
    return run;
  }

  return {
    save(room) {
      const code = room.code;
      if (!isCode(code)) return Promise.reject(new TypeError('not a room code'));
      // Put into words now: the room may have moved on by the time it is this write's turn.
      const text = JSON.stringify(room);
      return inTurn(code, async () => {
        written += 1;
        const tmp = join(dir, `${code}.json.${process.pid}-${written}.tmp`);
        try {
          await mkdir(dir, { recursive: true, mode: 0o700 });
          await writeFile(tmp, text, { mode: 0o600 });
          await rename(tmp, join(dir, `${code}.json`));
        } catch (e) {
          await rm(tmp, { force: true }).catch(() => {});
          throw e;
        }
      });
    },

    remove(code) {
      // A code is never a path: anything else names no file of ours.
      if (!isCode(code)) return Promise.resolve();
      return inTurn(code, () => rm(join(dir, `${code}.json`), { force: true }));
    },

    async loadAll() {
      let names: string[];
      try {
        names = (await readdir(dir)).sort();
      } catch (e) {
        if ((e as { code?: unknown }).code === 'ENOENT') return { rooms: [], damaged: [] };
        throw e;
      }
      const rooms: SavedRoom[] = [];
      const damaged: string[] = [];
      for (const name of names) {
        const path = join(dir, name);
        if (HALF_WRITTEN.test(name)) {
          await rm(path, { force: true }).catch(() => {});
          continue;
        }
        if (!name.endsWith('.json')) continue;
        try {
          const code = name.slice(0, -'.json'.length);
          if (!isCode(code) || (await stat(path)).size > MAX_FILE_BYTES) throw new Error('not a room file');
          const room = readSavedRoom(JSON.parse(await readFile(path, 'utf8')));
          // A file that says it is another room would open that room twice, or under the wrong code.
          if (room === null || room.code !== code) throw new Error('not a room');
          rooms.push(room);
        } catch {
          damaged.push(name);
        }
      }
      return { rooms, damaged };
    },
  };
}
