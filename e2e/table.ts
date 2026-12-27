import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { codeOf, device, guest, host, seats } from './helpers';

/**
 * A game under way in a room: the devices round the table, what the server tells each of them,
 * what each of them plays aloud, and the presses a round is made of.
 */

export const NAMES = ['MALI', 'TON', 'FAH', 'BOSS', 'NAM', 'JAY', 'PIM', 'KEN', 'ARM', 'MINT'] as const;

/** The choices of the rules screen, by the name of their group. */
export type Picks = Record<string, string>;

/** No clock: a test decides when a turn is over. */
export const NO_CLOCK: Picks = { จับเวลาต่อตา: 'OFF' };
export const ONE_CLUE: Picks = { คำใบ้ต่อรอบ: '1' };
export const TOGETHER: Picks = { ลำดับปักหมาก: 'พร้อมกัน' };
export const NO_SHARING: Picks = { ปักซ้ำช่องเดียวกัน: 'ห้ามซ้ำ' };

const heard = new WeakMap<Page, string[]>();

/** Keep everything the game server sends this page. Call it before the page opens the game. */
export function listen(page: Page): Page {
  const got: string[] = [];
  heard.set(page, got);
  page.on('websocket', (line) =>
    line.on('framereceived', (frame) => {
      if (typeof frame.payload === 'string') got.push(frame.payload);
    }),
  );
  return page;
}

/** Every message the game server has sent a page that is being listened to, oldest first. */
export function framesOf(page: Page): string[] {
  const got = heard.get(page);
  if (!got) throw new Error('nobody listened to this page');
  return got;
}

interface Told {
  t: string;
  view?: { phase: string; round: { target: number | null; options: number[] | null } | null };
}

/** The tables a page was shown, in order. */
export const tablesIn = (frames: readonly string[]): NonNullable<Told['view']>[] =>
  frames.map((raw) => JSON.parse(raw) as Told).flatMap((told) => (told.t === 'view' && told.view ? [told.view] : []));

/**
 * The messages that give away what only the caller may know before the reveal: the target,
 * the three colours to choose from, or the seed the next ones are drawn with (never, to anybody).
 */
export function leaks(frames: readonly string[]): string[] {
  return frames.filter((raw) => {
    if (raw.includes('"seed"')) return true;
    const told = JSON.parse(raw) as Told;
    if (told.t !== 'view' || !told.view) return /"(target|options)"/.test(raw);
    if (told.view.phase === 'reveal' || told.view.phase === 'gameover') return false;
    return /"target":\s*\d|"options":\s*\[/.test(raw) || (told.view.round !== null && (told.view.round.target !== null || told.view.round.options !== null));
  });
}

/**
 * Stand in for the device's loudspeaker. Call it before the page opens the game.
 * Every beep the game starts from then on is kept, by its pitch in Hz.
 */
export async function quiet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const beeps: number[] = [];
    (window as unknown as { beeps: number[] }).beeps = beeps;
    const node = { connect: (to: unknown) => to };
    class Speaker {
      state = 'running';
      currentTime = 0;
      destination = node;
      resume(): Promise<void> {
        return Promise.resolve();
      }
      createGain(): unknown {
        return { ...node, gain: { setValueAtTime() {} } };
      }
      createOscillator(): unknown {
        const pitch = { value: 0 };
        return { ...node, type: 'square', frequency: pitch, start: () => beeps.push(pitch.value), stop() {} };
      }
    }
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: Speaker });
  });
}

/** The pitches of the beeps a quiet page has played so far. */
export const beepsOf = (page: Page): Promise<number[]> => page.evaluate(() => (window as unknown as { beeps: number[] }).beeps);

/** The top note of the jingle for the reveal, and the one only the winner's jingle reaches. */
export const REVEAL_NOTE = 784;
export const WIN_NOTE = 1047;

