import type { View } from '@pocket-palette/core';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../i18n';
import { standings } from '../play/summary';
import type { MusicStyle } from '../prefs';
import { prefs, setPref } from '../prefs';
import { Btn, Twice } from '../ui/controls';
import { PegSprite } from '../ui/Peg';
import { lettersWide } from '../ui/text';

/** What only the host of a room may do, from the game menu. */
export interface HostActs {
  onSkip: () => void;
  onKick: (playerId: string) => void;
  onEnd: () => void;
}

/**
 * The game menu: the scores so far, pass over whoever the game waits for, sound, leave.
 * In a room the host's menu also removes a player and ends the game, and leaving gives the seat up.
 */
export function GameMenu(p: { view: View; seat: string | null; onSkip?: () => void; host?: HostActs; watching: boolean; offline: boolean; onQuit: () => void; onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (sheet.current && !sheet.current.open) sheet.current.showModal();
  }, []);
  const close = (): void => sheet.current?.close();
  const { sound, music } = prefs.value;
  const cycleMusic = (): void => {
    const next: MusicStyle = music === 'arcade' ? 'chill' : music === 'chill' ? 'off' : 'arcade';
    setPref({ music: next });
  };
  const { view, host } = p;
  const owed = view.waiting?.ids ?? [];
  const waitingFor = view.players.find((player) => player.id === owed[0]) ?? null;
  const skip = host?.onSkip ?? p.onSkip;

  return (
    <dialog
      class="sheet sheet--menu"
      ref={sheet}
      aria-label={t('play.menu')}
      onClose={p.onClose}
      // A press on the dimmed page around the sheet closes it.
      onClick={(e) => {
        if (e.target === sheet.current) close();
      }}
    >
      <div class="sheet__body">
        <h2 class="sheet__title">MENU</h2>
        <ol class={`roster${host ? ' roster--host' : ''}`} role="list" aria-label={t('gmenu.scores')}>
          {standings(view.players).map(({ player, place }) => {
            const row = `roster__row${player.connected ? '' : ' roster__row--off'}`;
            const who = (
              <>
                <span class="roster__place">{place}</span>
                <span class="peg-tile">
                  <PegSprite shape={player.shape} art={player.art} u={2} />
                </span>
                <span class="roster__text">
                  <span class="roster__name" style={`--len:${Math.max(4, lettersWide(player.name))}`}>
                    {player.name}
                  </span>
                  {!player.connected && <span class="roster__off">OFFLINE</span>}
                </span>
              </>
            );
            const score = <span class="roster__score">{player.score}</span>;
            return (
              <li class="roster__slot" key={player.id}>
                {host && player.id !== view.hostId ? (
                  // As on the lobby's table: the host presses a player's line to remove them, and is asked once.
                  <Twice
                    plain
                    class={row}
                    sure={
                      <>
                        {who}
                        <span class="roster__sure">{t('lobby.kick.sure')}</span>
                      </>
                    }
                    onDo={() => host.onKick(player.id)}
                  >
                    {who}
                    {score}
                    <span class="sr-only">{t('lobby.kick')}</span>
                  </Twice>
                ) : (
                  <div class={row}>
                    {who}
                    {score}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {host && <p class="note">{t('gmenu.hint.host')}</p>}
        {skip && (
          <Btn
            disabled={waitingFor === null}
            onClick={() => {
              skip();
              close();
            }}
          >
            SKIP
            <span class="btn__note">{waitingFor === null ? t('gmenu.skip.none') : owed.length > 1 ? t('gmenu.skip.rest') : t('gmenu.skip', { name: waitingFor.name })}</span>
          </Btn>
        )}
        {host && (
          <Twice sure={t('gmenu.end.sure')} onDo={host.onEnd}>
            END GAME
            <span class="btn__note">{t('gmenu.end')}</span>
          </Twice>
        )}
        <div class="gmenu__audio">
          <button type="button" class="toggle" aria-pressed={sound ? 'true' : 'false'} onClick={() => setPref({ sound: !sound })}>
            SOUND {sound ? 'ON' : 'OFF'}
          </button>
          <button type="button" class="toggle" aria-pressed={music !== 'off' ? 'true' : 'false'} onClick={cycleMusic}>
            BGM {music.toUpperCase()}
          </button>
        </div>
        {view.mode === 'local' ? (
          <Btn onClick={p.onQuit}>
            QUIT
            <span class="btn__note">{t('gmenu.quit')}</span>
          </Btn>
        ) : p.watching ? (
          <Btn onClick={p.onQuit}>
            LEAVE
            <span class="btn__note">{t('gmenu.leave.watch')}</span>
          </Btn>
        ) : (
          <Twice sure={t('gmenu.leave.sure')} disabled={p.offline} onDo={p.onQuit}>
            LEAVE
            <span class="btn__note">{t(view.yours.length > 1 ? 'gmenu.leave.shared' : 'gmenu.leave')}</span>
          </Twice>
        )}
        <button type="button" class="btn btn--solid" autofocus onClick={close}>
          BACK
          <span class="btn__note">{t('gmenu.back')}</span>
        </button>
      </div>
    </dialog>
  );
}

/** The three bars that open the game menu. */
export function MenuButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" class="burger" aria-label={t('play.menu')} aria-haspopup="dialog" onClick={onOpen}>
      <span />
      <span />
      <span />
    </button>
  );
}
