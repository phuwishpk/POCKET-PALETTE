import { expect, test } from 'vitest';
import { dailyChallenge, dailySeed, scoreDailyGuess } from '../src/index.ts';

test('dailyChallenge is deterministic per date and spans 4 palettes across 5 rounds', () => {
  const a = dailyChallenge('2026-12-10');
  const b = dailyChallenge('2026-12-10');
  const next = dailyChallenge('2026-12-11');
  expect(a).toEqual(b);
  expect(a).toHaveLength(5);
  expect(a.map((r) => r.palette)).toEqual(['classic', 'classic', 'pastel', 'earth', 'hard']);
  expect(new Set(a.map((r) => r.target)).size).toBe(5);
  expect(dailySeed('2026-12-10')).not.toBe(dailySeed('2026-12-11'));
  expect(a.map((r) => r.target)).not.toEqual(next.map((r) => r.target));
});

test('scoreDailyGuess scores bull, near, far, and miss', () => {
  expect(scoreDailyGuess(50, 50)).toEqual({ dist: 0, ring: 'bull', points: 5 });
  expect(scoreDailyGuess(50, 51)).toEqual({ dist: 1, ring: 'near', points: 3 });
  expect(scoreDailyGuess(50, 52)).toEqual({ dist: 2, ring: 'far', points: 1 });
  expect(scoreDailyGuess(50, 55)).toEqual({ dist: 5, ring: 'miss', points: 0 });
});

