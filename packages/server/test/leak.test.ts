import { SHAPES, STOCK_ART, cellCount, gridOf, isPaused, nextRandom, pending, readGameState } from '@pocket-palette/core';
import type { Closed, GameState, Phase, ServerMessage, Settings, WireAction } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { Room } from '../src/room.ts';
import type { Peer } from '../src/room.ts';
import { CODE, NAMES, act, atPlace1, config, fakeClock, lobby, peer, seated } from './helpers.ts';
import type { Table, TestPeer } from './helpers.ts';

/** What a room would find on disk after a restart, for a state it wrote down. */
const readBack = (state: GameState): GameState | null => readGameState(JSON.parse(JSON.stringify(state)), 'online');

// ── a few hundred games played by dice ──────────────────────────────────────

interface Dice {
  int(n: number): number;
  pick<T>(xs: readonly T[]): T;
  chance(p: number): boolean;
}

/** The same throws for the same seed, so a game that goes wrong can be played again. */
function dice(seed: number): Dice {
  let s = seed;
  const next = (): number => {
    const r = nextRandom(s);
    s = r.seed;
    return r.value;
  };
  return { int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)], chance: (p) => next() < p };
}

interface Device extends Peer {
  /** The primary seat this device was told it has; null while it only watches. */
  you: string | null;
  /** Every seat this device currently holds, in seating order. */
  seats: string[];
  token: string | null;
  inRoom: boolean;
  closed: Closed | null;
  /** Its connection ended from its own side. */
  gone: boolean;
  late: number;
}

/** Called for every message a room sends: which seats that connection holds, and the state of the game at that moment. */
type Seen = (to: readonly string[], message: ServerMessage, state: GameState) => void;

interface Played {
  reveals: number;
  scored: number;
  gameovers: number;
  pauses: number;
  late: number;
}

const ODD_ACTIONS: readonly WireAction[] = [
  { type: 'pickShape', shape: 'ring' },
  { type: 'pickShape', shape: 'heart' },
  { type: 'setArt', art: null },
  { type: 'setArt', art: 'junk' },
  { type: 'setSettings', settings: { place: 'together', timer: 60 } },
  { type: 'setSettings', settings: { stack: 'forbid', clues: 1 } },
  { type: 'start' },
  { type: 'pickTarget', index: 1 },
  { type: 'pickTarget', index: 3 },
  { type: 'submitClue', text: 'sea' },
  { type: 'submitClue', text: 'deep sea' },
  { type: 'submitClue', text: '' },
  { type: 'submitClue', text: 'one two three' },
  { type: 'placePeg', cell: 0 },
  { type: 'placePeg', cell: 40 },
  { type: 'placePeg', cell: 77 },
  { type: 'placePeg', cell: -1 },
  { type: 'placePeg', cell: 100_000 },
  { type: 'unplace' },
  { type: 'unplace' },
  { type: 'next' },
  { type: 'next' },
  { type: 'skip' },
  { type: 'skip' },
  { type: 'again' },
  { type: 'endGame' },
  { type: 'kick', playerId: 's2' },
  { type: 'kick', playerId: 's9' },
  { type: 'addPlayer', name: 'EXTRA', shape: 'crown' },
  { type: 'placePeg', cell: 12, as: 's2' },
  { type: 'leave', playerId: 's2' },
  { type: 'leave' },
];

