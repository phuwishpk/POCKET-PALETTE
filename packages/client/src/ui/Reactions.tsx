import type { Reaction } from '@pocket-palette/core';

/**
 * Six crisp 8x8 pixel icons for ephemeral reveal reactions.
 * Drawn strictly in the handheld's palette (INK and LEAF), never emojis.
 */
const ART: Record<Reaction, { ink: string; leaf: string }> = {
  wow: {
    ink: 'M3 0h2v5H3ZM3 6h2v2H3Z',
    leaf: 'M3 1h1v3H3Z',
  },
  heart: {
    ink: 'M1 1h2v1h2V1h2v3H6v1H5v1H4v1H3V6H2V5H1V4H0V2h1Z',
    leaf: 'M1 2h1v1H1Z',
  },
  crown: {
    ink: 'M0 2h1v2h1V2h1V1h2v1h1v2h1V2h1v5H0Z',
    leaf: 'M2 4h1v1H2ZM5 4h1v1H5Z',
  },
  question: {
    ink: 'M2 0h4v1h1v2H6v1H4v1H3V3h2V1H2v1H1V1h1ZM3 6h2v2H3Z',
    leaf: 'M3 1h2v1H3Z',
  },
  star: {
    ink: 'M3 0h2v2h3v2H6v1h1v3H5V6H3v2H1V5h1V4H0V2h3Z',
    leaf: 'M3 3h2v1H3Z',
  },
  sweat: {
    ink: 'M3 0h2v2h1v2h1v2H6v1H5v1H3V7H2V6H1V4h1V2h1Z',
    leaf: 'M3 2h1v3H3Z',
  },
};

export function ReactionIcon({ kind, size = 20 }: { kind: Reaction; size?: number }) {
  const { ink, leaf } = ART[kind];
  return (
    <svg class="ricon" width={size} height={size} viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">
      <path d={ink} fill="var(--ink)" />
      <path d={leaf} fill="var(--leaf)" />
    </svg>
  );
}

