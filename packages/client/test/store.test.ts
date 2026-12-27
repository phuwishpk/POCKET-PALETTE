import { DEFAULT_SETTINGS, SHAPES, STOCK_ART } from '@pocket-palette/core';
import type { GameState } from '@pocket-palette/core';
import { beforeEach, expect, test } from 'vitest';
import {
  DEFAULT_NAMES,
  SAVE_KEY,
  SETUP_KEY,
  callerView,
  clearGame,
  freshSetup,
  game,
  loadGame,
  loadSetup,
  patchSettings,
  patchSetup,
  playAgain,
  seatArtProblem,
  seatProblems,
  send,
  setSeatLook,
  setup,
  setupProblem,
  startGame,
  view,
} from '../src/local/store';
import type { SetupDraft } from '../src/local/store';

/** A plain 2 x 3 block of ink, and a 3 x 3 block with a highlight in the middle. */
const DOT = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);
const BOX = '0'.repeat(18) + '111' + '0'.repeat(5) + '121' + '0'.repeat(5) + '111' + '0'.repeat(27);

const draft = (over: Partial<SetupDraft>): SetupDraft => ({ ...freshSetup(), ...over });
const saved = (): unknown => JSON.parse(localStorage.getItem(SAVE_KEY)!);

beforeEach(() => {
  clearGame();
  patchSetup(freshSetup());
});

test('a saved game survives a reload at the same step and hides the target', () => {
  startGame(7);
  send({ type: 'pickTarget', playerId: 'p1', index: 0 });
  send({ type: 'submitClue', playerId: 'p1', text: '' });
  send({ type: 'placePeg', playerId: 'p2', cell: 30 });
  const back = loadGame(saved())!;
  expect(back).toEqual(game.value);
  expect(back.phase).toBe('place1');
  expect(view.value!.round!.target).toBeNull();
  expect(callerView()!.round!.target).toBe(back.round!.target);
});

test('broken or foreign saves are ignored', () => {
  startGame(7);
  const good = saved() as GameState;
  expect(loadGame(good)).not.toBeNull();
  const broken: unknown[] = [
    null,
    'x',
    42,
    [],
    {},
    { v: 2 },
    { v: 1, mode: 'online', players: [], phase: 'lobby' },
    { v: 1, mode: 'local', players: 'no', phase: 'pick' },
    { ...good, v: 2 },
    { ...good, mode: 'online' },
    { ...good, phase: 'dancing' },
    { ...good, round: null }, // a round is under way, so there must be one
    { ...good, round: { ...good.round, callerId: 'nobody' } },
    { ...good, round: { ...good.round, options: 'abc' } },
    { ...good, round: { ...good.round, pegs: [{ playerId: 'p2', n: 1, cell: 99999 }] } },
    { ...good, players: good.players.slice(0, 2) },
    { ...good, players: good.players.map((p) => ({ ...p, shape: 'blob' })) },
    { ...good, players: good.players.map((p) => ({ ...p, id: 'same' })) },
    { ...good, players: good.players.map((p) => ({ ...p, score: 'lots' })) },
    { ...good, settings: null },
    { ...good, seed: 'x' },
  ];
  for (const raw of broken) expect(loadGame(raw), JSON.stringify(raw)?.slice(0, 80)).toBeNull();
});

test('a save from before characters existed still loads', () => {
  startGame(7);
  const old = saved() as GameState;
  const stripped = { ...old, players: old.players.map(({ art: _art, ...rest }) => rest) };
  expect(loadGame(stripped)!.players.every((p) => p.art === null)).toBe(true);
});

test('settings in a save are repaired, not trusted', () => {
  startGame(7);
  const tampered = { ...(saved() as GameState), settings: { ...DEFAULT_SETTINGS, goal: 9999, place: 'sideways', stack: 'forbid' } };
  expect(loadGame(tampered)!.settings).toMatchObject({ goal: 60, place: 'turns', stack: 'forbid' });
});

test('setup problems', () => {
  expect(setupProblem(draft({ count: 3, names: ['A', ' ', 'C', '', '', '', '', ''] }))).toBe('blank');
  expect(setupProblem(draft({ count: 3, names: ['A', 'a', 'C', '', '', '', '', ''] }))).toBe('duplicate');
  expect(setupProblem(draft({ count: 3, names: ['A', 'B', 'C', 'A', '', '', '', ''] }))).toBeNull();
  expect(setupProblem(freshSetup())).toBeNull();
});

test('each seat is told what is wrong with its own name', () => {
  const d = draft({ count: 4, names: ['A', '', 'a', 'D', 'A', '', '', ''] });
  expect(seatProblems(d)).toEqual(['duplicate', 'blank', 'duplicate', null]);
});

test('rejected actions change nothing', () => {
  startGame(7);
  const before = game.value;
  const stored = localStorage.getItem(SAVE_KEY);
  expect(send({ type: 'placePeg', playerId: 'p2', cell: 1 })).toBe('bad-phase');
  expect(game.value).toBe(before);
  expect(localStorage.getItem(SAVE_KEY)).toBe(stored);
});

