import type { Phase } from '@pocket-palette/core';
import { prefs } from './prefs';

export type Sfx = 'tap' | 'place' | 'turn' | 'tick' | 'tickUrgent' | 'reveal' | 'step' | 'win' | 'error';

/** Each sound is a short run of square-wave beeps: [frequency in Hz, seconds]. */
const TUNES: Record<Sfx, [number, number][]> = {
  tap: [[660, 0.04]],
  place: [[440, 0.05], [660, 0.09]],
  turn: [[587, 0.06], [880, 0.1]],
  tick: [[784, 0.035]],
  tickUrgent: [[988, 0.045]],
  reveal: [[523, 0.08], [659, 0.08], [784, 0.14]],
  step: [[880, 0.03]],
  win: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.28]],
  error: [[196, 0.14]],
};

const VOLUME = 0.05;

/**
 * The jingle for a game that has just moved from `was` to `now` before the eyes of whoever holds this device.
 * `was` is null for a page that has only now opened the game: it has seen nothing happen.
 */
export const jingleFor = (was: Phase | null, now: Phase): Sfx | null =>
  was === null || was === now ? null : now === 'reveal' ? 'reveal' : now === 'gameover' ? 'win' : null;

let ctx: AudioContext | null = null;

/** Shared AudioContext for both SFX and 8-bit BGM. Resumes on iOS Safari 'suspended' or 'interrupted'. */
export function getAudioContext(): AudioContext | null {
  try {
    if (typeof AudioContext === 'undefined') return null;
    ctx ??= new AudioContext();
    const state: string = ctx.state;
    if (state === 'suspended' || state === 'interrupted') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Play a sound effect. Silent when sound is off or the browser has no Web Audio. */
export function sfx(kind: Sfx): void {
  if (!prefs.peek().sound) return;
  try {
    const audio = getAudioContext();
    if (!audio) return;
    let at = audio.currentTime;
    for (const [freq, seconds] of TUNES[kind]) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(VOLUME, at);
      gain.gain.setValueAtTime(0, at + seconds);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + seconds);
      at += seconds;
    }
  } catch {
    /* sound is decoration: never let it break the game */
  }
}
