import { SHAPES } from './types.ts';
import type { Shape } from './types.ts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 22; // 21 base-32 digits (3^64 < 32^21) + 1 checksum digit

/**
 * A peg's head is a tiny picture, 8 x 8 dots, written row by row as 64 characters:
 * `0` empty, `1` ink, `2` highlight. Players may draw their own; the stand under it is shared.
 * Pegs are told apart by this picture alone, never by colour.
 */
export const ART_SIZE = 8;

/** With fewer ink dots the peg all but disappears. Highlights do not count: alone they are too pale to see. */
export const ART_MIN_INK = 6;

/** The ready-made heads, one per shape. */
export const STOCK_ART: Readonly<Record<Shape, string>> = Object.freeze({
  orb: '0011110001221110121111111211111111111111111111110111111000111100',
  cube: '1111111112222211121111111211111112111111121111111111111111111111',
  pyra: '0001100000021000001211000021110001211110011111101111111111111111',
  gem: '0001100000121100012211101121111111111111011111100011110000011000',
  plus: '0001100000021000000210001111111111111111000110000001100000011000',
  crown: '1001100110011001110110111101101111111111122222211111111111111111',
  heart: '0110011012211111111111111111111101111110001111000001100000011000',
  ring: '0122211011111111110000111100001111000011110000111111111101111110',
  moon: '0011110001211000121100001211000011110000111110010111111000111100',
  bolt: '0000111100012110001211000121111111111110000111000011100000110000',
});

const ART_PATTERN = /^[012]{64}$/;

/** Is `x` a head that can be drawn and seen? */
export function isArt(x: unknown): x is string {
  if (typeof x !== 'string' || !ART_PATTERN.test(x)) return false;
  let ink = 0;
  for (const dot of x) if (dot === '1') ink++;
  return ink >= ART_MIN_INK;
}

/** The head to draw for a player: their own drawing, or the stock head of their shape. */
export const artOf = (p: { shape: Shape; art?: string | null }): string => p.art ?? STOCK_ART[p.shape];

/**
 * Why a player with `shape` may not use `art` as their own drawing, or null when they may.
 * No two players may look alike, so a drawing must differ from every other player's drawing
 * and from every other stock head (those are chosen by picking the shape, not by redrawing it).
 */
export function artProblem(
  art: unknown,
  shape: Shape,
  others: readonly { shape: Shape; art: string | null }[],
): 'art-invalid' | 'art-taken' | null {
  if (!isArt(art)) return 'art-invalid';
  if (SHAPES.some((other) => other !== shape && STOCK_ART[other] === art)) return 'art-taken';
  if (others.some((p) => p.art === art)) return 'art-taken';
  return null;
}

/**
 * Encode a valid 64-character 8x8 pixel art string into a compact 22-char Crockford-style code
 * (formatted as `PP-XXXX-XXXX-XXXX-XXXX-XXXXXX`) with a trailing checksum digit.
 */
export function encodeArtCode(art: string): string {
  if (!isArt(art)) throw new Error('art-invalid');
  let n = 0n;
  for (let i = 0; i < art.length; i++) n = n * 3n + BigInt(art.charCodeAt(i) - 48);
  const chars: string[] = new Array(21);
  let sum = 0;
  for (let i = 20; i >= 0; i--) {
    const d = Number(n & 31n);
    chars[i] = CODE_ALPHABET[d]!;
    sum = (sum + d * (i + 1)) % 32;
    n >>= 5n;
  }
  const body = chars.join('') + CODE_ALPHABET[sum]!;
  return `PP-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}-${body.slice(16)}`;
}

/** Decode a character code back into a 64-character art string, or null if malformed/corrupt. */
export function decodeArtCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('PP') && clean.length === CODE_LEN + 2) clean = clean.slice(2);
  if (clean.length !== CODE_LEN) return null;
  let n = 0n;
  let sum = 0;
  for (let i = 0; i < 21; i++) {
    const d = CODE_ALPHABET.indexOf(clean[i]!);
    if (d < 0) return null;
    n = n * 32n + BigInt(d);
    sum = (sum + d * (i + 1)) % 32;
  }
  const check = CODE_ALPHABET.indexOf(clean[21]!);
  if (check !== sum) return null;
  const digits: string[] = new Array(64);
  for (let i = 63; i >= 0; i--) {
    digits[i] = String(n % 3n);
    n /= 3n;
  }
  if (n !== 0n) return null;
  const art = digits.join('');
  return isArt(art) ? art : null;
}
