/**
 * Drawing a character's head: pure functions over the 64-character picture (see core/art.ts).
 * Nothing here touches the screen.
 */
import { ART_SIZE } from '@pocket-palette/core';

/** 0 = empty, 1 = ink, 2 = highlight. */
export type Tone = 0 | 1 | 2;

export const EMPTY_ART = '0'.repeat(ART_SIZE * ART_SIZE);

const HALF = ART_SIZE / 2;

const onCanvas = (x: number, y: number): boolean => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < ART_SIZE && y < ART_SIZE;

/** The dot at column `x`, row `y`. Everything off the canvas is empty. */
export function toneAt(art: string, x: number, y: number): Tone {
  if (!onCanvas(x, y)) return 0;
  const dot = art[y * ART_SIZE + x];
  return dot === '1' ? 1 : dot === '2' ? 2 : 0;
}

/** `art` with the dot at (x, y) set to `tone`; with `mirror`, its twin on the other side too. Off the canvas: unchanged. */
export function paint(art: string, x: number, y: number, tone: Tone, mirror: boolean): string {
  if (!onCanvas(x, y)) return art;
  const dots = [...art];
  dots[y * ART_SIZE + x] = String(tone);
  if (mirror) dots[y * ART_SIZE + (ART_SIZE - 1 - x)] = String(tone);
  return dots.join('');
}

/**
 * The dots a stroke passes on its way from one dot to another, the end included and the start left out.
 * A quick finger moves several dots between two readings of where it is.
 */
export function lineTo(fromX: number, fromY: number, toX: number, toY: number): [number, number][] {
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY));
  const dots: [number, number][] = [];
  for (let k = 1; k <= steps; k++) {
    dots.push([Math.round(fromX + ((toX - fromX) * k) / steps), Math.round(fromY + ((toY - fromY) * k) / steps)]);
  }
  return dots;
}

export function inkCount(art: string): number {
  let ink = 0;
  for (const dot of art) if (dot === '1') ink++;
  return ink;
}

/** Head outlines to start from: how many dots reach out from the middle on each side, row by row from the top. */
const BODIES: readonly (readonly number[])[] = [
  [0, 2, 3, 4, 4, 4, 3, 2], // ball
  [0, 4, 4, 4, 4, 4, 4, 3], // block
  [0, 2, 3, 3, 3, 3, 3, 2], // egg
  [0, 1, 2, 3, 4, 4, 4, 4], // bell
  [0, 1, 2, 3, 4, 3, 2, 1], // diamond
  [0, 3, 4, 4, 4, 2, 2, 2], // mushroom
  [0, 3, 4, 4, 3, 3, 2, 1], // drop
  [0, 4, 4, 3, 3, 4, 4, 2], // robot
];

/**
 * A made-up head: an outline with a few rows nudged, something on top, eyes, perhaps a mouth and a glint.
 * `rand` returns numbers from 0 to 1 like Math.random.
 *
 * Always playable, whatever `rand` returns: every row below the top keeps at least its two middle dots
 * (14 ink dots, and the head stands on the neck of the peg), and eyes, mouth and glint are only cut into
 * rows wide enough to spare them. Left and right always match in outline; only the glint sits on one side.
 */
export function randomArt(rand: () => number): string {
  const pick = (lo: number, hi: number): number => Math.min(hi, lo + Math.floor(rand() * (hi - lo + 1)));
  const chance = (p: number): boolean => rand() < p;

  const widths = [...BODIES[pick(0, BODIES.length - 1)]!];
  for (let y = 1; y < ART_SIZE; y++) {
    if (chance(0.3)) widths[y] = Math.max(1, Math.min(HALF, widths[y]! + (chance(0.5) ? 1 : -1)));
  }

  let art = EMPTY_ART;
  for (let y = 0; y < ART_SIZE; y++) {
    for (let k = 0; k < widths[y]!; k++) art = paint(art, HALF - 1 - k, y, 1, true);
  }

  // On top: ears over the corners, horns set in by one, an antenna, or nothing.
  const top = pick(0, 3);
  const brow = widths[1]!;
  if (top === 0) art = paint(art, HALF - brow, 0, 1, true);
  else if (top === 1 && brow >= 2) art = paint(art, HALF - brow + 1, 0, 1, true);
  else if (top === 2) art = paint(art, HALF - 1, 0, 1, true);

  // Eyes: a pair of holes or lights, with at least one dot of head outside them.
  const eyeRow = pick(2, 4);
  if (widths[eyeRow]! >= 3) {
    const out = widths[eyeRow]! >= HALF ? pick(1, 2) : 1;
    art = paint(art, HALF - 1 - out, eyeRow, chance(0.5) ? 0 : 2, true);
  }

  // A mouth two rows under the eyes, never in the bottom row: that is where the head meets the stand.
  const mouthRow = eyeRow + 2;
  if (chance(0.5) && mouthRow < ART_SIZE - 1 && widths[mouthRow]! >= 2) art = paint(art, HALF - 1, mouthRow, 0, true);

  // A glint near the upper left edge, as on the ready-made heads. Only ever on a dot that is already ink.
  for (const y of [1, 2]) {
    const x = HALF - widths[y]! + 1;
    if (widths[y]! >= 2 && chance(0.6) && toneAt(art, x, y) === 1) art = paint(art, x, y, 2, false);
  }

  return art;
}
