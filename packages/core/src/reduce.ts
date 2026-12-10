import { STOCK_ART, artProblem } from './art.ts';
import { cellCount, gridOf, isCell } from './board.ts';
import { dailyChallenge } from './daily.ts';
import { checkClue, checkName, hasSharedDevice, inGame, isPaused, MAX_PLAYERS, MIN_PLAYERS, nextCaller, pending, placingN, sameName, turnOf, waiting } from './derive.ts';
import { nextRandom, pickDistinct } from './rng.ts';
import { isFinal, leaders, scoreRound } from './scoring.ts';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.ts';
import { SHAPES, TEAMS } from './types.ts';
import type { Action, ErrorCode, GameState, HistoryEntry, Mode, Player, Result, Settings, Shape, Team } from './types.ts';

const MAX_HISTORY = 60;

const ok = (state: GameState): Result => ({ ok: true, state });
const fail = (error: ErrorCode): Result => ({ ok: false, error });

/** One shared device has no host: whoever holds it may press the button. */
const isHost = (s: GameState, by: string): boolean => s.mode === 'local' || s.hostId === by;

const has = (s: GameState, id: string): boolean => s.players.some((p) => p.id === id);
const isShape = (x: unknown): x is Shape => (SHAPES as readonly unknown[]).includes(x);
const freeShape = (players: Player[]): Shape => SHAPES.find((shape) => !players.some((p) => p.shape === shape)) ?? SHAPES[0];

/** A drawing brought along when taking a seat: kept if it can be used, quietly dropped if not. */
const artToKeep = (art: unknown, shape: Shape, others: Player[]): string | null =>
  artProblem(art, shape, others) === null && art !== STOCK_ART[shape] ? (art as string) : null;

/**
 * A new game in the lobby. Pass & Play seats its players here (ids p1..pn);
 * an online room starts empty and is filled by `join`. Throws on names that cannot be seated.
 */
export function createGame(o: {
  mode: Mode;
  seed: number;
  settings?: Partial<Settings>;
  players?: { name: string; shape?: Shape; art?: string | null; team?: Team | null }[];
}): GameState {
  const settings = normalizeSettings(o.settings ?? {}, DEFAULT_SETTINGS, o.mode);
  const players: Player[] = [];
  for (const [i, wanted] of (o.players ?? []).entries()) {
    if (players.length >= MAX_PLAYERS) throw new Error(`a game seats at most ${MAX_PLAYERS} players`);
    const name = checkName(wanted.name);
    if (name === null) throw new Error(`player ${i + 1} has no name`);
    if (players.some((p) => sameName(p.name, name))) throw new Error(`the name "${name}" is used twice`);
    const shape = isShape(wanted.shape) && !players.some((p) => p.shape === wanted.shape) ? wanted.shape : freeShape(players);
    const id = `p${i + 1}`;
    const team: Team | null = settings.teams === 'two' ? (wanted.team === 'A' || wanted.team === 'B' ? wanted.team : i % 2 === 0 ? 'A' : 'B') : null;
    players.push({
      id,
      name,
      shape,
      art: artToKeep(wanted.art, shape, players),
      device: o.mode === 'local' ? null : id,
      team,
      pending: false,
      score: 0,
      connected: true,
      away: false,
    });
  }
  return {
    v: 1,
    mode: o.mode,
    settings,
    players,
    hostId: players[0]?.id ?? null,
    phase: 'lobby',
    round: null,
    history: [],
    winners: [],
    seed: o.seed >>> 0,
  };
}

// ── moving the round along ──────────────────────────────────────────────────

function beginRound(s: GameState, n: number, callerId: string): GameState {
  if (s.settings.daily !== null) {
    const rounds = dailyChallenge(s.settings.daily);
    const spec = rounds[Math.min(n - 1, rounds.length - 1)]!;
    const total = cellCount(gridOf('M'));
    const options = [spec.target, (spec.target + 1) % total, (spec.target + 2) % total];
    return {
      ...s,
      settings: { ...s.settings, cart: 'M', palette: spec.palette },
      phase: 'clue1',
      round: { n, callerId, resumeId: null, options, target: spec.target, clues: [], pegs: [], done: [], void: false, gains: null },
    };
  }
  const draw = pickDistinct(s.seed, cellCount(gridOf(s.settings.cart)), 3);
  return {
    ...s,
    seed: draw.seed,
    phase: 'pick',
    round: { n, callerId, resumeId: null, options: draw.values, target: null, clues: [], pegs: [], done: [], void: false, gains: null },
  };
}

