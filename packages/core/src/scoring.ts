import { distance, gridOf } from './board.ts';
import type { GameState, Settings } from './types.ts';

/** Points for a peg `d` cells from the target: BULL on it, NEAR next to it, FAR one ring out. */
export const pegPoints = (st: Settings, d: number): number => (d === 0 ? st.bull : d === 1 ? st.near : d === 2 ? st.far : 0);

/**
 * What every player earns this round. Each peg scores on its own (stacked pegs are not shared out);
 * the caller earns CALLER points for every peg on or next to the target. A void round pays nothing.
 */
export function scoreRound(s: GameState): Record<string, number> {
  const gains: Record<string, number> = {};
  for (const p of s.players) gains[p.id] = 0;

  const round = s.round;
  if (!round || round.void || round.target === null) return gains;

  const g = gridOf(s.settings.cart);
  for (const peg of round.pegs) {
    if (!(peg.playerId in gains)) continue;
    const d = distance(g, peg.cell, round.target);
    gains[peg.playerId] += pegPoints(s.settings, d);
    if (d <= 1 && round.callerId in gains) gains[round.callerId] += s.settings.caller;
  }
  return gains;
}

/** Combined scores per team when Team Mode is active. */
export function teamScores(s: Pick<GameState, 'players'>): { A: number; B: number } {
  let A = 0;
  let B = 0;
  for (const p of s.players) {
    if (p.team === 'A') A += p.score;
    else if (p.team === 'B') B += p.score;
  }
  return { A, B };
}

/** Everyone holding the highest score (or every member of the leading team in Team Mode). */
export function leaders(s: GameState): string[] {
  if (s.players.length === 0) return [];
  if (s.settings.teams === 'two') {
    const { A, B } = teamScores(s);
    if (A > B) return s.players.filter((p) => p.team === 'A').map((p) => p.id);
    if (B > A) return s.players.filter((p) => p.team === 'B').map((p) => p.id);
    return s.players.map((p) => p.id);
  }
  const top = Math.max(...s.players.map((p) => p.score));
  return s.players.filter((p) => p.score === top).map((p) => p.id);
}

/** The standings end the game: somebody (or one team) reached GOAL and leads alone, or all 5 daily rounds finished. */
export function isFinal(s: GameState): boolean {
  if (s.settings.daily !== null) {
    return s.round !== null && s.round.n >= 5;
  }
  if (s.settings.teams === 'two') {
    const { A, B } = teamScores(s);
    return A !== B && Math.max(A, B) >= s.settings.goal;
  }
  const top = leaders(s);
  if (top.length !== 1) return false;
  const leader = s.players.find((p) => p.id === top[0]);
  return leader !== undefined && leader.score >= s.settings.goal;
}
