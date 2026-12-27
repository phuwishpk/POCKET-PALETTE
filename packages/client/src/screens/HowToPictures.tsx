import { DEFAULT_SETTINGS, cellColor, cellLabel, cellOf, colOf, gridOf, rowOf } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';
import type { ComponentChildren } from 'preact';
import { ROUND_PATH } from '../board/Turntable';
import { t } from '../i18n';
import { PegPaths } from '../ui/Peg';

/**
 * The pictures of the how-to-play guide: a piece of the game in each, and arrows to what matters in it.
 * Every picture is W x H units and scales with its box. The colours of the board are boxes under the
 * drawing; everything else is drawn over them.
 */
const W = 320;
const H = 240;

type Point = [number, number];

const grid = gridOf('M');
/** The secret colour the whole guide is about: a deep blue, for "ocean". */
const TARGET = cellOf(grid, 15, 6);

const share = (of: number, all: number): string => `${(of / all) * 100}%`;
const place = (x: number, y: number, w: number, h: number): string => `left:${share(x, W)};top:${share(y, H)};width:${share(w, W)};height:${share(h, H)}`;

/** A piece of the colour board, `c` units a cell, from column `col` and row `row` on. */
interface Piece {
  x: number;
  y: number;
  c: number;
  col: number;
  row: number;
  cols: number;
  rows: number;
}

function Cells({ piece, look = '' }: { piece: Piece; look?: string }) {
  const { x, y, c, col, row, cols, rows } = piece;
  return (
    <div class="guide__cells" style={`${place(x, y, cols * c, rows * c)};grid-template:repeat(${rows},1fr)/repeat(${cols},1fr);${look}`}>
      {Array.from({ length: cols * rows }, (_, i) => (
        <i key={i} style={`background:${cellColor(grid, cellOf(grid, col + (i % cols), row + Math.floor(i / cols)))}`} />
      ))}
    </div>
  );
}

/** The lines between the cells of a piece, and the frame around it. */
function Lines({ x, y, c, cols, rows }: Piece) {
  const down = Array.from({ length: cols - 1 }, (_, i) => `M${x + (i + 1) * c} ${y}v${rows * c}`);
  const across = Array.from({ length: rows - 1 }, (_, i) => `M${x} ${y + (i + 1) * c}h${cols * c}`);
  return (
    <>
      <path d={[...down, ...across].join('')} fill="none" stroke="var(--ink)" stroke-width="1" />
      <rect x={x - 2} y={y - 2} width={cols * c + 4} height={rows * c + 4} fill="none" stroke="var(--ink)" stroke-width="4" />
    </>
  );
}

const HEAD = 1.7;
/** Right, down, left, up: how the arrow head is turned, and which way it taps. */
const WAYS = [
  { turn: 0, dx: 1, dy: 0 },
  { turn: 90, dx: 0, dy: 1 },
  { turn: 180, dx: -1, dy: 0 },
  { turn: 270, dx: 0, dy: -1 },
] as const;

const wayOf = ([x0, y0]: Point, [x1, y1]: Point) => (x1 > x0 ? WAYS[0] : y1 > y0 ? WAYS[1] : x1 < x0 ? WAYS[2] : WAYS[3]);

function Tip({ at: [x, y], way }: { at: Point; way: (typeof WAYS)[number] }) {
  return (
    <path
      transform={`translate(${x} ${y})rotate(${way.turn})scale(${HEAD})translate(-7 -4.5)`}
      d="M0 0h2v1h2v2h2v1h1v1h-1v1h-2v2h-2v1h-2z"
      fill="var(--ink)"
      stroke="var(--glint)"
      stroke-width="2"
      paint-order="stroke"
    />
  );
}