/** Score the round once and show the result. A void round pays nobody. */
function toReveal(s: GameState, voided: boolean): GameState {
  const scored: GameState = { ...s, round: { ...s.round!, void: voided } };
  const gains = scoreRound(scored);
  const r = scored.round!;
  const entry: HistoryEntry = {
    n: r.n,
    callerId: r.callerId,
    target: r.target,
    clues: [...r.clues],
    pegs: r.pegs.map((p) => ({ ...p })),
    gains: { ...gains },
    void: voided,
  };
  return {
    ...scored,
    phase: 'reveal',
    round: { ...r, gains },
    history: [...s.history, entry].slice(-MAX_HISTORY),
    players: s.players.map((p) => ({ ...p, score: p.score + (gains[p.id] ?? 0) })),
  };
}

function afterPlacing(s: GameState): GameState {
  if (s.phase === 'place1' && s.settings.clues === 2) return { ...s, phase: 'clue2', round: { ...s.round!, done: [] } };
  return toReveal(s, false);
}

const markDone = (s: GameState, ids: string[]): GameState => ({ ...s, round: { ...s.round!, done: [...s.round!.done, ...ids] } });

/** What running out of time does to whatever the game is waiting for. */
function expire(s: GameState): GameState {
  const round = s.round!;
  switch (s.phase) {
    case 'pick': {
      const r = nextRandom(s.seed);
      const target = round.options[Math.floor(r.value * round.options.length)];
      return { ...s, seed: r.seed, phase: 'clue1', round: { ...round, target } };
    }
    case 'clue1':
      return toReveal(s, true); // no clue at all: nothing to guess from
    case 'clue2':
      return toReveal(s, false); // the first pegs still count
    case 'place1':
    case 'place2': {
      const owed = pending(s);
      return markDone(s, s.settings.place === 'turns' ? owed.slice(0, 1) : owed);
    }
    default:
      return s;
  }
}

/**
 * Move the game past anything it no longer needs to wait for: a placing phase everyone has
 * finished, and players who are away. Stops at the first person who is still here, at reveal,
 * or while the game is paused.
 */
function settle(s: GameState): GameState {
  for (let guard = 0; guard < 64; guard++) {
    const round = s.round;
    if (!round || !inGame(s.phase) || s.phase === 'reveal' || isPaused(s)) return s;
    const players = s.players;
    const isAway = (id: string): boolean => players.find((p) => p.id === id)?.away ?? true;

    if (placingN(s) === null) {
      if (!isAway(round.callerId)) return s;
      s = expire(s);
      continue;
    }

    const owed = pending(s);
    if (owed.length === 0) {
      // Online, the last peg ends the phase. On one device the phase stays open
      // until "next", so the last guesser can still take a mis-tap back.
      if (s.mode !== 'online') return s;
      s = afterPlacing(s);
    } else if (s.settings.place === 'turns') {
      if (!isAway(owed[0])) return s;
      s = markDone(s, [owed[0]]);
    } else {
      if (!owed.every(isAway)) return s;
      s = markDone(s, owed);
    }
  }
  return s;
}

// ── seats and presence ──────────────────────────────────────────────────────

/** The next host: first seat from `from` onward that is here, else anyone not away, else `keep`. */
function handOver(players: Player[], from: number, keep: string | null): string | null {
  if (players.length === 0) return null;
  const seats = players.map((_, k) => players[(from + k) % players.length]);
  const heir = seats.find((p) => p.connected && !p.away) ?? seats.find((p) => !p.away);
  return heir?.id ?? keep ?? seats[0].id;
}

const isTeam = (x: unknown): x is Team => (TEAMS as readonly unknown[]).includes(x);

function autoTeam(players: readonly Player[]): Team {
  const a = players.filter((p) => p.team === 'A').length;
  const b = players.filter((p) => p.team === 'B').length;
  return a <= b ? 'A' : 'B';
}

