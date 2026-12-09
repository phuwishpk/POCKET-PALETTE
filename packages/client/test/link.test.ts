import { PROTOCOL, apply, createGame, viewFor } from '@pocket-palette/core';
import type { Me, View } from '@pocket-palette/core';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, closeRoom, configureLink, link, openRoom, reactions, sendReaction, sit, wake } from '../src/net/link';
import type { LinkState } from '../src/net/link';
import { keepSeat, lastRoom, seatFor } from '../src/net/seat';
import { FakeSocket, fakeClock } from './fakes';
import type { FakeClock } from './fakes';

const ROOM = 'K7Q2';
const ADDRESS = 'ws://game.test/ws';
/** A token as the server makes them: 43 characters. */
const TOKEN = 'k'.repeat(43);
const TON: Me = { name: 'TON', shape: 'cube', art: null };
const OFF: LinkState = { phase: 'off', room: null, you: null, watching: false, view: null, deadline: null, fault: null, refusal: null, ended: null };
const MINUTE = 60_000;

let clock: FakeClock;
let sockets: FakeSocket[];
let reloads: number;

/** A link that talks to the test instead of a server, on the test's own clock. */
function configure(to: typeof configureLink = configureLink, url: string | null = ADDRESS): void {
  clock = fakeClock(1_000);
  sockets = [];
  reloads = 0;
  to({
    socket: (address) => {
      const made = new FakeSocket(address);
      sockets.push(made);
      return made;
    },
    ...(url === null ? {} : { url }),
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    reload: () => void (reloads += 1),
  });
}

beforeEach(() => {
  configure();
  // Every test starts with no line at all, whatever the one before left behind.
  expect(link.value).toEqual(OFF);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // Whatever a test did: the page never spoke into a line that was not open.
  for (const s of sockets) expect(s.misuse).toEqual([]);
});

/** The line made last. */
function line(): FakeSocket {
  const s = sockets.at(-1);
  if (!s) throw new Error('no connection was made');
  return s;
}

/** A table of three in its lobby, as the server shows it to someone looking on. */
function aView(): View {
  let state = createGame({ mode: 'online', seed: 1 });
  ['MALI', 'TON', 'FAH'].forEach((name, i) => {
    const r = apply(state, { type: 'join', playerId: `s${i + 1}`, name });
    if (!r.ok) throw new Error(r.error);
    state = r.state;
  });
  return viewFor(state, null);
}

const JOINED = { t: 'joined', room: ROOM, you: 's2', token: TOKEN };
const RESUME = { t: 'resume', v: PROTOCOL, room: ROOM, token: TOKEN };
const pings = (s: FakeSocket): number => s.sent.filter((m) => (m as { t?: unknown }).t === 'ping').length;

/** TON sits in the room: the link is on and the table is on screen. */
function seatedIn(): FakeSocket {
  openRoom({ join: ROOM, me: TON });
  const s = line();
  s.open();
  s.say(JOINED);
  s.say({ t: 'view', view: aView(), left: null });
  return s;
}

/** Someone looks on without a seat. */
function watchingIn(): FakeSocket {
  openRoom({ watch: ROOM });
  const s = line();
  s.open();
  s.say({ t: 'watching', room: ROOM });
  s.say({ t: 'view', view: aView(), left: null });
  return s;
}

/** The server turns this page away at the door for speaking an older protocol. */
function turnedAwayAsOutdated(): void {
  openRoom({ join: ROOM, me: TON });
  line().open();
  line().say({ t: 'error', code: 'outdated' });
  line().say({ t: 'closed', why: 'outdated' });
  line().drop();
}

// ── getting in ────────────────────────────────────────────────────────────────

test('joining keeps the seat token for this room', () => {
  expect(link.value).toEqual(OFF);
  openRoom({ join: ROOM, me: TON });
  expect(link.value).toEqual({ ...OFF, phase: 'connecting', room: ROOM });
  expect(sockets.map((s) => s.url)).toEqual([ADDRESS]);
  expect(line().sent).toEqual([]);

  line().open();
  expect(line().sent).toEqual([{ t: 'join', v: PROTOCOL, room: ROOM, name: 'TON', shape: 'cube', art: null }]);

  line().say(JOINED);
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, you: 's2' });

  const view = aView();
  line().say({ t: 'view', view, left: null });
  expect(link.value.view).toEqual(view);
  expect(link.value.phase).toBe('on');
});

