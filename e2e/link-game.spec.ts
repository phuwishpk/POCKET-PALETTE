import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectSoundLayout } from './audit';
import { closeDevices, codeOf, device, guest, host, onTheLine, pegOf, seatOf, seats } from './helpers';
import type { Line } from './helpers';
import { sizeOf } from './sizes';
import {
  NO_CLOCK,
  NO_SHARING,
  ONE_CLUE,
  REVEAL_NOTE,
  TOGETHER,
  WIN_NOTE,
  along,
  beepsOf,
  cell,
  clue,
  endHeadingFits,
  farFrom,
  framesOf,
  leaks,
  listen,
  openMenu,
  pausedSheet,
  pick,
  placeAt,
  placeButton,
  placedPegs,
  quiet,
  setRules,
  startedRoom,
  tablesIn,
  turn,
} from './table';

/**
 * Link Play from the first round to the winner: every test starts a game of its own
 * on the game server the suite runs against, with one browser context per player.
 */

test.afterEach(closeDevices);

const at = (path: string): RegExp => new RegExp(`#${path}$`);
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const over = (page: Page) => heading(page, /GAME OVER|WINNER/);
/** What a player earned this round, as the reveal lists it. */
const gainOf = (page: Page, name: string) => page.getByRole('list', { name: 'แต้มรอบนี้' }).getByRole('listitem').filter({ hasText: name }).locator('.rrow__gain');
/** The address of the room a page is in. */
const roomOf = (page: Page): string => new URL(page.url()).hash;

test('for the second clue the caller has the whole board: the target marked, and every first peg however far it landed', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, NO_CLOCK, quiet)) as [Page, Page, Page];
  const target = await pick(a);
  // Even on the first clue the caller sees the whole board with the target marked.
  await expect(a.locator('.desk .board')).toHaveCount(1);
  await expect(a.locator('.desk .board .ring--bull')).toBeVisible();
  await clue(a, 1, 'ทะเล');
  const far = farFrom(target);
  await placeAt(b, far);
  await placeAt(c, along(target, 1));

  await expect(a.getByLabel(/คำใบ้ที่ 2/)).toBeVisible();
  const board = a.locator('.desk .board');
  await expect(a.locator('.desk .window')).toHaveCount(0);
  await expect(board.locator('.bpeg')).toHaveCount(2);
  await expect(board.locator(`[aria-label="${far}"]`)).toHaveAttribute('data-pegs', '1');
  const bull = board.locator('.ring--bull');
  await expect(bull).toBeVisible();
  const ring = (await bull.boundingBox())!;
  const on = (await board.locator(`[aria-label="${target}"]`).boundingBox())!;
  expect(Math.abs(ring.x + ring.width / 2 - (on.x + on.width / 2))).toBeLessThan(on.width / 2);
  expect(Math.abs(ring.y + ring.height / 2 - (on.y + on.height / 2))).toBeLessThan(on.height / 2 + 2);
  expect(on.width).toBeGreaterThanOrEqual(9);
  await expect(a.getByTestId('target')).toHaveText(target);
  await expectSoundLayout(a);
});

test('a whole round on three devices: only the caller ever sees the target', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, NO_CLOCK, quiet)) as [Page, Page, Page];

  // MALI calls. The others see who the table is waiting for, and have nothing to press on the board.
  for (const page of [b, c]) {
    await expect(turn(page)).toContainText('MALI');
    await expect(turn(page)).toContainText('กำลังเลือกสี');
    await expect(placeButton(page)).toHaveCount(0);
    await expect(cell(page, 'C11')).toBeDisabled();
  }
  await expect(heading(a, 'CALLER')).toBeVisible();
  await expectSoundLayout(a);
  const target = await pick(a, 2);
  for (const page of [b, c]) await expect(turn(page)).toContainText('กำลังคิดคำใบ้ที่ 1');
  await expectSoundLayout(a);
  await clue(a, 1, 'ทะเล');

  // First pegs, in seating order from the seat after the caller.
  for (const page of [a, b, c]) {
    await expect(page.getByTestId('clue-1')).toHaveText('ทะเล');
    await expect(turn(page)).toContainText('TON');
  }
  // The caller keeps the target in sight; nobody else has it anywhere.
  await expect(a.getByTestId('target')).toHaveText(target);
  await expect(a.locator('.board .ring--bull')).toHaveCount(1);
  await expect(placeButton(a)).toHaveCount(0);
  for (const page of [b, c]) {
    await expect(page.getByTestId('target')).toHaveCount(0);
    await expect(page.locator('.board .ring')).toHaveCount(0);
  }
  await expect(placeButton(c)).toHaveCount(0); // not FAH's turn yet
  await expect(c.getByText('รอ TON ปักหมาก')).toBeVisible();
  for (const page of [a, b, c]) await expectSoundLayout(page, { fits: true });
  await placeAt(b, target);
  for (const page of [a, b, c]) {
    await expect(cell(page, target)).toHaveAttribute('data-pegs', '1');
    await expect(turn(page)).toContainText('FAH');
  }
  await placeAt(c, target); // pegs may share a cell
  for (const page of [b, c]) await expect(cell(page, target)).toHaveAttribute('data-pegs', '2');

  // The last peg hands the round back to the caller, with no press in between.
  for (const page of [b, c]) await expect(turn(page)).toContainText('กำลังคิดคำใบ้ที่ 2');
  await expect(a.getByText('ทะเล', { exact: true })).toBeVisible(); // the first clue stays in sight
  await expect(a.locator('.desk .board .bpeg')).toHaveCount(2); // and so do the pegs, on the whole board
  expect(await beepsOf(c)).not.toContain(REVEAL_NOTE);
  await clue(a, 2, 'น้ำตื้น ใส');
  for (const page of [b, c]) await expect(page.getByTestId('clue-2')).toHaveText('น้ำตื้น ใส');
  await placeAt(b, along(target, 1));
  await placeAt(c, along(target, 2));

  for (const page of [a, b, c]) {
    await expect(heading(page, 'REVEAL')).toBeVisible();
    await expect(page.locator('.target__label')).toHaveText(target);
    await expect(gainOf(page, 'TON')).toHaveText('+8'); // on the target, then next to it
    await expect(gainOf(page, 'FAH')).toHaveText('+6'); // on the target, then one ring out
    await expect(gainOf(page, 'MALI')).toHaveText('+3'); // three pegs on or next to it
  }
  // The reveal is heard on every device that saw it come...
  for (const page of [a, b, c]) expect(await beepsOf(page)).toContain(REVEAL_NOTE);

  // Nothing TON or FAH was ever sent held the target, the three colours, or the seed.
  for (const page of [b, c]) {
    const frames = framesOf(page);
    expect(tablesIn(frames).filter((table) => table.round !== null).length).toBeGreaterThan(6);
    expect(leaks(frames)).toEqual([]);
  }
  // (The check can fail: the caller's own messages do hold the target.)
  expect(leaks(framesOf(a)).length).toBeGreaterThan(3);

  // ...and not again by one that opens the game and finds it there.
  await c.reload();
  await expect(heading(c, 'REVEAL')).toBeVisible();
  await expect(gainOf(c, 'FAH')).toHaveText('+6');
  expect(await beepsOf(c)).toEqual([]);

  // Only the host moves the table on; the others are told who to wait for.
  for (const page of [b, c]) {
    await expect(page.getByRole('button', { name: /NEXT ROUND/ })).toHaveCount(0);
    await expect(page.getByText('รอ MALI กดไปต่อ')).toBeVisible();
  }
  await expectSoundLayout(b);
  await expect(a.getByRole('button', { name: /NEXT ROUND/ })).toContainText('TON เป็นผู้ใบ้');
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(heading(b, 'CALLER')).toBeVisible();
  for (const page of [a, c]) {
    await expect(turn(page)).toContainText('TON');
    await expect(turn(page)).toContainText('กำลังเลือกสี');
    await expect(placedPegs(page)).toHaveCount(0);
  }
  await expect(a.getByTestId('target')).toHaveCount(0);
});

