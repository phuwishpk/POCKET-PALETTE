import { cellOf, colOf, rowOf } from '@pocket-palette/core';
import type { Grid } from '@pocket-palette/core';

/**
 * The board can lie either way: `land` shows columns left to right (24 x 12),
 * `port` turns it a quarter so the long side runs down the screen (12 x 24).
 * A cell is the same cell either way: C11 stays C11.
 */
export type Orient = 'land' | 'port';

/** Degrees the tray leans back in 3D view. */
export const TILT = { land: 50, port: 46 } as const;
/** How far the eye stands from the near edge of a leaning tray, in tray depths: what is far is drawn smaller. */
export const EYE = 3;
export const MAX_CELL = 48;
/** When the smallest cell on screen is narrower than this a fingertip covers several cells, so the D-pad and loupe appear. */
export const ASSIST_BELOW = 40;

/** Tray furniture, in px. GUTTER holds the row and column labels. */
export const GUTTER = 22;
export const PAD = 10;
export const FRAME = 4;
/** Thickness of the tray's front edge. */
export const SLAB = 14;
/** The same on the full board, which is seen from further back. */
export const BOARD_SLAB = 22;
/** Room above the tray for pegs standing on the far row. */
export const HEADROOM = 30;
export const TRACK_ROW = 38;
export const TRACK_GAP = 10;
/** The score track is only built into the tray if the cells stay at least this big. */
export const TRACK_MIN_CELL = 30;

const TRACK_PER_ROW = 31;

export interface Fit {
  orient: Orient;
  /** Side of one cell in px. */
  cell: number;
  /** Cells across and down the screen. */
  nx: number;
  ny: number;
  /** Degrees; 0 in flat view. */
  tilt: number;
  /** Size of the tray before it is tilted. */
  trayW: number;
  trayH: number;
  /** Is the score track part of the tray? */
  track: boolean;
}

/** A tray as it is seen once it leans back. */
export interface Lean {
  /** Distance from the eye to the screen in px, for CSS `perspective`; 0 when the tray lies flat. */
  eye: number;
  /** The size of the far edge as a share of the near one. */
  far: number;
  /** The height the tray takes on screen. */
  height: number;
  /** The height its front edge takes on screen. */
  slab: number;
}

/**
 * How a tray `trayH` deep is seen when it leans back by `tilt` degrees around its near edge.
 * The near edge keeps its size; the far edge is `far` times as wide.
 */
export function leanOf(trayH: number, tilt: number): Lean {
  if (tilt === 0) return { eye: 0, far: 1, height: trayH, slab: 0 };
  const lean = (tilt * Math.PI) / 180;
  const far = EYE / (EYE + Math.sin(lean));
  return { eye: EYE * trayH, far, height: trayH * Math.cos(lean) * far, slab: BOARD_SLAB * Math.sin(lean) };
}

/** The width on screen of the smallest cell of a board: a far one, when it leans. */
export const smallestCell = (fit: Fit): number => fit.cell * leanOf(fit.trayH, fit.tilt).far;

// ── turning the board by hand ───────────────────────────────────────────────

/** How the players have turned a board that is shown in 3D. */
export interface Turn {
  /** Degrees round the upright axis, clockwise as seen from above. It keeps counting past 360. */
  yaw: number;
  /** Degrees it leans back: 0 is seen from straight above, 90 edge-on, 180 from straight below. Null = as the board leans by itself. */
  pitch: number | null;
}

/** A board nobody has turned. */
export const HOME: Turn = Object.freeze({ yaw: 0, pitch: null });

export const isHome = (turn: Turn): boolean => turn.pitch === null && turn.yaw % 360 === 0;

/** The turn `share` of the way (0 to 1) from one to another, on a board that leans by `tilt` when it is left alone. */
export function between(from: Turn, to: Turn, share: number, tilt: number): Turn {
  if (share >= 1) return to;
  const [a, b] = [from.pitch ?? tilt, to.pitch ?? tilt];
  return { yaw: from.yaw + (to.yaw - from.yaw) * share, pitch: from.pitch === null && to.pitch === null ? null : a + (b - a) * share };
}

