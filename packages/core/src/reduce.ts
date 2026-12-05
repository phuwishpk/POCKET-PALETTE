import { cellCount, gridOf, isCell } from './board';
import { MAX_PLAYERS, MIN_PLAYERS, checkClue, checkName, inGame, pending, placingN, sameName, turnOf } from './derive';
import { pickDistinct } from './rng';
import { isFinal, leaders, scoreRound } from './scoring';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings';
import { SHAPES } from './types';
import type { Action, ErrorCode, GameState, Mode, Player, Result, Settings, Shape } from './types';

const ok = (state: GameState): Result => ({ ok: true, state });
const fail = (error: ErrorCode): Result => ({ ok: false, error });

/** One shared device has no host: whoever holds it may press the button. */
const isHost = (s: GameState, by: string): boolean => s.mode === 'local' || s.hostId === by;

const freeShape = (players: Player[]): Shape => SHAPES.find((shape) => !players.some((p) => p.shape === shape)) ?? SHAPES[0];

/**
 * A new game in the lobby. Pass & Play seats its players here (ids p1..pn);
 * an online room starts empty and is filled by `join`. Throws on names that cannot be seated.
 */
export function createGame(o: {
  mode: Mode;
  seed: number;
  settings?: Partial<Settings>;
  players?: { name: string; shape?: Shape }[];
}): GameState {
  const players: Player[] = [];
  for (const [i, wanted] of (o.players ?? []).entries()) {
    if (players.length >= MAX_PLAYERS) throw new Error(`a game seats at most ${MAX_PLAYERS} players`);
    const name = checkName(wanted.name);
    if (name === null) throw new Error(`player ${i + 1} has no name`);
    if (players.some((p) => sameName(p.name, name))) throw new Error(`the name "${name}" is used twice`);
    const shape = wanted.shape && !players.some((p) => p.shape === wanted.shape) ? wanted.shape : freeShape(players);
    players.push({ id: `p${i + 1}`, name, shape, score: 0, connected: true, away: false });
  }
  return {
    v: 1,
    mode: o.mode,
    settings: normalizeSettings(o.settings ?? {}, DEFAULT_SETTINGS, o.mode),
    players,
    hostId: players[0]?.id ?? null,
    phase: 'lobby',
    round: null,
    winners: [],
    seed: o.seed >>> 0,
  };
}

function beginRound(s: GameState, n: number, callerId: string): GameState {
  const draw = pickDistinct(s.seed, cellCount(gridOf(s.settings.cart)), 3);
  return {
    ...s,
    seed: draw.seed,
    phase: 'pick',
    round: { n, callerId, resumeId: null, options: draw.values, target: null, clues: [], pegs: [], done: [], void: false, gains: null },
  };
}

/** The next caller in seating order, passing over anyone who is away. */
function nextCaller(s: GameState): string {
  const ids = s.players.map((p) => p.id);
  const round = s.round!;
  const resume = round.resumeId === null ? -1 : ids.indexOf(round.resumeId);
  const from = resume >= 0 ? resume : ids.indexOf(round.callerId) + 1;
  for (let k = 0; k < ids.length; k++) {
    const p = s.players[(from + k) % ids.length];
    if (!p.away) return p.id;
  }
  return s.players[from % ids.length].id;
}

/** Score the round once and show the result. */
function toReveal(s: GameState, voided: boolean): GameState {
  const scored: GameState = { ...s, round: { ...s.round!, void: voided } };
  const gains = scoreRound(scored);
  return {
    ...scored,
    phase: 'reveal',
    round: { ...scored.round!, gains },
    players: s.players.map((p) => ({ ...p, score: p.score + (gains[p.id] ?? 0) })),
  };
}

function afterPlacing(s: GameState): GameState {
  if (s.phase === 'place1' && s.settings.clues === 2) return { ...s, phase: 'clue2', round: { ...s.round!, done: [] } };
  return toReveal(s, false);
}