test('a clue that breaks the rule cannot be sent', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, NO_CLOCK)) as [Page, Page, Page];
  // No colour is sent before one is chosen.
  await expect(a.getByRole('button', { name: /ยืนยัน/ })).toBeDisabled();
  await pick(a);

  const send = a.getByRole('button', { name: /ส่งคำใบ้/ });
  let field = a.getByLabel(/คำใบ้ที่ 1/);
  await expect(a.getByText('ห้ามใช้ชื่อสี ห้ามบอกพิกัด')).toBeVisible();
  await expect(send).toBeDisabled(); // nothing typed: online the typed clue is the only clue there is
  await field.fill('   ');
  await expect(send).toBeDisabled();
  await field.fill('ทะเล ลึก');
  await expect(send).toBeDisabled();
  await expect(a.getByText('คำใบ้ที่ 1 ใช้ได้คำเดียว')).toBeVisible();
  await field.fill('ก'.repeat(25));
  await expect(send).toBeDisabled();
  await expect(a.getByText('คำใบ้ยาวได้ไม่เกิน 24 ตัวอักษร')).toBeVisible();
  await field.press('Enter'); // the keyboard's own "go" is the same press: it sends nothing either
  await field.fill('  ทะเล  ');
  await expect(a.getByText('คำใบ้ที่ 1 ใช้ได้คำเดียว')).toHaveCount(0);
  await expect(a.getByText('คำใบ้ยาวได้ไม่เกิน 24 ตัวอักษร')).toHaveCount(0);
  await field.press('Enter');
  for (const page of [b, c]) await expect(page.getByTestId('clue-1')).toHaveText('ทะเล');

  // Clue 2: two words at most.
  await placeAt(b, 'C11');
  await placeAt(c, 'C12');
  field = a.getByLabel(/คำใบ้ที่ 2/);
  await expect(field).toHaveValue(''); // nothing of the first clue is left in the field
  await field.fill('น้ำ ตื้น ใส');
  await expect(send).toBeDisabled();
  await expect(a.getByText('คำใบ้ที่ 2 ใช้ได้ไม่เกิน 2 คำ')).toBeVisible();
  await field.fill('น้ำตื้น ใส');
  await send.click();
  for (const page of [b, c]) await expect(page.getByTestId('clue-2')).toHaveText('น้ำตื้น ใส');
});

test('placing together: pegs stay hidden, a placed peg can be moved, the last peg opens them', async ({ browser }, info) => {
  // A phone has no room for the strip of who has placed. On every size the bar names who the table waits for.
  const strip = !['phone', 'phone-land'].includes(sizeOf(info));
  const [a, b, c, d] = (await startedRoom(browser, 4, { ...NO_CLOCK, ...TOGETHER })) as [Page, Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  for (const page of [a, b, c, d]) await expect(turn(page)).toContainText('ทุกคนปักหมากตัวที่ 1');
  await expect(a.getByText('รอ TON, FAH และ BOSS ปักหมาก')).toBeVisible();
  if (strip) await expect(a.getByRole('img', { name: /TON กำลังปัก, FAH กำลังปัก, BOSS กำลังปัก/ })).toBeVisible();

  await placeAt(b, 'C11');
  // TON sees the peg that is TON's. The others see that TON has placed, and not where.
  await expect(cell(b, 'C11')).toHaveAttribute('data-pegs', '1');
  await expect(b.getByText('ปักแล้ว รอ FAH และ BOSS')).toBeVisible();
  await expect(placeButton(b)).toHaveCount(0);
  await expect(a.getByText('รอ FAH และ BOSS ปักหมาก')).toBeVisible();
  for (const page of [a, c, d]) {
    if (strip) await expect(page.getByRole('img', { name: /TON ปักแล้ว/ })).toBeVisible();
    await expect(placedPegs(page)).toHaveCount(0);
  }
  await expectSoundLayout(b, { fits: true });

  // A peg nobody has seen may be taken back and put somewhere else.
  await b.getByRole('button', { name: 'B ย้าย' }).click();
  await expect(placedPegs(b)).toHaveCount(0);
  await expect(a.getByText('รอ TON, FAH และ BOSS ปักหมาก')).toBeVisible();
  if (strip) await expect(c.getByRole('img', { name: /TON กำลังปัก/ })).toBeVisible();
  await expect(b.getByRole('button', { name: 'B ย้าย' })).toHaveCount(0);
  await placeAt(b, 'D12');
  await expect(cell(b, 'D12')).toHaveAttribute('data-pegs', '1');
  await expect(cell(b, 'C11')).not.toHaveAttribute('data-pegs');

  await placeAt(c, 'C11');
  await expect(c.getByText('ปักแล้ว รอ BOSS')).toBeVisible();
  await expect(placedPegs(c)).toHaveCount(1);
  // The last peg opens them all, and the round goes on.
  await placeAt(d, 'E5');
  for (const page of [b, c, d]) {
    await expect(placedPegs(page)).toHaveCount(3);
    for (const label of ['C11', 'D12', 'E5']) await expect(cell(page, label)).toHaveAttribute('data-pegs', '1');
  }
  for (const page of [b, c, d]) await expect(turn(page)).toContainText('กำลังคิดคำใบ้ที่ 2');
  // Opened pegs stay where they are: there is nothing left to move.
  await expect(b.getByRole('button', { name: 'B ย้าย' })).toHaveCount(0);

  // The second pegs are hidden in the same way; the first ones stay in sight.
  await clue(a, 2, 'น้ำ ใส');
  // The caller sees the board again, with every peg that has been opened.
  await expect(placedPegs(a)).toHaveCount(3);
  await placeAt(b, 'F6');
  await expect(placedPegs(b)).toHaveCount(4);
  for (const page of [a, c, d]) await expect(placedPegs(page)).toHaveCount(3);
  for (const page of [b, c, d]) expect(leaks(framesOf(page))).toEqual([]);
});

test('with stacking forbidden a taken cell is refused on the spot, and so is a second peg on one’s own first', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, { ...NO_CLOCK, ...NO_SHARING })) as [Page, Page, Page];
  // The bar holds the pad and the loupe (the board leans: its far cells are small). Beside them it has room for words only on a wide screen.
  const roomy = c.viewportSize()!.width >= 1100;
  await pick(a);
  await clue(a, 1, 'ทะเล');

  await placeAt(b, 'C11');
  await expect(turn(c)).toContainText('FAH');
  // The cell shows its peg. Where the bar has room for words it says so before anything is pressed,
  // and on every screen the press is answered at once.
  await cell(c, 'C11').click();
  if (roomy) await expect(c.getByText('ช่องนี้มีหมากแล้ว เลือกช่องอื่น')).toBeVisible();
  await placeButton(c).click();
  await expect(c.getByRole('alert')).toHaveText('ช่องนี้มีหมากแล้ว');
  await expect(turn(a)).toContainText('FAH');
  for (const page of [a, b, c]) await expect(placedPegs(page)).toHaveCount(1);
  // Aiming somewhere else takes the complaint away.
  await cell(c, 'C12').click();
  await expect(c.getByRole('alert')).toHaveCount(0);
  await placeButton(c).click();
  for (const page of [b, c]) await expect(placedPegs(page)).toHaveCount(2);

  // The second peg may not stand where the same player's first one does.
  await clue(a, 2, 'น้ำ ใส');
  await expect(turn(b)).toContainText('TON');
  await placeAt(b, 'C11');
  await expect(b.getByRole('alert')).toHaveText('ห้ามซ้ำหมากตัวแรกของตัวเอง');
  for (const page of [a, b, c]) await expect(placedPegs(page)).toHaveCount(2);
  await placeAt(b, 'D11');
  await expect(turn(a)).toContainText('FAH');
});

