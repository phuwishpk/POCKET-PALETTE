import { expect, test } from 'vitest';
import { SHAPES, apply, cellOf, checkClue, checkName, createGame, gridOf, guessOrder, isCell, placingN, reduce, turnOf } from '../src/index.ts';
import { deepFreeze, err, localGame, onlineLobby, place, run, toPlace1 } from './helpers.ts';

const g = gridOf('M');
const T = cellOf(g, 10, 5);

test('a local game is created seated and waiting in the lobby', () => {
  const s = createGame({ mode: 'local', seed: 1, players: [{ name: 'MALI' }, { name: 'TON' }, { name: 'FAH' }] });
  expect(s).toMatchObject({ v: 1, mode: 'local', phase: 'lobby', hostId: 'p1', round: null, winners: [] });
  expect(s.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  expect(s.players.map((p) => p.shape)).toEqual(SHAPES.slice(0, 3));
  expect(s.players.every((p) => p.score === 0 && p.connected && !p.away)).toBe(true);
});

test('start needs two players and deals three distinct target options', () => {
  const one = createGame({ mode: 'local', seed: 1, players: [{ name: 'A' }] });
  expect(err(one, { type: 'start', by: 'p1' })).toBe('need-players');
  const s = localGame(3);
  expect(s.phase).toBe('pick');
  expect(s.round).toMatchObject({ n: 1, callerId: 'p1', target: null, clues: [], pegs: [], void: false, gains: null });
  expect(new Set(s.round!.options).size).toBe(3);
  expect(s.round!.options.every((cell) => isCell(g, cell))).toBe(true);
  expect(err(s, { type: 'start', by: 'p1' })).toBe('bad-phase');
});

test('two players: they call in turn, one guesses, and both can score', () => {
  let s = toPlace1(localGame(2, { clues: 1 }));
  expect(guessOrder(s)).toEqual(['p2']);
  s = run(s, place('p2', s.round!.target!), { type: 'next', by: 'p1' });
  expect(s.phase).toBe('reveal');
  expect(s.round!.gains).toEqual({ p1: 1, p2: 5 });
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.round).toMatchObject({ n: 2, callerId: 'p2' });
  expect(guessOrder(s)).toEqual(['p1']);
});

test('full local round, turn by turn', () => {
  let s = toPlace1(localGame(4));
  expect(s.phase).toBe('place1');
  expect(placingN(s)).toBe(1);
  expect(guessOrder(s)).toEqual(['p2', 'p3', 'p4']);
  expect(turnOf(s)).toBe('p2');
  expect(err(s, place('p3', T))).toBe('not-your-turn');
  expect(err(s, place('p1', T))).toBe('not-guesser');
  expect(err(s, place('p2', 288))).toBe('bad-cell');
  expect(err(s, { type: 'next', by: 'p1' })).toBe('bad-phase');
  s = run(s, place('p2', T), place('p3', T), place('p4', cellOf(g, 12, 5))); // p3 stacks on p2
  expect(s.phase).toBe('place1');
  expect(turnOf(s)).toBeNull(); // one device: wait for "next" so the last peg can still be undone
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('clue2');
  s = run(s, { type: 'submitClue', playerId: 'p1', text: 'น้ำตื้น ใส' });
  expect(s.round!.clues).toEqual(['ทะเล', 'น้ำตื้น ใส']);
  expect(placingN(s)).toBe(2);
  expect(err(s, place('p2', T))).toBe('own-cell');
  s = run(s, place('p2', cellOf(g, 11, 6)), place('p3', cellOf(g, 9, 4)), place('p4', cellOf(g, 13, 5)), { type: 'next', by: 'p1' });
  expect(s.phase).toBe('reveal');
  expect(s.round!.gains).toEqual({ p1: 4, p2: 8, p3: 8, p4: 1 });
  expect(s.players.map((p) => p.score)).toEqual([4, 8, 8, 1]);
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.round!.n).toBe(2);
  expect(s.round!.callerId).toBe('p2');
  expect(guessOrder(s)).toEqual(['p3', 'p4', 'p1']);
  expect(s.players.map((p) => p.score)).toEqual([4, 8, 8, 1]);
});

test('the caller seat goes round the table and wraps', () => {
  let s = localGame(3, { clues: 1 });
  const callers: string[] = [];
  for (let i = 0; i < 4; i++) {
    callers.push(s.round!.callerId);
    s = toPlace1(s, 0, 0);
    for (const id of guessOrder(s)) s = run(s, place(id, cellOf(g, 23, 11)));
    s = run(s, { type: 'next', by: 'p1' }, { type: 'next', by: 'p1' });
  }
  expect(callers).toEqual(['p1', 'p2', 'p3', 'p1']);
});

