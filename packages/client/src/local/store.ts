/**
 * Pass & Play: the game lives in this browser. The setup draft and the game in progress are
 * both kept in localStorage, so closing the tab or losing power never loses a game.
 */
import { computed, signal } from '@preact/signals';
import type { ReadonlySignal, Signal } from '@preact/signals';
import {
  DEFAULT_SETTINGS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  SHAPES,
  STOCK_ART,
  apply,
  artProblem,
  checkClue,
  checkName,
  createGame,
  gridOf,
  inGame,
  isArt,
  isCell,
  normalizeSettings,
  sameName,
  viewFor,
} from '@pocket-palette/core';
import type { Action, ErrorCode, GameState, Grid, Peg, Phase, Player, Round, Settings, Shape, View } from '@pocket-palette/core';
import { readJSON, removeKey, writeJSON } from '../prefs';

export const SAVE_KEY = 'pp.local.v1';
export const SETUP_KEY = 'pp.setup.v1';
export const DEFAULT_NAMES: readonly string[] = Object.freeze(['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KAO']);
const DEFAULT_COUNT = 4;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const stored = (key: string): unknown => readJSON(key, (x): x is unknown => true);

// ── the setup draft ─────────────────────────────────────────────────────────

/** What the setup screen is editing. Every list has all eight seats, so lowering PLAYERS and raising it again loses nothing. */
export interface SetupDraft {
  /** How many of the eight seats play. */
  count: number;
  /** As typed: cleaned only when the game starts. */
  names: string[];
  /** Each seat's stock head: the eight shapes, each exactly once. */
  shapes: Shape[];
  /** Each seat's own drawing, or null for the stock head. */
  arts: (string | null)[];
  settings: Settings;
}

export type NameProblem = 'blank' | 'duplicate';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The first NAME_MAX characters as a person counts them: a Thai vowel or tone mark stays with its consonant. */
export const clipName = (raw: string): string =>
  Array.from(segmenter.segment(raw), (s) => s.segment)
    .slice(0, NAME_MAX)
    .join('');

export function freshSetup(): SetupDraft {
  return {
    count: DEFAULT_COUNT,
    names: [...DEFAULT_NAMES],
    shapes: [...SHAPES],
    arts: SHAPES.map(() => null),
    settings: normalizeSettings({}, DEFAULT_SETTINGS, 'local'),
  };
}

/** A usable draft from whatever was stored: each part that cannot be used falls back to its default. */
export function loadSetup(raw: unknown): SetupDraft {
  const fresh = freshSetup();
  if (!isRecord(raw)) return fresh;

  const count = isCount(raw.count) ? Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, raw.count)) : fresh.count;

  const rawNames: unknown[] = Array.isArray(raw.names) ? raw.names : [];
  const names = fresh.names.map((fallback, i) => {
    const name = rawNames[i];
    return typeof name === 'string' ? clipName(name) : fallback;
  });

  const rawShapes: unknown[] = Array.isArray(raw.shapes) ? raw.shapes : [];
  const complete = rawShapes.length === SHAPES.length && SHAPES.every((shape) => rawShapes.includes(shape));
  const shapes = complete ? (rawShapes as Shape[]) : fresh.shapes;

  // No two seats may look alike, whether they play this time or not.
  const rawArts: unknown[] = Array.isArray(raw.arts) ? raw.arts : [];
  const arts: (string | null)[] = [];
  for (const [i, shape] of shapes.entries()) {
    const art = rawArts[i];
    const taken = arts.map((other) => ({ shape, art: other }));
    arts.push(artProblem(art, shape, taken) === null && art !== STOCK_ART[shape] ? (art as string) : null);
  }

  const settings = normalizeSettings(isRecord(raw.settings) ? raw.settings : {}, DEFAULT_SETTINGS, 'local');
  return { count, names, shapes: [...shapes], arts, settings };
}

export const setup: Signal<SetupDraft> = signal(loadSetup(stored(SETUP_KEY)));

/** Change the draft and remember it. Everything written goes through the same checks as a stored draft. */
export function patchSetup(patch: Partial<SetupDraft>): void {
  setup.value = loadSetup({ ...setup.value, ...patch });
  writeJSON(SETUP_KEY, setup.value);
}

export function patchSettings(patch: Partial<Settings>): void {
  patchSetup({ settings: normalizeSettings(patch, setup.value.settings, 'local') });
}

