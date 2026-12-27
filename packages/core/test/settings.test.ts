import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, GOAL_MAX, GOAL_MIN, GOAL_PRESETS, GOAL_STEP, RULE_PRESETS, normalizeSettings, presetOf } from '../src/index.ts';

const D = DEFAULT_SETTINGS;

test('defaults', () => {
  expect(D).toEqual({ cart: 'M', palette: 'classic', teams: 'off', daily: null, clues: 2, place: 'turns', stack: 'allow', timer: 30, bull: 5, near: 3, far: 1, caller: 1, goal: 30 });
  expect([GOAL_MIN, GOAL_MAX, GOAL_STEP]).toEqual([10, 60, 5]);
  expect(GOAL_PRESETS).toEqual([20, 30, 40, 50]);
  expect(presetOf(D)).toBe('classic');
  expect(presetOf(normalizeSettings(RULE_PRESETS.quick, D))).toBe('quick');
  expect(presetOf(normalizeSettings(RULE_PRESETS.hardcore, D))).toBe('hardcore');
  expect(presetOf(normalizeSettings({ goal: 55 }, D))).toBeNull();
});

test('goal clamps to 10..60 in steps of 5', () => {
  expect([63, 7, 32, 33, 45].map((goal) => normalizeSettings({ goal }, D).goal)).toEqual([60, 10, 30, 35, 45]);
});

test('rings stay ordered', () => {
  expect(normalizeSettings({ bull: 3 }, D)).toMatchObject({ bull: 3, near: 2, far: 1 });
  expect(normalizeSettings({ bull: 1 }, D)).toMatchObject({ bull: 1, near: 0, far: 0 });
  expect(normalizeSettings({ bull: 12, near: 9, far: 9 }, D)).toMatchObject({ bull: 9, near: 8, far: 8 });
  expect(normalizeSettings({ near: 4, far: 4 }, D)).toMatchObject({ bull: 5, near: 4, far: 4 });
  expect(normalizeSettings({ bull: 0, near: -3 }, D)).toMatchObject({ bull: 1, near: 0, far: 0 });
});

test('how pegs go in and whether they may share a cell are two choices, and neither locks the other', () => {
  for (const place of ['turns', 'together'] as const) {
    for (const stack of ['allow', 'forbid'] as const) expect(normalizeSettings({ place, stack }, D)).toMatchObject({ place, stack });
  }
  // Changing one leaves the other as it was.
  const both = normalizeSettings({ place: 'together', stack: 'forbid' }, D);
  expect(normalizeSettings({ place: 'turns' }, both)).toMatchObject({ place: 'turns', stack: 'forbid' });
  expect(normalizeSettings({ stack: 'allow' }, both)).toMatchObject({ place: 'together', stack: 'allow' });
});

test('simple options', () => {
  expect(normalizeSettings({ cart: 'S', palette: 'pastel', clues: 1, timer: 0, caller: 2 }, D)).toMatchObject({ cart: 'S', palette: 'pastel', clues: 1, timer: 0, caller: 2 });
  expect(normalizeSettings({ palette: 'hard' }, D).palette).toBe('hard');
  expect(normalizeSettings({ palette: 'neon' as never }, D).palette).toBe('classic');
});

test('junk from the wire falls back to base', () => {
  expect(normalizeSettings({ timer: 45, cart: 'XL', clues: '2', goal: 'x', bull: 2.5, caller: 3, place: 1, stack: null } as never, D)).toEqual(D);
  expect(normalizeSettings(null as never, D)).toEqual(D);
});

test('never mutates the base', () => {
  const base = { ...D };
  const out = normalizeSettings({ goal: 50 }, base);
  expect(base).toEqual(D);
  expect(out).not.toBe(base);
});
