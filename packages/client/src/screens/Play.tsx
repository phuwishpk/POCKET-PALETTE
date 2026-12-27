import { MAX_PLAYERS, cellColor, cellLabel, gridOf } from '@pocket-palette/core';
import type { ErrorCode, Player, ServerFault, View } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Assist } from '../board/Assist';
import { Board } from '../board/Board';
import type { BoardPeg } from '../board/Board';
import { ASSIST_BELOW, moveAim, smallestCell } from '../board/geometry';
import type { Fit } from '../board/geometry';
import { facing, rememberOrient } from '../board/orient';
import { listOf, t } from '../i18n';
import { aimCopy, seatStates } from '../play/summary';
import { prefs } from '../prefs';
import { Btn, Chip, Ticks } from '../ui/controls';
import { useMedia, usePageVisible } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { lettersWide } from '../ui/text';
import { ViewSwitch } from '../ui/ViewSwitch';
import { GameMenu, MenuButton } from './GameMenu';
import type { HostActs } from './GameMenu';

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Screens this narrow or this short get the handheld's own controls: a D-pad and round A / B buttons. */
const HANDHELD = '(max-width: 719px), (max-height: 519px)';

const TICKS = 12;

const clock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Two ticks further apart than this: the page was not running in between (a locked screen, another app). */
const ASLEEP_MS = 2000;

function ClockFace({ left, total, tick = true }: { left: number; total: number; tick?: boolean }) {
  const prev = useRef<number>(left);
  useEffect(() => {
    const was = prev.current;
    prev.current = left;
    if (tick && left > 0 && left <= 5 && left < was) sfx(left <= 3 ? 'tickUrgent' : 'tick');
  }, [left, tick]);
  return (
    <div class="play__clock">
      <span class={`chip chip--solid${left <= 5 ? ' play__time--low' : ''}`} role="timer" aria-label={t('play.left', { n: left })}>
        {clock(left)}
      </span>
      <span class="play__ticks" aria-hidden="true">
        <Ticks total={TICKS} left={Math.ceil((left / total) * TICKS)} label="" />
      </span>
    </div>
  );
}

/**
 * Time left until `deadline` (a Date.now() value), for a wait that is timed somewhere else
 * (online, by the room). Give it the wait as `key`, so a new wait starts a new countdown.
 */
export function Countdown({ deadline, total, tick = true }: { deadline: number; total: number; tick?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tmr = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tmr);
  }, []);
  return <ClockFace left={Math.max(0, Math.ceil((deadline - now) / 1000))} total={total} tick={tick} />;
}

/**
 * A clock the page keeps itself, for one shared device. Give it the wait as `key`.
 * It only runs while the players can see the board: `held` (the menu is open, the page is in the
 * background) stops it, and so does a page that slept without being told, which shows as a gap
 * between two ticks. Whoever was up comes back to the whole time. `onTimeUp` fires once.
 */
function OwnClock({ total, held, onTimeUp }: { total: number; held: boolean; onTimeUp?: () => void }) {
  const whole = total * 1000;
  const [ms, setMs] = useState(whole);
  useEffect(() => {
    setMs(whole);
    if (held) return;
    let last = Date.now();
    const tick = setInterval(() => {
      const now = Date.now();
      const gone = now - last;
      last = now;
      setMs((left) => (gone > ASLEEP_MS ? whole : Math.max(0, left - gone)));
    }, 250);
    return () => clearInterval(tick);
  }, [held, whole]);

  const up = ms === 0;
  const fire = useRef(onTimeUp);
  fire.current = onTimeUp;
  useEffect(() => {
    if (up) fire.current?.();
  }, [up]);

  return <ClockFace left={Math.ceil(ms / 1000)} total={total} />;
}

/** What the room said no to, in the player's words. A press that came too late is the usual reason. */
const LATE: ReadonlySet<string> = new Set(['not-your-turn', 'bad-phase', 'already-placed', 'nothing-to-undo', 'stale', 'paused']);
const sorry = (code: string): string => t(code === 'own-cell' || code === 'cell-taken' ? `err.${code}` : LATE.has(code) ? 'err.late' : 'err.refused');

