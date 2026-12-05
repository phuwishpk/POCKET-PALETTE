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
  seatProblems,
  send,
  setup,
  setupProblem,
  startGame,
  view,
} from '../src/local/store';
import type { SetupDraft } from '../src/local/store';

const DOT = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);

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
  const tampered = { ...(saved() as GameState), settings: { ...DEFAULT_SETTINGS, goal: 9999, place: 'together' } };
  expect(loadGame(tampered)!.settings).toMatchObject({ goal: 60, place: 'turns', stack: 'allow' });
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
    ['p1', 'mali', 'ring', null],
    ['p2', 'TON', 'heart', DOT],
    ['p3', 'ฟ้า', 'crown', null],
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
  expect(fresh.arts).toEqual(Array(8).fill(null));

  const mended = loadSetup({
    count: 99,
    names: ['OK', 7, 'x'.repeat(500)],
    shapes: ['orb', 'orb'],
    arts: [DOT, 'bad', DOT, STOCK_ART.ring],
    settings: { goal: 12, place: 'together', timer: 45 },
  });
  expect(mended.count).toBe(8);
  expect(mended.names[0]).toBe('OK');
  expect(mended.names[1]).toBe(DEFAULT_NAMES[1]);
  expect(mended.names[2]!.length).toBeLessThanOrEqual(8);
  expect(mended.names).toHaveLength(8);
  expect(mended.shapes).toEqual([...SHAPES]); // not a full set of eight: back to the default order
  expect(mended.arts).toEqual([DOT, null, null, null, null, null, null, null]); // bad, copied and stock drawings are dropped
  expect(mended.settings).toMatchObject({ goal: 10, place: 'turns', timer: DEFAULT_SETTINGS.timer });
});
