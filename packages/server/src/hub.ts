import { randomBytes } from 'node:crypto';
import { MAX_MESSAGE_BYTES, PROTOCOL, readClientMessage } from '@pocket-palette/core';
import type { Closed, Hello, ServerFault, ServerMessage } from '@pocket-palette/core';
import { roomCode } from './ids.ts';
import { CREATE_WINDOW_MS, Counter, MESSAGE_WINDOW_MS, MISS_WINDOW_MS } from './limits.ts';
import type { Limits } from './limits.ts';
import { Room } from './room.ts';
import type { Clock, Peer, SavedRoom } from './room.ts';
import type { SnapshotStore } from './snapshots.ts';

export interface HubConfig {
  /** How long a seat waits for its player after the connection is lost. */
  graceMs: number;
  /** How long a room nobody is connected to is kept. */
  expireMs: number;
  /** How long after a change a room is written down; changes in between share that one write. */
  saveDelayMs: number;
}

export const DEFAULT_HUB_CONFIG: HubConfig = { graceMs: 30_000, expireMs: 1_800_000, saveDelayMs: 200 };

/** One connection, as the transport drives it. */
export interface Session {
  /** A message arrived, as text. */
  receive(raw: string): void;
  /** The connection is over, whoever ended it. Telling twice does no harm. */
  end(): void;
}

/** How often rooms nobody came back to are cleared away, and old counts forgotten. */
const SWEEP_MS = 60_000;
/** How many times a new room's code is drawn again when it is taken. With a million codes, once is nearly always enough. */
const CODE_DRAWS = 100;

interface Entry {
  room: Room;
  /** Since when nobody has been connected to the room; null while somebody is. */
  emptySince: number | null;
  /** The write that is waiting for its moment. */
  saving: { handle: unknown } | null;
  /** The last write failed. Said once, not with every change. */
  failed: boolean;
}

interface Conn {
  ip: string;
  /** The connection itself. */
  socket: Peer;
  /** The connection as a room knows it: a write that fails is not the room's trouble, and closing it ends the session. */
  peer: Peer;
  entry: Entry | null;
  seated: boolean;
  strikes: number;
  messages: Counter;
  done: boolean;
}

/** What kind of failure this was. Never its message: that may quote what a player sent. */
function kindOf(e: unknown): string {
  if (!(e instanceof Error)) return 'unknown';
  const code = (e as { code?: unknown }).code;
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) return code;
  return /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : 'Error';
}

/** Where in the program it happened: the function and the line, taken from the first frame of the stack. */
function placeOf(e: unknown): string {
  if (!(e instanceof Error) || typeof e.stack !== 'string') return '';
  for (const line of e.stack.split('\n')) {
    const m = /^\s+at (?:(?:async )?([\w$.<>]+) \()?.*?([\w$.-]+\.[cm]?[jt]s):(\d+):\d+\)?$/.exec(line);
    if (m) return ` at ${m[1] ? `${m[1]} ` : ''}${m[2]}:${m[3]}`;
  }
  return '';
}

/**
 * Every room on this server, and every connection to it.
 * The hub reads what a connection says, turns away what it will not take (junk, floods, strangers
 * guessing codes), and hands the rest to the right room. It also writes rooms down and clears away
 * the ones nobody came back to.
 */
export class Hub {
  private readonly clock: Clock;
  private readonly limits: Limits;
  private readonly config: HubConfig;
  private readonly store: SnapshotStore | null;
  private readonly bytes: (n: number) => Uint8Array;
  private readonly log: (line: string) => void;
  private readonly open = new Map<string, Entry>();
  private readonly conns = new Set<Conn>();
  private readonly perIp = new Map<string, number>();
  private readonly creates: Counter;
  private readonly misses: Counter;
  /** Writes and removals that have been asked of the store and are not over yet. */
  private readonly writing = new Set<Promise<void>>();
  private sweeping: { handle: unknown } | null = null;
  private closing = false;

  constructor(o: { clock: Clock; limits: Limits; config: HubConfig; store: SnapshotStore | null; bytes?: (n: number) => Uint8Array; log?: (line: string) => void }) {
    this.clock = o.clock;
    this.limits = o.limits;
    this.config = o.config;
    this.store = o.store;
    this.bytes = o.bytes ?? randomBytes;
    const log = o.log;
    this.log = (line) => {
      try {
        log?.(line);
      } catch {
        // A log that cannot be written must not take a room down with it.
      }
    };
    this.creates = new Counter(o.limits.creates, CREATE_WINDOW_MS, o.clock);
    this.misses = new Counter(o.limits.misses, MISS_WINDOW_MS, o.clock);
    this.sweepLater();
  }

  /** Rooms open now. */
  get rooms(): number {
    return this.open.size;
  }

