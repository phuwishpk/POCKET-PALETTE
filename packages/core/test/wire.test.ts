import { expect, test } from 'vitest';
import { MAX_MESSAGE_BYTES, PROTOCOL, ROOM_ALPHABET, ROOM_CODE_LENGTH, readClientMessage, readRoomCode, readServerMessage, toAction, viewFor } from '../src/index.ts';
import { onlineGame } from './helpers.ts';

test('what both ends agree on', () => {
  expect(PROTOCOL).toBe(4);
  expect(ROOM_CODE_LENGTH).toBe(4);
  expect(MAX_MESSAGE_BYTES).toBe(4096);
  // Nothing that reads as something else when said aloud or copied by hand.
  expect(ROOM_ALPHABET).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
});

test('room codes', () => {
  expect(readRoomCode('K7Q2')).toBe('K7Q2');
  expect(readRoomCode(' k7q2 ')).toBe('K7Q2');
  expect(readRoomCode('k7-q2')).toBe('K7Q2');
  expect(readRoomCode('k7 q2')).toBe('K7Q2');
  for (const bad of ['K7Q', 'K7Q22', 'K7Q0', 'K7QI', 'K7QO', 'K7Q1', 'ก7Q2', '', null, undefined, 4242, ['K7Q2']]) expect(readRoomCode(bad), String(bad)).toBeNull();
});

test('only well-formed messages get through, and only with the fields that belong', () => {
  expect(readClientMessage({ t: 'ping' })).toEqual({ t: 'ping' });
  expect(readClientMessage({ t: 'create', v: 1, name: 'MALI' })).toEqual({ t: 'create', v: 1, name: 'MALI' });
  expect(readClientMessage({ t: 'create', v: 1, name: 'MALI', shape: 'gem', art: null, extra: true })).toEqual({ t: 'create', v: 1, name: 'MALI', shape: 'gem', art: null });
  expect(readClientMessage({ t: 'join', v: 1, room: 'k7q2', name: 'TON', shape: 'cube', art: '1'.repeat(64) })).toEqual({ t: 'join', v: 1, room: 'K7Q2', name: 'TON', shape: 'cube', art: '1'.repeat(64) });
  expect(readClientMessage({ t: 'resume', v: 1, room: 'K7Q2', token: 'x'.repeat(43) })).toEqual({ t: 'resume', v: 1, room: 'K7Q2', token: 'x'.repeat(43) });
  expect(readClientMessage({ t: 'watch', v: 1, room: 'K7Q2', token: 'ignored' })).toEqual({ t: 'watch', v: 1, room: 'K7Q2' });
  // Whoever is named inside an action is dropped: the connection says who is acting.
  expect(readClientMessage({ t: 'act', id: 3, a: { type: 'placePeg', cell: 30, playerId: 'someone-else' } })).toEqual({ t: 'act', id: 3, a: { type: 'placePeg', cell: 30 } });
  expect(readClientMessage({ t: 'act', id: 0, a: { type: 'start', by: 'the-host' } })).toEqual({ t: 'act', id: 0, a: { type: 'start' } });
  expect(readClientMessage({ t: 'act', id: 1, a: { type: 'kick', playerId: 's3' } })).toEqual({ t: 'act', id: 1, a: { type: 'kick', playerId: 's3' } });
  expect(readClientMessage({ t: 'act', id: 1, a: { type: 'setSettings', settings: { goal: 40, nonsense: 1 } } })).toEqual({ t: 'act', id: 1, a: { type: 'setSettings', settings: { goal: 40, nonsense: 1 } } });
  expect(readClientMessage({ t: 'act', id: 1, a: { type: 'setArt', art: null } })).toEqual({ t: 'act', id: 1, a: { type: 'setArt', art: null } });
  expect(readClientMessage({ t: 'act', id: 1, a: { type: 'submitClue', text: 'ทะเล' } })).toEqual({ t: 'act', id: 1, a: { type: 'submitClue', text: 'ทะเล' } });
  expect(readClientMessage({ t: 'act', id: 2, a: { type: 'addPlayer', name: 'FAH', shape: 'pyra', art: null, extra: 1 } })).toEqual({
    t: 'act',
    id: 2,
    a: { type: 'addPlayer', name: 'FAH', shape: 'pyra', art: null },
  });
  expect(readClientMessage({ t: 'act', id: 3, a: { type: 'placePeg', cell: 12, as: 's2' } })).toEqual({ t: 'act', id: 3, a: { type: 'placePeg', cell: 12, as: 's2' } });
  expect(readClientMessage({ t: 'act', id: 4, a: { type: 'leave', playerId: 's3' } })).toEqual({ t: 'act', id: 4, a: { type: 'leave', playerId: 's3' } });
  expect(readClientMessage({ t: 'act', id: 5, a: { type: 'reorderSeat', playerId: 's1', to: 2 } })).toEqual({ t: 'act', id: 5, a: { type: 'reorderSeat', playerId: 's1', to: 2 } });
  expect(readClientMessage({ t: 'act', id: 6, a: { type: 'setTeam', playerId: 's2', team: 'B' } })).toEqual({ t: 'act', id: 6, a: { type: 'setTeam', playerId: 's2', team: 'B' } });
  expect(readClientMessage({ t: 'join', v: 4, room: 'K7Q2', name: 'LATE', nextRound: true })).toEqual({ t: 'join', v: 4, room: 'K7Q2', name: 'LATE', nextRound: true });
  expect(readClientMessage({ t: 'react', kind: 'wow' })).toEqual({ t: 'react', kind: 'wow' });
  expect(readClientMessage({ t: 'react', kind: 'crown', as: 's2' })).toEqual({ t: 'react', kind: 'crown', as: 's2' });
  for (const type of ['unplace', 'next', 'skip', 'endGame', 'again', 'leave']) expect(readClientMessage({ t: 'act', id: 9, a: { type } })).toEqual({ t: 'act', id: 9, a: { type } });
});

