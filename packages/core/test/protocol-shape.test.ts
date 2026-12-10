import { expect, test } from 'vitest';
import { PROTOCOL, viewFor } from '../src/index.ts';
import type { Action, GameState } from '../src/index.ts';
import { onlineLobby, place, run } from './helpers.ts';

const wireShape = {
  protocol: 4,
  paths: [
    'final',
    'history',
    'history[]',
    'history[].callerId',
    'history[].clues',
    'history[].clues[]',
    'history[].gains',
    'history[].gains.a',
    'history[].gains.b',
    'history[].gains.c',
    'history[].n',
    'history[].pegs',
    'history[].pegs[]',
    'history[].pegs[].cell',
    'history[].pegs[].n',
    'history[].pegs[].playerId',
    'history[].target',
    'history[].void',
    'hostId',
    'mode',
    'paused',
    'phase',
    'players',
    'players[]',
    'players[].art',
    'players[].away',
    'players[].connected',
    'players[].device',
    'players[].id',
    'players[].name',
    'players[].pending',
    'players[].score',
    'players[].shape',
    'players[].team',
    'round',
    'round.callerId',
    'round.clues',
    'round.clues[]',
    'round.done',
    'round.done[]',
    'round.gains',
    'round.gains.a',
    'round.gains.b',
    'round.gains.c',
    'round.n',
    'round.nextCallerId',
    'round.options',
    'round.options[]',
    'round.pegs',
    'round.pegs[]',
    'round.pegs[].cell',
    'round.pegs[].n',
    'round.pegs[].playerId',
    'round.placing',
    'round.target',
    'round.turnId',
    'round.void',
    'settings',
    'settings.bull',
    'settings.caller',
    'settings.cart',
    'settings.clues',
    'settings.daily',
    'settings.far',
    'settings.goal',
    'settings.near',
    'settings.palette',
    'settings.place',
    'settings.stack',
    'settings.teams',
    'settings.timer',
    'waiting',
    'waiting.ids',
    'waiting.ids[]',
    'waiting.key',
    'waiting.kind',
    'waiting.seconds',
    'winners',
    'winners[]',
    'you',
    'yours',
    'yours[]',
  ],
};

function collectPaths(value: unknown, path: string, paths: Set<string>): void {
  if (path) paths.add(path);
  if (Array.isArray(value)) {
    paths.add(`${path}[]`);
    for (const item of value) collectPaths(item, `${path}[]`, paths);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) collectPaths(item, path ? `${path}.${key}` : key, paths);
  }
}

function roundStates(placeMode: 'turns' | 'together'): GameState[] {
  let s = onlineLobby(3, { place: placeMode });
  const states = [s];
  const actions: Action[] = [
    { type: 'start', by: 'a' },
    { type: 'pickTarget', playerId: 'a', index: 0 },
    { type: 'submitClue', playerId: 'a', text: 'sea' },
    place('b', 1),
    place('c', 2),
    { type: 'submitClue', playerId: 'a', text: 'deep sea' },
    place('b', 3),
    place('c', 4),
    { type: 'endGame', by: 'a' },
  ];
  for (const action of actions) {
    s = run(s, action);
    states.push(s);
  }
  return states;
}

test('the view wire shape is pinned to its protocol number', () => {
  const paths = new Set<string>();
  for (const s of [...roundStates('turns'), ...roundStates('together')]) {
    for (const seat of ['a', 'b', null]) collectPaths(viewFor(s, seat), '', paths);
  }
  expect(
    { protocol: PROTOCOL, paths: [...paths].sort() },
    'The shape of the view changed, so bump PROTOCOL in wire.ts and update this list together.',
  ).toEqual(wireShape);
});
