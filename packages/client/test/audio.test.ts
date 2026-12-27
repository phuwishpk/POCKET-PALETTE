import { afterEach, expect, test, vi } from 'vitest';
import { jingleFor, sfx } from '../src/audio';
import { TRACKS, midiHz, moodForRoute, stopMusic, syncMusic } from '../src/music';

test('a jingle marks the reveal and the end of the game when they come while the page is open', () => {
  expect(jingleFor('place2', 'reveal')).toBe('reveal');
  expect(jingleFor('place1', 'reveal')).toBe('reveal'); // one clue a round
  expect(jingleFor('pick', 'reveal')).toBe('reveal'); // a round called off
  expect(jingleFor('reveal', 'gameover')).toBe('win');
  expect(jingleFor('place1', 'gameover')).toBe('win'); // the host ended the game
});

test('no jingle for a page that opens on the reveal, for more news of the same step, or for any other step', () => {
  expect(jingleFor(null, 'reveal')).toBeNull();
  expect(jingleFor(null, 'gameover')).toBeNull();
  expect(jingleFor('reveal', 'reveal')).toBeNull();
  expect(jingleFor('gameover', 'gameover')).toBeNull();
  expect(jingleFor('reveal', 'pick')).toBeNull();
  expect(jingleFor('clue1', 'place1')).toBeNull();
  expect(jingleFor('gameover', 'lobby')).toBeNull();
});

const realAudioContext = globalThis.AudioContext;
afterEach(() => {
  if (realAudioContext === undefined) delete (globalThis as { AudioContext?: unknown }).AudioContext;
  else globalThis.AudioContext = realAudioContext;
});

test('sfx resumes a suspended or interrupted AudioContext (iOS Safari)', () => {
  const resume = vi.fn().mockResolvedValue(undefined);
  const fake = {
    state: 'suspended' as string,
    currentTime: 0,
    destination: {},
    resume,
    createOscillator: () => ({ type: '', frequency: { value: 0 }, connect: () => ({ connect: () => {} }), start: () => {}, stop: () => {} }),
    createGain: () => ({ gain: { setValueAtTime: () => {} }, connect: () => {} }),
  };
  globalThis.AudioContext = function () {
    return fake;
  } as unknown as typeof AudioContext;

  sfx('tap');
  expect(resume).toHaveBeenCalledTimes(1);

  resume.mockClear();
  fake.state = 'interrupted';
  sfx('tap');
  expect(resume).toHaveBeenCalledTimes(1);

  resume.mockClear();
  fake.state = 'running';
  sfx('tap');
  expect(resume).not.toHaveBeenCalled();
});

test('8-bit music tracks (arcade + chill) have aligned 64-step patterns and valid pitches', () => {
  expect(midiHz(69)).toBeCloseTo(440, 5);
  expect(midiHz(60)).toBeCloseTo(261.6256, 3);
  expect(moodForRoute('/')).toBe('menu');
  expect(moodForRoute('/options')).toBe('menu');
  expect(moodForRoute('/setup')).toBe('menu');
  expect(moodForRoute('/play')).toBe('play');
  expect(moodForRoute('/daily')).toBe('play');
  expect(moodForRoute('/r/K7Q2')).toBe('play');

  for (const style of ['arcade', 'chill'] as const) {
    for (const mood of ['menu', 'play'] as const) {
      const tr = TRACKS[style][mood];
      expect(tr.bpm).toBeGreaterThanOrEqual(80);
      expect(tr.bpm).toBeLessThanOrEqual(160);
      expect(tr.lead.length).toBe(64);
      expect(tr.arp.length).toBe(64);
      expect(tr.bass.length).toBe(64);
      expect(tr.drums.length).toBe(64);
      expect(tr.lead.some((n) => n > 0)).toBe(true);
      expect(tr.bass.some((n) => n > 0)).toBe(true);
    }
  }

  // Safe lifecycle calls even with no AudioContext
  syncMusic('arcade', 'menu');
  syncMusic('chill', 'play');
  stopMusic();
});
