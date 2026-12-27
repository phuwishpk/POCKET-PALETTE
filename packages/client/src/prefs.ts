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

export type MusicStyle = 'off' | 'arcade' | 'chill';

export const MUSIC_STYLES: readonly MusicStyle[] = ['off', 'arcade', 'chill'];

export interface Prefs {
  sound: boolean;
  music: MusicStyle;
  lang: 'th' | 'en';
  /** Show the board flat (2D) instead of tilted (3D). */
  flat: boolean;
}

const KEY = 'pp.prefs.v1';

const isMusicStyle = (x: unknown): x is MusicStyle => x === 'off' || x === 'arcade' || x === 'chill';

const readPrefs = (): Prefs => {
  const raw = readJSON(KEY, (x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
  if (!raw || typeof raw.sound !== 'boolean' || (raw.lang !== 'th' && raw.lang !== 'en') || typeof raw.flat !== 'boolean') {
    return { sound: true, music: 'arcade', lang: 'th', flat: false };
  }
  return {
    sound: raw.sound,
    music: isMusicStyle(raw.music) ? raw.music : 'arcade',
    lang: raw.lang,
    flat: raw.flat,
  };
};

export const prefs: Signal<Prefs> = signal(readPrefs());

export function setPref(patch: Partial<Prefs>): void {
  prefs.value = { ...prefs.value, ...patch };
  writeJSON(KEY, prefs.value);
}
