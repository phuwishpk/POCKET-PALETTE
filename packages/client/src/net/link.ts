import { signal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import { PROTOCOL, readServerMessage } from '@pocket-palette/core';
import type { ClientMessage, Closed, ErrorCode, Hello, Me, Reaction, ServerFault, View, WireAction } from '@pocket-palette/core';
import { dropSeat, keepSeat, seatFor } from './seat';

/**
 * This page's connection to one room. It gets in, keeps the table up to date, notices a line that
 * has died without a word, and comes back to the same seat by itself.
 * Screens read `link` and call the functions below; nothing in here draws anything.
 */

export type LinkPhase = 'off' | 'connecting' | 'on' | 'retrying' | 'ended';

export interface LinkState {
  phase: LinkPhase;
  room: string | null;
  /** This device's seat. Null while it only looks on, and until the server has said which seat it is. */
  you: string | null;
  watching: boolean;
  /** The table as the server last showed it. It stays while a lost line is being remade. */
  view: View | null;
  /** When the wait the game is in runs out, by this device's own clock (`Date.now()`). Null when nothing is timed. */
  deadline: number | null;
  /** The latest refusal that answers no action: why the door stayed shut, or a complaint about the connection. */
  fault: ErrorCode | ServerFault | null;
  /** The latest action the server turned down. */
  refusal: { id: number; code: ErrorCode | ServerFault } | null;
  /** Why the link is over for good. */
  ended: Closed | 'no-room' | 'unreachable' | null;
}

/** How to get into a room. A room is named by its code, as `readRoomCode` gives it. */
export type How = { create: Me } | { join: string; me: Me; nextRound?: boolean } | { resume: string } | { watch: string };

/** As much of a WebSocket as the link uses. */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

/** What the link stands on. A page uses the browser's; tests bring their own. */
export interface LinkSetup {
  socket?: (url: string) => SocketLike;
  url?: string;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  reload?: () => void;
}

type Deps = Required<Omit<LinkSetup, 'url'>> & { url: string | null };

const browser: Deps = {
  // A WebSocket hands its listeners an event; the link's own take from it only what they need.
  socket: (url) => new WebSocket(url) as unknown as SocketLike,
  url: null,
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as number),
  reload: () => location.reload(),
};

/** Waits between tries to remake a lost line. The last one is used from then on. */
const RETRY_MS = [500, 1_000, 2_000, 4_000, 8_000];
/** A new line has this long to be given its place in the room. */
const ANSWER_MS = 10_000;
/** How often a line that is on is asked for a sign of life, and how long the answer may take. */
const PING_MS = 20_000;
const SILENCE_MS = 10_000;
/** The same question when the page comes back into view. Someone is looking: the answer has to be quick. */
const WAKE_MS = 3_000;
/** How long a newer build may take to arrive before the page is loaded again regardless. */
const UPDATE_MS = 5_000;
/** Set for the session once the page has loaded itself again to catch up. Doing it twice would be a loop. */
const UPDATED_KEY = 'pp.updated.v1';

/** How long an ephemeral reveal reaction stays visible next to a player's name. */
const REACT_SHOW_MS = 2_500;

export interface LiveReaction {
  kind: Reaction;
  seq: number;
}

const OFF: LinkState = { phase: 'off', room: null, you: null, watching: false, view: null, deadline: null, fault: null, refusal: null, ended: null };

const state = signal<LinkState>(OFF);
export const link: ReadonlySignal<LinkState> = state;

const liveReactions = signal<Record<string, LiveReaction>>({});
export const reactions: ReadonlySignal<Record<string, LiveReaction>> = liveReactions;
const reactTimers = new Map<string, unknown>();
let reactSeq = 0;

let deps = browser;
let socket: SocketLike | null = null;
/** The socket can be spoken into. */
let open = false;
/** The server has given this socket its place in the room: a seat, or a place to look on from. */
let bound = false;
/** What to say when the socket opens. */
let hello: Hello | null = null;
/** The token of the seat this device holds in the room. */
let token: string | null = null;
/** Tries to remake the line that have failed in a row. */
let tries = 0;
let silenceDue = 0;
let lastId = 0;
/** The page is fetching a newer build of itself. */
let updating = false;

type Timer = 'retry' | 'answer' | 'ping' | 'silence';
const timers = new Map<Timer, unknown>();

function after(name: Timer, ms: number, fn: () => void): void {
  cancel(name);
  const handle = deps.setTimeout(() => {
    timers.delete(name);
    fn();
  }, ms);
  timers.set(name, handle);
}

function cancel(name: Timer): void {
  const handle = timers.get(name);
  if (handle === undefined) return;
  deps.clearTimeout(handle);
  timers.delete(name);
}

function set(patch: Partial<LinkState>): void {
  state.value = { ...state.value, ...patch };
}

function say(m: ClientMessage): void {
  if (socket !== null && open) socket.send(JSON.stringify(m));
}

