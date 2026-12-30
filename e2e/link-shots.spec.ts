import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { layoutFindings } from './audit';
import { atTheDoor, closeDevices, codeOf, device, host, onTheLine, seatOf } from './helpers';
import type { Line } from './helpers';
import { sizeOf } from './sizes';
import { NO_CLOCK, TOGETHER, along, beginGame, cell, clue, openMenu, pausedSheet, pick, placeAt, placeButton, seatedRoom, setRules, startedRoom, turn } from './table';

/**
 * Pictures of every screen of Link Play at every size, for checking the layout by eye:
 * `e2e/shots/link-<screen>-<project>.png` (not kept in git). Every picture is measured as well.
 *
 * A table of ten is ten browsers on one machine, at seven sizes at once: there is one such
 * table here, and it is used for everything that needs a full table (the lobby, two clues, placing together).
 */

test.afterEach(closeDevices);

/** A phone on its side is 390 pixels high. */
const SHORT = 'phone-land';
/** A form is too long to show at once there. The screens with the board on them are not. */
const FORM = [SHORT];
/** A lobby and a page of rules are too long for any phone. */
const LONG = ['phone', SHORT];

/**
 * A picture of the screen as it stands, and the measurements a picture cannot be trusted with.
 * `scrolls`: the sizes at which this screen may be too long to show at once. Everywhere else it shows
 * everything; where it does not, a second picture shows its lower end.
 */
async function shot(page: Page, info: TestInfo, name: string, scrolls: string[] = []): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const file = (end: string): string => `e2e/shots/link-${name}${end}-${info.project.name}.png`;
  // Moving parts are shown where they come to rest: the board after it has tilted, the target frame unlit.
  await page.screenshot({ path: file(''), animations: 'disabled' });
  // Every screen is measured, and the test goes on to the next one: a run names everything that is wrong, not the first thing.
  expect.soft(await layoutFindings(page, { fits: !scrolls.includes(sizeOf(info)) }), name).toEqual({ scroll: [], small: [], clipped: [], colours: [] });
  const scrollTo = (end: boolean): Promise<boolean> =>
    page.evaluate((toEnd) => {
      const screen = document.querySelector('.screen');
      if (!screen || screen.scrollHeight <= screen.clientHeight + 1) return false;
      screen.scrollTo(0, toEnd ? screen.scrollHeight : 0);
      return true;
    }, end);
  if (await scrollTo(true)) {
    await page.screenshot({ path: file('-end'), animations: 'disabled' });
    await scrollTo(false);
  }
}

/** The cell `dCol` columns and `dRow` rows from `label`, counted towards the middle of the board so it always exists. */
const towardsMiddle = (label: string, dCol: number, dRow: number): string => {
  const row = label.charCodeAt(0) - 65;
  const col = Number(label.slice(1)) - 1;
  return String.fromCharCode(65 + row + (row >= 6 ? -dRow : dRow)) + (col + (col >= 12 ? -dCol : dCol) + 1);
};

/** Where the nine guessers put their first and second pegs, as steps from the target. */
const FIRST: [number, number][] = [[0, 0], [0, 0], [1, 0], [1, 1], [2, 0], [5, 3], [0, 0], [6, 1], [7, 4]];
const SECOND: [number, number][] = [[1, 0], [0, 1], [1, 1], [0, 0], [2, 2], [6, 2], [1, 0], [7, 1], [5, 5]];

/** A full table with the widest name there can be, and a name in Thai. */
const FULL = ['MALI', 'TON', 'WWWWWWWW', 'สมชายใจดี', 'BOSS', 'NAM', 'JAY', 'PIM', 'KEN', 'MINT'];

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const lobby = (page: Page) => heading(page, 'LOBBY');
const retrying = (page: Page) => page.getByText(/กำลังต่อใหม่/);
const back = (menu: Awaited<ReturnType<typeof openMenu>>) => menu.getByRole('button', { name: /BACK/ }).click();
/** The reveal once the pawns have walked: in a first round everybody's total is what the round gave them. */
const walked = async (page: Page): Promise<void> => {
  await expect(heading(page, 'REVEAL')).toBeVisible();
  await expect.poll(async () => (await page.locator('.rrow__total').allInnerTexts()).join(' ')).toBe((await page.locator('.rrow__gain').allInnerTexts()).map((gain) => gain.slice(1)).join(' '));
};

