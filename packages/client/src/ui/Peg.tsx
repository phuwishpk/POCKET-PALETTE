import type { Shape } from '@pocket-palette/core';

/** A peg is drawn on a grid of 8 x 14 units: an 8-high head on a shared stand. */
export const PEG_W = 8;
export const PEG_H = 14;

/** [x, y, width, height, highlight?] in units. */
type Rect = [number, number, number, number, 1?];

const HEADS: Record<Shape, Rect[]> = {
  orb: [[2, 0, 4, 8], [1, 1, 6, 6], [0, 2, 8, 4], [2, 1, 2, 1, 1], [1, 2, 1, 2, 1]],
  cube: [[0, 0, 8, 8], [1, 1, 5, 1, 1], [1, 2, 1, 4, 1]],
  pyra: [[3, 0, 2, 2], [2, 2, 4, 2], [1, 4, 6, 2], [0, 6, 8, 2], [3, 1, 1, 2, 1], [2, 3, 1, 2, 1]],
  gem: [[3, 0, 2, 8], [2, 1, 4, 6], [1, 2, 6, 4], [0, 3, 8, 2], [3, 1, 1, 2, 1], [2, 2, 1, 2, 1]],
  plus: [[3, 0, 2, 8], [0, 3, 8, 2], [3, 1, 1, 2, 1]],
  heart: [[1, 0, 2, 1], [5, 0, 2, 1], [0, 1, 8, 3], [1, 4, 6, 1], [2, 5, 4, 1], [3, 6, 2, 2], [1, 1, 2, 1, 1]],
  ring: [[1, 0, 6, 2], [0, 1, 2, 6], [6, 1, 2, 6], [1, 6, 6, 2], [2, 0, 3, 1, 1]],
  crown: [[0, 0, 1, 4], [3, 0, 2, 4], [7, 0, 1, 4], [1, 2, 1, 2], [6, 2, 1, 2], [0, 4, 8, 4], [1, 5, 6, 1, 1]],
};

const STAND: Rect[] = [[3, 8, 2, 3], [1, 10, 6, 1], [0, 11, 8, 2], [1, 13, 6, 1], [1, 11, 5, 1, 1]];

/**
 * A pixel peg, `u` screen pixels per unit. Pegs are ink with a leaf highlight;
 * on the colour board they get a pale outline so they read on every shade.
 */
export function PegSprite({ shape, u, outline = false, class: cls }: { shape: Shape; u: number; outline?: boolean; class?: string }) {
  return (
    <svg
      class={`peg${outline ? ' peg--outline' : ''}${cls ? ` ${cls}` : ''}`}
      width={PEG_W * u}
      height={PEG_H * u}
      viewBox={`0 0 ${PEG_W} ${PEG_H}`}
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      {[...HEADS[shape], ...STAND].map(([x, y, width, height, highlight]) => (
        <rect x={x} y={y} width={width} height={height} fill={highlight ? 'var(--leaf)' : 'var(--ink)'} />
      ))}
    </svg>
  );
}