/** Set rules from the lobby, as its host does: on the rules screen. */
export async function setRules(page: Page, picks: Picks): Promise<void> {
  await page.getByRole('link', { name: /RULES/ }).click();
  for (const [group, choice] of Object.entries(picks)) {
    const button = page.getByRole('group', { name: group, exact: true }).getByRole('button', { name: choice, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByRole('link', { name: /OK/ }).click();
  await expect(page.getByRole('heading', { name: 'LOBBY' })).toBeVisible();
}

/**
 * A room of `n` players in its lobby: their pages in seating order, the host first. Every page is
 * listened to, unless `prepare` (called for each device before it opens the game, with its seat
 * counted from 0) says by returning false that it has put something of its own on that device's line.
 * `names`: who sits where, MALI and friends if not said.
 */
export async function seatedRoom(browser: Browser, n: number, prepare?: (page: Page, seat: number) => Promise<boolean | void>, names: readonly string[] = NAMES): Promise<Page[]> {
  const pages: Page[] = [];
  for (let seat = 0; seat < n; seat++) {
    const page = await device(browser);
    if ((await prepare?.(page, seat)) !== false) listen(page);
    pages.push(page);
  }
  const a = pages[0]!;
  await host(browser, names[0]!, a);
  const code = await codeOf(a);
  for (let seat = 1; seat < n; seat++) await guest(browser, code, names[seat]!, pages[seat]);
  await expect(seats(a)).toHaveCount(n);
  return pages;
}

/** From the lobby: the host (the first page, called `caller`) sets the rules and starts the game, and calls its first round. */
export async function beginGame(pages: readonly Page[], picks: Picks, caller: string): Promise<void> {
  const a = pages[0]!;
  if (Object.keys(picks).length > 0) await setRules(a, picks);
  await a.getByRole('button', { name: /START GAME/ }).click();
  await expect(a.getByRole('heading', { name: 'CALLER' })).toBeVisible();
  for (const page of pages.slice(1)) await expect(turn(page)).toContainText(caller);
}

/** A room of `n` players whose game has just begun: `seatedRoom`, then `beginGame`. */
export async function startedRoom(
  browser: Browser,
  n: number,
  picks: Picks = {},
  prepare?: (page: Page, seat: number) => Promise<boolean | void>,
  names: readonly string[] = NAMES,
): Promise<Page[]> {
  const pages = await seatedRoom(browser, n, prepare, names);
  await beginGame(pages, picks, names[0]!);
  return pages;
}

/** The line that says whose move it is. */
export const turn = (page: Page) => page.getByTestId('turn');

/** A cell of the colour board, by its label. */
export const cell = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true });

/** The button that puts the aimed peg in. */
export const placeButton = (page: Page) => page.getByRole('button', { name: /^A / });

/** Pegs standing on the colour board: not the one being aimed, not the pawns on the score track. */
export const placedPegs = (page: Page) => page.locator('.bpeg:not(.bpeg--ghost):not(.bpeg--pawn)');

/** Aim at a cell and put the peg in. */
export async function placeAt(page: Page, label: string): Promise<void> {
  await cell(page, label).click();
  await placeButton(page).click();
}

/** At the caller's desk: take colour `n` of the three and confirm it. Says which cell it is. */
export async function pick(page: Page, n: 1 | 2 | 3 = 1): Promise<string> {
  const option = page.getByRole('button', { name: new RegExp(`เลือกสีหมายเลข ${n}`) });
  const label = await page.getByTestId(`option-${n}`).innerText();
  expect(label).toMatch(/^[A-L]\d{1,2}$/);
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /ยืนยัน/ }).click();
  await expect(page.getByTestId('target')).toHaveText(label);
  return label;
}

/** At the caller's desk: type clue `n` and send it. */
export async function clue(page: Page, n: 1 | 2, text: string): Promise<void> {
  await page.getByLabel(new RegExp(`คำใบ้ที่ ${n}`)).fill(text);
  await page.getByRole('button', { name: /ส่งคำใบ้/ }).click();
}

/** The cell `by` columns along the same row, stepping back from the edge of the board instead of over it. */
export function along(label: string, by: 1 | 2): string {
  const column = Number(label.slice(1));
  return `${label[0]}${column + by <= 24 ? column + by : column - by}`;
}

/** A cell that is none of `taken`, nor within two cells of any of them. */
export function farFrom(...taken: string[]): string {
  const far = (label: string): boolean =>
    taken.every((other) => Math.abs(label.charCodeAt(0) - other.charCodeAt(0)) > 2 || Math.abs(Number(label.slice(1)) - Number(other.slice(1))) > 2);
  for (const label of ['A1', 'L24', 'A24', 'L1', 'F12']) if (far(label)) return label;
  throw new Error('no cell is far from all of them');
}

/** The game menu of the placing screen. */
export async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'เมนู' }).click();
  const menu = page.getByRole('dialog', { name: 'เมนู' });
  await expect(menu).toBeVisible();
  return menu;
}

/** The sheet laid over the table while the game waits for players. */
export const pausedSheet = (page: Page) => page.getByRole('dialog', { name: 'PAUSED' });

/**
 * The end screen is headed by one word or two, in the largest letters of the game: they stay inside
 * the block they head, neither leaving the screen nor running into what stands beside them,
 * and they are still the letters of a heading (32 pixels or more) on the smallest screen.
 */
export async function endHeadingFits(page: Page): Promise<void> {
  const sides = (selector: string): Promise<{ left: number; right: number; letters: number }> =>
    page.locator(selector).evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return { left, right, letters: parseFloat(getComputedStyle(el).fontSize) };
    });
  const [title, head] = [await sides('.over__title'), await sides('.over__head')];
  expect(title.left).toBeGreaterThanOrEqual(head.left - 0.5);
  expect(title.right).toBeLessThanOrEqual(head.right + 0.5);
  expect(title.letters).toBeGreaterThanOrEqual(32);
}

