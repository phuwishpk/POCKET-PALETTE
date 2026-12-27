import { createGame, viewFor } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { formatResultText, winnersRow } from '../src/play/shareCard';

/** The pixel face is about two thirds as wide as it is high, give or take: wide enough to stand for the real one. */
const wide = (text: string, px: number): number => text.length * px * 0.72;

test('every winner has a peg on the share picture, in the middle of the box and inside it', () => {
  for (let n = 1; n <= 10; n++) {
    const row = winnersRow(Array.from({ length: n }, () => 'WWWWWWWW'), wide);
    expect(row.xs, `${n} winners`).toHaveLength(n);
    const [left, right] = [row.xs[0]!, row.xs[n - 1]! + 8 * row.u];
    expect(left).toBeGreaterThanOrEqual(60);
    expect(right).toBeLessThanOrEqual(660);
    expect(Math.abs(left + right - 720)).toBeLessThanOrEqual(1);
    for (const line of row.lines) expect(wide(line, row.px), `${n} winners: ${line}`).toBeLessThanOrEqual(600);
    expect(row.lines.join(' · ').split(' · ')).toHaveLength(n);
  }
});

test('up to four winners with short names look as they always did', () => {
  expect(winnersRow(['MALI', 'TON'], wide)).toEqual({ u: 8, xs: [284, 372], px: 34, lines: ['MALI · TON'] });
});

test('the awards are told in words, not by the names the game has for them', () => {
  const view = viewFor(createGame({ mode: 'local', seed: 1, players: [{ name: 'MALI' }, { name: 'TON' }, { name: 'FAH' }] }), null);
  const player = view.players[0]!;
  const text = formatResultText(view, (['bull', 'caller', 'near'] as const).map((kind) => ({ kind, player, count: 2 })));
  expect(text).not.toContain('award.');
  expect(text).toContain('สายตาเหยี่ยว: MALI (ตรงเป้า 2 ครั้ง)');
});
