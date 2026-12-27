import { batch, computed, signal } from '@preact/signals';
import type { Signal } from '@preact/signals';
import { prefersReducedMotion } from '../ui/hooks';
import { HOME, between, quarterOf } from './geometry';
import type { Orient, Turn } from './geometry';

/** The way the board lay the last time pegs were placed on it. Not kept across a reload. */
let last: Orient | undefined;

export function rememberOrient(orient: Orient): void {
  last = orient;
}

/** For the screens that follow the placing: they show the board the same way round. */
export const lastOrient = (): Orient | undefined => last;

/**
 * How the board has been turned by hand on this device: every screen shows it that way until it is put back. Not kept across a reload.
 * Only `turnNow` and `turnTo` write it.
 */
export const turn: Signal<Turn> = signal(HOME);

/** A board on its way to `turn`: where it set out from, and how far it has come. */
const swing: Signal<{ from: Turn; share: number } | null> = signal(null);
export const swinging = computed(() => swing.value !== null);

/** The way there takes as long, in as many steps, as everything else that moves on the board. */
const SWING_STEPS = 6;
const SWING_MS = 400;
let timer: ReturnType<typeof setInterval> | undefined;

/** The turn a board that leans by `tilt` is to be drawn with at this moment: `turn`, or a step on the way to it. */
export function shown(tilt: number): Turn {
  const run = swing.value;
  return run === null ? turn.value : between(run.from, turn.value, run.share, tilt);
}

/** Turn the board at once, as when it is held. */
export function turnNow(to: Turn): void {
  clearInterval(timer);
  batch(() => {
    swing.value = null;
    turn.value = to;
  });
}

/**
 * Turn the board step by step, as when a button is pressed. Every step is worked out like a turn of its own, so that
 * the board stays in its room all the way (a CSS transition only knows the two ends).
 */
export function turnTo(to: Turn, tilt: number): void {
  if (prefersReducedMotion()) return turnNow(to);
  clearInterval(timer);
  const from = shown(tilt);
  batch(() => {
    swing.value = { from, share: 0 };
    turn.value = to;
  });
  let step = 0;
  timer = setInterval(() => {
    step++;
    // One step more once it is there: only then may the CSS transitions come back.
    if (step > SWING_STEPS) return turnNow(turn.peek());
    swing.value = { from, share: step / SWING_STEPS };
  }, SWING_MS / SWING_STEPS);
}

/** Which way up the board is, 0 to 3 quarters clockwise, and 4 more when it is seen from below. */
const side = computed(() => quarterOf(turn.value) + ((turn.value.pitch ?? 0) > 90 ? 4 : 0));

/**
 * The turn of the board to the nearest quarter: all that the D-pad, the arrow keys and the loupe need to know.
 * It changes a few times in a whole turn, not with every move of the finger. A flat board is never turned.
 */
export function facing(flat: boolean): Turn {
  if (flat || side.value === 0) return HOME;
  return { yaw: (side.value % 4) * 90, pitch: side.value >= 4 ? 180 : null };
}