/**
 * Placing pegs. `seat` is the player this device is acting for right now: on one shared device
 * whoever's turn it is, online the player who owns the device (null for someone only watching).
 * Tapping a cell only aims; the peg goes in with a separate press.
 */
export function Play(p: {
  view: View;
  seat: string | null;
  onPlace: (cell: number) => ErrorCode | null;
  onUndo?: () => void;
  onNext?: () => void;
  /** Pass over whoever the game is waiting for (the SKIP entry of the menu). */
  onSkip?: () => void;
  onQuit: () => void;
  /** One shared device: this screen keeps the time itself, and says so when it has run out. */
  ownClock?: boolean;
  onTimeUp?: () => void;
  /** A clock kept somewhere else: when the current wait runs out, as a Date.now() time. */
  deadline?: number | null;
  /** Something the players should know about what just happened, shown where a refusal would be. */
  notice?: string | null;
  /** In a room: its code, shown where there is room for it. */
  room?: string;
  /** In a room: what the room has just said no to. It is shown where a refusal made on the spot is. */
  refusal?: ErrorCode | ServerFault | null;
  /** Placing together: take one's own peg back to place it again (the B button). */
  onMove?: () => void;
  /** In a room: what its host may do from the menu. */
  host?: HostActs;
  /** In a room: this device only looks on. */
  watching?: boolean;
  /** In a room: the line is down. Nothing pressed here would reach the room, so nothing can be pressed. */
  offline?: boolean;
}) {
  const { view } = p;
  const round = view.round;
  /** One wait of one seat: placing together, several seats of a device go through the same wait. */
  const waitKey = view.waiting ? `${view.waiting.key}/${p.seat ?? ''}` : null;

  // The aim and the last refusal belong to one wait. When the turn moves on they are simply
  // no longer current: nobody is led to the cell the player before them chose.
  const [aimed, setAimed] = useState<{ key: string | null; cell: number } | null>(null);
  const [refused, setRefused] = useState<{ key: string | null; code: ErrorCode } | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [menu, setMenu] = useState(false);
  const handheld = useMedia(HANDHELD);
  const visible = usePageVisible();

  // What the room said no to is news of the wait it was heard in. A refusal that was already
  // there when this screen came up is about something else, and is not shown at all.
  const [late, setLate] = useState<{ key: string | null; code: string } | null>(null);
  const refusal = p.refusal ?? null;
  const heardIn = useRef(waitKey);
  heardIn.current = waitKey;
  const old = useRef(true);
  useEffect(() => {
    const wasThere = old.current;
    old.current = false;
    if (refusal === null || wasThere) return setLate(null);
    setLate({ key: heardIn.current, code: refusal });
    sfx('error');
  }, [refusal]);

  const grid = gridOf(view.settings.cart);
  const palette = view.settings.palette;
  const players = new Map(view.players.map((player) => [player.id, player]));
  const me = p.seat === null ? null : (players.get(p.seat) ?? null);
  const owed = view.waiting?.kind === 'place' ? view.waiting.ids : [];
  const canPlace = me !== null && owed.includes(me.id);
  const aim = canPlace && aimed !== null && aimed.key === waitKey ? aimed.cell : null;
  const error = refused !== null && refused.key === waitKey ? refused.code : null;
  const orient = fit?.orient ?? 'land';

  const aimAt = (cell: number): void => {
    if (!canPlace) return;
    setAimed({ key: waitKey, cell });
    setRefused(null);
    setLate(null);
  };
  /** One step in a screen direction; the first step puts the aim in the middle of the board. */
  const move = (dx: number, dy: number): void => {
    if (!canPlace) return;
    setAimed((was) => ({ key: waitKey, cell: moveAim(grid, orient, was !== null && was.key === waitKey ? was.cell : null, dx, dy, facing(prefs.value.flat)) }));
    setRefused(null);
    setLate(null);
  };
  const letGo = (): void => {
    setAimed(null);
    setRefused(null);
    setLate(null);
  };
  const place = (): void => {
    if (aim === null || p.offline) return;
    const code = p.onPlace(aim);
    if (code !== null) {
      setRefused({ key: waitKey, code });
      sfx('error');
      return;
    }
    sfx('place');
    letGo();
  };

  const onKey = (e: KeyboardEvent): void => {
    if (menu || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const from = e.target instanceof Element ? e.target : null;
    if (from?.closest('input, textarea, select, dialog')) return;
    const step = ARROWS[e.key];
    if (step) {
      if (!canPlace) return;
      move(step[0], step[1]);
      e.preventDefault();
    } else if (e.key === 'Escape') {
      letGo();
    } else if (e.key === 'Enter') {
      // Enter on a button presses that button. On a cell of the board, or on nothing, it places the peg.
      if (from?.closest('button, a') && !from.closest('.cell')) return;
      e.preventDefault();
      // A key still down from before, on a button that has gone since say, places nothing.
      if (!e.repeat) place();
    }
  };
  // One listener for the life of the screen, set up before the first key can arrive; it always runs the newest handler.
  const keys = useRef(onKey);
  keys.current = onKey;
  useLayoutEffect(() => {
    const listen = (e: KeyboardEvent): void => keys.current(e);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, []);

  if (!round) return null;

  const caller = players.get(round.callerId) ?? null;
  const turn = round.turnId === null ? null : (players.get(round.turnId) ?? null);
  const callerAt = view.players.findIndex((player) => player.id === round.callerId);
  /** The guessers in the order they place: from the seat after the caller, round the table. */
  const guessers = [...view.players.slice(callerAt + 1), ...view.players.slice(0, Math.max(0, callerAt))];
  const allDone = round.placing !== null && guessers.every((player) => round.done.includes(player.id));

  const online = view.mode === 'online';
  const shared = view.yours.length > 1;
  /** The caller is at work, and nobody places. (On one shared device another screen is up meanwhile.) */
  const calling = view.phase === 'pick' || view.phase === 'clue1' || view.phase === 'clue2';
  const iCall = me !== null && me.id === round.callerId;
  const placed = me !== null && round.done.includes(me.id);
  /** In a room, a device the game is not waiting for has nothing to place from. */
  const idle = online && !canPlace && !allDone;
  const canMove = p.onMove !== undefined && placed && view.waiting?.kind === 'place';
  const owedNames = owed.flatMap((id) => players.get(id)?.name ?? []);
  /** Never leave the target on a shared screen where guessers sit beside the caller. */
  const target = !shared && iCall && !calling ? round.target : null;

  /** Whose peg stands beside the banner: the one at work, or the caller once everybody has placed. */
  const face = allDone || calling ? caller : (turn ?? me ?? caller);

  const pegs: BoardPeg[] = [];
  for (const peg of round.pegs) {
    const by = players.get(peg.playerId);
    if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
  }
  if (me && aim !== null) pegs.push({ key: 'aim', shape: me.shape, art: me.art, cell: aim, ghost: true, tag: me.name });

  const aimedCopy = aimCopy(view, me?.id ?? null, aim);
  const placeLabel = t(aimedCopy.button);
  const canUndo = round.done.length > 0;
  // On a board that leans, the far cells are the small ones: they decide.
  const assist = fit !== null && smallestCell(fit) < ASSIST_BELOW;
  const toClue2 = round.placing === 1 && view.settings.clues === 2;

  let hint = '';
  if (allDone) hint = toClue2 && caller ? t('play.sub.clue2', { name: caller.name }) : t('play.sub.reveal');
  else if (calling) hint = caller ? t(view.phase === 'pick' ? 'play.wait.pick' : 'play.wait.clue', { name: caller.name }) : '';
  else if (!canPlace) {
    if (placed && owedNames.length > 0) hint = t('play.placed.wait', { names: listOf(owedNames) });
    else if (turn) hint = turn.id !== p.seat ? t('play.wait', { name: turn.name }) : '';
    else if (owedNames.length > 0) hint = t('play.wait', { name: listOf(owedNames) });
  } else {
    const onAim = aim === null ? [] : round.pegs.filter((peg) => peg.cell === aim).flatMap((peg) => players.get(peg.playerId)?.name ?? []);
    const uniqueOnAim = [...new Set(onAim)];
    hint =
      aim !== null && uniqueOnAim.length > 0 && aimedCopy.hint !== 'err.own-cell' && aimedCopy.hint !== 'play.aim.taken'
        ? t('play.aim.who', { cell: cellLabel(grid, aim), names: listOf(uniqueOnAim) })
        : t(aimedCopy.hint);
  }

  /** A typed clue is shown; a clue that was only spoken is mentioned once, for the newest one. */
  const clues = round.clues.map((text, i) => ({ n: i + 1, text })).filter((clue) => clue.text !== '' || clue.n === round.clues.length);
  const seconds = view.waiting?.seconds ?? null;
  const deadline = p.deadline ?? null;

  const seats = seatStates(view);
  const stateOf = (player: Player): string => seats.find((seat) => seat.player.id === player.id)?.state ?? 'next';

  /** One device for several players: place, then pass it on. */
  const passOn = view.settings.place === 'together' ? 'play.sub.secret' : 'play.sub';
  /** In a room: what this device's own part is right now. */
  const part = p.watching
    ? 'play.sub.watch'
    : shared
      ? calling
        ? 'play.sub.soon'
        : canPlace
          ? passOn
          : view.yours.every((id) => id === round.callerId || round.done.includes(id))
            ? 'play.sub.placed'
            : 'play.sub.later'
      : me === null
        ? 'play.sub.watch'
        : iCall
          ? 'play.sub.caller'
          : calling
            ? 'play.sub.soon'
            : canPlace
              ? 'play.sub.you'
              : placed
                ? canMove
                  ? 'play.sub.move'
                  : 'play.sub.placed'
                : 'play.sub.later';
  const heard = error === null && late !== null && late.key === waitKey ? late.code : null;

  return (
    <main class={`screen screen--full play${online ? ' play--table' : ''}`}>
      <header class="play__top">
        <h1 class="play__brand">POCKET PALETTE</h1>
        <div class="chips play__chips">
          {view.mode === 'local' && (
            <span class="play__extra">
              <Chip kind="solid">PASS &amp; PLAY</Chip>
            </span>
          )}
          {p.watching && <Chip kind="solid">WATCHING</Chip>}
          {p.room !== undefined && (
            <span class="play__extra">
              <Chip kind="solid">ROOM {p.room}</Chip>
            </span>
          )}
          <Chip>ROUND {round.n}</Chip>
          <span class="play__extra">
            <Chip>GOAL {view.settings.goal}</Chip>
          </span>
          <span class="play__extra">
            <Chip kind="moss" thai>
              {t(`stack.${view.settings.stack}`)}
            </Chip>
          </span>
        </div>
        <ViewSwitch />
        <MenuButton onOpen={() => setMenu(true)} />
      </header>

      <section class="play__turn">
        {face && (
          <span class="peg-tile peg-tile--lg play__face">
            <PegSprite shape={face.shape} art={face.art} u={2.5} />
          </span>
        )}
        <div class="play__who">
          <div class={`play__lead${turn && !calling && !allDone ? ' play__lead--turn' : ''}`} aria-live="polite" data-testid="turn">
            {allDone ? (
              t('play.done')
            ) : calling ? (
              caller && (
                <>
                  <b class="play__name" style={`--len:${Math.max(4, lettersWide(caller.name))}`}>
                    {caller.name}
                  </b>{' '}
                  {view.phase === 'pick' ? t('play.picking') : t('play.clueing', { n: view.phase === 'clue2' ? 2 : 1 })}
                </>
              )
            ) : turn ? (
              <>
                {t('play.turn')}{' '}
                <b class="play__name" style={`--len:${Math.max(4, lettersWide(turn.name))}`}>
                  {turn.name}
                </b>
              </>
            ) : (
              t('play.together', { n: round.placing ?? 1 })
            )}
          </div>
          <span class="play__sub">{allDone ? hint : t(online ? part : passOn)}</span>
        </div>

        {seconds !== null &&
          !allDone &&
          (p.ownClock ? (
            <OwnClock key={waitKey} total={seconds} held={menu || !visible} onTimeUp={p.onTimeUp} />
          ) : (
            deadline !== null && <Countdown key={waitKey} deadline={deadline} total={seconds} />
          ))}

        <div
          class={`order${guessers.length > 7 ? ' order--many' : ''}`}
          role="img"
          aria-label={`${t('play.order')}: ${guessers.map((player) => `${player.name} ${t(`play.order.${stateOf(player)}`)}`).join(', ')}`}
        >
          {guessers.map((player) => (
            <span class={`order__tile order__tile--${stateOf(player)}`}>
              <PegSprite shape={player.shape} art={player.art} u={2} />
            </span>
          ))}
        </div>
      </section>

      {/* The clue is what everybody plays to: it has a band of its own, in large letters in the middle. */}
      <section class="play__clues">
        {clues.length === 0 ? (
          // No clue yet: the band keeps its place, so the board does not jump when the clue comes.
          <span class="clue clue--now clue--none" aria-hidden="true">
            <span class="clue__text">· · ·</span>
          </span>
        ) : (
          clues.map((clue) => {
            const words = clue.text || t('play.spoken');
            return (
              <span class={`clue${clue.n === round.clues.length ? ' clue--now' : ''}`} style={`--len:${Math.max(4, lettersWide(words))}`}>
                <span class="clue__n">
                  <span class="clue__word">CLUE </span>
                  {clue.n}
                </span>
                <span class="clue__text" data-testid={`clue-${clue.n}`}>
                  {words}
                </span>
              </span>
            );
          })
        )}
      </section>

      <Board
        grid={grid}
        palette={palette}
        pegs={pegs}
        aim={aim}
        canAim={canPlace}
        onAim={aimAt}
        flat={prefs.value.flat}
        rings={target}
        track={{ goal: view.settings.goal, pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score })) }}
        trackLabel={t('board.track', { goal: view.settings.goal })}
        onFit={(next) => {
          setFit(next);
          rememberOrient(next.orient);
        }}
      />

      <footer class={`play__bar${handheld ? ' play__bar--pads' : ''}${allDone ? ' play__bar--done' : ''}${idle ? ' play__bar--idle' : ''}`}>
        {error !== null ? (
          <p class="play__toast" role="alert">
            {t(error === 'own-cell' || error === 'cell-taken' ? `err.${error}` : 'err.other')}
          </p>
        ) : heard !== null ? (
          <p class="play__toast" role="alert">
            {sorry(heard)}
          </p>
        ) : (
          p.notice && (
            <p class="play__toast" role="status">
              {p.notice}
            </p>
          )
        )}

        {allDone ? (
          <p class="play__hint play__hint--done">{hint}</p>
        ) : idle ? (
          target !== null && (
            <>
              <span class="play__swatch" style={`background:${cellColor(grid, target, palette)}`} />
              <span class="play__cell play__cell--target">
                <span class="play__tag">TARGET</span>
                <span data-testid="target">{cellLabel(grid, target)}</span>
              </span>
            </>
          )
        ) : assist ? (
          <Assist grid={grid} palette={palette} orient={orient} flat={prefs.value.flat} aim={aim} onMove={move} />
        ) : (
          <>
            <span class={`play__swatch${aim === null ? ' play__swatch--none' : ''}`} style={aim === null ? undefined : `background:${cellColor(grid, aim, palette)}`} />
            <output class="play__cell">{aim === null ? '--' : cellLabel(grid, aim)}</output>
          </>
        )}
        {/* Beside the D-pad the hint is shown only where the bar is wide enough for both (see the stylesheet). */}
        {!allDone && (idle || !assist || !handheld) && <p class={`play__hint${assist && !idle ? ' play__hint--beside' : ''}`}>{hint}</p>}

        {idle ? (
          canMove &&
          (handheld ? (
            <div class="pads">
              <span class="pad pad--b">
                <button type="button" class="pad__btn" aria-label={`B ${t('play.move')}`} disabled={p.offline} onClick={p.onMove}>
                  B
                </button>
                <span aria-hidden="true">{t('play.move')}</span>
              </span>
            </div>
          ) : (
            <div class="play__acts">
              <Btn thai label={`B ${t('play.move')}`} disabled={p.offline} onClick={p.onMove}>
                <span class="key key--round">B</span>
                {t('play.move')}
              </Btn>
            </div>
          ))
        ) : allDone ? (
          <div class="play__acts">
            {p.onUndo && (
              <Btn thai label={`B ${t('play.undo')}`} disabled={!canUndo} onClick={p.onUndo}>
                <span class="key key--round">B</span>
                {t('play.undo')}
              </Btn>
            )}
            {p.onNext && (
              <Btn kind="solid" raised thai class="play__go" onClick={p.onNext}>
                {t('play.next')}
              </Btn>
            )}
          </div>
        ) : handheld ? (
          <div class="pads">
            {p.onUndo && (
              <span class="pad pad--b">
                <button type="button" class="pad__btn" aria-label={`B ${t('play.undo')}`} disabled={!canUndo} onClick={p.onUndo}>
                  B
                </button>
                <span aria-hidden="true">{t('play.undo')}</span>
              </span>
            )}
            <span class="pad pad--a">
              <button type="button" class="pad__btn" data-quiet aria-label={`A ${placeLabel}`} disabled={aim === null || p.offline} onClick={place}>
                A
              </button>
              <span aria-hidden="true">{placeLabel}</span>
            </span>
          </div>
        ) : (
          <div class="play__acts">
            {p.onUndo && (
              <Btn thai label={`B ${t('play.undo')}`} disabled={!canUndo} onClick={p.onUndo}>
                <span class="key key--round">B</span>
                {t('play.undo')}
              </Btn>
            )}
            <Btn kind="solid" raised thai quiet class="play__go" label={`A ${placeLabel}`} disabled={aim === null || p.offline} onClick={place}>
              <span class="key key--round">A</span>
              {placeLabel}
            </Btn>
          </div>
        )}
      </footer>

      {online && (
        <aside class="play__side">
          <h2 class="play__sidehead">
            PLAYERS
            <span>
              {view.players.length} / {MAX_PLAYERS}
            </span>
          </h2>
          <ol class={`tseats${seats.length > 6 ? ' tseats--many' : ''}`} role="list" aria-label={t('play.players')}>
            {seats.map(({ player, state }) => (
              <li class={`tseat tseat--${state}${player.id === p.seat ? ' tseat--me' : ''}${player.connected ? '' : ' tseat--off'}`} key={player.id}>
                <span class="peg-tile">
                  <PegSprite shape={player.shape} art={player.art} u={2} />
                </span>
                <span class="tseat__text">
                  <span class="tseat__name" style={`--len:${Math.max(4, lettersWide(player.name))}`}>
                    {player.name}
                  </span>
                  <span class="tseat__state">
                    <span class="thai">{t(state === 'caller' ? 'reveal.caller' : `play.order.${state}`)}</span>
                    {!player.connected && ' · OFFLINE'}
                  </span>
                </span>
                <span class="tseat__score">{player.score}</span>
              </li>
            ))}
          </ol>
        </aside>
      )}

      {menu && (
        <GameMenu view={view} seat={p.seat} onSkip={p.onSkip} host={p.host} watching={p.watching === true} offline={p.offline === true} onQuit={p.onQuit} onClose={() => setMenu(false)} />
      )}
    </main>
  );
}
