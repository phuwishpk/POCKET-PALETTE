import { expect, test } from 'vitest';
import { turnOf, waiting } from '../src/index.ts';
import { err, localGame, onlineGame, onlineToPlace1, place, run, toPlace1 } from './helpers.ts';

test('waits and durations', () => {
  let s = onlineGame(4);
  expect(waiting(s)).toEqual({ key: '1:pick:*', kind: 'pick', ids: ['a'], seconds: 30 });
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 });
  expect(waiting(s)).toMatchObject({ key: '1:clue1:*', kind: 'clue', ids: ['a'], seconds: 60 });
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'sea' });
  expect(waiting(s)).toEqual({ key: '1:place1:b', kind: 'place', ids: ['b'], seconds: 30 });
  expect(waiting(onlineToPlace1(onlineGame(4, { timer: 60 })))!.seconds).toBe(60);
  expect(waiting(run(onlineGame(4, { timer: 60 }), { type: 'pickTarget', playerId: 'a', index: 0 }))!.seconds).toBe(120);
});

test('TIMER off means no countdown anywhere', () => {
  let s = onlineGame(4, { timer: 0 });
  expect(waiting(s)!.seconds).toBeNull();
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 });
  expect(waiting(s)!.seconds).toBeNull();
  expect(waiting(run(s, { type: 'submitClue', playerId: 'a', text: 'sea' }))!.seconds).toBeNull();
});

test('one shared device: only placing is timed, and nothing is awaited once everyone placed', () => {
  let s = localGame(3);
  expect(waiting(s)).toMatchObject({ kind: 'pick', seconds: null });
  s = toPlace1(s);
  expect(waiting(s)).toEqual({ key: '1:place1:p2', kind: 'place', ids: ['p2'], seconds: 30 });
  s = run(s, { type: 'timeout', key: '1:place1:p2' });
  expect(turnOf(s)).toBe('p3');
  s = run(s, place('p3', 4));
  expect(s.phase).toBe('place1');
  expect(waiting(s)).toBeNull();
  expect(run(s, { type: 'undo' }).round!.pegs).toEqual([]);
});

test('nothing is awaited in the lobby, at reveal or after the game', () => {
  let s = onlineGame(4);
  s = run(s, { type: 'timeout', key: '1:pick:*' }, { type: 'timeout', key: '1:clue1:*' });
  expect(s.phase).toBe('reveal');
  expect(waiting(s)).toBeNull();
  expect(err(s, { type: 'skip', by: 'a' })).toBe('bad-phase');
  expect(waiting(run(s, { type: 'endGame', by: 'a' }))).toBeNull();
});

test('timeouts', () => {
  let s = onlineGame(4);
  expect(err(s, { type: 'timeout', key: '1:clue1:*' })).toBe('stale');
  s = run(s, { type: 'timeout', key: '1:pick:*' });
  expect(s.phase).toBe('clue1');
  expect(s.round!.options).toContain(s.round!.target);
  const v = run(s, { type: 'timeout', key: '1:clue1:*' });
  expect(v.phase).toBe('reveal');
  expect(v.round!.void).toBe(true);
  expect(v.players.every((p) => p.score === 0)).toBe(true);
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'sea' }, { type: 'timeout', key: '1:place1:b' });
  expect(turnOf(s)).toBe('c');
  expect(s.round!.pegs).toEqual([]);
  expect(err(s, { type: 'timeout', key: '1:place1:b' })).toBe('stale'); // a late timer for a turn that is over
  s = run(s, place('c', 5), place('d', 5));
  expect(s.phase).toBe('clue2'); // online: the last peg closes the phase by itself
  s = run(s, { type: 'timeout', key: '1:clue2:*' });
  expect(s.phase).toBe('reveal');
  expect(s.round!.void).toBe(false);
  expect(s.round!.pegs).toHaveLength(2);
});

test('skip is host-only and works with TIMER off', () => {
  const s = onlineToPlace1(onlineGame(4, { timer: 0 }));
  expect(err(s, { type: 'skip', by: 'b' })).toBe('not-host');
  expect(turnOf(run(s, { type: 'skip', by: 'a' }))).toBe('c');
});

test('together: hidden race, one deadline, stacking always allowed', () => {
  let s = onlineToPlace1(onlineGame(4, { place: 'together', stack: 'forbid' }));
  expect(waiting(s)).toMatchObject({ key: '1:place1:*', kind: 'place', ids: ['b', 'c', 'd'], seconds: 30 });
  expect(turnOf(s)).toBeNull();
  s = run(s, place('d', 7), place('b', 7));
  expect(waiting(s)!.ids).toEqual(['c']);
  expect(err(s, place('b', 8))).toBe('already-placed');
  s = run(s, { type: 'timeout', key: '1:place1:*' });
  expect(s.phase).toBe('clue2');
  expect(s.round!.pegs).toHaveLength(2);
});

test('STACK forbid blocks any occupied cell, in both placing phases', () => {
  let s = onlineToPlace1(onlineGame(4, { stack: 'forbid' }));
  s = run(s, place('b', 7));
  expect(err(s, place('c', 7))).toBe('cell-taken');
  s = run(s, place('c', 8), place('d', 9), { type: 'submitClue', playerId: 'a', text: 'deep sea' });
  expect(err(s, place('b', 9))).toBe('cell-taken'); // d's first peg still holds the cell
  expect(err(s, place('b', 7))).toBe('own-cell');
  expect(err(s, place('b', 10))).toBeNull();
});