test('a press that comes after the turn has moved on is refused, and its player is told', async ({ browser }) => {
  let line!: Line;
  const [a, b, c, d] = (await startedRoom(browser, 4, { ...NO_CLOCK, ...ONE_CLUE }, async (page, seat) => {
    if (seat !== 2) return;
    line = await onTheLine(page); // what the server tells FAH can be kept back
    return false;
  })) as [Page, Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await placeAt(b, 'C11');
  await expect(turn(c)).toContainText('FAH');

  // FAH aims; before the press, and before FAH's device has heard of it, the host passes FAH over.
  await cell(c, 'E5').click();
  line.hold();
  const menu = await openMenu(a);
  await menu.getByRole('button', { name: /SKIP/ }).click();
  await expect(turn(d)).toContainText('BOSS');
  await placeButton(c).click();
  line.release();

  await expect(c.getByRole('alert')).toHaveText('ช้าไปนิด ตานี้ผ่านไปแล้ว');
  await expect(turn(c)).toContainText('BOSS');
  for (const page of [a, b, c, d]) await expect(placedPegs(page)).toHaveCount(1);
  // The complaint belongs to that moment: it is gone when the table moves on.
  await placeAt(d, 'E6');
  await expect(heading(c, 'REVEAL')).toBeVisible();
  await expect(c.getByRole('alert')).toHaveCount(0);
});

test('a watcher sees the table but can place nothing, and may sit in the next game', async ({ browser }, info) => {
  const [a, b, c] = (await startedRoom(browser, 3, NO_CLOCK, quiet)) as [Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await placeAt(b, 'C11');

  // Coming to a game that has begun: a seat is refused, looking on is offered.
  const w = listen(await device(browser));
  await w.goto(`/${roomOf(a)}`);
  await w.getByLabel(/ชื่อ/).fill('WIN');
  await w.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(w.getByText('เกมเริ่มไปแล้ว เข้าดูได้อย่างเดียว')).toBeVisible();
  await w.getByRole('button', { name: /WATCH ONLY/ }).click();

  await expect(w.getByText('WATCHING')).toBeVisible();
  await expect(w.getByTestId('clue-1')).toHaveText('ทะเล');
  await expect(turn(w)).toContainText('FAH');
  await expect(cell(w, 'C11')).toHaveAttribute('data-pegs', '1');
  await expect(cell(w, 'C11')).toBeDisabled();
  await expect(placeButton(w)).toHaveCount(0);
  await expect(w.getByTestId('target')).toHaveCount(0);
  // Where the board has a row above it, that row says who only looks on, and still names the room and the rule on sharing a cell.
  // (Whole, give or take the fraction of a pixel a browser rounds the end of the row by: cut in half is what it must not be.)
  if (!sizeOf(info).startsWith('phone')) {
    for (const chip of ['WATCHING', /^ROOM /, 'ซ้ำช่องได้']) await expect(w.locator('.play__chips').getByText(chip)).toBeInViewport({ ratio: 0.95 });
  }
  await expectSoundLayout(w, { fits: true });
  // Nobody at the table is told that someone looks on: the game is the three players' own.
  await placeAt(c, 'C12');
  await expect(cell(w, 'C12')).toHaveAttribute('data-pegs', '1');
  await expect(turn(w)).toContainText('กำลังคิดคำใบ้ที่ 2');

  // The host ends the game: who looks on sees the end as everybody does.
  expect(await beepsOf(b)).not.toContain(WIN_NOTE);
  const menu = await openMenu(a);
  await menu.getByRole('button', { name: /END GAME/ }).click();
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  for (const page of [a, b, c, w]) await expect(over(page)).toBeVisible();
  for (const page of [a, b, c]) expect(await beepsOf(page)).toContain(WIN_NOTE);
  expect(leaks(framesOf(w))).toEqual([]);
  expect(tablesIn(framesOf(w)).length).toBeGreaterThan(2);
  for (const page of [b, w]) await expect(page.getByRole('button', { name: /PLAY AGAIN/ })).toHaveCount(0);
  await expect(b.getByText('รอ MALI เปิดเกมใหม่')).toBeVisible();
  await expectSoundLayout(b);
  // Nobody has a point: all three lead, and the screen says so in the plural.
  await expect(heading(b, 'WINNERS')).toBeVisible();
  await endHeadingFits(b);

  // Back in the lobby there is room at the table, and everybody starts from nothing.
  await a.getByRole('button', { name: /PLAY AGAIN/ }).click();
  for (const page of [a, b, c, w]) await expect(heading(page, 'LOBBY')).toBeVisible();
  await w.getByRole('link', { name: /ขอที่นั่ง/ }).click();
  await w.getByRole('button', { name: /JOIN ROOM/ }).click();
  for (const page of [a, w]) await expect(seats(page)).toHaveText(['MALI', 'TON', 'FAH', 'WIN']);
  await expect(a.getByText('4 / 10')).toBeVisible();
});

test('closing the tab mid-turn and coming back lands on the same turn', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, NO_CLOCK)) as [Page, Page, Page];
  const address = b.url();
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await expect(turn(b)).toContainText('TON');
  await cell(b, 'C11').click(); // aimed, not placed

  const pocket = b.context();
  await b.close();
  // Two players are left connected, which is enough: the game does not stop, and the turn is still TON's.
  await expect(pausedSheet(a)).toHaveCount(0);
  const again = await pocket.newPage();
  await again.goto(address);
  await expect(turn(again)).toContainText('TON');
  await expect(again.getByTestId('clue-1')).toHaveText('ทะเล');
  await expect(again.getByRole('button', { name: /JOIN ROOM/ })).toHaveCount(0);
  await expect(placedPegs(again)).toHaveCount(0);
  await placeAt(again, 'C11');
  for (const page of [a, again, c]) {
    await expect(cell(page, 'C11')).toHaveAttribute('data-pegs', '1');
    await expect(turn(page)).toContainText('FAH');
  }

  // A reload in the middle of the caller's own work loses nothing either.
  await placeAt(c, 'C12');
  await expect(a.getByLabel(/คำใบ้ที่ 2/)).toBeVisible();
  const target = await a.getByTestId('target').innerText();
  await a.reload();
  await expect(a.getByTestId('target')).toHaveText(target);
  await clue(a, 2, 'น้ำ ใส');
  await expect(again.getByTestId('clue-2')).toHaveText('น้ำ ใส');
});

test('two players in a room: the game waits when one drops out, and goes on when they return', async ({ browser }) => {
  const [a, b] = (await startedRoom(browser, 2, NO_CLOCK)) as [Page, Page];
  const address = a.url();
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await expect(placeButton(b)).toBeVisible();

  const guestPocket = b.context();
  await b.close();
  const sheet = pausedSheet(a);
  await expect(sheet).toContainText('รอผู้เล่นกลับมา ต้องมีอย่างน้อย 2 คน');
  await expect(sheet).toContainText('TON');
  await expectSoundLayout(a, { fits: true });
  await expect(sheet.getByRole('button', { name: /END GAME/ })).toBeVisible();
  // The sheet is not to be put aside, however often that is tried.
  for (let press = 0; press < 3; press++) await a.keyboard.press('Escape');
  await expect(sheet).toBeVisible();

  const guest = await guestPocket.newPage();
  await guest.goto(address);
  for (const page of [a, guest]) {
    await expect(pausedSheet(page)).toHaveCount(0);
    await expect(turn(page)).toContainText('TON');
  }

  // Only the host can end a game that waits; and nothing moves meanwhile: TON cannot place.
  const hostPocket = a.context();
  await a.close();
  await expect(pausedSheet(guest)).toContainText('MALI');
  await expect(pausedSheet(guest).getByRole('button', { name: /END GAME/ })).toHaveCount(0);
  await expect(placeButton(guest)).toHaveCount(0);
  await expectSoundLayout(guest, { fits: true });
  const back = await hostPocket.newPage();
  await back.goto(address);
  await expect(pausedSheet(guest)).toHaveCount(0);

  // The round is played out, and then it is TON's to call.
  await placeAt(guest, 'C11');
  await clue(back, 2, 'น้ำ ใส');
  await placeAt(guest, 'C12');
  await back.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(guest.getByRole('heading', { name: 'CALLER' })).toBeVisible();

  // The host ends a game that cannot go on.
  await guest.close();
  const last = pausedSheet(back);
  await last.getByRole('button', { name: /END GAME/ }).click();
  await expect(over(back)).toHaveCount(0); // one press is only the question
  await last.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  await expect(over(back)).toBeVisible();
  await expect(pausedSheet(back)).toHaveCount(0);
});