test('junk is refused whole', () => {
  const bad: unknown[] = [
    null,
    undefined,
    'x',
    42,
    [],
    {},
    { t: 'nope' },
    { t: 'act' },
    { t: 'act', id: 1 },
    { t: 'act', id: -1, a: { type: 'start' } },
    { t: 'act', id: 1.5, a: { type: 'start' } },
    { t: 'act', id: '1', a: { type: 'start' } },
    { t: 'act', id: 1, a: 'start' },
    { t: 'act', id: 1, a: { type: 'placePeg', cell: '30' } },
    { t: 'act', id: 1, a: { type: 'placePeg', cell: 1.5 } },
    { t: 'act', id: 1, a: { type: 'placePeg' } },
    { t: 'act', id: 1, a: { type: 'pickTarget', index: null } },
    { t: 'act', id: 1, a: { type: 'pickShape', shape: 'blob' } },
    { t: 'act', id: 1, a: { type: 'setArt', art: 12 } },
    { t: 'act', id: 1, a: { type: 'setArt', art: '1'.repeat(65) } },
    { t: 'act', id: 1, a: { type: 'setSettings', settings: 'fast' } },
    { t: 'act', id: 1, a: { type: 'setSettings', settings: [] } },
    { t: 'act', id: 1, a: { type: 'submitClue', text: 7 } },
    { t: 'act', id: 1, a: { type: 'submitClue', text: 'x'.repeat(257) } },
    { t: 'act', id: 1, a: { type: 'kick' } },
    { t: 'act', id: 1, a: { type: 'kick', playerId: '' } },
    { t: 'act', id: 1, a: { type: 'kick', playerId: 'x'.repeat(33) } },
    { t: 'act', id: 1, a: { type: 'addPlayer' } },
    { t: 'act', id: 1, a: { type: 'addPlayer', name: 'A', shape: 'blob' } },
    { t: 'act', id: 1, a: { type: 'placePeg', cell: 5, as: '' } },
    { t: 'act', id: 1, a: { type: 'placePeg', cell: 5, as: 2 } },
    { t: 'act', id: 1, a: { type: 'leave', playerId: '' } },
    { t: 'act', id: 1, a: { type: 'reorderSeat', playerId: '', to: 0 } },
    { t: 'act', id: 1, a: { type: 'reorderSeat', playerId: 's1', to: 1.5 } },
    { t: 'act', id: 1, a: { type: 'setTeam', playerId: 's1', team: 'C' } },
    { t: 'join', v: 4, room: 'K7Q2', name: 'LATE', nextRound: 'yes' },
    { t: 'react', kind: 'fire' },
    { t: 'react', kind: 'wow', as: '' },
    { t: 'create', v: 1 },
    { t: 'create', name: 'A' },
    { t: 'create', v: '1', name: 'A' },
    { t: 'create', v: 1, name: 'x'.repeat(65) },
    { t: 'create', v: 1, name: 'A', shape: 'blob' },
    { t: 'create', v: 1, name: 'A', art: 5 },
    { t: 'join', v: 1, room: 'K7Q2' },
    { t: 'join', v: 1, room: 'K7Q0', name: 'A' },
    { t: 'join', v: 1, name: 'A' },
    { t: 'resume', v: 1, room: 'K7Q2' },
    { t: 'resume', v: 1, room: 'K7Q2', token: 'short' },
    { t: 'resume', v: 1, room: 'K7Q2', token: 'x'.repeat(65) },
    { t: 'watch', v: 1 },
    { t: 'watch', v: 1, room: 4 },
  ];
  for (const raw of bad) expect(readClientMessage(raw), JSON.stringify(raw)).toBeNull();
});

test('what only the server may say is never read from the wire', () => {
  for (const type of ['join', 'connect', 'disconnect', 'away', 'timeout', 'undo']) {
    expect(readClientMessage({ t: 'act', id: 1, a: { type, playerId: 'p1', key: '1:pick:*', name: 'N' } }), type).toBeNull();
  }
});

