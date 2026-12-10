import { cellCount, distance, gridOf } from './board.ts';
import { pickDistinct } from './rng.ts';
import type { Cart, Palette } from './types.ts';

export interface DailyRoundSpec {
  n: 1 | 2 | 3 | 4 | 5;
  cart: Cart;
  palette: Palette;
  target: number;
}

export type DailyRing = 'bull' | 'near' | 'far' | 'miss';

export interface DailyScore {
  dist: number;
  ring: DailyRing;
  points: number;
}

const DAILY_PALETTES: readonly Palette[] = ['classic', 'classic', 'pastel', 'earth', 'hard'];

/** Deterministic positive 32-bit seed from a `YYYY-MM-DD` date string (FNV-1a). */
export function dailySeed(dateKey: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
}

/** Generate the 5 deterministic rounds for `dateKey` (`YYYY-MM-DD`), identical for everyone worldwide. */
export function dailyChallenge(dateKey: string): DailyRoundSpec[] {
  const grid = gridOf('M');
  const picked = pickDistinct(dailySeed(dateKey), cellCount(grid), 5).values;
  return DAILY_PALETTES.map((palette, i) => ({
    n: (i + 1) as 1 | 2 | 3 | 4 | 5,
    cart: 'M',
    palette,
    target: picked[i]!,
  }));
}

/** Score a single Daily Palette guess on the 24x12 board (5 / 3 / 1 / 0). */
export function scoreDailyGuess(target: number, guess: number): DailyScore {
  const dist = distance(gridOf('M'), target, guess);
  if (dist === 0) return { dist, ring: 'bull', points: 5 };
  if (dist === 1) return { dist, ring: 'near', points: 3 };
  if (dist === 2) return { dist, ring: 'far', points: 1 };
  return { dist, ring: 'miss', points: 0 };
}

