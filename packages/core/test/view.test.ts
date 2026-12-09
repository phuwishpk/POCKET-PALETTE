import { expect, test } from 'vitest';
import { viewFor } from '../src/index.ts';
import type { Action } from '../src/index.ts';
import { deepFreeze, localGame, onlineGame, onlineToPlace1, place, run, toPlace1 } from './helpers.ts';

test('target and options never reach guessers or spectators before reveal', () => {
  let s = onlineGame(4);
  const steps: Action[] = [
    { type: 'pickTarget', playerId: 'a', index: 0 },
    { type: 'submitClue', playerId: 'a', text: 'sea' },
    place('b', 1),
    place('c', 2),
    place('d', 3),
    { type: 'submitClue', playerId: 'a', text: 'deep sea' },
    place('b', 4),
    place('c', 5),
  ];
  for (const a of [null, ...steps]) {
    if (a) s = run(s, a);
    for (const who of ['b', 'c', 'd', null, 'nobody']) {
      const v = viewFor(s, who);
      expect(v.round!.target).toBeNull();
      expect(v.round!.options).toBeNull();
      expect(JSON.stringify(v)).not.toContain('seed');
      expect(v.you).toBe(who === 'nobody' ? null : who);
    }
  }
  expect(viewFor(onlineGame(4), 'a').round!.options).toHaveLength(3);
  expect(viewFor(s, 'a').round!.target).toBe(s.round!.target);
  expect(viewFor(s, 'a').round!.options).toBeNull(); // only needed while picking
  s = run(s, place('d', 6));
  expect(s.phase).toBe('reveal');
  expect(viewFor(s, null).round!.target).toBe(s.round!.target);
  expect(viewFor(s, 'b').round!.gains).toEqual(s.round!.gains);
  expect(viewFor(run(s, { type: 'endGame', by: 'a' }), 'c').round!.target).toBe(s.round!.target);
});

test('the caller sees the options before picking, and no target yet', () => {
  const v = viewFor(onlineGame(4), 'a');
  expect(v.round!.target).toBeNull();
  expect(v.round!.options).toEqual(onlineGame(4).round!.options);
});

test('together: own peg only until the phase closes', () => {
  let s = run(onlineToPlace1(onlineGame(4, { place: 'together' })), place('b', 9), place('c', 9));
  expect(viewFor(s, 'b').round!.pegs).toEqual([{ playerId: 'b', n: 1, cell: 9 }]);
  expect(viewFor(s, 'a').round!.pegs).toEqual([]); // the caller gets no early look either
  expect(viewFor(s, null).round!.pegs).toEqual([]);
  expect(viewFor(s, 'd').round!.done).toEqual(['b', 'c']);
  s = run(s, place('d', 9));
  expect(s.phase).toBe('clue2');
  expect(viewFor(s, null).round!.pegs).toHaveLength(3);
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'deep' }, place('c', 10));
  expect(viewFor(s, 'b').round!.pegs).toHaveLength(3); // first pegs stay public; c's second is hidden
  expect(viewFor(s, 'c').round!.pegs).toHaveLength(4);
});

test('turn by turn every peg is public at once', () => {
  const s = run(onlineToPlace1(onlineGame(4)), place('b', 9));
  expect(viewFor(s, 'd').round!.pegs).toEqual([{ playerId: 'b', n: 1, cell: 9 }]);
});

test('final flag and view extras', () => {
  const v = viewFor(toPlace1(localGame(3)), null);
  expect(v).toMatchObject({ mode: 'local', phase: 'place1', paused: false, final: false, hostId: 'p1', you: null, winners: [] });
  expect(v.round).toMatchObject({ n: 1, callerId: 'p1', turnId: 'p2', placing: 1, void: false, gains: null, clues: ['ทะเล'] });
  expect(v.waiting!.key).toBe('1:place1:p2');
  expect(v.players.map((p) => p.name)).toEqual(['MALI', 'TON', 'FAH']);
  expect(viewFor(localGame(3), null).round!.placing).toBeNull();
});

test('final is true only at a reveal that ends the game', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = { ...s, players: s.players.map((p, i) => ({ ...p, score: [0, 9, 0][i] })) };
  expect(viewFor(s, null).final).toBe(false);
  s = run(s, place('p2', s.round!.target!), place('p3', 0), { type: 'next', by: 'p1' });
  expect(viewFor(s, null).final).toBe(true);
  expect(viewFor(run(s, { type: 'next', by: 'p1' }), null)).toMatchObject({ phase: 'gameover', final: false, winners: ['p2'] });
});

test('paused shows in the view', () => {
  const v = viewFor(run(onlineGame(3), { type: 'disconnect', playerId: 'c' }), 'a');
  expect(v.paused).toBe(true);
  expect(v.waiting).toBeNull();
});

test('a view shares nothing with the state it came from', () => {
  const s = deepFreeze(run(onlineToPlace1(onlineGame(4)), place('b', 9)));
  const v = viewFor(s, 'a');
  v.players[0].score = 99;
  v.round!.pegs[0].cell = 0;
  v.round!.clues.push('x');
  v.settings.goal = 5;
  expect(s.players[0].score).toBe(0);
  expect(s.round!.pegs[0].cell).toBe(9);
  expect(s.settings.goal).toBe(30);
});