/** An arrow along `path`, straight up, down or across all the way; the last point is where it points. `both`: a head at each end. */
function Pointer({ path, both = false }: { path: Point[]; both?: boolean }) {
  const last = path.at(-1)!;
  const way = wayOf(path.at(-2)!, last);
  const back = wayOf(path[1]!, path[0]!);
  // The shaft ends inside the heads.
  const line = path.map(([x, y], i): Point => {
    if (i === path.length - 1) return [x - way.dx * 8, y - way.dy * 8];
    return i === 0 && both ? [x - back.dx * 8, y - back.dy * 8] : [x, y];
  });
  const d = `M${line.map((at) => at.join(' ')).join('L')}`;
  const tap = both ? undefined : `--dx:${way.dx * 3}px;--dy:${way.dy * 3}px`;
  return (
    <g class={both ? undefined : 'guide__arrow'} data-arrow="" style={tap}>
      <path d={d} fill="none" stroke="var(--glint)" stroke-width="7.4" />
      <Tip at={last} way={way} />
      {both && <Tip at={path[0]!} way={back} />}
      <path d={d} fill="none" stroke="var(--ink)" stroke-width="4" />
    </g>
  );
}

function Say({ x, y, end, children }: { x: number; y: number; end?: 'start' | 'end'; children: ComponentChildren }) {
  return (
    <text class="guide__say" x={x} y={y} text-anchor={end ?? 'middle'}>
      {children}
    </text>
  );
}

/** Words in the pixel face, or in Thai: `size` units tall, centred on x. */
function Word({ x, y, size, fill = 'var(--ink)', children }: { x: number; y: number; size: number; fill?: string; children: ComponentChildren }) {
  return (
    <text class="guide__pixel" x={x} y={y} text-anchor="middle" style={`font-size:${size}px;fill:${fill}`}>
      {children}
    </text>
  );
}

/** A peg whose foot stands at (x, y), `u` units a dot. */
function Peg({ x, y, u, shape }: { x: number; y: number; u: number; shape: Shape }) {
  return (
    <g transform={`translate(${x - 4 * u} ${y - 14 * u})scale(${u})`}>
      <PegPaths shape={shape} />
    </g>
  );
}

/** The number of a clue on its dark tile, and the clue. */
function Clue({ x, y, n, children }: { x: number; y: number; n: number; children: ComponentChildren }) {
  return (
    <>
      <rect x={x} y={y - 16} width="19" height="19" fill="var(--ink)" />
      <Word x={x + 9.5} y={y - 1.5} size={13} fill="var(--glass)">
        {n}
      </Word>
      <text class="guide__pixel" x={x + 26} y={y} style="font-size:21px;fill:var(--ink)">
        {children}
      </text>
    </>
  );
}

function Picture({ under, children }: { under?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="guide__pic" aria-hidden="true">
      {under}
      <svg class="guide__over" viewBox={`0 0 ${W} ${H}`}>
        {children}
      </svg>
    </div>
  );
}

/** 1. The three colours on the caller's screen, one of them chosen. */
function PickPicture() {
  const cells = [TARGET, cellOf(grid, 8, 1), cellOf(grid, 2, 4)];
  const left = (i: number): number => 28 + i * 94;
  return (
    <Picture under={cells.map((cell, i) => <Cells key={cell} piece={{ x: left(i), y: 68, c: 76, col: colOf(grid, cell), row: rowOf(grid, cell), cols: 1, rows: 1 }} />)}>
      {cells.map((cell, i) => (
        <g key={cell}>
          <rect x={left(i) - 2} y={66} width={80} height={80} fill="none" stroke="var(--ink)" stroke-width={i === 0 ? 7 : 4} />
          <rect x={left(i)} y={68} width={20} height={20} fill={i === 0 ? 'var(--ink)' : 'var(--glass)'} />
          <Word x={left(i) + 10} y={83} size={14} fill={i === 0 ? 'var(--glass)' : 'var(--ink)'}>
            {i + 1}
          </Word>
          <rect x={left(i) + 18} y={118} width={40} height={19} fill="var(--glint)" />
          <Word x={left(i) + 38} y={132} size={14}>
            {cellLabel(grid, cell)}
          </Word>
        </g>
      ))}
      <Say x={160} y={29}>
        {t('how.1.three')}
      </Say>
      <Pointer path={[[160, 36], [160, 62]]} />
      <Say x={72} y={206}>
        {t('how.1.tap')}
      </Say>
      <Pointer path={[[66, 190], [66, 154]]} />
      <Say x={246} y={206}>
        {t('how.1.cell')}
      </Say>
      <Pointer path={[[254, 190], [254, 141]]} />
    </Picture>
  );
}

