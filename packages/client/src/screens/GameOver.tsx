import { cellColor, cellLabel, gridOf, teamScores } from '@pocket-palette/core';
import type { View } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TrackStrip } from '../board/Track';
import { t } from '../i18n';
import { formatResultText, renderResultCard } from '../play/shareCard';
import { awardsOf, standings } from '../play/summary';
import type { Award } from '../play/summary';
import { Btn } from '../ui/controls';
import { PegSprite } from '../ui/Peg';
import { lettersWide } from '../ui/text';

function HistorySheet({ view, onClose }: { view: View; onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (sheet.current && !sheet.current.open) sheet.current.showModal();
  }, []);
  const grid = gridOf(view.settings.cart);
  const palette = view.settings.palette;
  const players = new Map(view.players.map((p) => [p.id, p]));

  return (
    <dialog
      class="sheet sheet--history"
      ref={sheet}
      aria-label={t('over.history.title')}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === sheet.current) sheet.current?.close();
      }}
    >
      <div class="sheet__body">
        <h2 class="sheet__title">HISTORY</h2>
        <ol class="hlist" role="list" aria-label={t('over.history.title')}>
          {view.history.map((h) => {
            const caller = players.get(h.callerId);
            const clues = h.clues.filter((c) => c !== '');
            return (
              <li class="hrow" key={h.n}>
                {h.target !== null ? (
                  <span class="hrow__swatch" style={`background:${cellColor(grid, h.target, palette)}`}>
                    <span>{cellLabel(grid, h.target)}</span>
                  </span>
                ) : (
                  <span class="hrow__swatch hrow__swatch--void">--</span>
                )}
                <div class="hrow__text">
                  <span class="hrow__top">
                    <b>{t('over.history.round', { n: h.n })}</b>
                    {caller && <span> · {t('over.history.by', { name: caller.name })}</span>}
                  </span>
                  <span class="hrow__clues">{h.void ? t('reveal.void') : clues.length > 0 ? clues.join(' + ') : t('play.spoken')}</span>
                </div>
              </li>
            );
          })}
        </ol>
        <button type="button" class="btn btn--solid" autofocus onClick={() => sheet.current?.close()}>
          BACK
          <span class="btn__note">{t('back')}</span>
        </button>
      </div>
    </dialog>
  );
}

function ShareSheet({ view, awards, onClose }: { view: View; awards: readonly Award[]; onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useLayoutEffect(() => {
    const dialog = sheet.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    void renderResultCard(view, awards)
      .then((b) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [view, awards]);

  const copyText = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(formatResultText(view, awards));
      setStatus(t('over.share.copied'));
    } catch {
      /* clipboard unavailable */
    }
  };

  const saveImage = async (): Promise<void> => {
    if (!blob || !url) return;
    const file = new File([blob], 'pocket-palette-result.png', { type: 'image/png' });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Pocket Palette' });
        return;
      } catch {
        /* fallback to download */
      }
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pocket-palette-result.png';
    a.click();
    setStatus(t('over.share.saved'));
  };

  return (
    <dialog
      ref={sheet}
      class="sheet sheet--share"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === sheet.current) sheet.current?.close();
      }}
    >
      <div class="sheet__box">
        <h2 id="share-title" class="sheet__title">
          {t('over.share.title')}
        </h2>
        {url && <img class="share__img" src={url} alt={t('over.share.title')} />}
        {status && (
          <p class="note" role="status">
            {status}
          </p>
        )}
        <div class="share__acts">
          <button type="button" class="btn btn--solid btn--thai" disabled={!blob} onClick={() => void saveImage()}>
            {t('over.share.save')}
          </button>
          <button type="button" class="btn btn--thai" onClick={() => void copyText()}>
            {t('over.share.copy')}
          </button>
        </div>
        <button type="button" class="btn" autofocus onClick={() => sheet.current?.close()}>
          BACK
          <span class="btn__note">{t('back')}</span>
        </button>
      </div>
    </dialog>
  );
}

/**
 * The end of a game: who won, where everybody finished, and what to do next.
 * In a room the next game is the host's to open (`waitingFor` names the host on every other device),
 * and the way out is leaving the room (`onLeave`) instead of going home.
 */
