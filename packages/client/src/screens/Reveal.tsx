import { cellColor, cellLabel, gridOf } from '@pocket-palette/core';
import type { View } from '@pocket-palette/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Board } from '../board/Board';
import type { BoardPeg, TrackData } from '../board/Board';
import type { Fit } from '../board/geometry';
import { lastOrient } from '../board/orient';
import { TrackStrip } from '../board/Track';
import { TargetWindow } from '../board/Window';
import { t } from '../i18n';
import { revealRows, scoresBefore, stepScores } from '../play/summary';
import type { RevealRow } from '../play/summary';
import { prefs } from '../prefs';
import { Btn, Chip, Twice } from '../ui/controls';
import { prefersReducedMotion, useMedia } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { ViewSwitch } from '../ui/ViewSwitch';

/** A pawn takes one step along the score track this often, in milliseconds. */
const STEP_MS = 140;
/** Steps the pawns wait before they set off, so the eye finds the target first. */
const HOLD_STEPS = 5;
/** Wide enough, and lying down: the whole board fits beside the list of scores. */
const WIDE = '(min-width: 720px) and (min-aspect-ratio: 1/1)';

/** Thai vowels and tone marks that sit above or below a letter: they add nothing to the width of a word. */
const ABOVE_OR_BELOW = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;

function Row({ row, total }: { row: RevealRow; total: number }) {
  const { player } = row;
  const words = row.caller
    ? `${t('reveal.caller')} · ${t('reveal.close', { n: row.close })}`
    : row.rings.length > 0
      ? row.rings.map((ring) => t(`ring.${ring}`)).join(' · ')
      : t('reveal.none');
  return (
    <li class={`rrow${row.caller ? ' rrow--caller' : ''}`}>
      <div class="rrow__in">
        <PegSprite shape={player.shape} art={player.art} u={1.5} />
        <span class="rrow__name">{player.name}</span>
        {/* The words where they fit beside this name, the marks where they do not: `--len` is how many letters wide the words are. */}
        <span class="rrow__says" style={`--len:${words.replace(ABOVE_OR_BELOW, '').length}`}>
          <span class="rrow__marks" role="img" aria-label={words}>
            {row.rings.map((ring) => (
              <i class={`mark mark--${ring}`} />
            ))}
          </span>
          <span class="rrow__note" aria-hidden="true">
            {words}
          </span>
        </span>
        <span class={`chip rrow__gain${row.gain > 0 ? ' chip--leaf' : ''}`}>+{row.gain}</span>
        <span class="rrow__total">{total}</span>
      </div>
    </li>
  );
}

/**
 * The reveal: the target with its scoring rings, what every player earned, and the pawns
 * walking to their new scores. `walk` false shows the pawns where they end up at once
 * (coming back to a round that was already seen).
 */