test('a game is only started from a setup without problems', () => {
  patchSetup({ count: 3, names: ['A', 'a', 'C', '', '', '', '', ''] });
  startGame(7);
  expect(game.value).toBeNull();
  expect(send({ type: 'start', by: 'p1' })).toBe('bad-phase');
});

test('the game seats the first players of the setup with their names, pegs and drawings', () => {
  const shapes = [...SHAPES].reverse();
  patchSetup({ count: 3, names: [' mali ', 'TON', 'ฟ้า', 'x', 'x', 'x', 'x', 'x'], shapes, arts: [null, DOT, null, null, null, null, null, null] });
  patchSettings({ goal: 20 });
  startGame(7);
  expect(game.value!.phase).toBe('pick');
  expect(game.value!.settings.goal).toBe(20);
  expect(game.value!.players.map((p) => [p.id, p.name, p.shape, p.art])).toEqual([
    ['p1', 'mali', 'bolt', null],
    ['p2', 'TON', 'moon', DOT],
    ['p3', 'ฟ้า', 'ring', null],
  ]);
});

test('clearing the game forgets the save', () => {
  startGame(7);
  expect(localStorage.getItem(SAVE_KEY)).not.toBeNull();
  clearGame();
  expect(game.value).toBeNull();
  expect(view.value).toBeNull();
  expect(callerView()).toBeNull();
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
});

test('the setup is remembered', () => {
  patchSetup({ count: 6, names: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] });
  patchSettings({ goal: 45, bull: 7 });
  const back = loadSetup(JSON.parse(localStorage.getItem(SETUP_KEY)!));
  expect(back).toEqual(setup.value);
  expect(back.count).toBe(6);
  expect(back.settings).toMatchObject({ goal: 45, bull: 7 });
});

test('a damaged setup is repaired piece by piece', () => {
  const fresh = freshSetup();
  expect(loadSetup(null)).toEqual(fresh);
  expect(loadSetup('junk')).toEqual(fresh);
  expect(fresh).toMatchObject({ count: 4, names: DEFAULT_NAMES, shapes: [...SHAPES], settings: DEFAULT_SETTINGS });
  expect(fresh.arts).toEqual(Array(10).fill(null));

  const mended = loadSetup({
    count: 99,
    names: ['OK', 7, 'x'.repeat(500)],
    shapes: ['orb', 'orb'],
    arts: [DOT, 'bad', DOT, STOCK_ART.ring],
    settings: { goal: 12, place: 'together', timer: 45 },
  });
  expect(mended.count).toBe(10);
  expect(mended.names[0]).toBe('OK');
  expect(mended.names[1]).toBe(DEFAULT_NAMES[1]);
  expect(mended.names[2]!.length).toBeLessThanOrEqual(8);
  expect(mended.names).toHaveLength(10);
  expect(mended.shapes).toEqual([...SHAPES]); // not a full set: back to the default order
  expect(mended.arts).toEqual([DOT, ...Array(9).fill(null)]); // bad, copied and stock drawings are dropped
  expect(mended.settings).toMatchObject({ goal: 10, place: 'together', timer: DEFAULT_SETTINGS.timer });
});

test('a setup kept from when a table seated eight keeps its seats, and gains the two new ones', () => {
  const old = {
    count: 8,
    names: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    shapes: ['ring', 'cube', 'pyra', 'gem', 'plus', 'crown', 'heart', 'orb'],
    arts: [null, DOT, null, null, null, null, null, null],
    teams: ['B', 'B', 'A', 'A', 'A', 'B', 'A', 'B'],
    settings: { goal: 25 },
  };
  const now = loadSetup(old);
  expect(now.count).toBe(8);
  expect(now.names).toEqual([...old.names, ...DEFAULT_NAMES.slice(8)]);
  expect(now.shapes).toEqual([...old.shapes, 'moon', 'bolt']);
  expect(now.arts).toEqual([...old.arts, null, null]);
  expect(now.teams).toEqual([...old.teams, 'A', 'B']);
  expect(now.settings.goal).toBe(25);
  // Eight shapes, but not eight different ones: that is no order to keep.
  expect(loadSetup({ ...old, shapes: [...old.shapes.slice(1), 'cube'] }).shapes).toEqual([...SHAPES]);
  expect(loadSetup({ ...old, shapes: [...old.shapes.slice(1), 'star'] }).shapes).toEqual([...SHAPES]);
});

test('a full table of ten starts a game, every player with a head of their own', () => {
  patchSetup({ count: 10 });
  expect(startGame(7)).toBe(true);
  expect(game.value!.players).toHaveLength(10);
  expect(new Set(game.value!.players.map((p) => p.shape)).size).toBe(10);
});

test('choosing a stock peg another seat holds swaps the two', () => {
  setSeatLook(1, { shape: 'cube', art: DOT });
  setSeatLook(0, { shape: 'cube', art: null });
  expect(setup.value.shapes.slice(0, 3)).toEqual(['cube', 'orb', 'pyra']);
  expect([...setup.value.shapes].sort()).toEqual([...SHAPES].sort());
  // The seat that had to give up its stock head keeps its own drawing.
  expect(setup.value.arts.slice(0, 2)).toEqual([null, DOT]);
});

