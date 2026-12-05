import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';
import { PROTOCOL, isArt, readClientMessage, readServerMessage } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';
import { readJSON, writeJSON } from '../prefs';

/**
 * What this device remembers for playing with others: how its player looks, and the seat it holds
 * in each room it has sat in. Both live in the browser's storage and are read with suspicion:
 * whatever could not have come down the line is left out.
 */

/** How this device's player looks, taken along into every room. */
export interface MyLook {
  name: string;
  shape: Shape;
  art: string | null;
}

export const ME_KEY = 'pp.me.v1';
export const SEATS_KEY = 'pp.seats.v1';

/** A seat is forgotten when nobody came back to it for this long. */
const KEEP_MS = 24 * 3_600_000;
/** A room is offered again from the first screen for as long as the server keeps an empty room. */
const RECENT_MS = 30 * 60_000;
const MAX_ROOMS = 8;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** A stored look is sound when a hello could carry it, and its drawing can be seen on the board. */
function readLook(raw: Record<string, unknown> | null): MyLook | null {
  if (raw === null) return null;
  const hello = readClientMessage({ t: 'create', v: PROTOCOL, name: raw.name, shape: raw.shape, art: raw.art });
  if (hello?.t !== 'create' || hello.shape === undefined) return null;
  const art = hello.art;
  if (art !== null && !isArt(art)) return null;
  return { name: hello.name, shape: hello.shape, art };
}

export const me: Signal<MyLook> = signal(readLook(readJSON(ME_KEY, isRecord)) ?? { name: '', shape: 'orb', art: null });

export function setMe(patch: Partial<MyLook>): void {
  me.value = { ...me.value, ...patch };
  writeJSON(ME_KEY, me.value);
}

/** A seat, and when this device last used it. */
interface Kept {
  token: string;
  you: string;
  at: number;
}

/** A stored seat is sound when the server could have handed it out for exactly this room. */
function readKept(room: string, raw: unknown): Kept | null {
  if (!isRecord(raw) || typeof raw.at !== 'number' || !Number.isFinite(raw.at)) return null;
  const joined = readServerMessage({ t: 'joined', room, you: raw.you, token: raw.token });
  return joined?.t === 'joined' && joined.room === room ? { token: joined.token, you: joined.you, at: raw.at } : null;
}

/** Every seat still worth keeping, by room. */
function readSeats(): Map<string, Kept> {
  const seats = new Map<string, Kept>();
  const oldest = Date.now() - KEEP_MS;
  for (const [room, raw] of Object.entries(readJSON(SEATS_KEY, isRecord) ?? {})) {
    const kept = readKept(room, raw);
    if (kept !== null && kept.at >= oldest) seats.set(room, kept);
  }
  return seats;
}

const writeSeats = (seats: Map<string, Kept>): void => writeJSON(SEATS_KEY, Object.fromEntries(seats));

/** The seat this device holds in `room`, if it has one. */
export function seatFor(room: string): { token: string; you: string } | null {
  const kept = readSeats().get(room);
  return kept ? { token: kept.token, you: kept.you } : null;
}

/** Remember the seat, and that it was in use just now. Eight rooms are kept: the ones used longest ago make way. */
export function keepSeat(room: string, seat: { token: string; you: string }): void {
  const kept = readKept(room, { ...seat, at: Date.now() });
  if (kept === null) return;
  const seats = readSeats();
  seats.set(room, kept);
  const byAge = [...seats].sort(([, a], [, b]) => a.at - b.at);
  for (const [old] of byAge.slice(0, Math.max(0, byAge.length - MAX_ROOMS))) seats.delete(old);
  writeSeats(seats);
}

export function dropSeat(room: string): void {
  const seats = readSeats();
  if (seats.delete(room)) writeSeats(seats);
}

/** The room to offer going back to: the one whose seat was used last, if that was within half an hour. */
export function lastRoom(): string | null {
  let last: [string, Kept] | null = null;
  for (const entry of readSeats()) if (last === null || entry[1].at > last[1].at) last = entry;
  return last !== null && Date.now() - last[1].at <= RECENT_MS ? last[0] : null;
}
