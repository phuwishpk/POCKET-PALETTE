import { cellLabel, cellOf, gridOf } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { ASSIST_BELOW, BOARD_SLAB, HEADROOM, cellAtXY, cellXY, fanPegs, fitBoard, fitWindow, leanOf, loupe, smallestCell, moveAim, pegUnit, ringBox, trackRows, trackSlot } from '../src/board/geometry';

const M = gridOf('M');

test('orientation picks the bigger cell', () => {
  expect(fitBoard({ w: 1114, h: 640 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'land', cell: 44, track: true, tilt: 50 });
  expect(fitBoard({ w: 780, h: 900 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'port', cell: 48, track: false, tilt: 46 });
  expect(fitBoard({ w: 366, h: 520 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'port', cell: 27 });
  expect(fitBoard({ w: 366, h: 520 }, M, { flat: true, trackRows: 0 })).toMatchObject({ orient: 'port', cell: 18, tilt: 0 });
});

test('the tray is the cells plus its gutters, and the track when it fits', () => {
  const wide = fitBoard({ w: 1114, h: 640 }, M, { flat: false, trackRows: 1 });
  expect(wide).toMatchObject({ nx: 24, ny: 12, trayW: 24 * 44 + 40, trayH: 12 * 44 + 40 + 38 + 10 });
  const tall = fitBoard({ w: 780, h: 900 }, M, { flat: false, trackRows: 1 });
  expect(tall).toMatchObject({ nx: 12, ny: 24, trayW: 12 * 48 + 40, trayH: 24 * 48 + 40 });
});

test('a leaning tray is seen in depth: its far edge is drawn smaller, and it takes about half its height on screen', () => {
  // Flat, a tray is what it is.
  expect(leanOf(600, 0)).toEqual({ eye: 0, far: 1, height: 600, slab: 0 });
  // The eye stands three tray depths away, whatever the size of the tray: every board leans the same.
  const lying = leanOf(600, 50);
  expect(lying.eye).toBe(1800);
  expect(lying.far).toBeCloseTo(3 / (3 + Math.sin((50 * Math.PI) / 180)), 6);
  expect(lying.far).toBeGreaterThan(0.75);
  expect(lying.far).toBeLessThan(0.85);
  expect(lying.height).toBeCloseTo(600 * Math.cos((50 * Math.PI) / 180) * lying.far, 6);
  expect(lying.height / 600).toBeLessThan(0.55);
  expect(lying.slab).toBeCloseTo(BOARD_SLAB * Math.sin((50 * Math.PI) / 180), 6);
  expect(leanOf(1200, 50).far).toBeCloseTo(lying.far, 6);
});

test('the smallest cell on screen is a far one when the board leans: that is the one a fingertip has to hit', () => {
  const room = { w: 1300, h: 700 };
  const flat = fitBoard(room, M, { flat: true, trackRows: 1 });
  expect(flat.cell).toBe(48);
  expect(smallestCell(flat)).toBe(48);
  const lying = fitBoard(room, M, { flat: false, trackRows: 1 });
  expect(lying.cell).toBe(48);
  expect(smallestCell(lying)).toBeCloseTo(48 * leanOf(lying.trayH, 50).far, 6);
  // The biggest board there is has far cells under the size a fingertip needs: leaning, the D-pad and loupe are always there.
  expect(smallestCell(lying)).toBeLessThan(ASSIST_BELOW);
  expect(smallestCell(flat)).toBeGreaterThanOrEqual(ASSIST_BELOW);
});

test('a leaning board still fits the room it is given', () => {
  for (const room of [
    { w: 1114, h: 640 },
    { w: 780, h: 900 },
    { w: 366, h: 520 },
    { w: 820, h: 300 },
    { w: 1400, h: 380 },
    { w: 340, h: 300 },
  ]) {
    const fit = fitBoard(room, M, { flat: false, trackRows: 1 });
    const lean = leanOf(fit.trayH, fit.tilt);
    expect(fit.trayW, JSON.stringify(room)).toBeLessThanOrEqual(room.w);
    expect(HEADROOM + lean.height + lean.slab, JSON.stringify(room)).toBeLessThanOrEqual(room.h);
  }
});

test('a track that would shrink the cells below 30px is left out', () => {
  // 30px cells with the track (34px without): big enough, the track stays.
  expect(fitBoard({ w: 1000, h: 480 }, M, { flat: true, trackRows: 1 })).toMatchObject({ orient: 'land', cell: 30, track: true });
  // 22px cells with a two-row track, 29px without it.
  expect(fitBoard({ w: 900, h: 420 }, M, { flat: true, trackRows: 2 })).toMatchObject({ orient: 'land', cell: 29, track: false });
});

test('a space too small for any board still gives a usable answer', () => {
  const fit = fitBoard({ w: 0, h: 0 }, M, { flat: false, trackRows: 1 });
  expect(fit.cell).toBeGreaterThanOrEqual(1);
  expect(Number.isFinite(fit.trayW) && Number.isFinite(fit.trayH)).toBe(true);
});

test('a cell keeps its identity when the board turns', () => {
  const c11 = cellOf(M, 10, 2);
  expect(cellXY(M, 'land', c11)).toEqual({ x: 10, y: 2 });
  expect(cellXY(M, 'port', c11)).toEqual({ x: 2, y: 10 });
  for (const o of ['land', 'port'] as const) {
    for (const cell of [0, c11, 287]) {
      const p = cellXY(M, o, cell);
      expect(cellAtXY(M, o, p.x, p.y)).toBe(cell);
    }
  }
});

test('d-pad moves in screen directions and stops at edges', () => {
  expect(cellLabel(M, moveAim(M, 'port', cellOf(M, 10, 2), 1, 0))).toBe('D11');
  expect(cellLabel(M, moveAim(M, 'land', cellOf(M, 10, 2), 1, 0))).toBe('C12');
  expect(moveAim(M, 'land', 0, -1, -1)).toBe(0);
  expect(moveAim(M, 'port', 287, 1, 1)).toBe(287);
  expect(cellLabel(M, moveAim(M, 'land', null, 0, 0))).toBe('G13');
  expect(cellLabel(M, moveAim(M, 'port', null, 1, 0))).toBe('G13');
});

test('loupe is 3x3 in screen order with holes off-board', () => {
  expect(loupe(M, 'land', 0)).toEqual([null, null, null, null, 0, 1, null, 24, 25]);
  // Upright, the screen's x axis runs along the rows: right of A1 is B1, below it is A2.
  expect(loupe(M, 'port', 0)).toEqual([null, null, null, null, 0, 24, null, 1, 25]);
});

test('eight sprites on one cell stay near it and carry one badge', () => {
  const out = fanPegs(
    Array.from({ length: 8 }, (_, i) => ({ cell: 5, id: i })),
    10,
  );
  expect(Math.max(...out.map((p) => Math.abs(p.dx)))).toBeCloseTo(12.5);
  expect(out.map((p) => p.badge).filter(Boolean)).toEqual(['x8']);
  expect(out.map((p) => p.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(fanPegs([{ cell: 1 }, { cell: 2 }], 10).every((p) => p.dx === 0 && p.badge === '')).toBe(true);
  expect(fanPegs([{ cell: 1 }, { cell: 1, ghost: true }], 10).map((p) => p.badge)).toEqual(['x2', '']);
});

test('pegs on different cells fan out separately', () => {
  const out = fanPegs([{ cell: 1 }, { cell: 2 }, { cell: 1 }, { cell: 2 }, { cell: 2 }], 10);
  expect(out.map((p) => p.dx)).toEqual([-5, -10, 5, 0, 10]);
  expect(out.map((p) => p.dy)).toEqual([0, 0, 2, 2, 4]);
  expect(out.map((p) => p.badge)).toEqual(['', '', 'x2', '', 'x3']);
});

test('track folds after 31 cells and clamps at GOAL', () => {
  expect(trackRows(30).map((r) => r.length)).toEqual([31]);
  expect(trackRows(60).map((r) => r.length)).toEqual([31, 30]);
  expect(trackRows(35)[1]).toEqual([31, 32, 33, 34, 35]);
  expect(trackRows(10)[0]).toHaveLength(11);
  expect(trackSlot(30, 38)).toEqual({ row: 0, col: 30 });
  expect(trackSlot(60, 31)).toEqual({ row: 1, col: 0 });
  expect(trackSlot(30, -4)).toEqual({ row: 0, col: 0 });
});

test('pegs are drawn in whole pixels on big cells and half pixels on small ones', () => {
  expect(pegUnit(48)).toBe(5);
  expect(pegUnit(44)).toBe(4);
  expect(pegUnit(40)).toBe(4);
  expect(pegUnit(30)).toBe(3);
  expect(pegUnit(24)).toBe(2.5);
  expect(pegUnit(18)).toBe(2);
  expect(pegUnit(1)).toBe(1.5);
});

test('score rings are boxes in screen cells, cut off at the board edge', () => {
  expect(ringBox(M, 'land', cellOf(M, 10, 5), 1)).toEqual({ x: 9, y: 4, w: 3, h: 3 });
  expect(ringBox(M, 'land', cellOf(M, 10, 5), 2)).toEqual({ x: 8, y: 3, w: 5, h: 5 });
  expect(ringBox(M, 'land', cellOf(M, 0, 0), 2)).toEqual({ x: 0, y: 0, w: 3, h: 3 });
  expect(ringBox(M, 'land', cellOf(M, 23, 11), 1)).toEqual({ x: 22, y: 10, w: 2, h: 2 });
  // Upright, columns run down the screen.
  expect(ringBox(M, 'port', cellOf(M, 23, 0), 1)).toEqual({ x: 0, y: 22, w: 2, h: 2 });
});

test('a preferred orientation is kept unless it costs more than a fifth of the cell size', () => {
  // Nearly a tie: upright wins by nature, lying down is close enough to be kept when asked for.
  const near = { w: 1000, h: 860 };
  expect(fitBoard(near, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'port', cell: 48 });
  expect(fitBoard(near, M, { flat: false, trackRows: 1, prefer: 'land' })).toMatchObject({ orient: 'land', cell: 40, track: true });
  expect(fitBoard(near, M, { flat: false, trackRows: 1, prefer: 'port' })).toMatchObject({ orient: 'port', cell: 48 });
  // Far from a tie: the preference gives way.
  expect(fitBoard({ w: 780, h: 900 }, M, { flat: false, trackRows: 1, prefer: 'land' })).toMatchObject({ orient: 'port', cell: 48 });
  expect(fitBoard({ w: 1400, h: 500 }, M, { flat: false, trackRows: 1, prefer: 'port' })).toMatchObject({ orient: 'land', cell: 48 });
});

test('the close-up window takes four fifths of the width', () => {
  // Seven cells of 40px, an 8px frame on each side, and room above for the pegs.
  expect(fitWindow({ w: 358, h: null }, true)).toMatchObject({ cell: 40, tray: 294, height: 324, tilt: 0 });
  // Leaning back, the same cells need less height.
  expect(fitWindow({ w: 358, h: null }, false)).toMatchObject({ cell: 40, tray: 294, height: 271, tilt: 38 });
});

test('a short box shrinks the close-up until it fits', () => {
  // 33px cells need 275px; 34px cells would need 282.
  expect(fitWindow({ w: 358, h: 280 }, true)).toMatchObject({ cell: 33, height: 275 });
  expect(fitWindow({ w: 358, h: 275 }, true).cell).toBe(33);
  expect(fitWindow({ w: 358, h: 274 }, true).cell).toBe(32);
  // A box with room to spare changes nothing.
  expect(fitWindow({ w: 358, h: 900 }, true).cell).toBe(40);
});

test('the close-up says how much height it can use at its width', () => {
  // From 20px cells up to what the width allows, whatever height it has now.
  expect(fitWindow({ w: 358, h: 280 }, true)).toMatchObject({ min: 184, max: 324 });
  expect(fitWindow({ w: 358, h: null }, true)).toMatchObject({ min: 184, max: 324 });
});

test('the cells of the close-up stay between 20 and 64 pixels', () => {
  expect(fitWindow({ w: 2000, h: null }, true).cell).toBe(64);
  expect(fitWindow({ w: 0, h: 0 }, true)).toMatchObject({ cell: 20, height: 184 });
  expect(fitWindow({ w: 358, h: 50 }, false).cell).toBe(20);
});