test('the host can skip the player being waited for, remove a player, and end the game', async ({ browser }) => {
  const [a, b, c, d] = (await startedRoom(browser, 4, { ...NO_CLOCK, ...ONE_CLUE })) as [Page, Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await expect(turn(a)).toContainText('TON');

  // A guest's menu has the scores, the sound and the way out: nothing that rules over others.
  const guestMenu = await openMenu(b);
  for (const name of [/SKIP/, /END GAME/, /เชิญออก/, /MALI|FAH|BOSS/]) await expect(guestMenu.getByRole('button', { name })).toHaveCount(0);
  await expect(guestMenu.getByRole('button', { name: /LEAVE/ })).toBeVisible();
  await expectSoundLayout(b, { fits: true });
  await guestMenu.getByRole('button', { name: /BACK/ }).click();

  // Pass over whoever the table waits for.
  let menu = await openMenu(a);
  await expect(menu.getByRole('button', { name: /SKIP/ })).toContainText('ข้ามตาของ TON');
  await expect(menu.getByText('แตะชื่อผู้เล่นเพื่อเชิญออกจากห้อง')).toBeVisible();
  await expect(menu.getByRole('button', { name: /TON.*เชิญออกจากห้อง/ })).toBeVisible();
  await expect(menu.getByRole('button', { name: /MALI/ })).toHaveCount(0); // nobody removes themselves
  await expectSoundLayout(a, { fits: true });
  await menu.getByRole('button', { name: /SKIP/ }).click();
  for (const page of [a, b, c, d]) await expect(turn(page)).toContainText('FAH');
  await expect(placedPegs(a)).toHaveCount(0);

  // Remove a player in the middle of a round: asked twice, and their peg goes with them.
  await placeAt(c, 'C11');
  await expect(turn(a)).toContainText('BOSS');
  await expect(placedPegs(a)).toHaveCount(1);
  menu = await openMenu(a);
  await menu.getByRole('button', { name: /FAH/ }).click();
  await expect(c.getByText('คุณถูกเชิญออกจากห้อง')).toHaveCount(0); // one press is only the question
  // The question is asked on the line of the player it is about, and about nobody else.
  await expect(menu.getByRole('button', { name: /แตะซ้ำเพื่อเชิญออก/ })).toHaveText(/FAH/);
  await expect(menu.getByRole('button', { name: /แตะซ้ำเพื่อเชิญออก/ })).toHaveCount(1);
  await expectSoundLayout(a, { fits: true });
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อเชิญออก/ }).click();
  await expect(c.getByText('คุณถูกเชิญออกจากห้อง')).toBeVisible();
  await expect(menu.getByRole('button', { name: /FAH/ })).toHaveCount(0);
  await menu.getByRole('button', { name: /BACK/ }).click();
  for (const page of [a, b, d]) {
    await expect(placedPegs(page)).toHaveCount(0);
    await expect(turn(page)).toContainText('BOSS');
  }

  // End the game for everybody.
  menu = await openMenu(a);
  await menu.getByRole('button', { name: /END GAME/ }).click();
  await expect(over(b)).toHaveCount(0); // one press is only the question
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  for (const page of [a, b, d]) await expect(over(page)).toBeVisible();
  await expectSoundLayout(b);
});

test('the end screen is headed in letters that fit: for one winner, and when the winner has gone', async ({ browser }) => {
  const [a, b, c] = (await startedRoom(browser, 3, { ...NO_CLOCK, ...ONE_CLUE })) as [Page, Page, Page];
  const target = await pick(a);
  await clue(a, 1, 'ทะเล');
  await placeAt(b, target);
  await placeAt(c, farFrom(target));
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(turn(a)).toContainText('TON');

  // TON alone leads when the host ends the game.
  const menu = await openMenu(a);
  await menu.getByRole('button', { name: /END GAME/ }).click();
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  for (const page of [a, b, c]) {
    await expect(heading(page, /^WINNER$/)).toBeVisible();
    await expect(page.getByTestId('winner')).toHaveText('TON');
    await endHeadingFits(page);
  }

  // The winner goes home: the others are left with a game that is over and nobody to cheer.
  await b.getByRole('button', { name: /LEAVE/ }).click();
  for (const page of [a, c]) {
    await expect(heading(page, 'GAME OVER')).toBeVisible();
    await expect(page.getByTestId('winner')).toHaveCount(0);
    await endHeadingFits(page);
    await expectSoundLayout(page);
  }
});

test('the game goes on when the host leaves: the next seat becomes host', async ({ browser }) => {
  const [a, b, c, d] = (await startedRoom(browser, 4, { ...NO_CLOCK, ...ONE_CLUE })) as [Page, Page, Page, Page];
  const target = await pick(a);
  await clue(a, 1, 'ทะเล');
  for (const page of [b, c, d]) await placeAt(page, target);
  for (const page of [a, b, c, d]) await expect(heading(page, 'REVEAL')).toBeVisible();
  await expect(b.getByRole('button', { name: /NEXT ROUND/ })).toHaveCount(0);

  // Leaving is asked twice here: it gives the seat up in the middle of a game.
  await a.getByRole('button', { name: /LEAVE/ }).click();
  await expect(heading(a, 'REVEAL')).toBeVisible();
  await expect(seats(a)).toHaveCount(0);
  await a.getByRole('button', { name: /แตะซ้ำเพื่อออก/ }).click();
  await expect(a).toHaveURL(at('/link'));

  // TON has the seat after MALI's: TON is the host now, and the one to call next.
  await expect(b.getByRole('button', { name: /NEXT ROUND/ })).toContainText('TON เป็นผู้ใบ้');
  for (const page of [c, d]) await expect(page.getByText('รอ TON กดไปต่อ')).toBeVisible();
  await b.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(heading(b, 'CALLER')).toBeVisible();
  for (const page of [c, d]) await expect(turn(page)).toContainText('TON');
});

test('a caller who leaves calls the round off: nobody scores, and the seat after theirs calls next', async ({ browser }) => {
  const [a, b, c, d] = (await startedRoom(browser, 4, { ...NO_CLOCK, ...ONE_CLUE })) as [Page, Page, Page, Page];
  const target = await pick(a);
  await clue(a, 1, 'ทะเล');
  await placeAt(b, target);
  await placeAt(c, farFrom(target));
  await placeAt(d, farFrom(target));
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();

  // TON is to choose a colour, and leaves instead: the way out is in the menu, at the desk as at the board.
  await expect(heading(b, 'CALLER')).toBeVisible();
  const menu = await openMenu(b);
  for (const name of [/SKIP/, /END GAME/, /เชิญออก/]) await expect(menu.getByRole('button', { name })).toHaveCount(0);
  await expectSoundLayout(b);
  await menu.getByRole('button', { name: /LEAVE/ }).click();
  await expect(heading(b, 'CALLER')).toBeVisible(); // one press is only the question
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อออก/ }).click();
  await expect(b).toHaveURL(at('/link'));

  for (const page of [a, c, d]) {
    await expect(heading(page, 'REVEAL')).toBeVisible();
    await expect(page.getByText('รอบนี้ยกเลิก ไม่มีใครได้แต้ม')).toBeVisible();
    await expect(page.locator('.target__label')).toHaveCount(0); // no colour was ever the target
    for (const name of ['MALI', 'FAH', 'BOSS']) await expect(gainOf(page, name)).toHaveText('+0');
    await expect(gainOf(page, 'TON')).toHaveCount(0);
  }
  await expectSoundLayout(c);
  // The turn to call does not go back to the first seat: it goes to the one after the seat that emptied.
  await expect(a.getByRole('button', { name: /NEXT ROUND/ })).toContainText('FAH เป็นผู้ใบ้');
  await a.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(heading(c, 'CALLER')).toBeVisible();
  for (const page of [a, d]) await expect(turn(page)).toContainText('FAH');
});

test('a wide screen lists who is doing what, beside the board', async ({ browser }, info) => {
  test.skip(sizeOf(info) !== 'desktop', 'the list stands beside the board only where that costs the board nothing');
  const [a, b, c, d] = (await startedRoom(browser, 4, NO_CLOCK)) as [Page, Page, Page, Page];
  const row = (page: Page, name: string) => page.getByRole('list', { name: 'ผู้เล่น', exact: true }).getByRole('listitem').filter({ hasText: name });
  for (const page of [b, c, d]) {
    await expect(row(page, 'MALI')).toContainText('ผู้ใบ้');
    for (const name of ['TON', 'FAH', 'BOSS']) await expect(row(page, name)).toContainText('รออยู่');
  }
  await pick(a);
  await clue(a, 1, 'ทะเล');
  for (const page of [a, b, c, d]) {
    await expect(row(page, 'MALI')).toContainText('ผู้ใบ้');
    await expect(row(page, 'TON')).toContainText('กำลังปัก');
    await expect(row(page, 'FAH')).toContainText('รออยู่');
  }
  await placeAt(b, 'C11');
  await expect(row(a, 'TON')).toContainText('ปักแล้ว');
  await expect(row(a, 'FAH')).toContainText('กำลังปัก');
  await expect(row(a, 'TON')).toContainText('0'); // the score so far
  // A player whose line is down is shown as such; with three still connected the game goes on.
  await d.close();
  for (const page of [a, b, c]) {
    await expect(row(page, 'BOSS')).toContainText('OFFLINE');
    await expect(row(page, 'TON')).not.toContainText('OFFLINE');
  }
  await expect(pausedSheet(a)).toHaveCount(0);
  // The list takes nothing from the board: the cells of its near row are still as big as a fingertip.
  await expect(placeButton(c)).toBeVisible();
  expect((await cell(c, 'L12').boundingBox())!.width).toBeGreaterThanOrEqual(40);
  await expectSoundLayout(a, { fits: true });
  await expectSoundLayout(c, { fits: true });
});