/** One game of up to `steps` things happening: right moves, wrong moves, people dropping out and time passing. */
function randomGame(seed: number, seen: Seen, steps = 400): Played {
  const d = dice(seed);
  const clock = fakeClock();
  const devices: Device[] = [];
  const tokens = new Map<string, string>();
  const played: Played = { reveals: 0, scored: 0, gameovers: 0, pauses: 0, late: 0 };
  let acts = 0;
  let names = 0;

  const room = new Room({ code: CODE, seed, clock, config, onChange() {} });
  const state = (): GameState => room.toJSON().state;

  const device = (): Device => {
    const me: Device = {
      you: null,
      seats: [],
      token: null,
      inRoom: false,
      closed: null,
      gone: false,
      late: 0,
      send(m) {
        if (me.closed !== null || me.gone) {
          me.late += 1;
          return;
        }
        if (m.t === 'joined') {
          me.you = m.you;
          me.seats = [m.you];
          me.token = m.token;
          tokens.set(m.you, m.token);
        }
        if (m.t === 'view') {
          me.seats = [...m.view.yours];
          me.you = me.seats[0] ?? null;
          if (me.token !== null) for (const s of me.seats) tokens.set(s, me.token);
        }
        seen(me.seats, m, state());
      },
      close(why) {
        me.closed ??= why;
      },
    };
    devices.push(me);
    return me;
  };
  const live = (): Device[] => devices.filter((x) => x.inRoom && x.closed === null && !x.gone);
  const deviceOf = (seat: string): Device | undefined => live().find((x) => x.seats.includes(seat));
  const send = (from: Device, a: WireAction): void => room.act(from, (acts += 1), a);

  const sitDown = (): void => {
    names += 1;
    const look = { name: names <= NAMES.length ? NAMES[names - 1] : `N${names}`, shape: d.pick(SHAPES) };
    const seatedDevices = live().filter((x) => x.seats.length > 0);
    // In roughly a quarter of rooms, some players share an existing device instead of opening a new one.
    if (state().phase === 'lobby' && seatedDevices.length > 0 && seed % 4 === 0 && d.chance(0.5)) {
      send(d.pick(seatedDevices), { type: 'addPlayer', ...look });
      return;
    }
    const me = device();
    me.inRoom = state().players.length === 0 && names === 1 ? room.create(me, look) : room.join(me, look);
  };
  const comeBack = (seat: string): void => {
    const token = tokens.get(seat);
    if (!token) return;
    const me = device();
    me.inRoom = room.resume(me, token);
    if (me.inRoom !== state().players.some((p) => p.id === seat)) throw new Error(`a token for ${seat} opened the wrong door`);
  };
  /** Have the player at `seat` do something; when their device is gone they return first, or time passes. */
  const sendAs = (seat: string | null, a: WireAction): void => {
    if (seat === null) return;
    const from = deviceOf(seat);
    if (from) send(from, a);
    else if (d.chance(0.5)) comeBack(seat);
    else clock.advance(31_000);
  };

  /** What the game is waiting for, done by whoever it is waiting for. */
  const moveOn = (): void => {
    const s = state();
    if (isPaused(s)) {
      if (s.players.length < 2) sendAs(s.hostId, { type: 'endGame' });
      else if (d.chance(0.7)) comeBack(d.pick(s.players.filter((p) => !p.connected)).id);
      else clock.advance(31_000);
      return;
    }
    const round = s.round;
    switch (s.phase) {
      case 'lobby':
        if (s.players.length < 10 && (s.players.filter((p) => p.connected).length < 2 || d.chance(0.3))) sitDown();
        else sendAs(s.hostId, { type: 'start' });
        break;
      case 'pick':
        sendAs(round!.callerId, { type: 'pickTarget', index: d.int(3) });
        break;
      case 'clue1':
        sendAs(round!.callerId, { type: 'submitClue', text: 'sea' });
        break;
      case 'clue2':
        sendAs(round!.callerId, { type: 'submitClue', text: d.pick(['deep sea', 'sky']) });
        break;
      case 'place1':
      case 'place2': {
        const owed = pending(s);
        if (s.settings.place === 'together' && round!.done.length > 0 && d.chance(0.15)) {
          sendAs(d.pick(round!.done), { type: 'unplace' });
          break;
        }
        const who = s.settings.place === 'turns' ? owed[0] : d.pick(owed);
        const onTarget = round!.target !== null && d.chance(0.3);
        sendAs(who, { type: 'placePeg', cell: onTarget ? round!.target! : d.int(cellCount(gridOf(s.settings.cart))) });
        break;
      }
      case 'reveal':
        sendAs(s.hostId, { type: s.players.length < 2 ? 'endGame' : 'next' });
        break;
      case 'gameover':
        sendAs(s.hostId, { type: 'again' });
        break;
    }
  };

  const settings: Partial<Settings> = {
    cart: d.pick(['S', 'M'] as const),
    clues: d.pick([1, 2] as const),
    place: d.pick(['turns', 'together'] as const),
    stack: d.pick(['allow', 'forbid'] as const),
    timer: d.pick([0, 30, 60] as const),
    caller: d.pick([0, 1, 2] as const),
    goal: d.pick([10, 15, 20]),
  };
  const seats = 3 + d.int(6);
  for (let i = 0; i < seats; i++) sitDown();
  send(devices[0], { type: 'setSettings', settings });
  for (let i = 0; i < 2; i++) {
    const watcher = device();
    watcher.inRoom = room.watch(watcher);
  }

  let before = state();
  for (let step = 0; step < steps && played.gameovers < 2; step++) {
    const roll = d.int(100);
    if (roll < 55) {
      moveOn();
    } else if (roll < 70) {
      // Anyone at all presses anything at all.
      const from = d.chance(0.05) ? device() : d.pick(live());
      if (from) send(from, d.pick(ODD_ACTIONS));
    } else if (roll < 80) {
      clock.advance(d.pick([1_000, 5_000, 29_000, 30_000, 31_000, 61_000, 120_000]));
    } else if (roll < 87) {
      // A connection is lost.
      const lost = d.pick(live());
      if (lost) {
        room.drop(lost);
        lost.gone = true;
      }
    } else if (roll < 94) {
      // Somebody returns; now and then it is a second tab on a seat that never left.
      const players = state().players;
      const out = players.filter((p) => !p.connected);
      if (out.length > 0 && !d.chance(0.2)) comeBack(d.pick(out).id);
      else if (players.length > 0) comeBack(d.pick(players).id);
    } else if (roll < 97) {
      // A stranger arrives: to watch, to ask for a seat, or with a token that opens nothing.
      const stranger = device();
      const how = d.int(3);
      if (how === 0) stranger.inRoom = room.watch(stranger);
      else if (how === 1) stranger.inRoom = room.join(stranger, { name: `X${(names += 1)}` });
      else if (room.resume(stranger, 'x'.repeat(43))) throw new Error('a made-up token opened a seat');
    } else if (roll < 99) {
      const watcher = d.pick(live().filter((x) => x.you === null));
      if (watcher) room.join(watcher, { name: `W${(names += 1)}` });
    } else {
      const s = state();
      const host = s.hostId === null ? undefined : deviceOf(s.hostId);
      const anyone = d.pick(live().filter((x) => x.you !== null));
      if (host && s.players.length > 0 && d.chance(0.5)) send(host, { type: 'kick', playerId: d.pick(s.players).id });
      else if (anyone) send(anyone, { type: 'leave' });
    }

    const now = state();
    if (now !== before) {
      const at = `seed ${seed}, step ${step}`;
      // Whatever the room holds could be written down and read back after a restart.
      const back = readBack(now);
      if (back === null) throw new Error(`${at}: the room is in a state that could not be read back: ${JSON.stringify(now)}`);
      expect(back, at).toEqual(now);
      if (now.phase === 'reveal' && before.phase !== 'reveal') {
        played.reveals += 1;
        if (!now.round!.void) played.scored += 1;
      }
      if (now.phase === 'gameover' && before.phase !== 'gameover') played.gameovers += 1;
      if (isPaused(now) && !isPaused(before)) played.pauses += 1;
      before = now;
    }
    // A seat is "connected" exactly while one device is holding it.
    for (const p of now.players) {
      const holding = live().filter((x) => x.seats.includes(p.id)).length;
      if (holding !== (p.connected ? 1 : 0)) throw new Error(`seed ${seed}, step ${step}: ${p.id} connected=${p.connected} with ${holding} device(s)`);
    }
  }

  played.late = devices.reduce((sum, x) => sum + x.late, 0);
  room.dispose('expired');
  if (clock.pending !== 0) throw new Error(`seed ${seed}: ${clock.pending} timer(s) outlived the room`);
  return played;
}

