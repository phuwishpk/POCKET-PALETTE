import { cellColor, cellLabel, gridOf } from '@pocket-palette/core';
import type { ErrorCode, Player, View } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Assist } from '../board/Assist';
import { Board } from '../board/Board';
import type { BoardPeg } from '../board/Board';
import { ASSIST_BELOW, moveAim } from '../board/geometry';
import type { Fit } from '../board/geometry';
import { rememberOrient } from '../board/orient';
import { t } from '../i18n';
import { standings } from '../play/summary';
import { prefs, setPref } from '../prefs';
import { Btn, Chip, Ticks } from '../ui/controls';
import { useMedia, usePageVisible } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { ViewSwitch } from '../ui/ViewSwitch';

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Screens this narrow or this short get the handheld's own controls: a D-pad and round A / B buttons. */
const HANDHELD = '(max-width: 719px), (max-height: 519px)';

const TICKS = 12;

const clock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Two ticks further apart than this: the page was not running in between (a locked screen, another app). */
const ASLEEP_MS = 2000;

function ClockFace({ left, total }: { left: number; total: number }) {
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
function Countdown({ deadline, total }: { deadline: number; total: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  return <ClockFace left={Math.max(0, Math.ceil((deadline - now) / 1000))} total={total} />;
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

/** The game menu: the scores so far, pass over whoever the game waits for, sound, leave. */
function GameMenu(p: { view: View; waitingFor: Player | null; onSkip?: () => void; onQuit: () => void; onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (sheet.current && !sheet.current.open) sheet.current.showModal();
  }, []);
  const close = (): void => sheet.current?.close();
  const sound = prefs.value.sound;

  return (
    <dialog
      class="sheet"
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
        <ol class="roster" role="list" aria-label={t('gmenu.scores')}>
          {standings(p.view.players).map(({ player, place }) => (
            <li class="roster__row">
              <span class="roster__place">{place}</span>
              <span class="peg-tile">
                <PegSprite shape={player.shape} art={player.art} u={2} />
              </span>
              <span class="roster__name">{player.name}</span>
              <span class="roster__score">{player.score}</span>
            </li>
          ))}
        </ol>
        {p.onSkip && (
          <Btn
            disabled={p.waitingFor === null}
            onClick={() => {
              p.onSkip?.();
              close();
            }}
          >
            SKIP
            <span class="btn__note">{p.waitingFor ? t('gmenu.skip', { name: p.waitingFor.name }) : t('gmenu.skip.none')}</span>
          </Btn>
        )}
        <button type="button" class="toggle" aria-pressed={sound ? 'true' : 'false'} onClick={() => setPref({ sound: !sound })}>
          SOUND {sound ? 'ON' : 'OFF'}
        </button>
        <Btn onClick={p.onQuit}>
          QUIT
          <span class="btn__note">{t('gmenu.quit')}</span>
        </Btn>
        <button type="button" class="btn btn--solid" autofocus onClick={close}>
          BACK
          <span class="btn__note">{t('gmenu.back')}</span>
        </button>
      </div>
    </dialog>
  );
}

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
}) {
  const { view } = p;
  const round = view.round;
  const waitKey = view.waiting?.key ?? null;

  // The aim and the last refusal belong to one wait. When the turn moves on they are simply
  // no longer current: nobody is led to the cell the player before them chose.
  const [aimed, setAimed] = useState<{ key: string | null; cell: number } | null>(null);
  const [refused, setRefused] = useState<{ key: string | null; code: ErrorCode } | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [menu, setMenu] = useState(false);
  const handheld = useMedia(HANDHELD);
  const visible = usePageVisible();

  const grid = gridOf(view.settings.cart);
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
  };
  /** One step in a screen direction; the first step puts the aim in the middle of the board. */
  const move = (dx: number, dy: number): void => {
    if (!canPlace) return;
    setAimed((old) => ({ key: waitKey, cell: moveAim(grid, orient, old !== null && old.key === waitKey ? old.cell : null, dx, dy) }));
    setRefused(null);
  };
  const letGo = (): void => {
    setAimed(null);
    setRefused(null);
  };
  const place = (): void => {
    if (aim === null) return;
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
      place();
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
  /** Whose peg stands beside the banner: the one placing, or the caller once everybody has. */
  const face = allDone ? caller : (turn ?? me ?? caller);

  const pegs: BoardPeg[] = [];
  for (const peg of round.pegs) {
    const by = players.get(peg.playerId);
    if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
  }
  if (me && aim !== null) pegs.push({ key: 'aim', shape: me.shape, art: me.art, cell: aim, ghost: true, tag: me.name });

  const forbid = view.settings.stack === 'forbid';
  const shared = aim !== null && round.pegs.some((peg) => peg.cell === aim);
  const placeLabel = shared && !forbid ? t('play.place.stack') : t('play.place');
  const canUndo = round.done.length > 0;
  const assist = fit !== null && fit.cell < ASSIST_BELOW;
  const toClue2 = round.placing === 1 && view.settings.clues === 2;

  let hint = '';
  if (allDone) hint = toClue2 && caller ? t('play.sub.clue2', { name: caller.name }) : t('play.sub.reveal');
  else if (!canPlace) hint = turn && turn.id !== p.seat ? t('play.wait', { name: turn.name }) : '';
  else if (aim === null) hint = t('play.aim.none');
  else if (shared) hint = t(forbid ? 'play.aim.taken' : 'play.aim.shared');
  else hint = t(forbid ? 'play.aim.one' : 'play.aim.free');

  /** A typed clue is shown; a clue that was only spoken is mentioned once, for the newest one. */
  const clues = round.clues.map((text, i) => ({ n: i + 1, text })).filter((clue) => clue.text !== '' || clue.n === round.clues.length);
  const seconds = view.waiting?.seconds ?? null;
  const deadline = p.deadline ?? null;

  const stateOf = (player: Player): 'done' | 'now' | 'next' => (round.done.includes(player.id) ? 'done' : player.id === round.turnId ? 'now' : 'next');

  return (
    <main class="screen screen--full play">
      <header class="play__top">
        <h1 class="play__brand">POCKET PALETTE</h1>
        <div class="chips play__chips">
          {view.mode === 'local' && (
            <span class="play__extra">
              <Chip kind="solid">PASS &amp; PLAY</Chip>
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
        <button type="button" class="burger" aria-label={t('play.menu')} aria-haspopup="dialog" onClick={() => setMenu(true)}>
          <span />
          <span />
          <span />
        </button>
      </header>

      <section class="play__turn">
        {face && (
          <span class="peg-tile peg-tile--lg play__face">
            <PegSprite shape={face.shape} art={face.art} u={2.5} />
          </span>
        )}
        <div class="play__who">
          <div class="play__lead" aria-live="polite" data-testid="turn">
            {allDone ? (
              t('play.done')
            ) : turn ? (
              <>
                {t('play.turn')} <b class="play__name">{turn.name}</b>
              </>
            ) : (
              t('play.together', { n: round.placing ?? 1 })
            )}
          </div>
          <span class="play__sub">{allDone ? hint : t('play.sub')}</span>
        </div>

        <div class="play__clues">
          {clues.map((clue) => (
            <span class={`clue${clue.n === round.clues.length ? ' clue--now' : ''}`}>
              <span class="clue__n">
                <span class="clue__word">CLUE </span>
                {clue.n}
              </span>
              <span class="clue__text" data-testid={`clue-${clue.n}`}>
                {clue.text || t('play.spoken')}
              </span>
            </span>
          ))}
        </div>

        {seconds !== null &&
          !allDone &&
          (p.ownClock ? (
            <OwnClock key={waitKey} total={seconds} held={menu || !visible} onTimeUp={p.onTimeUp} />
          ) : (
            deadline !== null && <Countdown key={waitKey} deadline={deadline} total={seconds} />
          ))}

        <div
          class="order"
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

      <Board
        grid={grid}
        pegs={pegs}
        aim={aim}
        canAim={canPlace}
        onAim={aimAt}
        flat={prefs.value.flat}
        rings={null}
        track={{ goal: view.settings.goal, pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score })) }}
        trackLabel={t('board.track', { goal: view.settings.goal })}
        onFit={(next) => {
          setFit(next);
          rememberOrient(next.orient);
        }}
      />

      <footer class={`play__bar${handheld ? ' play__bar--pads' : ''}${allDone ? ' play__bar--done' : ''}`}>
        {error !== null ? (
          <p class="play__toast" role="alert">
            {t(error === 'own-cell' || error === 'cell-taken' ? `err.${error}` : 'err.other')}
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
        ) : assist ? (
          <Assist grid={grid} orient={orient} aim={aim} onMove={move} />
        ) : (
          <>
            <span class={`play__swatch${aim === null ? ' play__swatch--none' : ''}`} style={aim === null ? undefined : `background:${cellColor(grid, aim)}`} />
            <output class="play__cell">{aim === null ? '--' : cellLabel(grid, aim)}</output>
          </>
        )}
        {!allDone && !assist && <p class="play__hint">{hint}</p>}

        {allDone ? (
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
              <button type="button" class="pad__btn" data-quiet aria-label={`A ${placeLabel}`} disabled={aim === null} onClick={place}>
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
            <Btn kind="solid" raised thai quiet class="play__go" label={`A ${placeLabel}`} disabled={aim === null} onClick={place}>
              <span class="key key--round">A</span>
              {placeLabel}
            </Btn>
          </div>
        )}
      </footer>

      {menu && (
        <GameMenu view={view} waitingFor={view.waiting ? (players.get(view.waiting.ids[0] ?? '') ?? null) : null} onSkip={p.onSkip} onQuit={p.onQuit} onClose={() => setMenu(false)} />
      )}
    </main>
  );
}
