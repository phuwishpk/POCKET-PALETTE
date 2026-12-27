import { isPaused, nextCaller, placingN, turnOf, waiting } from './derive.ts';
import type { Waiting } from './derive.ts';
import { isFinal } from './scoring.ts';
import type { GameState, HistoryEntry, Mode, Peg, Phase, Player, Settings } from './types.ts';

export interface RoundView {
  n: number;
  callerId: string;
  /** The three target candidates: only for the caller, only while picking. */
  options: number[] | null;
  /** The target: for the caller once picked, for everyone from reveal on. */
  target: number | null;
  clues: string[];
  /** Placing together hides the pegs of the phase still being placed, all but the viewer's own. */
  pegs: Peg[];
  done: string[];
  turnId: string | null;
  placing: 1 | 2 | null;
  void: boolean;
  gains: Record<string, number> | null;
  /** At a reveal the game goes on from: who calls the next round. */
  nextCallerId: string | null;
}

/** Everything one person is allowed to know. Screens are drawn from this, never from GameState. */
export interface View {
  mode: Mode;
  phase: Phase;
  paused: boolean;
  /** At reveal: the standings end the game, so "next" shows the winner. */
  final: boolean;
  settings: Settings;
  hostId: string | null;
  /** The viewer's primary player id; null for spectators. */
  you: string | null;
  /** Every player id controlled by this viewer's device, in seating order; empty for spectators. */
  yours: string[];
  players: Player[];
  round: RoundView | null;
  /** Completed rounds in this game, in order. */
  history: HistoryEntry[];
  winners: string[];
  waiting: Waiting | null;
}

/**
 * The game as `viewerId` may see it (one seat id, all seat ids of a shared device, or null/empty for a spectator).
 * A fresh copy every time: nothing in it points back into the state, and it carries
 * neither the PRNG seed nor, before reveal, the target for any device that does not hold the caller.
 */
export function viewFor(s: GameState, viewerId: string | readonly string[] | null): View {
  const asked = viewerId === null ? [] : typeof viewerId === 'string' ? [viewerId] : viewerId;
  const yours = s.players.filter((p) => asked.includes(p.id)).map((p) => p.id);
  const you = yours[0] ?? null;
  const round = s.round;
  let roundView: RoundView | null = null;

  if (round) {
    const isCaller = yours.includes(round.callerId);
    const open = s.phase === 'reveal' || s.phase === 'gameover';
    const placing = placingN(s);
    const secretPegs = s.settings.place === 'together' && placing !== null;
    // A device that seats several is looked at by all of them: it shows not even its own.
    const alone = yours.length === 1 ? you : null;
    roundView = {
      n: round.n,
      callerId: round.callerId,
      options: isCaller && s.phase === 'pick' ? [...round.options] : null,
      target: isCaller || open ? round.target : null,
      clues: [...round.clues],
      pegs: round.pegs.filter((p) => !(secretPegs && p.n === placing && p.playerId !== alone)).map((p) => ({ ...p })),
      done: [...round.done],
      turnId: turnOf(s),
      placing,
      void: round.void,
      gains: round.gains ? { ...round.gains } : null,
      nextCallerId: s.phase === 'reveal' && !isFinal(s) && s.players.length > 0 ? nextCaller(s) : null,
    };
  }

  const w = waiting(s);
  return {
    mode: s.mode,
    phase: s.phase,
    paused: isPaused(s),
    final: s.phase === 'reveal' && isFinal(s),
    settings: { ...s.settings },
    hostId: s.hostId,
    you,
    yours,
    players: s.players.map((p) => ({ ...p })),
    round: roundView,
    history: s.phase === 'reveal' || s.phase === 'gameover' ? s.history.map((h) => ({ ...h, clues: [...h.clues], pegs: h.pegs.map((p) => ({ ...p })), gains: { ...h.gains } })) : [],
    winners: [...s.winners],
    waiting: w ? { ...w, ids: [...w.ids] } : null,
  };
}
