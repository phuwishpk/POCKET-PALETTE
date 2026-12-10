import { isArt } from './art.ts';
import { gridOf, isCell } from './board.ts';
import type { Grid } from './board.ts';
import { MAX_PLAYERS, checkClue, checkName, inGame } from './derive.ts';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.ts';
import { SHAPES } from './types.ts';
import type { GameState, HistoryEntry, Mode, Peg, Phase, Player, Round } from './types.ts';
import { viewFor } from './view.ts';

const PHASES: readonly Phase[] = ['lobby', 'pick', 'clue1', 'place1', 'clue2', 'place2', 'reveal', 'gameover'];

/** How many clues have been given by the time each phase begins; null = it depends on how the round went. */
const CLUES_GIVEN: Record<Phase, number | null> = { lobby: null, pick: 0, clue1: 0, place1: 1, clue2: 1, place2: 2, reveal: null, gameover: null };

const MAX_SEED = 0xffffffff;

const MAX_ID_CHARS = 32;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;

/**
 * A name a player can be kept under: short text that no plain object already answers to.
 * (Scores and gains are kept by id; an id such as `constructor` would find something there before anyone scored.)
 */
const isPlainId = (x: unknown): x is string => typeof x === 'string' && x !== '' && x.length <= MAX_ID_CHARS && !(x in Object.prototype);

function readRound(raw: unknown, phase: Phase, mode: Mode, grid: Grid, known: (x: unknown) => x is string): Round | null {
  if (!isRecord(raw)) return null;
  if (!isCount(raw.n) || raw.n < 1 || typeof raw.void !== 'boolean') return null;

  // A caller who walks out of a room ends the round at once: the result left on the table still names them.
  const over = phase === 'reveal' || phase === 'gameover';
  const departed = mode === 'online' && over && isPlainId(raw.callerId);
  if (!known(raw.callerId) && !departed) return null;
  const callerId = raw.callerId as string;

  const options: unknown[] = Array.isArray(raw.options) ? raw.options : [];
  if (options.length !== 3 || new Set(options).size !== 3 || !options.every((cell) => isCell(grid, cell))) return null;

  if (raw.target !== null && !isCell(grid, raw.target)) return null;
  const target = phase === 'pick' ? null : raw.target;
  // From the first clue on there is a target; only a round that was called off may end without one.
  const needsTarget = phase === 'reveal' ? !raw.void : inGame(phase) && phase !== 'pick';
  if (needsTarget && target === null) return null;

  if (!Array.isArray(raw.clues) || raw.clues.length > 2) return null;
  const clues: string[] = [];
  for (const [i, text] of (raw.clues as unknown[]).entries()) {
    // On one shared device a clue may have been spoken, and is then kept as an empty one.
    const clue = checkClue(text, i === 0 ? 1 : 2, mode === 'online');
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
    callerId,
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

function readState(raw: unknown, mode: Mode): GameState | null {
  if (!isRecord(raw) || raw.v !== 1 || raw.mode !== mode) return null;
  const phase = PHASES.find((p) => p === raw.phase);
  if (phase === undefined || !isRecord(raw.settings)) return null;
  if (!isCount(raw.seed) || raw.seed > MAX_SEED) return null;

  if (!Array.isArray(raw.players) || raw.players.length > MAX_PLAYERS) return null;
  const players: Player[] = [];
  const devices = new Set<string>();
  let shared = mode === 'local';
  for (const p of raw.players as unknown[]) {
    if (!isRecord(p)) return null;
    const name = checkName(p.name);
    const shape = SHAPES.find((s) => s === p.shape);
    if (!isPlainId(p.id) || players.some((other) => other.id === p.id)) return null;
    if (name === null || shape === undefined || !isCount(p.score)) return null;
    const art = isArt(p.art) ? p.art : null;
    const team = p.team === 'A' || p.team === 'B' ? p.team : null;
    const pending = typeof p.pending === 'boolean' ? p.pending : false;
    if (mode === 'local') {
      // One shared device: everybody is always here.
      players.push({ id: p.id, name, shape, art, device: null, team, pending: false, score: p.score, connected: true, away: false });
    } else {
      if (typeof p.connected !== 'boolean' || typeof p.away !== 'boolean') return null;
      const device = p.device === undefined || p.device === null ? p.id : isPlainId(p.device) ? p.device : null;
      if (device === null) return null;
      if (devices.has(device)) shared = true;
      devices.add(device);
      players.push({ id: p.id, name, shape, art, device, team, pending, score: p.score, connected: p.connected, away: p.away });
    }
  }
  const settings = normalizeSettings(raw.settings, DEFAULT_SETTINGS, mode, shared);
  const ids = players.map((p) => p.id);
  const known = (x: unknown): x is string => typeof x === 'string' && ids.includes(x);

  let round: Round | null = null;
  if (raw.round !== null && raw.round !== undefined) {
    // Between games there is no round on the table.
    if (phase === 'lobby') return null;
    round = readRound(raw.round, phase, mode, gridOf(settings.cart), known);
    if (round === null) return null;
  }
  if (inGame(phase) && round === null) return null;

  if (!Array.isArray(raw.winners) || !raw.winners.every(known)) return null;

  const history: HistoryEntry[] = [];
  if (raw.history !== undefined) {
    if (!Array.isArray(raw.history) || raw.history.length > 60) return null;
    const grid = gridOf(settings.cart);
    for (const h of raw.history as unknown[]) {
      if (!isRecord(h) || !isCount(h.n) || h.n < 1 || !isPlainId(h.callerId) || typeof h.void !== 'boolean') return null;
      if (h.target !== null && !isCell(grid, h.target)) return null;
      if (!Array.isArray(h.clues) || h.clues.length > 2) return null;
      const clues: string[] = [];
      for (const [i, text] of (h.clues as unknown[]).entries()) {
        const clue = checkClue(text, i === 0 ? 1 : 2, mode === 'online');
        if (clue === null) return null;
        clues.push(clue);
      }
      if (!Array.isArray(h.pegs)) return null;
      const pegs: Peg[] = [];
      for (const peg of h.pegs as unknown[]) {
        if (!isRecord(peg) || !isPlainId(peg.playerId) || (peg.n !== 1 && peg.n !== 2) || !isCell(grid, peg.cell)) return null;
        pegs.push({ playerId: peg.playerId, n: peg.n, cell: peg.cell });
      }
      if (!isRecord(h.gains)) return null;
      const gains: Record<string, number> = {};
      for (const [id, points] of Object.entries(h.gains)) {
        if (!isPlainId(id) || !isCount(points)) return null;
        gains[id] = points;
      }
      history.push({ n: h.n, callerId: h.callerId, target: h.target, clues, pegs, gains, void: h.void });
    }
  }

  return {
    v: 1,
    mode,
    settings,
    players,
    hostId: known(raw.hostId) ? raw.hostId : (ids[0] ?? null),
    phase,
    round,
    history,
    winners: raw.winners as string[],
    seed: raw.seed,
  };
}

/**
 * A game state rebuilt field by field from something that cannot be trusted (a browser's storage,
 * a file on a server's disk), or null when the rules could not go on from it.
 * Settings are put right by the rules of the mode; everything else is either sound or refused.
 */
export function readGameState(raw: unknown, mode: Mode): GameState | null {
  try {
    const state = readState(raw, mode);
    if (state === null) return null;
    // Whatever passes must also be something every screen can be drawn from.
    viewFor(state, null);
    if (state.round) viewFor(state, state.round.callerId);
    return state;
  } catch {
    return null;
  }
}