test('a new room is known by the code the server gives it', () => {
  // Whatever else the caller's object carries, a hello says who and with which head. Nothing more.
  const mali = { name: 'MALI', id: 's7', token: TOKEN, room: 'ZZZZ', t: 'watch', v: 0 } as Me;
  openRoom({ create: mali });
  expect(link.value).toEqual({ ...OFF, phase: 'connecting' });
  line().open();
  expect(line().sent).toEqual([{ t: 'create', v: PROTOCOL, name: 'MALI' }]);
  line().say({ t: 'joined', room: 'ABCD', you: 's1', token: TOKEN });
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: 'ABCD', you: 's1' });
  expect(seatFor('ABCD')).toEqual({ token: TOKEN, you: 's1' });
});

test('a refusal at the door ends the try and says why', () => {
  for (const code of ['name-taken', 'name-invalid', 'room-full', 'in-game', 'busy', 'full'] as const) {
    openRoom(code === 'full' ? { watch: ROOM } : { join: ROOM, me: TON });
    const s = line();
    s.open();
    s.say({ t: 'error', code });
    expect(link.value, code).toEqual({ ...OFF, fault: code });
    expect(s.closed, code).toBe(true);

    // Nobody tries again by themselves.
    const made = sockets.length;
    s.drop();
    clock.advance(2 * MINUTE);
    expect(sockets, code).toHaveLength(made);
    expect(link.value, code).toEqual({ ...OFF, fault: code });
  }
  // Asking again starts clean.
  openRoom({ join: ROOM, me: TON });
  expect(link.value.fault).toBeNull();
});

test('a create that never got an answer is not sent twice', () => {
  openRoom({ create: TON });
  line().open();
  expect(line().sent).toEqual([{ t: 'create', v: PROTOCOL, name: 'TON', shape: 'cube', art: null }]);
  line().drop();
  expect(link.value).toEqual({ ...OFF, phase: 'ended', ended: 'unreachable' });
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(1);

  // The same for a join, for a first look, and for a server that cannot be reached at all.
  openRoom({ join: ROOM, me: TON });
  line().open();
  line().drop();
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: 'unreachable' });
  openRoom({ watch: ROOM });
  line().open();
  line().drop();
  expect(link.value.ended).toBe('unreachable');
  openRoom({ join: ROOM, me: TON });
  line().drop();
  expect(link.value.ended).toBe('unreachable');
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(4);
  expect(seatFor(ROOM)).toBeNull();
});

test('a browser that will not even make the connection: the server cannot be reached', () => {
  configureLink({
    socket: () => {
      throw new DOMException('An insecure WebSocket connection may not be initiated from a page loaded over HTTPS.', 'SecurityError');
    },
    url: ADDRESS,
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  openRoom({ create: TON });
  expect(link.value).toEqual({ ...OFF, phase: 'ended', ended: 'unreachable' });
  expect(clock.pending).toBe(0);
});

test('coming back without a seat is not tried: this device has to ask to join', () => {
  openRoom({ resume: ROOM });
  expect(sockets).toHaveLength(0);
  expect(link.value).toEqual(OFF);
  expect(clock.pending).toBe(0);
});

// ── a line that breaks ────────────────────────────────────────────────────────

test('a dropped connection comes back to the same seat, waiting longer each time', () => {
  const first = seatedIn();
  const table = link.value.view;
  first.drop();
  // The screen keeps what it had while the line is remade.
  expect(link.value).toEqual({ ...OFF, phase: 'retrying', room: ROOM, you: 's2', view: table });

  clock.advance(499);
  expect(sockets).toHaveLength(1);
  clock.advance(1);
  expect(sockets).toHaveLength(2);
  expect(line().url).toBe(ADDRESS);
  line().open();
  expect(line().sent).toEqual([RESUME]);

  for (const wait of [1000, 2000, 4000, 8000, 8000, 8000]) {
    const made = sockets.length;
    line().drop();
    expect(link.value.phase).toBe('retrying');
    clock.advance(wait - 1);
    expect(sockets, `${wait}`).toHaveLength(made);
    clock.advance(1);
    expect(sockets, `${wait}`).toHaveLength(made + 1);
  }

  // Back at the table. The next loss starts from the short wait again.
  line().open();
  expect(link.value.phase).toBe('retrying');
  line().say(JOINED);
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, you: 's2', view: table });
  const made = sockets.length;
  line().drop();
  clock.advance(500);
  expect(sockets).toHaveLength(made + 1);
});

test('a first try to come back to a seat is repeated like any other', () => {
  keepSeat(ROOM, { token: TOKEN, you: 's2' });
  openRoom({ resume: ROOM });
  expect(link.value).toEqual({ ...OFF, phase: 'connecting', room: ROOM });
  line().drop();
  // The server may be starting again just now: the seat is still this device's.
  expect(link.value).toEqual({ ...OFF, phase: 'retrying', room: ROOM });
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([RESUME]);
  line().say(JOINED);
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, you: 's2' });
});

