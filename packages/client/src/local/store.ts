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
  checkName,
  createGame,
  normalizeSettings,
  readGameState,
  sameName,
  viewFor,
} from '@pocket-palette/core';
import type { Action, ErrorCode, GameState, Settings, Shape, Team, View } from '@pocket-palette/core';
import { readJSON, removeKey, writeJSON } from '../prefs';

export const SAVE_KEY = 'pp.local.v1';
export const SETUP_KEY = 'pp.setup.v1';
export const DEFAULT_NAMES: readonly string[] = Object.freeze(['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KAO', 'ARM', 'MINT']);
const DEFAULT_COUNT = 4;
/** A table seated this many before it seated ten: the shortest list of shapes a stored draft can have. */
const OLD_SEATS = 8;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const stored = (key: string): unknown => readJSON(key, (x): x is unknown => true);

// ── the setup draft ─────────────────────────────────────────────────────────

/** What the setup screen is editing. Every list has all ten seats, so lowering PLAYERS and raising it again loses nothing. */
export interface SetupDraft {
  /** How many of the ten seats play. */
  count: number;
  /** As typed: cleaned only when the game starts. */
  names: string[];
  /** Each seat's stock head: the ten shapes, each exactly once. */
  shapes: Shape[];
  /** Each seat's own drawing, or null for the stock head. */
  arts: (string | null)[];
  /** Each seat's team assignment when Team Mode is enabled. */
  teams: Team[];
  settings: Settings;
}

export type NameProblem = 'blank' | 'duplicate';
export type SetupProblem = NameProblem | 'teams';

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
    teams: SHAPES.map((_, i) => (i % 2 === 0 ? 'A' : 'B')),
    settings: normalizeSettings({}, DEFAULT_SETTINGS),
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
  // A draft from when a table seated eight keeps its order: the shapes it does not know yet go to the new seats.
  const usable = rawShapes.length >= OLD_SEATS && new Set(rawShapes).size === rawShapes.length && rawShapes.every((shape) => (SHAPES as readonly unknown[]).includes(shape));
  const shapes = usable ? [...(rawShapes as Shape[]), ...SHAPES.filter((shape) => !rawShapes.includes(shape))] : fresh.shapes;

  // No two seats may look alike, whether they play this time or not.
  const rawArts: unknown[] = Array.isArray(raw.arts) ? raw.arts : [];
  const arts: (string | null)[] = [];
  for (const [i, shape] of shapes.entries()) {
    const art = rawArts[i];
    const taken = arts.map((other) => ({ shape, art: other }));
    arts.push(artProblem(art, shape, taken) === null && art !== STOCK_ART[shape] ? (art as string) : null);
  }

  const rawTeams: unknown[] = Array.isArray(raw.teams) ? raw.teams : [];
  const teams: Team[] = fresh.teams.map((fallback, i) => (rawTeams[i] === 'A' || rawTeams[i] === 'B' ? (rawTeams[i] as Team) : fallback));

  const settings = normalizeSettings(isRecord(raw.settings) ? raw.settings : {}, DEFAULT_SETTINGS);
  return { count, names, shapes: [...shapes], arts, teams, settings };
}

export const setup: Signal<SetupDraft> = signal(loadSetup(stored(SETUP_KEY)));

/** Change the draft and remember it. Everything written goes through the same checks as a stored draft. */
export function patchSetup(patch: Partial<SetupDraft>): void {
  setup.value = loadSetup({ ...setup.value, ...patch });
  writeJSON(SETUP_KEY, setup.value);
}

export function patchSettings(patch: Partial<Settings>): void {
  patchSetup({ settings: normalizeSettings(patch, setup.value.settings) });
}

/** Why seat `seat` may not wear `art` as its own drawing: it must be a real head and unlike all the other seats. */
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
export function setupProblem(d: SetupDraft): SetupProblem | null {
  const problems = seatProblems(d);
  if (problems.includes('blank')) return 'blank';
  if (problems.includes('duplicate')) return 'duplicate';
  if (d.settings.teams === 'two') {
    if (d.count < 4) return 'teams';
    const active = d.teams.slice(0, d.count);
    if (!active.includes('A') || !active.includes('B')) return 'teams';
  }
  return null;
}

// ── the game in progress ────────────────────────────────────────────────────

/**
 * The saved game, rebuilt field by field, or null when it is not a Pass & Play game the rules can go on from.
 * Storage can hold anything: an older version, another site's leftovers, a hand-edited value.
 */
export function loadGame(raw: unknown): GameState | null {
  const state = readGameState(raw, 'local');
  if (state === null) return null;
  // On one shared device a game is saved from its first round on, with everybody who started it:
  // a lobby, an emptied table or a finished game nobody won is not something this device wrote.
  if (state.phase === 'lobby' || state.players.length < MIN_PLAYERS) return null;
  if (state.phase === 'gameover' && state.winners.length === 0) return null;
  return state;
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
  const players = d.names.slice(0, d.count).map((name, i) => ({
    name,
    shape: d.shapes[i],
    art: d.arts[i],
    team: d.settings.teams === 'two' ? d.teams[i] : null,
  }));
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