export function GameOver(p: {
  view: View;
  onAgain?: () => void;
  onSetup?: () => void;
  onHome?: () => void;
  waitingFor?: string;
  onLeave?: () => void;
  /** In a room: this device only looks on. */
  watching?: boolean;
  /** In a room: the line is down. Nothing pressed here would reach the room. */
  offline?: boolean;
}) {
  const { view } = p;
  const [showHistory, setShowHistory] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const winners = view.players.filter((player) => view.winners.includes(player.id));
  const table = standings(view.players);
  const awards = awardsOf(view);
  const goal = view.settings.goal;
  const teamsOn = view.settings.teams === 'two';
  const tScores = teamsOn ? teamScores(view) : null;
  const winTeam = tScores ? (tScores.A > tScores.B ? 'A' : tScores.B > tScores.A ? 'B' : null) : null;
  // Nobody to name when every winner has left the room.
  const title = teamsOn
    ? winTeam !== null
      ? `TEAM ${winTeam}`
      : 'TIE GAME'
    : winners.length === 0
      ? 'GAME OVER'
      : winners.length === 1
        ? 'WINNER'
        : 'WINNERS';

  return (
    <main class="screen">
      <div class={`page over${table.length > 8 ? ' over--full' : ''}${winners.length > 4 ? ' over--crowd' : ''}`}>
        <div class="over__show">
          <header class="over__head">
            <h1 class="over__title" style={`--len:${title.length}`}>
              {title}
            </h1>
            <span class="head__sub">{t('over.sub', { goal })}</span>
          </header>
          {winners.length > 0 && (
            <div class="over__stage">
              <div class="over__pegs" aria-hidden="true" style={`--n:${winners.length}`}>
                {winners.map((player) => (
                  <PegSprite shape={player.shape} art={player.art} u={8} class="over__peg" />
                ))}
              </div>
              <p class="over__name" data-testid="winner" style={`--len:${Math.max(4, winners.map((player) => player.name).join(' · ').length)}`}>
                {winners.map((player) => player.name).join(' · ')}
              </p>
              <span class="chip chip--solid">
                {tScores ? `A ${tScores.A} · B ${tScores.B} PTS` : `${winners[0]!.score} PTS`}
              </span>
            </div>
          )}
        </div>

        <div class="over__rest">
          <ol class={`rank${table.length > 4 ? ' rank--many' : ''}`} role="list" aria-label={t('over.rank')}>
            {table.map(({ player, place }) => (
              <li class={`rank__row${view.winners.includes(player.id) ? ' rank__row--win' : ''}`}>
                <span class="rank__place">{place}</span>
                <PegSprite shape={player.shape} art={player.art} u={2} />
                <span class="rank__name" style={`--len:${Math.max(4, lettersWide(player.name))}`}>
                  {player.name}
                </span>
                <span class="rank__score">{player.score}</span>
              </li>
            ))}
          </ol>

          {awards.length > 0 && (
            <ul class="awards" role="list" aria-label={t('over.awards')}>
              {awards.map((a) => (
                <li class="award" key={a.kind}>
                  <PegSprite shape={a.player.shape} art={a.player.art} u={2} />
                  <span class="award__text">
                    <span class="award__title">{t(`award.${a.kind}`)}</span>
                    <span class="award__who">
                      <b>{a.player.name}</b> · {t(`award.${a.kind}.sub`, { n: a.count })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <TrackStrip track={{ goal, pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score })) }} label={t('board.track', { goal })} />

          <div class="page__end page__end--fill over__acts">
            {p.waitingFor !== undefined && (
              <p class="note over__wait" role="status">
                {t('over.wait', { name: p.waitingFor })}
              </p>
            )}
            {p.onAgain && (
              <Btn kind="solid" big raised disabled={p.offline} onClick={p.onAgain}>
                PLAY AGAIN
                <span class="btn__note">{t(p.onLeave ? 'over.again.room' : 'over.again')}</span>
              </Btn>
            )}
            <div class="over__more">
              {view.history.length > 0 && (
                <Btn onClick={() => setShowHistory(true)}>
                  HISTORY
                  <span class="btn__note">{t('over.history', { n: view.history.length })}</span>
                </Btn>
              )}
              <Btn onClick={() => setShowShare(true)}>
                SHARE
                <span class="btn__note">{t('over.share')}</span>
              </Btn>
              {p.onSetup && (
                <Btn onClick={p.onSetup}>
                  NEW GAME
                  <span class="btn__note">{t('over.setup')}</span>
                </Btn>
              )}
              {p.onHome && <Btn onClick={p.onHome}>HOME</Btn>}
              {p.onLeave && (
                <Btn disabled={p.offline && !p.watching} onClick={p.onLeave}>
                  LEAVE
                  <span class="btn__note">{t(p.watching ? 'gmenu.leave.watch' : view.yours.length > 1 ? 'lobby.leave.shared' : 'lobby.leave')}</span>
                </Btn>
              )}
            </div>
          </div>
        </div>
      </div>
      {showHistory && <HistorySheet view={view} onClose={() => setShowHistory(false)} />}
      {showShare && <ShareSheet view={view} awards={awards} onClose={() => setShowShare(false)} />}
    </main>
  );
}
