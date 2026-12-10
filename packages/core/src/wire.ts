import { SHAPES, TEAMS } from './types.ts';
import type { Action, ErrorCode, Settings, Shape, Team } from './types.ts';
import type { View } from './view.ts';

/**
 * What travels between a player's device and the room server: JSON, one message per frame.
 * Everything here is data and checks on data; nothing in it opens a connection.
 */

/** Both ends say which protocol they speak. A page from an older build is told to fetch the new one. */
export const PROTOCOL = 4;

/** Ephemeral 8x8 pixel reactions players may send on the reveal and game-over screens. */
export const REACTIONS = ['wow', 'heart', 'crown', 'question', 'star', 'sweat'] as const;
export type Reaction = (typeof REACTIONS)[number];

/** Room codes are read aloud and typed by hand: no I, O, 0 or 1. */
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

/** No message is longer than this, in bytes. */
export const MAX_MESSAGE_BYTES = 4096;

/** How a player wants to sit down: their name and the head of their peg. The rules clean and check both. */
export interface Me {
  name: string;
  shape?: Shape;
  art?: string | null;
}

/** The first thing a device says: which room, and as whom. */
export type Hello =
  | ({ t: 'create'; v: number } & Me)
  | ({ t: 'join'; v: number; room: string; nextRound?: boolean } & Me)
  | { t: 'resume'; v: number; room: string; token: string }
  | { t: 'watch'; v: number; room: string };

/**
 * The actions a device may ask for. When a device holds several seats, `as` names which of its own
 * seats is acting (the server refuses any seat that does not belong to that connection).
 */
export type WireAction =
  | ({ type: 'addPlayer' } & Me)
  | { type: 'pickShape'; shape: Shape; as?: string }
  | { type: 'setArt'; art: string | null; as?: string }
  | { type: 'setSettings'; settings: Partial<Settings> }
  | { type: 'start' }
  | { type: 'pickTarget'; index: number; as?: string }
  | { type: 'submitClue'; text: string; as?: string }
  | { type: 'placePeg'; cell: number; as?: string }
  | { type: 'unplace'; as?: string }
  | { type: 'next' }
  | { type: 'skip' }
  | { type: 'endGame' }
  | { type: 'again' }
  | { type: 'kick'; playerId: string }
  | { type: 'reorderSeat'; playerId: string; to: number }
  | { type: 'setTeam'; playerId: string; team: Team }
  | { type: 'leave'; playerId?: string };

/** `id` comes back with the refusal, so the device knows which of its presses was turned down. */
export type ClientMessage = Hello | { t: 'act'; id: number; a: WireAction } | { t: 'react'; kind: Reaction; as?: string } | { t: 'ping' };

/** Refusals that are about the connection or the room, not about the rules of the game. */
export type ServerFault = 'bad-message' | 'outdated' | 'no-room' | 'bad-token' | 'busy' | 'slow-down' | 'full';

/** Why the server ended a connection. Only `restart` is an invitation to come back. */
export type Closed = 'kicked' | 'left' | 'replaced' | 'expired' | 'outdated' | 'strikes' | 'restart';

export type ServerMessage =
  | { t: 'joined'; room: string; you: string; token: string }
  | { t: 'watching'; room: string }
  /** `left`: milliseconds until the current wait runs out, or null when nothing is being timed. */
  | { t: 'view'; view: View; left: number | null }
  | { t: 'react'; playerId: string; kind: Reaction }
  | { t: 'error'; code: ErrorCode | ServerFault; id?: number }
  | { t: 'closed'; why: Closed }
  | { t: 'pong' };