test('a seat can wear a drawing, and its own stock head is not a drawing', () => {
  setSeatLook(2, { shape: 'pyra', art: BOX });
  expect(setup.value.arts[2]).toBe(BOX);
  expect(loadSetup(JSON.parse(localStorage.getItem(SETUP_KEY)!)).arts[2]).toBe(BOX);
  setSeatLook(2, { shape: 'pyra', art: STOCK_ART.pyra });
  expect(setup.value.arts[2]).toBeNull();
});

test('a drawing that copies another seat is a problem', () => {
  setSeatLook(1, { shape: 'cube', art: DOT });
  expect(seatArtProblem(0, DOT)).toBe('art-taken');
  expect(seatArtProblem(1, DOT)).toBeNull(); // your own drawing is not a copy
  expect(seatArtProblem(0, BOX)).toBeNull();
  expect(seatArtProblem(0, STOCK_ART.ring)).toBe('art-taken'); // stock heads are chosen, not redrawn
  expect(seatArtProblem(0, '0'.repeat(64))).toBe('art-invalid');
  expect(seatArtProblem(99, BOX)).toBe('art-invalid');
});

test('a look that cannot be worn never pushes out the seat that had it first', () => {
  setSeatLook(3, { shape: 'gem', art: DOT });
  setSeatLook(0, { shape: 'orb', art: DOT });
  expect(setup.value.arts[0]).toBeNull();
  expect(setup.value.arts[3]).toBe(DOT);
  setSeatLook(0, { shape: 'orb', art: 'junk' });
  expect(setup.value.arts[0]).toBeNull();
  const before = setup.value;
  setSeatLook(10, { shape: 'orb', art: BOX });
  setSeatLook(-1, { shape: 'orb', art: BOX });
  expect(setup.value).toBe(before);
});

test('playing again keeps the players, their looks and the rules, and starts round 1 from zero', () => {
  patchSetup({ count: 3, arts: [null, DOT, null, null, null, null, null, null] });
  patchSettings({ goal: 20 });
  startGame(7);
  // Play one round so that there are scores to wipe, then end the game.
  const target = game.value!.round!.options[0]!;
  send({ type: 'pickTarget', playerId: 'p1', index: 0 });
  send({ type: 'submitClue', playerId: 'p1', text: '' });
  send({ type: 'placePeg', playerId: 'p2', cell: target });
  send({ type: 'placePeg', playerId: 'p3', cell: target });
  send({ type: 'next', by: 'p1' });
  send({ type: 'submitClue', playerId: 'p1', text: '' });
  send({ type: 'timeout', key: view.value!.waiting!.key });
  send({ type: 'timeout', key: view.value!.waiting!.key });
  send({ type: 'next', by: 'p1' });
  expect(game.value!.players.map((p) => p.score)).toEqual([2, 5, 5]);
  expect(playAgain()).toBe(false); // the game is not over yet
  expect(game.value!.phase).toBe('reveal');

  send({ type: 'endGame', by: 'p1' });
  expect(game.value!.phase).toBe('gameover');
  const seedBefore = game.value!.seed;
  expect(playAgain()).toBe(true);
  const again = game.value!;
  expect(again.phase).toBe('pick');
  expect(again.round).toMatchObject({ n: 1, callerId: 'p1', pegs: [], clues: [], target: null });
  expect(again.winners).toEqual([]);
  expect(again.settings.goal).toBe(20);
  expect(again.players.map((p) => [p.name, p.score, p.art])).toEqual([
    ['MALI', 0, null],
    ['TON', 0, DOT],
    ['FAH', 0, null],
  ]);
  // The random run goes on: the new game does not replay the colours of the last one.
  expect(again.seed).not.toBe(seedBefore);
  expect(saved()).toEqual(again);
});

test('there is nothing to play again without a game', () => {
  expect(playAgain()).toBe(false);
  expect(game.value).toBeNull();
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
});

test('Pass & Play supports Team Mode: team selection, validation (>=4 and both A & B), and team game start', () => {
  patchSettings({ teams: 'two' });
  patchSetup({ count: 3 });
  expect(setupProblem(setup.value)).toBe('teams');
  expect(startGame(1)).toBe(false);

  patchSetup({ count: 4, teams: ['A', 'A', 'A', 'A', 'A', 'B', 'A', 'B'] });
  expect(setupProblem(setup.value)).toBe('teams');
  expect(startGame(1)).toBe(false);

  patchSetup({ count: 4, teams: ['A', 'A', 'B', 'B', 'A', 'B', 'A', 'B'] });
  expect(setupProblem(setup.value)).toBeNull();
  expect(startGame(1)).toBe(true);
  expect(game.value!.settings.teams).toBe('two');
  expect(game.value!.players.map((p) => p.team)).toEqual(['A', 'A', 'B', 'B']);
});