test('shot: a table of ten, from the lobby to the winner, and a second game placing together', async ({ browser }, info) => {
  test.setTimeout(600_000); // ten devices, a lobby and two games
  // BOSS's line is in the test's hand.
  let line!: Line;
  const pages = await seatedRoom(
    browser,
    10,
    async (page, seat) => {
      if (seat !== 4) return;
      line = await onTheLine(page);
      return false;
    },
    FULL,
  );
  const [a, b, c, , boss] = pages as [Page, Page, Page, Page, Page];
  const guessers = pages.slice(1);
  const code = await codeOf(a);
  const lineDown = async (): Promise<void> => {
    line.down(true);
    line.cut();
    await expect(retrying(boss)).toBeVisible();
  };
  const lineUp = async (): Promise<void> => {
    line.down(false);
    await boss.evaluate(() => dispatchEvent(new Event('online')));
    await expect(retrying(boss)).toHaveCount(0);
  };

  // A full lobby, and one of the ten has lost the line: BOSS is told over the table, the others on BOSS's seat.
  await lineDown();
  for (const page of [a, b]) await expect(seatOf(page, 'BOSS')).toContainText('OFFLINE');
  await shot(a, info, 'lobby-host', LONG);
  await shot(b, info, 'lobby-guest', LONG);
  await shot(boss, info, 'lobby-retrying', LONG);
  await lineUp();
  await expect(seatOf(a, 'BOSS')).not.toContainText('OFFLINE');

  // The host is asked before a seat is emptied, on the seat itself. Turning to something else takes the question back.
  await a.getByRole('button', { name: /PIM/ }).click();
  await expect(a.getByRole('button', { name: /PIM/ })).toContainText('แตะซ้ำเพื่อเชิญออก');
  await shot(a, info, 'lobby-ask', LONG);
  await a.getByRole('heading', { name: 'PLAYERS' }).click();
  await expect(a.getByRole('button', { name: /PIM/ })).not.toContainText('แตะซ้ำ');

  // A guest may read the rules, not change them; and draws a character like anybody else.
  await b.getByRole('link', { name: /RULES/ }).click();
  await expect(heading(b, 'RULES')).toBeVisible();
  await shot(b, info, 'rules-guest', LONG);
  await b.goto(`/#/r/${code}/peg`);
  await expect(heading(b, 'CHARACTER')).toBeVisible();
  await shot(b, info, 'lobby-peg', FORM);
  await b.goto(`/#/r/${code}`);
  await expect(lobby(b)).toBeVisible();

  // The game: no clock, the pictures take their time.
  await beginGame(pages, NO_CLOCK, 'MALI');

  // The caller's desk, and the board of everybody who waits for the caller.
  await shot(a, info, 'desk-pick', FORM);
  await shot(b, info, 'wait-pick');
  const target = await pick(a, 2);
  await a.getByLabel(/คำใบ้ที่ 1/).fill('ทะเล');
  await shot(a, info, 'desk-clue1', FORM);
  await a.getByRole('button', { name: /ส่งคำใบ้/ }).click();

  // Placing in turn: whose turn it is, the caller with the target in sight, and somebody further down the line.
  await expect(turn(b)).toContainText('TON');
  await cell(b, target).click();
  await shot(b, info, 'turn');
  await shot(a, info, 'caller');
  await shot(c, info, 'wait-turn');
  const hostMenu = await openMenu(a);
  await shot(a, info, 'menu-host');
  await back(hostMenu);
  const guestMenu = await openMenu(c);
  await shot(c, info, 'menu-guest');
  await back(guestMenu);

  // BOSS's line goes down in the middle of the game: everybody else reads it in the list of players.
  await lineDown();
  await shot(boss, info, 'retrying');
  const offMenu = await openMenu(c);
  await expect(offMenu.getByText('OFFLINE')).toBeVisible();
  await shot(c, info, 'menu-offline');
  await back(offMenu);
  await shot(a, info, 'caller-offline');
  await lineUp();

  await placeButton(b).click();
  for (let g = 1; g < 9; g++) await placeAt(guessers[g]!, towardsMiddle(target, ...FIRST[g]!));

  // The second clue is written with the first one in sight, and the nine pegs it brought.
  await a.getByLabel(/คำใบ้ที่ 2/).fill('น้ำตื้น ใส');
  await shot(a, info, 'desk-clue2', FORM);
  await a.getByRole('button', { name: /ส่งคำใบ้/ }).click();
  for (let g = 0; g < 9; g++) await placeAt(guessers[g]!, towardsMiddle(target, ...SECOND[g]!));

  // The reveal: the host moves the table on, the others wait. Ten players with two pegs each are the longest list there is.
  for (const page of [a, b]) await walked(page);
  await shot(a, info, 'reveal-host');
  await expect(a.getByRole('button', { name: /NEXT ROUND/ })).toBeInViewport({ ratio: 0.95 });
  await shot(b, info, 'reveal-guest');
  for (const page of [a, b]) await expect(page.getByRole('button', { name: /LEAVE/ })).toBeInViewport({ ratio: 0.95 });

  // The host ends the game from the board of the second round.
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(turn(a)).toContainText('TON');
  const menu = await openMenu(a);
  await menu.getByRole('button', { name: /END GAME/ }).click();
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  for (const page of [a, b]) await expect(heading(page, /WINNER|GAME OVER/)).toBeVisible();
  await shot(a, info, 'over-host', FORM);
  await shot(b, info, 'over-guest', FORM);

  // The same table plays again, placing together: nobody waits for a turn, and no peg is seen before the last one is in.
  await a.getByRole('button', { name: /PLAY AGAIN/ }).click();
  await expect(lobby(a)).toBeVisible();
  await beginGame(pages, TOGETHER, 'MALI');
  const again = await pick(a);
  await clue(a, 1, 'ทะเล');
  await expect(turn(c)).toContainText('ทุกคนปักหมากตัวที่ 1');
  await shot(c, info, 'together-turn');
  await placeAt(b, towardsMiddle(again, 1, 1));
  await expect(b.getByRole('button', { name: 'B ย้าย' })).toBeVisible();
  await shot(b, info, 'placed');
  await shot(a, info, 'together-caller');
});

