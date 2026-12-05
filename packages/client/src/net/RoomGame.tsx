import type { ErrorCode, Phase, ServerFault, View } from '@pocket-palette/core';
import { useEffect, useRef } from 'preact/hooks';
import { jingleFor, sfx } from '../audio';
import { placeProblem } from '../play/summary';
import { go } from '../router';
import { CallerDesk } from '../screens/CallerDesk';
import { GameOver } from '../screens/GameOver';
import { Paused } from '../screens/Paused';
import { Play } from '../screens/Play';
import { Reveal } from '../screens/Reveal';
import { act } from './link';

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
  const you = view.you;
  const watching = you === null;
  const isHost = you !== null && you === view.hostId;
  /** On every device but the host's: who the table waits for between rounds and games. */
  const waitingFor = isHost ? undefined : (view.players.find((player) => player.id === view.hostId)?.name ?? '');

  /** A reveal that was already up when this device opened the game has been seen: its pawns do not walk again. */
  const seen = useRef(view.phase === 'reveal' ? (round?.n ?? null) : null);

  // What the table has just come to is heard on every device that saw it come.
  const was = useRef<Phase | null>(null);
  useEffect(() => {
    const tune = jingleFor(was.current, view.phase);
    was.current = view.phase;
    if (tune !== null) sfx(tune);
  }, [view.phase]);

  /** A player gives the seat up, and the room answers by closing the line. Who only looks on simply goes. */
  const leave = (): void => {
    if (watching) go('/link');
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
      />
    );
  } else if (you === round.callerId && (view.phase === 'pick' || view.phase === 'clue1' || view.phase === 'clue2')) {
    screen = (
      <CallerDesk
        key={`${round.n}:${view.phase}`}
        view={view}
        room={p.code}
        deadline={p.deadline}
        refusal={p.refusal}
        offline={!online}
        onPick={(index) => act({ type: 'pickTarget', index })}
        onClue={(text) => act({ type: 'submitClue', text })}
        onLeave={leave}
        host={host}
      />
    );
  } else {
    screen = (
      <Play
        view={view}
        seat={you}
        room={p.code}
        deadline={p.deadline}
        refusal={p.refusal}
        watching={watching}
        offline={!online}
        // What the table shows to be in the way is said on the spot. Anything else is the room's to answer.
        onPlace={(cell) => {
          const problem = placeProblem(view, cell);
          if (problem === null) act({ type: 'placePeg', cell });
          return problem;
        }}
        onMove={view.settings.place === 'together' ? () => act({ type: 'unplace' }) : undefined}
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
