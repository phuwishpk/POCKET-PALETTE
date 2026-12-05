import { cellOf, createGame, gridOf, reduce, viewFor } from '@pocket-palette/core';
import type { Action, GameState, Settings, View } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { nextCallerId, revealRows, ringAt, scoresBefore, standings, stepScores } from '../src/play/summary';

const M = gridOf('M');
const TARGET = cellOf(M, 10, 5);

function play(s: GameState, ...actions: Action[]): GameState {
  for (const a of actions) {
    const next = reduce(s, a);
    if (next === s) throw new Error(`${a.type} was rejected`);
    s = next;
  }
  return s;
}

/** MALI calls; TON and FAH guess. The target is K6 (column 11, row F). */
function started(settings?: Partial<Settings>): GameState {
  const s = play(createGame({ mode: 'local', seed: 1, settings, players: [{ name: 'MALI' }, { name: 'TON' }, { name: 'FAH' }] }), { type: 'start', by: 'p1' });
  return { ...s, round: { ...s.round!, options: [TARGET, 0, 1] } };
}

/** TON: on target, then two away. FAH: next to it, then nowhere near. */
function revealed(): View {
  const s = play(
    started(),
    { type: 'pickTarget', playerId: 'p1', index: 0 },
    { type: 'submitClue', playerId: 'p1', text: '' },
    { type: 'placePeg', playerId: 'p2', cell: TARGET },
    { type: 'placePeg', playerId: 'p3', cell: cellOf(M, 11, 5) },
    { type: 'next', by: 'p1' },
    { type: 'submitClue', playerId: 'p1', text: '' },
    { type: 'placePeg', playerId: 'p2', cell: cellOf(M, 12, 5) },
    { type: 'placePeg', playerId: 'p3', cell: cellOf(M, 20, 0) },
    { type: 'next', by: 'p1' },
  );
  expect(s.phase).toBe('reveal');
  return viewFor(s, null);
}

test('distance from the target names the ring', () => {
  expect([0, 1, 2, 3, 9].map(ringAt)).toEqual(['bull', 'near', 'far', 'miss', 'miss']);
});

test('the reveal lists what every peg earned, best total first', () => {
  const rows = revealRows(revealed());
  expect(rows.map((r) => [r.player.name, r.caller, r.rings, r.close, r.gain, r.player.score])).toEqual([
    ['TON', false, ['bull', 'far'], 0, 6, 6],
    ['FAH', false, ['near', 'miss'], 0, 3, 3],
    ['MALI', true, [], 2, 2, 2],
  ]);
});

test('a guesser who was skipped has no pegs to list', () => {
  const s = play(
    started({ clues: 1 }),
    { type: 'pickTarget', playerId: 'p1', index: 0 },
    { type: 'submitClue', playerId: 'p1', text: '' },
    { type: 'placePeg', playerId: 'p2', cell: TARGET },
    { type: 'skip', by: 'p1' },
    { type: 'next', by: 'p1' },
  );
  const rows = revealRows(viewFor(s, null));
  expect(rows.find((r) => r.player.name === 'FAH')).toMatchObject({ rings: [], gain: 0 });
  expect(rows.find((r) => r.player.name === 'TON')).toMatchObject({ rings: ['bull'], gain: 5 });
});

test('a round that was called off pays nobody and lists no rings', () => {
  const online = play(
    createGame({ mode: 'online', seed: 1 }),
    { type: 'join', playerId: 'a', name: 'MALI' },
    { type: 'join', playerId: 'b', name: 'TON' },
    { type: 'join', playerId: 'c', name: 'FAH' },
    { type: 'start', by: 'a' },
    { type: 'pickTarget', playerId: 'a', index: 0 },
    { type: 'skip', by: 'a' }, // no first clue: the round is void
  );
  const v = viewFor(online, null);
  expect(v.round!.void).toBe(true);
  expect(revealRows(v).every((r) => r.gain === 0 && r.rings.length === 0 && r.close === 0)).toBe(true);
});

test('before the reveal there is nothing to list', () => {
  expect(revealRows(viewFor(started(), null))).toEqual([]);
});

test('the next caller is the next seat, and the last seat hands back to the first', () => {
  const v = revealed();
  expect(nextCallerId(v)).toBe('p2');
  expect(nextCallerId({ ...v, round: { ...v.round!, callerId: 'p3' } })).toBe('p1');
  const away = { ...v, players: v.players.map((p) => (p.id === 'p2' ? { ...p, away: true } : p)) };
  expect(nextCallerId(away)).toBe('p3');
  expect(nextCallerId({ ...v, round: null })).toBeNull();
});

test('standings share a place between equal scores', () => {
  const v = revealed();
  const players = [
    { ...v.players[0]!, score: 7 },
    { ...v.players[1]!, score: 12 },
    { ...v.players[2]!, score: 7 },
  ];
  expect(standings(players).map((s) => [s.player.name, s.place])).toEqual([
    ['TON', 1],
    ['MALI', 2],
    ['FAH', 2],
  ]);
  const four = [...players, { ...v.players[0]!, id: 'p4', name: 'BOSS', score: 3 }];
  expect(standings(four).map((s) => s.place)).toEqual([1, 2, 2, 4]);
});

test('pawns walk from the old score to the new one, one cell at a time', () => {
  const v = revealed();
  const before = scoresBefore(v);
  expect(before).toEqual({ p1: 0, p2: 0, p3: 0 });
  const final = { p1: 2, p2: 6, p3: 3 };
  let shown = before;
  const frames: number[][] = [];
  for (let guard = 0; guard < 20; guard++) {
    const next = stepScores(shown, final);
    if (next === null) break;
    shown = next;
    frames.push([shown.p1!, shown.p2!, shown.p3!]);
  }
  expect(frames).toEqual([
    [1, 1, 1],
    [2, 2, 2],
    [2, 3, 3],
    [2, 4, 3],
    [2, 5, 3],
    [2, 6, 3],
  ]);
  expect(stepScores(final, final)).toBeNull();
  // A score never walks backwards: a player who left the list is dropped, not rewound.
  expect(stepScores({ p1: 5 }, { p1: 2 })).toEqual({ p1: 2 });
});