test('shot: a watcher, a round called off, and a game that waits', async ({ browser }, info) => {
  test.slow(); // five devices
  // Two clues, and a clock on every turn: the longer one, for a machine that is drawing many tables at once.
  const [a, b, c, d] = (await startedRoom(browser, 4, { จับเวลาต่อตา: '60S' })) as [Page, Page, Page, Page];
  const target = await pick(a);
  await clue(a, 1, 'ทะเล');

  const w = await device(browser);
  await w.goto(`/${new URL(a.url()).hash}`);
  await w.getByRole('button', { name: /WATCH ONLY/ }).click();
  await expect(w.getByText('WATCHING')).toBeVisible();
  await expect(turn(w)).toContainText('TON');
  await shot(w, info, 'watch');

  await placeAt(b, target);
  await placeAt(c, along(target, 1));
  await placeAt(d, along(target, 2));
  await clue(a, 2, 'น้ำตื้น ใส');
  for (const page of [b, c, d]) await placeAt(page, along(target, 1));
  await expect(heading(w, 'REVEAL')).toBeVisible();
  await shot(w, info, 'reveal-watch');

  // TON is to call next, and leaves instead: there is no colour to show.
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  const menu = await openMenu(b);
  await menu.getByRole('button', { name: /LEAVE/ }).click();
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อออก/ }).click();
  await expect(c.getByText('รอบนี้ยกเลิก ไม่มีใครได้แต้ม')).toBeVisible();
  await shot(c, info, 'reveal-off');

  // FAH calls. The lines of all but one player go down: the game waits.
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(heading(c, 'CALLER')).toBeVisible();
  await d.close();
  const address = c.url();
  const pocket = c.context();
  await c.close();
  for (const page of [a, w]) await expect(pausedSheet(page)).toBeVisible();
  await shot(a, info, 'paused-host');
  await shot(w, info, 'paused-watch');
  const back = await pocket.newPage();
  await back.goto(address);
  await expect(pausedSheet(a)).toHaveCount(0);
  await a.close();
  await expect(pausedSheet(back)).toBeVisible();
  await shot(back, info, 'paused-guest', FORM);
});

test('shot: the way into a room, a player who is removed, and the first screen with a room to go back to', async ({ browser }, info) => {
  test.slow();
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);

  // Link Play as a friend meets it, with a name and the room's code typed in. Then the door of the room, reached by its link.
  const b = await device(browser);
  await atTheDoor(b, code, 'TON');
  await shot(b, info, 'home', FORM);
  await b.goto(`/#/r/${code}`);
  await expect(b.getByRole('button', { name: /JOIN ROOM/ })).toBeVisible();
  await b.getByLabel(/ชื่อ/).fill('TON');
  await shot(b, info, 'door', FORM);
  await b.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(lobby(b)).toBeVisible();

  // The host empties the seat: whoever sat there is told.
  await a.getByRole('button', { name: /TON/ }).click();
  await a.getByRole('button', { name: /TON/ }).click();
  await expect(b.getByText(/ถูกเชิญออก/)).toBeVisible();
  await shot(b, info, 'removed', FORM);

  // Leaving the lobby by the address bar keeps the seat: the first screen offers the way back.
  await a.goto('/#/');
  await expect(a.getByRole('link', { name: new RegExp(`REJOIN ${code}`) })).toBeVisible();
  await shot(a, info, 'first-rejoin');

  // A game begun on this device as well: both can be gone back to.
  await a.goto('/#/setup');
  await a.getByRole('button', { name: /START/ }).click();
  await a.goto('/#/');
  await expect(a.getByRole('link', { name: /CONTINUE/ })).toBeVisible();
  await expect(a.getByRole('link', { name: /REJOIN/ })).toBeVisible();
  await shot(a, info, 'first-both');
});
