import { expect, test } from 'vitest';
import { apply, createGame, dailyChallenge, dailySeed, scoreDailyGuess, turnOf } from '../src/index.ts';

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

test('a daily multiplayer game plays the exact 5 daily colours and ends after round 5', () => {
  const dateKey = '2026-12-11';
  const expected = dailyChallenge(dateKey);
  let s = createGame({ mode: 'online', seed: 1, settings: { daily: dateKey, clues: 1 } });
  const step = (a: Parameters<typeof apply>[1]): void => {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  };
  step({ type: 'join', playerId: 'a', name: 'MALI' });
  step({ type: 'join', playerId: 'b', name: 'TON' });
  step({ type: 'join', playerId: 'c', name: 'FAH' });
  step({ type: 'start', by: 'a' });

  for (let i = 0; i < 5; i++) {
    expect(s.phase).toBe('clue1');
    expect(s.settings.palette).toBe(expected[i]!.palette);
    expect(s.round!.target).toBe(expected[i]!.target);
    const caller = s.round!.callerId;
    step({ type: 'submitClue', playerId: caller, text: 'daily' });
    while (turnOf(s) !== null) step({ type: 'placePeg', playerId: turnOf(s)!, cell: expected[i]!.target });
    expect(s.phase).toBe('reveal');
    step({ type: 'next', by: 'a' });
  }
  expect(s.phase).toBe('gameover');
  expect(s.history).toHaveLength(5);
  expect(s.players.every((p) => p.score > 0)).toBe(true);
});

