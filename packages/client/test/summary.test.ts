import { apply, cellOf, createGame, gridOf, reduce, viewFor } from '@pocket-palette/core';
import type { Action, GameState, Settings, View } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { aimCopy, awardsOf, placeProblem, revealRows, ringAt, scoresBefore, seatStates, standings, stepScores } from '../src/play/summary';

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

/** An online table of four whose game has just begun: MALI (a) is to choose a colour. */
function seated(settings?: Partial<Settings>): GameState {
  let s = createGame({ mode: 'online', seed: 1 });
  for (const [playerId, name] of Object.entries({ a: 'MALI', b: 'TON', c: 'FAH', d: 'BOSS' })) s = play(s, { type: 'join', playerId, name });
  if (settings) s = play(s, { type: 'setSettings', by: 'a', settings });
  return play(s, { type: 'start', by: 'a' });
}

/** The same table at its first pegs. */
const placing = (settings?: Partial<Settings>): GameState => play(seated(settings), { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' });

const peg = (playerId: string, cell: number): Action => ({ type: 'placePeg', playerId, cell });

test('a peg the table already shows to be in the way is refused before it is sent, as the rules would', () => {
  const rules = (s: GameState, a: Action): string | null => {
    const r = apply(s, a);
    return r.ok ? null : r.error;
  };
  const check = (s: GameState, who: string, cell: number, want: string | null): void => {
    expect(placeProblem(viewFor(s, who), cell)).toBe(want);
    expect(rules(s, peg(who, cell))).toBe(want);
  };
  // Pegs may share a cell: only one's own first peg is in the way.
  let s = play(placing(), peg('b', 9), peg('c', 9), peg('d', 9), { type: 'submitClue', playerId: 'a', text: 'deep' });
  check(s, 'b', 9, 'own-cell');
  check(s, 'b', 10, null);
  // One peg a cell: anybody's is.
  s = play(placing({ stack: 'forbid' }), peg('b', 9));
  check(s, 'c', 9, 'cell-taken');
  check(s, 'c', 10, null);
  s = play(s, peg('c', 10), peg('d', 11), { type: 'submitClue', playerId: 'a', text: 'deep' });
  check(s, 'b', 9, 'own-cell');
  check(s, 'b', 10, 'cell-taken');
  // Someone looking on places nothing, and is told nothing.
  expect(placeProblem(viewFor(s, null), 9)).toBeNull();

  // Shared device: placeProblem checks the active seat on that device, not always view.you (yours[0]).
  const sharedView = viewFor(s, ['b', 'c']);
  expect(sharedView.you).toBe('b');
  expect(placeProblem(sharedView, 9, 'b')).toBe('own-cell');
  expect(placeProblem(sharedView, 10, 'c')).toBe('own-cell');
});

test('what each player is doing: calling, placing now, done, or waiting', () => {
  const states = (s: GameState): string[] => seatStates(viewFor(s, null)).map(({ player, state }) => `${player.name} ${state}`);
  // While the caller works nobody places.
  expect(states(seated())).toEqual(['MALI caller', 'TON next', 'FAH next', 'BOSS next']);
  // In turn: one player at a time.
  let s = placing();
  expect(states(s)).toEqual(['MALI caller', 'TON now', 'FAH next', 'BOSS next']);
  s = play(s, peg('b', 9));
  expect(states(s)).toEqual(['MALI caller', 'TON done', 'FAH now', 'BOSS next']);
  // Together: everyone who has not placed is placing.
  s = play(placing({ place: 'together' }), peg('c', 9));
  expect(states(s)).toEqual(['MALI caller', 'TON now', 'FAH done', 'BOSS now']);
  // A game that waits for players keeps the turn where it was.
  s = play(placing(), { type: 'disconnect', playerId: 'a' }, { type: 'disconnect', playerId: 'c' }, { type: 'disconnect', playerId: 'd' });
  expect(viewFor(s, null).paused).toBe(true);
  expect(states(s)).toEqual(['MALI caller', 'TON now', 'FAH next', 'BOSS next']);
  // No round, nothing to say.
  expect(seatStates({ ...viewFor(s, null), round: null })).toEqual([]);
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

test('aiming at your own first peg warns with own-cell and does not offer to stack', () => {
  const s = play(
    started(),
    { type: 'pickTarget', playerId: 'p1', index: 0 },
    { type: 'submitClue', playerId: 'p1', text: '' },
    { type: 'placePeg', playerId: 'p2', cell: TARGET },
    { type: 'placePeg', playerId: 'p3', cell: TARGET + 1 },
    { type: 'next', by: 'p1' },
    { type: 'submitClue', playerId: 'p1', text: '' },
  );
  const v = viewFor(s, null);
  expect(aimCopy(v, 'p2', null)).toEqual({ button: 'play.place', hint: 'play.aim.none' });
  expect(aimCopy(v, 'p2', TARGET)).toEqual({ button: 'play.place', hint: 'err.own-cell' });
  expect(aimCopy(v, 'p2', TARGET + 1)).toEqual({ button: 'play.place.stack', hint: 'play.aim.shared' });
  expect(aimCopy(v, 'p2', TARGET + 2)).toEqual({ button: 'play.place', hint: 'play.aim.free' });

  const forbid = viewFor({ ...s, settings: { ...s.settings, stack: 'forbid' } }, null);
  expect(aimCopy(forbid, 'p2', TARGET)).toEqual({ button: 'play.place', hint: 'err.own-cell' });
  expect(aimCopy(forbid, 'p2', TARGET + 1)).toEqual({ button: 'play.place', hint: 'play.aim.taken' });
  expect(aimCopy(forbid, 'p2', TARGET + 2)).toEqual({ button: 'play.place', hint: 'play.aim.one' });
  // Placing together, nobody can say that a cell is free: the peg on it would not be shown.
  const race = viewFor({ ...s, settings: { ...s.settings, stack: 'forbid', place: 'together' } }, null);
  expect(aimCopy(race, 'p2', TARGET + 2)).toEqual({ button: 'play.place', hint: 'play.aim.race' });
});

test('awardsOf computes sharpshooter, mind reader, and close call from round history', () => {
  const v = revealed();
  // In revealed(), p1 called TARGET; p2 hit bull (TARGET) + far; p3 hit near (TARGET + 1) + miss.
  const awards = awardsOf(v);
  expect(awards.map((a) => [a.kind, a.player.name, a.count])).toEqual([
    ['bull', 'TON', 1],
    ['caller', 'MALI', 2],
    ['near', 'FAH', 1],
  ]);
  expect(awardsOf({ ...v, history: [] })).toEqual([]);
});
