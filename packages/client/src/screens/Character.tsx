import { ART_SIZE, SHAPES, STOCK_ART, artOf, cellColor, cellOf, decodeArtCode, encodeArtCode, gridOf, isArt } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';
import { useRef, useState } from 'preact/hooks';
import { EMPTY_ART, lineTo, paint, randomArt, toneAt } from '../art/edit';
import type { Tone } from '../art/edit';
import { sfx } from '../audio';
import { t } from '../i18n';
import { WARDROBE_MAX, removeFromWardrobe, saveToWardrobe, wardrobe } from '../local/wardrobe';
import { Btn, ScreenHeader, Segmented, Twice } from '../ui/controls';
import { PEG_H, PEG_W, PegSprite, STAND_INK, STAND_LEAF } from '../ui/Peg';

export interface Look {
  shape: Shape;
  /** The player's own drawing, or null for the stock head of `shape`. */
  art: string | null;
}

const DOTS = Array.from({ length: ART_SIZE * ART_SIZE }, (_, i) => i);
const xOf = (dot: number): number => dot % ART_SIZE;
const yOf = (dot: number): number => Math.floor(dot / ART_SIZE);

const BOARD = gridOf('M');
/** A light, a middling and a dark shade of the real board, to judge the character against. */
const SWATCHES = [cellOf(BOARD, 3, 0), cellOf(BOARD, 13, 5), cellOf(BOARD, 19, 11)].map((cell) => cellColor(BOARD, cell));

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Draw the head of a peg, dot by dot, or take a ready-made one.
 * The screen knows nothing about where the character is kept: Pass & Play and the online lobby
 * both hand it the current look, say which drawings are not allowed, and take the result.
 */