/** 2. The caller says one word, and what may not be said. */
function CluePicture() {
  const never: [number, string][] = [
    [130, t('how.2.colour')],
    [214, cellLabel(grid, TARGET)],
  ];
  return (
    <Picture>
      <Peg x={62} y={148} u={6} shape="orb" />
      <Say x={62} y={206}>
        {t('how.2.caller')}
      </Say>
      <Pointer path={[[62, 190], [62, 154]]} />

      <path d="M118 60h166v50h-166v-14h-8v-6h-8v-6h16z" fill="var(--glint)" stroke="var(--ink)" stroke-width="4" />
      <Word x={201} y={95} size={27}>
        {t('how.clue.1')}
      </Word>
      <Say x={201} y={27}>
        {t('how.2.word')}
      </Say>
      <Pointer path={[[201, 34], [201, 57]]} />

      {never.map(([x, word]) => (
        <g key={x}>
          <rect x={x} y={134} width={72} height={32} fill="none" stroke="var(--moss)" stroke-width="3" stroke-dasharray="6 4" />
          <Word x={x + 33} y={156} size={17} fill="var(--moss)">
            {word}
          </Word>
          <rect x={x + 58} y={124} width={20} height={20} fill="var(--ink)" />
          <path d={`M${x + 63} 129l10 10m0 -10l-10 10`} fill="none" stroke="var(--glass)" stroke-width="3.4" />
        </g>
      ))}
      <Say x={208} y={219}>
        {t('how.2.never')}
      </Say>
      <Pointer path={[[208, 203], [208, 188], [166, 188], [166, 171]]} />
      <Pointer path={[[208, 203], [208, 188], [250, 188], [250, 171]]} />
    </Picture>
  );
}

/** 3. A guesser's own turn: the clue, the colour they tap, the button. */
function PlacePicture() {
  const piece: Piece = { x: 18, y: 58, c: 25, col: 11, row: 4, cols: 8, rows: 5 };
  return (
    <Picture under={<Cells piece={piece} />}>
      <Lines {...piece} />
      <Clue x={18} y={36} n={1}>
        {t('how.clue.1')}
      </Clue>
      <Say x={300} y={35} end="end">
        {t('how.3.clue')}
      </Say>
      <Pointer path={[[234, 30], [142, 30]]} />

      <Peg x={55.5} y={103} u={2.4} shape="heart" />
      <Peg x={180.5} y={128} u={2.4} shape="crown" />
      <rect x={94.5} y={159.5} width={22} height={22} fill="none" stroke="var(--glint)" stroke-width="3" />
      <Peg x={105.5} y={180} u={2.8} shape="cube" />
      <Say x={106} y={226}>
        {t('how.3.tap')}
      </Say>
      <Pointer path={[[105.5, 211], [105.5, 187]]} />

      <circle cx={272} cy={107} r={25} fill="var(--leaf)" />
      <circle cx={268} cy={103} r={25} fill="var(--ink)" />
      <text class="guide__say" x={268} y={112} text-anchor="middle" style="font-size:25px;fill:var(--glass)">
        A
      </text>
      <Say x={268} y={185}>
        {t('how.3.press')}
      </Say>
      <Pointer path={[[268, 170], [268, 136]]} />
    </Picture>
  );
}

/** 4. A second clue, and the second peg moves in on the target. */
function AgainPicture() {
  const piece: Piece = { x: 48, y: 94, c: 28, col: 11, row: 5, cols: 8, rows: 3 };
  return (
    <Picture under={<Cells piece={piece} />}>
      <Lines {...piece} />
      <Clue x={46} y={80} n={1}>
        {t('how.clue.1')}
      </Clue>
      <Clue x={176} y={80} n={2}>
        {t('how.clue.2')}
      </Clue>
      <Say x={226} y={22}>
        {t('how.4.clue')}
      </Say>
      <Pointer path={[[226, 29], [226, 52]]} />
      <Peg x={90} y={175} u={3} shape="cube" />
      <Peg x={202} y={175} u={3} shape="cube" />
      <Say x={90} y={222}>
        {t('how.4.first')}
      </Say>
      <Pointer path={[[90, 206], [90, 183]]} />
      <Say x={214} y={222}>
        {t('how.4.second')}
      </Say>
      <Pointer path={[[202, 206], [202, 183]]} />
    </Picture>
  );
}