const NAME_CHARS = 64;
const ART_CHARS = 64;
const CLUE_CHARS = 256;
const ID_CHARS = 32;
const TOKEN_MIN = 20;
const TOKEN_MAX = 64;
const CLOSED: readonly Closed[] = ['kicked', 'left', 'replaced', 'expired', 'outdated', 'strikes', 'restart'];

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const isCount = (x: unknown): x is number => isInt(x) && x >= 0;
const isText = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const isId = (x: unknown): x is string => isText(x, ID_CHARS) && x !== '';
const isToken = (x: unknown): x is string => typeof x === 'string' && x.length >= TOKEN_MIN && x.length <= TOKEN_MAX;
const isShape = (x: unknown): x is Shape => (SHAPES as readonly unknown[]).includes(x);
const isTeam = (x: unknown): x is Team => (TEAMS as readonly unknown[]).includes(x);
const isReaction = (x: unknown): x is Reaction => (REACTIONS as readonly unknown[]).includes(x);

/** A room code as typed or pasted: spaces and dashes dropped, any letter case. Null when it is not one. */
export function readRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const letter of code) if (!ROOM_ALPHABET.includes(letter)) return null;
  return code;
}

function readMe(m: Record<string, unknown>): Me | null {
  if (!isText(m.name, NAME_CHARS)) return null;
  const me: Me = { name: m.name };
  if (m.shape !== undefined) {
    if (!isShape(m.shape)) return null;
    me.shape = m.shape;
  }
  if (m.art !== undefined) {
    if (m.art !== null && !isText(m.art, ART_CHARS)) return null;
    me.art = m.art;
  }
  return me;
}

function withAs<T extends object>(base: T, raw: unknown): (T & { as?: string }) | null {
  if (raw === undefined) return base;
  return isId(raw) ? { ...base, as: raw } : null;
}

function readWireAction(a: unknown): WireAction | null {
  if (!isRecord(a)) return null;
  switch (a.type) {
    case 'addPlayer': {
      const me = readMe(a);
      return me === null ? null : { type: 'addPlayer', ...me };
    }
    case 'pickShape':
      return isShape(a.shape) ? withAs({ type: 'pickShape', shape: a.shape }, a.as) : null;
    case 'setArt':
      return a.art === null || isText(a.art, ART_CHARS) ? withAs({ type: 'setArt', art: a.art }, a.as) : null;
    case 'setSettings':
      // The values inside are sorted out by `normalizeSettings`, which trusts none of them.
      return isRecord(a.settings) ? { type: 'setSettings', settings: a.settings as Partial<Settings> } : null;
    case 'pickTarget':
      return isInt(a.index) ? withAs({ type: 'pickTarget', index: a.index }, a.as) : null;
    case 'submitClue':
      return isText(a.text, CLUE_CHARS) ? withAs({ type: 'submitClue', text: a.text }, a.as) : null;
    case 'placePeg':
      return isInt(a.cell) ? withAs({ type: 'placePeg', cell: a.cell }, a.as) : null;
    case 'unplace':
      return withAs({ type: 'unplace' }, a.as);
    case 'kick':
      return isId(a.playerId) ? { type: 'kick', playerId: a.playerId } : null;
    case 'reorderSeat':
      return isId(a.playerId) && isCount(a.to) ? { type: 'reorderSeat', playerId: a.playerId, to: a.to } : null;
    case 'setTeam':
      return isId(a.playerId) && isTeam(a.team) ? { type: 'setTeam', playerId: a.playerId, team: a.team } : null;
    case 'leave':
      if (a.playerId === undefined) return { type: 'leave' };
      return isId(a.playerId) ? { type: 'leave', playerId: a.playerId } : null;
    case 'start':
    case 'next':
    case 'skip':
    case 'endGame':
    case 'again':
      return { type: a.type };
    default:
      // Joining, coming and going, and running out of time are the server's to say, never a device's.
      return null;
  }
}

/**
 * A message from a device, rebuilt from its known fields, or null when it is not one.
 * Whatever else was sent along (such as a player id inside an action) is left behind.
 */
