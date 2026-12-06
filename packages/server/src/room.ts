import { apply, createGame, toAction, viewFor, waiting } from '@pocket-palette/core';
import type { Action, Closed, ErrorCode, GameState, Me, ServerFault, ServerMessage, WireAction } from '@pocket-palette/core';
import { newToken, tokenHash } from './ids.ts';

/** Time as the room sees it. The real one is the process clock; tests bring their own. */
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** One connection, as far as a room needs to know it. */
export interface Peer {
  send(m: ServerMessage): void;
  /** Tell the device why, then end the connection. The room never speaks to a peer after this. */
  close(why: Closed): void;
}

export interface RoomConfig {
  /** How long a seat waits for its player after the connection is lost, before the game moves on. */
  graceMs: number;
  maxWatchers: number;
}

/** A room as it is written to disk. `seats` maps a player id to the hash of that seat's token. */
export interface SavedRoom {
  v: 1;
  code: string;
  state: GameState;
  seats: Record<string, string>;
  nextSeat: number;
}

/**
 * One room: who sits where, who is watching, and the clocks.
 * The rules live in the core; the room decides who is asking (always from the connection,
 * never from what the connection says), keeps the time, and sends everyone the game as
 * that person is allowed to see it.
 */
export class Room {
  readonly code: string;
  private readonly clock: Clock;
  private readonly config: RoomConfig;
  private readonly onChange: () => void;
  private state: GameState;
  private nextSeat = 1;
  /** Everyone connected: their seat, or null while they only watch. */
  private readonly seatOf = new Map<Peer, string | null>();
  /** The one connection holding each seat. A seat is "connected" in the game exactly while it is in here. */
  private readonly sockets = new Map<string, Peer>();
  /** Seat by the hash of its token. */
  private readonly byHash = new Map<string, string>();
  /** Seats whose connection is lost and whose grace has not run out yet. */
  private readonly grace = new Map<string, unknown>();
  /** The countdown for what the game is waiting for. */
  private wait: { key: string; until: number; handle: unknown } | null = null;

  /** `saved` must already have been checked (see `readSavedRoom`): the room takes it as it is. */
  constructor(o: { code: string; seed: number; clock: Clock; config: RoomConfig; onChange: () => void; saved?: SavedRoom }) {
    this.code = o.code;
    this.clock = o.clock;
    this.config = o.config;
    this.onChange = o.onChange;
    if (!o.saved) {
      this.state = createGame({ mode: 'online', seed: o.seed });
      return;
    }
    this.state = o.saved.state;
    this.nextSeat = o.saved.nextSeat;
    for (const [seat, hash] of Object.entries(o.saved.seats)) this.byHash.set(hash, seat);
    // Nobody is connected to a room that has just been read back: every seat waits for its player.
    for (const p of o.saved.state.players) {
      if (p.connected) this.quietly({ type: 'disconnect', playerId: p.id });
      if (!p.away) this.startGrace(p.id);
    }
    this.syncWait();
  }

  /** Connections in the room: seats and watchers. */
  get peers(): number {
    return this.seatOf.size;
  }

  /** Players at the table, connected or not. */
  get seats(): number {
    return this.state.players.length;
  }

  /** The first seat of a new room; whoever takes it is the host. */
  create(peer: Peer, me: Me): boolean {
    return this.join(peer, me);
  }