/** The quarter turn nearest to how far the board is turned: 0 to 3, clockwise. */
export const quarterOf = (turn: Turn): number => ((Math.round(turn.yaw / 90) % 4) + 4) % 4;

/** The step on the tray that goes in the screen direction `dx`, `dy` once the board has been turned. */
export function steer(turn: Turn, dx: number, dy: number): { dx: number; dy: number } {
  // From below, what was up is down.
  const down = turn.pitch !== null && turn.pitch > 90 ? -dy : dy;
  switch (quarterOf(turn)) {
    case 1:
      return { dx: down, dy: -dx };
    case 2:
      return { dx: -dx, dy: -down };
    case 3:
      return { dx: -down, dy: dx };
    default:
      return { dx, dy: down };
  }
}

export interface PoseIn {
  /** Size of the tray before it leans, and how it leans by itself (0 = shown flat). */
  w: number;
  h: number;
  tilt: number;
  /** Distance of the eye (see Lean); 0 = seen without depth. */
  eye: number;
  /** Thickness of the tray. */
  slab: number;
  /** The stage it stands on: its height, and how far down it the near edge of the tray lies at rest. */
  stageH: number;
  nearY: number;
  /** Height of a peg from its foot to the top of its head. */
  peg: number;
  /** The room there is, with the stage in the middle of it. */
  room: { w: number; h: number };
  turn: Turn;
  /** The upper corners of the room hold buttons this wide and high, and the cells must stay clear of them. */
  corner?: { w: number; h: number };
}

/** Where a turned tray goes. `lift` and `push` move the tray in space; `scale`, `dx` and `dy` move the finished picture. */
export interface Pose {
  yaw: number;
  pitch: number;
  /** Down the screen, and towards the eye, before it is turned round its middle. */
  lift: number;
  push: number;
  /** About the point the eye looks at: the middle of the near edge at rest. */
  scale: number;
  dx: number;
  dy: number;
}

/**
 * Turn a tray round its middle and keep all of it in the room: its nearest corner stays as far from the eye as the
 * near edge is at rest, and the picture is made smaller only when it would not fit otherwise, and centred.
 * Where it would reach under the buttons in the corners it moves down out of their way.
 * A board at rest comes out exactly as `fitBoard` laid it.
 */
export function poseOf(o: PoseIn): Pose {
  // Laid flat it is straight, but keeps the full turns it has made: it must not whirl through them on its way down.
  if (o.tilt === 0) return { yaw: Math.round(o.turn.yaw / 360) * 360 + 0, pitch: 0, lift: 0, push: 0, scale: 1, dx: 0, dy: 0 };
  const { yaw } = o.turn;
  const pitch = o.turn.pitch ?? o.tilt;
  const [round, lean] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  /** From the middle of the tray to the corner that reaches furthest towards the viewer. */
  const reach = (o.w / 2) * Math.abs(Math.sin(round)) + (o.h / 2) * Math.abs(Math.cos(round));
  const lift = o.h / 2 - reach * Math.abs(Math.cos(lean));
  const push = -reach * Math.sin(lean);
  if (isHome(o.turn)) return { yaw, pitch, lift, push, scale: 1, dx: 0, dy: 0 };

  // The eight corners of the tray as they are seen, measured from the point the eye looks at.
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  // Pegs stick out over the top edge: by the usual headroom as the board leans at rest, by all their height when it is seen edge-on.
  const head = Math.max(HEADROOM, o.peg - ((o.peg - HEADROOM) * Math.abs(Math.cos(lean))) / Math.cos((o.tilt * Math.PI) / 180));
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      const x = sx * o.w * Math.cos(round) - sy * o.h * Math.sin(round);
      const y = sx * o.w * Math.sin(round) + sy * o.h * Math.cos(round);
      for (const z of [0, -o.slab]) {
        const away = y * Math.sin(lean) + z * Math.cos(lean) + push;
        const seen = o.eye > 0 ? o.eye / (o.eye - away) : 1;
        const down = (y * Math.cos(lean) - z * Math.sin(lean) + lift - o.h / 2) * seen;
        left = Math.min(left, x * seen);
        right = Math.max(right, x * seen);
        top = Math.min(top, z === 0 ? down - head : down);
        bottom = Math.max(bottom, down);
      }
    }
  }
  const fitted = Math.min(1, o.room.w / (right - left), o.room.h / (bottom - top));
  // The room taken off the top grows from nothing, with the turn and with how far the picture reaches under a button: nothing jumps.
  const beside = (o.room.w - fitted * (right - left)) / 2;
  const off = Math.abs(yaw - Math.round(yaw / 360) * 360) + Math.abs(pitch - o.tilt);
  const corner = o.corner ?? { w: 0, h: 0 };
  const kept = corner.w === 0 ? 0 : corner.h * clamp((2 * (corner.w - beside)) / corner.w, 0, 1) * Math.min(1, off / 30);
  const scale = Math.min(fitted, (o.room.h - kept) / (bottom - top));
  const above = Math.max(kept, (o.room.h - scale * (bottom - top)) / 2);
  return { yaw, pitch, lift, push, scale, dx: (-scale * (left + right)) / 2, dy: above - (o.room.h - o.stageH) / 2 - o.nearY - scale * top };
}