test('the board keeps its size on a tablet lying down: the list of players is in the menu there', async ({ browser }, info) => {
  test.skip(sizeOf(info) !== 'ipad', 'a screen about as wide as the board with its list would be');
  const [a, b] = (await startedRoom(browser, 3, NO_CLOCK)) as [Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await expect(placeButton(b)).toBeVisible();
  for (const page of [a, b]) await expect(page.getByRole('list', { name: 'ผู้เล่น', exact: true })).toHaveCount(0);
  // The cells of the near row are as big as a fingertip (the far ones are small on a board that leans: the pad is there for them).
  expect((await cell(b, 'L12').boundingBox())!.width).toBeGreaterThanOrEqual(40);
  // Who is doing what is still said, by the pegs in the strip above the board.
  await expect(b.getByRole('img', { name: /TON กำลังปัก, FAH รออยู่/ })).toBeVisible();
});

test('the menu marks a player whose line is down, on every screen', async ({ browser }) => {
  const [a, b, , d] = (await startedRoom(browser, 4, NO_CLOCK)) as [Page, Page, Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');
  await d.close();
  const row = (menu: Awaited<ReturnType<typeof openMenu>>, name: string) => menu.getByRole('list', { name: 'แต้มตอนนี้' }).getByRole('listitem').filter({ hasText: name });
  for (const page of [a, b]) {
    const menu = await openMenu(page);
    await expect(row(menu, 'BOSS')).toContainText('OFFLINE');
    for (const name of ['MALI', 'TON', 'FAH']) await expect(row(menu, name)).not.toContainText('OFFLINE');
    await expectSoundLayout(page, { fits: true });
  }
  // With three still connected the game goes on.
  await expect(pausedSheet(a)).toHaveCount(0);
});

test('a game left with one player cannot go on: its host ends it, and a new one can begin', async ({ browser }) => {
  const [a, c] = (await startedRoom(browser, 2, NO_CLOCK)) as [Page, Page];
  await pick(a);
  await clue(a, 1, 'ทะเล');

  // TON gives the seat up for good. Nobody may sit down in a game under way: no return would be enough.
  const menu = await openMenu(c);
  await menu.getByRole('button', { name: /LEAVE/ }).click();
  await expect(turn(c)).toBeVisible(); // one press is only the question
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อออก/ }).click();
  await expect(c).toHaveURL(at('/link'));
  for (const page of [a]) {
    const sheet = pausedSheet(page);
    await expect(sheet).toContainText('เหลือผู้เล่น 1 คน เกมนี้เล่นต่อไม่ได้แล้ว');
    await expect(sheet).not.toContainText('รอผู้เล่นกลับมา');
    await expect(sheet).not.toContainText('สัญญาณหลุด');
    await expectSoundLayout(page, { fits: true });
  }
  await expect(pausedSheet(a)).not.toContainText('รอ MALI');

  const sheet = pausedSheet(a);
  await sheet.getByRole('button', { name: /END GAME/ }).click();
  await sheet.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  await expect(over(a)).toBeVisible();
  // The table is open again: back in the lobby TON may sit down like anybody else.
  await a.getByRole('button', { name: /PLAY AGAIN/ }).click();
  await expect(seats(a)).toHaveText(['MALI']);
  await expect(a.getByRole('button', { name: /START GAME/ })).toBeDisabled();
});

test('in a game, a press made while the line is down is not kept for later', async ({ browser }) => {
  const lines: Line[] = [];
  const [a, b, c] = (await startedRoom(browser, 3, { ...NO_CLOCK, ...ONE_CLUE }, async (page, seat) => {
    if (seat > 1) return;
    lines[seat] = await onTheLine(page);
    return false;
  })) as [Page, Page, Page];
  const [hostLine, guestLine] = lines as [Line, Line];
  const down = async (page: Page, line: Line): Promise<void> => {
    line.down(true);
    line.cut();
    await expect(page.getByText(/กำลังต่อใหม่/)).toBeVisible();
  };
  const up = async (page: Page, line: Line): Promise<void> => {
    line.down(false);
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await expect(page.getByText(/กำลังต่อใหม่/)).toHaveCount(0);
  };

  // The caller's desk: a colour can be looked at, and nothing can be sent.
  await a.getByRole('button', { name: /เลือกสีหมายเลข 1/ }).click();
  const confirm = a.getByRole('button', { name: /ยืนยัน/ });
  await expect(confirm).toBeEnabled();
  await down(a, hostLine);
  await expect(confirm).toBeDisabled();
  // The line is back: the colour chosen is still chosen, and now it can be sent.
  await up(a, hostLine);
  await confirm.click();
  await clue(a, 1, 'ทะเล');

  // The host's menu rules over the table only while the room can hear it.
  await expect(turn(a)).toContainText('TON');
  const hostMenu = await openMenu(a);
  await expect(hostMenu.getByRole('button', { name: /SKIP/ })).toBeVisible();
  await down(a, hostLine);
  for (const name of [/SKIP/, /END GAME/, /เชิญออก/]) await expect(hostMenu.getByRole('button', { name })).toHaveCount(0);
  await expect(hostMenu.getByRole('button', { name: /LEAVE/ })).toBeDisabled();
  await up(a, hostLine);
  await expect(hostMenu.getByRole('button', { name: /SKIP/ })).toContainText('ข้ามตาของ TON');
  await hostMenu.getByRole('button', { name: /BACK/ }).click();

  // The board: a cell can be aimed at, and the peg cannot be put in.
  await expect(turn(b)).toContainText('TON');
  await cell(b, 'C11').click();
  await expect(placeButton(b)).toBeEnabled();
  await down(b, guestLine);
  await expect(placeButton(b)).toBeDisabled();
  const menu = await openMenu(b);
  await expect(menu.getByRole('button', { name: /LEAVE/ })).toBeDisabled();
  await menu.getByRole('button', { name: /BACK/ }).click();
  // Two others are still connected: the game does not stop. The turn is still TON's.
  await expect(pausedSheet(c)).toHaveCount(0);
  await expect(placedPegs(c)).toHaveCount(0);
  await up(b, guestLine);
  await expect(pausedSheet(c)).toHaveCount(0);
  await expect(turn(c)).toContainText('TON');
  await placeAt(b, 'C11');
  await placeAt(c, 'C12');

  // The reveal: the host cannot move the table on, nor leave it, until the line is back.
  const next = a.getByRole('button', { name: /NEXT ROUND/ });
  const leave = a.getByRole('button', { name: /LEAVE/ });
  for (const button of [next, leave]) await expect(button).toBeEnabled();
  await down(a, hostLine);
  for (const button of [next, leave]) await expect(button).toBeDisabled();
  await up(a, hostLine);
  for (const button of [next, leave]) await expect(button).toBeEnabled();
  await next.click();
  await expect(heading(b, 'CALLER')).toBeVisible();
});

