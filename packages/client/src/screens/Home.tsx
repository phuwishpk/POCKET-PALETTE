import { cellColor, readRoomCode } from '@pocket-palette/core';
import type { Shape } from '@pocket-palette/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { game } from '../local/store';
import { lastRoom } from '../net/seat';
import type { MusicStyle } from '../prefs';
import { prefs, setPref } from '../prefs';
import { go, to } from '../router';
import { Arrow, Chip, Segmented } from '../ui/controls';
import { CodeField, isBadCode } from '../ui/fields';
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
  const { sound, music, lang } = prefs.value;
  const cycleMusic = (): void => {
    const next: MusicStyle = music === 'arcade' ? 'chill' : music === 'chill' ? 'off' : 'arcade';
    setPref({ music: next });
  };
  const saved = game.value;
  /** The room this device sat in last, while its seat is likely still kept. */
  const room = lastRoom();
  const [code, setCode] = useState('');
  const typed = readRoomCode(code);
  /** What was going on comes first, and the first entry is the one lit up. */
  const first = saved ? 'continue' : room !== null ? 'rejoin' : 'link';
  const lit = (entry: string): string => (entry === first ? 'menu__item menu__item--primary' : 'menu__item');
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
      <div class={saved && room !== null ? 'home home--long home--full' : saved || room !== null ? 'home home--long' : 'home'}>
        <div class="home__left">
          <div class="home__brand">
            <div class="chips">
              <Chip kind="solid">COLOR CART 01</Chip>
              <Chip>3-10 PLAYERS</Chip>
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
              <a class={lit('continue')} href={to('/play')}>
                <span class="menu__label">
                  <Arrow blink />
                  CONTINUE
                </span>
                <span class="menu__sub">{saved.phase === 'gameover' ? t('menu.continue.over') : t('menu.continue', { n: saved.round?.n ?? 1 })}</span>
              </a>
            )}
            {room !== null && (
              <a class={lit('rejoin')} href={to(`/r/${room}`)}>
                <span class="menu__label">
                  {first === 'rejoin' && <Arrow blink />}
                  REJOIN {room}
                </span>
                <span class="menu__sub">{t('menu.rejoin')}</span>
              </a>
            )}
            <a class={lit('link')} href={to('/link')}>
              <span class="menu__label">
                {first === 'link' && <Arrow blink />}
                LINK PLAY
              </span>
              <span class="menu__sub">{t('menu.link')}</span>
            </a>
            {/* A phone is what a friend's code arrives on: there it can be typed straight away. */}
            <form
              class="menu__code"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed !== null) go(`/r/${typed}`);
              }}
            >
              <div class="menu__coderow">
                <CodeField label={t('home.code')} value={code} onChange={setCode} invalid={isBadCode(code)} />
                <button type="submit" class="btn" disabled={typed === null}>
                  JOIN
                </button>
              </div>
              {isBadCode(code) && (
                <p class="note note--alert" role="status">
                  {t('code.bad')}
                </p>
              )}
            </form>
            <a class="menu__item menu__item--half" href={to('/setup')}>
              <span class="menu__label">PASS &amp; PLAY</span>
              <span class="menu__sub">{t('menu.pass')}</span>
            </a>
            <a class="menu__item menu__item--half" href={to('/daily')}>
              <span class="menu__label">DAILY</span>
              <span class="menu__sub">{t('home.daily')}</span>
            </a>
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
              <button type="button" class="toggle" aria-pressed={music !== 'off' ? 'true' : 'false'} onClick={cycleMusic}>
                BGM {music.toUpperCase()}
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
