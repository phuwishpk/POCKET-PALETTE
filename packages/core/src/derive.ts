import type { GameState, Phase } from './types';

export const NAME_MAX = 8;
export const CLUE_MAX = 24;
export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 3;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** User-perceived characters, so Thai vowels and tone marks stay with their consonant. */
const graphemes = (text: string): string[] => Array.from(segmenter.segment(text), (s) => s.segment);

/** Drop invisible characters, turn control characters into spaces, collapse runs of whitespace. */
const tidy = (raw: string): string =>
  raw.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/[\p{Cc}\s]+/gu, ' ').trim();

/** A displayable player name of at most NAME_MAX characters, or null when nothing is left. */
export function checkName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = graphemes(tidy(raw)).slice(0, NAME_MAX).join('').trim();
  return name === '' ? null : name;
}

/** Names are compared without regard to letter case. */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * The cleaned clue, or null when it breaks the rules: clue `n` has at most `n` words
 * (split on spaces) and CLUE_MAX characters. An empty clue is only valid when not `required`
 * (one shared device: the clue is spoken aloud).
 */
export function checkClue(raw: unknown, n: 1 | 2, required: boolean): string | null {
  if (typeof raw !== 'string') return null;
  const clue = tidy(raw);
  if (clue === '') return required ? null : '';
  if (graphemes(clue).length > CLUE_MAX) return null;
  return clue.split(' ').length <= n ? clue : null;
}

/** Phases in which a round is being played. */
export const inGame = (phase: Phase): boolean => phase !== 'lobby' && phase !== 'gameover';

/** Which peg is being placed right now: 1, 2, or null outside the placing phases. */
export const placingN = (s: GameState): 1 | 2 | null => (s.phase === 'place1' ? 1 : s.phase === 'place2' ? 2 : null);

/** Guessers in seating order, starting with the seat after the caller. */
export function guessOrder(s: GameState): string[] {
  if (!s.round) return [];
  const ids = s.players.map((p) => p.id);
  const at = ids.indexOf(s.round.callerId);
  return at < 0 ? ids : [...ids.slice(at + 1), ...ids.slice(0, at)];
}

/** Guessers who still owe a peg in the current placing phase, in turn order. */
export function pending(s: GameState): string[] {
  if (placingN(s) === null || !s.round) return [];
  const done = s.round.done;
  return guessOrder(s).filter((id) => !done.includes(id));
}

/** Turn-by-turn placing: whose turn it is. Null when nobody is up or everyone places together. */
export const turnOf = (s: GameState): string | null => (s.settings.place === 'turns' ? (pending(s)[0] ?? null) : null);