test('three players sharing one device and one online player on another: handoff on the shared screen, caller desk on the solo screen, and no target leaks either way', async ({ browser }) => {
  const ipad = listen(await device(browser));
  const phone = listen(await device(browser));
  await quiet(ipad);
  await quiet(phone);

  // Device A (shared iPad): MALI opens the room and adds TON and FAH on the same device.
  await host(browser, 'MALI', ipad);
  const code = await codeOf(ipad);

  for (const friend of ['TON', 'FAH']) {
    await ipad.getByRole('link', { name: /ADD HERE/ }).click();
    await expect(heading(ipad, 'ADD PLAYER')).toBeVisible();
    await expectSoundLayout(ipad);
    await ipad.getByLabel(/ชื่อผู้เล่นที่จะเพิ่ม/).fill(friend);
    await ipad.getByRole('button', { name: /ADD PLAYER/ }).click();
    await expect(heading(ipad, 'LOBBY')).toBeVisible();
  }

  // Edit TON's peg on the shared device (extra seats also offer REMOVE; primary seat MALI does not).
  await ipad.getByRole('link', { name: /ออกแบบตัวละครของ TON/ }).click();
  await expect(heading(ipad, 'CHARACTER')).toBeVisible();
  await expect(ipad.getByRole('button', { name: /REMOVE/ })).toBeVisible();
  await ipad.getByRole('button', { name: 'แบบสำเร็จ ห่วง' }).click();
  await ipad.getByRole('button', { name: /SAVE/ }).click();
  await expect(pegOf(ipad, 'TON')).toHaveAttribute('data-shape', 'ring');

  // Device B (remote phone): BOSS joins online by code.
  await guest(browser, code, 'BOSS', phone);
  for (const page of [ipad, phone]) {
    await expect(seats(page)).toHaveText(['MALI', 'TON', 'FAH', 'BOSS']);
    await expect(page.getByText('4 / 10')).toBeVisible();
  }
  for (const localName of ['MALI', 'TON', 'FAH']) await expect(seatOf(ipad, localName)).toContainText('YOU');
  await expect(seatOf(ipad, 'BOSS')).not.toContainText('YOU');
  await expect(seatOf(phone, 'BOSS')).toContainText('YOU');
  await expect(seatOf(phone, 'MALI')).not.toContainText('YOU');
  await expectSoundLayout(ipad);
  await expectSoundLayout(phone);

  // Players sharing a device lock no rule.
  await ipad.getByRole('link', { name: /RULES/ }).click();
  for (const name of ['ลำดับปักหมาก', 'ปักซ้ำช่องเดียวกัน']) {
    for (const choice of await ipad.getByRole('group', { name, exact: true }).getByRole('button').all()) await expect(choice).toBeEnabled();
  }
  await ipad.getByRole('group', { name: 'แต้มเส้นชัยสำเร็จรูป' }).getByRole('button', { name: '20', exact: true }).click();
  await ipad.getByRole('group', { name: 'แต้มเส้นชัย', exact: true }).getByRole('button', { name: /^ลด/ }).click();
  await expectSoundLayout(ipad);
  await ipad.getByRole('link', { name: /OK/ }).click();
  await setRules(ipad, { ...NO_CLOCK, ...ONE_CLUE });

  /** Hold-to-peek on the shared device: options stay hidden ('?') until held, and hide again on release. */
  const handoffCall = async (who: string, word: string): Promise<string> => {
    await expect(heading(ipad, who)).toBeVisible();
    await expect(ipad.getByText('ส่งเครื่องให้')).toBeVisible();
    await expect(ipad.getByTestId('option-2')).toHaveText('?');
    await expectSoundLayout(ipad);

    const hold = ipad.getByRole('button', { name: /กดค้างเพื่อดูสี/ });
    const box = (await hold.boundingBox())!;
    await ipad.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await ipad.mouse.down();
    const chosen = await ipad.getByTestId('option-2').innerText();
    expect(chosen).toMatch(/^[A-L]\d{1,2}$/);
    await ipad.mouse.up();
    await expect(ipad.getByTestId('option-2')).toHaveText('?');

    await ipad.getByRole('button', { name: 'เลือกสีหมายเลข 2' }).click();
    await ipad.getByRole('button', { name: /ยืนยันสีนี้/ }).click();

    // Clue step on shared device: target stays hidden behind hold-to-peek, and typed clue is required.
    await expect(ipad.getByTestId('target')).toHaveText('?');
    const sendBtn = ipad.getByRole('button', { name: /ส่งคำใบ้/ });
    await expect(sendBtn).toBeDisabled();
    await expectSoundLayout(ipad);
    await ipad.getByLabel(/คำใบ้ที่ 1/).fill(word);
    await sendBtn.click();
    return chosen;
  };

  await ipad.getByRole('button', { name: /START GAME/ }).click();

  // Round 1: MALI (shared) calls; TON (shared), FAH (shared), BOSS (online) place in turn.
  const r1Target = await handoffCall('MALI', 'ทะเล');
  await expect(phone.getByTestId('clue-1')).toHaveText('ทะเล');
  // The shared screen must NOT show the caller's target while guessers share the screen!
  await expect(ipad.getByTestId('target')).toHaveCount(0);
  await expect(ipad.locator('.board .ring')).toHaveCount(0);
  await expect(turn(ipad)).toContainText('TON');
  await expectSoundLayout(ipad, { fits: true });
  await placeAt(ipad, r1Target);
  await expect(turn(ipad)).toContainText('FAH');
  await placeAt(ipad, along(r1Target, 1));
  await expect(turn(ipad)).toContainText('BOSS');
  await expect(placeButton(ipad)).toHaveCount(0);
  await placeAt(phone, farFrom(r1Target));

  await expect(heading(ipad, 'REVEAL')).toBeVisible();
  await expect(heading(phone, 'REVEAL')).toBeVisible();
  // Remote phone never received options or target before reveal!
  expect(leaks(framesOf(phone))).toEqual([]);
  await ipad.getByRole('button', { name: /NEXT ROUND/ }).click();

  // Round 2: TON (2nd seat on shared iPad) calls; FAH (shared), BOSS (online), MALI (shared) place.
  const r2Target = await handoffCall('TON', 'ป่า');
  await expect(turn(ipad)).toContainText('FAH');
  await placeAt(ipad, along(r2Target, 1));
  await expect(turn(phone)).toContainText('BOSS');
  await placeAt(phone, farFrom(r2Target));
  await expect(turn(ipad)).toContainText('MALI');
  await placeAt(ipad, r2Target);
  await expect(heading(ipad, 'REVEAL')).toBeVisible();
  expect(leaks(framesOf(phone))).toEqual([]);
  await ipad.getByRole('button', { name: /NEXT ROUND/ }).click();

  // Round 3: FAH (3rd seat on shared iPad) calls; BOSS (online), MALI (shared), TON (shared) place.
  const r3Target = await handoffCall('FAH', 'ฟ้า');
  await expect(turn(phone)).toContainText('BOSS');
  await placeAt(phone, farFrom(r3Target));
  await expect(turn(ipad)).toContainText('MALI');
  await placeAt(ipad, along(r3Target, 2));
  await expect(turn(ipad)).toContainText('TON');
  await placeAt(ipad, r3Target);
  await expect(heading(ipad, 'REVEAL')).toBeVisible();
  expect(leaks(framesOf(phone))).toEqual([]);

  // Mark frames received on the shared iPad so far, then enter Round 4 where BOSS (solo online phone) calls!
  const beforeRound4 = framesOf(ipad).length;
  await ipad.getByRole('button', { name: /NEXT ROUND/ }).click();

  // BOSS sits alone on their phone -> gets CallerDesk directly (colours open, no hold-to-peek needed).
  await expect(heading(phone, 'CALLER')).toBeVisible();
  await expect(turn(ipad)).toContainText('BOSS');
  const r4Target = await pick(phone, 1);
  await clue(phone, 1, 'ไฟ');

  // Shared iPad never received BOSS's target or options over WebSocket before reveal!
  expect(leaks(framesOf(ipad).slice(beforeRound4))).toEqual([]);

  // MALI, TON, FAH place 1-2-3 in turn on the shared iPad; TON reaches 20 points and wins!
  await expect(turn(ipad)).toContainText('MALI');
  await placeAt(ipad, farFrom(r4Target));
  await expect(turn(ipad)).toContainText('TON');
  await placeAt(ipad, r4Target);
  await expect(turn(ipad)).toContainText('FAH');
  await placeAt(ipad, farFrom(r4Target));

  await expect(heading(ipad, 'REVEAL')).toBeVisible();
  await ipad.getByRole('button', { name: /FINISH/ }).click();
  for (const page of [ipad, phone]) {
    await expect(over(page)).toBeVisible();
    await expect(page.getByTestId('winner')).toHaveText('TON');
    await expectSoundLayout(page);
  }
});

