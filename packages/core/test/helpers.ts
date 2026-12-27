import { apply, cellOf, createGame, gridOf } from '../src/index.ts';
import type { Action, ErrorCode, GameState, Settings } from '../src/index.ts';

export const NAMES = ['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KAO', 'ARM', 'MINT'];

/** Apply actions in order; any rejection fails the test with the reason. */
export function run(s: GameState, ...actions: Action[]): GameState {
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type} was rejected: ${r.error}`);
    s = r.state;
  }
  return s;
}

/** The error code an action is rejected with, or null when it is accepted. */
export function err(s: GameState, a: Action): ErrorCode | null {
  const r = apply(s, a);
  return r.ok ? null : r.error;
}

/** A started Pass & Play game: players p1..pn, phase `pick`, caller p1. */
export function localGame(n: number, settings?: Partial<Settings>): GameState {
  const s = createGame({ mode: 'local', seed: 1, settings, players: NAMES.slice(0, n).map((name) => ({ name })) });
  return run(s, { type: 'start', by: 'p1' });
}

/** An online room still in the lobby: players a, b, c... (names from NAMES), host `a`. */
export function onlineLobby(n: number, settings?: Partial<Settings>): GameState {
  let s = createGame({ mode: 'online', seed: 1 });
  for (let i = 0; i < n; i++) s = run(s, { type: 'join', playerId: 'abcdefghij'[i], name: NAMES[i] });
  return settings ? run(s, { type: 'setSettings', by: 'a', settings }) : s;
}

/** A started online room: players a, b, c... (names from NAMES), host and first caller `a`. */
export function onlineGame(n: number, settings?: Partial<Settings>): GameState {
  return run(onlineLobby(n, settings), { type: 'start', by: 'a' });
}

/** Caller `a` picks the first option and gives clue 1 in an online room. */
export function onlineToPlace1(s: GameState): GameState {
  return run(s, { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' });
}

/** Force the first target option to be the cell at column `c`, row `r`. */
export function aimAt(s: GameState, c: number, r: number): GameState {
  const options = s.round!.options.slice();
  options[0] = cellOf(gridOf(s.settings.cart), c, r);
  return { ...s, round: { ...s.round!, options } };
}

/** Caller picks the cell at (c, r) as target and gives clue 1: the game is ready for first pegs. */
export function toPlace1(s: GameState, c = 10, r = 5): GameState {
  const caller = s.round!.callerId;
  return run(aimAt(s, c, r), { type: 'pickTarget', playerId: caller, index: 0 }, { type: 'submitClue', playerId: caller, text: 'ทะเล' });
}

export const place = (playerId: string, cell: number): Action => ({ type: 'placePeg', playerId, cell });

/** Recursively freeze, so any in-place mutation throws. */
export function deepFreeze<T>(x: T): T {
  if (x !== null && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}