test('the lobby has no round', () => {
  const s = run(run(toPlace1(localGame(3)), { type: 'endGame', by: 'p1' }), { type: 'again', by: 'p1' });
  expect(viewFor(s, null)).toMatchObject({ phase: 'lobby', round: null, waiting: null, final: false });
});

test('at the reveal the view names who calls next, as the rules will choose', () => {
  // The seat after the caller's.
  const s = run(onlineToPlace1(onlineGame(5, { clues: 1 })), place('b', 1), place('c', 2), place('d', 3), place('e', 4));
  expect(s.phase).toBe('reveal');
  expect(viewFor(s, 'c').round!.nextCallerId).toBe('b');
  // Someone who is away is passed over.
  const away = run(s, { type: 'disconnect', playerId: 'b' }, { type: 'away', playerId: 'b' });
  expect(viewFor(away, null).round!.nextCallerId).toBe('c');
  expect(run(away, { type: 'next', by: 'a' }).round!.callerId).toBe('c');

  // Before the reveal there is nothing to say yet...
  expect(viewFor(onlineToPlace1(onlineGame(4)), 'a').round!.nextCallerId).toBeNull();
  // ...and at a reveal that ends the game nobody calls next.
  let end = toPlace1(onlineGame(3, { goal: 10, clues: 1 }));
  end = { ...end, players: end.players.map((p, i) => ({ ...p, score: [0, 9, 0][i] })) };
  end = run(end, place('b', end.round!.target!), place('c', 0));
  expect(viewFor(end, null)).toMatchObject({ phase: 'reveal', final: true });
  expect(viewFor(end, null).round!.nextCallerId).toBeNull();
});

test('after a caller has left mid-round the seat after theirs calls next, not the first seat', () => {
  let s = run(onlineToPlace1(onlineGame(5, { clues: 1 })), place('b', 1), place('c', 2), place('d', 3), place('e', 4), { type: 'next', by: 'a' });
  expect(s.round!.callerId).toBe('b');
  s = run(s, { type: 'leave', playerId: 'b' });
  expect(s.phase).toBe('reveal');
  expect(s.round).toMatchObject({ void: true, target: null });
  const v = viewFor(s, 'a');
  expect(v.round!.nextCallerId).toBe('c');
  expect(run(s, { type: 'next', by: 'a' }).round!.callerId).toBe('c');

  // A table everybody has left can still be looked at: there is nobody to name.
  for (const playerId of ['a', 'c', 'd', 'e']) s = run(s, { type: 'leave', playerId });
  expect(s.players).toEqual([]);
  expect(viewFor(s, null).round!.nextCallerId).toBeNull();
});

test('a shared device sees all its own seats in yours, and gets the target only while one of them calls', () => {
  let s = run(
    onlineLobbyWithShared(),
    { type: 'start', by: 's1' },
  );
  // Round 1: s1 (on the shared device s1..s3) calls; s4 is online on another device.
  const sharedPick = viewFor(s, ['s3', 's1', 's2']);
  expect(sharedPick.you).toBe('s1');
  expect(sharedPick.yours).toEqual(['s1', 's2', 's3']);
  expect(sharedPick.round!.options).toHaveLength(3);
  expect(viewFor(s, ['s4']).round!.options).toBeNull();

  s = run(s, { type: 'pickTarget', playerId: 's1', index: 1 }, { type: 'submitClue', playerId: 's1', text: 'ทะเล' });
  expect(viewFor(s, ['s1', 's2', 's3']).round!.target).toBe(s.round!.target);
  expect(viewFor(s, ['s4']).round!.target).toBeNull();

  // Advance to a round where s4 (the remote solo player) calls: the shared device gets neither options nor target.
  s = run(s, place('s2', 1), place('s3', 2), place('s4', 3), { type: 'next', by: 's1' });
  s = run(s, { type: 'pickTarget', playerId: 's2', index: 0 }, { type: 'submitClue', playerId: 's2', text: 'ป่า' }, place('s3', 1), place('s4', 2), place('s1', 3), { type: 'next', by: 's1' });
  s = run(s, { type: 'pickTarget', playerId: 's3', index: 0 }, { type: 'submitClue', playerId: 's3', text: 'ฟ้า' }, place('s4', 1), place('s1', 2), place('s2', 3), { type: 'next', by: 's1' });
  expect(s.round!.callerId).toBe('s4');
  expect(viewFor(s, ['s1', 's2', 's3']).round!.options).toBeNull();
  expect(viewFor(s, ['s4']).round!.options).toHaveLength(3);
  s = run(s, { type: 'pickTarget', playerId: 's4', index: 2 }, { type: 'submitClue', playerId: 's4', text: 'ไฟ' });
  expect(viewFor(s, ['s1', 's2', 's3']).round!.target).toBeNull();
  expect(viewFor(s, ['s4']).round!.target).toBe(s.round!.target);
});

function onlineLobbyWithShared() {
  let s = onlineGame(3); // rebuild from lobby with explicit shared device
  s = { ...s, phase: 'lobby', round: null, players: [], hostId: null, settings: { ...s.settings, clues: 1, goal: 60 } };
  return run(
    s,
    { type: 'join', playerId: 's1', device: 's1', name: 'MALI' },
    { type: 'join', playerId: 's2', device: 's1', name: 'TON' },
    { type: 'join', playerId: 's3', device: 's1', name: 'FAH' },
    { type: 'join', playerId: 's4', device: 's4', name: 'BOSS' },
  );
}
