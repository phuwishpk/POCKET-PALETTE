import { cellColor, cellLabel } from '@pocket-palette/core';
import type { Grid, Palette } from '@pocket-palette/core';
import { useRef } from 'preact/hooks';
import { useSize } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import type { BoardPeg } from './Board';
import { HEADROOM, SLAB, WINDOW_SIDE as SIDE, cellAtXY, cellXY, fanPegs, fitWindow, ringBox } from './geometry';
import type { Orient } from './geometry';

/**
 * A close-up of the board around the target, for screens too narrow to show the whole board
 * at a readable size: the scoring rings and every peg that landed near them.
 * Near an edge of the board the window slides inward, so it is always full of colours.
 * In a column it takes the height that is left over, up to what its width can use,
 * and makes its cells fit the box it ends up with.
 */
export function TargetWindow(p: {
  grid: Grid;
  palette?: Palette;
  orient: Orient;
  target: number;
  pegs: BoardPeg[];
  flat: boolean;
  label: string;
  onInspect?: (cell: number) => void;
}) {
  const { grid, orient, target } = p;
  const palette = p.palette ?? 'classic';
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);

  const nx = orient === 'land' ? grid.cols : grid.rows;
  const ny = orient === 'land' ? grid.rows : grid.cols;
  const at = cellXY(grid, orient, target);
  const x0 = Math.max(0, Math.min(nx - SIDE, at.x - 3));
  const y0 = Math.max(0, Math.min(ny - SIDE, at.y - 3));

  const fit = fitWindow({ w: size.width, h: size.height > 0 ? size.height : null }, p.flat);
  const { cell, tray, origin, tilt } = fit;
  // Smaller pegs than on the board, so a crowd on the target does not bury it.
  const u = Math.max(2, Math.round(cell / 6) / 2);
  const edge = cell >= 36 ? 4 : 3;

  const cells: number[] = [];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) cells.push(cellAtXY(grid, orient, x0 + x, y0 + y));

  /** A frame around the cells within `reach` of the target, `out` pixels outside their painted edge. */
  const frame = (reach: number, out: number): string => {
    const b = ringBox(grid, orient, target, reach);
    return `left:${origin + (b.x - x0) * cell - out}px;top:${origin + (b.y - y0) * cell - out}px;width:${b.w * cell - 2 + 2 * out}px;height:${b.h * cell - 2 + 2 * out}px`;
  };

  const inside = p.pegs.filter((peg) => {
    const xy = cellXY(grid, orient, peg.cell);
    return xy.x >= x0 && xy.x < x0 + SIDE && xy.y >= y0 && xy.y < y0 + SIDE;
  });
  const standing = fanPegs(inside, cell * 0.35)
    .map((peg) => {
      const xy = cellXY(grid, orient, peg.cell);
      return { ...peg, x: origin + (xy.x - x0 + 0.5) * cell - 1 + peg.dx, y: origin + (xy.y - y0 + 0.5) * cell - 1 + peg.dy };
    })
    .sort((a, b) => a.y - b.y);

  return (
    <div
      class="window"
      ref={box}
      role="img"
      aria-label={p.label}
      style={`--u:${u}px;--edge:${edge}px;flex-basis:${fit.min}px;min-height:${fit.min}px;max-height:${fit.max}px`}
      data-flat={p.flat ? '' : undefined}
    >
      {size.width > 0 && (
        <div class="window__stage" style={`width:${tray}px;height:${fit.height}px`}>
          <div class="tray" style={`top:${HEADROOM}px;width:${tray}px;height:${tray}px;transform:rotateX(${tilt}deg)`}>
            <span class="tray__slab" style={`height:${SLAB}px`} />
            <div class="cells" style={`left:${origin}px;top:${origin}px;grid-template-columns:repeat(${SIDE},${cell - 2}px);grid-auto-rows:${cell - 2}px`}>
              {cells.map((c) => {
                const hasPeg = p.onInspect !== undefined && inside.some((peg) => peg.cell === c);
                return hasPeg ? (
                  <button type="button" class="cell" style={`background:${cellColor(grid, c, palette)}`} aria-label={cellLabel(grid, c)} onClick={() => p.onInspect?.(c)} />
                ) : (
                  <span class="cell" style={`background:${cellColor(grid, c, palette)}`} />
                );
              })}
            </div>

            <span class="ring ring--far" style={frame(2, 3)} />
            <span class="ring" style={frame(1, 3)} />
            <span class="ring ring--bull" style={frame(0, 0)} />

            {standing.map((peg) => (
              <span key={`s-${peg.key}`} class="bpeg__shadow" style={`left:${peg.x - 3.5 * u}px;top:${peg.y - 0.75 * u}px;width:${7 * u}px;height:${3.5 * u}px`} />
            ))}
            {standing.map((peg) => (
              <span key={peg.key} class="bpeg" style={`left:${peg.x - 4 * u}px;top:${peg.y - 12 * u}px;transform:rotateX(${-tilt}deg)`}>
                <span class="bpeg__body">
                  <PegSprite shape={peg.shape} art={peg.art} u={u} outline />
                  {peg.badge && <span class="bpeg__badge">{peg.badge}</span>}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