test('CLUES 1 reveals after the first pegs', () => {
  let s = toPlace1(localGame(3, { clues: 1 }));
  s = run(s, place('p2', T), place('p3', T), { type: 'next', by: 'p1' });
  expect(s.phase).toBe('reveal');
  expect(s.round!.gains).toEqual({ p1: 2, p2: 5, p3: 5 });
});

test('a second peg may share a cell with someone else, never with your own first peg', () => {
  let s = toPlace1(localGame(3));
  s = run(s, place('p2', T), place('p3', cellOf(g, 0, 0)), { type: 'next', by: 'p1' }, { type: 'submitClue', playerId: 'p1', text: '' });
  expect(err(s, place('p2', T))).toBe('own-cell');
  s = run(s, place('p2', cellOf(g, 0, 0)), place('p3', T));
  expect(s.round!.pegs).toHaveLength(4);
});

test('undo takes back the last guesser only, inside the phase', () => {
  let s = run(toPlace1(localGame(3)), place('p2', T));
  expect(turnOf(s)).toBe('p3');
  s = run(s, { type: 'undo' });
  expect(turnOf(s)).toBe('p2');
  expect(s.round!.pegs).toEqual([]);
  expect(err(s, { type: 'undo' })).toBe('nothing-to-undo');
  expect(err(localGame(3), { type: 'undo' })).toBe('bad-phase');
});

test('undo in the second placing phase keeps the first pegs', () => {
  let s = run(toPlace1(localGame(3)), place('p2', T), place('p3', T), { type: 'next', by: 'p1' }, { type: 'submitClue', playerId: 'p1', text: '' });
  s = run(s, place('p2', cellOf(g, 1, 1)), { type: 'undo' });
  expect(s.round!.pegs).toEqual([{ playerId: 'p2', n: 1, cell: T }, { playerId: 'p3', n: 1, cell: T }]);
  expect(turnOf(s)).toBe('p2');
});

test('caller-only steps', () => {
  const s = localGame(3);
  expect(err(s, { type: 'pickTarget', playerId: 'p2', index: 0 })).toBe('not-caller');
  expect(err(s, { type: 'pickTarget', playerId: 'p1', index: 3 })).toBe('bad-index');
  expect(err(s, { type: 'pickTarget', playerId: 'p1', index: 0.5 })).toBe('bad-index');
  expect(err(s, { type: 'submitClue', playerId: 'p1', text: 'x' })).toBe('bad-phase');
  const picked = run(s, { type: 'pickTarget', playerId: 'p1', index: 1 });
  expect(picked.phase).toBe('clue1');
  expect(picked.round!.target).toBe(s.round!.options[1]);
  expect(err(picked, { type: 'submitClue', playerId: 'p2', text: 'sea' })).toBe('not-caller');
  expect(err(picked, { type: 'submitClue', playerId: 'p1', text: 'deep sea' })).toBe('bad-clue');
});

test('clues and names', () => {
  expect(checkClue('  ทะเล ', 1, true)).toBe('ทะเล');
  expect(checkClue('deep  blue', 2, true)).toBe('deep blue');
  expect(checkClue('a b c', 2, true)).toBeNull();
  expect(checkClue('', 1, true)).toBeNull();
  expect(checkClue('', 1, false)).toBe('');
  expect(checkClue('x'.repeat(24), 1, true)).toBe('x'.repeat(24));
  expect(checkClue('x'.repeat(25), 1, true)).toBeNull();
  expect(checkClue(7, 1, true)).toBeNull();
  expect(checkName('  mali ')).toBe('mali');
  expect(checkName('   ')).toBeNull();
  expect(checkName(null)).toBeNull();
  expect(checkName('abcdefghij')).toBe('abcdefgh');
  expect(checkName('สมชาย')).toBe('สมชาย');
  expect(checkName('ก้'.repeat(9))).toBe('ก้'.repeat(8)); // a tone mark is never cut off its consonant
  expect(checkName('a​b\tc')).toBe('ab c'); // invisible characters cannot disguise a duplicate
});