function join(s: GameState, playerId: string, name: unknown, shape: unknown, art: unknown, device?: string, nextRound = false): Result {
  if (has(s, playerId)) return fail('already-joined');
  const midGame = s.phase !== 'lobby';
  if (midGame && (!nextRound || !inGame(s.phase))) return fail('in-game');
  if (s.players.length >= MAX_PLAYERS) return fail('room-full');
  const clean = checkName(name);
  if (clean === null) return fail('name-invalid');
  if (s.players.some((p) => sameName(p.name, clean))) return fail('name-taken');
  const mine = isShape(shape) && !s.players.some((p) => p.shape === shape) ? shape : freeShape(s.players);
  const group = s.mode === 'local' ? null : typeof device === 'string' && device !== '' ? device : playerId;
  const team: Team | null = s.settings.teams === 'two' ? autoTeam(s.players) : null;
  const seat: Player = {
    id: playerId,
    name: clean,
    shape: mine,
    art: artToKeep(art, mine, s.players),
    device: group,
    team,
    pending: midGame,
    score: 0,
    connected: true,
    away: false,
  };
  const players = [...s.players, seat];
  const next: GameState = { ...s, players, hostId: s.hostId ?? playerId };
  const shared = hasSharedDevice(next);
  return ok(shared ? { ...next, settings: normalizeSettings({}, next.settings, next.mode, true) } : next);
}

function pickShape(s: GameState, playerId: string, shape: unknown): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!has(s, playerId)) return fail('unknown-player');
  if (!isShape(shape) || s.players.some((p) => p.id !== playerId && p.shape === shape)) return fail('shape-taken');
  // Choosing a stock head means wanting that head: a drawing made over the old one goes.
  return ok({ ...s, players: s.players.map((p) => (p.id === playerId ? { ...p, shape, art: null } : p)) });
}

/** Use a head the player drew themselves, or `null` to go back to the stock head. Only before the game starts. */
function setArt(s: GameState, playerId: string, art: unknown): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  const me = s.players.find((p) => p.id === playerId);
  if (!me) return fail('unknown-player');
  let mine: string | null = null;
  if (art !== null) {
    const problem = artProblem(
      art,
      me.shape,
      s.players.filter((p) => p.id !== playerId),
    );
    if (problem) return fail(problem);
    mine = art === STOCK_ART[me.shape] ? null : (art as string);
  }
  return ok({ ...s, players: s.players.map((p) => (p.id === playerId ? { ...p, art: mine } : p)) });
}

function setSettings(s: GameState, by: string, patch: Partial<Settings>): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  const settings = normalizeSettings(patch, s.settings, s.mode, hasSharedDevice(s));
  let players = s.players;
  if (settings.teams === 'two' && s.settings.teams !== 'two') {
    players = s.players.map((p, i) => ({ ...p, team: p.team ?? (i % 2 === 0 ? 'A' : 'B') }));
  } else if (settings.teams === 'off' && s.settings.teams !== 'off') {
    players = s.players.map((p) => ({ ...p, team: null }));
  }
  return ok({ ...s, settings, players });
}

function setTeam(s: GameState, by: string, playerId: string, team: unknown): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  if (!has(s, playerId)) return fail('unknown-player');
  if (!isTeam(team)) return fail('bad-index');
  return ok({ ...s, players: s.players.map((p) => (p.id === playerId ? { ...p, team } : p)) });
}

function setConnected(s: GameState, playerId: string, connected: boolean): Result {
  if (!has(s, playerId)) return fail('unknown-player');
  const players = s.players.map((p) => (p.id === playerId ? { ...p, connected, away: connected ? false : p.away } : p));
  let hostId = s.hostId;
  if (connected) {
    const host = players.find((p) => p.id === hostId);
    if (!host || host.away) hostId = playerId;
  }
  return ok(settle({ ...s, players, hostId }));
}

/** The grace period after a disconnect ran out: stop waiting for this player. */
function away(s: GameState, playerId: string): Result {
  const at = s.players.findIndex((p) => p.id === playerId);
  if (at < 0) return fail('unknown-player');
  if (s.players[at].connected || s.players[at].away) return fail('stale');
  const players = s.players.map((p, i) => (i === at ? { ...p, away: true } : p));
  const hostId = s.hostId === playerId ? handOver(players, at + 1, playerId) : s.hostId;
  return ok(settle({ ...s, players, hostId }));
}

/** Take a player out of the game for good, with everything they had on the table this round. */
function removePlayer(s: GameState, playerId: string): GameState {
  const at = s.players.findIndex((p) => p.id === playerId);
  const players = s.players.filter((p) => p.id !== playerId);
  let out: GameState = {
    ...s,
    players,
    hostId: s.hostId === playerId ? handOver(players, at, null) : s.hostId,
    winners: s.winners.filter((id) => id !== playerId),
  };
  const round = s.round;
  if (!round) return out;

  const wasCaller = round.callerId === playerId;
  const seatAfter = players.length > 0 ? players[at % players.length].id : null;
  let gains = round.gains;
  if (gains && playerId in gains) {
    gains = { ...gains };
    delete gains[playerId];
  }
  out = {
    ...out,
    round: {
      ...round,
      resumeId: wasCaller || round.resumeId === playerId ? seatAfter : round.resumeId,
      pegs: round.pegs.filter((p) => p.playerId !== playerId),
      done: round.done.filter((id) => id !== playerId),
      gains,
    },
  };
  // A round cannot be finished without its caller.
  if (wasCaller && inGame(s.phase) && s.phase !== 'reveal') out = toReveal(out, true);
  return settle(out);
}

