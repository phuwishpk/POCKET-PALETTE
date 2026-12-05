import type { SocketLike } from '../src/net/link';

export interface FakeClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** Let time pass; timers that come due fire in order, each at its own moment. */
  advance(ms: number): void;
  /** Timers still waiting to fire. */
  readonly pending: number;
}

export function fakeClock(start = 1_000): FakeClock {
  let now = start;
  let made = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      made += 1;
      timers.set(made, { at: now + Math.max(0, ms), fn });
      return made;
    },
    clearTimeout(handle) {
      timers.delete(handle as number);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let due: number | null = null;
        // Of the timers that are due, the earliest; among equals, the one set first.
        for (const [id, timer] of timers) if (timer.at <= end && (due === null || timer.at < timers.get(due)!.at)) due = id;
        if (due === null) break;
        const timer = timers.get(due)!;
        timers.delete(due);
        now = timer.at;
        timer.fn();
      }
      now = end;
    },
    get pending() {
      return timers.size;
    },
  };
}

/** A socket on which the test plays the server's part. */
export class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  /** Everything the page sent, as the server would read it. */
  readonly sent: unknown[] = [];
  /** The page has hung up. */
  closed = false;
  /** What a page must never do: speak before the line is open, or after hanging up. */
  readonly misuse: string[] = [];
  readonly url: string;
  private opened = false;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    if (!this.opened) this.misuse.push('spoke before the line was open');
    else if (this.closed) this.misuse.push('spoke after hanging up');
    else this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.closed = true;
  }

  // ── the server's side ──────────────────────────────────────────────────────

  /** The connection is made. */
  open(): void {
    this.opened = true;
    this.onopen?.();
  }

  /** The server says something. A string goes down the line as it is. */
  say(message: unknown): void {
    this.raw(typeof message === 'string' ? message : JSON.stringify(message));
  }

  /** A frame exactly as given: bytes, or anything else that is not text. */
  raw(data: unknown): void {
    this.onmessage?.({ data });
  }

  /** The line is lost, or the server hangs up. */
  drop(): void {
    this.onclose?.();
  }
}
