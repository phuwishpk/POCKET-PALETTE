import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ME_KEY, SEATS_KEY, dropSeat, keepSeat, lastRoom, me, seatFor, setMe } from '../src/net/seat';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.UTC(2026, 11, 5, 12);
const PLAIN = { name: '', shape: 'orb', art: null };
/** A 2 x 3 block of ink: a head someone drew. */
const DOT = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);

/** A token as the server makes them: 43 characters. Each number gives another one. */
const token = (n: number): string => String(n).padStart(3, '0') + 'k'.repeat(40);
const TOKEN = token(0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  me.value = { name: '', shape: 'orb', art: null };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What a page opened now would start with. */
async function onNextVisit(): Promise<unknown> {
  vi.resetModules();
  return (await import('../src/net/seat')).me.value;
}

test('my look starts plain and is remembered for the next visit', async () => {
  expect(me.value).toEqual(PLAIN);
  expect(await onNextVisit()).toEqual(PLAIN);

  setMe({ name: 'TON' });
  setMe({ shape: 'gem', art: DOT });
  expect(me.value).toEqual({ name: 'TON', shape: 'gem', art: DOT });
  expect(JSON.parse(localStorage.getItem(ME_KEY)!)).toEqual({ name: 'TON', shape: 'gem', art: DOT });
  expect(await onNextVisit()).toEqual({ name: 'TON', shape: 'gem', art: DOT });

  setMe({ art: null });
  expect(await onNextVisit()).toEqual({ name: 'TON', shape: 'gem', art: null });
});

test('a look that was damaged in storage is the plain start again', async () => {
  const damaged = [
    'x',
    'null',
    '[]',
    '"TON"',
    '{"name":7,"shape":"orb","art":null}',
    '{"shape":"orb","art":null}',
    '{"name":"TON","shape":"star","art":null}',
    '{"name":"TON","art":null}',
    '{"name":"TON","shape":"orb"}',
    '{"name":"TON","shape":"orb","art":"111"}',
    // Too few dots of ink to be seen on the board.
    `{"name":"TON","shape":"orb","art":"${'0'.repeat(63)}1"}`,
    // No message to the server may carry a name this long.
    `{"name":"${'N'.repeat(65)}","shape":"orb","art":null}`,
  ];
  for (const raw of damaged) {
    localStorage.setItem(ME_KEY, raw);
    expect(await onNextVisit(), raw).toEqual(PLAIN);
  }
  localStorage.setItem(ME_KEY, `{"name":"${'N'.repeat(64)}","shape":"ring","art":null}`);
  expect(await onNextVisit()).toEqual({ name: 'N'.repeat(64), shape: 'ring', art: null });
});

test('a seat is kept for its room, given back, and dropped', () => {
  expect(seatFor('K7Q2')).toBeNull();
  keepSeat('K7Q2', { token: TOKEN, you: 's2' });
  expect(seatFor('K7Q2')).toEqual({ token: TOKEN, you: 's2' });
  expect(seatFor('ABCD')).toBeNull();

  // Sat down in the same room again: the newer seat is the one that counts.
  keepSeat('K7Q2', { token: token(1), you: 's5' });
  expect(seatFor('K7Q2')).toEqual({ token: token(1), you: 's5' });

  keepSeat('ABCD', { token: token(2), you: 's1' });
  dropSeat('K7Q2');
  expect(seatFor('K7Q2')).toBeNull();
  expect(seatFor('ABCD')).toEqual({ token: token(2), you: 's1' });
  dropSeat('K7Q2');
  dropSeat('ZZZZ');
  expect(seatFor('ABCD')).toEqual({ token: token(2), you: 's1' });
});

test('stored seats: damaged data, old entries and the limit of eight', () => {
  localStorage.setItem(SEATS_KEY, 'x');
  expect(seatFor('K7Q2')).toBeNull();
  expect(lastRoom()).toBeNull();
  dropSeat('K7Q2');
  keepSeat('K7Q2', { token: TOKEN, you: 's2' });
  expect(seatFor('K7Q2')).toEqual({ token: TOKEN, you: 's2' });

  // A seat nobody came back to for a day is forgotten.
  vi.setSystemTime(START + 24 * HOUR);
  expect(seatFor('K7Q2')).toEqual({ token: TOKEN, you: 's2' });
  vi.setSystemTime(START + 24 * HOUR + 1);
  expect(seatFor('K7Q2')).toBeNull();
  // ...and is cleared out of storage with the next thing that is written.
  keepSeat('ABCD', { token: token(1), you: 's1' });
  expect(Object.keys(JSON.parse(localStorage.getItem(SEATS_KEY)!) as object)).toEqual(['ABCD']);
  dropSeat('ABCD');

  // Eight rooms are remembered. A ninth pushes out the one used longest ago.
  const later = START + 30 * HOUR;
  const rooms = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF', 'GGGG', 'HHHH'];
  rooms.forEach((room, i) => {
    vi.setSystemTime(later + i * MINUTE);
    keepSeat(room, { token: token(i), you: 's1' });
  });
  for (const room of rooms) expect(seatFor(room), room).not.toBeNull();
  // AAAA is used again: now BBBB is the one used longest ago.
  vi.setSystemTime(later + 8 * MINUTE);
  keepSeat('AAAA', { token: token(0), you: 's1' });
  vi.setSystemTime(later + 9 * MINUTE);
  keepSeat('JJJJ', { token: token(8), you: 's3' });
  expect(seatFor('BBBB')).toBeNull();
  for (const room of ['AAAA', 'CCCC', 'DDDD', 'EEEE', 'FFFF', 'GGGG', 'HHHH', 'JJJJ']) expect(seatFor(room), room).not.toBeNull();
  expect(seatFor('JJJJ')).toEqual({ token: token(8), you: 's3' });
});

test('the room to come back to is the one used last, for half an hour', () => {
  expect(lastRoom()).toBeNull();
  keepSeat('AAAA', { token: token(1), you: 's1' });
  vi.setSystemTime(START + 10 * MINUTE);
  keepSeat('BBBB', { token: token(2), you: 's4' });
  expect(lastRoom()).toBe('BBBB');

  vi.setSystemTime(START + 15 * MINUTE);
  keepSeat('AAAA', { token: token(1), you: 's1' });
  expect(lastRoom()).toBe('AAAA');

  // The seat in the latest room is given up: there is nothing to come back to there.
  dropSeat('AAAA');
  expect(lastRoom()).toBe('BBBB');

  vi.setSystemTime(START + 40 * MINUTE);
  expect(lastRoom()).toBe('BBBB');
  vi.setSystemTime(START + 40 * MINUTE + 1);
  expect(lastRoom()).toBeNull();
  // The seat itself is still there for whoever opens the room's link.
  expect(seatFor('BBBB')).toEqual({ token: token(2), you: 's4' });
});

test('what is stored is read piece by piece: a bad entry does not cost the good ones', () => {
  const good = `{"token":"${TOKEN}","you":"s2","at":${START}}`;
  localStorage.setItem(
    SEATS_KEY,
    `{"K7Q2":${good},"k7q3":${good},"ABCDE":${good},"AB1D":${good},"__proto__":${good},"constructor":${good},` +
      `"EFGH":{"token":"short","you":"s1","at":${START}},"JKLM":{"token":"${TOKEN}","you":"","at":${START}},` +
      `"NPQR":{"token":"${TOKEN}","you":"s1","at":"noon"},"STUV":{"token":"${TOKEN}","you":"s1"},` +
      `"WXYZ":{"token":"${'k'.repeat(65)}","you":"s1","at":${START}},"A234":{"token":"${TOKEN}","you":7,"at":${START}},` +
      `"B234":null,"C234":[],"D234":"seat","E234":{"token":"${TOKEN}","you":"${'s'.repeat(33)}","at":${START}},` +
      // Times that would never grow old: a number too large to be one, and a number written as text.
      `"F234":{"token":"${TOKEN}","you":"s1","at":1e999},"G234":{"token":"${TOKEN}","you":"s1","at":"${START + 60_000}"}}`,
  );
  expect(seatFor('K7Q2')).toEqual({ token: TOKEN, you: 's2' });
  const none = ['k7q3', 'K7Q3', 'ABCDE', 'AB1D', '__proto__', 'constructor', 'toString', 'EFGH', 'JKLM', 'NPQR', 'STUV', 'WXYZ', 'A234', 'B234', 'C234', 'D234', 'E234', 'F234', 'G234', ''];
  for (const room of none) expect(seatFor(room), room).toBeNull();
  expect(lastRoom()).toBe('K7Q2');

  for (const raw of ['[]', 'null', '7', '"seats"', '{"K7Q2":[]}', `[${good}]`]) {
    localStorage.setItem(SEATS_KEY, raw);
    expect(seatFor('K7Q2'), raw).toBeNull();
    expect(lastRoom(), raw).toBeNull();
  }
});

test('a name that is no room code is never written down', () => {
  for (const room of ['k7q2', 'ABCDE', '__proto__', 'constructor', '']) keepSeat(room, { token: TOKEN, you: 's1' });
  expect(localStorage.getItem(SEATS_KEY) ?? '{}').toBe('{}');
  expect(lastRoom()).toBeNull();
});

test('a browser that keeps nothing: the seat is simply not remembered', () => {
  const refuse = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
  keepSeat('K7Q2', { token: TOKEN, you: 's2' });
  setMe({ name: 'TON' });
  dropSeat('K7Q2');
  expect(seatFor('K7Q2')).toBeNull();
  expect(lastRoom()).toBeNull();
  expect(me.value.name).toBe('TON');
});
