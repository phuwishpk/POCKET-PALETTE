import type { GameState, Phase } from './types.ts';

/** Seconds the caller gets to choose a target when the timer is on. */
export const PICK_SECONDS = 30;
/** Extra seconds given to a caller who shares a device in a room, for passing the device over. */
export const HANDOFF_SECONDS = 15;

export const NAME_MAX = 8;
export const CLUE_MAX = 24;
/** As many as there are peg shapes: every player at a table has a head of their own. */
export const MAX_PLAYERS = 10;
/** One to call and one to guess. */
export const MIN_PLAYERS = 2;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** User-perceived characters, so Thai vowels and tone marks stay with their consonant. */
const graphemes = (text: string): string[] => Array.from(segmenter.segment(text), (s) => s.segment);

/** Fillers that show as an empty gap: four from Hangul and the blank Braille cell. A name made of them looks like no name. */
const GAPS = /[\u115F\u1160\u2800\u3164\uFFA0]/gu;
/** Characters that show nothing and take no room: joiners, direction marks, variation selectors and their like. */
const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** What is left of a text for the eye: gaps become spaces, unseen characters go, runs of whitespace collapse. */
const tidy = (raw: string): string =>
  raw.normalize('NFC').replace(GAPS, ' ').replace(UNSEEN, '').replace(/[\p{Cc}\s]+/gu, ' ')
    // Three marks allow Thai stacks without letting one grapheme overrun its line.
    .replace(/(^| )\p{M}+/gu, '$1').replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim();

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

/** Guessers in seating order, starting with the seat after the caller (excluding mid-game pending joiners). */
export function guessOrder(s: GameState): string[] {
  if (!s.round) return [];
  const ids = s.players.filter((p) => !p.pending).map((p) => p.id);
  const at = ids.indexOf(s.round.callerId);
  return at < 0 ? ids : [...ids.slice(at + 1), ...ids.slice(0, at)];
}

/** Guessers who still owe a peg in the current placing phase, in turn order. */
export function pending(s: GameState): string[] {
  if (placingN(s) === null || !s.round) return [];
  const done = s.round.done;
  return guessOrder(s).filter((id) => !done.includes(id));
}

/**
 * Do pegs go in one player at a time? By rule, or because there is a single device to pass round:
 * placing together then means that no peg is shown until everybody's is in.
 */
export const inTurn = (s: GameState): boolean => s.settings.place === 'turns' || s.mode === 'local';

/** Placing in turn: whose turn it is. Null when nobody is up or everyone places at once. */
export const turnOf = (s: GameState): string | null => (inTurn(s) ? (pending(s)[0] ?? null) : null);

/** The most guessers any one device seats: how many turns it takes to pass it round. */
function mostOnOneDevice(s: GameState): number {
  const seats = new Map<string, number>();
  for (const id of guessOrder(s)) {
    const device = s.players.find((p) => p.id === id)?.device ?? id;
    seats.set(device, (seats.get(device) ?? 0) + 1);
  }
  return Math.max(1, ...seats.values());
}

/** What the game is waiting for, and for how long. */
export interface Waiting {
  /** Changes whenever the awaited thing changes; a timeout must quote it to count. */
  key: string;
  kind: 'pick' | 'clue' | 'place';
  /** Who is being waited on. */
  ids: string[];
  /** Null = no countdown. */
  seconds: number | null;
}

/**
 * Who calls the round after this one: the next seat after the caller's, passing over anyone who is away.
 * When the caller has left in mid-round the seat that came after theirs is remembered, and is where to go on from.
 */
export function nextCaller(s: GameState): string {
  const ids = s.players.map((p) => p.id);
  const round = s.round!;
  const resume = round.resumeId === null ? -1 : ids.indexOf(round.resumeId);
  const from = resume >= 0 ? resume : ids.indexOf(round.callerId) + 1;
  if (s.settings.teams === 'two') {
    const prevTeam = s.players.find((p) => p.id === round.callerId)?.team ?? null;
    if (prevTeam !== null) {
      const want = prevTeam === 'A' ? 'B' : 'A';
      for (let k = 0; k < ids.length; k++) {
        const p = s.players[(from + k) % ids.length]!;
        if (!p.away && p.team === want) return p.id;
      }
    }
  }
  for (let k = 0; k < ids.length; k++) {
    const p = s.players[(from + k) % ids.length]!;
    if (!p.away) return p.id;
  }
  return s.players[from % ids.length]!.id;
}

/** An online game stops while fewer than two active players are connected. */
export const isPaused = (s: GameState): boolean =>
  s.mode === 'online' && inGame(s.phase) && s.players.filter((p) => p.connected && !p.pending).length < MIN_PLAYERS;

/** Whether `playerId` shares a device with another player at the table. */
export function sharesDevice(s: GameState, playerId: string): boolean {
  if (s.mode === 'local') return s.players.length > 1;
  const me = s.players.find((p) => p.id === playerId);
  return me !== undefined && me.device !== null && s.players.some((p) => p.id !== playerId && p.device === me.device);
}

/** Whether any two players in `players` sit on the same device. */
export function anySharedDevice(players: readonly { device: string | null }[]): boolean {
  const seen = new Set<string>();
  for (const p of players) {
    if (p.device !== null) {
      if (seen.has(p.device)) return true;
      seen.add(p.device);
    }
  }
  return false;
}

/**
 * Null when nothing is awaited: lobby, reveal, game over, paused, or (on one shared device)
 * a placing phase everyone has finished. On one device the caller is holding it, so
 * only placing is ever timed.
 */
export function waiting(s: GameState): Waiting | null {
  const round = s.round;
  if (!round || isPaused(s)) return null;
  const timer = s.settings.timer;
  const handoff = sharesDevice(s, round.callerId) ? HANDOFF_SECONDS : 0;
  const callerSeconds = (seconds: number): number | null => (s.mode === 'local' || timer === 0 ? null : seconds + handoff);
  switch (s.phase) {
    case 'pick':
      return { key: `${round.n}:pick:*`, kind: 'pick', ids: [round.callerId], seconds: callerSeconds(PICK_SECONDS) };
    case 'clue1':
    case 'clue2':
      return { key: `${round.n}:${s.phase}:*`, kind: 'clue', ids: [round.callerId], seconds: callerSeconds(timer * 2) };
    case 'place1':
    case 'place2': {
      const owed = pending(s);
      if (owed.length === 0) return null;
      const turns = inTurn(s);
      return {
        key: `${round.n}:${s.phase}:${turns ? owed[0] : '*'}`,
        kind: 'place',
        ids: turns ? [owed[0]] : owed,
        // One clock for everybody: where players share a device, there is time for each of them.
        seconds: timer === 0 ? null : turns ? timer : timer * mostOnOneDevice(s),
      };
    }
    default:
      return null;
  }
}
