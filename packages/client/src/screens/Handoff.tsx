import { cellColor, cellLabel, checkClue, gridOf } from '@pocket-palette/core';
import type { ErrorCode, ServerFault, View } from '@pocket-palette/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../board/Board';
import type { BoardPeg } from '../board/Board';
import { lastOrient, turn, turnNow } from '../board/orient';
import { t } from '../i18n';
import { prefs } from '../prefs';
import { Btn, Chip, Segmented } from '../ui/controls';
import { useMedia } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { GameMenu, MenuButton } from './GameMenu';
import type { HostActs } from './GameMenu';
import { Countdown } from './Play';

/** A press in a room that got no answer may be made again after this long. */
const ANSWER_MS = 3_000;

/**
 * One shared device: hand it to the caller, who alone may look.
 * `pick`: hold to see three colours, let go, choose one by its number, and optionally type the first clue.
 * `clue1` / `clue2`: hold to see the target again, and optionally type the clue.
 * For the second clue the whole board is there too, with the first pegs on it: where they stand is no secret
 * (the table watched them go in), and while the button is held the target is marked among them.
 *
 * `secret` is the game as the caller sees it. It is only read while the hold button is down:
 * with the button up, neither a colour nor a cell label of the target is anywhere on the page.
 */
export function Handoff(p: {
  view: View;
  secret: View;
  step: 'pick' | 'clue1' | 'clue2';
  onPick: (index: number) => ErrorCode | null;
  onClue: (text: string) => ErrorCode | null;
  /** In an online room: room code, server clock deadline, refusal, connection state, and menu actions. */
  room?: string;
  deadline?: number | null;
  refusal?: ErrorCode | ServerFault | null;
  offline?: boolean;
  host?: HostActs;
  onLeave?: () => void;
}) {
  const [peek, setPeek] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const [menu, setMenu] = useState(false);
  const narrow = useMedia('(max-width: 599px)');
  const [viewMode, setViewMode] = useState<'3d' | '2d' | null>(null);
  const flat = viewMode === null ? prefs.value.flat || narrow : viewMode === '2d';
  const inRoom = p.room !== undefined;

  const old = useRef(true);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    const wasThere = old.current;
    old.current = false;
    setRefused(p.refusal != null && !wasThere);
    if (p.refusal != null) setSent(false);
  }, [p.refusal]);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  // How the caller turned the board to look at the target is a hint to where it is: the next player gets it as it was before.
  useEffect(() => {
    const before = turn.peek();
    return () => turnNow(before);
  }, []);

  // Switching to another app with a finger still down must not leave the colours showing.
  useEffect(() => {
    const cover = (): void => setPeek(false);
    addEventListener('blur', cover);
    document.addEventListener('visibilitychange', cover);
    return () => {
      removeEventListener('blur', cover);
      document.removeEventListener('visibilitychange', cover);
    };
  }, []);

  const round = p.view.round;
  const caller = round ? p.view.players.find((player) => player.id === round.callerId) : undefined;
  if (!round || !caller) return null;

  const grid = gridOf(p.view.settings.cart);
  const palette = p.view.settings.palette;
  const picking = p.step === 'pick';
  const n = p.step === 'clue2' ? 2 : 1;
  /** In an online room picking confirms the target first; the typed clue is required on the clue step. */
  const askClue = !inRoom || !picking;
  const clueOk = !askClue || checkClue(text, n, inRoom) !== null;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const tooManyWords = words > n;
  const showClueError = askClue && !clueOk && (!inRoom || words > 0);
  const ready = clueOk && (!picking || pick !== null);
  const seconds = p.view.waiting?.seconds ?? null;

  const target = p.secret.round?.target ?? null;
  const hidden: number[] = picking ? (p.secret.round?.options ?? []) : target === null ? [] : [target];
  const slots = picking ? [0, 1, 2] : [0];

  /** Show the whole board on pick, clue 1, and clue 2 (candidate/target markers only appear while `peek` is held). */
  const map = true;
  const players = new Map(p.view.players.map((player) => [player.id, player]));
  const pegs: BoardPeg[] = [];
  if (picking) {
    if (peek) {
      hidden.forEach((cell, i) => {
        pegs.push({ key: `opt-${i}`, shape: 'orb', art: null, cell, ghost: pick !== null && pick !== i, tag: String(i + 1) });
      });
    }
  } else {
    for (const peg of round.pegs) {
      const by = players.get(peg.playerId);
      if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
    }
  }
  const boardRings = !peek ? null : picking ? (pick !== null ? (hidden[pick] ?? null) : null) : target;

  const cover = (): void => setPeek(false);
  const go = (): void => {
    if (!ready || (inRoom && (sent || p.offline))) return;
    if (inRoom) {
      setSent(true);
      if (picking) p.onPick(pick!);
      else p.onClue(text);
      return;
    }
    if (picking && p.onPick(pick!) !== null) return;
    p.onClue(text);
  };

  return (
    <main class="screen">
      <form
        class={`page hand${map ? ' hand--map' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <header class="chips">
          {p.view.mode === 'local' && <Chip kind="solid">PASS &amp; PLAY</Chip>}
          {p.room !== undefined && <Chip kind="solid">ROOM {p.room}</Chip>}
          <Chip>ROUND {round.n}</Chip>
          <span class="hand__rule">
            <Chip kind="moss" thai>
              {t(`stack.${p.view.settings.stack}`)}
            </Chip>
          </span>
          {p.onLeave && <MenuButton onOpen={() => setMenu(true)} />}
        </header>

        <div class="hand__who">
          <div class="hand__id">
            <PegSprite shape={caller.shape} art={caller.art} u={7} />
            <div class="hand__id-text">
              <span class="hand__to">{t('hand.to')}</span>
              <h1 class="hand__name" style={`--len:${Math.max(4, [...caller.name].length)}`}>
                {caller.name}
              </h1>
            </div>
          </div>
          <p class="hand__lead">{picking ? t('hand.pick.lead') : t('hand.clue.lead', { n })}</p>
          {p.step === 'clue2' && round.clues[0] ? <p class="note">{t('hand.clue1.was', { clue: round.clues[0] })}</p> : null}
          {inRoom && seconds !== null && p.deadline != null && <Countdown key={p.view.waiting?.key} deadline={p.deadline} total={seconds} />}
        </div>

        {map && (
          <section class="card hand__mapcard">
            <div class="hand__cardhead">
              <h2 class="card__title">{t('hand.target.map')}</h2>
              <Segmented
                label={t('view.label')}
                value={flat ? '2d' : '3d'}
                options={[
                  { value: '3d', text: '3D' },
                  { value: '2d', text: '2D' },
                ]}
                onPick={setViewMode}
              />
            </div>
            <div class="hand__board">
              <Board grid={grid} palette={palette} pegs={pegs} aim={boardRings} canAim={false} onAim={() => {}} flat={flat} rings={boardRings} track={null} prefer={lastOrient()} inPage />
            </div>
          </section>
        )}

        <div class="hand__do">
          <section class="card card--raised">
            <h2 class="card__title">{picking ? t('hand.options') : t('hand.target')}</h2>
            <div class="hand__peek">
              <div class={`slots${picking ? '' : ' slots--one'}`}>
                {slots.map((i) => {
                  const cell = peek ? hidden[i] : undefined;
                  return (
                    <div class={`slot${picking && pick === i ? ' slot--picked' : ''}`} style={cell === undefined ? undefined : `background:${cellColor(grid, cell, palette)}`}>
                      {picking && (
                        <span class="slot__n" aria-hidden="true">
                          {i + 1}
                        </span>
                      )}
                      <span class={`slot__label${cell === undefined ? '' : ' slot__label--open'}`} data-testid={picking ? `option-${i + 1}` : 'target'}>
                        {cell === undefined ? '?' : cellLabel(grid, cell)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                class={`hold${peek ? ' hold--on' : ''}`}
                data-quiet
                onPointerDown={(e) => {
                  if (e.button === 0) setPeek(true);
                }}
                onPointerUp={cover}
                onPointerLeave={cover}
                onPointerCancel={cover}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    setPeek(true);
                    e.preventDefault();
                  }
                }}
                onKeyUp={cover}
                onBlur={cover}
                onContextMenu={(e) => e.preventDefault()}
              >
                {peek ? t('hand.release') : t('hand.hold')}
              </button>
            </div>
          </section>

          {picking && (
            <div class="hand__pick">
              <span class="note" id="hand-pick">
                {t('hand.pick')}
              </span>
              <div class="seg seg--fill seg--big" role="group" aria-labelledby="hand-pick">
                {slots.map((i) => (
                  <button type="button" class="seg__btn" aria-label={t('hand.pick.n', { n: i + 1 })} aria-pressed={pick === i ? 'true' : 'false'} onClick={() => setPick(i)}>
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>
          )}

          {askClue && (
            <>
              <label class="field">
                <span class="field__label">{t(inRoom ? `desk.clue.${n}` : `hand.clue.${n}`)}</span>
                <input
                  class="field__input"
                  type="text"
                  value={text}
                  aria-invalid={showClueError ? 'true' : undefined}
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck={false}
                  enterkeyhint={inRoom ? 'send' : 'done'}
                  onInput={(e) => setText(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (!inRoom && e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </label>
              {showClueError ? (
                <p class="note note--alert" role="status">
                  {tooManyWords ? t(`hand.clue.bad.${n}`) : t('hand.clue.long')}
                </p>
              ) : (
                inRoom && <p class="note">{t('desk.rule')}</p>
              )}
            </>
          )}

          <div class="page__end page__end--fill">
            {refused && (
              <p class="note note--alert" role="alert">
                {t('desk.refused')}
              </p>
            )}
            {inRoom ? (
              <button type="submit" class="btn btn--solid btn--big btn--raised btn--thai" disabled={!ready || sent || p.offline}>
                {picking ? (pick === null ? t('hand.ready.pick') : t('desk.pick.go')) : t('desk.send')}
              </button>
            ) : (
              <>
                <Btn kind="solid" big raised thai disabled={!ready} onClick={go}>
                  {picking ? (pick === null ? t('hand.ready.pick') : t('hand.ready')) : t('hand.go', { n })}
                </Btn>
                <p class="note hand__say">{t(`hand.say.${n}`)}</p>
              </>
            )}
          </div>
        </div>
      </form>
      {menu && p.onLeave && <GameMenu view={p.view} seat={round.callerId} host={p.host} watching={false} offline={p.offline === true} onQuit={p.onLeave} onClose={() => setMenu(false)} />}
    </main>
  );
}
