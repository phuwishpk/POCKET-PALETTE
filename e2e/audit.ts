import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface Findings {
  /** The page or the screen scrolls where it should not. */
  scroll: string[];
  /** Controls a fingertip cannot hit: smaller than 44 x 44 CSS pixels. */
  small: string[];
  /** Text that does not fit its box across, or that a box further out cuts off. */
  clipped: string[];
  /** Colours outside the palette on anything but the colour board itself. */
  colours: string[];
}

/**
 * What a picture cannot be trusted to show, measured on the page as it stands:
 * nothing scrolls sideways, every control is big enough for a finger, no line of text is cut
 * (by its own box, or by a box round it that hides what sticks out), and the interface keeps
 * to its five colours. `fits` also forbids scrolling down: the screens a game is played on
 * show everything at once.
 */
export async function layoutFindings(page: Page, o: { fits?: boolean } = {}): Promise<Findings> {
  return page.evaluate(({ fits }) => {
    // INK, MOSS, LEAF, GLASS, GLINT.
    const PALETTE = ['22, 41, 28', '47, 87, 56', '143, 174, 69', '203, 220, 122', '238, 244, 196'];
    const found: Findings = { scroll: [], small: [], clipped: [], colours: [] };

    const name = (el: Element): string => {
      const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
      const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28);
      return `${el.tagName.toLowerCase()}${cls} "${text}"`;
    };
    const shown = (el: Element): boolean => el.checkVisibility({ visibilityProperty: true });

    // Scrolling.
    const doc = document.documentElement;
    if (doc.scrollWidth > innerWidth || doc.scrollHeight > innerHeight) found.scroll.push(`the document is ${doc.scrollWidth}x${doc.scrollHeight} in a window of ${innerWidth}x${innerHeight}`);
    for (const screen of document.querySelectorAll('.screen')) {
      if (screen.scrollWidth > screen.clientWidth) found.scroll.push(`the screen is ${screen.scrollWidth} wide in ${screen.clientWidth}`);
      if (fits && screen.scrollHeight > screen.clientHeight) found.scroll.push(`the screen is ${screen.scrollHeight} tall in ${screen.clientHeight}`);
    }

    // Open dialogs sit over the page: only what is in them can be reached.
    const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;

    // The boxes that hide what sticks out of them (a box that scrolls hides nothing: it can be scrolled).
    const hidden = (how: string): boolean => how === 'hidden' || how === 'clip';
    const hiders = new Map<Element, { x: boolean; y: boolean; box: DOMRect } | null>();
    const hiding = (el: Element): { x: boolean; y: boolean; box: DOMRect } | null => {
      let known = hiders.get(el);
      if (known === undefined) {
        const style = getComputedStyle(el);
        const x = hidden(style.overflowX);
        const y = hidden(style.overflowY);
        known = x || y ? { x, y, box: el.getBoundingClientRect() } : null;
        hiders.set(el, known);
      }
      return known;
    };
    // The box an element is laid out in: only the boxes on this chain can cut it.
    const holder = (el: Element): Element | null => {
      const position = getComputedStyle(el).position;
      if (position === 'fixed') return null;
      return position === 'absolute' && el instanceof HTMLElement ? el.offsetParent : el.parentElement;
    };
    /** The box that cuts `box` off, if one does. A box that leaves nothing of it in sight has put it away, not cut it. */
    const cutBy = (el: Element, box: DOMRect): Element | null => {
      for (let up = holder(el); up !== null && top.contains(up); up = holder(up)) {
        const style = getComputedStyle(up);
        if (style.overflowY === 'auto' && up.scrollHeight > up.clientHeight + 1 && !up.classList.contains('screen')) {
          // A list with more in it than it shows: a line of it is scrolled into sight, whatever box is further out.
          const list = up.getBoundingClientRect();
          if (box.top >= list.bottom - 1 || box.bottom <= list.top + 1) return null;
        }
        const hides = hiding(up);
        if (hides === null) continue;
        const frame = hides.box;
        if (box.right <= frame.left + 1 || box.left >= frame.right - 1 || box.bottom <= frame.top + 1 || box.top >= frame.bottom - 1) return null;
        if (hides.x && (box.left < frame.left - 1 || box.right > frame.right + 1)) return up;
        if (hides.y && (box.top < frame.top - 1 || box.bottom > frame.bottom + 1)) return up;
      }
      return null;
    };

    // Touch targets. Two surfaces are left out: the colour cells (where they are small, the D-pad and
    // loupe stand in for them) and the dots of the drawing grid (painted by dragging; a wrong dot is one tap to undo).
    for (const el of top.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"]')) {
      if (!shown(el) || el.closest('.cells, .canvas')) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) found.small.push(`${name(el)} is ${Math.round(box.width)}x${Math.round(box.height)}`);
    }

    for (const el of top.querySelectorAll('*')) {
      if (!shown(el)) continue;
      const style = getComputedStyle(el);

      // Text cut off across (an ellipsis, a hidden end) or spilling out of its box.
      const ownText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '');
      // (A box one pixel wide is text kept for screen readers only. Words in a drawing have no box to spill out of.)
      if (ownText && !(el instanceof SVGElement) && style.display !== 'inline' && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1) {
        found.clipped.push(`${name(el)} needs ${el.scrollWidth} and has ${el.clientWidth}`);
      }
      // Text whose own box is whole, but sticks out of a box round it that hides what sticks out.
      if (ownText) {
        const box = el.getBoundingClientRect();
        const by = box.width > 1 && box.height > 1 ? cutBy(el, box) : null;
        if (by !== null) found.clipped.push(`${name(el)} is cut off by ${name(by)}`);
      }

      // Colours. A background set on the element itself is a colour of the board (a cell, a swatch).
      const paints = (what: string, value: string): void => {
        const rgb = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(value);
        if (!rgb) {
          if (value !== 'none' && value !== 'transparent') found.colours.push(`${name(el)} ${what} ${value}`);
          return;
        }
        if (rgb[4] === '0') return;
        if (!PALETTE.includes(`${rgb[1]}, ${rgb[2]}, ${rgb[3]}`)) found.colours.push(`${name(el)} ${what} ${value}`);
      };
      const ownBackground = (el.getAttribute('style') ?? '').includes('background');
      if (ownText || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) paints('text', style.color);
      if (!ownBackground) paints('background', style.backgroundColor);
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
        if (parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none') paints(`border-${side.toLowerCase()}`, style[`border${side}Color`]);
      }
      if (el instanceof SVGGeometryElement) paints('fill', style.fill);
    }
    return found;
  }, o);
}

/** Fails with the list of what is wrong, named by element. */
export async function expectSoundLayout(page: Page, o: { fits?: boolean } = {}): Promise<void> {
  expect(await layoutFindings(page, o)).toEqual({ scroll: [], small: [], clipped: [], colours: [] });
}