/** Move the game on past anything it no longer needs to wait for. */
function settle(s: GameState): GameState {
  // Online, the last peg ends the phase. On one device the phase stays open
  // until "next", so the last guesser can still take a mis-tap back.
  if (s.mode === 'online' && placingN(s) !== null && pending(s).length === 0) return afterPlacing(s);
  return s;
}

function start(s: GameState, by: string): Result {
  if (s.phase !== 'lobby') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  const ready = s.players.filter((p) => s.mode === 'local' || p.connected);
  if (ready.length < MIN_PLAYERS) return fail('need-players');
  const players = s.players.map((p) => ({ ...p, score: 0 }));
  const first = players.find((p) => !p.away) ?? players[0];
  return ok(settle(beginRound({ ...s, players, winners: [] }, 1, first.id)));
}

function pickTarget(s: GameState, playerId: string, index: number): Result {
  if (s.phase !== 'pick' || !s.round) return fail('bad-phase');
  if (playerId !== s.round.callerId) return fail('not-caller');
  if (index !== 0 && index !== 1 && index !== 2) return fail('bad-index');
  return ok({ ...s, phase: 'clue1', round: { ...s.round, target: s.round.options[index] } });
}

function submitClue(s: GameState, playerId: string, text: string): Result {
  if ((s.phase !== 'clue1' && s.phase !== 'clue2') || !s.round) return fail('bad-phase');
  if (playerId !== s.round.callerId) return fail('not-caller');
  const n = s.phase === 'clue1' ? 1 : 2;
  // Online the clue is the only way to say it, so it must not be empty.
  const clue = checkClue(text, n, s.mode === 'online');
  if (clue === null) return fail('bad-clue');
  return ok(settle({ ...s, phase: n === 1 ? 'place1' : 'place2', round: { ...s.round, clues: [...s.round.clues, clue], done: [] } }));
}

function placePeg(s: GameState, playerId: string, cell: number): Result {
  const n = placingN(s);
  const round = s.round;
  if (n === null || !round) return fail('bad-phase');
  if (!s.players.some((p) => p.id === playerId)) return fail('unknown-player');
  if (playerId === round.callerId) return fail('not-guesser');
  if (round.done.includes(playerId)) return fail('already-placed');
  if (s.settings.place === 'turns' && turnOf(s) !== playerId) return fail('not-your-turn');
  if (!isCell(gridOf(s.settings.cart), cell)) return fail('bad-cell');
  // Two pegs on one cell would score that cell twice for one player.
  if (round.pegs.some((p) => p.playerId === playerId && p.cell === cell)) return fail('own-cell');
  if (s.settings.stack === 'forbid' && round.pegs.some((p) => p.cell === cell)) return fail('cell-taken');
  return ok(settle({ ...s, round: { ...round, pegs: [...round.pegs, { playerId, n, cell }], done: [...round.done, playerId] } }));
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
  return ok(settle(beginRound(s, s.round.n + 1, nextCaller(s))));
}

function endGame(s: GameState, by: string): Result {
  if (!inGame(s.phase)) return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  return ok({ ...s, phase: 'gameover', winners: leaders(s) });
}

function again(s: GameState, by: string): Result {
  if (s.phase !== 'gameover') return fail('bad-phase');
  if (!isHost(s, by)) return fail('not-host');
  return ok({ ...s, phase: 'lobby', round: null, winners: [], players: s.players.map((p) => ({ ...p, score: 0 })) });
}

/** Apply one action. Never mutates `s`: a rejected action reports why and changes nothing. */
export function apply(s: GameState, a: Action): Result {
  switch (a.type) {
    case 'start':
      return start(s, a.by);
    case 'pickTarget':
      return pickTarget(s, a.playerId, a.index);
    case 'submitClue':
      return submitClue(s, a.playerId, a.text);
    case 'placePeg':
      return placePeg(s, a.playerId, a.cell);
    case 'undo':
      return undo(s);
    case 'next':
      return next(s, a.by);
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
