import { PALETTES } from './types.ts';
import type { Mode, Settings } from './types.ts';

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  cart: 'M',
  palette: 'classic',
  teams: 'off',
  daily: null,
  clues: 2,
  place: 'turns',
  stack: 'allow',
  timer: 30,
  bull: 5,
  near: 3,
  far: 1,
  caller: 1,
  goal: 30,
} satisfies Settings);

export const GOAL_MIN = 10;
export const GOAL_MAX = 60;
export const GOAL_STEP = 5;
export const GOAL_PRESETS: readonly number[] = Object.freeze([20, 30, 40, 50]);

export const PRESETS = ['quick', 'classic', 'party', 'hardcore'] as const;
export type Preset = (typeof PRESETS)[number];

/** One-tap rule bundles; every individual rule below still remains freely editable. */
export const RULE_PRESETS: Readonly<Record<Preset, Partial<Settings>>> = Object.freeze({
  quick: Object.freeze({ cart: 'S', palette: 'classic', clues: 1, goal: 15, timer: 30, stack: 'allow', place: 'turns', bull: 5, near: 3, far: 1, caller: 1 }),
  classic: Object.freeze({ cart: 'M', palette: 'classic', clues: 2, goal: 30, timer: 30, stack: 'allow', place: 'turns', bull: 5, near: 3, far: 1, caller: 1 }),
  party: Object.freeze({ cart: 'M', palette: 'pastel', clues: 2, goal: 25, timer: 60, stack: 'allow', place: 'turns', bull: 5, near: 3, far: 1, caller: 1 }),
  hardcore: Object.freeze({ cart: 'M', palette: 'hard', clues: 1, goal: 40, timer: 30, stack: 'forbid', place: 'turns', bull: 5, near: 3, far: 1, caller: 1 }),
});

/** Which preset matches `settings` in `mode`/`shared`, or null if customised. */
export function presetOf(settings: Settings, mode: Mode, shared = false): Preset | null {
  for (const id of PRESETS) {
    const target = normalizeSettings(RULE_PRESETS[id], DEFAULT_SETTINGS, mode, shared);
    if (
      settings.cart === target.cart &&
      settings.palette === target.palette &&
      settings.clues === target.clues &&
      settings.goal === target.goal &&
      settings.timer === target.timer &&
      settings.stack === target.stack &&
      settings.place === target.place &&
      settings.bull === target.bull &&
      settings.near === target.near &&
      settings.far === target.far &&
      settings.caller === target.caller
    ) {
      return id;
    }
  }
  return null;
}

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;

const int = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) ? value : fallback;

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

const DAILY_RE = /^\d{4}-\d{2}-\d{2}$/;
const readDaily = (value: unknown, fallback: string | null): string | null =>
  value === null ? null : typeof value === 'string' && DAILY_RE.test(value) ? value : fallback;

/**
 * Merge `patch` into `base` and enforce every rule the settings must obey.
 * `patch` may come straight off the wire: wrong types fall back to `base`.
 */
export function normalizeSettings(patch: Partial<Settings>, base: Settings, mode: Mode, shared = false): Settings {
  const p: Record<string, unknown> = patch !== null && typeof patch === 'object' ? (patch as Record<string, unknown>) : {};
  const daily = readDaily(p.daily, base.daily);

  // One shared device (or a room where a device holds more than one seat): always turn by turn.
  // Placing together is a hidden race, so neither shared screens nor "forbid" could keep pegs secret.
  const place = mode === 'local' || shared ? 'turns' : oneOf(p.place, ['turns', 'together'] as const, base.place);
  const stack = mode === 'local' || place === 'together' ? 'allow' : oneOf(p.stack, ['allow', 'forbid'] as const, base.stack);

  const bull = clamp(int(p.bull, base.bull), 1, 9);
  const near = clamp(int(p.near, base.near), 0, bull - 1);
  const far = clamp(int(p.far, base.far), 0, near);

  const rawGoal = typeof p.goal === 'number' && Number.isFinite(p.goal) ? p.goal : base.goal;
  const goal = clamp(Math.round(rawGoal / GOAL_STEP) * GOAL_STEP, GOAL_MIN, GOAL_MAX);

  return {
    cart: daily !== null ? 'M' : oneOf(p.cart, ['S', 'M'] as const, base.cart),
    palette: oneOf(p.palette, PALETTES, base.palette),
    teams: oneOf(p.teams, ['off', 'two'] as const, base.teams),
    daily,
    clues: oneOf(p.clues, [1, 2] as const, base.clues),
    place,
    stack,
    timer: oneOf(p.timer, [0, 30, 60] as const, base.timer),
    bull,
    near,
    far,
    caller: oneOf(p.caller, [0, 1, 2] as const, base.caller),
    goal,
  };
}
