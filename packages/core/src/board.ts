import type { Cart, Palette } from './types.ts';

export interface Grid {
  cols: number;
  rows: number;
}

const GRIDS: Record<Cart, Grid> = {
  S: Object.freeze({ cols: 16, rows: 8 }),
  M: Object.freeze({ cols: 24, rows: 12 }),
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const gridOf = (cart: Cart): Grid => GRIDS[cart];
export const cellCount = (g: Grid): number => g.cols * g.rows;

/** Cells are numbered row by row: `row * cols + col`. */
export const cellOf = (g: Grid, c: number, r: number): number => r * g.cols + c;
export const colOf = (g: Grid, cell: number): number => cell % g.cols;
export const rowOf = (g: Grid, cell: number): number => Math.floor(cell / g.cols);

export const isCell = (g: Grid, x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < cellCount(g);

/** Row letter + column number, e.g. `C11`. The label never changes with screen orientation. */
export const cellLabel = (g: Grid, cell: number): string => LETTERS[rowOf(g, cell)] + (colOf(g, cell) + 1);

/** Hue runs along the columns, light to dark down the rows, shaped by the chosen colour cartridge `palette`. */
export function cellColor(g: Grid, cell: number, palette: Palette = 'classic'): string {
  const fracX = colOf(g, cell) / g.cols;
  const t = g.rows > 1 ? rowOf(g, cell) / (g.rows - 1) : 0;
  switch (palette) {
    case 'pastel': {
      const h = Math.round(fracX * 360 + 20) % 360;
      const L = 0.95 - t * 0.27;
      const C = 0.04 + 0.075 * Math.sin(Math.PI * (0.12 + 0.76 * t));
      return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h})`;
    }
    case 'earth': {
      const h = Math.round(fracX * 260 + 25) % 360;
      const L = 0.88 - t * 0.58;
      const C = 0.025 + 0.08 * Math.sin(Math.PI * (0.15 + 0.7 * t));
      return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h})`;
    }
    case 'hard': {
      const h = Math.round(fracX * 180 + 130) % 360;
      const L = 0.82 - t * 0.4;
      const C = 0.055 + 0.085 * Math.sin(Math.PI * (0.15 + 0.7 * t));
      return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h})`;
    }
    default: {
      const h = Math.round(fracX * 360 + 20) % 360;
      const L = 0.93 - t * 0.6;
      const C = 0.04 + 0.16 * Math.sin(Math.PI * (0.1 + 0.8 * t));
      return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h})`;
    }
  }
}

/** Chebyshev distance: a diagonal step counts as 1. The board has edges; nothing wraps. */
export const distance = (g: Grid, a: number, b: number): number =>
  Math.max(Math.abs(colOf(g, a) - colOf(g, b)), Math.abs(rowOf(g, a) - rowOf(g, b)));
