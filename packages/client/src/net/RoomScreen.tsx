import { artProblem } from '@pocket-palette/core';
import type { Closed } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { go, to } from '../router';
import { Character } from '../screens/Character';
import type { Look } from '../screens/Character';
import { JoinForm, MyCharacter, RoomCard, doorText } from '../screens/JoinForm';
import { Lobby } from '../screens/Lobby';
import { Rules } from '../screens/Rules';
import { Btn, ScreenHeader } from '../ui/controls';
import { Redirect } from '../ui/Redirect';
import { act, closeRoom, link, openRoom, sit } from './link';
import { me, seatFor, setMe } from './seat';

/** The parts of a room's address: its lobby, and the screens that hang off it. */
export type RoomSub = 'peg' | 'rules' | 'seat' | null;

/** What a room's screen is to do on arriving, said by the screen that sends the player there. */
let errand: { room: string; how: 'join' | 'watch' } | null = null;

/** Go to a room's screen to sit down in it, or to look on. A seat already held there is simply taken again. */
export function visit(room: string, how: 'join' | 'watch'): void {
  errand = { room, how };
  go(`/r/${room}`);
}

/**
 * Get the line to `code` going, once, on coming to its screen. Says what was done:
 * a refusal at the door leaves the link `off`, and opening again whenever it is off would never end.
 */
function arrive(code: string): 'here' | 'resume' | 'join' | 'watch' | 'door' {
  const how = errand?.room === code ? errand.how : null;
  errand = null;
  const l = link.value;
  // The screen that made the room has handed its line over.
  if (l.room === code && (l.phase === 'connecting' || l.phase === 'on' || l.phase === 'retrying')) return 'here';
  if (seatFor(code) !== null) {
    openRoom({ resume: code });
    return 'resume';
  }
  if (how === 'join') {
    openRoom({ join: code, me: me.value });
    return 'join';
  }
  if (how === 'watch') {
    openRoom({ watch: code });
    return 'watch';
  }
  closeRoom();
  return 'door';
}

function Connecting({ code }: { code: string }) {
  return (
    <main class="screen">
      <div class="page">
        <ScreenHeader title="LINK PLAY" back="/link" />
        <RoomCard code={code} />
        <p class="note" role="status">
          {t('net.connecting')}
        </p>
      </div>
    </main>
  );
}

/** The link is over: why, and the ways on. */
function Ended({ code, why, onRetry }: { code: string; why: Closed | 'no-room' | 'unreachable'; onRetry: (() => void) | null }) {
  return (
    <main class="screen">
      <div class="page">
        <ScreenHeader title="LINK PLAY" back="/link" />
        <RoomCard code={code} />
        <p class="note note--alert" role="alert">
          {t(`end.${why}`)}
        </p>
        <div class="page__end page__end--fill">
          {onRetry !== null && (
            <Btn kind="solid" big raised onClick={onRetry}>
              RETRY
              <span class="btn__note">{t(why === 'replaced' ? 'end.retake' : 'end.retry')}</span>
            </Btn>
          )}
          <Btn kind={onRetry === null ? 'solid' : 'line'} big={onRetry === null} raised={onRetry === null} href={to('/link')}>
            BACK
            <span class="btn__note">{t('end.back')}</span>
          </Btn>
        </div>
      </div>
    </main>
  );
}

/** Until the screens of an online game are here: the game has begun. */
function Started({ code }: { code: string }) {
  return (
    <main class="screen">
      <div class="page">
        <ScreenHeader title="LINK PLAY" back="/link" />
        <RoomCard code={code} />
        <p class="note" role="status">
          {t('room.started')}
        </p>
      </div>
    </main>
  );
}

/**
 * Everything at a room's address. It opens the line once on arriving and lets go of it on leaving;
 * in between, what is on screen follows the link and the table the server shows.
 */