/** 5. The target with its rings, and what a peg on each of them is worth. */
function ScorePicture() {
  const { bull, near, far } = DEFAULT_SETTINGS;
  const c = 38;
  const piece: Piece = { x: 14, y: 25, c, col: colOf(grid, TARGET) - 2, row: rowOf(grid, TARGET) - 2, cols: 5, rows: 5 };
  /** Name, points, the row its arrow runs along, the column it stops at, and how far under the arrow the words are. */
  const rows: [string, number, number, number, number][] = [
    [t('how.5.far'), far, 0, 5, 0],
    [t('how.5.bull'), bull, 2, 3, 0],
    [t('how.5.near'), near, 3, 4, 36],
  ];
  /** No number where an arrow runs over the cell. */
  const covered = (col: number, row: number): boolean => rows.some(([, , at, edge]) => row === at && col >= edge);
  return (
    <Picture under={<Cells piece={piece} />}>
      <Lines {...piece} />
      {Array.from({ length: 25 }, (_, i) => {
        const [col, row] = [i % 5, Math.floor(i / 5)];
        if (covered(col, row)) return null;
        const d = Math.max(Math.abs(col - 2), Math.abs(row - 2));
        return (
          <text key={i} class="guide__pixel" x={piece.x + (col + 0.5) * c} y={piece.y + (row + 0.5) * c + 6} text-anchor="middle" style="font-size:16px;fill:var(--glint);stroke:var(--ink);stroke-width:4px;paint-order:stroke">
            {d === 0 ? bull : d === 1 ? near : far}
          </text>
        );
      })}
      {/* The rings, as the reveal draws them: solid round the near cells, dashed round the far ones. */}
      <rect x={piece.x + 2 * c} y={piece.y + 2 * c} width={c} height={c} fill="none" stroke="var(--glint)" stroke-width="5" />
      <rect x={piece.x + c} y={piece.y + c} width={3 * c} height={3 * c} fill="none" stroke="var(--glint)" stroke-width="3" />
      <rect x={piece.x + 2} y={piece.y + 2} width={5 * c - 4} height={5 * c - 4} fill="none" stroke="var(--glint)" stroke-width="3" stroke-dasharray="7 5" />
      {rows.map(([name, points, row, edge, drop]) => {
        const y = piece.y + (row + 0.5) * c;
        return (
          <g key={name}>
            <Pointer path={drop > 0 ? [[246, y + drop - 15], [246, y], [piece.x + edge * c - 7, y]] : [[226, y], [piece.x + edge * c - 7, y]]} />
            <text class="guide__pixel" x={232} y={y + drop + 3} style="font-size:19px;fill:var(--ink)">
              +{points}
            </text>
            <Say x={232} y={y + drop + 19} end="start">
              {name}
            </Say>
          </g>
        );
      })}
    </Picture>
  );
}

/** 6. The score track: a pawn walks its points, and the goal at the end. */
function TrackPicture() {
  const c = 26;
  const x = 17;
  const y = 134;
  const goal = 10;
  const { bull } = DEFAULT_SETTINGS;
  const mid = (n: number): number => x + (n + 0.5) * c;
  return (
    <Picture>
      <rect x={x - 5} y={y - 5} width={(goal + 1) * c + 10} height={48} fill="var(--ink)" />
      {Array.from({ length: goal + 1 }, (_, n) => (
        <rect key={n} x={x + n * c + 1} y={y} width={c - 2} height={20} fill={n > 0 && n % 5 === 0 ? 'var(--leaf)' : 'var(--glass)'} />
      ))}
      <path d={Array.from({ length: 24 }, (_, i) => ((i % 6) + Math.floor(i / 6)) % 2 === 0 ? `M${x + goal * c + 1 + (i % 6) * 4} ${y + Math.floor(i / 6) * 5}h4v5h-4z` : '').join('')} fill="var(--ink)" />
      {[0, 5, goal].map((n) => (
        <Word key={n} x={mid(n)} y={y + 36} size={13} fill="var(--glass)">
          {n}
        </Word>
      ))}
      <g opacity="0.45">
        <Peg x={mid(1)} y={y + 16} u={3} shape="cube" />
      </g>
      <Peg x={mid(1 + bull)} y={y + 16} u={3} shape="cube" />
      <Peg x={mid(3)} y={y + 16} u={3} shape="heart" />
      <Say x={(mid(1) + mid(1 + bull)) / 2} y={42}>
        {t('how.6.walk', { n: bull })}
      </Say>
      <Pointer path={[[mid(1), 98], [mid(1), 60], [mid(1 + bull), 60], [mid(1 + bull), 102]]} />
      <Say x={302} y={225} end="end">
        {t('how.6.goal')}
      </Say>
      <Pointer path={[[mid(goal), 209], [mid(goal), 180]]} />
    </Picture>
  );
}

