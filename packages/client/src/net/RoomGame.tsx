import type { ErrorCode, Phase, ServerFault, View } from '@pocket-palette/core';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n';
import { jingleFor, sfx } from '../audio';
import { placeProblem } from '../play/summary';
import { go } from '../router';
import { CallerDesk } from '../screens/CallerDesk';
import { GameOver } from '../screens/GameOver';
import { Handoff } from '../screens/Handoff';
import { Paused } from '../screens/Paused';
import { Play } from '../screens/Play';
import { Reveal } from '../screens/Reveal';
import { act, reactions, sendReaction } from './link';

/**
 * A game under way in a room, on one device: the screen for the step the table is at and for this
 * device's part in it. What is pressed there is said to the room, and the room decides everything:
 * nothing here moves the game on by itself, not even a clock that has run out.
 */
export function RoomGame(p: {
  code: string;
  view: View;
  /** When the wait the table is in runs out, as a Date.now() time. */
  deadline: number | null;
  /** The line to the room is up. While it is not, nothing can be asked of the room. */
  online: boolean;
  /** What the room has just said no to. */
  refusal: ErrorCode | ServerFault | null;
}) {
  const { view, online } = p;
  const round = view.round;
  const yours = view.yours;
  const shared = yours.length > 1;
  const myPlayer = view.players.find((pl) => pl.id === view.you) ?? null;
  const pendingSeat = !shared && myPlayer?.pending === true;
  const watching = yours.length === 0 || pendingSeat;
  const isHost = view.hostId !== null && yours.includes(view.hostId);
  /** On every device that does not hold the host: who the table waits for between rounds and games. */
  const waitingFor = isHost ? undefined : (view.players.find((player) => player.id === view.hostId)?.name ?? '');

  /** A reveal that was already up when this device opened the game has been seen: its pawns do not walk again. */
  const seen = useRef(view.phase === 'reveal' ? (round?.n ?? null) : null);

  /** The seat of this device whose peg the table waits for; with several of them up at once, the first. */
  const due = view.waiting?.kind === 'place' ? (view.waiting.ids.find((id) => yours.includes(id)) ?? null) : null;

  // Alert the player when a turn transitions onto one of this device's seats (sound + vibrate + browser tab title).
  const activeTurnId =
    view.paused || !round
      ? null
      : view.phase === 'pick' || view.phase === 'clue1' || view.phase === 'clue2'
        ? yours.includes(round.callerId)
          ? round.callerId
          : null
        : view.phase === 'place1' || view.phase === 'place2'
          ? due
          : null;
  const turnKey = activeTurnId === null || !round ? null : `${round.n}:${view.phase}:${activeTurnId}`;
  const prevTurn = useRef<string | null>(turnKey);
  useEffect(() => {
    const wasKey = prevTurn.current;
    prevTurn.current = turnKey;
    if (turnKey !== null && turnKey !== wasKey) {
      sfx('turn');
      try {
        navigator.vibrate?.([35, 30, 35]);
      } catch {
        /* vibration is optional */
      }
    }
  }, [turnKey]);
  const turnPlayerName = activeTurnId === null ? null : (view.players.find((player) => player.id === activeTurnId)?.name ?? null);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (turnKey !== null) {
      const prefix = shared && turnPlayerName ? t('title.turn.who', { name: turnPlayerName }) : t('title.turn');
      document.title = `● ${prefix} — Pocket Palette`;
    } else {
      document.title = 'Pocket Palette';
    }
    return () => {
      document.title = 'Pocket Palette';
    };
  }, [turnKey, shared, turnPlayerName]);
  const was = useRef<Phase | null>(null);
  useEffect(() => {
    const tune = jingleFor(was.current, view.phase);
    was.current = view.phase;
    if (tune !== null) sfx(tune);
  }, [view.phase]);

  /** A player gives the seat up, and the room answers by closing the line. Who only looks on simply goes. */
  const leave = (): void => {
    if (yours.length === 0) go('/link');
    else act({ type: 'leave' });
  };

  /** What the host may do to the table, while the room can hear it. */
  const host = isHost && online ? { onSkip: () => act({ type: 'skip' }), onKick: (playerId: string) => act({ type: 'kick', playerId }), onEnd: () => act({ type: 'endGame' }) } : undefined;

  let screen = null;
  if (view.phase === 'gameover') {
    screen = <GameOver view={view} onAgain={isHost ? () => act({ type: 'again' }) : undefined} waitingFor={waitingFor} onLeave={leave} watching={watching} offline={!online} />;
  } else if (!round) {
    screen = null;
  } else if (view.phase === 'reveal') {
    screen = (
      <Reveal
        key={round.n}
        view={view}
        walk={seen.current !== round.n}
        canNext={online}
        onNext={() => act({ type: 'next' })}
        waitingFor={waitingFor}
        onLeave={leave}
        watching={watching}
        offline={!online}
        reactions={reactions.value}
        onReact={yours.length > 0 ? (kind) => sendReaction(kind, view.you ?? undefined) : undefined}
      />
    );
  } else if (yours.includes(round.callerId) && (view.phase === 'pick' || view.phase === 'clue1' || view.phase === 'clue2')) {
    screen = shared ? (
      <Handoff
        key={`${round.n}:${view.phase}`}
        view={view}
        secret={view}
        step={view.phase}
        room={p.code}
        deadline={p.deadline}
        refusal={p.refusal}
        offline={!online}
        onPick={(index) => {
          act({ type: 'pickTarget', index, as: round.callerId });
          return null;
        }}
        onClue={(text) => {
          act({ type: 'submitClue', text, as: round.callerId });
          return null;
        }}
        onLeave={leave}
        host={host}
      />
    ) : (
      <CallerDesk
        key={`${round.n}:${view.phase}`}
        view={view}
        room={p.code}
        deadline={p.deadline}
        refusal={p.refusal}
        offline={!online}
        onPick={(index) => act({ type: 'pickTarget', index, as: round.callerId })}
        onClue={(text) => act({ type: 'submitClue', text, as: round.callerId })}
        onLeave={leave}
        host={host}
      />
    );
  } else {
    // A device that seats several acts for whichever of them is up.
    const activeSeat = !shared ? view.you : round.turnId !== null && yours.includes(round.turnId) ? round.turnId : due;
    screen = (
      <Play
        view={view}
        seat={activeSeat}
        room={p.code}
        deadline={p.deadline}
        refusal={p.refusal}
        watching={watching}
        offline={!online}
        // What the table shows to be in the way is said on the spot. Anything else is the room's to answer.
        onPlace={(cell) => {
          const problem = placeProblem(view, cell, activeSeat);
          if (problem === null && activeSeat !== null) act({ type: 'placePeg', cell, as: activeSeat });
          return problem;
        }}
        onMove={view.settings.place === 'together' && activeSeat !== null ? () => act({ type: 'unplace', as: activeSeat }) : undefined}
        host={host}
        onQuit={leave}
      />
    );
  }

  return (
    <>
      {screen}
      {view.paused && <Paused view={view} onEnd={isHost ? () => act({ type: 'endGame' }) : undefined} onLeave={leave} offline={!online} />}
    </>
  );
}
