import { expect, test } from 'vitest';
import { createGame, readGameState } from '../src/index.ts';
import type { GameState } from '../src/index.ts';
import { localGame, onlineGame, onlineLobby, onlineToPlace1, place, run, toPlace1 } from './helpers.ts';

/** What a state looks like after a trip through a file or a browser's storage. */
const stored = (s: GameState): any => JSON.parse(JSON.stringify(s));

test('a room saved mid-round comes back exactly, secret and all', () => {
  const s = run(onlineToPlace1(onlineGame(4)), place('b', 5));
  const back = readGameState(stored(s), 'online');
  expect(back).toEqual(s);
  expect(back!.round!.target).toBe(s.round!.target);
  expect(back!.seed).toBe(s.seed);
});

test('every step of a room is a state it can come back to', () => {
  const lobby = onlineLobby(3);
  const reveal = run(onlineToPlace1(onlineGame(3, { clues: 1 })), place('b', 5), place('c', 6));
  expect(reveal.phase).toBe('reveal');
  const over = run(onlineGame(3), { type: 'endGame', by: 'a' });
  const again = run(over, { type: 'again', by: 'a' });
  const absent = run(onlineToPlace1(onlineGame(4)), { type: 'disconnect', playerId: 'c' }, { type: 'away', playerId: 'c' });
  expect(absent.players[2]).toMatchObject({ connected: false, away: true });
  for (const s of [createGame({ mode: 'online', seed: 9 }), lobby, onlineGame(3), reveal, over, again, absent]) expect(readGameState(stored(s), 'online'), s.phase).toEqual(s);
});

test('a room whose caller walked out mid-round comes back with the round called off', () => {
  const walked = run(onlineToPlace1(onlineGame(4)), place('b', 5), { type: 'leave', playerId: 'a' });
  expect(walked.phase).toBe('reveal');
  expect(walked.round).toMatchObject({ callerId: 'a', void: true });
  expect(walked.players.map((p) => p.id)).toEqual(['b', 'c', 'd']);
  expect(readGameState(stored(walked), 'online')).toEqual(walked);

  // The same holds once the game has been ended from there.
  const ended = run(walked, { type: 'endGame', by: walked.hostId! });
  expect(readGameState(stored(ended), 'online')).toEqual(ended);

  // While a round is being played, its caller is always someone at the table.
  const playing = stored(onlineToPlace1(onlineGame(4)));
  expect(readGameState({ ...playing, round: { ...playing.round, callerId: 'z' } }, 'online')).toBeNull();
});

test('a game on one shared device comes back too, but never as a room', () => {
  const s = run(toPlace1(localGame(3)), place('p2', 5));
  expect(readGameState(stored(s), 'local')).toEqual(s);
  expect(readGameState(stored(s), 'online')).toBeNull();
  expect(readGameState(stored(onlineGame(3)), 'local')).toBeNull();
});

test('what does not belong in a state is left behind', () => {
  const s = onlineToPlace1(onlineGame(3));
  const padded = { ...stored(s), extra: 1, players: stored(s).players.map((p: object) => ({ ...p, admin: true })) };
  expect(readGameState(padded, 'online')).toEqual(s);
});

test('damaged saves are refused', () => {
  const s = stored(run(onlineToPlace1(onlineGame(4)), place('b', 5)));
  const broken: unknown[] = [
    null,
    'x',
    42,
    [],
    {},
    { ...s, v: 2 },
    { ...s, players: 'no' },
    { ...s, players: [...s.players, ...s.players, ...s.players].map((p, i) => ({ ...p, id: `x${i}`, name: `N${i}` })) },
    { ...s, players: s.players.map((p: object) => ({ ...p, id: 'same' })) },
    { ...s, players: s.players.map((p: object) => ({ ...p, connected: 'yes' })) },
    { ...s, players: s.players.map((p: object) => ({ ...p, away: null })) },
    { ...s, players: s.players.map((p: object) => ({ ...p, name: '   ' })) },
    { ...s, players: s.players.map((p: object) => ({ ...p, score: -1 })) },
    { ...s, phase: 'nope' },
    { ...s, phase: 'lobby' }, // a lobby has no round on the table
    { ...s, round: null },
    { ...s, round: { ...s.round, target: 9999 } },
    { ...s, round: { ...s.round, target: null } },
    { ...s, round: { ...s.round, callerId: 'ghost' } },
    { ...s, round: { ...s.round, options: [1, 1, 2] } },
    { ...s, round: { ...s.round, clues: [] } },
    { ...s, round: { ...s.round, clues: [''] } }, // online, a clue is always typed
    { ...s, round: { ...s.round, pegs: [{ playerId: 'b', n: 3, cell: 5 }] } },
    { ...s, round: { ...s.round, done: ['b', 'b'] } },
    { ...s, winners: ['ghost'] },
    { ...s, settings: null },
    { ...s, seed: -1 },
    { ...s, seed: 2 ** 32 },
    { ...s, seed: 1.5 },
  ];
  for (const raw of broken) expect(readGameState(raw, 'online'), JSON.stringify(raw)?.slice(0, 90)).toBeNull();
});

test('settings are repaired by the rules of the mode, and a host nobody knows is replaced by the first seat', () => {
  const s = stored(onlineGame(3));
  expect(readGameState({ ...s, settings: { ...s.settings, goal: 9999, bull: 0 } }, 'online')!.settings).toMatchObject({ goal: 60, bull: 1, near: 0, far: 0 });
  expect(readGameState({ ...s, hostId: 'ghost' }, 'online')!.hostId).toBe('a');
  const empty = stored(createGame({ mode: 'online', seed: 3 }));
  expect(readGameState({ ...empty, hostId: 'ghost' }, 'online')!.hostId).toBeNull();
});

test('a name that every plain object already answers to is no player id', () => {
  const s = JSON.stringify(onlineToPlace1(onlineGame(4)));
  const renamed = (id: string): unknown => JSON.parse(s.replaceAll('"id":"b"', `"id":${JSON.stringify(id)}`).replaceAll('"playerId":"b"', `"playerId":${JSON.stringify(id)}`));
  expect(readGameState(renamed('b'), 'online')).not.toBeNull();
  expect(readGameState(renamed('seat-2'), 'online')).not.toBeNull();
  for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'x'.repeat(33)]) expect(readGameState(renamed(id), 'online'), id).toBeNull();

  // The caller who walked out is named by the round they called: the same goes for that name.
  const walked = stored(run(onlineToPlace1(onlineGame(4)), place('b', 5), { type: 'leave', playerId: 'a' }));
  expect(readGameState({ ...walked, round: { ...walked.round, callerId: 'gone' } }, 'online')).not.toBeNull();
  for (const id of ['__proto__', 'constructor', 'x'.repeat(33)]) expect(readGameState({ ...walked, round: { ...walked.round, callerId: id } }, 'online'), id.slice(0, 12)).toBeNull();
});
