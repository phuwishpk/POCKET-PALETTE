/** Peg shapes. Players are told apart by shape, never by colour. Order = default seat order. */
export const SHAPES = ['orb', 'cube', 'pyra', 'gem', 'plus', 'crown', 'heart', 'ring'] as const;
export type Shape = (typeof SHAPES)[number];

/** `local` = one shared device (Pass & Play). `online` = one device per player (Link Play). */
export type Mode = 'local' | 'online';

export type Phase = 'lobby' | 'pick' | 'clue1' | 'place1' | 'clue2' | 'place2' | 'reveal' | 'gameover';

/** Board size: S = 16 x 8, M = 24 x 12. */
export type Cart = 'S' | 'M';

export interface Settings {
  cart: Cart;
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

export interface GameState {
  v: 1;
  mode: Mode;
  settings: Settings;
  /** Seating order. */
  players: Player[];
  hostId: string | null;
  phase: Phase;
  round: Round | null;
  winners: string[];
  /** PRNG state. Secret: it predicts future target options. */
  seed: number;
}
