import { expect, test } from 'vitest';
import { ART_MIN_INK, MAX_PLAYERS, SHAPES, STOCK_ART, artOf, artProblem, createGame, decodeArtCode, encodeArtCode, isArt, viewFor } from '../src/index.ts';
import { err, onlineGame, onlineLobby, run } from './helpers.ts';

/** A plain 2 x 3 block of ink: the smallest head that is allowed. */
const DOT = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);
/** A different head: a 3 x 3 block with a highlight in the middle. */
const BOX = '0'.repeat(18) + '111' + '0'.repeat(5) + '121' + '0'.repeat(5) + '111' + '0'.repeat(27);

test('the test heads are what they claim to be', () => {
  expect(DOT).toHaveLength(64);
  expect(BOX).toHaveLength(64);
  expect([...DOT].filter((c) => c === '1')).toHaveLength(ART_MIN_INK);
});

test('every seat has a stock head: they are valid and all different', () => {
  expect(SHAPES).toHaveLength(MAX_PLAYERS);
  for (const shape of SHAPES) expect(isArt(STOCK_ART[shape])).toBe(true);
  expect(new Set(Object.values(STOCK_ART)).size).toBe(MAX_PLAYERS);
});

test('isArt wants 64 cells of 0-2 with at least six ink dots', () => {
  expect(isArt(DOT)).toBe(true);
  expect(isArt(BOX)).toBe(true);
  const fiveInk = DOT.replace('1', '0');
  const highlightOnly = DOT.replaceAll('1', '2');
  for (const bad of [DOT.slice(1), DOT + '0', DOT.replace('1', '3'), '0'.repeat(64), highlightOnly, fiveInk, ` ${DOT.slice(1)}`, 7, null, undefined, [DOT]]) {
    expect(isArt(bad)).toBe(false);
  }
});

test('a player draws their own head in the lobby and everyone sees it', () => {
  const s = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  expect(viewFor(s, 'c').players[1]).toMatchObject({ id: 'b', shape: 'cube', art: DOT });
  expect(viewFor(s, null).players[1]!.art).toBe(DOT);
  expect(artOf(s.players[1]!)).toBe(DOT);
  expect(artOf(s.players[0]!)).toBe(STOCK_ART.orb);
  expect(s.players[0]!.art).toBeNull();
});

test('copies are refused', () => {
  const s = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  expect(err(s, { type: 'setArt', playerId: 'c', art: DOT })).toBe('art-taken'); // the same as b's drawing
  expect(err(s, { type: 'setArt', playerId: 'c', art: STOCK_ART.orb })).toBe('art-taken'); // a's stock head
  expect(err(s, { type: 'setArt', playerId: 'c', art: STOCK_ART.ring })).toBe('art-taken'); // a free stock head is picked, not drawn
  expect(err(s, { type: 'setArt', playerId: 'c', art: 'x' })).toBe('art-invalid');
  expect(err(s, { type: 'setArt', playerId: 'c', art: 12 as unknown as string })).toBe('art-invalid');
  expect(err(s, { type: 'setArt', playerId: 'z', art: DOT })).toBe('unknown-player');
  // Redrawing your own head with the same dots is not a copy of anyone.
  expect(err(s, { type: 'setArt', playerId: 'b', art: DOT })).toBeNull();
});

test('drawing your own stock head, or sending null, goes back to stock', () => {
  const drawn = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  expect(run(drawn, { type: 'setArt', playerId: 'b', art: STOCK_ART.cube }).players[1]!.art).toBeNull();
  expect(run(drawn, { type: 'setArt', playerId: 'b', art: null }).players[1]!.art).toBeNull();
});

test('picking a stock shape drops the drawing', () => {
  const s = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT }, { type: 'pickShape', playerId: 'b', shape: 'ring' });
  expect(s.players[1]).toMatchObject({ shape: 'ring', art: null });
  // Somebody else's drawing is untouched.
  const t = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT }, { type: 'pickShape', playerId: 'c', shape: 'ring' });
  expect(t.players[1]!.art).toBe(DOT);
});

test('the drawing is locked once the game starts and kept for the next game', () => {
  const lobby = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  const playing = run(lobby, { type: 'start', by: 'a' });
  expect(err(playing, { type: 'setArt', playerId: 'b', art: BOX })).toBe('bad-phase');
  expect(playing.players[1]!.art).toBe(DOT);
  const again = run(playing, { type: 'endGame', by: 'a' }, { type: 'again', by: 'a' });
  expect(again.phase).toBe('lobby');
  expect(again.players[1]!.art).toBe(DOT);
  expect(err(again, { type: 'setArt', playerId: 'b', art: BOX })).toBeNull();
});

test('a saved character can come along when joining, and a bad one is dropped', () => {
  let s = run(onlineLobby(2), { type: 'join', playerId: 'c', name: 'FAH', art: DOT });
  expect(s.players[2]).toMatchObject({ shape: 'pyra', art: DOT });
  s = run(s, { type: 'join', playerId: 'd', name: 'BOSS', art: DOT }); // somebody already looks like this
  expect(s.players[3]).toMatchObject({ shape: 'gem', art: null });
  s = run(s, { type: 'join', playerId: 'e', name: 'NAM', art: 'nonsense' });
  expect(s.players[4]).toMatchObject({ shape: 'plus', art: null });
  // Bringing the stock head of the seat you get is the same as bringing nothing.
  s = run(s, { type: 'join', playerId: 'f', name: 'JAY', shape: 'ring', art: STOCK_ART.ring });
  expect(s.players[5]).toMatchObject({ shape: 'ring', art: null });
});

test('Pass & Play seats carry their drawings', () => {
  const s = createGame({
    mode: 'local',
    seed: 1,
    players: [{ name: 'A', art: DOT }, { name: 'B', art: DOT }, { name: 'C', art: 'bad' }, { name: 'D', shape: 'ring', art: BOX }, { name: 'E' }],
  });
  expect(s.players.map((p) => p.art)).toEqual([DOT, null, null, BOX, null]);
  expect(s.players.map((p) => p.shape)).toEqual(['orb', 'cube', 'pyra', 'ring', 'gem']);
});

test('artProblem compares against stock heads and other players', () => {
  const others = [
    { shape: 'orb' as const, art: null },
    { shape: 'cube' as const, art: DOT },
  ];
  expect(artProblem(BOX, 'pyra', others)).toBeNull();
  expect(artProblem(STOCK_ART.pyra, 'pyra', others)).toBeNull(); // your own stock head
  expect(artProblem(DOT, 'pyra', others)).toBe('art-taken');
  expect(artProblem(STOCK_ART.cube, 'pyra', others)).toBe('art-taken'); // even though cube's owner drew over it
  expect(artProblem(STOCK_ART.heart, 'pyra', others)).toBe('art-taken');
  expect(artProblem('', 'pyra', others)).toBe('art-invalid');
});

test('every player a game hands out has an art field', () => {
  expect(onlineGame(10).players.every((p) => p.art === null)).toBe(true);
});

test('encodeArtCode and decodeArtCode round-trip and reject corrupt codes', () => {
  for (const art of [DOT, BOX, STOCK_ART.orb, STOCK_ART.crown]) {
    const code = encodeArtCode(art);
    expect(code).toMatch(/^PP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{6}$/);
    expect(decodeArtCode(code)).toBe(art);
    expect(decodeArtCode(code.toLowerCase().replace(/-/g, ' '))).toBe(art);
    const bad = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
    expect(decodeArtCode(bad)).toBeNull();
  }
  expect(decodeArtCode('not-a-code')).toBeNull();
});