export function readClientMessage(raw: unknown): ClientMessage | null {
  if (!isRecord(raw)) return null;
  if (raw.t === 'ping') return { t: 'ping' };
  if (raw.t === 'react') {
    if (!isReaction(raw.kind)) return null;
    return withAs({ t: 'react' as const, kind: raw.kind }, raw.as);
  }
  if (raw.t === 'act') {
    if (!isCount(raw.id)) return null;
    const a = readWireAction(raw.a);
    return a === null ? null : { t: 'act', id: raw.id, a };
  }

  if (!isInt(raw.v)) return null;
  const v = raw.v;
  if (raw.t === 'create') {
    const me = readMe(raw);
    return me === null ? null : { t: 'create', v, ...me };
  }
  const room = readRoomCode(raw.room);
  if (room === null) return null;
  switch (raw.t) {
    case 'join': {
      const me = readMe(raw);
      if (me === null) return null;
      if (raw.nextRound !== undefined && typeof raw.nextRound !== 'boolean') return null;
      return raw.nextRound ? { t: 'join', v, room, nextRound: true, ...me } : { t: 'join', v, room, ...me };
    }
    case 'resume':
      return isToken(raw.token) ? { t: 'resume', v, room, token: raw.token } : null;
    case 'watch':
      return { t: 'watch', v, room };
    default:
      return null;
  }
}

/**
 * A message from the server, or null when it is not one this build understands.
 * The view is checked only as far as telling it from something else: both ends are the same build.
 */
export function readServerMessage(raw: unknown): ServerMessage | null {
  if (!isRecord(raw)) return null;
  switch (raw.t) {
    case 'view': {
      const view = raw.view;
      if (!isRecord(view) || typeof view.phase !== 'string' || !Array.isArray(view.players) || !Array.isArray(view.yours)) return null;
      if (raw.left !== null && !(typeof raw.left === 'number' && Number.isFinite(raw.left))) return null;
      return { t: 'view', view: view as unknown as View, left: raw.left };
    }
    case 'joined': {
      const room = readRoomCode(raw.room);
      return room !== null && isId(raw.you) && isToken(raw.token) ? { t: 'joined', room, you: raw.you, token: raw.token } : null;
    }
    case 'watching': {
      const room = readRoomCode(raw.room);
      return room === null ? null : { t: 'watching', room };
    }
    case 'error': {
      if (!isId(raw.code)) return null;
      const code = raw.code as ErrorCode | ServerFault;
      return isCount(raw.id) ? { t: 'error', code, id: raw.id } : { t: 'error', code };
    }
    case 'closed':
      return CLOSED.includes(raw.why as Closed) ? { t: 'closed', why: raw.why as Closed } : null;
    case 'react':
      return isId(raw.playerId) && isReaction(raw.kind) ? { t: 'react', playerId: raw.playerId, kind: raw.kind } : null;
    case 'pong':
      return { t: 'pong' };
    default:
      return null;
  }
}

/** The action the rules understand, with the person the connection is acting for filled in. */
export function toAction(a: WireAction, playerId: string, device?: string): Action {
  switch (a.type) {
    case 'addPlayer':
      return { type: 'join', playerId, name: a.name, shape: a.shape, art: a.art, ...(device === undefined ? {} : { device }) };
    case 'pickShape':
      return { type: 'pickShape', playerId, shape: a.shape };
    case 'setArt':
      return { type: 'setArt', playerId, art: a.art };
    case 'setSettings':
      return { type: 'setSettings', by: playerId, settings: a.settings };
    case 'pickTarget':
      return { type: 'pickTarget', playerId, index: a.index };
    case 'submitClue':
      return { type: 'submitClue', playerId, text: a.text };
    case 'placePeg':
      return { type: 'placePeg', playerId, cell: a.cell };
    case 'unplace':
      return { type: 'unplace', playerId };
    case 'leave':
      return { type: 'leave', playerId };
    case 'kick':
      return { type: 'kick', by: playerId, playerId: a.playerId };
    case 'reorderSeat':
      return { type: 'reorderSeat', by: playerId, playerId: a.playerId, to: a.to };
    case 'setTeam':
      return { type: 'setTeam', by: playerId, playerId: a.playerId, team: a.team };
    case 'start':
    case 'next':
    case 'skip':
    case 'endGame':
    case 'again':
      return { type: a.type, by: playerId };
  }
}