/** Let go of the socket. Nothing it does from now on is heard. */
function hangUp(): void {
  cancel('answer');
  cancel('ping');
  cancel('silence');
  const ws = socket;
  socket = null;
  open = false;
  bound = false;
  if (ws === null) return;
  ws.onopen = null;
  ws.onmessage = null;
  ws.onclose = null;
  ws.close();
}

function clearReactions(): void {
  for (const handle of reactTimers.values()) deps.clearTimeout(handle);
  reactTimers.clear();
  if (Object.keys(liveReactions.peek()).length > 0) liveReactions.value = {};
}

/** No line, and none to come: the link is at `to`. */
function reset(to: LinkState = OFF): void {
  hangUp();
  cancel('retry');
  clearReactions();
  hello = null;
  token = null;
  tries = 0;
  state.value = to;
}

/** The link is over for good. */
function end(why: NonNullable<LinkState['ended']>): void {
  reset({ ...OFF, phase: 'ended', room: state.value.room, ended: why });
}

/** The address of the game server: `ws`, in the folder this page was served from. */
const beside = (): string => new URL('ws', document.baseURI).href.replace(/^http/, 'ws');

function dial(): void {
  cancel('retry');
  let ws: SocketLike;
  try {
    ws = deps.socket(deps.url ?? beside());
  } catch {
    // The browser will not even try: a page on https asking for a plain connection, say.
    lost();
    return;
  }
  socket = ws;
  ws.onopen = () => {
    open = true;
    if (hello !== null) say(hello);
  };
  ws.onmessage = (e) => hear(e.data);
  ws.onclose = lost;
  after('answer', ANSWER_MS, lost);
}

/** What brings this device back into the room after its line was lost. Null: it has no place there yet. */
function comeBack(): Hello | null {
  const { room, watching } = state.value;
  if (room === null) return null;
  if (token !== null) return { t: 'resume', v: PROTOCOL, room, token };
  return watching ? { t: 'watch', v: PROTOCOL, room } : null;
}

/**
 * The line is gone and nobody said it was for good. A device with a place in the room tries again,
 * waiting longer each time. A device still at the door does not: its request may have been
 * carried out all the same, and asking twice could seat it twice.
 */
function lost(): void {
  hangUp();
  hello = comeBack();
  if (hello === null) return end('unreachable');
  set({ phase: 'retrying' });
  after('retry', RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]!, dial);
  tries += 1;
}

function hear(data: unknown): void {
  if (typeof data !== 'string') return;
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return;
  }
  const m = readServerMessage(raw);
  if (m === null) return;
  // Whatever the server says, the line lives.
  cancel('silence');
  switch (m.t) {
    case 'joined':
      token = m.token;
      keepSeat(m.room, { token: m.token, you: m.you });
      return settled({ room: m.room, you: m.you, watching: false });
    case 'watching':
      return settled({ room: m.room, you: null, watching: true });
    case 'view':
      return set({ view: m.view, deadline: m.left === null ? null : deps.now() + m.left });
    case 'closed':
      return closed(m.why);
    case 'react': {
      reactSeq += 1;
      const seq = reactSeq;
      const old = reactTimers.get(m.playerId);
      if (old !== undefined) deps.clearTimeout(old);
      liveReactions.value = { ...liveReactions.peek(), [m.playerId]: { kind: m.kind, seq } };
      const handle = deps.setTimeout(() => {
        reactTimers.delete(m.playerId);
        const cur = liveReactions.peek();
        if (cur[m.playerId]?.seq !== seq) return;
        const next = { ...cur };
        delete next[m.playerId];
        liveReactions.value = next;
      }, REACT_SHOW_MS);
      reactTimers.set(m.playerId, handle);
      return;
    }
    case 'error':
      return refused(m.code, m.id);
    case 'pong':
  }
}

/** The server has given this line its place in the room. */
function settled(place: Pick<LinkState, 'room' | 'you' | 'watching'>): void {
  bound = true;
  tries = 0;
  cancel('answer');
  after('ping', PING_MS, ping);
  // The page speaks the server's protocol: the next update may load it again.
  try {
    sessionStorage.removeItem(UPDATED_KEY);
  } catch {
    /* nothing was remembered */
  }
  set({ ...place, phase: 'on', fault: null });
}

function ping(): void {
  after('ping', PING_MS, ping);
  // Still at the table: this is the room to offer when the game is opened again.
  const { room, you } = state.value;
  if (room !== null && you !== null && token !== null) keepSeat(room, { token, you });
  ask(SILENCE_MS);
}

/** Ask the server for a sign of life, due within `ms`. A wait already running is never made longer. */
function ask(ms: number): void {
  say({ t: 'ping' });
  const due = deps.now() + ms;
  if (timers.has('silence') && silenceDue <= due) return;
  silenceDue = due;
  after('silence', ms, lost);
}

function closed(why: Closed): void {
  if (why === 'restart') return lost();
  if (why === 'outdated') return outdated();
  // A seat given up, or a room that is no more: there is nothing to come back to.
  if (why === 'kicked' || why === 'left' || why === 'expired') forget();
  end(why);
}