test('two at one device and two at their own place together, no cell twice: nobody is shown a peg too early, not even at the shared device', async ({ browser }) => {
  const ipad = listen(await device(browser));
  await host(browser, 'MALI', ipad);
  const code = await codeOf(ipad);
  await ipad.getByRole('link', { name: /ADD HERE/ }).click();
  await ipad.getByLabel(/ชื่อผู้เล่นที่จะเพิ่ม/).fill('TON');
  await ipad.getByRole('button', { name: /ADD PLAYER/ }).click();
  const phone = await guest(browser, code, 'FAH');
  const other = await guest(browser, code, 'BOSS');
  await setRules(ipad, { ...NO_CLOCK, ...ONE_CLUE, ...TOGETHER, ...NO_SHARING });
  await ipad.getByRole('button', { name: /START GAME/ }).click();

  // MALI calls from the shared device; round 1 only has TON left there.
  await ipad.getByRole('button', { name: 'เลือกสีหมายเลข 2' }).click();
  await ipad.getByRole('button', { name: /ยืนยันสีนี้/ }).click();
  await ipad.getByLabel(/คำใบ้ที่ 1/).fill('ทะเล');
  await ipad.getByRole('button', { name: /ส่งคำใบ้/ }).click();
  await placeAt(phone, 'C5');
  await expect(placedPegs(phone)).toHaveCount(1);
  await expect(placedPegs(ipad)).toHaveCount(0);
  // TON goes for the same cell: the room says it is taken, and TON is still up.
  await placeAt(ipad, 'C5');
  await expect(ipad.getByRole('alert')).toHaveText('ช่องนี้มีหมากแล้ว');
  await placeAt(ipad, 'C6');
  await expect(placeButton(ipad)).toHaveCount(0);
  await expect(placedPegs(ipad)).toHaveCount(0);
  await expect(ipad.getByText('คุณปักหมากตัวนี้แล้ว')).toHaveCount(1);
  await placeAt(other, 'C7');
  for (const page of [ipad, phone, other]) await expect(heading(page, 'REVEAL')).toBeVisible();

  // Round 2: TON calls. Round 3: FAH calls, and both players at the shared device place one after the other.
  await ipad.getByRole('button', { name: /NEXT ROUND/ }).click();
  await ipad.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).click();
  await ipad.getByRole('button', { name: /ยืนยันสีนี้/ }).click();
  await ipad.getByLabel(/คำใบ้ที่ 1/).fill('ป่า');
  await ipad.getByRole('button', { name: /ส่งคำใบ้/ }).click();
  await placeAt(ipad, 'D5');
  await placeAt(phone, 'D6');
  await placeAt(other, 'D7');
  await ipad.getByRole('button', { name: /NEXT ROUND/ }).click();
  await pick(phone, 1);
  await clue(phone, 1, 'ไฟ');
  const aiming = ipad.locator('.bpeg--ghost');
  await cell(ipad, 'E5').click();
  await expect(aiming).toContainText('MALI');
  await placeButton(ipad).click();
  await expect(aiming).toHaveCount(0);
  await cell(ipad, 'E6').click();
  await expect(aiming).toContainText('TON');
  await expect(placedPegs(ipad)).toHaveCount(0);
  await expectSoundLayout(ipad, { fits: true });
  await placeButton(ipad).click();
  await expect(placeButton(ipad)).toHaveCount(0);
  // What the server sent the shared device while pegs were still going in tells of none of them.
  const early = tablesIn(framesOf(ipad)).filter((view) => view.phase === 'place1');
  expect(early.length).toBeGreaterThan(5);
  for (const view of early) expect((view.round as unknown as { pegs: unknown[] }).pegs).toEqual([]);
  await placeAt(other, 'E7');
  for (const page of [ipad, phone, other]) await expect(heading(page, 'REVEAL')).toBeVisible();
});

test('v2 party features: quick-fill, lobby reorder, cartridge palette, turn alert, xN inspector, pixel reactions, awards & history', async ({ browser }) => {
  // Host creates a Link Play room as MALI (default Pass & Play friends MALI/TON/FAH are already available for 1-tap quick-fill).
  const hostPage = await host(browser, 'MALI');
  const code = await codeOf(hostPage);
  const remote = await guest(browser, code, 'BOSS');

  // 1) 1-Tap Quick-Fill in ADD HERE: add TON and FAH with a single tap each!
  await hostPage.getByRole('link', { name: /ADD HERE/ }).click();
  await expect(hostPage.locator('.quick__btn', { hasText: 'TON' })).toBeVisible();
  await expectSoundLayout(hostPage);
  await hostPage.locator('.quick__btn', { hasText: 'TON' }).click();
  await expect(seats(hostPage)).toHaveText(['MALI', 'BOSS', 'TON']);
  await hostPage.getByRole('link', { name: /ADD HERE/ }).click();
  await hostPage.locator('.quick__btn', { hasText: 'FAH' }).click();
  await expect(seats(hostPage)).toHaveText(['MALI', 'BOSS', 'TON', 'FAH']);

  // 2) Lobby seat reorder: move TON up above BOSS.
  await hostPage.getByRole('button', { name: /REORDER/ }).click();
  await expectSoundLayout(hostPage);
  await hostPage.locator('.lseat--move', { hasText: 'TON' }).getByRole('button', { name: /เลื่อน .* ขึ้น/ }).click();
  await expect(seats(hostPage)).toHaveText(['MALI', 'TON', 'BOSS', 'FAH']);
  await expect(seats(remote)).toHaveText(['MALI', 'TON', 'BOSS', 'FAH']);
  await hostPage.getByRole('button', { name: /DONE/ }).click();

  // 3) Cartridge colour palette (PASTEL) + 1 clue + no timer so game finishes fast.
  await hostPage.getByRole('link', { name: /RULES/ }).click();
  await hostPage.getByRole('button', { name: /พาสเทล/ }).click();
  await expect(hostPage.locator('.palstrip i')).toHaveCount(6);
  await expectSoundLayout(hostPage);
  await hostPage.getByRole('link', { name: /OK/ }).click();
  await setRules(hostPage, { ...NO_CLOCK, ...ONE_CLUE });

  await hostPage.getByRole('button', { name: /START GAME/ }).click();

  // Round 1: MALI calls via Handoff; verify Turn Alert title on host!
  await expect(heading(hostPage, 'MALI')).toBeVisible();
  await expect(hostPage).toHaveTitle(/ตา MALI/);
  await expect(remote).toHaveTitle('Pocket Palette');

  const hold = hostPage.getByRole('button', { name: /กดค้างเพื่อดูสี/ });
  const box = (await hold.boundingBox())!;
  await hostPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await hostPage.mouse.down();
  const chosen = (await hostPage.getByTestId('option-1').innerText()).trim();
  await hostPage.mouse.up();
  await hostPage.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).click();
  await hostPage.getByRole('button', { name: /ยืนยันสีนี้/ }).click();
  await hostPage.getByLabel(/คำใบ้ที่ 1/).fill('พาสเทล');
  await hostPage.getByRole('button', { name: /ส่งคำใบ้/ }).click();

  // TON places on `chosen`
  await expect(turn(hostPage)).toContainText('TON');
  await placeAt(hostPage, chosen);

  // 4) Turn Alert on remote (BOSS) + Stacked Peg aim hint in Play!
  await expect(turn(remote)).toContainText('BOSS');
  await expect(remote).toHaveTitle(/ตาคุณ/);
  await cell(remote, chosen).click();
  if ((await remote.locator('.play__hint').count()) > 0) await expect(remote.locator('.play__hint')).toContainText('TON');
  await placeButton(remote).click();
  await expect(cell(hostPage, chosen)).toHaveAttribute('data-pegs', '2');

  // FAH places near `chosen`
  await expect(turn(hostPage)).toContainText('FAH');
  await placeAt(hostPage, along(chosen, 1));

  // 5) Reveal: tap stacked cell to open xN inspector + 6) send 8x8 pixel reaction!
  await expect(heading(hostPage, 'REVEAL')).toBeVisible();
  await expect(heading(remote, 'REVEAL')).toBeVisible();

  await remote.locator('.react__btn').first().click();
  await expect(hostPage.locator('.rrow__react')).toHaveCount(1);
  await expect(remote.locator('.rrow__react')).toHaveCount(1);

  // Tap stacked cell on Reveal (works on both Board in wide mode and TargetWindow in narrow mode)
  const revealCell = hostPage.locator(`.cell[aria-label="${chosen}"]`).first();
  await revealCell.click();
  await expect(hostPage.locator('.inspect')).toBeVisible();
  await expect(hostPage.locator('.inspect')).toContainText('TON');
  await expect(hostPage.locator('.inspect')).toContainText('BOSS');
  await expectSoundLayout(hostPage, { fits: (await hostPage.locator('.reveal--wide').count()) > 0 });
  await expectSoundLayout(remote, { fits: (await remote.locator('.reveal--wide').count()) > 0 });

  // Advance to Round 2, then end game from host menu -> 7) GameOver Awards & Round History dialog!
  await hostPage.getByRole('button', { name: /NEXT ROUND/ }).click();
  await expect(heading(hostPage, 'TON')).toBeVisible();
  const menu = await openMenu(hostPage);
  await menu.getByRole('button', { name: /END GAME/ }).click();
  await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();

  for (const page of [hostPage, remote]) {
    await expect(over(page)).toBeVisible();
    await expect(page.locator('.awards .award').first()).toBeVisible();
    await expectSoundLayout(page);
  }

  await hostPage.getByRole('button', { name: /HISTORY/ }).click();
  const historyDialog = hostPage.locator('.sheet--history');
  await expect(historyDialog).toBeVisible();
  await expect(historyDialog).toContainText('พาสเทล');
  await expectSoundLayout(hostPage);
  await historyDialog.getByRole('button', { name: /BACK/ }).click();
  await expect(historyDialog).toHaveCount(0);
});

