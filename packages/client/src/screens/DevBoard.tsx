import { cellLabel, cellOf, gridOf } from '@pocket-palette/core';
import type { Cart } from '@pocket-palette/core';
import { useState } from 'preact/hooks';
import { Assist } from '../board/Assist';
import { Board } from '../board/Board';
import type { BoardPeg, TrackData } from '../board/Board';
import { ASSIST_BELOW, moveAim, smallestCell } from '../board/geometry';
import type { Fit } from '../board/geometry';
import { facing } from '../board/orient';
import { t } from '../i18n';
import { prefs } from '../prefs';
import { ScreenHeader, Segmented } from '../ui/controls';

/** A head nobody would draw by accident: used to check that custom drawings reach the board. */
const DRAWN = '0111111011011011111111111011110111000011011111100010010001100110';

const TRACK: TrackData = {
  goal: 30,
  pawns: [
    { id: 'a', shape: 'orb', score: 17 },
    { id: 'b', shape: 'cube', score: 14 },
    { id: 'c', shape: 'pyra', score: 14 },
    { id: 'd', shape: 'gem', score: 11 },
    { id: 'e', shape: 'plus', score: 9, art: DRAWN },
    { id: 'f', shape: 'crown', score: 34 },
    { id: 'g', shape: 'heart', score: 0 },
    { id: 'h', shape: 'ring', score: 0 },
    { id: 'i', shape: 'moon', score: 22 },
    { id: 'j', shape: 'bolt', score: 26 },
  ],
};

/**
 * A test card for the board: stacked pegs, pegs on the edges, a drawn peg, the scoring rings and
 * a full score track, at whatever size the window is. Not linked from anywhere; open #/dev/board.
 */
export function DevBoard() {
  const [cart, setCart] = useState<Cart>('M');
  const [flat, setFlat] = useState(prefs.peek().flat);
  const [rings, setRings] = useState(false);
  const [aim, setAim] = useState<number | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);

  const grid = gridOf(cart);
  const at = (c: number, r: number): number => cellOf(grid, Math.min(c, grid.cols - 1), Math.min(r, grid.rows - 1));
  const pegs: BoardPeg[] = [
    { key: '1', shape: 'cube', cell: at(12, 5) },
    { key: '2', shape: 'pyra', cell: at(12, 5) },
    { key: '3', shape: 'gem', cell: at(12, 5) },
    { key: '4', shape: 'orb', cell: at(0, 0) },
    { key: '5', shape: 'ring', cell: at(23, 11) },
    { key: '6', shape: 'heart', cell: at(7, 9) },
    { key: '7', shape: 'plus', cell: at(9, 3), art: DRAWN },
    { key: '8', shape: 'crown', cell: at(20, 2) },
    { key: '9', shape: 'orb', cell: at(16, 10) },
    { key: '10', shape: 'heart', cell: at(23, 0) },
    { key: '11', shape: 'moon', cell: at(4, 5) },
    { key: '12', shape: 'bolt', cell: at(18, 6) },
  ];
  if (aim !== null) pegs.push({ key: 'me', shape: 'crown', cell: aim, ghost: true, tag: 'YOU' });

  return (
    <main class="screen">
      <div class="dev">
        <div class="dev__bar">
          <ScreenHeader title="TEST CARD" back="/" />
          <Segmented
            label="CART"
            value={cart}
            options={[
              { value: 'S', text: 'S' },
              { value: 'M', text: 'M' },
            ]}
            onPick={(value) => {
              setCart(value);
              setAim(null);
            }}
          />
          <Segmented
            label={t('opt.view.label')}
            value={flat ? '2d' : '3d'}
            options={[
              { value: '3d', text: '3D' },
              { value: '2d', text: '2D' },
            ]}
            onPick={(value) => setFlat(value === '2d')}
          />
          <button type="button" class="toggle" aria-pressed={rings ? 'true' : 'false'} onClick={() => setRings(!rings)}>
            RINGS
          </button>
        </div>

        <Board
          grid={grid}
          pegs={pegs}
          aim={aim}
          canAim
          onAim={setAim}
          flat={flat}
          rings={rings ? at(11, 5) : null}
          track={TRACK}
          trackLabel={t('board.track', { goal: TRACK.goal })}
          onFit={setFit}
        />

        <div class="dev__foot">
          {fit && smallestCell(fit) < ASSIST_BELOW ? (
            <Assist grid={grid} orient={fit.orient} flat={flat} aim={aim} onMove={(dx, dy) => setAim((now) => moveAim(grid, fit.orient, now, dx, dy, facing(flat)))} />
          ) : (
            <span class="note">{aim === null ? '--' : cellLabel(grid, aim)}</span>
          )}
          <span class="note">{fit ? `${fit.orient} · ${fit.cell}px · ${fit.track ? 'track' : 'no track'}` : ''}</span>
        </div>
      </div>
    </main>
  );
}
