import { cellColor, cellLabel, checkClue, gridOf } from '@pocket-palette/core';
import type { ErrorCode, ServerFault, View } from '@pocket-palette/core';
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../board/Board';
import type { BoardPeg } from '../board/Board';
import { lastOrient } from '../board/orient';
import { t } from '../i18n';
import { prefs } from '../prefs';
import { Btn, Chip, Segmented } from '../ui/controls';
import { useMedia } from '../ui/hooks';
import { GameMenu, MenuButton } from './GameMenu';
import type { HostActs } from './GameMenu';
import { Countdown } from './Play';

/** A press that got no answer may be made again after this long: the line may have been down. */
const ANSWER_MS = 3_000;

/**
 * The caller's own screen in a room. Nobody else sees it, so nothing on it is covered.
 * `pick`: the three colours to choose the target from. `clue1`: the target in a close-up of the board.
 * `clue2`: the target on the whole board, with every first peg wherever it landed. Under both, the field
 * the clue is typed in: in a room the typed clue is the clue.
 * Give it the step as `key`, so each step starts with an empty field.
 * The way out (`onLeave`) is in the game menu, as on the board's screen.
 */
export function CallerDesk(p: {
  view: View;
  deadline: number | null;
  onPick: (index: number) => void;
  onClue: (text: string) => void;
  refusal: ErrorCode | ServerFault | null;
  onLeave: () => void;
  /** The room's code, for the top of the screen. */
  room?: string;
  /** The line is down. Nothing pressed here would reach the room, so nothing can be pressed. */
  offline?: boolean;
  /** What the host of the room may do from the menu, when the caller is the host. */
  host?: HostActs;
}): JSX.Element | null {
  const [pick, setPick] = useState<number | null>(null);
  const [text, setText] = useState('');
  /** Sent, and not answered yet: the same thing is not sent twice. */
  const [sent, setSent] = useState(false);
  const [menu, setMenu] = useState(false);
  const narrow = useMedia('(max-width: 599px)');
  const [viewMode, setViewMode] = useState<'3d' | '2d' | null>(null);
  const flat = viewMode === null ? prefs.value.flat || narrow : viewMode === '2d';

  // A refusal that was already there when this step began is about something else.
  const old = useRef(true);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    const wasThere = old.current;
    old.current = false;
    setRefused(p.refusal !== null && !wasThere);
    if (p.refusal !== null) setSent(false);
  }, [p.refusal]);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  const { view } = p;
  const round = view.round;
  if (!round) return null;

  const grid = gridOf(view.settings.cart);
  const palette = view.settings.palette;
  const picking = view.phase === 'pick';
  const n = view.phase === 'clue2' ? 2 : 1;
  const options = round.options ?? [];
  const target = round.target;
  const seconds = view.waiting?.seconds ?? null;

  const clueOk = checkClue(text, n, true) !== null;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wrong = clueOk || words === 0 ? null : words > n ? t(`hand.clue.bad.${n}`) : t('hand.clue.long');

  const confirm = (): void => {
    if (pick === null || sent || p.offline) return;
    setSent(true);
    p.onPick(pick);
  };
  const send = (): void => {
    if (!clueOk || sent || p.offline) return;
    setSent(true);
    p.onClue(text);
  };

  const players = new Map(view.players.map((player) => [player.id, player]));
  const pegs: BoardPeg[] = [];
  if (picking) {
    options.forEach((cell, i) => {
      pegs.push({ key: `opt-${i}`, shape: 'orb', art: null, cell, ghost: pick !== null && pick !== i, tag: String(i + 1) });
    });
  } else {
    for (const peg of round.pegs) {
      const by = players.get(peg.playerId);
      if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
    }
  }

  const end = (
    <>
      {refused && (
        <p class="note note--alert" role="alert">
          {t('desk.refused')}
        </p>
      )}
    </>
  );
  const head = (
    <div class="desk__head">
      <div class="desk__name">
        <h1 class="desk__title">CALLER</h1>
        <span class="head__sub">{t('desk.sub', { n: round.n })}</span>
      </div>
      <Segmented
        label={t('view.label')}
        value={flat ? '2d' : '3d'}
        options={[
          { value: '3d', text: '3D' },
          { value: '2d', text: '2D' },
        ]}
        onPick={setViewMode}
      />
      {seconds !== null && p.deadline !== null && <Countdown key={view.waiting?.key} deadline={p.deadline} total={seconds} />}
    </div>
  );

  return (
    <main class="screen">
      <form
        class={`page desk desk--${picking ? 'pick' : 'clue'} desk--map`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!picking) send();
        }}
      >
        <header class="chips">
          {p.room !== undefined && <Chip kind="solid">ROOM {p.room}</Chip>}
          <Chip>ROUND {round.n}</Chip>
          <span class="hand__rule">
            <Chip kind="moss" thai>
              {t(`stack.${view.settings.stack}`)}
            </Chip>
          </span>
          <MenuButton onOpen={() => setMenu(true)} />
        </header>

        {picking ? (
          <>
            <div class="desk__show">
              {head}
              <p class="desk__lead">{t('desk.pick')}</p>
              {options.length > 0 && (
                <div class="desk__board">
                  <Board
                    grid={grid}
                    palette={palette}
                    pegs={pegs}
                    aim={pick !== null ? (options[pick] ?? null) : null}
                    canAim={false}
                    onAim={() => {}}
                    flat={flat}
                    rings={pick !== null ? (options[pick] ?? null) : null}
                    track={null}
                    prefer={lastOrient()} inPage
                  />
                </div>
              )}
            </div>
            <div class="desk__do">
              <div class="options" role="group" aria-label={t('hand.options')}>
                {options.map((cell, i) => {
                  const label = cellLabel(grid, cell);
                  return (
                    <button
                      type="button"
                      class="option"
                      key={cell}
                      aria-label={t('desk.pick.n', { n: i + 1, label })}
                      aria-pressed={pick === i ? 'true' : 'false'}
                      style={`background:${cellColor(grid, cell, palette)}`}
                      onClick={() => setPick(i)}
                    >
                      <span class="slot__n" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span class="slot__label slot__label--open" data-testid={`option-${i + 1}`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div class="page__end page__end--fill">
                {end}
                {pick === null && (
                  <p class="note" role="status">
                    {t('desk.pick.first')}
                  </p>
                )}
                <Btn kind="solid" big raised thai disabled={pick === null || sent || p.offline} onClick={confirm}>
                  {t('desk.pick.go')}
                </Btn>
              </div>
            </div>
          </>
        ) : (
          <>
            <div class="desk__show">
              {head}
              {target !== null && (
                <>
                  <section class="target">
                    <span class="target__swatch" style={`background:${cellColor(grid, target, palette)}`} />
                    <span class="target__label" data-testid="target">
                      {cellLabel(grid, target)}
                    </span>
                    <div class="target__text">
                      <span class="target__clues">{t('desk.target')}</span>
                      {n === 2 && round.clues[0] ? (
                        <span class="target__legend">
                          {t('desk.clue.was')} <b class="desk__was">{round.clues[0]}</b>
                        </span>
                      ) : null}
                    </div>
                  </section>
                  <div class="desk__board">
                    <Board grid={grid} palette={palette} pegs={pegs} aim={target} canAim={false} onAim={() => {}} flat={flat} rings={target} track={null} prefer={lastOrient()} inPage />
                  </div>
                </>
              )}
            </div>
            <div class="desk__do">
              <label class="field">
                <span class="field__label">{t(`desk.clue.${n}`)}</span>
                <input
                  class="field__input"
                  type="text"
                  value={text}
                  aria-invalid={wrong === null ? undefined : 'true'}
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck={false}
                  enterkeyhint="send"
                  onInput={(e) => setText(e.currentTarget.value)}
                />
              </label>
              {wrong !== null ? (
                <p class="note note--alert" role="status">
                  {wrong}
                </p>
              ) : (
                <p class="note">{t('desk.rule')}</p>
              )}
              <div class="page__end page__end--fill">
                {end}
                <button type="submit" class="btn btn--solid btn--big btn--raised btn--thai" disabled={!clueOk || sent || p.offline}>
                  {t('desk.send')}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
      {menu && <GameMenu view={view} seat={view.you} host={p.host} watching={false} offline={p.offline === true} onQuit={p.onLeave} onClose={() => setMenu(false)} />}
    </main>
  );
}
