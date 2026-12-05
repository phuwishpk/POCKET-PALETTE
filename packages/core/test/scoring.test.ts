import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, cellOf, gridOf, isFinal, leaders, pegPoints } from '../src/index.ts';
import { localGame, place, run, toPlace1 } from './helpers.ts';

const g = gridOf('M');

test('points by ring', () => {
  expect([0, 1, 2, 3, 9].map((d) => pegPoints(DEFAULT_SETTINGS, d))).toEqual([5, 3, 1, 0, 0]);
  expect([0, 1, 2, 3].map((d) => pegPoints({ ...DEFAULT_SETTINGS, bull: 9, near: 4, far: 2 }, d))).toEqual([9, 4, 2, 0]);
});

test('edge target: rings are clipped, never wrap', () => {
  let s = toPlace1(localGame(3), 0, 0);
  s = run(s, place('p2', cellOf(g, 23, 0)), place('p3', cellOf(g, 1, 1)), { type: 'next', by: 'p1' });
  s = run(s, { type: 'submitClue', playerId: 'p1', text: '' }, place('p2', cellOf(g, 0, 11)), place('p3', cellOf(g, 2, 2)), { type: 'next', by: 'p1' });
  expect(s.round!.gains).toEqual({ p1: 1, p2: 0, p3: 4 });
});

test('the caller bonus follows the CALLER setting', () => {
  for (const [caller, expected] of [[0, 0], [2, 4]] as const) {
    let s = toPlace1(localGame(3, { caller, clues: 1 }));
    s = run(s, place('p2', s.round!.target!), place('p3', cellOf(g, 11, 6)), { type: 'next', by: 'p1' });
    expect(s.round!.gains).toEqual({ p1: expected, p2: 5, p3: 3 });
  }
});

test('scores above GOAL still decide the winner', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = { ...s, players: s.players.map((p, i) => ({ ...p, score: [3, 9, 9][i] })) };
  s = run(s, place('p2', s.round!.target!), place('p3', cellOf(g, 12, 5)), { type: 'next', by: 'p1' });
  expect(s.players.map((p) => p.score)).toEqual([4, 14, 10]);
  expect(isFinal(s)).toBe(true);
  expect(leaders(s)).toEqual(['p2']);
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('gameover');
  expect(s.winners).toEqual(['p2']);
});

test('tie at the top plays another round', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = { ...s, players: s.players.map((p, i) => ({ ...p, score: [0, 9, 9][i] })) };
  s = run(s, place('p2', cellOf(g, 12, 5)), place('p3', cellOf(g, 8, 5)), { type: 'next', by: 'p1' });
  expect(s.players.map((p) => p.score)).toEqual([0, 10, 10]);
  expect(isFinal(s)).toBe(false);
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('pick');
  expect(s.round!.n).toBe(2);
});

test('nobody at GOAL yet means the game goes on', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = run(s, place('p2', s.round!.target!), place('p3', cellOf(g, 20, 0)), { type: 'next', by: 'p1' });
  expect(isFinal(s)).toBe(false);
  expect(leaders(s)).toEqual(['p2']);
});
