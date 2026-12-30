import { expect, test } from 'vitest';
import { createGame, isPaused, turnOf, waiting } from '../src/index.ts';
import { NAMES, err, localGame, onlineGame, onlineToPlace1, place, run } from './helpers.ts';

test('joining', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  expect(s.hostId).toBeNull();
  s = run(s, { type: 'join', playerId: 'a', name: 'MALI', shape: 'gem' }, { type: 'join', playerId: 'b', name: 'TON', shape: 'gem' });
  expect(s.hostId).toBe('a');
  expect(s.players.map((p) => p.shape)).toEqual(['gem', 'orb']);
  expect(s.players[1]).toEqual({ id: 'b', name: 'TON', shape: 'orb', art: null, device: 'b', team: null, pending: false, score: 0, connected: true, away: false });
  expect(err(s, { type: 'join', playerId: 'a', name: 'AGAIN' })).toBe('already-joined');
  expect(err(s, { type: 'join', playerId: 'c', name: 'mali' })).toBe('name-taken');
  expect(err(s, { type: 'join', playerId: 'c', name: ' ' })).toBe('name-invalid');
  expect(err(s, { type: 'pickShape', playerId: 'b', shape: 'gem' })).toBe('shape-taken');
  expect(err(s, { type: 'pickShape', playerId: 'b', shape: 'star' as never })).toBe('shape-taken');
  expect(run(s, { type: 'pickShape', playerId: 'b', shape: 'ring' }).players[1].shape).toBe('ring');
  expect(err(s, { type: 'setSettings', by: 'b', settings: { goal: 40 } })).toBe('not-host');
  expect(run(s, { type: 'setSettings', by: 'a', settings: { goal: 40 } }).settings.goal).toBe(40);
  expect(err(onlineGame(10), { type: 'join', playerId: 'z', name: 'ZED' })).toBe('in-game');
  expect(err(onlineGame(3), { type: 'setSettings', by: 'a', settings: { goal: 40 } })).toBe('bad-phase');
});

test('room holds 10', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  NAMES.forEach((name, i) => {
    s = run(s, { type: 'join', playerId: 'abcdefghij'[i], name });
  });
  expect(s.players).toHaveLength(10);
  expect(new Set(s.players.map((p) => p.shape)).size).toBe(10);
  expect(err(s, { type: 'join', playerId: 'z', name: 'ZED' })).toBe('room-full');
});

test('starting needs two connected players and the host', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  for (const [i, name] of NAMES.slice(0, 2).entries()) s = run(s, { type: 'join', playerId: 'ab'[i], name });
  expect(err(s, { type: 'start', by: 'b' })).toBe('not-host');
  expect(err(run(s, { type: 'disconnect', playerId: 'b' }), { type: 'start', by: 'a' })).toBe('need-players');
  expect(run(s, { type: 'start', by: 'a' }).phase).toBe('pick');
});

test('fewer than 2 connected pauses the game', () => {
  let s = run(onlineGame(3), { type: 'disconnect', playerId: 'c' });
  expect(isPaused(s)).toBe(false); // two are enough
  s = run(s, { type: 'disconnect', playerId: 'b' });
  expect(s.players[2]).toMatchObject({ connected: false, away: false });
  expect(isPaused(s)).toBe(true);
  expect(waiting(s)).toBeNull();
  expect(err(s, { type: 'pickTarget', playerId: 'a', index: 0 })).toBe('paused');
  expect(err(s, { type: 'skip', by: 'a' })).toBe('paused');
  expect(err(s, { type: 'join', playerId: 'z', name: 'ZED' })).toBe('in-game');
  expect(run(s, { type: 'endGame', by: 'a' }).phase).toBe('gameover');
  s = run(s, { type: 'connect', playerId: 'c' });
  expect(isPaused(s)).toBe(false);
  expect(isPaused(run(localGame(3), { type: 'disconnect', playerId: 'p3' }))).toBe(false);
  expect(err(s, { type: 'disconnect', playerId: 'nobody' })).toBe('unknown-player');
});

test('a paused game does not play on for away players until it resumes', () => {
  let s = onlineToPlace1(onlineGame(3));
  s = run(s, { type: 'disconnect', playerId: 'c' }, { type: 'disconnect', playerId: 'b' }, { type: 'away', playerId: 'b' });
  expect(isPaused(s)).toBe(true);
  expect(s.round!.done).toEqual([]);
  expect(err(s, { type: 'away', playerId: 'a' })).toBe('stale'); // a never disconnected
  s = run(s, { type: 'connect', playerId: 'b' });
  expect(turnOf(s)).toBe('b'); // back in time: keeps the turn
});