  /** Reopen the rooms that were written down before the last stop. Returns how many came back. */
  async restore(): Promise<number> {
    if (this.store === null) return 0;
    let found;
    try {
      found = await this.store.loadAll();
    } catch (e) {
      this.log(`saved rooms could not be read (${kindOf(e)})`);
      return 0;
    }
    for (const name of found.damaged) this.log(`skipped a damaged room file: ${name}`);
    let back = 0;
    let leftOut = 0;
    for (const saved of found.rooms) {
      if (this.open.has(saved.code)) continue;
      if (this.open.size >= this.limits.rooms) {
        leftOut += 1;
        continue;
      }
      // Nobody is connected yet: if nobody comes, the room goes the way of any other empty one.
      this.add(saved.code, saved.state.seed, saved).emptySince = this.clock.now();
      back += 1;
    }
    if (leftOut > 0) this.log(`${leftOut} saved room(s) were left out: the room limit is ${this.limits.rooms}`);
    return back;
  }

  /** A new connection from `ip`. Null when that address already has as many as it may. */
  connect(ip: string, socket: Peer): Session | null {
    if (this.closing) return null;
    const open = this.perIp.get(ip) ?? 0;
    if (open >= this.limits.socketsPerIp) return null;
    this.perIp.set(ip, open + 1);
    const c: Conn = {
      ip,
      socket,
      peer: { send: (m) => this.send(c, m), close: (why) => this.finish(c, why) },
      entry: null,
      seated: false,
      strikes: 0,
      messages: new Counter(this.limits.messages, MESSAGE_WINDOW_MS, this.clock),
      done: false,
    };
    this.conns.add(c);
    return { receive: (raw) => this.receive(c, raw), end: () => this.finish(c, null) };
  }

  /** Write down, now, every room that has changed since it was last written; over when the disk has it all. */
  async flush(): Promise<void> {
    for (const entry of this.open.values()) {
      if (entry.saving === null) continue;
      this.unschedule(entry);
      this.write(entry);
    }
    while (this.writing.size > 0) await Promise.all(this.writing);
  }

  /** Stop: every connection is told why, every room is written down as it stands, and no clock is left running. */
  async shutdown(why: Closed): Promise<void> {
    this.closing = true;
    if (this.sweeping !== null) this.clock.clearTimeout(this.sweeping.handle);
    this.sweeping = null;
    for (const entry of this.open.values()) {
      this.unschedule(entry);
      entry.room.dispose(why);
      this.write(entry);
    }
    this.open.clear();
    for (const c of [...this.conns]) this.finish(c, why);
    await this.flush();
  }

  // ── connections ───────────────────────────────────────────────────────────

  private send(c: Conn, m: ServerMessage): void {
    try {
      c.socket.send(m);
    } catch {
      // A connection that cannot be written to will say that it has ended. Until then it only misses out,
      // and the others in its room must not.
    }
  }

  /** The connection is over. `why` is what to tell it when it is the server that ends it. */
  private finish(c: Conn, why: Closed | null): void {
    if (c.done) return;
    c.done = true;
    this.conns.delete(c);
    const open = (this.perIp.get(c.ip) ?? 1) - 1;
    if (open > 0) this.perIp.set(c.ip, open);
    else this.perIp.delete(c.ip);
    if (c.entry !== null) {
      // A seat waits for its player; a room that has let this connection go no longer knows it.
      c.entry.room.drop(c.peer);
      this.touch(c.entry);
    }
    if (why === null) return;
    try {
      c.socket.close(why);
    } catch {
      // It is gone either way.
    }
  }

  private receive(c: Conn, raw: string): void {
    if (c.done) return;
    try {
      this.handle(c, raw);
    } catch (e) {
      // Whatever went wrong in here must not reach the other rooms. Said by kind and place only.
      this.log(`a message could not be handled (${kindOf(e)}${placeOf(e)})`);
      this.fault(c, 'bad-message');
    }
  }

