import { expect, test } from 'vitest';
import { HANDOFF_SECONDS, PICK_SECONDS, createGame, turnOf, waiting } from '../src/index.ts';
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

test('together: hidden race, one deadline', () => {
  let s = onlineToPlace1(onlineGame(4, { place: 'together' }));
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

test('together with STACK forbid: the first to a cell has it, and whoever comes second is asked for another', () => {
  let s = onlineToPlace1(onlineGame(4, { place: 'together', stack: 'forbid' }));
  s = run(s, place('d', 7));
  expect(err(s, place('b', 7))).toBe('cell-taken');
  s = run(s, place('b', 8));
  // A peg taken back frees its cell.
  s = run(s, { type: 'unplace', playerId: 'd' });
  expect(err(s, place('c', 8))).toBe('cell-taken');
  expect(run(s, place('c', 7)).round!.pegs).toHaveLength(2);
});

test('together, everyone on one device in a room gets a turn of the clock', () => {
  let s = createGame({ mode: 'online', seed: 7 });
  s = run(
    s,
    { type: 'join', playerId: 's1', device: 's1', name: 'MALI' },
    { type: 'join', playerId: 's2', device: 's2', name: 'BOSS' },
    { type: 'join', playerId: 's3', device: 's2', name: 'TON' },
    { type: 'join', playerId: 's4', device: 's2', name: 'FAH' },
    { type: 'setSettings', by: 's1', settings: { place: 'together', timer: 30 } },
    { type: 'start', by: 's1' },
    { type: 'pickTarget', playerId: 's1', index: 0 },
    { type: 'submitClue', playerId: 's1', text: 'sea' },
  );
  // Three guessers pass one device round: three times thirty seconds, however many have placed by now.
  expect(waiting(s)).toEqual({ key: '1:place1:*', kind: 'place', ids: ['s2', 's3', 's4'], seconds: 90 });
  expect(waiting(run(s, place('s3', 4)))).toEqual({ key: '1:place1:*', kind: 'place', ids: ['s2', 's4'], seconds: 90 });
});

test('a shared device in an online room keeps the rules the host chose, and gives its caller +15s for handoff', () => {
  let s = createGame({ mode: 'online', seed: 7 });
  s = run(
    s,
    { type: 'join', playerId: 's1', device: 's1', name: 'MALI' },
    { type: 'join', playerId: 's4', device: 's4', name: 'BOSS' },
    { type: 'setSettings', by: 's1', settings: { place: 'together', stack: 'forbid', timer: 30, clues: 1 } },
    // Somebody else sits down at s1's device: nothing the host has set moves.
    { type: 'join', playerId: 's2', device: 's1', name: 'TON' },
    { type: 'join', playerId: 's3', device: 's1', name: 'FAH' },
  );
  expect(s.settings).toMatchObject({ place: 'together', stack: 'forbid' });
  s = run(s, { type: 'setSettings', by: 's1', settings: { place: 'turns' } });
  expect(s.settings).toMatchObject({ place: 'turns', stack: 'forbid' });

  // s1 shares a device: pick gets 30 + 15 = 45s, clue gets 60 + 15 = 75s, placing stays 30s.
  s = run(s, { type: 'start', by: 's1' });
  expect(waiting(s)).toMatchObject({ kind: 'pick', ids: ['s1'], seconds: PICK_SECONDS + HANDOFF_SECONDS });
  s = run(s, { type: 'pickTarget', playerId: 's1', index: 0 });
  expect(waiting(s)).toMatchObject({ kind: 'clue', ids: ['s1'], seconds: 60 + HANDOFF_SECONDS });
  s = run(s, { type: 'submitClue', playerId: 's1', text: 'ทะเล' });
  expect(waiting(s)).toMatchObject({ kind: 'place', ids: ['s4'], seconds: 30 });

  // Next round s4 (alone on their own device) calls: pick is 30s and clue is 60s.
  s = run(s, place('s4', 1), place('s2', 2), place('s3', 3), { type: 'next', by: 's1' });
  expect(s.round!.callerId).toBe('s4');
  expect(waiting(s)).toMatchObject({ kind: 'pick', ids: ['s4'], seconds: PICK_SECONDS });
  s = run(s, { type: 'pickTarget', playerId: 's4', index: 0 });
  expect(waiting(s)).toMatchObject({ kind: 'clue', ids: ['s4'], seconds: 60 });
});