export function Reveal(p: {
  view: View;
  canNext: boolean;
  onNext: () => void;
  walk?: boolean;
  /** In a room, on a device that cannot move the table on: the name of the host, who can. */
  waitingFor?: string;
  /** In a room: the way out of the game. A player is asked twice, for it gives the seat up. */
  onLeave?: () => void;
  /** In a room: this device only looks on. */
  watching?: boolean;
  /** In a room: the line is down. Nothing pressed here would reach the room. */
  offline?: boolean;
}) {
  const { view } = p;
  const round = view.round;
  const wide = useMedia(WIDE);
  const upright = useMedia('(orientation: portrait)');
  const [fit, setFit] = useState<Fit | null>(null);

  const [shown, setShown] = useState<Record<string, number> | null>(() => (p.walk === false || prefersReducedMotion() ? null : scoresBefore(view)));
  // The scores cannot change while this screen is up, so the walk reads them once.
  const scores = useRef(Object.fromEntries(view.players.map((player) => [player.id, player.score])));
  useEffect(() => {
    let now = shown;
    if (now === null) return;
    let hold = HOLD_STEPS;
    const timer = setInterval(() => {
      if (hold-- > 0 || now === null) return;
      now = stepScores(now, scores.current);
      setShown(now);
      if (now === null) clearInterval(timer);
      else sfx('step');
    }, STEP_MS);
    return () => clearInterval(timer);
    // Once per visit: the screen is made anew for every round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!round) return null;

  const grid = gridOf(view.settings.cart);
  const players = new Map(view.players.map((player) => [player.id, player]));
  const target = round.target;
  const flat = prefs.value.flat;
  const scoreOf = (id: string, final: number): number => shown?.[id] ?? final;

  const pegs: BoardPeg[] = [];
  for (const peg of round.pegs) {
    const by = players.get(peg.playerId);
    if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
  }
  const track: TrackData = { goal: view.settings.goal, pawns: view.players.map(({ id, shape, art, score }) => ({ id, shape, art, score: scoreOf(id, score) })) };
  const trackLabel = t('board.track', { goal: view.settings.goal });
  const rows = revealRows(view);
  const typed = round.clues.filter((clue) => clue !== '');
  const next = players.get(round.nextCallerId ?? '') ?? null;
  const { bull, near, far } = view.settings;

  return (
    <main class={`screen reveal${wide ? ' screen--full reveal--wide' : ''}`}>
      <div class="reveal__page">
        <header class="reveal__head">
          <h1 class="reveal__title">REVEAL</h1>
          <span class="head__sub">{t('reveal.sub', { n: round.n })}</span>
          <span class="reveal__goal">
            <Chip>GOAL {view.settings.goal}</Chip>
          </span>
          <ViewSwitch />
        </header>

        {wide ? (
          <div class="reveal__stage">
            <Board
              grid={grid}
              pegs={pegs}
              aim={null}
              canAim={false}
              onAim={() => {}}
              flat={flat}
              rings={round.void ? null : target}
              track={track}
              trackLabel={trackLabel}
              prefer={lastOrient()}
              onFit={setFit}
            />
          </div>
        ) : (
          target !== null && (
            <TargetWindow grid={grid} orient={lastOrient() ?? (upright ? 'port' : 'land')} target={target} pegs={pegs} flat={flat} label={t('reveal.window', { label: cellLabel(grid, target) })} />
          )
        )}

        {target !== null ? (
          <section class="target">
            <span class="target__swatch" style={`background:${cellColor(grid, target)}`} />
            <span class="target__label">{cellLabel(grid, target)}</span>
            <div class="target__text">
              {typed.length > 0 && <span class="target__clues">{typed.join(' + ')}</span>}
              <span class="target__legend">{round.void ? t('reveal.void') : t('reveal.legend', { bull, near, far })}</span>
            </div>
          </section>
        ) : (
          // The caller went before any colour was the target: there is nothing to show but that.
          <section class="target target--off">
            <span class="target__clues">{t('reveal.off')}</span>
          </section>
        )}

        <ol class="rrows" role="list" aria-label={t('reveal.rows')}>
          {rows.map((row) => (
            <Row key={row.player.id} row={row} total={scoreOf(row.player.id, row.player.score)} />
          ))}
        </ol>

        {!(wide && fit?.track) && <TrackStrip track={track} label={trackLabel} />}

        <div class={`reveal__end${p.onLeave ? ' reveal__end--room' : ''}`}>
          {p.waitingFor !== undefined ? (
            <p class="note reveal__wait" role="status">
              {t('reveal.wait', { name: p.waitingFor })}
            </p>
          ) : (
            <Btn kind="solid" raised disabled={!p.canNext} onClick={p.onNext}>
              {view.final ? 'FINISH' : 'NEXT ROUND'}
              <span class="btn__note">{view.final ? t('reveal.finish') : next ? t('reveal.next', { name: next.name }) : ''}</span>
            </Btn>
          )}
          {p.onLeave &&
            (p.watching ? (
              <Btn class="reveal__leave" onClick={p.onLeave}>
                LEAVE
              </Btn>
            ) : (
              <Twice class="reveal__leave" sure={t('gmenu.leave.sure')} disabled={p.offline} onDo={p.onLeave}>
                LEAVE
              </Twice>
            ))}
        </div>
      </div>
    </main>
  );
}
