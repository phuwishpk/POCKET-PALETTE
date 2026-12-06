import type { Clock } from './room.ts';

/** How much one server, one address and one connection may ask for. */
export interface Limits {
  /** Rooms open at once. */
  rooms: number;
  /** Connections open at once from one address. */
  socketsPerIp: number;
  /** Rooms one address may open per `CREATE_WINDOW_MS`. */
  creates: number;
  /** Room codes one address may get wrong per `MISS_WINDOW_MS`. */
  misses: number;
  /** Messages one connection may send per `MESSAGE_WINDOW_MS`. */
  messages: number;
  /** Refused messages (junk, floods) after which a connection is closed. */
  strikes: number;
  /** People looking on in one room. */
  watchers: number;
}

export const DEFAULT_LIMITS: Limits = { rooms: 200, socketsPerIp: 20, creates: 6, misses: 30, messages: 60, strikes: 3, watchers: 24 };

/** For the browser tests, which play every part from one address. Junk still gets a connection closed. */
export const NO_LIMITS: Limits = { rooms: Infinity, socketsPerIp: Infinity, creates: Infinity, misses: Infinity, messages: Infinity, strikes: 3, watchers: 24 };

/** The setting of each limit that can be changed where the server runs, with the least and the most it may be. */
const SETTINGS: readonly (readonly [name: string, limit: Exclude<keyof Limits, 'strikes'>, min: number])[] = [
  ['PP_ROOMS', 'rooms', 1],
  ['PP_SOCKETS_PER_IP', 'socketsPerIp', 1],
  ['PP_CREATES', 'creates', 1],
  ['PP_MISSES', 'misses', 1],
  // A page at the table asks every twenty seconds and with every press: under ten it could not be played.
  ['PP_MESSAGES', 'messages', 10],
  ['PP_WATCHERS', 'watchers', 0],
];
const MOST = 1_000_000;

/**
 * The limits a server keeps, from its environment: the usual ones (or none that count per address, with
 * `PP_LIMITS=off`), and over those any that has a setting of its own. Visitors who reach the server through one
 * address (a proxy of someone else's, a school's network) are counted as one: these settings are for that.
 * Throws an error whose message names the setting that makes no sense.
 */
export function limitsFrom(env: Readonly<Record<string, string | undefined>>): Limits {
  const base = env.PP_LIMITS || 'default';
  if (base !== 'default' && base !== 'off') throw new Error(`PP_LIMITS must be one of default, off, not "${base}"`);
  const limits = { ...(base === 'off' ? NO_LIMITS : DEFAULT_LIMITS) };
  for (const [name, limit, min] of SETTINGS) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    if (!/^\d{1,7}$/.test(raw) || Number(raw) < min || Number(raw) > MOST) throw new Error(`${name} must be a whole number from ${min} to ${MOST}, not "${raw}"`);
    limits[limit] = Number(raw);
  }
  return limits;
}

export const CREATE_WINDOW_MS = 600_000;
export const MISS_WINDOW_MS = 600_000;
export const MESSAGE_WINDOW_MS = 10_000;

/**
 * Counts things per key over a sliding window: at most `max` in any `windowMs`.
 * A hit that is refused is not counted, so asking again and again does not keep the door shut.
 */
export class Counter {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly clock: Clock;
  /** The moments of the hits still inside the window, oldest first. */
  private readonly hits = new Map<string, number[]>();

  constructor(max: number, windowMs: number, clock: Clock) {
    this.max = max;
    this.windowMs = windowMs;
    this.clock = clock;
  }

  /** Count one more for `key`. False, and nothing counted, when that would be one too many. */
  hit(key: string): boolean {
    if (this.max === Infinity) return true;
    const times = this.fresh(key);
    if (times.length >= this.max) return false;
    times.push(this.clock.now());
    this.hits.set(key, times);
    return true;
  }

  /** Whether the next hit for `key` would be refused. */
  full(key: string): boolean {
    return this.fresh(key).length >= this.max;
  }

  /** Forget every key that has nothing left to count. */
  sweep(): void {
    for (const key of [...this.hits.keys()]) this.fresh(key);
  }

  /** How many keys are being kept. */
  get size(): number {
    return this.hits.size;
  }

  /** The hits of `key` that still count. A key left with none is dropped. */
  private fresh(key: string): number[] {
    const times = this.hits.get(key);
    if (times === undefined) return [];
    const from = this.clock.now() - this.windowMs;
    let old = 0;
    while (old < times.length && times[old]! <= from) old += 1;
    if (old > 0) times.splice(0, old);
    if (times.length === 0) this.hits.delete(key);
    return times;
  }
}
