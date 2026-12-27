import { expect, test } from 'vitest';
import { turnOf, viewFor, waiting } from '../src/index.ts';
import type { Action } from '../src/index.ts';
import { err, localGame, onlineGame, onlineToPlace1, place, run, toPlace1 } from './helpers.ts';

const unplace = (playerId: string): Action => ({ type: 'unplace', playerId });

/** Four online players placing in secret: caller `a`, guessers `b`, `c`, `d`, first pegs due. */
const secret = () => onlineToPlace1(onlineGame(4, { place: 'together' }));

test('a peg placed in secret can be taken back until the last one lands', () => {
  let s = run(secret(), place('b', 5));
  // The others see that b has placed, never where.
  expect(viewFor(s, 'c').round!.pegs).toEqual([]);
  expect(viewFor(s, 'c').round!.done).toEqual(['b']);

  s = run(s, unplace('b'));
  expect(s.round!.pegs).toEqual([]);
  expect(s.round!.done).toEqual([]);
  expect(s.phase).toBe('place1');
  expect(viewFor(s, 'b').round!.pegs).toEqual([]);

  // The last peg ends the phase: from then on nothing can be moved.
  s = run(s, place('b', 9), place('c', 9), place('d', 1));
  expect(s.phase).toBe('clue2');
  expect(s.round!.pegs).toEqual([
    { playerId: 'b', n: 1, cell: 9 },
    { playerId: 'c', n: 1, cell: 9 },
    { playerId: 'd', n: 1, cell: 1 },
  ]);
  expect(err(s, unplace('b'))).toBe('bad-phase');
});

test('taking back the second peg leaves the first one standing', () => {
  let s = run(secret(), place('b', 5), place('c', 6), place('d', 7), { type: 'submitClue', playerId: 'a', text: 'deep sea' });
  expect(s.phase).toBe('place2');
  s = run(s, place('b', 8), place('c', 9), unplace('b'));
  expect(s.round!.pegs.filter((peg) => peg.playerId === 'b')).toEqual([{ playerId: 'b', n: 1, cell: 5 }]);
  expect(s.round!.done).toEqual(['c']);
  // The cell of the first peg is still closed to the second.
  expect(err(s, place('b', 5))).toBe('own-cell');
  expect(run(s, place('b', 8)).round!.done).toEqual(['c', 'b']);
});

test('taking a peg back is refused where it does not belong', () => {
  const s = secret();
  expect(err(s, unplace('b'))).toBe('nothing-to-undo');
  expect(err(s, unplace('a'))).toBe('not-guesser');
  expect(err(s, unplace('zz'))).toBe('unknown-player');
  // Turn by turn the next player has already seen the peg.
  expect(err(run(onlineToPlace1(onlineGame(4)), place('b', 5)), unplace('b'))).toBe('bad-phase');
  // One shared device has its own way back ("undo").
  expect(err(run(toPlace1(localGame(4)), place('p2', 5)), unplace('p2'))).toBe('bad-phase');
  // Outside the placing phases there is no peg to take.
  expect(err(onlineGame(4, { place: 'together' }), unplace('b'))).toBe('bad-phase');
});

test('a refused take-back changes nothing', () => {
  const s = run(secret(), place('b', 5));
  const before = JSON.stringify(s);
  expect(err(s, unplace('c'))).toBe('nothing-to-undo');
  expect(JSON.stringify(s)).toBe(before);
});

test('the wait is the same before and after a peg is taken back, so the clock runs on', () => {
  const s = run(secret(), place('b', 5));
  const back = run(s, unplace('b'));
  expect(viewFor(back, 'b').waiting).toEqual({ key: '1:place1:*', kind: 'place', ids: ['b', 'c', 'd'], seconds: 30 });
  expect(viewFor(s, 'b').waiting!.key).toBe('1:place1:*');
});

test('together on one shared device: passed round in turn, and no peg is shown until the phase is closed', () => {
  let s = toPlace1(localGame(4, { place: 'together' }));
  const shown = () => viewFor(s, null).round!;
  expect(turnOf(s)).toBe('p2');
  expect(waiting(s)).toEqual({ key: '1:place1:p2', kind: 'place', ids: ['p2'], seconds: 30 });
  expect(err(s, place('p3', 5))).toBe('not-your-turn');

  s = run(s, place('p2', 5));
  expect(shown()).toMatchObject({ pegs: [], done: ['p2'], turnId: 'p3' });
  // Out of time passes over one player, not the whole table.
  s = run(s, { type: 'timeout', key: '1:place1:p3' });
  expect(turnOf(s)).toBe('p4');
  // The way back is "undo", as in any game on one device.
  expect(err(s, { type: 'unplace', playerId: 'p2' })).toBe('bad-phase');
  s = run(s, { type: 'undo' }, place('p3', 5), place('p4', 6));
  expect(shown().pegs).toEqual([]);

  s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('clue2');
  expect(shown().pegs).toHaveLength(3);
  s = run(s, { type: 'submitClue', playerId: 'p1', text: '' }, place('p2', 9));
  expect(shown().pegs.map((peg) => peg.n)).toEqual([1, 1, 1]);
});

test('one shared device can forbid sharing a cell, in turn or together', () => {
  for (const how of ['turns', 'together'] as const) {
    const s = run(toPlace1(localGame(4, { place: how, stack: 'forbid' })), place('p2', 5));
    expect(err(s, place('p3', 5)), how).toBe('cell-taken');
    expect(err(s, place('p3', 6)), how).toBeNull();
  }
});

test('together, a device that seats several shows none of their pegs: they all look at it', () => {
  let s = run(secret(), place('b', 5));
  expect(viewFor(s, ['b']).round!.pegs).toEqual([{ playerId: 'b', n: 1, cell: 5 }]);
  expect(viewFor(s, ['b', 'c']).round!.pegs).toEqual([]);
  s = run(s, place('c', 6), place('d', 7));
  expect(viewFor(s, ['b', 'c']).round!.pegs).toHaveLength(3);
});