export function Character(p: {
  name: string;
  shape: Shape;
  art: string | null;
  /** Ready-made heads that somebody else holds and will not give up. */
  lockedShapes: Shape[];
  /** Why a drawing may not be used, or null when it may. */
  problem: (art: string) => 'art-invalid' | 'art-taken' | null;
  onSave: (look: Look) => void;
  /** Optional way to remove an extra local seat sharing this device. */
  onRemove?: () => void;
  back: string;
  /** False while an online room is reconnecting: keep the drawing and hold off saving until the line returns. */
  online?: boolean;
}) {
  const [canvas, setCanvas] = useState(() => artOf(p));
  const [brush, setBrush] = useState<Tone>(1);
  const [mirror, setMirror] = useState(true);
  /** The dot the keyboard is on: the grid's one stop for Tab. */
  const [at, setAt] = useState(0);
  const [showCode, setShowCode] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeMsg, setCodeMsg] = useState<string | null>(null);
  const savedSlots = wardrobe.value;
  const validArt = isArt(canvas);

  const grid = useRef<HTMLDivElement>(null);
  /** While a finger or the mouse is down: the tone being laid, and the last dot it touched. */
  const stroke = useRef<{ tone: Tone; last: number } | null>(null);
  /** A press has painted its dot already: the click that ends the same press must not paint it again. */
  const pressed = useRef(false);

  const online = p.online !== false;
  // A canvas that shows a ready-made head means "I want that head", not a drawing of it.
  const stock = SHAPES.find((shape) => STOCK_ART[shape] === canvas) ?? null;
  const problem = stock === null ? p.problem(canvas) : p.lockedShapes.includes(stock) ? 'art-taken' : null;

  const save = (): void => {
    if (online && problem === null) p.onSave(stock === null ? { shape: p.shape, art: canvas } : { shape: stock, art: null });
  };

  /** Touching a dot that already has the brush's tone rubs it out. */
  const toneFor = (dot: number): Tone => (brush !== 0 && toneAt(canvas, xOf(dot), yOf(dot)) === brush ? 0 : brush);

  const put = (dots: [number, number][], tone: Tone): void => {
    setCanvas((old) => dots.reduce((art, [x, y]) => paint(art, x, y, tone, mirror), old));
    sfx('step');
  };

  const dotUnder = (e: PointerEvent): number | null => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-dot]');
    return hit && grid.current?.contains(hit) ? Number(hit.dataset.dot) : null;
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary || e.button !== 0) return;
    const dot = dotUnder(e);
    if (dot === null) return;
    const tone = toneFor(dot);
    stroke.current = { tone, last: dot };
    pressed.current = true;
    // The stroke goes on when the pointer strays off the grid and comes back.
    grid.current?.setPointerCapture(e.pointerId);
    setAt(dot);
    put([[xOf(dot), yOf(dot)]], tone);
  };

  const onPointerMove = (e: PointerEvent): void => {
    const now = stroke.current;
    if (!now) return;
    const dot = dotUnder(e);
    if (dot === null || dot === now.last) return;
    put(lineTo(xOf(now.last), yOf(now.last), xOf(dot), yOf(dot)), now.tone);
    now.last = dot;
  };

  const endStroke = (): void => {
    stroke.current = null;
  };

  /**
   * Space and Enter on a dot, and screen readers that click without pressing.
   * A click made with a finger or the mouse counts its presses in `detail`, and is the end of a press
   * that has painted already. How long the browser takes to send it does not matter: an iPad sends it
   * well after the finger has lifted.
   */
  const onClick = (e: MouseEvent): void => {
    const endsPress = e.detail !== 0 && pressed.current;
    pressed.current = false;
    if (endsPress) return;
    const hit = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-dot]') : null;
    if (!hit) return;
    const dot = Number(hit.dataset.dot);
    put([[xOf(dot), yOf(dot)]], toneFor(dot));
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const step = ARROWS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    const x = Math.min(ART_SIZE - 1, Math.max(0, xOf(at) + step[0]));
    const y = Math.min(ART_SIZE - 1, Math.max(0, yOf(at) + step[1]));
    const next = y * ART_SIZE + x;
    setAt(next);
    grid.current?.querySelector<HTMLElement>(`[data-dot="${next}"]`)?.focus();
    e.preventDefault();
  };

  return (
    <main class="screen">
      <div class="page page--char">
        <ScreenHeader title="CHARACTER" sub={p.name} back={p.back} />

        <div class="char">
          <div class="char__draw">
            <div
              class="canvas"
              ref={grid}
              role="group"
              aria-label={t('char.canvas')}
              data-quiet
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endStroke}
              onPointerCancel={endStroke}
              onClick={onClick}
              onKeyDown={onKeyDown}
              onFocusIn={(e) => {
                const dot = e.target instanceof HTMLElement ? e.target.dataset.dot : undefined;
                if (dot !== undefined) setAt(Number(dot));
              }}
            >
              {DOTS.map((dot) => {
                const tone = toneAt(canvas, xOf(dot), yOf(dot));
                return (
                  <button
                    type="button"
                    class="canvas__dot"
                    data-dot={dot}
                    data-tone={tone}
                    tabIndex={dot === at ? 0 : -1}
                    aria-label={t('char.dot', { x: xOf(dot) + 1, y: yOf(dot) + 1, tone: t(`char.tone.${tone}`) })}
                  />
                );
              })}
            </div>
            {/* The stand every peg shares: it shows where the head sits, and cannot be drawn on. */}
            <div class="canvas__foot">
              <div class="canvas__stand" aria-hidden="true">
                <svg viewBox={`0 ${ART_SIZE} ${PEG_W} ${PEG_H - ART_SIZE}`} shape-rendering="crispEdges">
                  <path d={STAND_INK} fill="var(--ink)" />
                  <path d={STAND_LEAF} fill="var(--leaf)" />
                </svg>
              </div>
              <p class="canvas__hint">{t('char.hint.draw')}</p>
              <p class="canvas__hint canvas__hint--right">{t('char.hint.stand')}</p>
            </div>
          </div>

          <div class="char__side">
            <div class="char__tools">
              <Segmented
                label={t('char.brush')}
                value={brush}
                options={[
                  { value: 1, text: t('char.brush.1'), thai: true },
                  { value: 2, text: t('char.brush.2'), thai: true },
                  { value: 0, text: t('char.brush.0'), thai: true },
                ]}
                onPick={setBrush}
              />
              <button type="button" class="toggle" aria-label={t('char.mirror')} aria-pressed={mirror ? 'true' : 'false'} onClick={() => setMirror(!mirror)}>
                {t('char.mirror.text')} {mirror ? 'ON' : 'OFF'}
              </button>
            </div>

            <div class="char__tools">
              <Btn thai onClick={() => setCanvas(randomArt(Math.random))}>
                {t('char.random')}
              </Btn>
              <Btn thai onClick={() => setCanvas(EMPTY_ART)}>
                {t('char.clear')}
              </Btn>
              <div class="char__preview" role="img" aria-label={t('char.preview')}>
                {SWATCHES.map((color) => (
                  <span class="char__swatch" style={`background:${color}`}>
                    <PegSprite shape={p.shape} art={canvas} u={3} outline />
                  </span>
                ))}
              </div>
            </div>

            <div class="char__stock" role="group" aria-label={t('char.stock')}>
              {SHAPES.map((shape) => (
                <button
                  type="button"
                  class="char__head"
                  aria-label={t('char.stock.pick', { name: t(`shape.${shape}`) })}
                  aria-pressed={canvas === STOCK_ART[shape] ? 'true' : 'false'}
                  disabled={p.lockedShapes.includes(shape)}
                  onClick={() => setCanvas(STOCK_ART[shape])}
                >
                  <PegSprite shape={shape} u={2} />
                </button>
              ))}
            </div>

            <div class="wardrobe">
              <div class="wardrobe__head">
                <span class="wardrobe__label">{t('char.wardrobe', { n: savedSlots.length })}</span>
                <div class="wardrobe__btns">
                  <button
                    type="button"
                    class="wardrobe__act"
                    disabled={!validArt || savedSlots.includes(canvas) || savedSlots.length >= WARDROBE_MAX}
                    onClick={() => saveToWardrobe(canvas)}
                  >
                    {t('char.wardrobe.save')}
                  </button>
                  <button
                    type="button"
                    class="wardrobe__act"
                    aria-expanded={showCode ? 'true' : 'false'}
                    onClick={() => {
                      setShowCode(!showCode);
                      setCodeMsg(null);
                    }}
                  >
                    {t('char.code')}
                  </button>
                </div>
              </div>
              {savedSlots.length > 0 && (
                <div class="wardrobe__slots" role="group" aria-label={t('char.wardrobe', { n: savedSlots.length })}>
                  {savedSlots.map((art, i) => (
                    <div class="wardrobe__slot" key={art}>
                      <button
                        type="button"
                        class="wardrobe__pick"
                        aria-label={t('char.wardrobe.load', { n: i + 1 })}
                        aria-pressed={canvas === art ? 'true' : 'false'}
                        onClick={() => setCanvas(art)}
                      >
                        <PegSprite shape={p.shape} art={art} u={2} />
                      </button>
                      <button
                        type="button"
                        class="wardrobe__del"
                        aria-label={t('char.wardrobe.del', { n: i + 1 })}
                        onClick={() => removeFromWardrobe(i)}
                      >
                        X
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {showCode && (
                <div class="wardrobe__code">
                  <button
                    type="button"
                    class="btn btn--thai"
                    disabled={!validArt}
                    onClick={() => {
                      if (!validArt) return;
                      const code = encodeArtCode(canvas);
                      setCodeInput(code);
                      void navigator.clipboard?.writeText(code).catch(() => {});
                      setCodeMsg(t('char.code.copied'));
                    }}
                  >
                    {t('char.code.copy')}
                  </button>
                  <div class="wardrobe__import">
                    <input
                      class="input wardrobe__input"
                      type="text"
                      value={codeInput}
                      placeholder={t('char.code.placeholder')}
                      aria-label={t('char.code.import')}
                      onInput={(e) => {
                        setCodeInput((e.target as HTMLInputElement).value);
                        setCodeMsg(null);
                      }}
                    />
                    <button
                      type="button"
                      class="btn btn--solid btn--thai"
                      onClick={() => {
                        const decoded = decodeArtCode(codeInput);
                        if (decoded) {
                          setCanvas(decoded);
                          setCodeMsg(null);
                          sfx('place');
                        } else {
                          setCodeMsg(t('char.code.bad'));
                          sfx('error');
                        }
                      }}
                    >
                      {t('char.code.apply')}
                    </button>
                  </div>
                  {codeMsg && (
                    <p class="note" role="status">
                      {codeMsg}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div class="page__end page__end--fill">
              {problem !== null ? (
                <p class="note note--alert" role="status">
                  {t(`char.${problem}`)}
                </p>
              ) : !online ? (
                <p class="note note--alert" role="status">
                  {t('net.retrying')}
                </p>
              ) : null}
              <Btn kind="solid" big raised disabled={problem !== null || !online} onClick={save}>
                SAVE
                <span class="btn__note">{t('char.save')}</span>
              </Btn>
              {p.onRemove && (
                <Twice sure={t('lobby.remove.sure')} disabled={!online} onDo={p.onRemove}>
                  REMOVE
                  <span class="btn__note">{t('lobby.remove')}</span>
                </Twice>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
