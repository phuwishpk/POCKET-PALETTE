import { apply, createGame, toAction, turnOf, viewFor, waiting } from '@pocket-palette/core';
import type { Action, Closed, ErrorCode, GameState, Me, Reaction, ServerFault, ServerMessage, WireAction } from '@pocket-palette/core';
import { newToken, tokenHash } from './ids.ts';

/** Minimum time between two reveal reactions from the same connection. */
const REACT_COOLDOWN_MS = 600;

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
  /** Everyone connected: the seats their device holds, or an empty list while they only watch. */
  private readonly seatOf = new Map<Peer, string[]>();
  /** The one connection holding each seat. A seat is "connected" in the game exactly while it is in here. */
  private readonly sockets = new Map<string, Peer>();
  /** The seats belonging to each device token, by the hash of that token. */
  private readonly byHash = new Map<string, string[]>();
  /** Seats whose connection is lost and whose grace has not run out yet. */
  private readonly grace = new Map<string, unknown>();
  /** The countdown for what the game is waiting for. */
  private wait: { key: string; until: number; handle: unknown } | null = null;
  /** Last time each connection sent an ephemeral reveal reaction. */
  private readonly lastReact = new Map<Peer, number>();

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
    for (const [seat, hash] of Object.entries(o.saved.seats)) {
      const list = this.byHash.get(hash);
      if (list) list.push(seat);
      else this.byHash.set(hash, [seat]);
    }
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

  /** Take a new seat. A watcher may ask too; mid-game seating requires `nextRound: true` and starts next round. */
  join(peer: Peer, me: Me, nextRound = false): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    const seat = `s${this.nextSeat}`;
    const r = apply(this.state, { type: 'join', playerId: seat, device: seat, name: me.name, shape: me.shape, art: me.art, nextRound });
    if (!r.ok) return this.refuse(peer, r.error);
    this.nextSeat += 1;
    const token = newToken();
    this.byHash.set(tokenHash(token), [seat]);
    this.hold([seat], peer);
    peer.send({ t: 'joined', room: this.code, you: seat, token });
    this.commit(r.state);
    return true;
  }

  /** Whether `token` is the token of a seat at this table. */
  holds(token: string): boolean {
    const seats = this.byHash.get(tokenHash(token));
    return seats !== undefined && seats.length > 0;
  }

  /** Come back to a device's seat (or seats) with its token. Any connection still holding them is replaced. */
  resume(peer: Peer, token: string): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    const list = this.byHash.get(tokenHash(token));
    if (list === undefined || list.length === 0) return this.refuse(peer, 'bad-token');
    const seats = [...list];
    const oldPeers = new Set<Peer>();
    for (const seat of seats) {
      const old = this.sockets.get(seat);
      if (old) oldPeers.add(old);
    }
    for (const old of oldPeers) {
      this.seatOf.delete(old);
      for (const seat of seats) if (this.sockets.get(seat) === old) this.sockets.delete(seat);
      old.close('replaced');
    }
    for (const seat of seats) this.stopGrace(seat);
    this.hold(seats, peer);
    peer.send({ t: 'joined', room: this.code, you: seats[0]!, token });
    let next = this.state;
    let changed = false;
    for (const seat of seats) {
      const r = apply(next, { type: 'connect', playerId: seat });
      if (r.ok) {
        next = r.state;
        changed = true;
      }
    }
    // Seats that never went away have nothing new to tell the others.
    if (oldPeers.size === 0 && changed) this.commit(next);
    else this.show(peer);
    return true;
  }

  /** Look on without a seat. */
  watch(peer: Peer): boolean {
    if (this.seated(peer)) return this.refuse(peer, 'already-joined');
    if (!this.seatOf.has(peer)) {
      if (this.watchers >= this.config.maxWatchers) return this.refuse(peer, 'full');
      this.seatOf.set(peer, []);
    }
    peer.send({ t: 'watching', room: this.code });
    this.show(peer);
    return true;
  }

  /** Something a device asks for. `id` goes back with a refusal, so the device knows which press it was. */
  act(peer: Peer, id: number, a: WireAction): void {
    const seats = this.seatOf.get(peer);
    if (seats === undefined || seats.length === 0) {
      peer.send({ t: 'error', code: 'unknown-player', id });
      return;
    }

    if (a.type === 'addPlayer') {
      const device = this.state.players.find((p) => p.id === seats[0])?.device ?? seats[0]!;
      const seat = `s${this.nextSeat}`;
      const r = apply(this.state, toAction(a, seat, device));
      if (!r.ok) {
        peer.send({ t: 'error', code: r.error, id });
        return;
      }
      this.nextSeat += 1;
      for (const [hash, list] of this.byHash) {
        if (list.includes(seats[0]!)) this.byHash.set(hash, [...list, seat]);
      }
      this.seatOf.set(peer, [...seats, seat]);
      this.sockets.set(seat, peer);
      this.commit(r.state);
      return;
    }

    if (a.type === 'leave') {
      if (a.playerId !== undefined) {
        if (!seats.includes(a.playerId)) {
          peer.send({ t: 'error', code: 'unknown-player', id });
          return;
        }
        const r = apply(this.state, { type: 'leave', playerId: a.playerId });
        if (!r.ok) {
          peer.send({ t: 'error', code: r.error, id });
          return;
        }
        this.unseat(a.playerId, 'left');
        this.commit(r.state);
        return;
      }
      let next = this.state;
      for (const seat of [...seats]) {
        const r = apply(next, { type: 'leave', playerId: seat });
        if (r.ok) next = r.state;
        this.unseat(seat, 'left');
      }
      this.commit(next);
      return;
    }

    const actor = this.actorFor(seats, a);
    if (actor === null) {
      peer.send({ t: 'error', code: 'unknown-player', id });
      return;
    }
    const r = apply(this.state, toAction(a, actor));
    if (!r.ok) {
      peer.send({ t: 'error', code: r.error, id });
      return;
    }
    if (a.type === 'kick') this.unseat(a.playerId, 'kicked');
    this.commit(r.state);
  }

  /** Send an ephemeral 8x8 pixel reaction during reveal or game over; never persisted. */
  react(peer: Peer, kind: Reaction, as?: string): void {
    if (this.state.phase !== 'reveal' && this.state.phase !== 'gameover') return;
    const seats = this.seatOf.get(peer);
    if (seats === undefined || seats.length === 0) return;
    const playerId = as === undefined ? seats[0]! : seats.includes(as) ? as : null;
    if (playerId === null) return;
    const now = this.clock.now();
    const prev = this.lastReact.get(peer);
    if (prev !== undefined && now - prev < REACT_COOLDOWN_MS) return;
    this.lastReact.set(peer, now);
    for (const p of this.seatOf.keys()) p.send({ t: 'react', playerId, kind });
  }

  /** A connection has ended. Its seats keep waiting for their device for a while; a watcher is simply gone. */
  drop(peer: Peer): void {
    this.lastReact.delete(peer);
    const seats = this.seatOf.get(peer);
    if (seats === undefined) return;
    this.seatOf.delete(peer);
    if (seats.length === 0) return;
    let next = this.state;
    let changed = false;
    for (const seat of seats) {
      this.sockets.delete(seat);
      this.startGrace(seat);
      const r = apply(next, { type: 'disconnect', playerId: seat });
      if (r.ok) {
        next = r.state;
        changed = true;
      }
    }
    if (changed) this.commit(next);
  }

  toJSON(): SavedRoom {
    const seats: Record<string, string> = {};
    for (const [hash, list] of this.byHash) for (const seat of list) seats[seat] = hash;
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
    this.lastReact.clear();
    for (const peer of everyone) peer.close(why);
  }

  // ── inside ────────────────────────────────────────────────────────────────

  private get watchers(): number {
    let n = 0;
    for (const seats of this.seatOf.values()) if (seats.length === 0) n += 1;
    return n;
  }

  private seated(peer: Peer): boolean {
    const seats = this.seatOf.get(peer);
    return seats !== undefined && seats.length > 0;
  }

  private refuse(peer: Peer, code: ErrorCode | ServerFault): false {
    peer.send({ t: 'error', code });
    return false;
  }

  private hold(seats: string[], peer: Peer): void {
    this.seatOf.set(peer, seats);
    for (const seat of seats) this.sockets.set(seat, peer);
  }

  /** Which seat of `seats` is performing `a`, or null when `a.as` names a seat this connection does not hold. */
  private actorFor(seats: readonly string[], a: Exclude<WireAction, { type: 'addPlayer' } | { type: 'leave' }>): string | null {
    switch (a.type) {
      case 'setSettings':
      case 'start':
      case 'next':
      case 'skip':
      case 'endGame':
      case 'again':
      case 'kick':
      case 'reorderSeat':
      case 'setTeam':
        return this.state.hostId !== null && seats.includes(this.state.hostId) ? this.state.hostId : seats[0]!;
      case 'pickShape':
      case 'setArt':
        if (a.as !== undefined) return seats.includes(a.as) ? a.as : null;
        return seats[0]!;
      case 'pickTarget':
      case 'submitClue':
        if (a.as !== undefined) return seats.includes(a.as) ? a.as : null;
        return this.state.round !== null && seats.includes(this.state.round.callerId) ? this.state.round.callerId : seats[0]!;
      case 'placePeg': {
        if (a.as !== undefined) return seats.includes(a.as) ? a.as : null;
        const turn = turnOf(this.state);
        if (turn !== null && seats.includes(turn)) return turn;
        const round = this.state.round;
        const owed = round ? seats.find((id) => id !== round.callerId && !round.done.includes(id)) : undefined;
        return owed ?? seats[0]!;
      }
      case 'unplace': {
        if (a.as !== undefined) return seats.includes(a.as) ? a.as : null;
        const round = this.state.round;
        return (round ? seats.find((id) => round.done.includes(id)) : undefined) ?? seats[0]!;
      }
    }
  }

  /** A seat is given up for good. Its connection closes only when that device has no seats left at the table. */
  private unseat(seat: string, why: Closed): void {
    this.stopGrace(seat);
    for (const [hash, list] of this.byHash) {
      const rest = list.filter((id) => id !== seat);
      if (rest.length === list.length) continue;
      if (rest.length === 0) this.byHash.delete(hash);
      else this.byHash.set(hash, rest);
    }
    const peer = this.sockets.get(seat);
    if (!peer) return;
    this.sockets.delete(seat);
    const rest = (this.seatOf.get(peer) ?? []).filter((id) => id !== seat);
    if (rest.length > 0) {
      this.seatOf.set(peer, rest);
      return;
    }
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