test('no message ever tells a guesser or a watcher the target before the reveal', () => {
  const leaks: string[] = [];
  const hiddenIn = new Map<Phase, number>();
  const modes = new Set<string>();
  let watched = 0;
  const total: Played = { reveals: 0, scored: 0, gameovers: 0, pauses: 0, late: 0 };

  for (let seed = 1; seed <= 300; seed++) {
    const played = randomGame(seed, (to, message, state) => {
      if (JSON.stringify(message).includes('"seed"')) leaks.push(`seed ${seed}: a message carries the seed`);
      if (message.t !== 'view' || !message.view.round) return;
      const round = message.view.round;
      const open = state.phase === 'reveal' || state.phase === 'gameover';
      const holdsCaller = state.round !== null && to.includes(state.round.callerId);
      if (!open && !holdsCaller) {
        if (round.target !== null) leaks.push(`seed ${seed}: [${to.join(',') || 'watcher'}] was sent the target in ${state.phase}`);
        if (round.options !== null) leaks.push(`seed ${seed}: [${to.join(',') || 'watcher'}] was sent the options in ${state.phase}`);
        if (state.round?.target != null) {
          hiddenIn.set(state.phase, (hiddenIn.get(state.phase) ?? 0) + 1);
          modes.add(state.settings.place);
          if (to.length === 0) watched += 1;
        }
      }
      // Placing together: nobody is shown where the others have placed until everyone has.
      const placing = state.phase === 'place1' ? 1 : state.phase === 'place2' ? 2 : null;
      if (state.settings.place === 'together' && placing !== null) {
        for (const peg of round.pegs) {
          if (peg.n === placing && !(to.length === 1 && to[0] === peg.playerId)) leaks.push(`seed ${seed}: [${to.join(',') || 'watcher'}] was shown a peg still being placed`);
        }
      }
    });
    for (const key of Object.keys(total) as (keyof Played)[]) total[key] += played[key];
  }

  expect(leaks.slice(0, 5)).toEqual([]);
  // The games above really did keep a secret, in every phase that has one and both ways of placing…
  for (const phase of ['clue1', 'place1', 'clue2', 'place2'] as const) expect(hiddenIn.get(phase) ?? 0, phase).toBeGreaterThan(1000);
  expect([...modes].sort()).toEqual(['together', 'turns']);
  expect(watched).toBeGreaterThan(1000);
  // …and they went somewhere: rounds were scored, games were won, rooms stopped and started again.
  expect(total.scored).toBeGreaterThan(300);
  expect(total.reveals).toBeGreaterThan(total.scored);
  expect(total.gameovers).toBeGreaterThan(50);
  expect(total.pauses).toBeGreaterThan(50);
  // Nothing was sent down a connection that had already ended.
  expect(total.late).toBe(0);
  // Three hundred whole games take about five seconds here, and longer on a machine that is also in use.
}, 30_000);

