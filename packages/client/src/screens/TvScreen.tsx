import { MAX_PLAYERS, cellColor, cellLabel, gridOf } from '@pocket-palette/core';
import type { View } from '@pocket-palette/core';
import { useEffect, useRef } from 'preact/hooks';
import { jingleFor, sfx } from '../audio';
import { Board } from '../board/Board';
import type { BoardPeg, TrackData } from '../board/Board';
import { TrackStrip } from '../board/Track';
import { t } from '../i18n';
import type { LiveReaction } from '../net/link';
import { revealRows, seatStates } from '../play/summary';
import { prefs } from '../prefs';
import { to } from '../router';
import { Btn, Chip } from '../ui/controls';
import { PegSprite } from '../ui/Peg';
import { Qr } from '../ui/Qr';
import { ReactionIcon } from '../ui/Reactions';
import { lettersWide } from '../ui/text';
import { ViewSwitch } from '../ui/ViewSwitch';
import { GameOver } from './GameOver';
import { roomLink } from './Lobby';
import { Countdown } from './Play';

/**
 * Big-screen / TV spectator view (`/r/:code/tv`):
 * - Lobby: giant QR + room code beside a large player roster.
 * - Active game: full-bleed board beside a large clue, clock, and seat-status rail.
 * - Reveal: target rings + large score rows + live 8x8 pixel reactions.
 * Never reveals target or options before reveal (the server sends a watcher view).
 */
export function TvScreen(p: {
  code: string;
  view: View;
  deadline: number | null;
  online: boolean;
  reactions: Record<string, LiveReaction>;
}) {
  const { code, view } = p;
  const was = useRef(view.phase);
  useEffect(() => {
    const tune = jingleFor(was.current, view.phase);
    was.current = view.phase;
    if (tune !== null) sfx(tune);
  }, [view.phase]);

  if (view.phase === 'gameover') {
    return <GameOver view={view} watching offline={!p.online} />;
  }

  if (view.phase === 'lobby') {
    const href = roomLink(code);
    return (
      <main class="screen screen--full tv">
        <div class="tv__lobby">
          <header class="tv__head">
            <h1 class="tv__brand">POCKET PALETTE</h1>
            <Chip kind="solid">TV MODE</Chip>
            <Btn href={to(`/r/${code}`)}>{t('tv.exit')}</Btn>
          </header>
          <div class="tv__lobby-body">
            <section class="card card--raised tv__qr-card">
              <span class="room__tag">ROOM CODE</span>
              <span class="tv__code" data-testid="room-code">
                {code}
              </span>
              <div class="tv__qr">
                <Qr text={href} label={t('lobby.qr')} />
              </div>
              <p class="note">{t('tv.join')}</p>
            </section>
            <section class="card tv__roster-card">
              <div class="lobby__head">
                <span class="row__label">PLAYERS</span>
                <span class="lobby__count">
                  {view.players.length} / {MAX_PLAYERS}
                </span>
              </div>
              <ol class="tv__seats" role="list">
                {view.players.map((pl) => (
                  <li class="tv__seat" key={pl.id}>
                    <PegSprite shape={pl.shape} art={pl.art} u={3} />
                    <span class="tv__seat-fit">
                      <span class="tv__seat-name" style={`--len:${Math.max(4, lettersWide(pl.name))}`}>
                        {pl.name}
                      </span>
                    </span>
                    {pl.id === view.hostId && <Chip kind="solid">HOST</Chip>}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </main>
    );
  }

  const round = view.round;
  if (!round) return null;

  const grid = gridOf(view.settings.cart);
  const palette = view.settings.palette;
  const players = new Map(view.players.map((pl) => [pl.id, pl]));
  const caller = players.get(round.callerId) ?? null;
  const pegs: BoardPeg[] = [];
  for (const peg of round.pegs) {
    const by = players.get(peg.playerId);
    if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
  }
  const track: TrackData = {
    goal: view.settings.goal,
    pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score })),
  };
  const trackLabel = t('board.track', { goal: view.settings.goal });
  const clues = round.clues.filter((c) => c !== '');
  const isReveal = view.phase === 'reveal';
  const rows = isReveal ? revealRows(view) : [];
  const seats = seatStates(view);

  return (
    <main class="screen screen--full tv">
      <div class="tv__game">
        <header class="tv__head">
          <span class="tv__room">ROOM {code}</span>
          <Chip kind="solid">R{round.n}</Chip>
          {p.deadline !== null && view.waiting && view.waiting.seconds !== null && (
            <Countdown key={view.waiting.key} deadline={p.deadline} total={view.waiting.seconds} tick />
          )}
          <ViewSwitch />
          <Btn href={to(`/r/${code}`)}>{t('tv.exit')}</Btn>
        </header>

        <div class="tv__stage">
          <Board
            grid={grid}
            palette={palette}
            pegs={pegs}
            aim={null}
            canAim={false}
            onAim={() => {}}
            flat={prefs.value.flat}
            rings={isReveal && !round.void ? round.target : null}
            track={track}
            trackLabel={trackLabel}
            prefer="land"
          />
        </div>

        <aside class="tv__side">
          {isReveal && round.target !== null ? (
            <section class="target tv__target">
              <span class="target__swatch" style={`background:${cellColor(grid, round.target, palette)}`} />
              <span class="target__label">{cellLabel(grid, round.target)}</span>
              <div class="target__text">
                {clues.length > 0 && <span class="target__clues">{clues.join(' + ')}</span>}
              </div>
            </section>
          ) : (
            <section class="card tv__clue-card">
              <span class="row__label">{clues.length > 0 ? 'CLUE' : 'CALLER'}</span>
              <p class="tv__clue">{clues.length > 0 ? clues.join(' · ') : caller ? t('tv.waiting', { name: caller.name }) : ''}</p>
            </section>
          )}

          {isReveal ? (
            <ol class={`rrows tv__rows${rows.length > 8 ? ' rrows--many' : ''}`} role="list">
              {rows.map((row) => {
                const react = p.reactions[row.player.id];
                return (
                  <li class={`rrow${row.caller ? ' rrow--caller' : ''}`} key={row.player.id}>
                    <div class="rrow__in">
                      <PegSprite shape={row.player.shape} art={row.player.art} u={2} />
                      <span class="rrow__name">{row.player.name}</span>
                      {react && (
                        <span key={react.seq} class="rrow__react" aria-label={t(`react.${react.kind}`)}>
                          <ReactionIcon kind={react.kind} size={20} />
                        </span>
                      )}
                      <span class={`chip rrow__gain${row.gain > 0 ? ' chip--leaf' : ''}`}>+{row.gain}</span>
                      <span class="rrow__total">{row.player.score}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <ol class={`tseats tv__tseats${seats.length > 6 ? ' tseats--many' : ''}`} role="list">
              {seats.map(({ player, state }) => (
                <li class={`tseat tseat--${state}${!player.connected ? ' tseat--off' : ''}`} key={player.id}>
                  <PegSprite shape={player.shape} art={player.art} u={2} />
                  <div class="tseat__text">
                    <span class="tseat__name">{player.name}</span>
                    <span class="tseat__state">
                      <span class="thai">{t(state === 'caller' ? 'reveal.caller' : `play.order.${state}`)}</span>
                    </span>
                  </div>
                  <span class="tseat__score">{player.score}</span>
                </li>
              ))}
            </ol>
          )}
        </aside>

        <div class="tv__track">
          <TrackStrip track={track} label={trackLabel} />
        </div>
      </div>
    </main>
  );
}