test('silence is treated as a dead line', () => {
  const s = seatedIn();
  clock.advance(19_999);
  expect(pings(s)).toBe(0);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  clock.advance(1);
  expect(s.sent.at(-1)).toEqual({ t: 'ping' });
  clock.advance(9_999);
  s.say({ t: 'pong' });

  // Anything the server says shows the line lives: here the table, a moment before time is up.
  clock.advance(10_001);
  expect(pings(s)).toBe(2);
  clock.advance(9_999);
  s.say({ t: 'view', view: aView(), left: null });
  clock.advance(10_001);
  expect(pings(s)).toBe(3);
  expect(link.value.phase).toBe('on');

  // Nothing comes back, and noise is not an answer.
  clock.advance(5_000);
  s.say('~~~');
  clock.advance(4_999);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  clock.advance(1);
  expect(s.closed).toBe(true);
  expect(link.value.phase).toBe('retrying');
  expect(link.value.view).not.toBeNull();

  // The dead line reporting its own end later starts nothing more.
  const waiting = clock.pending;
  s.drop();
  expect(clock.pending).toBe(waiting);
  clock.advance(500);
  expect(sockets).toHaveLength(2);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('a line that drops while a question is open is remade once', () => {
  const s = seatedIn();
  clock.advance(20_000);
  expect(pings(s)).toBe(1);
  s.drop();
  clock.advance(500);
  expect(sockets).toHaveLength(2);
  // The ten seconds the question had are up now. It went with the line it was asked on.
  clock.advance(9_500);
  expect(sockets).toHaveLength(2);
  expect(line().closed).toBe(false);
  expect(clock.pending).toBe(1);
});

test('a new try at a room starts with the short wait', () => {
  seatedIn().drop();
  clock.advance(500);
  line().drop();
  clock.advance(1_000);
  line().drop();
  clock.advance(2_000);
  line().drop();

  openRoom({ resume: ROOM });
  const made = sockets.length;
  line().drop();
  clock.advance(499);
  expect(sockets).toHaveLength(made);
  clock.advance(1);
  expect(sockets).toHaveLength(made + 1);
});

test('a line that never answers is given up after ten seconds', () => {
  keepSeat(ROOM, { token: TOKEN, you: 's2' });
  openRoom({ resume: ROOM });
  const hanging = line();
  clock.advance(9_999);
  expect(hanging.closed).toBe(false);
  expect(link.value.phase).toBe('connecting');
  clock.advance(1);
  expect(hanging.closed).toBe(true);
  expect(link.value.phase).toBe('retrying');

  // The next one opens, but the room never says a word.
  clock.advance(500);
  expect(sockets).toHaveLength(2);
  const mute = line();
  // The first connection gets through after all. Nobody is listening to it any more.
  hanging.open();
  expect(hanging.sent).toEqual([]);
  mute.open();
  expect(mute.sent).toEqual([RESUME]);
  clock.advance(9_999);
  expect(mute.closed).toBe(false);
  clock.advance(1);
  expect(mute.closed).toBe(true);
  clock.advance(999);
  expect(sockets).toHaveLength(2);
  clock.advance(1);
  expect(sockets).toHaveLength(3);

  // A new room that never answers is not asked for twice.
  openRoom({ create: TON });
  const made = sockets.length;
  line().open();
  clock.advance(10_000);
  expect(line().closed).toBe(true);
  expect(link.value).toEqual({ ...OFF, phase: 'ended', ended: 'unreachable' });
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(made);
});

test('someone looking on comes back as an onlooker, and may ask for a seat', () => {
  openRoom({ watch: ROOM });
  line().open();
  expect(line().sent).toEqual([{ t: 'watch', v: PROTOCOL, room: ROOM }]);
  line().say({ t: 'watching', room: ROOM });
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, watching: true });
  expect(seatFor(ROOM)).toBeNull();

  line().drop();
  expect(link.value.phase).toBe('retrying');
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([{ t: 'watch', v: PROTOCOL, room: ROOM }]);
  line().say({ t: 'watching', room: ROOM });
  expect(link.value.phase).toBe('on');

  sit(TON);
  expect(line().sent.at(-1)).toEqual({ t: 'join', v: PROTOCOL, room: ROOM, name: 'TON', shape: 'cube', art: null });
  line().say({ t: 'error', code: 'name-taken' });
  // Still looking on, on the same line.
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, watching: true, fault: 'name-taken' });
  expect(line().closed).toBe(false);

  sit({ name: 'TON2', room: 'ZZZZ', t: 'watch' } as Me);
  expect(link.value.fault).toBeNull();
  expect(line().sent.at(-1)).toEqual({ t: 'join', v: PROTOCOL, room: ROOM, name: 'TON2' });
  line().say({ t: 'joined', room: ROOM, you: 's4', token: TOKEN });
  expect(link.value).toEqual({ ...OFF, phase: 'on', room: ROOM, you: 's4' });
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's4' });

  // From now on a lost line comes back to the seat.
  line().drop();
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('only someone looking on can ask for a seat', () => {
  sit(TON);
  expect(sockets).toHaveLength(0);

  const s = seatedIn();
  const said = s.sent.length;
  sit(TON);
  expect(s.sent).toHaveLength(said);

  // While the onlooker's line is being remade there is nobody to ask.
  const w = watchingIn();
  w.drop();
  sit(TON);
  clock.advance(500);
  line().open();
  sit(TON);
  expect(line().sent).toEqual([{ t: 'watch', v: PROTOCOL, room: ROOM }]);
});