// ── every button, pressed by everyone, at every moment ──────────────────────

/** A head nobody else has: the orb with one dot moved. */
const MY_ART = `1${STOCK_ART.orb.slice(1)}`;

const EVERY_ACTION: readonly WireAction[] = [
  ...SHAPES.map((shape): WireAction => ({ type: 'pickShape', shape })),
  { type: 'setArt', art: null },
  { type: 'setArt', art: '' },
  { type: 'setArt', art: 'x'.repeat(64) },
  { type: 'setArt', art: STOCK_ART.cube },
  { type: 'setArt', art: MY_ART },
  { type: 'setSettings', settings: {} },
  { type: 'setSettings', settings: { place: 'together', stack: 'forbid', timer: 0, goal: 10 } },
  { type: 'setSettings', settings: { goal: 1e308, bull: -5, cart: 'XL', clues: '2', timer: null, extra: [1, 2] } as never },
  { type: 'setSettings', settings: JSON.parse('{"__proto__":{"goal":10},"constructor":1}') as never },
  { type: 'start' },
  ...[0, 1, 2, 3, -1, Number.MAX_SAFE_INTEGER].map((index): WireAction => ({ type: 'pickTarget', index })),
  ...['sea', 'deep sea', '', '   ', 'one two three', 'x'.repeat(256), '\u0000​', 'ทะเล'].map((text): WireAction => ({ type: 'submitClue', text })),
  ...[0, 5, 287, 288, -1, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER].map((cell): WireAction => ({ type: 'placePeg', cell })),
  { type: 'unplace' },
  { type: 'next' },
  { type: 'skip' },
  { type: 'endGame' },
  { type: 'again' },
  ...['s1', 's2', 's3', 's4', 's9', '__proto__', 'constructor', 'toString'].map((playerId): WireAction => ({ type: 'kick', playerId })),
  { type: 'addPlayer', name: 'EXTRA', shape: 'heart', art: null },
  { type: 'placePeg', cell: 5, as: 's2' },
  { type: 'leave', playerId: 's2' },
  { type: 'leave' },
];