function leave(s: GameState, playerId: string): Result {
  return has(s, playerId) ? ok(removePlayer(s, playerId)) : fail('unknown-player');
}

function kick(s: GameState, by: string, playerId: string): Result {
  if (!isHost(s, by)) return fail('not-host');
  if (by === playerId || !has(s, playerId)) return fail('unknown-player');
  return ok(removePlayer(s, playerId));
}

function reorderSeat(s: GameState, by: string, playerId: string, to: number): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  const from = s.players.findIndex((p) => p.id === playerId);
  if (from < 0) return fail('unknown-player');
  if (!Number.isInteger(to) || to < 0 || to >= s.players.length) return fail('bad-index');
  if (from === to) return ok(s);
  const players = [...s.players];
  const [moved] = players.splice(from, 1);
  players.splice(to, 0, moved!);
  return ok({ ...s, players });
}

// ── playing ─────────────────────────────────────────────────────────────────

function start(s: GameState, by: string): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  const ready = s.players.filter((p) => s.mode === 'local' || p.connected);
  if (ready.length < MIN_PLAYERS) return fail('need-players');
  if (s.settings.teams === 'two') {
    if (ready.length < 4) return fail('need-players');
    const a = ready.filter((p) => p.team === 'A').length;
    const b = ready.filter((p) => p.team === 'B').length;
    if (a < 1 || b < 1) return fail('need-players');
  }
  const players = s.players.map((p) => ({ ...p, score: 0, pending: false }));
  const first = players.find((p) => !p.away) ?? players[0]!;
  return ok(settle(beginRound({ ...s, players, history: [], winners: [] }, 1, first.id)));
}

function pickTarget(s: GameState, playerId: string, index: number): Result {
  if (s.phase !== 'pick' || !s.round) return fail('bad-phase');
  if (playerId !== s.round.callerId) return fail('not-caller');
  if (index !== 0 && index !== 1 && index !== 2) return fail('bad-index');
  return ok({ ...s, phase: 'clue1', round: { ...s.round, target: s.round.options[index] } });
}

function submitClue(s: GameState, playerId: string, text: unknown): Result {
  if ((s.phase !== 'clue1' && s.phase !== 'clue2') || !s.round) return fail('bad-phase');
  if (playerId !== s.round.callerId) return fail('not-caller');
  const n = s.phase === 'clue1' ? 1 : 2;
  // Online the typed clue is the only way to give it, so it must not be empty.
  const clue = checkClue(text, n, s.mode === 'online');
  if (clue === null) return fail('bad-clue');
  return ok(settle({ ...s, phase: n === 1 ? 'place1' : 'place2', round: { ...s.round, clues: [...s.round.clues, clue], done: [] } }));
}

function placePeg(s: GameState, playerId: string, cell: unknown): Result {
  const n = placingN(s);
  const round = s.round;
  if (n === null || !round) return fail('bad-phase');
  if (!has(s, playerId)) return fail('unknown-player');
  if (playerId === round.callerId) return fail('not-guesser');
  if (round.done.includes(playerId)) return fail('already-placed');
  if (s.settings.place === 'turns' && turnOf(s) !== playerId) return fail('not-your-turn');
  if (!isCell(gridOf(s.settings.cart), cell)) return fail('bad-cell');
  // Two pegs on one cell would score that cell twice for one player.
  if (round.pegs.some((p) => p.playerId === playerId && p.cell === cell)) return fail('own-cell');
  if (s.settings.stack === 'forbid' && round.pegs.some((p) => p.cell === cell)) return fail('cell-taken');
  return ok(settle({ ...s, round: { ...round, pegs: [...round.pegs, { playerId, n, cell }], done: [...round.done, playerId] } }));
}

/**
 * Placing together, a peg nobody else has seen may be taken back and placed again,
 * for as long as the phase is open (the last peg closes it).
 */
function unplace(s: GameState, playerId: string): Result {
  const n = placingN(s);
  const round = s.round;
  if (n === null || !round || s.settings.place !== 'together') return fail('bad-phase');
  if (!has(s, playerId)) return fail('unknown-player');
  if (playerId === round.callerId) return fail('not-guesser');
  if (!round.done.includes(playerId)) return fail('nothing-to-undo');
  return ok({
    ...s,
    round: { ...round, done: round.done.filter((id) => id !== playerId), pegs: round.pegs.filter((p) => !(p.playerId === playerId && p.n === n)) },
  });
}