test.each([
  ['ที่นั่ง', 'ที่นั่ง'],
  ['กุ้ง', 'กุ้ง'],
  ['ผู้', 'ผู้'],
  ['สิ์', 'สิ์'],
  ['ก' + '\u0E49'.repeat(10), 'ก\u0E49\u0E49\u0E49'],
  ['\u0E49ก', 'ก'],
  ['ก \u0E49ข', 'ก ข'],
  ['ก \u0E49 ข', 'ก ข'],
  ['\u0E49', null],
  ['x' + '\u0301'.repeat(10), 'x\u0301\u0301\u0301'],
  ['e\u0301', 'é'],
  ['ก\u0E38\u0E49\u0E4C\u0E49ข\u0E38\u0E49\u0E4C', 'ก\u0E38\u0E49\u0E4Cข\u0E38\u0E49\u0E4C'],
  ['x\u093E\u20DD\u0301\u20DD', 'x\u093E\u20DD\u0301'],
  ['👍🏽😀', '👍🏽😀'],
])('names and clues keep at most three marks per base: %j', (raw, cleaned) => {
  expect(checkName(raw)).toBe(cleaned);
  expect(checkClue(raw, 2, true)).toBe(cleaned);
});

test('a name nobody can see is no name, and unseen characters cannot tell two names apart', () => {
  // Fillers that show as a gap, and marks that show as nothing at all.
  const unseen = ['ㅤ', 'ᅟᅠ', 'ﾠ', '⠀⠀', '͏', '️', '\u{E0100}', '឴឵', '᠋', ' ㅤ​⠀ '];
  for (const name of unseen) {
    const said = Array.from(name, (c) => c.codePointAt(0)!.toString(16)).join(' ');
    expect(checkName(name), said).toBeNull();
    expect(checkClue(name, 1, true), said).toBeNull();
  }
  expect(checkName('TONㅤ')).toBe('TON');
  expect(checkName('⠀TON')).toBe('TON');
  expect(checkName('T️O͏N')).toBe('TON');
  // A filler shows as a gap, and is kept as one.
  expect(checkName('TㅤON')).toBe('T ON');
  expect(checkClue('sea️', 1, true)).toBe('sea');
  expect(checkClue('sea⠀blue', 1, true)).toBeNull(); // two words
  expect(checkClue('sea⠀blue', 2, true)).toBe('sea blue');

  // In a room: the second TON is the first one in disguise, and a blank name is none.
  const lobby = onlineLobby(2);
  expect(err(lobby, { type: 'join', playerId: 'x', name: 'TONㅤ' })).toBe('name-taken');
  expect(err(lobby, { type: 'join', playerId: 'x', name: 'T͏ON' })).toBe('name-taken');
  expect(err(lobby, { type: 'join', playerId: 'x', name: 'ㅤ⠀' })).toBe('name-invalid');
  expect(err(lobby, { type: 'join', playerId: 'x', name: 'TㅤON' })).toBeNull();
});

test('local setup rejects duplicate or blank names', () => {
  expect(() => createGame({ mode: 'local', seed: 1, players: [{ name: 'A' }, { name: 'a' }, { name: 'B' }] })).toThrow();
  expect(() => createGame({ mode: 'local', seed: 1, players: [{ name: 'A' }, { name: ' ' }, { name: 'B' }] })).toThrow();
  expect(createGame({ mode: 'local', seed: 1, players: Array.from({ length: 10 }, (_, i) => ({ name: `P${i}` })) }).players).toHaveLength(10);
  expect(() => createGame({ mode: 'local', seed: 1, players: Array.from({ length: 11 }, (_, i) => ({ name: `P${i}` })) })).toThrow();
});

test('endGame and again', () => {
  let s = run(toPlace1(localGame(3)), { type: 'endGame', by: 'p1' });
  expect(s.phase).toBe('gameover');
  expect(s.winners).toEqual(['p1', 'p2', 'p3']);
  expect(err(s, { type: 'endGame', by: 'p1' })).toBe('bad-phase');
  s = run(s, { type: 'again', by: 'p1' });
  expect(s.phase).toBe('lobby');
  expect(s.round).toBeNull();
  expect(s.winners).toEqual([]);
  expect(run(s, { type: 'start', by: 'p1' }).round!.n).toBe(1);
});

test('apply never mutates its input, and reduce ignores rejected actions', () => {
  let s = deepFreeze(toPlace1(localGame(3)));
  for (const a of [place('p2', T), place('p3', T), { type: 'undo' } as const, place('p3', T), { type: 'next', by: 'p1' } as const, { type: 'submitClue', playerId: 'p1', text: '' } as const]) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(r.error);
    s = deepFreeze(r.state);
  }
  expect(reduce(s, place('p9', T))).toBe(s);
  expect(reduce(s, place('p2', T + 1))).not.toBe(s);
});

