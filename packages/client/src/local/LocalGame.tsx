import { useEffect, useMemo, useRef } from 'preact/hooks';
import { sfx } from '../audio';
import { go, redirect } from '../router';
import { GameOver } from '../screens/GameOver';
import { Handoff } from '../screens/Handoff';
import { Play } from '../screens/Play';
import { Reveal } from '../screens/Reveal';
import { HOST, callerView, clearGame, game, playAgain, send, view } from './store';

/**
 * A game on one shared device, from the first hand-over to the winner: picks the screen for
 * the step the game is at and turns what is pressed there into actions on the local store.
 */
export function LocalGame() {
  const v = view.value;
  const round = v?.round ?? null;
  const waitKey = v?.waiting?.key ?? null;
  const seconds = v?.waiting?.seconds ?? null;

  // The clock of a wait starts when the wait is first shown here. It is not saved:
  // coming back to a turn gives that player the full time again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const deadline = useMemo(() => (seconds === null ? null : Date.now() + seconds * 1000), [waitKey, seconds]);

  /** A reveal that was already up when this screen opened has been seen: its pawns do not walk again. */
  const seen = useRef(v?.phase === 'reveal' ? (round?.n ?? null) : null);

  const missing = v === null;
  useEffect(() => {
    if (missing) redirect('/setup');
  }, [missing]);
  if (!v) return null;

  /** "Go on" from a finished placing phase or from the reveal, with the jingle for where it leads. */
  const next = (): void => {
    if (send({ type: 'next', by: HOST }) !== null) return;
    const phase = game.value?.phase;
    if (phase === 'reveal') sfx('reveal');
    else if (phase === 'gameover') sfx('win');
  };
  /** Pass over whoever the game is waiting for. Quoting the wait makes a late timer harmless. */
  const skip = (): void => {
    if (waitKey !== null) send({ type: 'timeout', key: waitKey });
  };

  if (v.phase === 'gameover') {
    return (
      <GameOver
        view={v}
        onAgain={playAgain}
        onSetup={() => {
          clearGame();
          go('/setup');
        }}
        onHome={() => go('/')}
      />
    );
  }
  if (!round) return null;

  switch (v.phase) {
    case 'pick':
    case 'clue1':
    case 'clue2':
      return (
        <Handoff
          key={`${round.n}:${v.phase}`}
          view={v}
          secret={callerView() ?? v}
          step={v.phase}
          onPick={(index) => send({ type: 'pickTarget', playerId: round.callerId, index })}
          onClue={(text) => send({ type: 'submitClue', playerId: round.callerId, text })}
        />
      );
    case 'place1':
    case 'place2':
      return (
        <Play
          view={v}
          seat={round.turnId}
          deadline={deadline}
          onPlace={(cell) => (round.turnId === null ? 'not-your-turn' : send({ type: 'placePeg', playerId: round.turnId, cell }))}
          onUndo={() => send({ type: 'undo' })}
          onNext={next}
          onSkip={skip}
          onTimeUp={skip}
          onQuit={() => go('/')}
        />
      );
    case 'reveal':
      return <Reveal key={round.n} view={v} canNext onNext={next} walk={seen.current !== round.n} />;
    default:
      return null;
  }
}