/** 7. The board seen from a corner: drag it round, or use the two buttons above it. */
function TurnPicture() {
  const small = gridOf('S');
  const piece: Piece = { x: 76, y: 88, c: 11.5, col: 4, row: 2, cols: small.cols, rows: small.rows };
  const [w, h] = [piece.cols * piece.c, piece.rows * piece.c];
  const [yaw, squash] = [-24, 0.62];
  const cx = piece.x + w / 2;
  const cy = piece.y + h / 2;
  const rad = (yaw * Math.PI) / 180;
  const EDGE = 5;
  const corner = (sx: number, sy: number): Point => {
    const [px, py] = [sx * (w / 2 + EDGE), sy * (h / 2 + EDGE)];
    return [cx + px * Math.cos(rad) - py * Math.sin(rad), cy + (px * Math.sin(rad) + py * Math.cos(rad)) * squash];
  };
  const [nw, ne, se, sw] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const flat = (points: Point[], drop = 0): string => `M${points.map(([px, py]) => `${px.toFixed(1)} ${(py + drop).toFixed(1)}`).join('L')}z`;
  return (
    <Picture
      under={
        <>
          <svg class="guide__over" viewBox={`0 0 ${W} ${H}`}>
            <path d={`M${nw.join(' ')}L${sw.join(' ')}L${se.join(' ')}L${ne.join(' ')}v10L${se[0]} ${se[1] + 10}L${sw[0]} ${sw[1] + 10}L${nw[0]} ${nw[1] + 10}z`} fill="var(--moss)" />
            <path d={flat([nw, ne, se, sw])} fill="var(--ink)" />
          </svg>
          <Cells piece={piece} look={`transform:scaleY(${squash}) rotate(${yaw}deg)`} />
        </>
      }
    >
      <Peg x={136} y={134} u={2.6} shape="orb" />
      <Peg x={196} y={118} u={2.6} shape="crown" />

      <rect x={14} y={14} width={56} height={26} fill="var(--glass)" stroke="var(--ink)" stroke-width="3" />
      <Word x={42} y={32} size={13}>
        RESET
      </Word>
      <Say x={12} y={84} end="start">
        {t('how.7.reset')}
      </Say>
      <Pointer path={[[42, 69], [42, 45]]} />

      <rect x={278} y={14} width={28} height={28} fill="var(--glass)" stroke="var(--ink)" stroke-width="3" />
      <path transform="translate(283 19)scale(2)" d={ROUND_PATH} fill="var(--ink)" />
      <Say x={236} y={33} end="end">
        {t('how.7.turn')}
      </Say>
      <Pointer path={[[242, 28], [273, 28]]} />

      <Pointer both path={[[84, 196], [236, 196]]} />
      <Say x={160} y={223}>
        {t('how.7.drag')}
      </Say>
      <Pointer both path={[[290, 84], [290, 150]]} />
      <Say x={308} y={171} end="end">
        {t('how.7.tilt')}
      </Say>
    </Picture>
  );
}

/** The guide's pictures, in the order of its steps. */
export const PICTURES = [PickPicture, CluePicture, PlacePicture, AgainPicture, ScorePicture, TrackPicture, TurnPicture];
