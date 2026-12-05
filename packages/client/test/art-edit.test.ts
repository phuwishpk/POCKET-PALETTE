import { ART_MIN_INK, isArt } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { EMPTY_ART, inkCount, lineTo, paint, randomArt, toneAt } from '../src/art/edit';

/** A small repeatable random source, so a failing picture can be reproduced. */
function lcg(seed: number): () => number {
  return () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
}

test('an empty canvas is 64 empty dots', () => {
  expect(EMPTY_ART).toBe('0'.repeat(64));
  expect(inkCount(EMPTY_ART)).toBe(0);
});

test('paint sets one dot, or two with mirror on', () => {
  expect(paint(EMPTY_ART, 1, 0, 1, false)).toBe('01' + '0'.repeat(62));
  expect(paint(EMPTY_ART, 1, 0, 2, true).slice(0, 8)).toBe('02000020');
  expect(paint(EMPTY_ART, 3, 2, 1, true).slice(16, 24)).toBe('00011000');
  expect(paint(EMPTY_ART, 7, 7, 1, false)).toBe('0'.repeat(63) + '1');
});

test('painting over a dot replaces it, and tone 0 rubs it out', () => {
  const ink = paint(EMPTY_ART, 2, 3, 1, true);
  expect(paint(ink, 2, 3, 2, false).slice(24, 32)).toBe('00200100');
  expect(paint(ink, 5, 3, 0, true)).toBe(EMPTY_ART);
});

test('painting off the canvas changes nothing', () => {
  for (const [x, y] of [[9, 0], [8, 0], [-1, 0], [0, 8], [0, -1], [1.5, 0], [Number.NaN, 0]] as const) {
    expect(paint(EMPTY_ART, x, y, 1, true)).toBe(EMPTY_ART);
  }
});

test('toneAt reads a dot, and everything off the canvas is empty', () => {
  const art = paint(paint(EMPTY_ART, 4, 6, 1, false), 0, 0, 2, false);
  expect(toneAt(art, 4, 6)).toBe(1);
  expect(toneAt(art, 0, 0)).toBe(2);
  expect(toneAt(art, 3, 6)).toBe(0);
  expect(toneAt(art, 8, 0)).toBe(0);
  expect(toneAt(art, 0, -1)).toBe(0);
});

test('only ink dots count as ink', () => {
  let art = EMPTY_ART;
  for (let x = 0; x < 5; x++) art = paint(art, x, 1, 1, false);
  art = paint(art, 6, 1, 2, false);
  expect(inkCount(art)).toBe(5);
});

test('random characters are always playable and symmetric', () => {
  const rand = lcg(1);
  for (let i = 0; i < 200; i++) {
    const art = randomArt(rand);
    expect(isArt(art), art).toBe(true);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) expect(toneAt(art, x, y) === 0, art).toBe(toneAt(art, 7 - x, y) === 0);
  }
});

test('random characters stand on the neck of the peg and are not all alike', () => {
  const rand = lcg(7);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const art = randomArt(rand);
    seen.add(art);
    // The stand joins the head under the two middle columns of the bottom row.
    expect(toneAt(art, 3, 7), art).not.toBe(0);
    expect(toneAt(art, 4, 7), art).not.toBe(0);
  }
  expect(seen.size).toBeGreaterThan(150);
});

test('a random source stuck at either end still gives a playable character', () => {
  for (const stuck of [0, 0.5, 0.999999, 1]) {
    const art = randomArt(() => stuck);
    expect(isArt(art), art).toBe(true);
    expect(inkCount(art)).toBeGreaterThanOrEqual(ART_MIN_INK);
  }
});

test('a fast stroke leaves no gaps between where it was and where it is', () => {
  expect(lineTo(1, 1, 4, 1)).toEqual([[2, 1], [3, 1], [4, 1]]); // the start is already painted
  expect(lineTo(0, 0, 3, 3)).toEqual([[1, 1], [2, 2], [3, 3]]);
  expect(lineTo(6, 2, 4, 2)).toEqual([[5, 2], [4, 2]]);
  expect(lineTo(2, 2, 2, 2)).toEqual([]);
  // A steep line steps along the rows and never jumps more than one dot.
  const steep = lineTo(5, 7, 4, 2);
  expect(steep).toHaveLength(5);
  expect(steep[steep.length - 1]).toEqual([4, 2]);
  let [px, py] = [5, 7];
  for (const [x, y] of steep) {
    expect(Math.max(Math.abs(x - px), Math.abs(y - py))).toBe(1);
    [px, py] = [x, y];
  }
});