// ── what the server says ──────────────────────────────────────────────────────

test('kicked, replaced and expired end the link for good; a server restart does not', () => {
  for (const why of ['kicked', 'left', 'expired', 'replaced', 'strikes'] as const) {
    const s = seatedIn();
    s.say({ t: 'closed', why });
    expect(link.value, why).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: why });
    const made = sockets.length;
    s.drop();
    clock.advance(2 * MINUTE);
    expect(sockets, why).toHaveLength(made);
    expect(link.value.phase, why).toBe('ended');
    expect(clock.pending, why).toBe(0);
    // A seat taken over from another tab is still this device's; a seat given up, or a room that is gone, is not.
    const kept = why === 'replaced' || why === 'strikes';
    expect(seatFor(ROOM), why).toEqual(kept ? { token: TOKEN, you: 's2' } : null);
  }

  const s = seatedIn();
  const table = link.value.view;
  s.say({ t: 'closed', why: 'restart' });
  expect(link.value).toEqual({ ...OFF, phase: 'retrying', room: ROOM, you: 's2', view: table });
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
  const made = sockets.length;
  s.drop();
  clock.advance(500);
  expect(sockets).toHaveLength(made + 1);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('a room that is gone, and a token that no longer fits', () => {
  keepSeat(ROOM, { token: TOKEN, you: 's2' });
  openRoom({ resume: ROOM });
  line().open();
  expect(line().sent).toEqual([RESUME]);
  line().say({ t: 'error', code: 'no-room' });
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: 'no-room' });
  expect(seatFor(ROOM)).toBeNull();
  expect(line().closed).toBe(true);
  line().drop();
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(1);

  keepSeat(ROOM, { token: TOKEN, you: 's2' });
  openRoom({ resume: ROOM });
  line().open();
  line().say({ t: 'error', code: 'bad-token' });
  expect(link.value).toEqual(OFF);
  expect(seatFor(ROOM)).toBeNull();
  expect(line().closed).toBe(true);
  line().drop();
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(2);
  expect(link.value).toEqual(OFF);

  // The room went while this device was away from the table: the same end, from the middle of a game.
  const s = seatedIn();
  s.drop();
  clock.advance(500);
  line().open();
  line().say({ t: 'error', code: 'no-room' });
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: 'no-room' });
  expect(seatFor(ROOM)).toBeNull();

  // A code nobody has a room for, typed at the door.
  openRoom({ join: 'ZZZZ', me: TON });
  line().open();
  line().say({ t: 'error', code: 'no-room' });
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: 'ZZZZ', ended: 'no-room' });
});

