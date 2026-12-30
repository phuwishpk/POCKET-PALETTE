import { MIN_PLAYERS } from '@pocket-palette/core';
import type { View } from '@pocket-palette/core';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { listOf, t } from '../i18n';
import { Btn, Twice } from '../ui/controls';

/**
 * Laid over the table while a game in a room waits: with fewer than two players connected nothing
 * can be played. It is not to be put aside. It goes when the game goes on, is ended, or is left.
 * `onEnd` is the host's: only the host can end a game that waits.
 */
export function Paused(p: { view: View; onEnd?: () => void; onLeave: () => void; offline: boolean }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    if (!el.open) el.showModal();
    // A browser may close a sheet over the page's objection (a second Escape). It comes straight back.
    const back = (): void => {
      if (el.isConnected && !el.open) el.showModal();
    };
    el.addEventListener('close', back);
    return () => el.removeEventListener('close', back);
  }, []);

  const { view } = p;
  const gone = view.players.filter((player) => !player.connected);
  /** So few are left at the table that no return would be enough: nobody may sit down in a game under way. */
  const few = view.players.length < MIN_PLAYERS;
  const host = view.players.find((player) => player.id === view.hostId) ?? null;

  return (
    <dialog class="sheet sheet--pause" ref={sheet} aria-label="PAUSED" onCancel={(e) => e.preventDefault()}>
      <div class="sheet__body">
        <h2 class="sheet__title">PAUSED</h2>
        <p class="note note--alert">{few ? t('pause.few', { n: view.players.length }) : t('pause.why')}</p>
        {gone.length > 0 && <p class="note">{t('pause.who', { names: listOf(gone.map((player) => player.name)) })}</p>}
        {p.onEnd ? (
          <Twice sure={t('gmenu.end.sure')} disabled={p.offline} onDo={p.onEnd}>
            END GAME
            <span class="btn__note">{t('gmenu.end')}</span>
          </Twice>
        ) : (
          host?.connected && <p class="note">{t(few ? 'pause.host.few' : 'pause.host', { name: host.name })}</p>
        )}
        {view.you === null ? (
          <Btn onClick={p.onLeave}>
            LEAVE
            <span class="btn__note">{t('gmenu.leave.watch')}</span>
          </Btn>
        ) : (
          <Twice sure={t('gmenu.leave.sure')} disabled={p.offline} onDo={p.onLeave}>
            LEAVE
            <span class="btn__note">{t(view.yours.length > 1 ? 'gmenu.leave.shared' : 'gmenu.leave')}</span>
          </Twice>
        )}
      </div>
    </dialog>
  );
}