/** Why seat `seat` may not wear `art` as its own drawing: it must be a real head and unlike the other seven seats. */
export function seatArtProblem(seat: number, art: unknown): 'art-invalid' | 'art-taken' | null {
  const d = setup.value;
  const shape = d.shapes[seat];
  if (shape === undefined) return 'art-invalid';
  const others = d.shapes.map((other, i) => ({ shape: other, art: d.arts[i] ?? null })).filter((_, i) => i !== seat);
  return artProblem(art, shape, others);
}

/**
 * Give a seat its character. On one device nobody is locked out of a stock head:
 * taking one that another seat holds swaps the two. A drawing that cannot be worn is left off.
 */
export function setSeatLook(seat: number, look: { shape: Shape; art: string | null }): void {
  const d = setup.value;
  const holder = d.shapes.indexOf(look.shape);
  if (d.shapes[seat] === undefined || holder < 0) return;
  const shapes = [...d.shapes];
  shapes[holder] = shapes[seat]!;
  shapes[seat] = look.shape;
  const others = shapes.map((shape, i) => ({ shape, art: d.arts[i] ?? null })).filter((_, i) => i !== seat);
  const art = look.art !== null && artProblem(look.art, look.shape, others) === null ? look.art : null;
  patchSetup({ shapes, arts: d.arts.map((old, i) => (i === seat ? art : old)) });
}

/** What is wrong with the name of each seat that plays. */
export function seatProblems(d: SetupDraft): (NameProblem | null)[] {
  const names = d.names.slice(0, d.count).map(checkName);
  return names.map((name, i) => {
    if (name === null) return 'blank';
    return names.some((other, j) => j !== i && other !== null && sameName(other, name)) ? 'duplicate' : null;
  });
}

/** Why the game cannot start yet, or null when it can. */
export function setupProblem(d: SetupDraft): NameProblem | null {
  const problems = seatProblems(d);
  return problems.includes('blank') ? 'blank' : problems.includes('duplicate') ? 'duplicate' : null;
}

// ── the game in progress ────────────────────────────────────────────────────

const SAVED_PHASES: readonly Phase[] = ['pick', 'clue1', 'place1', 'clue2', 'place2', 'reveal', 'gameover'];

/** How many clues have been given by the time each phase begins; null = it depends on how the round went. */
const CLUES_GIVEN: Record<Phase, number | null> = { lobby: null, pick: 0, clue1: 0, place1: 1, clue2: 1, place2: 2, reveal: null, gameover: null };

function parseRound(raw: unknown, phase: Phase, grid: Grid, known: (x: unknown) => x is string): Round | null {
  if (!isRecord(raw)) return null;
  if (!isCount(raw.n) || raw.n < 1 || !known(raw.callerId) || typeof raw.void !== 'boolean') return null;

  const options: unknown[] = Array.isArray(raw.options) ? raw.options : [];
  if (options.length !== 3 || new Set(options).size !== 3 || !options.every((cell) => isCell(grid, cell))) return null;

  if (raw.target !== null && !isCell(grid, raw.target)) return null;
  const target = phase === 'pick' ? null : raw.target;
  // From the first clue on there is a target; only a round that was called off may end without one.
  const needsTarget = phase === 'reveal' ? !raw.void : inGame(phase) && phase !== 'pick';
  if (needsTarget && target === null) return null;

  if (!Array.isArray(raw.clues) || raw.clues.length > 2) return null;
  const clues: string[] = [];
  for (const text of raw.clues as unknown[]) {
    const clue = checkClue(text, 2, false);
    if (clue === null) return null;
    clues.push(clue);
  }
  const given = CLUES_GIVEN[phase];
  if (given !== null && clues.length !== given) return null;

  if (!Array.isArray(raw.pegs)) return null;
  const pegs: Peg[] = [];
  for (const peg of raw.pegs as unknown[]) {
    if (!isRecord(peg) || !known(peg.playerId) || (peg.n !== 1 && peg.n !== 2) || !isCell(grid, peg.cell)) return null;
    if (pegs.some((other) => other.playerId === peg.playerId && other.n === peg.n)) return null;
    pegs.push({ playerId: peg.playerId, n: peg.n, cell: peg.cell });
  }

  const done: unknown[] = Array.isArray(raw.done) ? raw.done : [null];
  if (!done.every(known) || new Set(done).size !== done.length) return null;

  let gains: Record<string, number> | null = null;
  if (isRecord(raw.gains)) {
    gains = {};
    for (const [id, points] of Object.entries(raw.gains)) {
      if (!known(id) || !isCount(points)) return null;
      gains[id] = points;
    }
  } else if (raw.gains !== null || phase === 'reveal') {
    return null;
  }

  return {
    n: raw.n,
    callerId: raw.callerId,
    resumeId: known(raw.resumeId) ? raw.resumeId : null,
    options: options as number[],
    target,
    clues,
    pegs,
    done: done as string[],
    void: raw.void,
    gains,
  };
}