test('a server too busy to let a seat back in is asked again', () => {
  const s = seatedIn();
  s.drop();
  clock.advance(500);
  const second = line();
  second.open();
  second.say({ t: 'error', code: 'busy' });
  expect(second.closed).toBe(true);
  expect(link.value.phase).toBe('retrying');
  expect(link.value.fault).toBeNull();
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
  clock.advance(999);
  expect(sockets).toHaveLength(2);
  clock.advance(1);
  expect(sockets).toHaveLength(3);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('the countdown is on this device clock', () => {
  const s = seatedIn();
  expect(link.value.deadline).toBeNull();
  s.say({ t: 'view', view: aView(), left: 30_000 });
  expect(link.value.deadline).toBe(31_000);
  clock.advance(4_000);
  s.say({ t: 'view', view: aView(), left: 26_500 });
  expect(link.value.deadline).toBe(31_500);
  s.say({ t: 'view', view: aView(), left: 0 });
  expect(link.value.deadline).toBe(5_000);
  s.say({ t: 'view', view: aView(), left: null });
  expect(link.value.deadline).toBeNull();
});

test('a refused action is reported with its id', () => {
  const s = seatedIn();
  const id = act({ type: 'placePeg', cell: 5 });
  expect(s.sent.at(-2)).toEqual({ t: 'act', id, a: { type: 'placePeg', cell: 5 } });
  s.say({ t: 'error', code: 'not-your-turn', id });
  expect(link.value.refusal).toEqual({ id, code: 'not-your-turn' });
  expect(link.value.fault).toBeNull();
  expect(link.value.phase).toBe('on');

  // The next press is a new question: the old answer goes.
  const next = act({ type: 'start' });
  expect(next).toBeGreaterThan(id);
  expect(s.sent.at(-2)).toEqual({ t: 'act', id: next, a: { type: 'start' } });
  expect(link.value.refusal).toBeNull();

  // A complaint that names no action is about the connection.
  s.say({ t: 'error', code: 'slow-down' });
  expect(link.value.fault).toBe('slow-down');
  expect(link.value.refusal).toBeNull();
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);

  // A complaint about a line does not outlive it.
  s.drop();
  expect(link.value.fault).toBe('slow-down');
  clock.advance(500);
  line().open();
  line().say(JOINED);
  expect(link.value.fault).toBeNull();
});

test('a press while the line is down is not saved up for later', () => {
  const s = seatedIn();
  const first = act({ type: 'placePeg', cell: 5 });
  s.drop();
  const lost = act({ type: 'placePeg', cell: 6 });
  expect(lost).toBeGreaterThan(first);
  clock.advance(500);
  line().open();
  const early = act({ type: 'placePeg', cell: 7 });
  expect(early).toBeGreaterThan(lost);
  line().say(JOINED);
  expect(line().sent).toEqual([RESUME]);

  const again = act({ type: 'placePeg', cell: 8 });
  expect(again).toBeGreaterThan(early);
  expect(line().sent).toEqual([RESUME, { t: 'act', id: again, a: { type: 'placePeg', cell: 8 } }, { t: 'ping' }]);
});

test('what comes down the line is read as data, and what is no message changes nothing', () => {
  const s = seatedIn();
  const before = link.value;
  const junk = [
    '',
    'not json',
    '{',
    'null',
    '7',
    '[]',
    '{"t":"teapot"}',
    '{"t":"view"}',
    '{"t":"view","view":{"phase":"lobby"},"left":null}',
    '{"t":"view","view":{"phase":"lobby","players":[]},"left":"soon"}',
    '{"t":"joined","room":"K7Q2","you":"s9","token":"short"}',
    '{"t":"joined","room":"nowhere","you":"s9","token":"kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"}',
    '{"t":"watching"}',
    '{"t":"closed","why":"because"}',
    '{"t":"error"}',
  ];
  for (const text of junk) s.say(text);
  s.raw(new Uint8Array([123, 125]));
  s.raw(undefined);
  s.raw({ t: 'closed', why: 'kicked' });
  expect(link.value).toBe(before);
  expect(s.closed).toBe(false);
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
});

// ── leaving, and coming back to the page ─────────────────────────────────────

test('leaving the room screen closes the line and keeps the seat', () => {
  const s = seatedIn();
  closeRoom();
  expect(s.closed).toBe(true);
  expect(link.value).toEqual(OFF);
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
  expect(clock.pending).toBe(0);

  // The old line has nothing more to say here.
  s.say({ t: 'view', view: aView(), left: 5_000 });
  s.drop();
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(1);
  expect(link.value).toEqual(OFF);

  // Leaving while the line is being remade calls that off as well.
  const again = seatedIn();
  again.drop();
  closeRoom();
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(2);
  expect(link.value).toEqual(OFF);
  expect(act({ type: 'start' })).toBeGreaterThan(0);
  expect(sockets).toHaveLength(2);
});

test('opening another room lets go of the first', () => {
  const first = seatedIn();
  const id = act({ type: 'start' });
  first.say({ t: 'error', code: 'need-players', id });
  expect(link.value.refusal).toEqual({ id, code: 'need-players' });
  openRoom({ watch: 'ABCD' });
  expect(first.closed).toBe(true);
  expect(link.value).toEqual({ ...OFF, phase: 'connecting', room: 'ABCD' });

  first.say({ t: 'view', view: aView(), left: 5_000 });
  first.drop();
  expect(link.value).toEqual({ ...OFF, phase: 'connecting', room: 'ABCD' });
  expect(sockets).toHaveLength(2);

  // The seat in the first room is not carried into the second.
  line().open();
  line().say({ t: 'watching', room: 'ABCD' });
  line().drop();
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([{ t: 'watch', v: PROTOCOL, room: 'ABCD' }]);
});

test('coming back to the page checks the line at once', () => {
  const s = seatedIn();
  clock.advance(5_000);
  wake();
  expect(s.sent.at(-1)).toEqual({ t: 'ping' });
  clock.advance(2_999);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  clock.advance(1);
  expect(s.closed).toBe(true);
  expect(link.value.phase).toBe('retrying');
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('an answer within three seconds keeps the line', () => {
  const s = seatedIn();
  wake();
  clock.advance(2_999);
  s.say({ t: 'pong' });
  clock.advance(10_000);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  expect(sockets).toHaveLength(1);
});

test('a press on a line that has gone silent is found out within three seconds', () => {
  const s = seatedIn();
  clock.advance(5_000);
  const id = act({ type: 'placePeg', cell: 5 });
  // The press goes out with a question behind it: whatever the server says next shows the line lives.
  expect(s.sent.slice(-2)).toEqual([{ t: 'act', id, a: { type: 'placePeg', cell: 5 } }, { t: 'ping' }]);
  clock.advance(2_999);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  clock.advance(1);
  expect(s.closed).toBe(true);
  expect(link.value.phase).toBe('retrying');
  clock.advance(500);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('a press the server answers keeps the line', () => {
  const s = seatedIn();
  act({ type: 'placePeg', cell: 5 });
  clock.advance(2_999);
  s.say({ t: 'view', view: aView(), left: null });
  clock.advance(10_000);
  expect(link.value.phase).toBe('on');
  expect(s.closed).toBe(false);
  expect(sockets).toHaveLength(1);
});

test('a press while the line is down asks nothing of it', () => {
  const s = seatedIn();
  s.drop();
  const waiting = clock.pending;
  act({ type: 'placePeg', cell: 6 });
  expect(clock.pending).toBe(waiting);
  expect(pings(s)).toBe(0);
});

test('checking again and again neither puts the verdict off nor waits longer than the shortest check', () => {
  // A second look one second before time is up does not start the three seconds over.
  let s = seatedIn();
  wake();
  clock.advance(2_000);
  wake();
  clock.advance(999);
  expect(link.value.phase).toBe('on');
  clock.advance(1);
  expect(link.value.phase).toBe('retrying');
  expect(pings(s)).toBe(2);

  // The regular question has ten seconds; coming back to the page in the meantime shortens the wait.
  s = seatedIn();
  clock.advance(20_000);
  clock.advance(1_000);
  wake();
  clock.advance(2_999);
  expect(link.value.phase).toBe('on');
  clock.advance(1);
  expect(link.value.phase).toBe('retrying');

  // ...and the regular question, asked while a short wait runs, does not lengthen it.
  s = seatedIn();
  clock.advance(18_000);
  wake();
  clock.advance(2_000);
  expect(pings(s)).toBe(2);
  clock.advance(999);
  expect(link.value.phase).toBe('on');
  clock.advance(1);
  expect(link.value.phase).toBe('retrying');
});

test('while the line is being remade, coming back tries at once and the waits start over', () => {
  seatedIn().drop();
  clock.advance(500);
  line().drop();
  clock.advance(1_000);
  line().drop();
  // The next try is two seconds away.
  const made = sockets.length;
  wake();
  expect(sockets).toHaveLength(made + 1);
  // A try is on its way: no second line beside it.
  wake();
  expect(sockets).toHaveLength(made + 1);

  line().drop();
  clock.advance(499);
  expect(sockets).toHaveLength(made + 1);
  clock.advance(1);
  expect(sockets).toHaveLength(made + 2);
  line().open();
  expect(line().sent).toEqual([RESUME]);
});

test('a try made on coming back calls off the wait that was running', () => {
  seatedIn().drop();
  clock.advance(500);
  line().drop();
  // The next try is a second away. The page comes back, tries at once, and gets through.
  wake();
  expect(sockets).toHaveLength(3);
  line().open();
  line().say(JOINED);
  clock.advance(5_000);
  expect(sockets).toHaveLength(3);
  expect(link.value.phase).toBe('on');
  expect(line().closed).toBe(false);
});

test('coming back to a page with no room on it does nothing', () => {
  wake();
  expect(sockets).toHaveLength(0);

  openRoom({ join: ROOM, me: { ...TON, room: 'ZZZZ' } as Me });
  wake();
  line().open();
  wake();
  expect(line().sent).toEqual([{ t: 'join', v: PROTOCOL, room: ROOM, name: 'TON', shape: 'cube', art: null }]);
  expect(sockets).toHaveLength(1);

  line().say(JOINED);
  line().say({ t: 'closed', why: 'kicked' });
  wake();
  expect(sockets).toHaveLength(1);
  expect(clock.pending).toBe(0);
});

test('the page coming into view, and the network coming back, both check the line', async () => {
  for (const [page, address] of [
    ['https://game.test/play/?from=qr#/r/K7Q2', 'wss://game.test/play/ws'],
    ['http://localhost:5173/', 'ws://localhost:5173/ws'],
    ['http://192.168.1.20:8080/index.html', 'ws://192.168.1.20:8080/ws'],
  ] as const) {
    const heard = new Map<string, () => void>();
    const doc = { visibilityState: 'hidden', baseURI: page, addEventListener: (type: string, fn: () => void) => void heard.set(`page ${type}`, fn) };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', (type: string, fn: () => void) => void heard.set(`window ${type}`, fn));
    vi.resetModules();
    const fresh = await import('../src/net/link');
    configure(fresh.configureLink, null);

    // With nothing said about the address, the server is asked for beside the page.
    fresh.openRoom({ join: ROOM, me: TON });
    expect(line().url).toBe(address);
    line().open();
    line().say(JOINED);
    expect(fresh.link.value.phase).toBe('on');

    heard.get('page visibilitychange')!();
    expect(pings(line()), 'a page that went out of view has nothing to check').toBe(0);
    doc.visibilityState = 'visible';
    heard.get('page visibilitychange')!();
    expect(pings(line())).toBe(1);
    heard.get('window online')!();
    expect(pings(line())).toBe(2);
    fresh.closeRoom();
  }
});

test('a seat in use stays the room to come back to', () => {
  const start = Date.UTC(2026, 11, 5, 12);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  const s = seatedIn();
  expect(lastRoom()).toBe(ROOM);

  // A long game. The regular sign of life marks the seat as used.
  vi.setSystemTime(start + 45 * MINUTE);
  expect(lastRoom()).toBeNull();
  clock.advance(20_000);
  s.say({ t: 'pong' });
  closeRoom();
  vi.setSystemTime(start + 75 * MINUTE);
  expect(lastRoom()).toBe(ROOM);
  vi.setSystemTime(start + 75 * MINUTE + 1);
  expect(lastRoom()).toBeNull();

  // Someone looking on has no seat to mark.
  watchingIn();
  clock.advance(20_000);
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
  expect(lastRoom()).toBeNull();
});

// ── a page from an older build ────────────────────────────────────────────────

test('an out-of-date page updates itself once, then says so', () => {
  turnedAwayAsOutdated();
  expect(reloads).toBe(1);
  expect(link.value.phase).toBe('connecting');
  expect(line().closed).toBe(true);
  clock.advance(2 * MINUTE);
  expect(reloads).toBe(1);
  expect(sockets).toHaveLength(1);

  // The page has loaded again, in the same session, and is still too old.
  turnedAwayAsOutdated();
  expect(reloads).toBe(1);
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: 'outdated' });
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(2);
});

test('the server hanging up on an old page, with or without a word first, is the same thing', () => {
  openRoom({ join: ROOM, me: TON });
  line().open();
  line().say({ t: 'closed', why: 'outdated' });
  expect(reloads).toBe(1);
  expect(link.value.phase).toBe('connecting');
  line().drop();
  expect(link.value.phase).toBe('connecting');
});

test('once the page is current again, a later update is handled the same way', () => {
  turnedAwayAsOutdated();
  expect(reloads).toBe(1);

  // The page loaded again and was let in. Later the server is updated once more.
  const s = seatedIn();
  s.say({ t: 'closed', why: 'restart' });
  clock.advance(500);
  line().open();
  line().say({ t: 'error', code: 'outdated' });
  line().say({ t: 'closed', why: 'outdated' });
  line().drop();
  expect(reloads).toBe(2);
  // Until the new page is there, the screen says the line is being remade.
  expect(link.value.phase).toBe('retrying');
  clock.advance(2 * MINUTE);
  expect(sockets).toHaveLength(3);
  expect(seatFor(ROOM)).toEqual({ token: TOKEN, you: 's2' });
});

test('a browser that cannot remember having tried does not load the page again and again', () => {
  const refuse = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: refuse, removeItem: refuse });
  turnedAwayAsOutdated();
  expect(reloads).toBe(0);
  expect(link.value).toEqual({ ...OFF, phase: 'ended', room: ROOM, ended: 'outdated' });

  // Being let in must not trip over the same storage.
  seatedIn();
  expect(link.value.phase).toBe('on');
});

interface FakeWorkers {
  /** How often the server was asked for a newer worker. */
  checks: number;
  /** Listeners still waiting for a new worker to take over. */
  readonly listeners: number;
  /** A new worker takes control of the page. */
  takeOver(): void;
  /** The server's answer to the check arrives. */
  answer(): void;
  getRegistration(): Promise<unknown>;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}

/** The browser's service workers, as far as the link uses them. */
function workers(found: 'no worker' | 'the same build' | 'a new build' | 'a new build, ready' | 'no answer' | 'a slow answer'): FakeWorkers {
  const heard = new Set<() => void>();
  let answered = (): void => {};
  const slow = new Promise<void>((done) => (answered = done));
  const w: FakeWorkers = {
    checks: 0,
    answer: () => answered(),
    get listeners() {
      return heard.size;
    },
    takeOver: () => {
      for (const fn of [...heard]) fn();
    },
    addEventListener: (type, fn) => {
      if (type === 'controllerchange') heard.add(fn);
    },
    removeEventListener: (_type, fn) => void heard.delete(fn),
    getRegistration: async () => {
      if (found === 'no worker') return undefined;
      const registration = {
        installing: null as object | null,
        waiting: null as object | null,
        update: async () => {
          w.checks += 1;
          if (found === 'no answer') throw new TypeError('Failed to fetch');
          if (found === 'a slow answer') await slow;
          if (found === 'a new build') registration.installing = {};
          if (found === 'a new build, ready') registration.waiting = {};
          return registration;
        },
      };
      return registration;
    },
  };
  return w;
}

/** Let promises that are ready run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

test('with a service worker, the page waits for the new build to take over before it loads again', async () => {
  for (const found of ['a new build', 'a new build, ready'] as const) {
    sessionStorage.clear();
    configure();
    const w = workers(found);
    vi.stubGlobal('navigator', { serviceWorker: w });
    turnedAwayAsOutdated();
    await settle();
    expect(w.checks, found).toBe(1);
    expect(reloads, found).toBe(0);
    clock.advance(4_000);
    expect(reloads, found).toBe(0);
    w.takeOver();
    expect(reloads, found).toBe(1);

    // Once is enough.
    expect(w.listeners, found).toBe(0);
    expect(clock.pending, found).toBe(0);
    w.takeOver();
    clock.advance(2 * MINUTE);
    expect(reloads, found).toBe(1);
  }
});

test('sendReaction sends an ephemeral message and incoming reactions expire automatically', () => {
  const s = seatedIn();
  sendReaction('wow', 's2');
  expect(s.sent.at(-1)).toEqual({ t: 'react', kind: 'wow', as: 's2' });

  s.say({ t: 'react', playerId: 's1', kind: 'crown' });
  expect(reactions.value.s1?.kind).toBe('crown');
  clock.advance(2_499);
  expect(reactions.value.s1?.kind).toBe('crown');
  clock.advance(1);
  expect(reactions.value.s1).toBeUndefined();
});

test('a new build that does not take over is not waited for longer than five seconds', async () => {
  const w = workers('a new build');
  vi.stubGlobal('navigator', { serviceWorker: w });
  turnedAwayAsOutdated();
  await settle();
  clock.advance(4_999);
  expect(reloads).toBe(0);
  clock.advance(1);
  expect(reloads).toBe(1);
  expect(w.listeners).toBe(0);
  w.takeOver();
  expect(reloads).toBe(1);
});

test('a worker that takes over before the check has come back loads the page once', async () => {
  const w = workers('a slow answer');
  vi.stubGlobal('navigator', { serviceWorker: w });
  turnedAwayAsOutdated();
  await settle();
  expect(w.checks).toBe(1);
  expect(reloads).toBe(0);
  w.takeOver();
  expect(reloads).toBe(1);
  // The check comes back and finds nothing left to install: the new worker is already in charge.
  w.answer();
  await settle();
  expect(reloads).toBe(1);
});

test('while the new build is on its way, another try does not call the page too old', async () => {
  const w = workers('a new build');
  vi.stubGlobal('navigator', { serviceWorker: w });
  turnedAwayAsOutdated();
  await settle();
  turnedAwayAsOutdated();
  await settle();
  expect(link.value.phase).toBe('connecting');
  expect(line().closed).toBe(true);
  expect(reloads).toBe(0);
  expect(w.checks).toBe(1);
  w.takeOver();
  expect(reloads).toBe(1);
});

test('with nothing newer to wait for, the page loads again straight away', async () => {
  for (const found of ['no worker', 'the same build', 'no answer'] as const) {
    sessionStorage.clear();
    configure();
    const w = workers(found);
    vi.stubGlobal('navigator', { serviceWorker: w });
    turnedAwayAsOutdated();
    expect(reloads, found).toBe(0);
    await settle();
    expect(reloads, found).toBe(1);
    expect(w.listeners, found).toBe(0);
    clock.advance(2 * MINUTE);
    expect(reloads, found).toBe(1);
  }
});

test('sendReaction sends an ephemeral message and incoming reactions expire automatically', () => {
  const s = seatedIn();
  sendReaction('wow', 's2');
  expect(s.sent.at(-1)).toEqual({ t: 'react', kind: 'wow', as: 's2' });

  s.say({ t: 'react', playerId: 's1', kind: 'crown' });
  expect(reactions.value.s1?.kind).toBe('crown');
  clock.advance(2_499);
  expect(reactions.value.s1?.kind).toBe('crown');
  clock.advance(1);
  expect(reactions.value.s1).toBeUndefined();
});
