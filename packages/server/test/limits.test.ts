import { expect, test } from 'vitest';
import { CREATE_WINDOW_MS, Counter, DEFAULT_LIMITS, MESSAGE_WINDOW_MS, MISS_WINDOW_MS, NO_LIMITS } from '../src/limits.ts';
import { fakeClock } from './helpers.ts';

test('a counter lets `max` through per window and forgets old hits', () => {
  const clock = fakeClock();
  const counter = new Counter(3, 1000, clock);
  expect([counter.hit('a'), counter.hit('a'), counter.hit('a'), counter.hit('a')]).toEqual([true, true, true, false]);
  expect(counter.full('a')).toBe(true);
  expect(counter.full('b')).toBe(false);
  expect(counter.hit('b')).toBe(true); // every key has a count of its own
  clock.advance(999);
  expect(counter.hit('a')).toBe(false);
  clock.advance(1);
  expect(counter.full('a')).toBe(false);
  expect(counter.hit('a')).toBe(true);
});

test('the window slides: each hit ages out on its own', () => {
  const clock = fakeClock();
  const counter = new Counter(3, 1000, clock);
  counter.hit('a');
  clock.advance(400);
  counter.hit('a');
  clock.advance(400);
  counter.hit('a');
  clock.advance(200); // the first hit is a second old
  expect([counter.hit('a'), counter.hit('a')]).toEqual([true, false]);
  clock.advance(400); // so is the second
  expect([counter.hit('a'), counter.hit('a')]).toEqual([true, false]);
});

test('a refused hit is not counted: hammering does not keep the door shut', () => {
  const clock = fakeClock();
  const counter = new Counter(3, 1000, clock);
  for (let i = 0; i < 3; i++) counter.hit('a');
  clock.advance(500);
  for (let i = 0; i < 10; i++) expect(counter.hit('a')).toBe(false);
  clock.advance(500);
  expect(counter.hit('a')).toBe(true);
});

test('sweeping forgets the keys that have nothing left to count', () => {
  const clock = fakeClock();
  const counter = new Counter(3, 1000, clock);
  counter.hit('a');
  clock.advance(600);
  counter.hit('b');
  expect(counter.size).toBe(2);
  clock.advance(400);
  counter.sweep();
  expect(counter.size).toBe(1);
  clock.advance(600);
  counter.sweep();
  expect(counter.size).toBe(0);
});

test('no limit means nothing is refused and nothing is kept', () => {
  const counter = new Counter(Infinity, 1000, fakeClock());
  for (let i = 0; i < 10_000; i++) expect(counter.hit('a')).toBe(true);
  expect(counter.full('a')).toBe(false);
  expect(counter.size).toBe(0);
});

test('the limits are the ones the plan names', () => {
  expect(DEFAULT_LIMITS).toEqual({ rooms: 200, socketsPerIp: 20, creates: 6, misses: 30, messages: 60, strikes: 3, watchers: 24 });
  expect([CREATE_WINDOW_MS, MISS_WINDOW_MS, MESSAGE_WINDOW_MS]).toEqual([600_000, 600_000, 10_000]);
  // Switched off (the browser tests play every part from one address), junk still gets a socket closed.
  expect(NO_LIMITS).toEqual({ rooms: Infinity, socketsPerIp: Infinity, creates: Infinity, misses: Infinity, messages: Infinity, strikes: 3, watchers: 24 });
});