test('away players are skipped in turns and in the caller queue', () => {
  let s = onlineToPlace1(onlineGame(5));
  s = run(s, { type: 'disconnect', playerId: 'b' });
  expect(turnOf(s)).toBe('b'); // still inside the grace period
  s = run(s, { type: 'away', playerId: 'b' });
  expect(turnOf(s)).toBe('c');
  s = run(s, place('c', 1), place('d', 2), place('e', 3), { type: 'timeout', key: '1:clue2:*' }, { type: 'next', by: 'a' });
  expect(s.round!.callerId).toBe('c'); // b is away: passed over
  s = run(s, { type: 'connect', playerId: 'b' });
  expect(s.players[1]).toMatchObject({ connected: true, away: false });
});

test('placing together goes on once everyone still owing a peg is away', () => {
  let s = onlineToPlace1(onlineGame(4, { place: 'together' }));
  s = run(s, place('b', 1), place('c', 2), { type: 'disconnect', playerId: 'd' });
  expect(s.phase).toBe('place1');
  s = run(s, { type: 'away', playerId: 'd' });
  expect(s.phase).toBe('clue2');
});

test('host hands over when away, and an away caller voids the round', () => {
  let s = run(onlineGame(4), { type: 'disconnect', playerId: 'a' }, { type: 'away', playerId: 'a' });
  expect(s.hostId).toBe('b');
  expect(s.phase).toBe('reveal');
  expect(s.round!.void).toBe(true);
  expect(s.players.every((p) => p.score === 0)).toBe(true);
  s = run(s, { type: 'next', by: 'b' });
  expect(s.round!.callerId).toBe('b');
});

test('a returning player takes over from a host who is away', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  for (const [i, name] of NAMES.slice(0, 3).entries()) s = run(s, { type: 'join', playerId: 'abc'[i], name });
  for (const id of ['a', 'b', 'c']) s = run(s, { type: 'disconnect', playerId: id }, { type: 'away', playerId: id });
  expect(s.hostId).toBe('c'); // handed down the table until nobody was left to take it
  s = run(s, { type: 'connect', playerId: 'a' });
  expect(s.hostId).toBe('a');
});

test('leave and kick mid-round', () => {
  let s = run(onlineToPlace1(onlineGame(5)), place('b', 4));
  expect(err(s, { type: 'kick', by: 'c', playerId: 'b' })).toBe('not-host');
  expect(err(s, { type: 'kick', by: 'a', playerId: 'a' })).toBe('unknown-player');
  expect(err(s, { type: 'leave', playerId: 'nobody' })).toBe('unknown-player');
  s = run(s, { type: 'kick', by: 'a', playerId: 'b' });
  expect(s.players.map((p) => p.id)).toEqual(['a', 'c', 'd', 'e']);
  expect(s.round!.pegs).toEqual([]);
  expect(turnOf(s)).toBe('c');
  s = run(s, { type: 'leave', playerId: 'a' }); // the caller leaves: round void, host moves on
  expect(s.hostId).toBe('c');
  expect(s.round!.void).toBe(true);
  expect(s.phase).toBe('reveal');
  s = run(s, { type: 'next', by: 'c' });
  expect(s.round!.callerId).toBe('c');
});

test('the last guesser leaving closes the placing phase', () => {
  let s = run(onlineToPlace1(onlineGame(4)), place('b', 4), place('c', 5));
  s = run(s, { type: 'leave', playerId: 'd' });
  expect(s.phase).toBe('clue2');
});

test('leaving at reveal keeps what the others earned', () => {
  let s = onlineToPlace1(onlineGame(4, { clues: 1 }));
  const target = s.round!.target!;
  s = run(s, place('b', target), place('c', target), place('d', target));
  expect(s.phase).toBe('reveal');
  s = run(s, { type: 'leave', playerId: 'b' });
  expect(s.players.map((p) => [p.id, p.score])).toEqual([['a', 3], ['c', 5], ['d', 5]]);
  expect(s.round!.gains).toEqual({ a: 3, c: 5, d: 5 });
  expect(s.round!.pegs.map((p) => p.playerId)).toEqual(['c', 'd']);
});

test('the lobby survives everyone leaving, and a newcomer becomes host', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  s = run(s, { type: 'join', playerId: 'a', name: 'MALI' }, { type: 'join', playerId: 'b', name: 'TON' });
  s = run(s, { type: 'leave', playerId: 'a' });
  expect(s.hostId).toBe('b');
  s = run(s, { type: 'leave', playerId: 'b' });
  expect(s.players).toEqual([]);
  expect(s.hostId).toBeNull();
  expect(run(s, { type: 'join', playerId: 'c', name: 'FAH' }).hostId).toBe('c');
});