  private handle(c: Conn, raw: string): void {
    if (!c.messages.hit('')) return this.fault(c, 'slow-down');
    if (raw.length > MAX_MESSAGE_BYTES || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) return this.fault(c, 'bad-message');
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return this.fault(c, 'bad-message');
    }
    const m = readClientMessage(data);
    if (m === null) return this.fault(c, 'bad-message');
    if (m.t === 'ping') return this.send(c, { t: 'pong' });
    if (m.t === 'act') {
      // Nothing can be done in a game before saying which one.
      if (c.entry === null) return this.fault(c, 'bad-message');
      return c.entry.room.act(c.peer, m.id, m.a);
    }
    this.hello(c, m);
  }

  /** A refusal that counts against the connection: after so many, it is closed. */
  private fault(c: Conn, code: 'bad-message' | 'slow-down'): void {
    this.send(c, { t: 'error', code });
    c.strikes += 1;
    if (c.strikes >= this.limits.strikes) this.finish(c, 'strikes');
  }

  /** A refusal that is nobody's fault. The connection may try again. */
  private refuse(c: Conn, code: ServerFault): void {
    this.send(c, { t: 'error', code });
  }

  private hello(c: Conn, m: Hello): void {
    if (m.v !== PROTOCOL) {
      // A page from another build: it is told to fetch the current one, and let go.
      this.send(c, { t: 'error', code: 'outdated' });
      return this.finish(c, 'outdated');
    }

    if (c.entry !== null) {
      // Once in a room, a connection stays in it. Only someone looking on may still ask: for a seat at that table.
      if (c.seated || m.t !== 'join' || m.room !== c.entry.room.code) return this.fault(c, 'bad-message');
      c.seated = c.entry.room.join(c.peer, m);
      return;
    }

    if (m.t === 'create') {
      if (this.open.size >= this.limits.rooms || !this.creates.hit(c.ip)) return this.refuse(c, 'busy');
      const entry = this.openRoom();
      if (entry === null) return this.refuse(c, 'busy');
      // A room whose first player could not be seated (the room says why) was never open.
      if (entry.room.create(c.peer, m)) this.bind(c, entry, true);
      else this.open.delete(entry.room.code);
      return;
    }

    // Whoever has guessed wrong too often is not told any more which codes are right.
    if (this.misses.full(c.ip)) return this.refuse(c, 'busy');
    const entry = this.open.get(m.room);
    if (entry === undefined) {
      this.misses.hit(c.ip);
      return this.refuse(c, 'no-room');
    }
    const room = entry.room;
    const taken = m.t === 'join' ? room.join(c.peer, m) : m.t === 'resume' ? room.resume(c.peer, m.token) : room.watch(c.peer);
    if (taken) this.bind(c, entry, m.t !== 'watch');
  }

  private bind(c: Conn, entry: Entry, seated: boolean): void {
    c.entry = entry;
    c.seated = seated;
    this.touch(entry);
  }

  // ── rooms ─────────────────────────────────────────────────────────────────

  /** A new, empty room under a code no open room has. Null when no free code was drawn. */
  private openRoom(): Entry | null {
    for (let draw = 0; draw < CODE_DRAWS; draw++) {
      const code = roomCode(this.bytes);
      if (this.open.has(code)) continue;
      const dice = this.bytes(4);
      return this.add(code, new DataView(dice.buffer, dice.byteOffset, dice.byteLength).getUint32(0));
    }
    return null;
  }

  private add(code: string, seed: number, saved?: SavedRoom): Entry {
    const room = new Room({
      code,
      seed,
      clock: this.clock,
      config: { graceMs: this.config.graceMs, maxWatchers: this.limits.watchers },
      onChange: () => this.changed(entry),
      saved,
    });
    const entry: Entry = { room, emptySince: null, saving: null, failed: false };
    this.open.set(code, entry);
    return entry;
  }

  /** Note whether anybody is connected to the room, and since when nobody is. */
  private touch(entry: Entry): void {
    entry.emptySince = entry.room.peers > 0 ? null : (entry.emptySince ?? this.clock.now());
  }

  /** Something happened in a room. */
  private changed(entry: Entry): void {
    if (this.open.get(entry.room.code) !== entry) return;
    // The last player has left: nobody holds a seat to come back to, so there is nothing to keep.
    if (entry.room.seats === 0) return this.close(entry, 'expired');
    this.touch(entry);
    if (this.store === null || entry.saving !== null) return;
    const handle = this.clock.setTimeout(() => {
      entry.saving = null;
      this.write(entry);
    }, this.config.saveDelayMs);
    entry.saving = { handle };
  }

  private unschedule(entry: Entry): void {
    if (entry.saving === null) return;
    this.clock.clearTimeout(entry.saving.handle);
    entry.saving = null;
  }

  /** Write the room down as it stands. A write that fails costs the room nothing: the next change tries again. */
  private write(entry: Entry): void {
    const store = this.store;
    if (store === null) return;
    const code = entry.room.code;
    this.track(
      () => store.save(entry.room.toJSON()),
      () => void (entry.failed = false),
      (e) => {
        if (entry.failed) return;
        entry.failed = true;
        this.log(`room ${code}: could not be saved (${kindOf(e)})`);
      },
    );
  }

  /** End a room and forget it, file and all. */
  private close(entry: Entry, why: Closed): void {
    const code = entry.room.code;
    this.open.delete(code);
    this.unschedule(entry);
    entry.room.dispose(why);
    const store = this.store;
    if (store === null) return;
    this.track(
      () => store.remove(code),
      () => {},
      (e) => this.log(`room ${code}: its file could not be removed (${kindOf(e)})`),
    );
  }

  /** Ask something of the store and keep hold of it until it is over, so that `flush` can wait for it. */
  private track(ask: () => Promise<void>, done: () => void, failed: (e: unknown) => void): void {
    let asked: Promise<void>;
    try {
      asked = ask();
    } catch (e) {
      asked = Promise.reject(e);
    }
    const work = asked.then(done, failed);
    this.writing.add(work);
    void work.finally(() => this.writing.delete(work));
  }

  private sweepLater(): void {
    const handle = this.clock.setTimeout(() => {
      this.sweeping = null;
      this.sweep();
      if (!this.closing) this.sweepLater();
    }, SWEEP_MS);
    this.sweeping = { handle };
  }

  private sweep(): void {
    this.creates.sweep();
    this.misses.sweep();
    const now = this.clock.now();
    for (const entry of [...this.open.values()]) {
      if (entry.emptySince !== null && now - entry.emptySince >= this.config.expireMs) this.close(entry, 'expired');
    }
  }
}
