import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { HOME, isHome } from './geometry';
import type { Pose } from './geometry';
import { shown, swinging, turn, turnNow, turnTo } from './orient';

/** A press that moves less than this is a tap on a cell; one that moves further turns the board. */
const SLOP = 8;
/** Degrees the board turns for each pixel the finger moves. */
const DEG_PER_PX = 0.45;
/** A click this soon after the board was let go is the end of that same press, not a tap. */
const SAME_PRESS_MS = 400;
/** The button turns the board this far at a time. */
const STEP = 45;

interface Hold {
  id: number;
  x: number;
  y: number;
  /** How the board was turned when it was taken hold of. */
  yaw: number;
  pitch: number;
  live: boolean;
}

/**
 * Taking hold of a 3D board and turning it: sideways goes round it, as far as one likes, and up or down goes
 * from straight above it to straight below. Spread `grip` on the box round the board.
 * `inPage`: the board is on a page that may scroll, so a finger that sets off up or down scrolls the page.
 */
export function useTurning({ on, tilt, inPage = false }: { on: boolean; tilt: number; inPage?: boolean }) {
  const [turning, setTurning] = useState(false);
  const hold = useRef<Hold | null>(null);
  const letGoAt = useRef(-Infinity);

  const letGo = (e: PointerEvent): void => {
    if (hold.current?.id !== e.pointerId) return;
    if (hold.current.live) {
      letGoAt.current = e.timeStamp;
      setTurning(false);
    }
    hold.current = null;
  };

  const grip = {
    'data-turns': on ? (inPage ? 'page' : 'free') : undefined,
    'data-turning': turning ? '' : undefined,
    'data-swinging': on && swinging.value ? '' : undefined,
    'data-turned': isHome(turn.value) ? undefined : '',
    onPointerDown: (e: PointerEvent): void => {
      if (!on || e.button !== 0) return;
      // Two fingers on the board zoom the page. (One on the board while another is somewhere else, on the button
      // that shows the target say, turns it.)
      if (hold.current !== null && !e.isPrimary) {
        if (hold.current.live) setTurning(false);
        hold.current = null;
        return;
      }
      letGoAt.current = -Infinity;
      hold.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: 0, pitch: 0, live: false };
    },
    onPointerMove: (e: PointerEvent): void => {
      const h = hold.current;
      if (h === null || h.id !== e.pointerId) return;
      // The button came up somewhere this box could not hear it.
      if (e.buttons === 0) return letGo(e);
      const dx = e.clientX - h.x;
      const dy = e.clientY - h.y;
      if (h.live) {
        turnNow({ yaw: h.yaw - dx * DEG_PER_PX, pitch: Math.min(180, Math.max(0, h.pitch - dy * DEG_PER_PX)) });
        return;
      }
      if (Math.hypot(dx, dy) < SLOP) return;
      if (inPage && e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) {
        hold.current = null;
        return;
      }
      // It is turned from here on, so it does not jump by the way already gone.
      const now = shown(tilt);
      turnNow(now);
      hold.current = { id: h.id, x: e.clientX, y: e.clientY, yaw: now.yaw, pitch: now.pitch ?? tilt, live: true };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setTurning(true);
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onClickCapture: (e: MouseEvent): void => {
      if (e.timeStamp - letGoAt.current > SAME_PRESS_MS) return;
      letGoAt.current = -Infinity;
      e.stopPropagation();
      e.preventDefault();
    },
  };
  return grip;
}

