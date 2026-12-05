import { createHash, randomBytes } from 'node:crypto';
import { ROOM_ALPHABET, ROOM_CODE_LENGTH } from '@pocket-palette/core';

/**
 * A new room code. The alphabet has exactly 32 letters, so five bits of a random byte
 * choose one of them with nothing left over: no letter is likelier than another.
 */
export function roomCode(bytes: (n: number) => Uint8Array = randomBytes): string {
  let code = '';
  for (const byte of bytes(ROOM_CODE_LENGTH)) code += ROOM_ALPHABET[byte & 31];
  return code;
}

/** What a device shows to get its seat back: 32 random bytes, written so they fit in JSON and in a URL. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** The only thing the server keeps of a token. Whoever reads the room's file cannot take a seat with it. */
export const tokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');
