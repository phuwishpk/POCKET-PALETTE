import { MAX_PLAYERS, MIN_PLAYERS, SHAPES } from '@pocket-palette/core';
import type { Player, View } from '@pocket-palette/core';
import { useEffect, useState } from 'preact/hooks';
import { hasText, t } from '../i18n';
import { act, link } from '../net/link';
import { to } from '../router';
import { Arrow, Btn, ScreenHeader } from '../ui/controls';
import { PegSprite } from '../ui/Peg';
import { Qr } from '../ui/Qr';
import { lettersWide } from '../ui/text';

/** The address that brings any browser straight to the room. */
export const roomLink = (code: string): string => `${location.origin}${location.pathname}#/r/${code}`;

/** How long "copied" stays on the button. */
const COPIED_MS = 2_500;

/** Is the line to the room up? Shown where the handheld had its link light. */
function LinkSign({ on }: { on: boolean }) {
  return (
    <span class={on ? 'sign' : 'sign sign--off'}>
      <span class="sign__bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {on ? 'LINK OK' : 'NO LINK'}
    </span>
  );
}

/** The room's code, its QR code and its link: three ways to bring a friend in. */
function Invite({ code }: { code: string }) {
  const href = roomLink(code);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);

  useEffect(() => {
    if (copied !== 'yes') return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (): Promise<void> => {
    try {
      // A page not served over https has no clipboard at all, and one that has may still say no.
      await navigator.clipboard.writeText(href);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };

  return (
    <section class="card card--raised room">
      <div class="room__top">
        <div class="room__id">
          <span class="room__tag">ROOM CODE</span>
          <span class="room__code" data-testid="room-code">
            {code}
          </span>
          <div class="room__btns">
            <Btn onClick={() => void copy()}>
              COPY LINK
              {copied === 'yes' && (
                <span class="btn__note" role="status">
                  {t('lobby.copied')}
                </span>
              )}
            </Btn>
            <a class="btn btn--thai" href={to(`/r/${code}/tv`)} target="_blank" rel="noopener">
              TV
            </a>
          </div>
        </div>
        <Qr text={href} label={t('lobby.qr')} />
      </div>
      {copied === 'no' && (
        <label class="field">
          <span class="field__label">{t('lobby.link')}</span>
          <input class="field__input room__link" type="text" readOnly value={href} onFocus={(e) => e.currentTarget.setSelectionRange(0, href.length)} />
          <span class="note">{t('lobby.link.hint')}</span>
        </label>
      )}
      <p class="note">{t('lobby.share')}</p>
    </section>
  );
}

/** What a seat says under the name. */
const tagsOf = (p: Player, view: View): string => [p.id === view.hostId && 'HOST', view.yours.includes(p.id) && 'YOU', !p.connected && 'OFFLINE'].filter(Boolean).join(' · ');

/**
 * The room before the game: who is in, how to bring more in, the rules, and the way to start.
 * Drawn from the view alone, so someone looking on sees the same room without a player's buttons.
 */
export function Lobby({ code, view, online }: { code: string; view: View; online: boolean }) {
  const you = view.players.find((p) => p.id === view.you) ?? null;
  const shared = view.yours.length > 1;
  const isHost = view.hostId !== null && view.yours.includes(view.hostId);
  const host = view.players.find((p) => p.id === view.hostId) ?? null;
  const here = view.players.filter((p) => p.connected).length;
  const s = view.settings;
  const teamsOn = s.teams === 'two';
  const teamA = view.players.filter((p) => p.connected && p.team === 'A').length;
  const teamB = view.players.filter((p) => p.connected && p.team === 'B').length;
  const canStart = teamsOn ? here >= 4 && teamA >= 1 && teamB >= 1 : here >= MIN_PLAYERS;
  const canAdd = you !== null && view.players.length < MAX_PLAYERS;
  const refusal = link.value.refusal;

  /** The seat the host has pressed once: a second press empties it. */
  const [armed, setArmed] = useState<string | null>(null);
  /** Host is arranging the seating order before the game starts. */
  const [reordering, setReordering] = useState(false);
  const canReorder = isHost && view.players.length > 1;
  const moving = canReorder && reordering;
  const press = (id: string): void => {
    if (armed !== id) return setArmed(id);
    setArmed(null);
    act({ type: 'kick', playerId: id });
  };
  /** Turning to anything else takes the question back. */
  const elsewhere = (e: Event): void => {
    if (armed === null) return;
    const seat = e.target instanceof Element ? e.target.closest('[data-seat]') : null;
    if (seat?.getAttribute('data-seat') !== armed) setArmed(null);
  };

  const seat = (p: Player, index: number) => {
    const sure = armed === p.id;
    const body = (
      <>
        <span class="peg-tile">
          <PegSprite shape={p.shape} art={p.art} u={2} />
        </span>
        <span class="lseat__text">
          <span class="lseat__name" data-testid="seat-name" style={`--len:${Math.max(4, lettersWide(p.name))}`}>
            {p.name}
          </span>
          {sure ? <span class="lseat__tags thai">{t('lobby.kick.sure')}</span> : <span class="lseat__tags">{tagsOf(p, view)}</span>}
        </span>
        {teamsOn && p.team !== null && !isHost && <span class={`lseat__team lseat__team--${p.team}`}>{p.team}</span>}
      </>
    );
    if (moving) {
      return (
        <div class={`lseat lseat--move${view.yours.includes(p.id) ? ' lseat--me' : ''}${p.connected ? '' : ' lseat--off'}`}>
          {body}
          <span class="lseat__moves">
            <button
              type="button"
              class="lseat__mv"
              aria-label={t('lobby.move.up', { name: p.name })}
              disabled={!online || index === 0}
              onClick={() => act({ type: 'reorderSeat', playerId: p.id, to: index - 1 })}
            >
              ▲
            </button>
            <button
              type="button"
              class="lseat__mv"
              aria-label={t('lobby.move.down', { name: p.name })}
              disabled={!online || index === view.players.length - 1}
              onClick={() => act({ type: 'reorderSeat', playerId: p.id, to: index + 1 })}
            >
              ▼
            </button>
          </span>
        </div>
      );
    }
    if (view.yours.includes(p.id)) {
      const pegPath = p.id === view.you ? `/r/${code}/peg` : `/r/${code}/peg/${p.id}`;
      return (
        <a class="lseat lseat--me" href={to(pegPath)}>
          {body}
          <span class="sr-only">{shared ? t('lobby.me.of', { name: p.name }) : t('lobby.me')}</span>
        </a>
      );
    }
    if (!isHost) return <div class={p.connected ? 'lseat' : 'lseat lseat--off'}>{body}</div>;
    return (
      <button type="button" class={`lseat${p.connected ? '' : ' lseat--off'}${sure ? ' lseat--armed' : ''}`} data-seat={p.id} onClick={() => press(p.id)}>
        {body}
        {!sure && <span class="sr-only">{t('lobby.kick')}</span>}
      </button>
    );
  };

  return (
    <main class="screen">
      <div class="page page--split lobby" onFocusIn={elsewhere} onPointerDown={elsewhere}>
        <ScreenHeader title="LOBBY" back="/link" end={<LinkSign on={online} />} />

        <div class="split">
          <div class="split__col">
            <Invite code={code} />
            <a class="linkrow lobby__rules" href={to(`/r/${code}/rules`)}>
              <span class="linkrow__text">
                <span class="linkrow__tag">RULES</span>
                <span class="linkrow__value">
                  {s.daily !== null ? `DAILY 5R · ` : `GOAL ${s.goal} · `}
                  {s.bull}/{s.near}/{s.far} · CART {s.cart}
                </span>
                <span class="linkrow__also">
                  {t(`stack.${s.stack}`)} · {t(`rules.place.${s.place}`)}
                </span>
              </span>
              <span class="linkrow__more">
                {t(isHost ? 'lobby.rules.edit' : 'lobby.rules.see')}
                <Arrow />
              </span>
            </a>
          </div>

          <div class="split__col">
            <section class="lobby__players">
              <div class="lobby__count">
                <h2 class="lobby__title">PLAYERS</h2>
                <span>
                  {view.players.length} / {MAX_PLAYERS}
                </span>
              </div>
              <ul class={`lseats${moving ? ' lseats--move' : ''}`} role="list" aria-label={t('lobby.players')}>
                {SHAPES.map((_, i) => {
                  const p = view.players[i];
                  return p ? (
                    <li class={`lseats__slot${teamsOn && isHost ? ' lseat__row' : ''}`} key={p.id}>
                      {seat(p, i)}
                      {teamsOn && isHost && p.team !== null && (
                        <button
                          type="button"
                          class={`lseat__team lseat__team--${p.team}`}
                          aria-label={t('lobby.team.swap', { name: p.name })}
                          disabled={!online}
                          onClick={() => act({ type: 'setTeam', playerId: p.id, team: p.team === 'A' ? 'B' : 'A' })}
                        >
                          {p.team}
                        </button>
                      )}
                    </li>
                  ) : (
                    !moving && (
                      <li class="lseats__slot lseats__slot--free" key={`free-${i}`}>
                        EMPTY
                        <span class="thai">{t('lobby.empty')}</span>
                      </li>
                    )
                  );
                })}
              </ul>
              <p class="note">{t(you === null ? 'lobby.hint.watch' : isHost ? 'lobby.hint.host' : 'lobby.hint.me')}</p>
              {(canAdd || canReorder) && (
                <div class="lobby__tools">
                  {canAdd && !moving && (
                    <Btn href={to(`/r/${code}/add`)}>
                      ADD HERE
                      <span class="btn__note">{t('lobby.add')}</span>
                    </Btn>
                  )}
                  {canReorder && (
                    <Btn
                      kind={moving ? 'solid' : 'line'}
                      onClick={() => {
                        setArmed(null);
                        setReordering((old) => !old);
                      }}
                    >
                      {moving ? 'DONE' : 'REORDER'}
                      <span class="btn__note">{t(moving ? 'lobby.reorder.done' : 'lobby.reorder')}</span>
                    </Btn>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>

        <div class="page__end page__end--fill">
          {refusal !== null && (
            <p class="note note--alert" role="status">
              {t(hasText(`lobby.err.${refusal.code}`) ? `lobby.err.${refusal.code}` : 'lobby.err.other')}
            </p>
          )}
          {isHost && (
            <Btn kind="solid" big raised disabled={!canStart || !online} onClick={() => act({ type: 'start' })}>
              START GAME
              <span class="btn__note">{canStart ? t('lobby.start.go', { n: here, goal: s.goal }) : t(teamsOn ? 'lobby.team.need' : 'lobby.start.need')}</span>
            </Btn>
          )}
          {you !== null && !isHost && host !== null && (
            <p class="note lobby__wait" role="status">
              {t('lobby.start.host', { name: host.name })}
            </p>
          )}
          {you !== null ? (
            <Btn disabled={!online} onClick={() => act({ type: 'leave' })}>
              LEAVE
              <span class="btn__note">{t(shared ? 'lobby.leave.shared' : 'lobby.leave')}</span>
            </Btn>
          ) : (
            <Btn kind="solid" big raised thai href={to(`/r/${code}/seat`)}>
              {t('lobby.sit')}
            </Btn>
          )}
        </div>
      </div>
    </main>
  );
}
