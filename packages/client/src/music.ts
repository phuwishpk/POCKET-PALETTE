import { getAudioContext } from './audio';
import type { MusicStyle } from './prefs';

export type MusicMood = 'menu' | 'play';
type ActiveStyle = Exclude<MusicStyle, 'off'>;

/** Drum hit per 16th-note step: '.' rest, 'k' kick, 'h' closed hat, 's' snare. */
type DrumChar = '.' | 'k' | 'h' | 's';

export interface ChiptuneTrack {
  bpm: number;
  /** Lead channel (square wave) MIDI notes per 16th step; 0 = rest. */
  lead: readonly number[];
  /** Harmony / counter-melody (soft square / triangle) MIDI notes; 0 = rest. */
  arp: readonly number[];
  /** Bass channel (triangle wave) MIDI notes per 16th step; 0 = rest. */
  bass: readonly number[];
  /** 16th-step percussion pattern, same length as lead. */
  drums: string;
  /** Volume envelope scaling for this track. */
  leadGain: number;
  arpGain: number;
  bassGain: number;
  drumGain: number;
  /** Note gate ratio (0.4 = staccato arcade, 0.85 = legato chill). */
  gate: number;
}

/** Convert a MIDI note number (69 = A4 = 440 Hz) to frequency in Hz. */
export const midiHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Map a client hash route to the appropriate background music mood. */
export const moodForRoute = (path: string): MusicMood =>
  path === '/play' || path === '/daily' || path.startsWith('/r/') ? 'play' : 'menu';

// ── Original 8-bit Compositions (64 steps = 4 bars of 16th notes) ───────────
// MIDI reference: C4=60 D4=62 E4=64 F4=65 G4=67 A4=69 B4=71 C5=72 D5=74 E5=76 F5=77 G5=79 A5=81
// Bass reference: C2=36 D2=38 E2=40 F2=41 G2=43 A2=45 B2=47 C3=48 D3=50 E3=52 F3=53 G3=55 A3=57

