import { cellColor, cellCount, cellLabel } from '@pocket-palette/core';
import type { Grid, Palette, Shape } from '@pocket-palette/core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PegSprite } from '../ui/Peg';
import { BOARD_SLAB, FRAME, GUTTER, HEADROOM, HOME, TRACK_GAP, cellAtXY, cellXY, fanPegs, fitBoard, leanOf, pegUnit, poseOf, quarterOf, ringBox, standOn, trackRows } from './geometry';
import type { Fit, Orient } from './geometry';
import { shown } from './orient';
import { Track } from './Track';
import type { TrackData } from './Track';
import { TURN_CORNER, TurnButtons, Turntable, upright, useTurning } from './Turntable';

export type { TrackData } from './Track';

export interface BoardPeg {
  key: string;
  shape: Shape;
  /** The player's own drawing; without it the stock head of `shape`. */
  art?: string | null;
  cell: number;
  /** A peg still being aimed: it hovers over its cell. */
  ghost?: boolean;
  /** A name flag over the peg. */
  tag?: string;
}

/** Where the cells start inside the tray: past the frame and the label gutter. */
const ORIGIN = FRAME + GUTTER;
/** Cells narrower than this cannot carry a two-digit number each. */
const THIN_LABELS_BELOW = 20;

/**
 * The colour board: a tray of cells that leans back in 3D view and is seen in depth (what is far is smaller),
 * with pegs standing on it. In 3D view it can be taken hold of and turned all the way round, and over.
 * It measures the room it is given and picks the orientation and cell size itself.
 * Cells are real buttons; tapping one only aims (`onAim`): placing is a separate, deliberate press.
 */