/**
 * Where a peg stands on a tray that is turned by `yaw` and leans by `pitch`: the corner of its box, and its shadow. `at` is the middle of
 * its cell and `fan` its place among the pegs that share the cell, across and down the screen; `u` is the size of a peg unit.
 * `depth` grows towards the viewer.
 */
export function standOn(
  at: { x: number; y: number },
  fan: { dx: number; dy: number },
  u: number,
  yaw = 0,
  pitch = 0,
): { left: number; top: number; shadow: { left: number; top: number; w: number; h: number }; depth: number } {
  const round = (yaw * Math.PI) / 180;
  const [sin, cos] = [Math.sin(round), Math.cos(round)];
  /** The point of the tray `x` across and `y` down the screen from the middle of the cell. */
  const spot = (x: number, y: number): { x: number; y: number } => ({ x: at.x + x * cos + y * sin, y: at.y - x * sin + y * cos });
  // A peg is 8 x 14 units and stands on the last two: its box ends that much nearer to the viewer than its foot.
  // (Seen from below the near side of the tray is up the screen, so there it is the other way about.)
  const base = spot(fan.dx, fan.dy + (pitch > 90 ? -2 : 2) * u);
  const dark = spot(fan.dx, fan.dy + u);
  const foot = spot(fan.dx, fan.dy);
  // The shadow keeps to the lines of the tray, and is as wide across the screen as it can be on them.
  const w = 7 * u * Math.abs(cos) + 3.5 * u * Math.abs(sin);
  const h = 3.5 * u * Math.abs(cos) + 7 * u * Math.abs(sin);
  return { left: base.x - 4 * u, top: base.y - 14 * u, shadow: { left: dark.x - w / 2, top: dark.y - h / 2, w, h }, depth: foot.x * sin + foot.y * cos };
}

function fitOne(avail: { w: number; h: number }, grid: Grid, orient: Orient, flat: boolean, trackRowCount: number): Fit {
  const nx = orient === 'land' ? grid.cols : grid.rows;
  const ny = orient === 'land' ? grid.rows : grid.cols;
  const tilt = flat ? 0 : TILT[orient];
  const chromeW = GUTTER + PAD + 2 * FRAME;
  const chromeH = chromeW + (trackRowCount > 0 ? trackRowCount * TRACK_ROW + TRACK_GAP : 0);
  // Leaning the tray back squeezes its height on screen: by cos(tilt), and again by how far its far edge is.
  const seen = leanOf(1, tilt);
  const roomH = (avail.h - HEADROOM - seen.slab) / seen.height;
  const cellW = Math.floor((avail.w - chromeW) / nx);
  const cellH = Math.floor((roomH - chromeH) / ny);
  const cell = Math.max(1, Math.min(cellW, cellH, MAX_CELL));
  return { orient, cell, nx, ny, tilt, trayW: nx * cell + chromeW, trayH: ny * cell + chromeH, track: trackRowCount > 0 };
}