  /** Take a new seat. A watcher may ask too; it is given only while the room is in its lobby. */
  join(peer: Peer, me: Me): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    const seat = `s${this.nextSeat}`;
    const r = apply(this.state, { type: 'join', playerId: seat, name: me.name, shape: me.shape, art: me.art });
    if (!r.ok) return this.refuse(peer, r.error);
    this.nextSeat += 1;
    const token = newToken();
    this.byHash.set(tokenHash(token), seat);
    this.hold(seat, peer);
    peer.send({ t: 'joined', room: this.code, you: seat, token });
    this.commit(r.state);
    return true;
  }

  /** Whether `token` is the token of a seat at this table. */
  holds(token: string): boolean {
    return this.byHash.has(tokenHash(token));
  }

  /** Come back to a seat with its token. A connection still holding that seat is replaced by this one. */
  resume(peer: Peer, token: string): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    const seat = this.byHash.get(tokenHash(token));
    if (seat === undefined) return this.refuse(peer, 'bad-token');
    const old = this.sockets.get(seat);
    if (old) {
      this.seatOf.delete(old);
      old.close('replaced');
    }
    this.stopGrace(seat);
    this.hold(seat, peer);
    peer.send({ t: 'joined', room: this.code, you: seat, token });
    const r = apply(this.state, { type: 'connect', playerId: seat });
    // A seat that never went away has nothing new to tell the others.
    if (!old && r.ok) this.commit(r.state);
    else this.show(peer);
    return true;
  }

  /** Look on without a seat. */
  watch(peer: Peer): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    if (!this.seatOf.has(peer)) {
      if (this.watchers >= this.config.maxWatchers) return this.refuse(peer, 'full');
      this.seatOf.set(peer, null);
    }
    peer.send({ t: 'watching', room: this.code });
    this.show(peer);
    return true;
  }

  /** Something a device asks for. `id` goes back with a refusal, so the device knows which press it was. */
  act(peer: Peer, id: number, a: WireAction): void {
    const seat = this.seatOf.get(peer);
    if (seat === undefined || seat === null) {
      peer.send({ t: 'error', code: 'unknown-player', id });
      return;
    }
    const r = apply(this.state, toAction(a, seat));
    if (!r.ok) {
      peer.send({ t: 'error', code: r.error, id });
      return;
    }
    if (a.type === 'leave') this.unseat(seat, 'left');
    if (a.type === 'kick') this.unseat(a.playerId, 'kicked');
    this.commit(r.state);
  }

  /** A connection has ended. A seat keeps waiting for its player for a while; a watcher is simply gone. */
  drop(peer: Peer): void {
    const seat = this.seatOf.get(peer);
    if (seat === undefined) return;
    this.seatOf.delete(peer);
    if (seat === null) return;
    this.sockets.delete(seat);
    this.startGrace(seat);
    this.change({ type: 'disconnect', playerId: seat });
  }

  toJSON(): SavedRoom {
    const seats: Record<string, string> = {};
    for (const [hash, seat] of this.byHash) seats[seat] = hash;
    return { v: 1, code: this.code, state: this.state, seats, nextSeat: this.nextSeat };
  }

  /** End the room: every clock stops and every connection is told why. */
  dispose(why: Closed): void {
    if (this.wait) this.clock.clearTimeout(this.wait.handle);
    this.wait = null;
    for (const handle of this.grace.values()) this.clock.clearTimeout(handle);
    this.grace.clear();
    const everyone = [...this.seatOf.keys()];
    this.seatOf.clear();
    this.sockets.clear();
    for (const peer of everyone) peer.close(why);
  }

  // ── inside ────────────────────────────────────────────────────────────────

  private get watchers(): number {
    let n = 0;
    for (const seat of this.seatOf.values()) if (seat === null) n += 1;
    return n;
  }

  private seated(peer: Peer): boolean {
    const seat = this.seatOf.get(peer);
    return seat !== undefined && seat !== null;
  }

  private refuse(peer: Peer, code: ErrorCode | ServerFault): false {
    peer.send({ t: 'error', code });
    return false;
  }

  private hold(seat: string, peer: Peer): void {
    this.seatOf.set(peer, seat);
    this.sockets.set(seat, peer);
  }

  /** A seat is given up for good: its token dies with it, and its device is told and let go. */
  private unseat(seat: string, why: Closed): void {
    this.stopGrace(seat);
    for (const [hash, owner] of this.byHash) if (owner === seat) this.byHash.delete(hash);
    const peer = this.sockets.get(seat);
    if (!peer) return;
    this.sockets.delete(seat);
    this.seatOf.delete(peer);
    peer.close(why);
  }

  private startGrace(seat: string): void {
    this.stopGrace(seat);
    const handle = this.clock.setTimeout(() => {
      this.grace.delete(seat);
      this.change({ type: 'away', playerId: seat });
    }, this.config.graceMs);
    this.grace.set(seat, handle);
  }

  private stopGrace(seat: string): void {
    const handle = this.grace.get(seat);
    if (handle === undefined) return;
    this.clock.clearTimeout(handle);
    this.grace.delete(seat);
  }

  /** Something the room itself says happened (a connection lost, time run out). */
  private change(a: Action): void {
    const r = apply(this.state, a);
    if (r.ok) this.commit(r.state);
  }

  /** The same, before anyone is listening. */
  private quietly(a: Action): void {
    const r = apply(this.state, a);
    if (r.ok) this.state = r.state;
  }

  private commit(state: GameState): void {
    this.state = state;
    this.syncWait();
    this.onChange();
    for (const peer of this.seatOf.keys()) this.show(peer);
  }

  /** The game as this one connection may see it, and the time on the clock. */
  private show(peer: Peer): void {
    const left = this.wait ? Math.max(0, this.wait.until - this.clock.now()) : null;
    peer.send({ t: 'view', view: viewFor(this.state, this.seatOf.get(peer) ?? null), left });
  }

  /**
   * Keep exactly one countdown running: the one for what the game is waiting for now.
   * A wait that is still the same keeps its clock; anything else starts a new one with the whole time.
   */
  private syncWait(): void {
    const w = waiting(this.state);
    const key = w !== null && w.seconds !== null ? w.key : null;
    if (key === (this.wait?.key ?? null)) return;
    if (this.wait) this.clock.clearTimeout(this.wait.handle);
    this.wait = null;
    if (w === null || w.seconds === null || key === null) return;
    const ms = w.seconds * 1000;
    const handle = this.clock.setTimeout(() => {
      this.wait = null;
      this.change({ type: 'timeout', key });
    }, ms);
    this.wait = { key, until: this.clock.now() + ms, handle };
  }
}
