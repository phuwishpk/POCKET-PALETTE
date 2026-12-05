import { ROOM_ALPHABET, readClientMessage, readRoomCode } from '@pocket-palette/core';
import { expect, test } from 'vitest';
import { newToken, roomCode, tokenHash } from '../src/ids.ts';

test('a room code is four characters that can be read aloud', () => {
  for (let i = 0; i < 2000; i++) {
    const code = roomCode();
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    expect(readRoomCode(code)).toBe(code);
  }
});

test('every character is as likely as any other: five bits of each random byte', () => {
  const seen = new Map<string, number>();
  for (let byte = 0; byte < 256; byte++) {
    const code = roomCode((n) => new Uint8Array(n).fill(byte));
    expect(code).toBe(code[0].repeat(4));
    seen.set(code[0], (seen.get(code[0]) ?? 0) + 1);
  }
  expect([...seen.keys()].sort().join('')).toBe([...ROOM_ALPHABET].sort().join(''));
  expect([...seen.values()].every((times) => times === 8)).toBe(true);
});

test('each of the four random bytes decides one character', () => {
  expect(roomCode(() => Uint8Array.of(0, 1, 30, 31))).toBe('AB89');
});

test('a token is long, new every time, and fits in a message as it is', () => {
  const tokens = new Set(Array.from({ length: 200 }, newToken));
  expect(tokens.size).toBe(200);
  for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes, base64url
  const [token] = tokens;
  expect(readClientMessage({ t: 'resume', v: 1, room: 'ABCD', token })).toEqual({ t: 'resume', v: 1, room: 'ABCD', token });
});

test('what is kept of a token is its sha-256, in hex', () => {
  expect(tokenHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const token = newToken();
  expect(tokenHash(token)).toMatch(/^[0-9a-f]{64}$/);
  expect(tokenHash(token)).toBe(tokenHash(token));
  expect(tokenHash(token)).not.toBe(tokenHash(newToken()));
});
