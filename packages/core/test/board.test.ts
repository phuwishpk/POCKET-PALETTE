import { expect, test } from 'vitest';
import { cellColor, cellCount, cellLabel, cellOf, colOf, distance, gridOf, isCell, pickDistinct, nextRandom, rowOf } from '../src/index.ts';

const M = gridOf('M');
const S = gridOf('S');

test('grids', () => {
  expect(M).toEqual({ cols: 24, rows: 12 });
  expect(S).toEqual({ cols: 16, rows: 8 });
  expect(cellCount(M)).toBe(288);
  expect(cellCount(S)).toBe(128);
});

test('cell index round-trips through column and row', () => {
  const cell = cellOf(M, 10, 2);
  expect(cell).toBe(58);
  expect(colOf(M, cell)).toBe(10);
  expect(rowOf(M, cell)).toBe(2);
});

test('labels: row letter + column number', () => {
  expect(cellLabel(M, 0)).toBe('A1');
  expect(cellLabel(M, cellOf(M, 10, 2))).toBe('C11');
  expect(cellLabel(M, 287)).toBe('L24');
  expect(cellLabel(S, 127)).toBe('H16');
});

test('colours', () => {
  expect(cellColor(M, 0)).toBe('oklch(0.930 0.089 20)');
  expect(cellColor(M, cellOf(M, 13, 5))).toBe('oklch(0.657 0.199 215)');
});

test('every cell of a board has its own colour across all cartridge palettes', () => {
  for (const palette of ['classic', 'pastel', 'earth', 'hard'] as const) {
    for (const g of [M, S]) {
      const seen = new Set(Array.from({ length: cellCount(g) }, (_, cell) => cellColor(g, cell, palette)));
      expect(seen.size, `${palette} ${g.cols}x${g.rows}`).toBe(cellCount(g));
    }
  }
  const mid = cellOf(M, 13, 5);
  const samples = new Set(['classic', 'pastel', 'earth', 'hard'].map((p) => cellColor(M, mid, p as 'classic' | 'pastel' | 'earth' | 'hard')));
  expect(samples.size).toBe(4);
});

test('distance is Chebyshev and never wraps', () => {
  expect(distance(M, cellOf(M, 10, 2), cellOf(M, 12, 3))).toBe(2);
  expect(distance(M, cellOf(M, 10, 2), cellOf(M, 10, 2))).toBe(0);
  expect(distance(M, cellOf(M, 0, 5), cellOf(M, 23, 5))).toBe(23);
});

test('isCell rejects junk', () => {
  for (const x of [-1, 288, 1.5, '3', null, undefined, NaN]) expect(isCell(M, x)).toBe(false);
  expect(isCell(M, 0)).toBe(true);
  expect(isCell(M, 287)).toBe(true);
  expect(isCell(S, 128)).toBe(false);
});

test('nextRandom is deterministic and stays in [0, 1)', () => {
  let seed = 42;
  for (let i = 0; i < 200; i++) {
    const r = nextRandom(seed);
    expect(r).toEqual(nextRandom(seed));
    expect(r.value).toBeGreaterThanOrEqual(0);
    expect(r.value).toBeLessThan(1);
    seed = r.seed;
  }
});

test('pickDistinct', () => {
  const a = pickDistinct(1, 288, 3);
  const b = pickDistinct(1, 288, 3);
  expect(a).toEqual(b);
  expect(new Set(a.values).size).toBe(3);
  expect(a.values.every((v) => isCell(M, v))).toBe(true);
  expect(a.seed).not.toBe(1);
  expect(pickDistinct(9, 3, 3).values.slice().sort()).toEqual([0, 1, 2]);
});
