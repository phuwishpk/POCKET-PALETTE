import { cellLabel, cellOf, gridOf } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { ASSIST_BELOW, BOARD_SLAB, HEADROOM, HOME, between, cellAtXY, cellXY, fanPegs, fitBoard, fitWindow, isHome, leanOf, loupe, smallestCell, moveAim, pegUnit, poseOf, quarterOf, ringBox, standOn, steer, trackRows, trackSlot } from '../src/board/geometry';
import type { Pose, PoseIn, Turn } from '../src/board/geometry';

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

test('ten sprites on one cell stay near it and carry one badge', () => {
  const out = fanPegs(
    Array.from({ length: 10 }, (_, i) => ({ cell: 5, id: i })),
    10,
  );
  expect(Math.max(...out.map((p) => Math.abs(p.dx)))).toBeCloseTo(12.5);
  expect(out.map((p) => p.badge).filter(Boolean)).toEqual(['x10']);
  expect(out.map((p) => p.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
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

// ── turning the board by hand ───────────────────────────────────────────────

const CORNER = { w: 52, h: 48 };

/** A board as Board.tsx hands it over, in a room it was fitted to. */
function boardIn(room: { w: number; h: number }, turn: Turn, flat = false): PoseIn {
  const fit = fitBoard(room, M, { flat, trackRows: 1 });
  const lean = leanOf(fit.trayH, fit.tilt);
  return { w: fit.trayW, h: fit.trayH, tilt: fit.tilt, eye: lean.eye, slab: BOARD_SLAB, nearY: HEADROOM + lean.height, stageH: HEADROOM + lean.height + lean.slab, peg: pegUnit(fit.cell) * 12, room, turn, corner: CORNER };
}

/** Where a point of the tray (from its middle, `z` above its face) ends up in the room, the way CSS works it out. */
function onScreen(o: PoseIn, pose: Pose, x: number, y: number, z: number): { x: number; y: number } {
  const [p, a] = [(pose.pitch * Math.PI) / 180, (pose.yaw * Math.PI) / 180];
  const [x1, y1] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const y2 = y1 * Math.cos(p) - z * Math.sin(p) + pose.lift - o.h / 2; // from the near edge at rest, where the eye looks
  const z2 = y1 * Math.sin(p) + z * Math.cos(p) + pose.push;
  const seen = o.eye > 0 ? o.eye / (o.eye - z2) : 1;
  return { x: o.room.w / 2 + pose.dx + x1 * seen * pose.scale, y: o.room.h / 2 - o.stageH / 2 + o.nearY + pose.dy + y2 * seen * pose.scale };
}

const ROOMS = [
  { w: 1114, h: 640 },
  { w: 780, h: 900 },
  { w: 366, h: 520 },
  { w: 560, h: 300 },
  { w: 300, h: 170 },
  { w: 420, h: 560 },
];

test('a board nobody has turned lies exactly as it was fitted', () => {
  for (const room of ROOMS) {
    const o = boardIn(room, HOME);
    const pose = poseOf(o);
    expect(pose).toMatchObject({ yaw: 0, pitch: o.tilt, scale: 1, dx: 0, dy: 0 });
    // Its near edge stays where it is and as wide as it is.
    const [left, right] = [onScreen(o, pose, -o.w / 2, o.h / 2, 0), onScreen(o, pose, o.w / 2, o.h / 2, 0)];
    expect(right.x - left.x).toBeCloseTo(o.w, 6);
    expect(left.y).toBeCloseTo(room.h / 2 - o.stageH / 2 + o.nearY, 6);
    // Its far edge is where leanOf says it is.
    expect(onScreen(o, pose, 0, -o.h / 2, 0).y).toBeCloseTo(room.h / 2 - o.stageH / 2 + HEADROOM, 6);
  }
  // Whole turns bring it home.
  expect(isHome({ yaw: 720, pitch: null })).toBe(true);
  expect(isHome({ yaw: -360, pitch: null })).toBe(true);
  expect(isHome({ yaw: 45, pitch: null })).toBe(false);
  expect(isHome({ yaw: 0, pitch: 10 })).toBe(false);
});

test('however the board is turned, all of it stays inside the room, and it uses the room it has', () => {
  for (const room of ROOMS) {
    for (let yaw = -180; yaw <= 360; yaw += 15) {
      for (let pitch = 0; pitch <= 180; pitch += 10) {
        const o = boardIn(room, { yaw, pitch });
        const pose = poseOf(o);
        const said = `${JSON.stringify(room)} yaw ${yaw} pitch ${pitch}`;
        const at = [-1, 1].flatMap((sx) => [-1, 1].flatMap((sy) => [0, -BOARD_SLAB].map((z) => onScreen(o, pose, (sx * o.w) / 2, (sy * o.h) / 2, z))));
        const [xs, ys] = [at.map((q) => q.x), at.map((q) => q.y)];
        expect(Math.min(...xs), said).toBeGreaterThanOrEqual(-0.5);
        expect(Math.max(...xs), said).toBeLessThanOrEqual(room.w + 0.5);
        expect(Math.min(...ys), said).toBeGreaterThanOrEqual(-0.5);
        expect(Math.max(...ys), said).toBeLessThanOrEqual(room.h + 0.5);
        // Turned well away from rest, no corner of its face lies under a button.
        if (Math.abs(yaw % 360) >= 30) {
          for (const q of at) expect(q.y < CORNER.h - 1 && (q.x < CORNER.w / 2 || q.x > room.w - CORNER.w / 2), said).toBe(false);
        }
        // It is only made smaller when it would not fit otherwise.
        expect(pose.scale, said).toBeLessThanOrEqual(1);
        expect(pose.scale, said).toBeGreaterThan(0.2);
      }
    }
  }
});

test('a small turn is a small change: the board does not jump when it is first taken hold of', () => {
  for (const room of ROOMS) {
    const rest = poseOf(boardIn(room, HOME));
    const nudged = poseOf(boardIn(room, { yaw: 0.01, pitch: rest.pitch + 0.01 }));
    for (const key of ['lift', 'push', 'dx', 'dy'] as const) expect(Math.abs(nudged[key] - rest[key]), `${JSON.stringify(room)} ${key}`).toBeLessThan(1);
    expect(Math.abs(nudged.scale - rest.scale)).toBeLessThan(0.01);
  }
});

test('a flat board is not turned, and is laid flat by the shortest way after any number of full turns', () => {
  const flat = { yaw: 0, pitch: 0, lift: 0, push: 0, scale: 1, dx: 0, dy: 0 };
  expect(poseOf(boardIn({ w: 780, h: 900 }, { yaw: 90, pitch: 120 }, true))).toEqual(flat);
  expect(poseOf(boardIn({ w: 780, h: 900 }, { yaw: -90, pitch: 120 }, true))).toEqual(flat);
  expect(poseOf(boardIn({ w: 780, h: 900 }, { yaw: 720, pitch: null }, true))).toEqual({ ...flat, yaw: 720 });
  expect(poseOf(boardIn({ w: 780, h: 900 }, { yaw: -400, pitch: 20 }, true))).toEqual({ ...flat, yaw: -360 });
});

test('on its way from one turn to another the board is in its room at every step', () => {
  expect(between({ yaw: 180, pitch: null }, { yaw: 360, pitch: null }, 0.5, 46)).toEqual({ yaw: 270, pitch: null });
  expect(between({ yaw: 0, pitch: 100 }, HOME, 0.5, 46)).toEqual({ yaw: 0, pitch: 73 });
  // The ends are exact: a board that is put back is at home, not next to it.
  expect(between({ yaw: 10, pitch: 100 }, HOME, 1, 46)).toEqual(HOME);
  for (const room of ROOMS) {
    for (let share = 0; share <= 1; share += 1 / 6) {
      const o = boardIn(room, between({ yaw: 180, pitch: null }, { yaw: 360, pitch: null }, share, boardIn(room, HOME).tilt));
      const pose = poseOf(o);
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
        const at = onScreen(o, pose, x * o.w, y * o.h, 0);
        const say = `${JSON.stringify(room)} ${share}`;
        expect(at.x, say).toBeGreaterThanOrEqual(-1);
        expect(at.x, say).toBeLessThanOrEqual(room.w + 1);
        expect(at.y, say).toBeGreaterThanOrEqual(-1);
        expect(at.y, say).toBeLessThanOrEqual(room.h + 1);
      }
    }
  }
});

test('the d-pad goes the way it points on screen, whichever way the board has been turned', () => {
  expect(quarterOf(HOME)).toBe(0);
  expect([44, 46, 90, 180, 270, 359, -90, 450].map((yaw) => quarterOf({ yaw, pitch: null }))).toEqual([0, 1, 1, 2, 3, 0, 3, 1]);
  const o = boardIn({ w: 1114, h: 640 }, HOME);
  for (const yaw of [0, 90, 180, 270, -90, 20, 400]) {
    for (const pitch of [null, 0, 70, 130]) {
      const turn = { yaw, pitch };
      const at = { ...o, turn };
      const pose = poseOf(at);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const step = steer(turn, dx, dy);
        const [from, to] = [onScreen(at, pose, 0, 0, 0), onScreen(at, pose, step.dx * 20, step.dy * 20, 0)];
        const [mx, my] = [to.x - from.x, to.y - from.y];
        expect(mx * dx + my * dy, `yaw ${yaw} pitch ${pitch} press ${dx},${dy}`).toBeGreaterThan(0);
      }
    }
  }
  // Turned a quarter clockwise, the row letters run right to left: "right" is one row back.
  expect(cellLabel(M, moveAim(M, 'land', cellOf(M, 10, 2), 1, 0, { yaw: 90, pitch: null }))).toBe('B11');
  expect(cellLabel(M, moveAim(M, 'land', cellOf(M, 10, 2), 0, 1, { yaw: 90, pitch: null }))).toBe('C12');
  // Half a turn: everything the other way about, in the loupe as well.
  expect(loupe(M, 'land', 0, { yaw: 180, pitch: null })).toEqual([25, 24, null, 1, 0, null, null, null, null]);
});

test('a peg stands with its foot on its cell and its shadow under it, from every side', () => {
  const at = { x: 100, y: 200 };
  // At rest: 12 units up from the middle of the cell, as wide as 8.
  expect(standOn(at, { dx: 5, dy: 2 }, 4, 0)).toEqual({ left: 89, top: 154, shadow: { left: 91, top: 199, w: 28, h: 14 }, depth: 202 });
  // Seen from the other side the fan runs the other way on the tray, so on screen it runs the same way.
  const behind = standOn(at, { dx: 5, dy: 2 }, 4, 180);
  expect(behind.left + 16).toBeCloseTo(95, 6);
  expect(behind.top + 56).toBeCloseTo(190, 6);
  expect(behind.depth).toBeCloseTo(-198, 6);
  // From the side the shadow lies across the screen still: along the tray's other axis.
  const side = standOn(at, { dx: 0, dy: 0 }, 4, 90).shadow;
  expect(side.w).toBeCloseTo(14, 6);
  expect(side.h).toBeCloseTo(28, 6);
  // From below, the near side of the tray is up the screen: the box ends the other way, so the peg does not stand out of the picture.
  expect(standOn(at, { dx: 5, dy: 2 }, 4, 0, 90).top).toBe(154);
  expect(standOn(at, { dx: 5, dy: 2 }, 4, 0, 140).top).toBe(154 - 16);
});