function undo(s: GameState): Result {
  if (s.mode !== 'local') return fail('local-only');
  const n = placingN(s);
  const round = s.round;
  if (n === null || !round) return fail('bad-phase');
  const last = round.done[round.done.length - 1];
  if (last === undefined) return fail('nothing-to-undo');
  return ok({
    ...s,
    round: { ...round, done: round.done.slice(0, -1), pegs: round.pegs.filter((p) => !(p.playerId === last && p.n === n)) },
  });
}

function next(s: GameState, by: string): Result {
  if (!s.round) return fail('bad-phase');
  if (placingN(s) !== null) {
    if (s.mode !== 'local' || pending(s).length > 0) return fail('bad-phase');
    return ok(afterPlacing(s));
  }
  if (s.phase !== 'reveal') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  if (isFinal(s)) return ok({ ...s, phase: 'gameover', winners: leaders(s) });
  if (s.players.length < MIN_PLAYERS) return fail('need-players');
  const promoted: GameState = s.players.some((p) => p.pending) ? { ...s, players: s.players.map((p) => (p.pending ? { ...p, pending: false } : p)) } : s;
  return ok(settle(beginRound(promoted, promoted.round!.n + 1, nextCaller(promoted))));
}

function timeout(s: GameState, key: unknown): Result {
  const w = waiting(s);
  // A timer that fires after its turn is over must not hit the next one.
  if (!w || w.key !== key) return fail('stale');
  return ok(settle(expire(s)));
}

function skip(s: GameState, by: string): Result {
  if (!isHost(s, by)) return fail('not-host');
  if (!waiting(s)) return fail('bad-phase');
  return ok(settle(expire(s)));
}

function endGame(s: GameState, by: string): Result {
  if (!inGame(s.phase)) return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  return ok({ ...s, phase: 'gameover', winners: leaders(s) });
}

function again(s: GameState, by: string): Result {
  if (s.phase !== 'gameover') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  return ok({ ...s, phase: 'lobby', round: null, history: [], winners: [], players: s.players.map((p) => ({ ...p, score: 0, pending: false })) });
}

/** What may still happen while an online game is paused for lack of players. */
const WHILE_PAUSED: ReadonlySet<Action['type']> = new Set(['join', 'leave', 'kick', 'connect', 'disconnect', 'away', 'endGame']);

/** Apply one action. Never mutates `s`: a rejected action reports why and changes nothing. */
export function apply(s: GameState, a: Action): Result {
  if (isPaused(s) && !WHILE_PAUSED.has(a.type)) return fail('paused');
  switch (a.type) {
    case 'join':
      return join(s, a.playerId, a.name, a.shape, a.art, a.device, a.nextRound === true);
    case 'leave':
      return leave(s, a.playerId);
    case 'kick':
      return kick(s, a.by, a.playerId);
    case 'reorderSeat':
      return reorderSeat(s, a.by, a.playerId, a.to);
    case 'setTeam':
      return setTeam(s, a.by, a.playerId, a.team);
    case 'pickShape':
      return pickShape(s, a.playerId, a.shape);
    case 'setArt':
      return setArt(s, a.playerId, a.art);
    case 'connect':
      return setConnected(s, a.playerId, true);
    case 'disconnect':
      return setConnected(s, a.playerId, false);
    case 'away':
      return away(s, a.playerId);
    case 'setSettings':
      return setSettings(s, a.by, a.settings);
    case 'start':
      return start(s, a.by);
    case 'pickTarget':
      return pickTarget(s, a.playerId, a.index);
    case 'submitClue':
      return submitClue(s, a.playerId, a.text);
    case 'placePeg':
      return placePeg(s, a.playerId, a.cell);
    case 'unplace':
      return unplace(s, a.playerId);
    case 'undo':
      return undo(s);
    case 'next':
      return next(s, a.by);
    case 'timeout':
      return timeout(s, a.key);
    case 'skip':
      return skip(s, a.by);
    case 'endGame':
      return endGame(s, a.by);
    case 'again':
      return again(s, a.by);
    default:
      return fail('bad-phase');
  }
}

/** `apply` for callers that only want the state: a rejected action returns `s` itself. */
export function reduce(s: GameState, a: Action): GameState {
  const r = apply(s, a);
  return r.ok ? r.state : s;
}
