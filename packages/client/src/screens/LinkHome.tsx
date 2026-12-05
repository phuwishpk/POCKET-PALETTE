import { readRoomCode } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { closeRoom, link, openRoom } from '../net/link';
import { visit } from '../net/RoomScreen';
import { me } from '../net/seat';
import { go } from '../router';
import { Btn, ScreenHeader } from '../ui/controls';
import { CodeField, isBadCode } from '../ui/fields';
import { Who, doorText, isNamed } from './JoinForm';

/** Link Play, before any room: who you are, then open a room or go to one by its code. */
export function LinkHome() {
  const l = link.value;
  const [code, setCode] = useState('');
  /** This screen has asked for a new room, and the answer is its to deal with. */
  const [creating, setCreating] = useState(false);
  /** The new room's own screen has taken the line over. */
  const handedOver = useRef(false);

  // No room is open here. Leaving for anything but the room just made lets go of what was begun.
  useLayoutEffect(() => {
    closeRoom();
    return () => {
      if (!handedOver.current) closeRoom();
    };
  }, []);

  // A room has a code from the moment the server has made it.
  useEffect(() => {
    if (!creating || l.room === null) return;
    handedOver.current = true;
    go(`/r/${l.room}`);
  }, [creating, l.room]);

  const named = isNamed();
  const room = readRoomCode(code);
  const waiting = creating && (l.phase === 'connecting' || l.phase === 'on');
  const failed = !creating || waiting ? null : l.ended !== null ? t(`end.${l.ended}`) : l.fault !== null ? doorText(l.fault) : null;

  const create = (): void => {
    setCreating(true);
    openRoom({ create: me.value });
  };

  return (
    <main class="screen">
      <div class="page">
        <ScreenHeader title="LINK PLAY" sub={t('link.sub')} back="/" />
        <Who peg="/link/peg" />

        <div class="newroom">
          {failed !== null && (
            <p class="note note--alert" role="status">
              {failed}
            </p>
          )}
          <Btn kind="solid" big raised disabled={!named || waiting} onClick={create}>
            CREATE ROOM
            <span class="btn__note">{t(waiting ? 'link.wait' : 'link.create')}</span>
          </Btn>
        </div>

        <form
          class="card door"
          onSubmit={(e) => {
            e.preventDefault();
            if (named && room !== null) visit(room, 'join');
          }}
        >
          <div class="door__row">
            <CodeField label={t('link.code')} value={code} onChange={setCode} invalid={isBadCode(code)} />
            <button type="submit" class="btn btn--solid" disabled={!named || room === null}>
              JOIN
            </button>
            <Btn disabled={room === null} onClick={() => room !== null && visit(room, 'watch')}>
              WATCH
            </Btn>
          </div>
          <p class={isBadCode(code) ? 'note note--alert' : 'note'} role="status">
            {t(isBadCode(code) ? 'code.bad' : 'link.code.hint')}
          </p>
        </form>

        {!named && (
          <p class="note note--alert" role="status">
            {t('link.need.name')}
          </p>
        )}
      </div>
    </main>
  );
}
