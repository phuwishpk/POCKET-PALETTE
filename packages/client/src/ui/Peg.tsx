import { ART_SIZE, artOf } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';

/** A peg is drawn on a grid of 8 x 14 units: an 8 x 8 head (stock or drawn by the player) on a shared stand. */
export const PEG_W = 8;
export const PEG_H = 14;

/** [x, y, width, height] in units. */
type Rect = [number, number, number, number];

const toPath = (rects: Rect[]): string => rects.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('');

/** The stand every peg shares, under the head. */
export const STAND_INK = toPath([
  [3, 8, 2, 3],
  [1, 10, 6, 1],
  [0, 11, 8, 2],
  [1, 13, 6, 1],
]);
export const STAND_LEAF = toPath([[1, 11, 5, 1]]);

/** The dots of one tone gathered into as few rectangles as possible, so no seams show when the peg is scaled. */
function rectsOf(art: string, tone: string): Rect[] {
  const used = new Set<number>();
  const free = (x: number, y: number): boolean => art[y * ART_SIZE + x] === tone && !used.has(y * ART_SIZE + x);
  const rects: Rect[] = [];
  for (let y = 0; y < ART_SIZE; y++) {
    for (let x = 0; x < ART_SIZE; x++) {
      if (!free(x, y)) continue;
      let w = 1;
      while (x + w < ART_SIZE && free(x + w, y)) w++;
      let h = 1;
      const rowFree = (row: number): boolean => Array.from({ length: w }, (_, i) => free(x + i, row)).every(Boolean);
      while (y + h < ART_SIZE && rowFree(y + h)) h++;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) used.add((y + dy) * ART_SIZE + x + dx);
      rects.push([x, y, w, h]);
    }
  }
  return rects;
}

const paths = new Map<string, { ink: string; leaf: string }>();

/** SVG path data for a head, worked out once per picture. */
function headPaths(art: string): { ink: string; leaf: string } {
  let hit = paths.get(art);
  if (!hit) {
    hit = { ink: toPath(rectsOf(art, '1')), leaf: toPath(rectsOf(art, '2')) };
    // Someone drawing a character makes a new picture with every dot: start over rather than keep them all.
    if (paths.size >= 256) paths.clear();
    paths.set(art, hit);
  }
  return hit;
}

/** A peg inside a drawing of its own, 8 x 14 units from the corner it is put at, with the pale outline of the board's pegs. */
export function PegPaths({ shape }: { shape: Shape }) {
  const head = headPaths(artOf({ shape }));
  return (
    <>
      <path d={head.ink + STAND_INK} fill="var(--glint)" stroke="var(--glint)" stroke-width="1.2" />
      <path d={head.ink + STAND_INK} fill="var(--ink)" />
      <path d={head.leaf + STAND_LEAF} fill="var(--leaf)" />
    </>
  );
}

/**
 * A pixel peg, `u` screen pixels per unit. Pegs are ink with a leaf highlight;
 * on the colour board they get a pale outline so they read on every shade.
 * `art` is the player's own drawing; without it the stock head of `shape` is drawn.
 */
export function PegSprite({ shape, art, u, outline = false, class: cls }: { shape: Shape; art?: string | null; u: number; outline?: boolean; class?: string }) {
  const head = headPaths(artOf({ shape, art }));
  return (
    <svg
      class={`peg${outline ? ' peg--outline' : ''}${cls ? ` ${cls}` : ''}`}
      width={PEG_W * u}
      height={PEG_H * u}
      viewBox={`0 0 ${PEG_W} ${PEG_H}`}
      shape-rendering="crispEdges"
      aria-hidden="true"
      data-shape={shape}
      data-art={art ?? undefined}
    >
      <path d={head.ink + STAND_INK} fill="var(--ink)" />
      <path d={head.leaf + STAND_LEAF} fill="var(--leaf)" />
    </svg>
  );
}
