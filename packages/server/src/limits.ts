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
