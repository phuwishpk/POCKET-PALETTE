import { cellColor } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n';
import { game } from '../local/store';
import { prefs, setPref } from '../prefs';
import { to } from '../router';
import { Arrow, Chip, Segmented } from '../ui/controls';
import { PegSprite } from '../ui/Peg';

interface DemoPeg {
  shape: Shape;
  c: number;
  r: number;
  /** Hovering over its cell, about to be placed. */
  bob?: boolean;
}

const MINI_PEGS: DemoPeg[] = [
  { shape: 'pyra', c: 6, r: 0, bob: true },
  { shape: 'orb', c: 2, r: 2 },
  { shape: 'heart', c: 9, r: 3 },
];

const HERO_PEGS: DemoPeg[] = [
  { shape: 'pyra', c: 6, r: 2, bob: true },
  { shape: 'orb', c: 2, r: 6 },
  { shape: 'heart', c: 9, r: 6 },
];

/** A small tilted board with a few pegs: decoration only, sized entirely in CSS. */
function DemoBoard({ kind, cols, rows, pegs }: { kind: 'mini' | 'hero'; cols: number; rows: number; pegs: DemoPeg[] }) {
  const grid = { cols, rows };
  const at = (p: DemoPeg): string => `--pc:${p.c};--pr:${p.r}`;
  return (
    <div class={`demo demo--${kind}`} style={`--cols:${cols};--rows:${rows}`} aria-hidden="true">
      <div class="demo__tray">
        {Array.from({ length: cols * rows }, (_, cell) => (
          <i style={`background:${cellColor(grid, cell)}`} />
        ))}
        <span class="demo__front" />
        <span class="demo__side" />
        {pegs
          .filter((p) => p.bob)
          .map((p) => (
            <span class="demo__cursor" style={at(p)} />
          ))}
        {pegs.map((p) => (
          <span class="demo__shadow" style={at(p)} />
        ))}
        {pegs.map((p) => (
          <span class={`demo__peg${p.bob ? ' demo__peg--bob' : ''}`} style={at(p)}>
            <PegSprite shape={p.shape} u={3} outline />
          </span>
        ))}
      </div>
    </div>
  );
}

export function Home() {
  const { sound, lang } = prefs.value;
  const saved = game.value;
  const menu = useRef<HTMLElement>(null);

  // Up and down move through the menu from anywhere on the screen, like a D-pad.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey) return;
      const items = [...(menu.current?.querySelectorAll<HTMLElement>('a') ?? [])];
      if (items.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const now = items.indexOf(document.activeElement as HTMLElement);
      const next = now < 0 ? (step > 0 ? 0 : items.length - 1) : (now + step + items.length) % items.length;
      items[next]?.focus();
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <main class="screen">
      <div class="home">
        <div class="home__left">
          <div class="home__brand">
            <div class="chips">
              <Chip kind="solid">COLOR CART 01</Chip>
              <Chip>3-8 PLAYERS</Chip>
            </div>
            <h1 class="logo" aria-label="POCKET PALETTE">
              POCKET
              <br />
              PALETTE
            </h1>
            <p class="tagline">{t('tagline')}</p>
          </div>

          <div class="home__mini">
            <DemoBoard kind="mini" cols={12} rows={5} pegs={MINI_PEGS} />
          </div>

          <nav class="menu" ref={menu} aria-label={t('menu.label')}>
            {saved && (
              <a class="menu__item menu__item--primary" href={to('/play')}>
                <span class="menu__label">
                  <Arrow blink />
                  CONTINUE
                </span>
                <span class="menu__sub">{saved.phase === 'gameover' ? t('menu.continue.over') : t('menu.continue', { n: saved.round?.n ?? 1 })}</span>
              </a>
            )}
            <a class={`menu__item${saved ? '' : ' menu__item--primary'}`} href={to('/setup')}>
              <span class="menu__label">
                {!saved && <Arrow blink />}
                PASS &amp; PLAY
              </span>
              <span class="menu__sub">{t('menu.pass')}</span>
            </a>
            {/* Link Play arrives with the room server. */}
            <button type="button" class="menu__item" disabled>
              <span class="menu__label">
                LINK PLAY
                <span class="menu__soon">SOON</span>
              </span>
              <span class="menu__sub">{t('menu.link')}</span>
            </button>
            <a class="menu__item menu__item--half" href={to('/how')}>
              <span class="menu__label">HOW TO PLAY</span>
              <span class="menu__sub">{t('menu.how')}</span>
            </a>
            <a class="menu__item menu__item--half" href={to('/options')}>
              <span class="menu__label">OPTIONS</span>
              <span class="menu__sub">{t('menu.options')}</span>
            </a>
          </nav>

          <footer class="home__foot">
            <div class="home__quick">
              <Segmented
                label={t('language')}
                value={lang}
                options={[
                  { value: 'th', text: 'TH' },
                  { value: 'en', text: 'EN' },
                ]}
                onPick={(value) => setPref({ lang: value })}
              />
              <button type="button" class="toggle" aria-pressed={sound ? 'true' : 'false'} onClick={() => setPref({ sound: !sound })}>
                SOUND {sound ? 'ON' : 'OFF'}
              </button>
            </div>
            <div class="home__hints">
              <span class="home__hint">
                <span class="key">ENTER</span>
                {t('hint.ok')}
              </span>
              <span class="home__hint">
                <span class="key">ESC</span>
                {t('hint.back')}
              </span>
              <span class="home__hint">
                <span class="key">+</span>
                {t('hint.move')}
              </span>
            </div>
          </footer>
        </div>

        <div class="home__right" aria-hidden="true">
          <div class="chips home__cart">
            <Chip kind="moss">CART M</Chip>
            <Chip thai>{t('cart.shades')}</Chip>
          </div>
          <DemoBoard kind="hero" cols={14} rows={9} pegs={HERO_PEGS} />
        </div>
      </div>
    </main>
  );
}