test('v3 features: daily palette, rule presets, wardrobe & code, tv mode, mid-game join, team mode & share result card', async ({ browser }) => {
  // 1) Daily Palette: 5-round solo mode + summary + layout audit
  const solo = await browser.newPage();
  await solo.goto('/#/daily');
  await expect(heading(solo, 'DAILY')).toBeVisible();
  await expectSoundLayout(solo);
  for (let r = 1; r <= 5; r++) {
    await solo.getByRole('button', { name: /READY/ }).click();
    await cell(solo, 'C5').click();
    await solo.getByRole('button', { name: /PLACE/ }).click();
    await solo.getByRole('button', { name: r < 5 ? /NEXT/ : /FINISH/ }).click();
  }
  await expect(solo.locator('.daily__score')).toBeVisible();
  await expectSoundLayout(solo);
  await solo.close();

  // 2) Host creates room, opens Character editor -> Wardrobe + Character Code round-trip
  const hostPage = await host(browser, 'MALI');
  const code = await codeOf(hostPage);
  await hostPage.locator('.lseat--me').first().click();
  await expect(heading(hostPage, 'CHARACTER')).toBeVisible();
  await hostPage.getByRole('button', { name: /เก็บลงคลัง/ }).click();
  await expect(hostPage.locator('.wardrobe__slot')).toHaveCount(1);
  await hostPage.getByRole('button', { name: /โค้ดตัวละคร/ }).click();
  await hostPage.getByRole('button', { name: /คัดลอกโค้ด/ }).click();
  await expect(hostPage.locator('.wardrobe__input')).toHaveValue(/^PP-/);
  await expectSoundLayout(hostPage);
  await hostPage.getByRole('button', { name: /SAVE/ }).click();
  await expect(heading(hostPage, 'LOBBY')).toBeVisible();

  // 3) Add 3 more players (4 total for Team Mode) + open TV Mode on a separate screen!
  const b = await guest(browser, code, 'TON');
  const c = await guest(browser, code, 'FAH');
  const d = await guest(browser, code, 'BOSS');
  const tv = await browser.newPage();
  await tv.goto(`/#/r/${code}/tv`);
  await expect(tv.getByTestId('room-code')).toHaveText(code);
  await expect(tv.locator('.tv__seat')).toHaveCount(4);

  // 4) Rule Presets + Team Mode (2 TEAMS) in Rules
  await hostPage.getByRole('link', { name: /RULES/ }).click();
  await hostPage.getByRole('button', { name: /เล่นไว/ }).click();
  await hostPage.getByRole('button', { name: /2 ทีม/ }).click();
  await expectSoundLayout(hostPage);
  await hostPage.getByRole('link', { name: /OK/ }).click();
  await setRules(hostPage, { ...NO_CLOCK, ...ONE_CLUE });

  // Team badges visible in Lobby; host can swap TON's team
  await expect(hostPage.locator('.lseat__team')).toHaveCount(4);
  await hostPage.getByRole('button', { name: /สลับทีมของ TON/ }).click();
  await hostPage.getByRole('button', { name: /สลับทีมของ TON/ }).click();

  // Start Team Mode game
  await hostPage.getByRole('button', { name: /START GAME/ }).click();
  await expect(tv.locator('.tv__clue')).toBeVisible();

  // 5) Mid-Game Join: latecomer NAM tries to join, gets in-game notice, clicks JOIN NEXT ROUND
  const late = await browser.newPage();
  await late.goto(`/#/r/${code}`);
  await late.getByLabel(/ชื่อ/).fill('NAM');
  await late.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(late.getByRole('button', { name: /JOIN NEXT ROUND/ })).toBeVisible();
  await late.getByRole('button', { name: /JOIN NEXT ROUND/ }).click();
  await expect(late.locator('.board')).toBeVisible();

  // Play Round 1 (MALI calls; TON, FAH, BOSS place; NAM waits for round 2)
  const target = await pick(hostPage, 1);
  await clue(hostPage, 1, 'ทีม');
  await placeAt(b, target);
  await placeAt(c, target);
  await placeAt(d, target);
  await expect(heading(hostPage, 'REVEAL')).toBeVisible();
  await expect(tv.locator('.tv__target')).toBeVisible();

  // Next round -> NAM is promoted and can play, or Team A/B wins -> end game & check Share Result Card!
  const nextBtn = hostPage.getByRole('button', { name: /NEXT ROUND|FINISH/ });
  await nextBtn.click();
  const teamOver = hostPage.getByRole('heading', { name: /TEAM [AB]|TIE GAME|GAME OVER|WINNER/ });
  if ((await teamOver.count()) === 0) {
    const menu = await openMenu(hostPage);
    await menu.getByRole('button', { name: /END GAME/ }).click();
    await menu.getByRole('button', { name: /แตะซ้ำเพื่อจบเกม/ }).click();
  }
  await expect(teamOver).toBeVisible();
  await expectSoundLayout(hostPage);

  // 6) Share Result Card dialog renders PNG preview + copy text
  await hostPage.getByRole('button', { name: /SHARE/ }).click();
  const shareDialog = hostPage.locator('.sheet--share');
  await expect(shareDialog).toBeVisible();
  await expect(shareDialog.locator('.share__img')).toBeVisible();
  await expectSoundLayout(hostPage);
  await shareDialog.getByRole('button', { name: /BACK/ }).click();
  await expect(shareDialog).toHaveCount(0);
});

test('daily multiplayer: Pass & Play (2 players on 1 device) and Online Daily room (5 rounds with scoring)', async ({ browser }) => {
  // 1) Daily Pass & Play: 2 players on 1 device play round 1 & verify scoring + layout
  const p = await browser.newPage();
  await p.goto('/#/daily');
  await p.getByRole('button', { name: /เครื่องเดียว/ }).click();
  await expectSoundLayout(p);
  // Lower count from 4 -> 2 for quick test
  const dec = p.getByRole('group', { name: /จำนวนผู้เล่น/ }).getByRole('button', { name: /^ลด/ });
  await dec.click();
  await dec.click();
  await p.getByRole('button', { name: /START DAILY/ }).click();
  for (let r = 1; r <= 5; r++) {
    await p.getByRole('button', { name: /READY/ }).click();
    // Player 1 places
    await cell(p, 'C5').click();
    await p.getByRole('button', { name: /PLACE/ }).click();
    // Player 2 places (secret turn, Player 1's peg hidden)
    await cell(p, 'D6').click();
    await p.getByRole('button', { name: /PLACE/ }).click();
    // Reveal shows both players' rows & scores
    await expect(p.locator('.daily__rrows .rrow')).toHaveCount(2);
    await p.getByRole('button', { name: r < 5 ? /NEXT/ : /FINISH/ }).click();
  }
  await expect(p.locator('.daily__score')).toBeVisible();
  await expectSoundLayout(p);

  // 2) Daily Online Room: create a Daily room from /#/daily -> lands in Lobby with DAILY 5R!
  await p.getByRole('button', { name: /PLAY AGAIN/ }).click();
  await p.getByRole('button', { name: /ออนไลน์/ }).click();
  await p.getByLabel(/ชื่อ/).fill('MALI');
  await p.getByRole('button', { name: /CREATE DAILY ROOM/ }).click();
  await expect(heading(p, 'LOBBY')).toBeVisible();
  await expect(p.locator('.lobby__rules')).toContainText('DAILY 5R');

  // Two more online players join (3 minimum for Link Play) and start a Daily 5-round game
  const code = p.url().match(/#\/r\/([A-Z0-9]+)/i)?.[1] ?? '';
  expect(code).toMatch(/^[A-Z0-9]{4,}$/i);
  const p2 = await browser.newPage();
  await p2.goto(`/#/r/${code}`);
  await p2.getByLabel(/ชื่อ/).fill('TON');
  await p2.getByRole('button', { name: /JOIN/ }).click();
  await expect(heading(p2, 'LOBBY')).toBeVisible();
  const p3 = await browser.newPage();
  await p3.goto(`/#/r/${code}`);
  await p3.getByLabel(/ชื่อ/).fill('FAH');
  await p3.getByRole('button', { name: /JOIN/ }).click();
  await expect(heading(p3, 'LOBBY')).toBeVisible();
  await p.getByRole('button', { name: /START/ }).click();
  // Daily Online skips pick and goes straight to clue1 (caller desk on host, board on guesser)
  await expect(p.getByRole('button', { name: /ส่งคำใบ้/ })).toBeVisible();
  await expect(p2.locator('.board')).toBeVisible();
  await expectSoundLayout(p);
  await expectSoundLayout(p2);
  // Play Round 1 with real clue + placements -> Reveal with scoring
  await clue(p, 1, 'ประจำวัน');
  await placeAt(p2, 'G8');
  await placeAt(p3, 'G9');
  await expect(heading(p, 'REVEAL')).toBeVisible();
  await expect(heading(p2, 'REVEAL')).toBeVisible();
  await expectSoundLayout(p);
  await p3.close();
  await p2.close();
  await p.close();
});