export const TRACKS: Record<ActiveStyle, Record<MusicMood, ChiptuneTrack>> = {
  arcade: {
    // Bright, joyful Game Boy title screen theme (136 BPM, C major)
    menu: {
      bpm: 136,
      lead: [
        72, 0, 76, 0, 79, 0, 76, 72, 74, 0, 77, 0, 79, 0, 0, 0,
        81, 0, 79, 0, 76, 0, 72, 0, 74, 76, 74, 0, 71, 0, 0, 0,
        72, 0, 76, 0, 79, 0, 84, 0, 81, 0, 79, 0, 77, 0, 74, 0,
        76, 0, 79, 76, 74, 0, 71, 0, 72, 0, 0, 0, 0, 0, 0, 0,
      ],
      arp: [
        64, 67, 0, 64, 67, 0, 64, 0, 65, 69, 0, 65, 67, 0, 62, 0,
        69, 72, 0, 69, 64, 0, 67, 0, 62, 67, 0, 62, 67, 0, 62, 0,
        64, 67, 0, 64, 67, 72, 0, 67, 65, 69, 0, 65, 62, 65, 0, 62,
        64, 67, 0, 64, 62, 67, 0, 62, 64, 67, 72, 0, 67, 0, 0, 0,
      ],
      bass: [
        48, 0, 36, 0, 48, 0, 40, 0, 41, 0, 53, 0, 43, 0, 55, 0,
        45, 0, 57, 0, 40, 0, 52, 0, 38, 0, 50, 0, 43, 0, 47, 0,
        48, 0, 36, 0, 48, 0, 43, 0, 41, 0, 53, 0, 38, 0, 50, 0,
        40, 0, 48, 0, 43, 0, 55, 0, 48, 0, 43, 0, 36, 0, 0, 0,
      ],
      drums: 'k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.hhk.h.s.h.k.h.s.h.k.h.s.h.k.hks.h.',
      leadGain: 0.026,
      arpGain: 0.011,
      bassGain: 0.036,
      drumGain: 0.02,
      gate: 0.55,
    },
    // Playful, rhythmic party-puzzle loop (126 BPM, F major)
    play: {
      bpm: 126,
      lead: [
        69, 0, 72, 0, 74, 0, 72, 0, 69, 0, 65, 0, 67, 0, 0, 0,
        69, 0, 72, 0, 77, 0, 74, 0, 72, 0, 69, 0, 67, 0, 0, 0,
        74, 0, 77, 0, 79, 0, 77, 0, 74, 0, 72, 0, 69, 0, 72, 0,
        70, 0, 69, 0, 67, 0, 64, 0, 65, 0, 0, 0, 0, 0, 0, 0,
      ],
      arp: [
        65, 0, 69, 0, 65, 0, 69, 0, 62, 0, 65, 0, 60, 0, 64, 0,
        65, 0, 69, 0, 70, 0, 65, 0, 64, 0, 67, 0, 60, 0, 67, 0,
        62, 0, 65, 0, 67, 0, 62, 0, 60, 0, 65, 0, 69, 0, 65, 0,
        62, 0, 65, 0, 60, 0, 64, 0, 65, 0, 60, 0, 65, 0, 0, 0,
      ],
      bass: [
        41, 0, 53, 0, 41, 0, 45, 0, 38, 0, 50, 0, 48, 0, 43, 0,
        41, 0, 53, 0, 46, 0, 58, 0, 48, 0, 43, 0, 48, 0, 40, 0,
        38, 0, 50, 0, 43, 0, 55, 0, 48, 0, 45, 0, 41, 0, 45, 0,
        46, 0, 41, 0, 48, 0, 43, 0, 41, 0, 48, 0, 41, 0, 0, 0,
      ],
      drums: 'k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.h.k..hs.h.',
      leadGain: 0.022,
      arpGain: 0.01,
      bassGain: 0.032,
      drumGain: 0.016,
      gate: 0.52,
    },
  },

  chill: {
    // Warm, cozy lo-fi 8-bit menu theme (92 BPM, Cmaj7 -> Am7 -> Fmaj7 -> G6)
    menu: {
      bpm: 92,
      lead: [
        76, 0, 0, 74, 72, 0, 0, 0, 71, 0, 72, 0, 74, 0, 0, 0,
        72, 0, 0, 71, 69, 0, 0, 0, 67, 0, 69, 0, 72, 0, 0, 0,
        69, 0, 0, 72, 76, 0, 0, 0, 74, 0, 72, 0, 69, 0, 0, 0,
        71, 0, 0, 69, 67, 0, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0,
      ],
      arp: [
        64, 0, 67, 0, 71, 0, 67, 0, 64, 0, 67, 0, 71, 0, 67, 0,
        60, 0, 64, 0, 67, 0, 64, 0, 60, 0, 64, 0, 67, 0, 64, 0,
        60, 0, 64, 0, 69, 0, 64, 0, 60, 0, 64, 0, 69, 0, 64, 0,
        62, 0, 64, 0, 67, 0, 64, 0, 62, 0, 67, 0, 64, 0, 0, 0,
      ],
      bass: [
        48, 0, 0, 0, 48, 0, 43, 0, 48, 0, 0, 0, 47, 0, 0, 0,
        45, 0, 0, 0, 45, 0, 40, 0, 45, 0, 0, 0, 43, 0, 0, 0,
        41, 0, 0, 0, 41, 0, 45, 0, 41, 0, 0, 0, 43, 0, 0, 0,
        43, 0, 0, 0, 43, 0, 38, 0, 43, 0, 0, 0, 47, 0, 0, 0,
      ],
      drums: 'k...h...s...h...k...h...s..hh...k...h...s...h...k...h...s...h...',
      leadGain: 0.017,
      arpGain: 0.012,
      bassGain: 0.032,
      drumGain: 0.011,
      gate: 0.88,
    },
    // Relaxed, low-fatigue lo-fi 8-bit gameplay loop (96 BPM, Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
    play: {
      bpm: 96,
      lead: [
        72, 0, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0, 69, 0, 0, 0,
        71, 0, 0, 0, 74, 0, 72, 0, 71, 0, 0, 0, 67, 0, 0, 0,
        69, 0, 0, 0, 72, 0, 71, 0, 69, 0, 0, 0, 65, 0, 0, 0,
        67, 0, 0, 69, 71, 0, 72, 0, 71, 0, 0, 0, 0, 0, 0, 0,
      ],
      arp: [
        65, 0, 69, 0, 64, 0, 69, 0, 65, 0, 69, 0, 64, 0, 0, 0,
        64, 0, 67, 0, 62, 0, 67, 0, 64, 0, 67, 0, 62, 0, 0, 0,
        62, 0, 65, 0, 60, 0, 65, 0, 62, 0, 65, 0, 60, 0, 0, 0,
        60, 0, 64, 0, 67, 0, 64, 0, 60, 0, 64, 0, 67, 0, 0, 0,
      ],
      bass: [
        41, 0, 0, 0, 41, 0, 45, 0, 41, 0, 0, 0, 45, 0, 0, 0,
        40, 0, 0, 0, 40, 0, 43, 0, 40, 0, 0, 0, 43, 0, 0, 0,
        38, 0, 0, 0, 38, 0, 41, 0, 38, 0, 0, 0, 41, 0, 0, 0,
        36, 0, 0, 0, 48, 0, 43, 0, 48, 0, 0, 0, 43, 0, 0, 0,
      ],
      drums: 'k.......h...s...k.......h...s...k.......h...s...k.....h.s...h...',
      leadGain: 0.015,
      arpGain: 0.01,
      bassGain: 0.03,
      drumGain: 0.01,
      gate: 0.9,
    },
  },
};

// ── Sequencer Runtime ───────────────────────────────────────────────────────

const TICK_MS = 50;
const LOOKAHEAD_SEC = 0.16;