export function Board(p: {
  grid: Grid;
  palette?: Palette;
  pegs: BoardPeg[];
  aim: number | null;
  canAim: boolean;
  onAim: (cell: number) => void;
  /** Optional tap handler on occupied cells when `canAim` is false (e.g. Reveal xN inspector). */
  onInspect?: (cell: number) => void;
  flat: boolean;
  /** Show the scoring rings around this target cell. */
  rings: number | null;
  /** The score track, drawn on the tray when the board lies down and there is room. */
  track: TrackData | null;
  trackLabel?: string;
  /** Lie this way if it costs little: the way the board lay on the screen before this one. */
  prefer?: Orient;
  onFit?: (fit: Fit) => void;
  /** The board is on a page that may scroll: a finger drawn up or down over it scrolls. */
  inPage?: boolean;
}) {
  const { grid } = p;
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = (): void => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setAvail((old) => (old.w === w && old.h === h ? old : { w, h }));
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  const trackRowCount = p.track ? trackRows(p.track.goal).length : 0;
  const fit = useMemo(() => fitBoard(avail, grid, { flat: p.flat, trackRows: trackRowCount, prefer: p.prefer }), [avail, grid, p.flat, trackRowCount, p.prefer]);
  const { cell, nx, ny, tilt, orient } = fit;

  // Until the room has been measured there is no fit to speak of: the first layout can come late
  // (a slow device, a page opened in the background), and a board drawn for a guessed size would be
  // the wrong cells in the wrong places the moment the real size is known.
  const measured = avail.w > 0 && avail.h > 0;

  const { onFit } = p;
  useEffect(() => {
    if (measured) onFit?.(fit);
    // Only a new fit is news; a new callback is not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, measured]);

  const palette = p.palette ?? 'classic';
  const colours = useMemo(() => Array.from({ length: cellCount(grid) }, (_, c) => cellColor(grid, c, palette)), [grid, palette]);
  /** Cells in the order they appear on screen, row by row. */
  const order = useMemo(() => {
    const out: number[] = [];
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) out.push(cellAtXY(grid, orient, x, y));
    return out;
  }, [grid, orient, nx, ny]);

  /** How many pegs stand on each cell: a peg still being aimed stands on none. */
  const standingOn = useMemo(() => {
    const out = new Map<number, number>();
    for (const peg of p.pegs) if (!peg.ghost) out.set(peg.cell, (out.get(peg.cell) ?? 0) + 1);
    return out;
  }, [p.pegs]);
  const canInspect = p.onInspect !== undefined;
  // Kept from one drawing to the next: a board being turned is drawn again with every move of the finger, its cells are not.
  const cells = useMemo(
    () =>
      order.map((c) => {
        const count = standingOn.get(c);
        const inspectable = !p.canAim && canInspect && (count ?? 0) > 0;
        return (
          <button
            type="button"
            class="cell"
            data-cell={c}
            data-pegs={count}
            aria-label={cellLabel(grid, c)}
            aria-pressed={p.aim === c ? 'true' : 'false'}
            tabIndex={-1}
            disabled={!p.canAim && !inspectable}
            style={`background:${colours[c]}`}
          />
        );
      }),
    [order, colours, standingOn, p.canAim, canInspect, p.aim, grid],
  );

  const grip = useTurning({ on: !p.flat, tilt, inPage: p.inPage });
  const now = shown(tilt);
  const turned = p.flat ? HOME : now;

  if (!measured) return <div class="board" ref={box} />;

  const u = pegUnit(cell);
  // At rest the near edge of the tray keeps its place and its size; the eye looks at the middle of that edge.
  const seen = leanOf(fit.trayH, tilt);
  const nearY = HEADROOM + seen.height;
  const stageH = nearY + seen.slab;
  const pose = poseOf({ w: fit.trayW, h: fit.trayH, tilt, eye: seen.eye, slab: BOARD_SLAB, stageH, nearY, peg: 12 * u, room: avail, turn: now, corner: p.canAim || canInspect ? TURN_CORNER : undefined });
  const stand = upright(pose);
  /** Labels turn with the tray, and are set the right way up again every quarter. */
  const quarter = quarterOf(turned);
  const straight = quarter === 0 ? undefined : `transform:rotate(${-90 * quarter}deg)`;
  const edge = cell >= 36 ? 4 : 3;
  // Two digits do not fit over a small cell: there every other number is left out.
  const thin = cell < THIN_LABELS_BELOW ? ' tray__labels--thin' : '';
  const across = `tray__labels${orient === 'land' ? thin : ''}`;
  const down = `tray__labels${orient === 'land' ? '' : thin}`;

  /** Centre of a cell's painted square, in tray pixels. */
  const centre = (c: number): { x: number; y: number } => {
    const at = cellXY(grid, orient, c);
    return { x: ORIGIN + (at.x + 0.5) * cell - 1, y: ORIGIN + (at.y + 0.5) * cell - 1 };
  };
  /** A frame around a block of cells, `out` pixels outside their painted edge. */
  const frame = (b: { x: number; y: number; w: number; h: number }, out: number): string =>
    `left:${ORIGIN + b.x * cell - out}px;top:${ORIGIN + b.y * cell - out}px;width:${b.w * cell - 2 + 2 * out}px;height:${b.h * cell - 2 + 2 * out}px`;

  const standing = fanPegs(p.pegs, cell * 0.35)
    .map((peg) => {
      const mid = centre(peg.cell);
      return { ...peg, ...standOn(mid, peg, u, pose.yaw, pose.pitch) };
    })
    // Nearer pegs are drawn later, so they cover the ones behind when the board is flat.
    .sort((a, b) => a.depth - b.depth);

  const aimAt = p.aim === null ? null : cellXY(grid, orient, p.aim);
  const trackPitch = (nx * cell) / 31;

  const pick = (e: MouseEvent): void => {
    const hit = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-cell]') : null;
    if (!hit) return;
    const c = Number(hit.dataset.cell);
    if (p.canAim) p.onAim(c);
    else if (p.onInspect && (standingOn.get(c) ?? 0) > 0) p.onInspect(c);
  };

  return (
    <div class="board" ref={box} style={`--u:${u}px;--edge:${edge}px`} data-orient={orient} data-flat={p.flat ? '' : undefined} {...grip}>
      <Turntable class="board__stage" w={fit.trayW} h={fit.trayH} slab={BOARD_SLAB} eye={seen.eye} stageH={stageH} nearY={nearY} pose={pose} style={`margin:${-stageH / 2}px 0 0 ${-fit.trayW / 2}px`}>
        <div class={across} aria-hidden="true" style={`left:${ORIGIN}px;top:${FRAME}px;height:${GUTTER}px;grid-template-columns:repeat(${nx},${cell - 2}px)`}>
          {Array.from({ length: nx }, (_, x) => {
            const name = cellLabel(grid, cellAtXY(grid, orient, x, 0));
            return <span style={straight}>{orient === 'land' ? name.slice(1) : name[0]}</span>;
          })}
        </div>
        <div class={down} aria-hidden="true" style={`left:${FRAME}px;top:${ORIGIN}px;width:${GUTTER}px;grid-auto-rows:${cell - 2}px`}>
          {Array.from({ length: ny }, (_, y) => {
            const name = cellLabel(grid, cellAtXY(grid, orient, 0, y));
            return <span style={straight}>{orient === 'land' ? name[0] : name.slice(1)}</span>;
          })}
        </div>

        <div class="cells" style={`left:${ORIGIN}px;top:${ORIGIN}px;grid-template-columns:repeat(${nx},${cell - 2}px);grid-auto-rows:${cell - 2}px`} onClick={pick}>
          {cells}
        </div>

        {fit.track && p.track && (
          <Track {...p.track} cellW={trackPitch} u={trackPitch >= 30 ? 3 : 2.5} pose={pose} label={p.trackLabel} at={{ left: ORIGIN, top: ORIGIN + ny * cell - 2 + TRACK_GAP }} />
        )}

        {p.rings !== null && (
          <>
            <span class="ring ring--far" style={frame(ringBox(grid, orient, p.rings, 2), 3)} />
            <span class="ring" style={frame(ringBox(grid, orient, p.rings, 1), 3)} />
            <span class="ring ring--bull" style={frame(ringBox(grid, orient, p.rings, 0), 0)} />
          </>
        )}

        {aimAt && <span class="cursor" style={frame({ ...aimAt, w: 1, h: 1 }, edge)} />}

        {standing.map((peg) => (
          <span key={`s-${peg.key}`} class="bpeg__shadow" style={`left:${peg.shadow.left}px;top:${peg.shadow.top}px;width:${peg.shadow.w}px;height:${peg.shadow.h}px`} />
        ))}
        {standing.map((peg) => (
          <span
            key={peg.key}
            class={`bpeg${peg.ghost ? ' bpeg--ghost' : ''}`}
            style={`left:${peg.left}px;top:${peg.top}px;transform:${stand}`}
          >
            <span class="bpeg__body">
              {peg.tag && (
                <span class="bpeg__tag">
                  <span>{peg.tag}</span>
                </span>
              )}
              <PegSprite shape={peg.shape} art={peg.art} u={u} outline />
              {peg.badge && <span class="bpeg__badge">{peg.badge}</span>}
            </span>
          </span>
        ))}
      </Turntable>
      {!p.flat && <TurnButtons tilt={tilt} />}
    </div>
  );
}
