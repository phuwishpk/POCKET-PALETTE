import type { Shape } from '@pocket-palette/core';
import { useRef } from 'preact/hooks';
import { useWidth } from '../ui/hooks';
import { PegSprite } from '../ui/Peg';
import { TRACK_ROW, fanPegs, trackRows, trackSlot } from './geometry';

export interface TrackData {
  goal: number;
  pawns: { id: string; shape: Shape; art?: string | null; score: number }[];
}

/** Height of a score cell; the rest of a track row holds the numbers under it. */
const SLOT_H = 22;

/**
 * The score track: cells 0..goal with every player's pawn standing on their score.
 * Pawns on the same score fan out and the last one carries the count.
 * `tilt` is the lean of the tray the track lies on, so the pawns can stand upright on it.
 */
export function Track({
  goal,
  pawns,
  cellW,
  u,
  tilt = 0,
  label,
  at,
}: TrackData & { cellW: number; u: number; tilt?: number; label?: string; at?: { left: number; top: number } }) {
  const rows = trackRows(goal);
  const perRow = rows[0]?.length ?? 1;
  const standing = fanPegs(
    pawns.map((pawn) => {
      const slot = trackSlot(goal, pawn.score);
      return { ...pawn, slot, cell: slot.row * perRow + slot.col };
    }),
    cellW * 0.3,
  );
  const place = at ? `position:absolute;left:${at.left}px;top:${at.top}px;` : '';

  return (
    <div class="track" role="img" aria-label={label} style={`${place}width:${perRow * cellW - 2}px;height:${rows.length * TRACK_ROW}px`}>
      {rows.map((row, r) => (
        <div class="track__row" style={`top:${r * TRACK_ROW}px;grid-template-columns:repeat(${row.length},${cellW - 2}px);height:${SLOT_H}px`}>
          {row.map((score) => (
            <span class={`track__slot${score === goal ? ' track__slot--goal' : score % 5 === 0 ? ' track__slot--five' : ''}`}>
              {(score % 5 === 0 || score === goal) && <span class="track__num">{score}</span>}
            </span>
          ))}
        </div>
      ))}
      {standing.map((pawn) => {
        const x = pawn.slot.col * cellW + (cellW - 2) / 2 + pawn.dx;
        const y = pawn.slot.row * TRACK_ROW + SLOT_H / 2 + pawn.dy;
        return <span key={`s-${pawn.id}`} class="bpeg__shadow" style={`left:${x - 3.5 * u}px;top:${y - 0.75 * u}px;width:${7 * u}px;height:${3.5 * u}px`} />;
      })}
      {standing.map((pawn) => {
        const x = pawn.slot.col * cellW + (cellW - 2) / 2 + pawn.dx;
        const y = pawn.slot.row * TRACK_ROW + SLOT_H / 2 + pawn.dy;
        return (
          <span key={pawn.id} class="bpeg bpeg--pawn" style={`left:${x - 4 * u}px;top:${y - 12 * u}px;transform:rotateX(${-tilt}deg)`}>
            <PegSprite shape={pawn.shape} art={pawn.art} u={u} outline />
            {pawn.badge && <span class="bpeg__badge">{pawn.badge}</span>}
          </span>
        );
      })}
    </div>
  );
}

/** Room for the pawn at 0 and the pawn at GOAL to stand inside the strip. */
const STRIP_PAD = 12;

/** The score track as a strip of its own, as wide as the room it is given: for when the board cannot carry it. */
export function TrackStrip({ track, label }: { track: TrackData; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  // A short track spreads out, up to a point; a long one folds after 31 cells like the one on the board.
  const perRow = Math.min(31, track.goal + 1);
  const pitch = Math.max(9, Math.min(26, Math.floor((width - 2 * STRIP_PAD) / perRow)));
  return (
    <div class="strip" ref={box}>
      {width > 0 && <Track {...track} cellW={pitch} u={pitch >= 16 ? 2.5 : 2} label={label} />}
    </div>
  );
}
