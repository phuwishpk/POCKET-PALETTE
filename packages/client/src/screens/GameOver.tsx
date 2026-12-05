import type { View } from '@pocket-palette/core';
import { TrackStrip } from '../board/Track';
import { t } from '../i18n';
import { standings } from '../play/summary';
import { Btn } from '../ui/controls';
import { PegSprite } from '../ui/Peg';

/** The end of a game: who won, where everybody finished, and what to do next. */
export function GameOver(p: { view: View; onAgain?: () => void; onSetup?: () => void; onHome: () => void }) {
  const { view } = p;
  const winners = view.players.filter((player) => view.winners.includes(player.id));
  const table = standings(view.players);
  const goal = view.settings.goal;

  return (
    <main class="screen">
      <div class="page over">
        <div class="over__show">
          <header class="over__head">
            <h1 class="over__title">{winners.length === 0 ? 'GAME OVER' : winners.length === 1 ? 'WINNER' : 'WINNERS'}</h1>
            <span class="head__sub">{t('over.sub', { goal })}</span>
          </header>
          {winners.length > 0 && (
            <div class="over__stage">
              <div class="over__pegs" aria-hidden="true">
                {winners.map((player) => (
                  <PegSprite shape={player.shape} art={player.art} u={8} class="over__peg" />
                ))}
              </div>
              <p class="over__name" data-testid="winner" style={`--len:${Math.max(4, winners.map((player) => player.name).join(' · ').length)}`}>
                {winners.map((player) => player.name).join(' · ')}
              </p>
              <span class="chip chip--solid">{winners[0]!.score} PTS</span>
            </div>
          )}
        </div>

        <div class="over__rest">
          <ol class={`rank${table.length > 4 ? ' rank--many' : ''}`} role="list" aria-label={t('over.rank')}>
            {table.map(({ player, place }) => (
              <li class={`rank__row${view.winners.includes(player.id) ? ' rank__row--win' : ''}`}>
                <span class="rank__place">{place}</span>
                <PegSprite shape={player.shape} art={player.art} u={2} />
                <span class="rank__name">{player.name}</span>
                <span class="rank__score">{player.score}</span>
              </li>
            ))}
          </ol>

          <TrackStrip track={{ goal, pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score })) }} label={t('board.track', { goal })} />

          <div class="page__end page__end--fill over__acts">
            {p.onAgain && (
              <Btn kind="solid" big raised onClick={p.onAgain}>
                PLAY AGAIN
                <span class="btn__note">{t('over.again')}</span>
              </Btn>
            )}
            <div class="over__more">
              {p.onSetup && (
                <Btn onClick={p.onSetup}>
                  NEW GAME
                  <span class="btn__note">{t('over.setup')}</span>
                </Btn>
              )}
              <Btn onClick={p.onHome}>HOME</Btn>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
