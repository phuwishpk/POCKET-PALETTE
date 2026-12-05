import { apply, cellOf, createGame, gridOf } from '../src/index';
import type { Action, ErrorCode, GameState, Settings } from '../src/index';

export const NAMES = ['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KAO'];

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