/** A preferred orientation is kept while its cells are at least this share of the other one's. */
const PREFER_KEEPS = 0.8;

/**
 * The biggest board that fits `avail`, trying both orientations (a tie goes to `land`).
 * The score track is only offered lying down, and is dropped when it would cost too much cell size.
 * `prefer` names the way the board lay a moment ago: it stays that way unless turning it
 * gains a lot, so the board does not flip between two screens of the same game.
 */
export function fitBoard(avail: { w: number; h: number }, grid: Grid, o: { flat: boolean; trackRows: number; prefer?: Orient }): Fit {
  let land = fitOne(avail, grid, 'land', o.flat, o.trackRows);
  if (land.track && land.cell < TRACK_MIN_CELL) land = fitOne(avail, grid, 'land', o.flat, 0);
  const port = fitOne(avail, grid, 'port', o.flat, 0);
  const best = port.cell > land.cell ? port : land;
  if (o.prefer === undefined || o.prefer === best.orient) return best;
  const kept = o.prefer === 'land' ? land : port;
  return kept.cell >= best.cell * PREFER_KEEPS ? kept : best;
}

/** Where a cell sits on screen, in cells from the top-left corner. */
export function cellXY(g: Grid, o: Orient, cell: number): { x: number; y: number } {
  const col = colOf(g, cell);
  const row = rowOf(g, cell);
  return o === 'land' ? { x: col, y: row } : { x: row, y: col };
}

/** The cell at a screen position. The caller keeps `x` and `y` on the board. */
export function cellAtXY(g: Grid, o: Orient, x: number, y: number): number {
  return o === 'land' ? cellOf(g, x, y) : cellOf(g, y, x);
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/**
 * One D-pad step in screen directions, stopping at the edges.
 * With nothing aimed yet, the first press puts the cursor in the middle.
 */
export function moveAim(g: Grid, o: Orient, cell: number | null, dx: number, dy: number, turn: Turn = HOME): number {
  if (cell === null) return cellOf(g, Math.floor(g.cols / 2), Math.floor(g.rows / 2));
  const nx = o === 'land' ? g.cols : g.rows;
  const ny = o === 'land' ? g.rows : g.cols;
  const at = cellXY(g, o, cell);
  const step = steer(turn, dx, dy);
  return cellAtXY(g, o, clamp(at.x + step.dx, 0, nx - 1), clamp(at.y + step.dy, 0, ny - 1));
}

/** The 3 x 3 cells around `cell` as they appear on screen, row by row; `null` where the board ends. */
export function loupe(g: Grid, o: Orient, cell: number, turn: Turn = HOME): (number | null)[] {
  const nx = o === 'land' ? g.cols : g.rows;
  const ny = o === 'land' ? g.rows : g.cols;
  const at = cellXY(g, o, cell);
  const out: (number | null)[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const step = steer(turn, dx, dy);
      const x = at.x + step.dx;
      const y = at.y + step.dy;
      out.push(x >= 0 && x < nx && y >= 0 && y < ny ? cellAtXY(g, o, x, y) : null);
    }
  }
  return out;
}

/**
 * Pegs sharing a cell are fanned out sideways so each stays visible, never further than
 * 1.25 x `spread` from the cell centre however many there are. The last real peg of a
 * shared cell carries the count (`x3`). Order is kept.
 */
export function fanPegs<T extends { cell: number; ghost?: boolean }>(pegs: T[], spread: number): (T & { dx: number; dy: number; badge: string })[] {
  const groups = new Map<number, number[]>();
  pegs.forEach((p, i) => {
    const group = groups.get(p.cell);
    if (group) group.push(i);
    else groups.set(p.cell, [i]);
  });

  const out = pegs.map((p) => ({ ...p, dx: 0, dy: 0, badge: '' }));
  for (const members of groups.values()) {
    const n = members.length;
    if (n < 2) continue;
    const step = Math.min(spread, (2.5 * spread) / (n - 1));
    members.forEach((index, i) => {
      const peg = out[index]!;
      peg.dx = (i - (n - 1) / 2) * step;
      peg.dy = 2 * i;
    });
    const last = members.filter((index) => !pegs[index]!.ghost).at(-1);
    if (last !== undefined) out[last]!.badge = `x${n}`;
  }
  return out;
}

