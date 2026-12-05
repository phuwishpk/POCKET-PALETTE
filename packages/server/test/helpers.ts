import type { Closed, Player, ServerMessage, Settings, View, WireAction } from '@pocket-palette/core';
import { Room } from '../src/room.ts';
import type { Clock, Peer, RoomConfig, SavedRoom } from '../src/room.ts';

export const NAMES = ['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KAO'];
export const CODE = 'ABCD';
export const config: RoomConfig = { graceMs: 30_000, maxWatchers: 24 };

export interface FakeClock extends Clock {
  /** Let time pass; timers that come due fire in order, each at its own moment. */
  advance(ms: number): void;
  /** Timers still waiting to fire. */
  readonly pending: number;
}

export function fakeClock(start = 1_000_000): FakeClock {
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

export interface TestPeer extends Peer {
  /** Every message, as the device would read it off the wire. */
  sent: ServerMessage[];
  closed: Closed | null;
  /** Messages sent after the connection was closed. There should never be any. */
  late: number;
}

export function peer(): TestPeer {
  const p: TestPeer = {
    sent: [],
    closed: null,
    late: 0,
    send(m) {
      if (p.closed !== null) p.late += 1;
      else p.sent.push(JSON.parse(JSON.stringify(m)) as ServerMessage);
    },
    close(why) {
      p.closed ??= why;
    },
  };
  return p;
}

type ViewMessage = Extract<ServerMessage, { t: 'view' }>;

function lastViewMessage(p: TestPeer): ViewMessage {
  const m = p.sent.findLast((sent) => sent.t === 'view');
  if (m?.t !== 'view') throw new Error('this device was never sent a view');
  return m;
}

/** The game as this device last saw it. */
export const lastView = (p: TestPeer): View => lastViewMessage(p).view;

/** The time on the clock, as this device was last told: milliseconds, or null when nothing is timed. */
export const timeLeft = (p: TestPeer): number | null => lastViewMessage(p).left;

export function player(p: TestPeer, id: string): Player {
  const found = lastView(p).players.find((seat) => seat.id === id);
  if (!found) throw new Error(`nobody sits at ${id}`);
  return found;
}

/** The token this device was given with its seat. */
export function tokenOf(p: TestPeer): string {
  const m = p.sent.findLast((sent) => sent.t === 'joined');
  if (m?.t !== 'joined') throw new Error('this device was never given a seat');
  return m.token;
}

let lastId = 0;

/** Send an action the test expects the room to accept. */
export function act(room: Room, p: TestPeer, a: WireAction): void {
  lastId += 1;
  room.act(p, lastId, a);
  const answer = p.sent.at(-1);
  if (answer?.t === 'error' && answer.id === lastId) throw new Error(`${a.type} was refused: ${answer.code}`);
}

export interface Table {
  room: Room;
  /** One device per seat, in seating order: peers[0] sits at s1 and is the host. */
  peers: TestPeer[];
  tokens: string[];
  clock: FakeClock;
  /** How many times the room has reported a change so far. */
  changes: () => number;
}

/** A room of `n` seats, still in the lobby. */
export function lobby(n: number, settings?: Partial<Settings>, roomConfig: RoomConfig = config): Table {
  const clock = fakeClock();
  let changes = 0;
  const room = new Room({ code: CODE, seed: 1, clock, config: roomConfig, onChange: () => void (changes += 1) });
  const peers: TestPeer[] = [];
  for (let i = 0; i < n; i++) {
    const p = peer();
    const seated = i === 0 ? room.create(p, { name: NAMES[i] }) : room.join(p, { name: NAMES[i] });
    if (!seated) throw new Error(`seat ${i + 1} was refused: ${JSON.stringify(p.sent.at(-1))}`);
    peers.push(p);
  }
  if (settings) act(room, peers[0], { type: 'setSettings', settings });
  return { room, peers, tokens: peers.map(tokenOf), clock, changes: () => changes };
}

/** A started game: s1 is the caller and has three colours to choose from. */
export function seated(n: number, settings?: Partial<Settings>, roomConfig?: RoomConfig): Table {
  const table = lobby(n, settings, roomConfig);
  act(table.room, table.peers[0], { type: 'start' });
  return table;
}

/** The first clue is out: s2 is the first to place (or everyone is, when placing together). */
export function atPlace1(n: number, settings?: Partial<Settings>, roomConfig?: RoomConfig): Table {
  const table = seated(n, settings, roomConfig);
  act(table.room, table.peers[0], { type: 'pickTarget', index: 0 });
  act(table.room, table.peers[0], { type: 'submitClue', text: 'sea' });
  return table;
}

/** What the server would find on its disk after writing this room down. */
export const onDisk = (room: Room): SavedRoom => JSON.parse(JSON.stringify(room.toJSON())) as SavedRoom;