/** Every guesser places `cell + their seat number`, in seating order. */
function allPlace(table: Table, cell: number): void {
  table.peers.slice(1).forEach((p, i) => act(table.room, p, { type: 'placePeg', cell: cell + i }));
}

const MOMENTS: Record<string, () => Table> = {
  lobby: () => lobby(4),
  pick: () => seated(4),
  clue1: () => {
    const table = seated(4);
    act(table.room, table.peers[0], { type: 'pickTarget', index: 0 });
    return table;
  },
  place1: () => atPlace1(4),
  'place1, together, one peg down': () => {
    const table = atPlace1(4, { place: 'together' });
    act(table.room, table.peers[1], { type: 'placePeg', cell: 5 });
    return table;
  },
  clue2: () => {
    const table = atPlace1(4);
    allPlace(table, 10);
    return table;
  },
  place2: () => {
    const table = MOMENTS.clue2();
    act(table.room, table.peers[0], { type: 'submitClue', text: 'deep sea' });
    return table;
  },
  reveal: () => {
    const table = MOMENTS.place2();
    allPlace(table, 40);
    return table;
  },
  gameover: () => {
    const table = MOMENTS.reveal();
    act(table.room, table.peers[0], { type: 'endGame' });
    return table;
  },
  'paused for lack of players': () => {
    const table = atPlace1(3);
    table.room.drop(table.peers[1]);
    table.room.drop(table.peers[2]);
    return table;
  },
  'reveal after the caller walked out': () => {
    const table = atPlace1(4);
    act(table.room, table.peers[0], { type: 'leave' });
    return table;
  },
};

test('the moments below are the ones they say they are', () => {
  const phaseAt = (name: string): string => MOMENTS[name]().room.toJSON().state.phase;
  for (const phase of ['lobby', 'pick', 'clue1', 'place1', 'clue2', 'place2', 'reveal', 'gameover']) expect(phaseAt(phase)).toBe(phase);
  expect(isPaused(MOMENTS['paused for lack of players']().room.toJSON().state)).toBe(true);
  expect(MOMENTS['reveal after the caller walked out']().room.toJSON().state).toMatchObject({ phase: 'reveal', round: { callerId: 's1', void: true } });
});

test('nothing a peer sends can throw, and whatever it does leaves a room that could be saved', () => {
  const WHO = ['the host', 'a guesser', 'another guesser', 'a watcher', 'a stranger'] as const;
  for (const [moment, build] of Object.entries(MOMENTS)) {
    for (const who of WHO) {
      for (const action of EVERY_ACTION) {
        const table = build();
        const outsider: TestPeer = peer();
        if (who === 'a watcher') table.room.watch(outsider);
        // Whoever is left at the table: one of the moments has already lost its first seat.
        const inside = table.peers.filter((p) => p.closed === null);
        const from = who === 'the host' ? inside[0] : who === 'a guesser' ? inside[1] : who === 'another guesser' ? inside[2] : outsider;
        const before = table.room.toJSON().state;
        const what = `${moment}: ${who} sends ${JSON.stringify(action)}`;

        expect(() => table.room.act(from, 1, action), what).not.toThrow();

        const after = table.room.toJSON().state;
        expect(readBack(after), what).toEqual(after);
        if (who === 'a watcher' || who === 'a stranger') {
          expect(after, what).toBe(before);
          expect(outsider.sent.at(-1), what).toEqual({ t: 'error', code: 'unknown-player', id: 1 });
        }
      }
    }
  }
});