export function RoomScreen({ code, sub }: { code: string; sub: RoomSub }) {
  const [arrived, setArrived] = useState(false);
  /** The name the last try to sit down was made under: a complaint about a name is about that one. */
  const [tried, setTried] = useState<string | null>(null);
  /** This device had a seat here during this visit, or came for one it held. */
  const [hadSeat, setHadSeat] = useState(false);

  // Before the first paint: nothing of an older visit is ever shown.
  useLayoutEffect(() => {
    const how = arrive(code);
    if (how === 'join') setTried(me.value.name);
    if (how === 'resume') setHadSeat(true);
    setArrived(true);
    return () => closeRoom();
  }, [code]);

  const l = link.value;
  useEffect(() => {
    if (l.you !== null) setHadSeat(true);
  }, [l.you]);

  if (!arrived) return null;
  const home = `/r/${code}`;

  if (l.phase === 'ended') {
    // Leaving is a way out, not news.
    if (l.ended === 'left' || l.ended === null) return <Redirect to="/link" />;
    const again = l.ended === 'unreachable' || l.ended === 'replaced' || l.ended === 'strikes';
    // With a seat to come back to, trying again takes it; without one, the link stays off and the door is shown.
    const retry = (): void => openRoom({ resume: code });
    return <Ended code={code} why={l.ended} onRetry={again ? retry : null} />;
  }

  const sitDown = (ask: () => void): void => {
    setTried(me.value.name);
    setHadSeat(false);
    ask();
  };
  /** What the form says about the last try. A complaint about a name goes when the name is changed. */
  const problem = (): string | null => {
    if (l.fault === null) return hadSeat ? t('door.seat-gone') : null;
    const aboutName = l.fault === 'name-taken' || l.fault === 'name-invalid';
    return aboutName && me.value.name !== tried ? null : doorText(l.fault);
  };
  const watchFirst = l.fault === 'in-game' || l.fault === 'room-full';

  if (l.phase === 'off') {
    if (sub === 'peg') return <MyCharacter back={home} />;
    if (sub !== null) return <Redirect to={home} />;
    return (
      <JoinForm
        code={code}
        problem={problem()}
        watchFirst={watchFirst}
        onJoin={() => sitDown(() => openRoom({ join: code, me: me.value }))}
        onWatch={() => openRoom({ watch: code })}
        back="/link"
      />
    );
  }

  const view = l.view;
  const bar = l.phase === 'retrying' && (
    <p class="netbar" role="status">
      {t('net.retrying')}
    </p>
  );
  // On its way in, or in and not yet shown the table.
  if (view === null) {
    return (
      <>
        {bar}
        <Connecting code={code} />
      </>
    );
  }

  let screen;
  const you = view.players.find((p) => p.id === view.you) ?? null;
  if (view.phase !== 'lobby') {
    screen = sub === null ? <Started code={code} /> : <Redirect to={home} />;
  } else if (sub === 'rules') {
    const isHost = you !== null && you.id === view.hostId;
    screen = <Rules settings={view.settings} mode="online" readOnly={!isHost} onChange={(settings) => act({ type: 'setSettings', settings })} back={home} />;
  } else if (you === null) {
    // Looking on. A seat is asked for with the same form as at the door.
    if (sub === 'peg') screen = <MyCharacter back={`${home}/seat`} others={view.players} />;
    else if (sub === 'seat') screen = <JoinForm code={code} problem={problem()} watchFirst={false} onJoin={() => sitDown(() => sit(me.value))} onWatch={null} back={home} />;
    else screen = <Lobby code={code} view={view} online={l.phase === 'on'} />;
  } else if (sub === 'seat') {
    screen = <Redirect to={home} />;
  } else if (sub === 'peg') {
    const others = view.players.filter((p) => p.id !== you.id);
    const save = (look: Look): void => {
      // One request says it all: a ready-made head is chosen by its shape, anything else is a drawing.
      if (look.art !== null) {
        if (look.art !== you.art) act({ type: 'setArt', art: look.art });
      } else if (look.shape !== you.shape) act({ type: 'pickShape', shape: look.shape });
      else if (you.art !== null) act({ type: 'setArt', art: null });
      setMe(look);
      go(home);
    };
    screen = (
      <Character
        name={you.name}
        shape={you.shape}
        art={you.art}
        lockedShapes={others.map((p) => p.shape)}
        problem={(art) => artProblem(art, you.shape, others)}
        onSave={save}
        back={home}
      />
    );
  } else {
    screen = <Lobby code={code} view={view} online={l.phase === 'on'} />;
  }

  return (
    <>
      {bar}
      {screen}
    </>
  );
}
