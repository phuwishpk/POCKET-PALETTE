import { REACTIONS, cellColor, cellLabel, gridOf } from '@pocket-palette/core';
import type { Reaction, View } from '@pocket-palette/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Board } from '../board/Board';
import type { BoardPeg, TrackData } from '../board/Board';
import type { Fit } from '../board/geometry';
import { lastOrient } from '../board/orient';
import { TrackStrip } from '../board/Track';
import { TargetWindow } from '../board/Window';
import { t } from '../i18n';
import type { LiveReaction } from '../net/link';
import { revealRows, scoresBefore, stepScores } from '../play/summary';
import type { RevealRow } from '../play/summary';
import { prefs } from '../prefs';
import { Btn, Chip, Twice } from '../ui/controls';
import { prefersReducedMotion, useMedia } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { ReactionIcon } from '../ui/Reactions';
import { lettersWide } from '../ui/text';
import { ViewSwitch } from '../ui/ViewSwitch';

/** A pawn takes one step along the score track this often, in milliseconds. */
const STEP_MS = 140;
/** Steps the pawns wait before they set off, so the eye finds the target first. */
const HOLD_STEPS = 5;
/** Wide enough, and lying down: the whole board fits beside the list of scores. */
const WIDE = '(min-width: 720px) and (min-aspect-ratio: 1/1)';

function Row({ row, total, reaction }: { row: RevealRow; total: number; reaction?: LiveReaction }) {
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
        {reaction && (
          <span key={reaction.seq} class="rrow__react" role="status" aria-label={t(`react.${reaction.kind}`)}>
            <ReactionIcon kind={reaction.kind} size={16} />
          </span>
        )}
        {/* The words where they fit beside this name, the marks where they do not: `--len` is how many letters wide the words are. */}
        <span class="rrow__says" style={`--len:${lettersWide(words)}`}>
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
  /** In a room: live ephemeral pixel reactions keyed by player id. */
  reactions?: Record<string, LiveReaction>;
  /** In a room: seated players can send a quick 8x8 pixel reaction. */
  onReact?: (kind: Reaction) => void;
}) {
  const { view } = p;
  const round = view.round;
  const wide = useMedia(WIDE);
  const upright = useMedia('(orientation: portrait)');
  const [fit, setFit] = useState<Fit | null>(null);
  const [inspected, setInspected] = useState<number | null>(null);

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
  const palette = view.settings.palette;
  const players = new Map(view.players.map((player) => [player.id, player]));
  const target = round.target;
  const flat = prefs.value.flat;
  const scoreOf = (id: string, final: number): number => shown?.[id] ?? final;

  const pegs: BoardPeg[] = [];
  for (const peg of round.pegs) {
    const by = players.get(peg.playerId);
    if (by) pegs.push({ key: `${peg.playerId}:${peg.n}`, shape: by.shape, art: by.art, cell: peg.cell });
  }
  const inspectCell = (c: number): void => setInspected((old) => (old === c ? null : c));
  const inspectedPlayers =
    inspected === null
      ? []
      : round.pegs
          .filter((peg) => peg.cell === inspected)
          .flatMap((peg) => {
            const by = players.get(peg.playerId);
            return by ? [{ key: `${peg.playerId}:${peg.n}`, player: by }] : [];
          });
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
              palette={palette}
              pegs={pegs}
              aim={inspected}
              canAim={false}
              onAim={() => {}}
              onInspect={inspectCell}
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
            <TargetWindow
              grid={grid}
              palette={palette}
              orient={lastOrient() ?? (upright ? 'port' : 'land')}
              target={target}
              pegs={pegs}
              flat={flat}
              label={t('reveal.window', { label: cellLabel(grid, target) })}
              onInspect={inspectCell}
            />
          )
        )}

        {inspected !== null && inspectedPlayers.length > 0 && (
          <section class="inspect" aria-label={t('reveal.inspect', { cell: cellLabel(grid, inspected) })}>
            <span class="inspect__swatch" style={`background:${cellColor(grid, inspected, palette)}`} />
            <span class="inspect__cell">{cellLabel(grid, inspected)}</span>
            <ul class="inspect__list" role="list">
              {inspectedPlayers.map(({ key, player }) => (
                <li class="inspect__who" key={key}>
                  <PegSprite shape={player.shape} art={player.art} u={1.5} />
                  <span>{player.name}</span>
                </li>
              ))}
            </ul>
            <button type="button" class="inspect__close" aria-label={t('reveal.inspect.close')} onClick={() => setInspected(null)}>
              X
            </button>
          </section>
        )}

        {target !== null ? (
          <section class="target">
            <span class="target__swatch" style={`background:${cellColor(grid, target, palette)}`} />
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

        <ol class={`rrows${rows.length > 8 ? ' rrows--many' : ''}`} role="list" aria-label={t('reveal.rows')}>
          {rows.map((row) => (
            <Row key={row.player.id} row={row} total={scoreOf(row.player.id, row.player.score)} reaction={p.reactions?.[row.player.id]} />
          ))}
        </ol>

        {p.onReact && (
          <div class="reacts" role="group" aria-label={t('react.label')}>
            {REACTIONS.map((kind) => (
              <button
                type="button"
                key={kind}
                class="react__btn"
                aria-label={t(`react.${kind}`)}
                disabled={p.offline}
                onClick={() => p.onReact?.(kind)}
              >
                <ReactionIcon kind={kind} size={22} />
              </button>
            ))}
          </div>
        )}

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
