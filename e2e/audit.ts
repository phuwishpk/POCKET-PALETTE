import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface Findings {
  /** The page or the screen scrolls where it should not. */
  scroll: string[];
  /** Controls a fingertip cannot hit: smaller than 44 x 44 CSS pixels. */
  small: string[];
  /** Text that does not fit its box across. */
  clipped: string[];
  /** Colours outside the palette on anything but the colour board itself. */
  colours: string[];
}

/**
 * What a picture cannot be trusted to show, measured on the page as it stands:
 * nothing scrolls sideways, every control is big enough for a finger, no line of text is cut,
 * and the interface keeps to its five colours. `fits` also forbids scrolling down:
 * the screens a game is played on show everything at once.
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
      // (A box one pixel wide is text kept for screen readers only.)
      if (ownText && style.display !== 'inline' && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1) {
        found.clipped.push(`${name(el)} needs ${el.scrollWidth} and has ${el.clientWidth}`);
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
