/** Peg shapes. Players are told apart by shape, never by colour. Order = default seat order. */
export const SHAPES = ['orb', 'cube', 'pyra', 'gem', 'plus', 'crown', 'heart', 'ring', 'moon', 'bolt'] as const;
export type Shape = (typeof SHAPES)[number];

/** `local` = one shared device (Pass & Play). `online` = one device per player (Link Play). */
export type Mode = 'local' | 'online';

export type Phase = 'lobby' | 'pick' | 'clue1' | 'place1' | 'clue2' | 'place2' | 'reveal' | 'gameover';

/** Board size: S = 16 x 8, M = 24 x 12. */
export type Cart = 'S' | 'M';

/** Colour cartridge themes computed in OKLCH. */
export const PALETTES = ['classic', 'pastel', 'earth', 'hard'] as const;
export type Palette = (typeof PALETTES)[number];

/** Team labels when Team Mode is enabled. */
export const TEAMS = ['A', 'B'] as const;
export type Team = (typeof TEAMS)[number];

export interface Settings {
  cart: Cart;
  palette: Palette;
  /** Team mode: solo ('off') or two teams ('two'). */
  teams: 'off' | 'two';
  /** Daily 5-round challenge date (`YYYY-MM-DD`), or null for normal play. */
  daily: string | null;
  /** Clues (and pegs per guesser) per round. */
  clues: 1 | 2;
  place: 'turns' | 'together';
  /** May a peg share a cell with another player's peg? */
  stack: 'allow' | 'forbid';
  /** Seconds per placing turn; 0 = off. */
  timer: 0 | 30 | 60;
  bull: number;
  near: number;
  far: number;
  /** Points the caller earns per peg within one cell of the target. */
  caller: 0 | 1 | 2;
  goal: number;
}

export interface Player {
  id: string;
  name: string;
  shape: Shape;
  /** A head the player drew themselves (see art.ts); null = the stock head of `shape`. */
  art: string | null;
  /** Online: shared by players sitting at the same device; null on one shared device (`local`). */
  device: string | null;
  /** Team assignment when Team Mode is on; null when solo. */
  team: Team | null;
  /** True when the player joined mid-game and will start playing in the next round. */
  pending: boolean;
  score: number;
  connected: boolean;
  /** Disconnected for longer than the grace period: skipped until they return. */
  away: boolean;
}

export interface Peg {
  playerId: string;
  n: 1 | 2;
  cell: number;
}

export interface Round {
  n: number;
  callerId: string;
  /** Set when the caller left mid-game: the seat the caller rotation continues from. */
  resumeId: string | null;
  /** Three candidate target cells; the caller picks one. Secret. */
  options: number[];
  /** The chosen target cell. Secret until reveal. */
  target: number | null;
  clues: string[];
  pegs: Peg[];
  /** Guessers who have finished (placed or been skipped) in the current placing phase. */
  done: string[];
  void: boolean;
  gains: Record<string, number> | null;
}

export interface HistoryEntry {
  n: number;
  callerId: string;
  target: number | null;
  clues: string[];
  pegs: Peg[];
  gains: Record<string, number>;
  void: boolean;
}

/**
 * Everything that can happen to a game. `by` is who asked for it; `playerId` is who it is about.
 * The room server fills both in from the connection, so a client can never act for someone else.
 */
export type Action =
  | { type: 'join'; playerId: string; name: string; shape?: Shape; art?: string | null; device?: string; nextRound?: boolean }
  | { type: 'leave'; playerId: string }
  | { type: 'kick'; by: string; playerId: string }
  | { type: 'reorderSeat'; by: string; playerId: string; to: number }
  | { type: 'setTeam'; by: string; playerId: string; team: Team }
  | { type: 'pickShape'; playerId: string; shape: Shape }
  | { type: 'setArt'; playerId: string; art: string | null }
  | { type: 'connect'; playerId: string }
  | { type: 'disconnect'; playerId: string }
  | { type: 'away'; playerId: string }
  | { type: 'setSettings'; by: string; settings: Partial<Settings> }
  | { type: 'start'; by: string }
  | { type: 'pickTarget'; playerId: string; index: number }
  | { type: 'submitClue'; playerId: string; text: string }
  | { type: 'placePeg'; playerId: string; cell: number }
  /** Placing together: take this phase's peg back, to place it somewhere else. */
  | { type: 'unplace'; playerId: string }
  | { type: 'undo' }
  | { type: 'next'; by: string }
  | { type: 'timeout'; key: string }
  | { type: 'skip'; by: string }
  | { type: 'endGame'; by: string }
  | { type: 'again'; by: string };

export type ErrorCode =
  | 'bad-phase'
  | 'paused'
  | 'not-host'
  | 'not-caller'
  | 'not-guesser'
  | 'not-your-turn'
  | 'unknown-player'
  | 'already-joined'
  | 'in-game'
  | 'room-full'
  | 'name-invalid'
  | 'name-taken'
  | 'shape-taken'
  | 'art-invalid'
  | 'art-taken'
  | 'need-players'
  | 'bad-index'
  | 'bad-clue'
  | 'bad-cell'
  | 'cell-taken'
  | 'own-cell'
  | 'already-placed'
  | 'stale'
  | 'nothing-to-undo'
  | 'local-only';

export type Result = { ok: true; state: GameState } | { ok: false; error: ErrorCode };

export interface GameState {
  v: 1;
  mode: Mode;
  settings: Settings;
  /** Seating order. */
  players: Player[];
  hostId: string | null;
  phase: Phase;
  round: Round | null;
  /** Completed rounds in this game, in order, for awards and post-game recap. */
  history: HistoryEntry[];
  winners: string[];
  /** PRNG state. Secret: it predicts future target options. */
  seed: number;
}