function parseGame(raw: unknown): GameState | null {
  if (!isRecord(raw) || raw.v !== 1 || raw.mode !== 'local') return null;
  const phase = SAVED_PHASES.find((p) => p === raw.phase);
  if (phase === undefined || !isRecord(raw.settings)) return null;
  if (!isCount(raw.seed) || raw.seed > 0xffffffff) return null;
  const settings = normalizeSettings(raw.settings, DEFAULT_SETTINGS, 'local');

  if (!Array.isArray(raw.players) || raw.players.length < MIN_PLAYERS || raw.players.length > MAX_PLAYERS) return null;
  const players: Player[] = [];
  for (const p of raw.players as unknown[]) {
    if (!isRecord(p)) return null;
    const name = checkName(p.name);
    const shape = SHAPES.find((s) => s === p.shape);
    if (typeof p.id !== 'string' || p.id === '' || players.some((other) => other.id === p.id)) return null;
    if (name === null || shape === undefined || !isCount(p.score)) return null;
    // One shared device: everybody is always here.
    players.push({ id: p.id, name, shape, art: isArt(p.art) ? p.art : null, score: p.score, connected: true, away: false });
  }
  const ids = players.map((p) => p.id);
  const known = (x: unknown): x is string => typeof x === 'string' && ids.includes(x);

  let round: Round | null = null;
  if (raw.round !== null && raw.round !== undefined) {
    round = parseRound(raw.round, phase, gridOf(settings.cart), known);
    if (round === null) return null;
  }
  if (inGame(phase) && round === null) return null;

  if (!Array.isArray(raw.winners) || !raw.winners.every(known)) return null;
  const winners = raw.winners as string[];
  if (phase === 'gameover' && winners.length === 0) return null;

  return { v: 1, mode: 'local', settings, players, hostId: known(raw.hostId) ? raw.hostId : ids[0]!, phase, round, winners, seed: raw.seed };
}

/**
 * The saved game, rebuilt field by field, or null when it is not a Pass & Play game the rules can go on from.
 * Storage can hold anything: an older version, another site's leftovers, a hand-edited value.
 */
export function loadGame(raw: unknown): GameState | null {
  try {
    const state = parseGame(raw);
    if (state === null) return null;
    viewFor(state, null);
    if (state.round) viewFor(state, state.round.callerId);
    return state;
  } catch {
    return null;
  }
}

/** The game on this device, or null when none is in progress. */
export const game: Signal<GameState | null> = signal(loadGame(stored(SAVE_KEY)));

/** What everyone looking at the shared screen may see: never the target before the reveal. */
export const view: ReadonlySignal<View | null> = computed(() => (game.value ? viewFor(game.value, null) : null));

/** What only the caller may see. For the caller's own screens, after the device has been handed over. */
export function callerView(): View | null {
  const s = game.value;
  return s?.round ? viewFor(s, s.round.callerId) : null;
}

function commit(state: GameState): void {
  game.value = state;
  writeJSON(SAVE_KEY, state);
}

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** On one shared device the first seat stands in as host: whoever holds the device may press the host's buttons. */
export const HOST = 'p1';

/** Seat the players of the setup draft and begin round 1. Does nothing while the draft has a problem. */
export function startGame(seed: number = randomSeed()): boolean {
  const d = setup.value;
  if (setupProblem(d) !== null) return false;
  const players = d.names.slice(0, d.count).map((name, i) => ({ name, shape: d.shapes[i], art: d.arts[i] }));
  const started = apply(createGame({ mode: 'local', seed, settings: d.settings, players }), { type: 'start', by: HOST });
  if (!started.ok) return false;
  commit(started.state);
  return true;
}

/** Apply one action to the game. Returns why it was rejected, or null when it went through. */
export function send(a: Action): ErrorCode | null {
  const s = game.value;
  if (!s) return 'bad-phase';
  const r = apply(s, a);
  if (!r.ok) return r.error;
  commit(r.state);
  return null;
}

/**
 * After a finished game: the same players, looks and rules, every score back to 0, round 1.
 * Both steps happen at once, so the save never holds a game that is neither over nor begun.
 */
export function playAgain(): boolean {
  const s = game.value;
  if (!s) return false;
  const lobby = apply(s, { type: 'again', by: HOST });
  if (!lobby.ok) return false;
  const started = apply(lobby.state, { type: 'start', by: HOST });
  if (!started.ok) return false;
  commit(started.state);
  return true;
}

export function clearGame(): void {
  game.value = null;
  removeKey(SAVE_KEY);
}
