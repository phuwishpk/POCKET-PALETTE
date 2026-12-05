import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';

/** Read and validate a stored value. Missing, unparsable or wrong-shaped data all come back as null. */
export function readJSON<T>(key: string, ok: (x: unknown) => x is T): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return ok(value) ? value : null;
  } catch {
    return null;
  }
}

/** Storage may be full or switched off (private browsing): the game goes on without saving. */
export function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing to do */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to do */
  }
}

export interface Prefs {
  sound: boolean;
  lang: 'th' | 'en';
  /** Show the board flat (2D) instead of tilted (3D). */
  flat: boolean;
}

const KEY = 'pp.prefs.v1';

const isPrefs = (x: unknown): x is Prefs => {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Record<string, unknown>;
  return typeof p.sound === 'boolean' && (p.lang === 'th' || p.lang === 'en') && typeof p.flat === 'boolean';
};

export const prefs: Signal<Prefs> = signal(readJSON(KEY, isPrefs) ?? { sound: true, lang: 'th', flat: false });

export function setPref(patch: Partial<Prefs>): void {
  prefs.value = { ...prefs.value, ...patch };
  writeJSON(KEY, prefs.value);
}
