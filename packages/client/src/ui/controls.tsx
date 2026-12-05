import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { go, to } from '../router';

const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

export function Chip({ kind = 'line', thai = false, children }: { kind?: 'line' | 'solid' | 'moss' | 'leaf'; thai?: boolean; children: ComponentChildren }) {
  return <span class={cx('chip', kind !== 'line' && `chip--${kind}`, thai && 'chip--thai')}>{children}</span>;
}

const TURN = { right: 0, down: 90, left: 180, up: -90 } as const;

/** A pixel arrow, 7 x 9 units, in the current text colour. */
export function Arrow({ dir = 'right', blink = false }: { dir?: keyof typeof TURN; blink?: boolean }) {
  const style = `flex:none;transform:rotate(${TURN[dir]}deg)${blink ? ';animation:pp-blink 1s steps(1) infinite' : ''}`;
  return (
    <svg aria-hidden="true" width="14" height="18" viewBox="0 0 7 9" shape-rendering="crispEdges" style={style}>
      <path d="M0 0h2v1h2v2h2v1h1v1h-1v1h-2v2h-2v1h-2z" fill="currentColor" />
    </svg>
  );
}

/** A button, or a link styled as one when `href` is given. A disabled link becomes a disabled button. */
export function Btn(p: {
  kind?: 'solid' | 'line';
  big?: boolean;
  raised?: boolean;
  thai?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  href?: string;
  label?: string;
  class?: string;
  /** The button makes its own sound: leave out the tap every button gets. */
  quiet?: boolean;
  children: ComponentChildren;
}) {
  const cls = cx('btn', p.kind === 'solid' && 'btn--solid', p.big && 'btn--big', p.raised && 'btn--raised', p.thai && 'btn--thai', p.class);
  const quiet = p.quiet ? '' : undefined;
  if (p.href !== undefined && !p.disabled) {
    return (
      <a class={cls} href={p.href} aria-label={p.label} data-quiet={quiet} onClick={p.onClick}>
        {p.children}
      </a>
    );
  }
  return (
    <button type="button" class={cls} disabled={p.disabled} aria-label={p.label} data-quiet={quiet} onClick={p.onClick}>
      {p.children}
    </button>
  );
}

/**
 * A button for what cannot be taken back. The first press only asks (`sure` takes the place of what
 * the button shows); the second does it. Turning to anything else takes the question back.
 * `plain` leaves the looks to `class`: the button is then marked `data-asked` while it asks.
 */
export function Twice(p: { sure: ComponentChildren; onDo: () => void; label?: string; class?: string; plain?: boolean; disabled?: boolean; children: ComponentChildren }) {
  const [asked, setAsked] = useState(false);
  const self = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!asked) return;
    const elsewhere = (e: Event): void => {
      if (!(e.target instanceof Node) || !self.current?.contains(e.target)) setAsked(false);
    };
    // Not every browser gives a pressed button the focus: a press anywhere else is watched for as well.
    document.addEventListener('pointerdown', elsewhere, true);
    document.addEventListener('focusin', elsewhere, true);
    return () => {
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('focusin', elsewhere, true);
    };
  }, [asked]);

  const press = (): void => {
    setAsked(!asked);
    if (asked) p.onDo();
  };
  const cls = p.plain ? p.class : cx('btn', asked && 'btn--asked', asked && 'btn--thai', p.class);
  return (
    <button type="button" ref={self} class={cls} data-asked={asked ? '' : undefined} disabled={p.disabled} aria-label={asked ? undefined : p.label} onClick={press}>
      {asked ? p.sure : p.children}
    </button>
  );
}

export function Stepper(p: { value: number | string; label: string; onDec: () => void; onInc: () => void; canDec: boolean; canInc: boolean; size?: 'md' | 'lg' }) {
  return (
    <div class={cx('stepper', p.size === 'lg' && 'stepper--lg')} role="group" aria-label={p.label}>
      <button type="button" class="stepper__btn" aria-label={`${t('less')} ${p.label}`} disabled={!p.canDec} onClick={p.onDec}>
        -
      </button>
      <output class="stepper__value" aria-live="polite">
        {p.value}
      </output>
      <button type="button" class="stepper__btn" aria-label={`${t('more')} ${p.label}`} disabled={!p.canInc} onClick={p.onInc}>
        +
      </button>
    </div>
  );
}

/** One choice out of a few, as a row of toggle buttons. */
export function Segmented<T extends string | number>(p: {
  label: string;
  value: T;
  options: { value: T; text: string; thai?: boolean }[];
  onPick: (value: T) => void;
  disabled?: boolean;
  /** Stretch across the row, every choice the same width. */
  fill?: boolean;
}) {
  return (
    <div class={cx('seg', p.disabled && 'seg--locked', p.fill && 'seg--fill')} role="group" aria-label={p.label}>
      {p.options.map((o) => (
        <button
          type="button"
          class={cx('seg__btn', o.thai && 'seg__btn--thai')}
          aria-pressed={o.value === p.value ? 'true' : 'false'}
          disabled={p.disabled}
          onClick={() => p.onPick(o.value)}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

/** Title bar with an optional back button. Escape goes back too. `end` sits at the far side. */
export function ScreenHeader({ title, sub, back, end }: { title: string; sub?: string; back?: string; end?: ComponentChildren }) {
  useEffect(() => {
    if (back === undefined) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !e.defaultPrevented) go(back);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [back]);

  return (
    <header class="head">
      {back !== undefined && (
        <a class="head__back" href={to(back)} aria-label={t('back')}>
          <Arrow dir="left" />
        </a>
      )}
      <h1 class="head__title">{title}</h1>
      {sub !== undefined && <span class="head__sub">{sub}</span>}
      {end !== undefined && <span class="head__end">{end}</span>}
    </header>
  );
}

/** A labelled setting: name and hint on the left, its control on the right. */
export function Row({ label, hint, children }: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="row">
      <div class="row__text">
        <span class="row__label">{label}</span>
        {hint !== undefined && <span class="row__hint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/** Countdown bar: `left` of `total` ticks still filled. */
export function Ticks({ total, left, label }: { total: number; left: number; label: string }) {
  return (
    <div class="ticks" role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <span class={cx('ticks__tick', i < left && 'ticks__tick--on')} />
      ))}
    </div>
  );
}

/** The scoring rings around a target: BULL in the middle, NEAR around it, FAR outside. */
export function RingDiagram({ bull, near, far }: { bull: number; near: number; far: number }) {
  return (
    <div class="rings" role="img" aria-label={`BULL ${bull}, NEAR ${near}, FAR ${far}`}>
      {Array.from({ length: 25 }, (_, i) => {
        const d = Math.max(Math.abs((i % 5) - 2), Math.abs(Math.floor(i / 5) - 2));
        return <span class={`rings__cell rings__cell--${d}`}>{d === 0 ? bull : d === 1 ? near : far}</span>;
      })}
    </div>
  );
}
