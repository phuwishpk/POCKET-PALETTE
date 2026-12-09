/** What the round and the scores add up to, worked out from a View for the screens to show. */
import { distance, gridOf } from '@pocket-palette/core';
import type { Player, View } from '@pocket-palette/core';

export type Ring = 'bull' | 'near' | 'far' | 'miss';

/** The scoring ring a peg `d` cells from the target stands in. */
export const ringAt = (d: number): Ring => (d === 0 ? 'bull' : d === 1 ? 'near' : d === 2 ? 'far' : 'miss');

export interface RevealRow {
  player: Player;
  caller: boolean;
  /** A guesser's pegs, first peg first: the ring each one landed in. */
  rings: Ring[];
  /** The caller: how many pegs stand on or next to the target. */
  close: number;
  gain: number;
}

/** One line per player for the reveal, highest total first (seating order between equals). Empty before the reveal. */
export function revealRows(v: View): RevealRow[] {
  const round = v.round;
  if (!round || round.gains === null) return [];
  const { target, callerId } = round;
  const counts = !round.void && target !== null;
  const grid = gridOf(v.settings.cart);
  const far = (cell: number): number => distance(grid, cell, target ?? cell);

  const rows = v.players.map((player) => {
    const caller = player.id === callerId;
    const mine = round.pegs.filter((peg) => peg.playerId === player.id).sort((a, b) => a.n - b.n);
    return {
      player,
      caller,
      rings: counts && !caller ? mine.map((peg) => ringAt(far(peg.cell))) : [],
      close: counts && caller ? round.pegs.filter((peg) => far(peg.cell) <= 1).length : 0,
      gain: round.gains?.[player.id] ?? 0,
    };
  });
  // Array.sort is stable: equal totals stay in seating order.
  return rows.sort((a, b) => b.player.score - a.player.score);
}

/**
 * Why `seat`'s peg cannot go on `cell`, as far as the table shows it: the answer the rules would give,
 * without asking the room. Null when nothing shown is in the way.
 */
export function placeProblem(v: View, cell: number, seat: string | null = v.you): 'own-cell' | 'cell-taken' | null {
  const round = v.round;
  if (!round || seat === null) return null;
  if (round.pegs.some((peg) => peg.playerId === seat && peg.cell === cell)) return 'own-cell';
  if (v.settings.stack === 'forbid' && round.pegs.some((peg) => peg.cell === cell)) return 'cell-taken';
  return null;
}

/** The place-button label key and aim-hint key when `seat` aims at `aim`. */
export function aimCopy(v: View, seat: string | null, aim: number | null): { button: 'play.place' | 'play.place.stack'; hint: string } {
  const round = v.round;
  const forbid = v.settings.stack === 'forbid';
  if (aim === null || !round) return { button: 'play.place', hint: 'play.aim.none' };
  if (seat !== null && round.pegs.some((peg) => peg.cell === aim && peg.playerId === seat)) return { button: 'play.place', hint: 'err.own-cell' };
  const shared = round.pegs.some((peg) => peg.cell === aim);
  if (shared) return { button: forbid ? 'play.place' : 'play.place.stack', hint: forbid ? 'play.aim.taken' : 'play.aim.shared' };
  return { button: 'play.place', hint: forbid ? 'play.aim.one' : 'play.aim.free' };
}

export type SeatState = 'caller' | 'done' | 'now' | 'next';

/**
 * What each player is doing in the round, in seating order: calling, done with this peg,
 * placing now (in turn: one player; together: everyone who has not placed), or waiting.
 */
export function seatStates(v: View): { player: Player; state: SeatState }[] {
  const round = v.round;
  if (!round) return [];
  const owed = v.waiting?.kind === 'place' ? v.waiting.ids : [];
  return v.players.map((player) => {
    const { id } = player;
    const state: SeatState = id === round.callerId ? 'caller' : round.done.includes(id) ? 'done' : id === round.turnId || owed.includes(id) ? 'now' : 'next';
    return { player, state };
  });
}

/** Players from the highest score down. Equal scores share a place: 1, 2, 2, 4. */
export function standings(players: readonly Player[]): { player: Player; place: number }[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({ player, place: 1 + sorted.findIndex((other) => other.score === player.score) }));
}

/** Everyone's score as it stood before this round was paid out. */
export function scoresBefore(v: View): Record<string, number> {
  const gains = v.round?.gains ?? {};
  return Object.fromEntries(v.players.map((p) => [p.id, p.score - (gains[p.id] ?? 0)]));
}

/**
 * One step of the walk along the score track: every pawn that is not there yet moves one cell.
 * Null when everybody has arrived. A pawn shown past its score is put back on it at once.
 */
export function stepScores(shown: Record<string, number>, final: Record<string, number>): Record<string, number> | null {
  let moved = false;
  const next: Record<string, number> = {};
  for (const [id, score] of Object.entries(final)) {
    const now = shown[id] ?? score;
    next[id] = now < score ? now + 1 : score;
    if (next[id] !== now) moved = true;
  }
  return moved ? next : null;
}