test('the connection decides who is acting', () => {
  expect(toAction({ type: 'pickShape', shape: 'gem' }, 's2')).toEqual({ type: 'pickShape', playerId: 's2', shape: 'gem' });
  expect(toAction({ type: 'setArt', art: null }, 's2')).toEqual({ type: 'setArt', playerId: 's2', art: null });
  expect(toAction({ type: 'setSettings', settings: { goal: 40 } }, 's1')).toEqual({ type: 'setSettings', by: 's1', settings: { goal: 40 } });
  expect(toAction({ type: 'start' }, 's1')).toEqual({ type: 'start', by: 's1' });
  expect(toAction({ type: 'pickTarget', index: 2 }, 's1')).toEqual({ type: 'pickTarget', playerId: 's1', index: 2 });
  expect(toAction({ type: 'submitClue', text: 'sea' }, 's1')).toEqual({ type: 'submitClue', playerId: 's1', text: 'sea' });
  expect(toAction({ type: 'placePeg', cell: 5 }, 's2')).toEqual({ type: 'placePeg', playerId: 's2', cell: 5 });
  expect(toAction({ type: 'unplace' }, 's2')).toEqual({ type: 'unplace', playerId: 's2' });
  expect(toAction({ type: 'next' }, 's1')).toEqual({ type: 'next', by: 's1' });
  expect(toAction({ type: 'skip' }, 's1')).toEqual({ type: 'skip', by: 's1' });
  expect(toAction({ type: 'endGame' }, 's1')).toEqual({ type: 'endGame', by: 's1' });
  expect(toAction({ type: 'again' }, 's1')).toEqual({ type: 'again', by: 's1' });
  expect(toAction({ type: 'kick', playerId: 's3' }, 's1')).toEqual({ type: 'kick', by: 's1', playerId: 's3' });
  expect(toAction({ type: 'reorderSeat', playerId: 's2', to: 0 }, 's1')).toEqual({ type: 'reorderSeat', by: 's1', playerId: 's2', to: 0 });
  expect(toAction({ type: 'setTeam', playerId: 's2', team: 'A' }, 's1')).toEqual({ type: 'setTeam', by: 's1', playerId: 's2', team: 'A' });
  expect(toAction({ type: 'leave' }, 's2')).toEqual({ type: 'leave', playerId: 's2' });
  expect(toAction({ type: 'addPlayer', name: 'FAH', shape: 'pyra', art: null }, 's3', 's1')).toEqual({
    type: 'join',
    playerId: 's3',
    device: 's1',
    name: 'FAH',
    shape: 'pyra',
    art: null,
  });
});

test('what the server says is checked before a screen is drawn from it', () => {
  const view = viewFor(onlineGame(3), 'b');
  expect(readServerMessage({ t: 'view', view, left: 30000 })).toEqual({ t: 'view', view, left: 30000 });
  expect(readServerMessage({ t: 'view', view, left: null })).toEqual({ t: 'view', view, left: null });
  expect(readServerMessage({ t: 'joined', room: 'K7Q2', you: 's2', token: 'x'.repeat(43) })).toEqual({ t: 'joined', room: 'K7Q2', you: 's2', token: 'x'.repeat(43) });
  expect(readServerMessage({ t: 'watching', room: 'K7Q2' })).toEqual({ t: 'watching', room: 'K7Q2' });
  expect(readServerMessage({ t: 'error', code: 'name-taken' })).toEqual({ t: 'error', code: 'name-taken' });
  expect(readServerMessage({ t: 'error', code: 'cell-taken', id: 4 })).toEqual({ t: 'error', code: 'cell-taken', id: 4 });
  expect(readServerMessage({ t: 'closed', why: 'kicked' })).toEqual({ t: 'closed', why: 'kicked' });
  expect(readServerMessage({ t: 'react', playerId: 's2', kind: 'heart' })).toEqual({ t: 'react', playerId: 's2', kind: 'heart' });
  expect(readServerMessage({ t: 'pong' })).toEqual({ t: 'pong' });

  const bad: unknown[] = [
    null,
    'x',
    [],
    {},
    { t: 'nope' },
    { t: 'view' },
    { t: 'view', view: null, left: null },
    { t: 'view', view: { phase: 'pick' }, left: null },
    { t: 'view', view, left: 'soon' },
    { t: 'view', view },
    { t: 'joined', room: 'K7Q2', you: 's2' },
    { t: 'joined', room: 'nope', you: 's2', token: 'x'.repeat(43) },
    { t: 'watching' },
    { t: 'error' },
    { t: 'error', code: 7 },
    { t: 'closed', why: 'bored' },
    { t: 'react', playerId: '', kind: 'wow' },
    { t: 'react', playerId: 's1', kind: 'nope' },
  ];
  for (const raw of bad) expect(readServerMessage(raw), JSON.stringify(raw)?.slice(0, 60)).toBeNull();
});
