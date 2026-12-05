import type { Orient } from './geometry';

/** The way the board lay the last time pegs were placed on it. Not kept across a reload. */
let last: Orient | undefined;

export function rememberOrient(orient: Orient): void {
  last = orient;
}

/** For the screens that follow the placing: they show the board the same way round. */
export const lastOrient = (): Orient | undefined => last;