/** The score track 0..goal, folded into rows of at most 31 cells. */
export function trackRows(goal: number): number[][] {
  const rows: number[][] = [];
  for (let score = 0; score <= goal; score++) {
    if (score % TRACK_PER_ROW === 0) rows.push([]);
    rows.at(-1)!.push(score);
  }
  return rows;
}

/** Where a pawn with `score` stands. Past the goal it waits on the last cell. */
export function trackSlot(goal: number, score: number): { row: number; col: number } {
  const at = clamp(score, 0, goal);
  return { row: Math.floor(at / TRACK_PER_ROW), col: at % TRACK_PER_ROW };
}

/**
 * Screen pixels per peg pixel for a given cell size (a peg is 8 units wide, about four fifths of a cell).
 * Whole numbers keep the pixel art crisp on any screen; small cells only happen on phones,
 * whose screens are dense enough for half steps.
 */
export function pegUnit(cell: number): number {
  return cell >= 30 ? Math.round(cell / 10) : Math.max(1.5, Math.round(cell / 5) / 2);
}

/** The square of cells within `reach` of `target`, in screen cells, cut off at the board's edge. */
export function ringBox(g: Grid, o: Orient, target: number, reach: number): { x: number; y: number; w: number; h: number } {
  const nx = o === 'land' ? g.cols : g.rows;
  const ny = o === 'land' ? g.rows : g.cols;
  const at = cellXY(g, o, target);
  const x = Math.max(0, at.x - reach);
  const y = Math.max(0, at.y - reach);
  return { x, y, w: Math.min(nx - 1, at.x + reach) - x + 1, h: Math.min(ny - 1, at.y + reach) - y + 1 };
}

/** Cells along each side of the close-up window: the target, the two rings, and one more cell all round. */
export const WINDOW_SIDE = 7;
const WINDOW_MAX_CELL = 64;
const WINDOW_MIN_CELL = 20;
/** Degrees the window leans back in 3D view. */
const WINDOW_LEAN = 38;
/** The share of the width the cells take: the rest is air on both sides. */
const WINDOW_SHARE = 0.8;
/** Ink between the frame and the cells. */
const WINDOW_INSET = 4;

export interface WindowFit {
  cell: number;
  /** One side of the square tray, frame included. */
  tray: number;
  /** From the corner of the tray to its first cell. */
  origin: number;
  tilt: number;
  /** How tall the window stands on screen with these cells. */
  height: number;
  /** The least and the most height the window can use at this width. */
  min: number;
  max: number;
}

/**
 * The close-up window in a box `w` wide: its cells are as big as the width allows, and in a box
 * of a known height `h` they shrink until the window fits that too (never below 20px:
 * a box shorter than `min` is overflowed, and the page scrolls).
 */
export function fitWindow(avail: { w: number; h: number | null }, flat: boolean): WindowFit {
  const tilt = flat ? 0 : WINDOW_LEAN;
  const lean = (tilt * Math.PI) / 180;
  const origin = FRAME + WINDOW_INSET;
  const trayOf = (cell: number): number => WINDOW_SIDE * cell - 2 + 2 * origin;
  // Whole pixels, so a box of exactly this height measures as big enough.
  const heightOf = (cell: number): number => Math.ceil(HEADROOM + trayOf(cell) * Math.cos(lean) + SLAB * Math.sin(lean));

  const widest = clamp(Math.floor((avail.w * WINDOW_SHARE) / WINDOW_SIDE), WINDOW_MIN_CELL, WINDOW_MAX_CELL);
  let cell = widest;
  if (avail.h !== null) while (cell > WINDOW_MIN_CELL && heightOf(cell) > avail.h) cell--;
  return { cell, tray: trayOf(cell), origin, tilt, height: heightOf(cell), min: heightOf(WINDOW_MIN_CELL), max: heightOf(widest) };
}
