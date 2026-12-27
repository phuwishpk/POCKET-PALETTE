import { cellColor, cellLabel } from '@pocket-palette/core';
import type { Grid, Palette } from '@pocket-palette/core';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n';
import { Arrow } from '../ui/controls';
import { loupe } from './geometry';
import type { Orient } from './geometry';
import { facing } from './orient';

/** Holding a direction repeats it: first after a pause, then quickly. */
const HOLD_DELAY = 350;
const HOLD_EVERY = 110;

const DIRECTIONS = [
  { name: 'up', dx: 0, dy: -1 },
  { name: 'left', dx: -1, dy: 0 },
  { name: 'right', dx: 1, dy: 0 },
  { name: 'down', dx: 0, dy: 1 },
] as const;

/**
 * Help for cells too small for a fingertip: a D-pad that moves the aim one cell at a time,
 * and a loupe showing the aimed cell and its eight neighbours enlarged, the way round they are on screen.
 */
export function Assist({ grid, palette = 'classic', orient, flat, aim, onMove }: { grid: Grid; palette?: Palette; orient: Orient; flat: boolean; aim: number | null; onMove: (dx: number, dy: number) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The repeat timer outlives a render, so it must always call the newest handler.
  const move = useRef(onMove);
  move.current = onMove;

  const stop = (): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const hold = (dx: number, dy: number): void => {
    stop();
    move.current(dx, dy);
    const again = (): void => {
      move.current(dx, dy);
      timer.current = setTimeout(again, HOLD_EVERY);
    };
    timer.current = setTimeout(again, HOLD_DELAY);
  };

  const around = aim === null ? null : loupe(grid, orient, aim, facing(flat));

  return (
    <div class="assist">
      <div class="dpad" role="group" aria-label={t('assist.dpad')}>
        {DIRECTIONS.map((d) => (
          <button
            type="button"
            class={`dpad__btn dpad__btn--${d.name}`}
            aria-label={t(`assist.${d.name}`)}
            onPointerDown={(e) => {
              if (e.button === 0) hold(d.dx, d.dy);
            }}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            // A click with no pointer behind it comes from the keyboard.
            onClick={(e) => {
              if (e.detail === 0) onMove(d.dx, d.dy);
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Arrow dir={d.name} />
          </button>
        ))}
        <span class="dpad__hub" aria-hidden="true" />
      </div>

      <div class="loupe">
        <div class="loupe__glass" role="img" aria-label={t('assist.loupe')}>
          {Array.from({ length: 9 }, (_, i) => {
            const cell = around?.[i] ?? null;
            return <span class={`loupe__cell${i === 4 ? ' loupe__cell--aim' : ''}`} style={cell === null ? undefined : `background:${cellColor(grid, cell, palette)}`} />;
          })}
        </div>
        <output class="loupe__label" aria-live="polite">
          {aim === null ? '--' : cellLabel(grid, aim)}
        </output>
      </div>
    </div>
  );
}