function refused(code: ErrorCode | ServerFault, id: number | undefined): void {
  if (id !== undefined) return set({ refusal: { id, code } });
  if (code === 'outdated') return outdated();
  if (code === 'no-room') {
    forget();
    return end('no-room');
  }
  if (code === 'bad-token') {
    // The seat is someone else's now, or nobody's. The screen offers to join instead.
    forget();
    return reset();
  }
  if (bound) return set({ fault: code });
  // Turned away at the door. A device with a place to come back to keeps trying; any other is told why.
  if (comeBack() !== null) return lost();
  reset({ ...OFF, fault: code });
}

function forget(): void {
  const { room } = state.value;
  if (room !== null) dropSeat(room);
  token = null;
}

/**
 * The server speaks a newer protocol than this page does. The page fetches its new build once;
 * when that has not helped, it says so instead of loading itself again without end.
 */
function outdated(): void {
  hangUp();
  if (updating) return;
  if (!firstUpdate()) return end('outdated');
  updating = true;
  loadNewBuild();
}

function firstUpdate(): boolean {
  try {
    if (sessionStorage.getItem(UPDATED_KEY) !== null) return false;
    sessionStorage.setItem(UPDATED_KEY, '1');
    return true;
  } catch {
    // A browser that cannot remember having tried would try for ever.
    return false;
  }
}

/** Load the page again, once the service worker that keeps its files has the new ones. */
function loadNewBuild(): void {
  const workers = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  let timer: unknown = null;
  let gone = false;
  const go = (): void => {
    if (gone) return;
    gone = true;
    if (timer !== null) deps.clearTimeout(timer);
    workers?.removeEventListener('controllerchange', go);
    updating = false;
    deps.reload();
  };
  // No worker keeps a copy of this page: loading it again fetches the new one.
  if (workers === null) return go();
  workers.addEventListener('controllerchange', go);
  timer = deps.setTimeout(go, UPDATE_MS);
  workers
    .getRegistration()
    .then(async (registration) => {
      await registration?.update();
      // Nothing newer is on its way: there is nothing to wait for.
      if (!registration?.installing && !registration?.waiting) go();
    })
    .catch(go);
}

/** Name and head, and nothing else the caller's object may carry. */
const look = (me: Me): Me => ({ name: me.name, shape: me.shape, art: me.art });

/** Get into a room. Whatever line there was before is let go of. */
export function openRoom(how: How): void {
  reset();
  if ('create' in how) hello = { t: 'create', v: PROTOCOL, ...look(how.create) };
  else if ('join' in how) hello = { t: 'join', v: PROTOCOL, room: how.join, ...(how.nextRound ? { nextRound: true } : {}), ...look(how.me) };
  else if ('watch' in how) hello = { t: 'watch', v: PROTOCOL, room: how.watch };
  else {
    const seat = seatFor(how.resume);
    // Nothing to come back to: the screen offers to join instead.
    if (seat === null) return;
    token = seat.token;
    hello = { t: 'resume', v: PROTOCOL, room: how.resume, token };
  }
  set({ phase: 'connecting', room: 'room' in hello ? hello.room : null });
  dial();
}

/** Someone looking on asks for a seat. The answer is a seat, or a `fault`. */
export function sit(me: Me): void {
  const { room, watching } = state.value;
  if (!bound || !watching || room === null) return;
  set({ fault: null });
  say({ t: 'join', v: PROTOCOL, room, ...look(me) });
}

/**
 * Ask the room for something. The number returned comes back in `refusal` if the server says no.
 * A press made while the line is down is not kept for later: by then the table may look different.
 * A press that goes out is followed by a question, so that a line that has died in silence is found out in three seconds.
 */
export function act(a: WireAction): number {
  lastId += 1;
  if (state.value.refusal !== null) set({ refusal: null });
  if (!bound) return lastId;
  say({ t: 'act', id: lastId, a });
  // A line can be dead without having said so: the press would be lost and nobody told. Ask with it.
  ask(WAKE_MS);
  return lastId;
}

/** Send an ephemeral 8x8 pixel reaction on the reveal or game-over screen. */
export function sendReaction(kind: Reaction, as?: string): void {
  if (!bound) return;
  say(as === undefined ? { t: 'react', kind } : { t: 'react', kind, as });
}

/** Leave the room's screen: the line is closed, the seat stays this device's. */
export function closeRoom(): void {
  reset();
}

/**
 * The page is being looked at again, or the network is back: find out now whether the line still
 * lives, and if it is already being remade, do not wait for the next try.
 */
export function wake(): void {
  if (bound) return ask(WAKE_MS);
  if (state.value.phase !== 'retrying' || socket !== null) return;
  tries = 0;
  dial();
}

/** For tests: put the link on other ground. */
export function configureLink(o: LinkSetup): void {
  reset();
  updating = false;
  deps = { ...browser, ...o };
}

// A phone that slept, or changed networks, is not told that its line died.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
  });
  addEventListener('online', wake);
}