test('reorderSeat lets the host reorder seats in the lobby only, preserving hostId', () => {
  let s = onlineLobby(4);
  expect(s.players.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  // Non-host refused
  expect(err(s, { type: 'reorderSeat', by: 'b', playerId: 'a', to: 1 })).toBe('not-host');
  // Out of bounds / unknown player refused
  expect(err(s, { type: 'reorderSeat', by: 'a', playerId: 'a', to: -1 })).toBe('bad-index');
  expect(err(s, { type: 'reorderSeat', by: 'a', playerId: 'a', to: 4 })).toBe('bad-index');
  expect(err(s, { type: 'reorderSeat', by: 'a', playerId: 'nope', to: 1 })).toBe('unknown-player');
  // Valid reorder moves a from 0 -> 2, hostId remains 'a'
  s = run(s, { type: 'reorderSeat', by: 'a', playerId: 'a', to: 2 });
  expect(s.players.map((p) => p.id)).toEqual(['b', 'c', 'a', 'd']);
  expect(s.hostId).toBe('a');
  // No-op when already at target index
  expect(run(s, { type: 'reorderSeat', by: 'a', playerId: 'a', to: 2 }).players.map((p) => p.id)).toEqual(['b', 'c', 'a', 'd']);
  // Refused after start
  const started = run(s, { type: 'start', by: 'a' });
  expect(err(started, { type: 'reorderSeat', by: 'a', playerId: 'a', to: 1 })).toBe('bad-phase');
});

test('history records each completed round and clears on start or again', () => {
  let s = toPlace1(localGame(3));
  s = run(s, place('p2', T));
  s = run(s, place('p3', T + 1));
  s = run(s, { type: 'next', by: 'p1' });
  s = run(s, { type: 'submitClue', playerId: 'p1', text: 'deep' });
  s = run(s, place('p2', T + 2));
  s = run(s, place('p3', T + 3));
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('reveal');
  expect(s.history).toHaveLength(1);
  expect(s.history[0]).toMatchObject({ n: 1, callerId: 'p1', target: T, void: false });
  expect(s.history[0]!.pegs).toHaveLength(4);

  const over = run(s, { type: 'endGame', by: 'p1' });
  expect(over.history).toHaveLength(1);
  const reset = run(over, { type: 'again', by: 'p1' });
  expect(reset.history).toEqual([]);
});

test('mid-game join queues a latecomer as pending until the next round starts', () => {
  let s = run(onlineLobby(3, { clues: 1 }), { type: 'start', by: 'a' });
  // Normal join is still refused mid-game
  expect(err(s, { type: 'join', playerId: 'd', name: 'LATE' })).toBe('in-game');
  // Explicit nextRound join succeeds with pending: true and never enters current round guess queue
  s = run(s, { type: 'join', playerId: 'd', name: 'LATE', nextRound: true });
  expect(s.players.find((p) => p.id === 'd')?.pending).toBe(true);
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 });
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'sky' });
  s = run(s, place('b', 1));
  s = run(s, place('c', 2));
  expect(s.phase).toBe('reveal');
  // Advancing to round 2 promotes LATE to active (pending: false)
  s = run(s, { type: 'next', by: 'a' });
  expect(s.phase).toBe('pick');
  expect(s.players.find((p) => p.id === 'd')?.pending).toBe(false);
});

test('team mode assigns A/B teams, alternates caller teams, and wins by combined team score', () => {
  let s = onlineLobby(4, { clues: 1, goal: 10 });
  s = run(s, { type: 'setSettings', by: 'a', settings: { teams: 'two' } });
  expect(s.players.map((p) => p.team)).toEqual(['A', 'B', 'A', 'B']);
  // Host can swap a seat's team in lobby
  s = run(s, { type: 'setTeam', by: 'a', playerId: 'b', team: 'A' });
  expect(s.players.map((p) => p.team)).toEqual(['A', 'A', 'A', 'B']);
  // Starting works with >= 4 players across both A and B
  s = run(s, { type: 'start', by: 'a' });
  expect(s.round!.callerId).toBe('a'); // Team A calls round 1
  const target = s.round!.options[0]!;
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 });
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'leaf' });
  // Team A teammates b and c hit bullseye (+5 each + caller +2 = 12 >= goal 10!)
  s = run(s, place('b', target));
  s = run(s, place('c', target));
  s = run(s, place('d', (target + 100) % 288));
  expect(s.phase).toBe('reveal');
  s = run(s, { type: 'next', by: 'a' });
  expect(s.phase).toBe('gameover');
  expect(s.winners).toEqual(['a', 'b', 'c']); // All members of Team A win!
});
