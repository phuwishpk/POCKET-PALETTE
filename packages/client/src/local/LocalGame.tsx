import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { t } from '../i18n';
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

  /** Whoever ran out of time last, until something else happens: the turn did not move on by itself. */
  const [passed, setPassed] = useState<string | null>(null);

  /** A reveal that was already up when this screen opened has been seen: its pawns do not walk again. */
  const seen = useRef(v?.phase === 'reveal' ? (round?.n ?? null) : null);

  const missing = v === null;
  useEffect(() => {
    if (missing) redirect('/setup');
  }, [missing]);
  if (!v) return null;

  /** "Go on" from a finished placing phase or from the reveal, with the jingle for where it leads. */
  const next = (): void => {
    setPassed(null);
    if (send({ type: 'next', by: HOST }) !== null) return;
    const phase = game.value?.phase;
    if (phase === 'reveal') sfx('reveal');
    else if (phase === 'gameover') sfx('win');
  };
  /** Pass over whoever the game is waiting for. Quoting the wait makes a late timer harmless. */
  const skip = (): boolean => {
    setPassed(null);
    return waitKey !== null && send({ type: 'timeout', key: waitKey }) === null;
  };
  /** The clock of the placing screen ran out. That screen keeps the time: it is not saved, and
   *  coming back to a turn (a reload, the menu, a locked device) gives that player the whole time again. */
  const timeUp = (): void => {
    const late = v.players.find((p) => p.id === v.waiting?.ids[0]);
    if (skip() && late) setPassed(late.name);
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
          ownClock
          notice={passed === null ? null : t('play.timeup', { name: passed })}
          onPlace={(cell) => {
            if (round.turnId === null) return 'not-your-turn';
            const refused = send({ type: 'placePeg', playerId: round.turnId, cell });
            if (refused === null) setPassed(null);
            return refused;
          }}
          onUndo={() => {
            setPassed(null);
            send({ type: 'undo' });
          }}
          onNext={next}
          onSkip={skip}
          onTimeUp={timeUp}
          onQuit={() => go('/')}
        />
      );
    case 'reveal':
      return <Reveal key={round.n} view={v} canNext onNext={next} walk={seen.current !== round.n} />;
    default:
      return null;
  }
}