/** The tray in space: the stage it stands on, its four sides and its underside. What lies and stands on it goes inside. */
export function Turntable(p: {
  class: string;
  /** Size of the tray before it leans, and its thickness. */
  w: number;
  h: number;
  slab: number;
  eye: number;
  stageH: number;
  nearY: number;
  pose: Pose;
  /** Where the stage goes in its box. */
  style?: string;
  /** What the whole of it is a picture of, where it is not to be played on. */
  label?: string;
  children: ComponentChildren;
}) {
  const { pose } = p;
  const depth = p.eye > 0 ? `perspective:${p.eye}px;perspective-origin:50% ${p.nearY}px;` : '';
  const moved = pose.scale !== 1 || pose.dx !== 0 || pose.dy !== 0;
  const fit = moved ? `transform:translate(${pose.dx}px,${pose.dy}px) scale(${pose.scale});` : '';
  return (
    <div class={p.class} role={p.label === undefined ? undefined : 'img'} aria-label={p.label} style={`width:${p.w}px;height:${p.stageH}px;transform-origin:50% ${p.nearY}px;${depth}${fit}${p.style ?? ''}`}>
      <div
        class="tray"
        style={`--thick:${p.slab}px;top:${p.nearY - p.h}px;width:${p.w}px;height:${p.h}px;transform:translate3d(0,${pose.lift}px,${pose.push}px) rotateX(${pose.pitch}deg) rotateZ(${pose.yaw}deg)`}
      >
        <span class="tray__side tray__side--front" />
        <span class="tray__side tray__side--back" />
        <span class="tray__side tray__side--left" />
        <span class="tray__side tray__side--right" />
        <span class="tray__side tray__side--under" />
        {p.children}
      </div>
    </div>
  );
}

/** Turns a peg on a turned tray back upright and towards the viewer. On a tray at rest it touches the face of it; on a turned one it keeps clear by a hair. */
export const upright = (pose: Pose): string => `translateZ(${pose.scale === 1 && pose.dx === 0 && pose.dy === 0 ? 0 : 1}px) rotateZ(${-pose.yaw}deg) rotateX(${-pose.pitch}deg)`;

/** A quarter-circle arrow round to its own tail, 9 x 9 dots. */
const ROUND = ['..#####.#', '.##...###', '##....###', '#....####', '#........', '#.......#', '##.....##', '.##...##.', '..#####..'];
export const ROUND_PATH = ROUND.flatMap((row, y) => [...row].flatMap((dot, x) => (dot === '#' ? [`M${x} ${y}h1v1h-1z`] : []))).join('');

/** The room one of the buttons below takes in its corner, with a little air. */
export const TURN_CORNER = { w: 52, h: 48 };

/** A click leaves the keyboard where it was: the next Enter still places the peg. */
const keepFocus = (e: MouseEvent): void => e.preventDefault();
/** A key held down presses once: the board does not spin, and nothing else is pressed by what is left of it. */
const once = (e: KeyboardEvent): void => {
  if (e.repeat) e.preventDefault();
};

/** The buttons in the upper corners of a 3D board that leans by `tilt`: turn it a step, and, once it has been turned, put it back. */
export function TurnButtons({ tilt }: { tilt: number }) {
  const now = turn.value;
  const step = useRef<HTMLButtonElement>(null);
  const putBack = (e: MouseEvent): void => {
    // The button goes away with this press. If the keyboard was on it, it moves on to the one that stays.
    if (document.activeElement === e.currentTarget) step.current?.focus();
    turnTo({ yaw: Math.round(now.yaw / 360) * 360, pitch: HOME.pitch }, tilt);
  };
  return (
    <>
      {!isHome(now) && (
        <button type="button" class="turnbtn turnbtn--home" aria-label={t('board.home')} onMouseDown={keepFocus} onKeyDown={once} onClick={putBack}>
          RESET
        </button>
      )}
      <button
        type="button"
        class="turnbtn turnbtn--step"
        ref={step}
        aria-label={t('board.turn')}
        onMouseDown={keepFocus}
        onKeyDown={once}
        onClick={() => turnTo({ yaw: (Math.floor(now.yaw / STEP + 1e-6) + 1) * STEP, pitch: now.pitch }, tilt)}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 9 9" shape-rendering="crispEdges">
          <path d={ROUND_PATH} fill="currentColor" />
        </svg>
      </button>
    </>
  );
}