let currentStyle: MusicStyle = 'off';
let currentMood: MusicMood = 'menu';
let timer: ReturnType<typeof setInterval> | null = null;
let stepIndex = 0;
let nextNoteTime = 0;
let unlocked = false;
let listenersBound = false;
let noiseCache: { ctx: AudioContext; buf: AudioBuffer } | null = null;

function noiseBuffer(audio: AudioContext): AudioBuffer | null {
  if (noiseCache && noiseCache.ctx === audio) return noiseCache.buf;
  if (typeof audio.createBuffer !== 'function') return null;
  const len = Math.max(1, Math.floor(audio.sampleRate * 0.12));
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic LFSR-style 8-bit noise so it sounds crisp like a Game Boy noise channel
  let lfsr = 0x7fff;
  for (let i = 0; i < len; i++) {
    const bit = (lfsr ^ (lfsr >> 1)) & 1;
    lfsr = (lfsr >> 1) | (bit << 14);
    data[i] = (lfsr & 1 ? 1 : -1) * 0.8;
  }
  noiseCache = { ctx: audio, buf };
  return buf;
}

function playTone(audio: AudioContext, type: OscillatorType, freq: number, at: number, dur: number, peak: number): void {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(peak, at + 0.008);
  gain.gain.setValueAtTime(peak * 0.72, at + Math.max(0.012, dur * 0.65));
  gain.gain.linearRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + dur + 0.01);
}

function playDrum(audio: AudioContext, hit: DrumChar, at: number, peak: number): void {
  if (hit === '.') return;
  if (hit === 'k') {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.075);
    gain.gain.setValueAtTime(peak * 1.4, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.085);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.09);
    return;
  }
  const buf = noiseBuffer(audio);
  if (!buf || typeof audio.createBufferSource !== 'function') return;
  const src = audio.createBufferSource();
  src.buffer = buf;
  const gain = audio.createGain();
  const dur = hit === 's' ? 0.085 : 0.028;
  gain.gain.setValueAtTime(hit === 's' ? peak : peak * 0.55, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(gain).connect(audio.destination);
  src.start(at);
  src.stop(at + dur + 0.01);
}

function schedule(): void {
  if (currentStyle === 'off' || (typeof document !== 'undefined' && document.hidden)) return;
  const audio = getAudioContext();
  if (!audio || audio.state !== 'running') return;

  const track = TRACKS[currentStyle][currentMood];
  const stepSec = 60 / track.bpm / 4; // 16th-note duration
  if (nextNoteTime < audio.currentTime - 0.1) {
    nextNoteTime = audio.currentTime + 0.04;
  }

  while (nextNoteTime < audio.currentTime + LOOKAHEAD_SEC) {
    const i = stepIndex % track.lead.length;
    const at = nextNoteTime;
    const leadNote = track.lead[i] ?? 0;
    const arpNote = track.arp[i] ?? 0;
    const bassNote = track.bass[i] ?? 0;
    const drum = (track.drums[i] ?? '.') as DrumChar;

    try {
      if (leadNote > 0) {
        playTone(audio, currentStyle === 'chill' ? 'triangle' : 'square', midiHz(leadNote), at, stepSec * track.gate * 1.6, track.leadGain);
      }
      if (arpNote > 0) {
        playTone(audio, 'square', midiHz(arpNote), at, stepSec * track.gate, track.arpGain);
      }
      if (bassNote > 0) {
        playTone(audio, 'triangle', midiHz(bassNote), at, stepSec * 1.7, track.bassGain);
      }
      if (drum !== '.') {
        playDrum(audio, drum, at, track.drumGain);
      }
    } catch {
      /* audio is decoration: never let it break the game */
    }

    nextNoteTime += stepSec;
    stepIndex = (stepIndex + 1) % track.lead.length;
  }
}

function stopTimer(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function startTimer(): void {
  if (timer !== null || currentStyle === 'off') return;
  const audio = getAudioContext();
  if (!audio) return;
  nextNoteTime = audio.currentTime + 0.04;
  schedule();
  timer = setInterval(schedule, TICK_MS);
}

function bindLifecycle(): void {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;
  const unlock = (): void => {
    unlocked = true;
    if (currentStyle !== 'off') {
      getAudioContext();
      startTimer();
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopTimer();
      } else if (unlocked && currentStyle !== 'off') {
        startTimer();
      }
    });
  }
}

/** Update the active 8-bit BGM style and scene mood. Starts on first user gesture when enabled. */
export function syncMusic(style: MusicStyle, mood: MusicMood): void {
  bindLifecycle();
  const changed = style !== currentStyle || mood !== currentMood;
  currentStyle = style;
  currentMood = mood;
  if (style === 'off') {
    stopTimer();
    return;
  }
  if (changed) {
    stepIndex = 0;
  }
  if (unlocked) {
    startTimer();
  }
}

/** Stop BGM immediately (useful for cleanup / tests). */
export function stopMusic(): void {
  currentStyle = 'off';
  stopTimer();
}

