import { MAX_PLAYERS, anySharedDevice, artProblem, checkName, sameName } from '@pocket-palette/core';
import type { Closed, Shape } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { setup } from '../local/store';
import { go, to } from '../router';
import { Character } from '../screens/Character';
import type { Look } from '../screens/Character';
import { AddHereForm, JoinForm, MyCharacter, RoomCard, doorText, nextFreeShape } from '../screens/JoinForm';
import type { LocalPreset } from '../screens/JoinForm';
import { Lobby } from '../screens/Lobby';
import { Rules } from '../screens/Rules';
import { TvScreen } from '../screens/TvScreen';
import { Btn, ScreenHeader } from '../ui/controls';
import { Redirect } from '../ui/Redirect';
import { act, closeRoom, link, openRoom, reactions, sit } from './link';
import { RoomGame } from './RoomGame';
import { me, seatFor, setMe } from './seat';

/** The parts of a room's address: its lobby, and the screens that hang off it. */
export type RoomSub = 'peg' | 'rules' | 'seat' | 'add' | 'add/peg' | `peg/${string}` | 'tv' | null;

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
function arrive(code: string, sub: RoomSub): 'here' | 'resume' | 'join' | 'watch' | 'door' {
  const how = errand?.room === code ? errand.how : null;
  errand = null;
  const l = link.value;
  if (sub === 'tv') {
    if (l.room === code && l.watching && (l.phase === 'connecting' || l.phase === 'on' || l.phase === 'retrying')) return 'here';
    openRoom({ watch: code });
    return 'watch';
  }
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
  /** Draft for adding another player sharing this device. */
  const [adding, setAdding] = useState<{ name: string; shape: Shape | null; art: string | null; reqId: number | null; tried: string | null }>({
    name: '',
    shape: null,
    art: null,
    reqId: null,
    tried: null,
  });
  const yoursCount = useRef(0);

  // Before the first paint: nothing of an older visit is ever shown.
  useLayoutEffect(() => {
    const how = arrive(code, sub);
    if (how === 'join') setTried(me.value.name);
    if (how === 'resume') setHadSeat(true);
    setArrived(true);
    return () => closeRoom();
  }, [code, sub === 'tv']);

  const l = link.value;
  useEffect(() => {
    if (l.you !== null) setHadSeat(true);
  }, [l.you]);

  const currentYours = l.view?.yours.length ?? 0;
  useEffect(() => {
    if (adding.reqId !== null && currentYours > yoursCount.current) {
      setAdding({ name: '', shape: null, art: null, reqId: null, tried: null });
      go(`/r/${code}`);
    }
    yoursCount.current = currentYours;
  }, [adding.reqId, code, currentYours]);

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
        onJoinNextRound={l.fault === 'in-game' ? () => sitDown(() => openRoom({ join: code, me: me.value, nextRound: true })) : undefined}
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
  const isHost = view.hostId !== null && view.yours.includes(view.hostId);
  if (sub === 'tv') {
    screen = <TvScreen code={code} view={view} deadline={l.deadline} online={l.phase === 'on'} reactions={reactions.value} />;
  } else if (view.phase !== 'lobby') {
    // A game is under way, or just over: its screens are all at the room's own address.
    screen =
      sub === null ? <RoomGame code={code} view={view} deadline={l.deadline} online={l.phase === 'on'} refusal={l.refusal?.code ?? null} /> : <Redirect to={home} />;
  } else if (sub === 'rules') {
    screen = (
      <Rules
        settings={view.settings}
        mode="online"
        shared={anySharedDevice(view.players)}
        readOnly={!isHost}
        onChange={(settings) => act({ type: 'setSettings', settings })}
        back={home}
      />
    );
  } else if (you === null) {
    // Looking on. A seat is asked for with the same form as at the door.
    if (sub === 'peg') screen = <MyCharacter back={`${home}/seat`} others={view.players} />;
    else if (sub === 'seat') screen = <JoinForm code={code} problem={problem()} watchFirst={false} onJoin={() => sitDown(() => sit(me.value))} onWatch={null} back={home} />;
    else if (sub !== null) screen = <Redirect to={home} />;
    else screen = <Lobby code={code} view={view} online={l.phase === 'on'} />;
  } else if (sub === 'seat') {
    screen = <Redirect to={home} />;
  } else if (sub === 'add' || sub === 'add/peg') {
    if (view.players.length >= MAX_PLAYERS && adding.reqId === null) {
      screen = <Redirect to={home} />;
    } else {
      const free = nextFreeShape(view.players);
      const draftShape = adding.shape !== null && !view.players.some((p) => p.shape === adding.shape) ? adding.shape : free;
      const draftArt = artProblem(adding.art, draftShape, view.players) === null ? adding.art : null;
      if (sub === 'add/peg') {
        screen = (
          <Character
            name={checkName(adding.name) ?? t('add.sub')}
            shape={draftShape}
            art={draftArt}
            lockedShapes={view.players.map((p) => p.shape)}
            problem={(art) => artProblem(art, draftShape, view.players)}
            onSave={(look) => {
              setAdding((old) => ({ ...old, shape: look.shape, art: look.art }));
              go(`${home}/add`);
            }}
            back={`${home}/add`}
            online={l.phase === 'on'}
          />
        );
      } else {
        const refused = adding.reqId !== null && l.refusal?.id === adding.reqId ? l.refusal.code : null;
        const aboutName = refused === 'name-taken' || refused === 'name-invalid';
        const addProblem = refused === null || (aboutName && adding.name !== adding.tried) ? null : doorText(refused);
        const draftSetup = setup.value;
        const presets: LocalPreset[] = [];
        for (let i = 0; i < draftSetup.names.length; i++) {
          const clean = checkName(draftSetup.names[i]);
          if (clean === null) continue;
          if (view.players.some((p) => sameName(p.name, clean))) continue;
          if (presets.some((p) => sameName(p.name, clean))) continue;
          const wantedShape = draftSetup.shapes[i]!;
          const shape = view.players.some((p) => p.shape === wantedShape) ? free : wantedShape;
          const wantedArt = draftSetup.arts[i] ?? null;
          const art = artProblem(wantedArt, shape, view.players) === null ? wantedArt : null;
          presets.push({ name: clean, shape, art });
        }
        screen = (
          <AddHereForm
            code={code}
            name={adding.name}
            shape={draftShape}
            art={draftArt}
            presets={presets}
            problem={addProblem}
            online={l.phase === 'on'}
            onName={(name) => setAdding((old) => ({ ...old, name }))}
            onAdd={() => {
              yoursCount.current = view.yours.length;
              const reqId = act({ type: 'addPlayer', name: adding.name, shape: draftShape, art: draftArt });
              setAdding((old) => ({ ...old, reqId, tried: old.name }));
            }}
            onQuickAdd={(preset) => {
              yoursCount.current = view.yours.length;
              const reqId = act({ type: 'addPlayer', name: preset.name, shape: preset.shape, art: preset.art });
              setAdding((old) => ({ ...old, reqId, tried: preset.name }));
            }}
            pegHref={`${home}/add/peg`}
            back={home}
          />
        );
      }
    }
  } else if (sub === 'peg' || sub?.startsWith('peg/')) {
    const seatId = sub === 'peg' ? you.id : sub.slice('peg/'.length);
    const target = view.yours.includes(seatId) ? (view.players.find((p) => p.id === seatId) ?? null) : null;
    if (target === null) {
      screen = <Redirect to={home} />;
    } else {
      const others = view.players.filter((p) => p.id !== target.id);
      const isPrimary = target.id === you.id;
      const save = (look: Look): void => {
        if (link.value.phase !== 'on') return;
        // One request says it all: a ready-made head is chosen by its shape, anything else is a drawing.
        if (look.art !== null) {
          if (look.art !== target.art) act({ type: 'setArt', art: look.art, as: target.id });
        } else if (look.shape !== target.shape) act({ type: 'pickShape', shape: look.shape, as: target.id });
        else if (target.art !== null) act({ type: 'setArt', art: null, as: target.id });
        if (isPrimary) setMe(look);
        go(home);
      };
      screen = (
        <Character
          name={target.name}
          shape={target.shape}
          art={target.art}
          lockedShapes={others.map((p) => p.shape)}
          problem={(art) => artProblem(art, target.shape, others)}
          onSave={save}
          onRemove={
            isPrimary
              ? undefined
              : () => {
                  if (link.value.phase !== 'on') return;
                  act({ type: 'leave', playerId: target.id });
                  go(home);
                }
          }
          back={home}
          online={l.phase === 'on'}
        />
      );
    }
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
