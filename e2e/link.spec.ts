import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import jsQR from 'jsqr';
import { expectSoundLayout } from './audit';
import { atTheDoor, closeDevices, codeOf, device, guest, host, onTheLine, pegOf, seatOf, seats, watcher } from './helpers';
import { sizeOf } from './sizes';

/**
 * Link Play up to the start of a game: getting into a room and everything in its lobby.
 * Every test opens a room of its own on the game server the suite runs against.
 */

test.afterEach(closeDevices);

const at = (path: string): RegExp => new RegExp(`#${path}$`);

/** A 2 x 3 block of ink: what three taps down the middle draw while mirror drawing is on. */
const BLOCK = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);

async function drawBlock(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'ล้าง' }).click();
  for (const y of [3, 4, 5]) await page.locator(`.canvas [data-dot="${y * 8 + 3}"]`).click();
}

/**
 * How many lines the words of an element are set on. With `own`, only the words that are the
 * element's own are counted: a button's name, not the note beside it.
 */
const linesOf = (of: Locator, own = false): Promise<number> =>
  of.evaluate((el, ownOnly) => {
    const words = ownOnly ? [...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '') : el;
    if (!words) return 0;
    const range = document.createRange();
    range.selectNodeContents(words);
    const size = parseFloat(getComputedStyle(el).fontSize);
    const tops: number[] = [];
    for (const box of range.getClientRects()) {
      if (box.width > 0 && !tops.some((top) => Math.abs(top - box.top) < size / 2)) tops.push(box.top);
    }
    return tops.length;
  }, own);

const myPeg = (page: Page) => page.getByRole('link', { name: /ออกแบบตัวละคร/ });
const stock = (page: Page, name: string) => page.getByRole('button', { name: `แบบสำเร็จ ${name}` });

// ── getting in ──────────────────────────────────────────────────────────────

test('create a room, friends join by code and by link, and the lobby shows everyone', async ({ browser }) => {
  const a = await device(browser);
  const lines: string[] = [];
  a.on('websocket', (line) => lines.push(line.url()));
  await host(browser, 'MALI', a);
  const code = await codeOf(a);
  await expect(a).toHaveURL(at(`/r/${code}`));
  const b = await guest(browser, code, 'TON'); // types the code on the Link Play screen
  const c = await device(browser);
  await c.goto(`/#/r/${code.toLowerCase()}`); // opens the link a friend sent, as it was typed
  await c.getByLabel(/ชื่อ/).fill('FAH');
  await c.getByRole('button', { name: /JOIN ROOM/ }).click();

  for (const page of [a, b, c]) {
    await expect(seats(page)).toHaveText(['MALI', 'TON', 'FAH']);
    await expect(page.getByText('3 / 10')).toBeVisible();
    await expect(page.getByTestId('room-code')).toHaveText(code);
    await expect(page.getByText('LINK OK')).toBeVisible();
  }
  await expect(c).toHaveURL(at(`/r/${code}`));

  // Who is who.
  await expect(seatOf(a, 'MALI')).toContainText('HOST');
  await expect(seatOf(a, 'MALI')).toContainText('YOU');
  await expect(seatOf(a, 'TON')).not.toContainText('YOU');
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await expect(seatOf(b, 'TON')).not.toContainText('HOST');
  await expect(seatOf(b, 'MALI')).toContainText('HOST');
  await expect(seatOf(b, 'MALI')).not.toContainText('YOU');
  await expect(pegOf(c, 'MALI')).toHaveAttribute('data-shape', 'orb');
  await expect(pegOf(c, 'TON')).toHaveAttribute('data-shape', 'cube');
  await expect(pegOf(c, 'FAH')).toHaveAttribute('data-shape', 'pyra');

  // Only the host starts the game.
  await expect(b.getByRole('button', { name: /START GAME/ })).toHaveCount(0);
  await expect(a.getByRole('button', { name: /START GAME/ })).toBeEnabled();
  for (const page of [a, b]) await expectSoundLayout(page);
  // The line the room was made on is the one its lobby goes on with: nobody was gone for a moment.
  expect(lines).toHaveLength(1);
});

test('the QR code holds the room link', async ({ browser, baseURL }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const qr = a.getByRole('img', { name: /QR/ });
  const picture = await qr.screenshot();

  // Read back from the pixels a camera would see, by a decoder that had no part in drawing them.
  const { data, width, height } = await a.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    const pixels = pen.getImageData(0, 0, canvas.width, canvas.height);
    return { data: Array.from(pixels.data), width: pixels.width, height: pixels.height };
  }, picture.toString('base64'));
  expect(jsQR(new Uint8ClampedArray(data), width, height)?.data).toBe(`${baseURL}/#/r/${code}`);

  // Four empty modules all around: without them a camera does not find the corners.
  const across = Number((await qr.getAttribute('viewBox'))!.split(' ')[2]);
  expect((across - 8 - 17) % 4).toBe(0);
  const dark = (col: number, row: number): boolean => {
    const i = (Math.floor(((row + 0.5) * height) / across) * width + Math.floor(((col + 0.5) * width) / across)) * 4;
    return data[i]! + data[i + 1]! + data[i + 2]! < 300;
  };
  expect(dark(4, 4)).toBe(true); // the corner of the first finder pattern
  const inMargin: string[] = [];
  for (let i = 0; i < across; i++) {
    for (let q = 0; q < 4; q++) {
      if (dark(i, q) || dark(q, i) || dark(i, across - 1 - q) || dark(across - 1 - q, i)) inMargin.push(`${i}/${q}`);
    }
  }
  expect(inMargin).toEqual([]);
});

test('a taken name is refused with a reason, and a second TON cannot sit', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  await guest(browser, code, 'TON');

  // By the link: nothing happens without a name, and the form says why it stays.
  const c = await device(browser);
  const tries: string[] = [];
  c.on('websocket', (line) => tries.push(line.url()));
  // (What hangs off a room's address is for those inside: from outside it is the door.)
  for (const part of ['rules', 'seat']) {
    await c.goto(`/#/r/${code}/${part}`);
    await expect(c, part).toHaveURL(at(`/r/${code}`));
  }
  const join = c.getByRole('button', { name: /JOIN ROOM/ });
  await expect(join).toBeDisabled();
  await expect(c.getByText(/ใส่ชื่อก่อน/)).toBeVisible();
  // (A browser that sends the form all the same, on Enter, asks the room for nothing.)
  await c.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await c.getByLabel(/ชื่อ/).fill('ton');
  await expect(c.getByText(/ใส่ชื่อก่อน/)).toHaveCount(0);
  await join.click();
  await expect(c.getByText(/ชื่อนี้มีคนใช้/)).toBeVisible();
  await expect(join).toBeVisible();
  await expect(seats(a)).toHaveText(['MALI', 'TON']);
  await expectSoundLayout(c);
  // The complaint was about the old name: it goes when the name changes.
  await c.getByLabel(/ชื่อ/).fill('TOM');
  await expect(c.getByText(/ชื่อนี้มีคนใช้/)).toHaveCount(0);
  expect(tries).toHaveLength(1); // the one try, as ton

  // By the code, from the Link Play screen: the same answer, at the room's own door.
  const d = await device(browser);
  await atTheDoor(d, code, 'Ton');
  await d.getByRole('button', { name: 'JOIN', exact: true }).click();
  await expect(d.getByText(/ชื่อนี้มีคนใช้/)).toBeVisible();
  await expect(d).toHaveURL(at(`/r/${code}`));
  await expect(seats(a)).toHaveText(['MALI', 'TON']);

  // Another name gets the seat, with the character made here at the door.
  await d.getByLabel(/ชื่อ/).fill('NAM');
  await myPeg(d).click();
  await expect(d).toHaveURL(at(`/r/${code}/peg`));
  await expect(d.getByRole('heading', { name: 'CHARACTER' })).toBeVisible();
  await stock(d, 'เพชร').click();
  await d.getByRole('button', { name: /SAVE/ }).click();
  await expect(d).toHaveURL(at(`/r/${code}`));
  await expect(myPeg(d).locator('svg')).toHaveAttribute('data-shape', 'gem');
  await d.getByRole('button', { name: /JOIN ROOM/ }).click();
  for (const page of [a, d]) {
    await expect(seats(page)).toHaveText(['MALI', 'TON', 'NAM']);
    await expect(pegOf(page, 'NAM')).toHaveAttribute('data-shape', 'gem');
  }
});

test('a seat held in a room is taken up again, whichever way its player comes back', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  for (const way of ['JOIN', 'WATCH']) {
    await b.getByRole('link', { name: 'ย้อนกลับ' }).click();
    await expect(b).toHaveURL(at('/link'));
    await expect(seatOf(a, 'TON')).toContainText('OFFLINE');
    await b.getByLabel(/รหัสห้อง/).fill(code);
    await b.getByRole('button', { name: way, exact: true }).click();
    // Not a second TON asking for a seat, and not TON looking on at TON's own seat.
    await expect(seatOf(b, 'TON'), way).toContainText('YOU');
    await expect(seats(a)).toHaveText(['MALI', 'TON']);
    await expect(seatOf(a, 'TON')).not.toContainText('OFFLINE');
  }

  // Going anywhere else from the lobby lets go of the line just the same.
  await b.goto('/#/');
  await expect(b.getByRole('link', { name: `REJOIN ${code}` })).toBeVisible();
  await expect(seatOf(a, 'TON')).toContainText('OFFLINE');

  // Another room's address is another visit: what is said at its door is about that room alone.
  const other = await codeOf(await host(browser, 'BOSS'));
  await b.goto(`/#/r/${code}`);
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await b.goto(`/#/r/${other}`);
  await expect(b.getByRole('button', { name: /JOIN ROOM/ })).toBeVisible();
  await expect(b.getByText(/ที่นั่งเดิมของคุณไม่อยู่แล้ว/)).toHaveCount(0);
  await expect(seatOf(a, 'TON')).toContainText('OFFLINE');
});

test('a full table: names, rules and buttons keep to one line each, and an eleventh player may only look on', async ({ browser }) => {
  test.setTimeout(240_000); // eleven devices: on a tablet in WebKit nine of them have taken 80 of the 90 seconds `slow` allows
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  // The widest name there can be, and a name in Thai.
  const names = ['TON', 'WWWWWWWW', 'สมชายใจดี', 'BOSS', 'NAM', 'JAY', 'PIM', 'KEN', 'MINT'];
  const friends: Page[] = [];
  for (const name of names) friends.push(await guest(browser, code, name));
  const b = friends[0]!;

  for (const page of [a, b]) {
    await expect(seats(page)).toHaveText(['MALI', ...names]);
    await expect(page.getByText('10 / 10')).toBeVisible();
    await expect(page.getByText('EMPTY')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    for (const name of await seats(page).all()) expect(await linesOf(name), await name.innerText()).toBe(1);
    expect(await linesOf(page.getByText(/^GOAL 30/))).toBe(1);
    await expectSoundLayout(page);
  }
  // What a big button is called is not broken in two; its note goes under it where there is no room beside.
  expect(await linesOf(a.getByRole('button', { name: /START GAME/ }), true)).toBe(1);
  // The host asks once before a seat is emptied: the question fits the seat it is asked on.
  await a.getByRole('button', { name: /BOSS/ }).click();
  expect(await linesOf(seatOf(a, 'BOSS').getByText(/เชิญออก/))).toBe(1);

  // An eleventh player is told why there is no seat, and is offered what is left: to look on.
  const late = await device(browser);
  await late.goto(`/#/r/${code}`);
  await late.getByLabel(/ชื่อ/).fill('LATE');
  await late.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(late.getByText(/ห้องเต็มแล้ว/)).toBeVisible();
  // Another name would not help: the reason stays.
  await late.getByLabel(/ชื่อ/).fill('LATER');
  await expect(late.getByText(/ห้องเต็มแล้ว/)).toBeVisible();
  const watch = late.getByRole('button', { name: /WATCH ONLY/ });
  await expect(watch).toHaveCSS('background-color', 'rgb(22, 41, 28)'); // the lit button of the two
  await expect(late.getByRole('button', { name: /JOIN ROOM/ })).toHaveCSS('background-color', 'rgb(203, 220, 122)');
  for (const name of [/JOIN ROOM/, /WATCH ONLY/]) expect(await linesOf(late.getByRole('button', { name }), true)).toBe(1);
  await expectSoundLayout(late);
  await expect(seats(a)).toHaveCount(10);
  await watch.click();
  await expect(late.getByRole('heading', { name: 'LOBBY' })).toBeVisible();
  await expect(seats(late)).toHaveText(['MALI', ...names]);
  await expect(late.getByRole('button', { name: /LEAVE/ })).toHaveCount(0);
});

test('a room that does not exist says so', async ({ page }) => {
  await page.goto('/#/r/ZZZZ');
  await page.getByLabel(/ชื่อ/).fill('TON');
  await page.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(page.getByText(/ไม่พบห้อง/)).toBeVisible();
  await expect(page.getByRole('button', { name: /RETRY/ })).toHaveCount(0); // trying again finds no room either
  await expectSoundLayout(page);
  await page.getByRole('link', { name: /BACK/ }).click();
  await expect(page).toHaveURL(at('/link'));

  // Looking on finds nothing either.
  await page.goto('/#/r/ZZZZ');
  await page.getByRole('button', { name: /WATCH ONLY/ }).click();
  await expect(page.getByText(/ไม่พบห้อง/)).toBeVisible();

  // What is no room code at all leads back to where one is asked for.
  for (const bad of ['ab', 'O0O0', 'ZZZZZ', '%E0%A4%A']) {
    await page.goto(`/#/r/${bad}`);
    await expect(page, bad).toHaveURL(at('/link'));
    await expect(page.getByRole('heading', { name: 'LINK PLAY' })).toBeVisible();
  }
});

test('the Link Play screen: no name, no room; the name and the character are remembered', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);

  const b = await device(browser);
  await b.goto('/#/link');
  await expect(b.getByRole('heading', { name: 'LINK PLAY' })).toBeVisible();
  const create = b.getByRole('button', { name: /CREATE ROOM/ });
  const join = b.getByRole('button', { name: 'JOIN', exact: true });
  const watch = b.getByRole('button', { name: 'WATCH', exact: true });
  await b.evaluate(() => document.fonts.ready);
  expect(await linesOf(create, true)).toBe(1);
  const name = b.getByLabel(/ชื่อ/);
  const room = b.getByLabel(/รหัสห้อง/);
  await expect(name).toHaveValue('');
  for (const button of [create, join, watch]) await expect(button).toBeDisabled();
  await expect(b.getByText(/ใส่ชื่อก่อน/)).toBeVisible();
  await expect(b.getByText(/ไม่ใช้ I, O, 0 และ 1/)).toHaveCount(0); // nothing typed is nothing wrong
  await expectSoundLayout(b);

  // A code alone is enough to look on, not to sit down.
  await room.fill(code);
  await expect(watch).toBeEnabled();
  await expect(join).toBeDisabled();
  // (A browser that sends the form all the same, on Enter, goes nowhere.)
  await b.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(b).toHaveURL(at('/link'));
  // A name of spaces is no name; a long one is cut to eight.
  await name.fill('   ');
  await expect(create).toBeDisabled();
  await name.fill('ABCDEFGHIJKL');
  await expect(name).toHaveValue('ABCDEFGH');
  await expect(create).toBeEnabled();
  await expect(join).toBeEnabled();
  await expect(b.getByText(/ใส่ชื่อก่อน/)).toHaveCount(0);

  // What cannot be a room code is said to be none.
  await room.fill('ab');
  await expect(join).toBeDisabled();
  await expect(watch).toBeDisabled();
  await expect(b.getByText(/ไม่ใช้ I, O, 0 และ 1/)).toHaveCount(0); // a code still being typed is not a wrong one
  await room.fill('ABIO');
  await expect(join).toBeDisabled();
  await expect(b.getByText(/ไม่ใช้ I, O, 0 และ 1/)).toBeVisible();
  await room.fill('k7-q2x');
  await expect(room).toHaveValue('K7Q2');
  await expect(b.getByText(/ไม่ใช้ I, O, 0 และ 1/)).toHaveCount(0);

  // The character is designed before there is any room...
  await name.fill('TON');
  await myPeg(b).click();
  await expect(b).toHaveURL(at('/link/peg'));
  await expect(b.getByRole('heading', { name: 'CHARACTER' })).toBeVisible();
  await stock(b, 'เพชร').click();
  await b.getByRole('button', { name: /SAVE/ }).click();
  await expect(b).toHaveURL(at('/link'));
  await expect(myPeg(b).locator('svg')).toHaveAttribute('data-shape', 'gem');
  await expect(myPeg(b)).not.toHaveAccessibleName(/วาดเอง/);
  // ...is remembered together with the name...
  await b.reload();
  await expect(b.getByLabel(/ชื่อ/)).toHaveValue('TON');
  await expect(myPeg(b).locator('svg')).toHaveAttribute('data-shape', 'gem');
  // ...and is the one that sits down.
  await b.getByLabel(/รหัสห้อง/).fill(code);
  await b.getByRole('button', { name: 'JOIN', exact: true }).click();
  for (const page of [a, b]) await expect(pegOf(page, 'TON')).toHaveAttribute('data-shape', 'gem');
});

test('home: Link Play, the code row on a phone, and the way back to a room', async ({ browser }, info) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);

  const b = await device(browser);
  await b.goto('/');
  await expect(b.getByRole('link', { name: /LINK PLAY/ })).toBeVisible();
  await expect(b.getByRole('link', { name: /REJOIN/ })).toHaveCount(0);
  const field = b.getByLabel(/มีรหัสห้องแล้ว/);
  if (sizeOf(info) === 'phone') {
    // A phone has the short way in: the code, straight from the first screen, however it is typed.
    const join = b.getByRole('button', { name: 'JOIN', exact: true });
    await expect(join).toBeDisabled();
    await field.fill(`${code.slice(0, 2)} ${code.slice(2)}`.toLowerCase());
    await expect(field).toHaveValue(code);
    await join.click();
    await expect(b).toHaveURL(at(`/r/${code}`));
    await b.getByLabel(/ชื่อ/).fill('TON');
    await b.getByRole('button', { name: /JOIN ROOM/ }).click();
  } else {
    await expect(field).toBeHidden();
    await b.getByRole('link', { name: /LINK PLAY/ }).click();
    await expect(b).toHaveURL(at('/link'));
    await b.getByLabel(/ชื่อ/).fill('TON');
    await b.getByLabel(/รหัสห้อง/).fill(code);
    await b.getByRole('button', { name: 'JOIN', exact: true }).click();
  }
  await expect(seats(b)).toHaveText(['MALI', 'TON']);

  // Going back keeps the seat. The others see its player gone for now...
  await b.getByRole('link', { name: 'ย้อนกลับ' }).click();
  await expect(b).toHaveURL(at('/link'));
  await expect(seatOf(a, 'TON')).toContainText('OFFLINE');
  await expect(seats(a)).toHaveText(['MALI', 'TON']);
  // ...and the first screen offers the way back, first of all.
  await b.goto('/#/');
  const rejoin = b.getByRole('link', { name: `REJOIN ${code}` });
  await expect(rejoin).toBeVisible();
  await expect(b.getByRole('navigation').getByRole('link').first()).toContainText('REJOIN');
  await expectSoundLayout(b, { fits: true });
  // With a game of Pass & Play left unfinished as well, the first screen still shows everything at once.
  await b.goto('/#/setup');
  await b.getByRole('button', { name: /START/ }).click();
  await b.goto('/#/');
  await expect(b.getByRole('link', { name: /CONTINUE/ })).toBeVisible();
  await expect(rejoin).toBeVisible();
  await b.evaluate(() => document.fonts.ready);
  await expectSoundLayout(b, { fits: true });
  await rejoin.click();
  await expect(b).toHaveURL(at(`/r/${code}`));
  await expect(seats(b)).toHaveText(['MALI', 'TON']);
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await expect(b.getByRole('button', { name: /JOIN ROOM/ })).toHaveCount(0);
  await expect(seatOf(a, 'TON')).not.toContainText('OFFLINE');
});

// ── in the lobby ────────────────────────────────────────────────────────────

test('a character drawn in the lobby shows on every device, and a taken head cannot be chosen', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  await expect(pegOf(a, 'MALI')).toHaveAttribute('data-shape', 'orb');
  await expect(pegOf(a, 'TON')).toHaveAttribute('data-shape', 'cube');

  // TON draws a head of their own. The host's ready-made head is not to be had.
  await myPeg(b).click();
  await expect(b).toHaveURL(at(`/r/${code}/peg`));
  await expect(b.getByRole('heading', { name: 'CHARACTER' })).toBeVisible();
  await expect(stock(b, 'ลูกแก้ว')).toBeDisabled();
  await expect(stock(b, 'เพชร')).toBeEnabled();
  await drawBlock(b);
  await b.getByRole('button', { name: /SAVE/ }).click();
  await expect(b).toHaveURL(at(`/r/${code}`));
  for (const page of [a, b]) await expect(pegOf(page, 'TON')).toHaveAttribute('data-art', BLOCK);

  // Nobody else may look the same.
  await myPeg(a).click();
  await drawBlock(a);
  await expect(a.getByText('ซ้ำกับตัวละครของคนอื่น')).toBeVisible();
  await expect(a.getByRole('button', { name: /SAVE/ })).toBeDisabled();
  // A ready-made head nobody holds is free.
  await stock(a, 'เพชร').click();
  await a.getByRole('button', { name: /SAVE/ }).click();
  await expect(a).toHaveURL(at(`/r/${code}`));
  for (const page of [a, b]) {
    await expect(pegOf(page, 'MALI')).toHaveAttribute('data-shape', 'gem');
    await expect(pegOf(page, 'TON')).toHaveAttribute('data-art', BLOCK);
  }

  // The look is the room's, so it is still there after a reload...
  await b.reload();
  await expect(pegOf(b, 'TON')).toHaveAttribute('data-art', BLOCK);
  // ...and the device's own, for the next room.
  await b.getByRole('link', { name: 'ย้อนกลับ' }).click();
  await expect(b).toHaveURL(at('/link'));
  await expect(myPeg(b).locator('svg')).toHaveAttribute('data-art', BLOCK);
  await expect(myPeg(b)).toHaveAccessibleName(/วาดเอง/);

  // A drawing can be given up again for the ready-made head that was its player's all along.
  await b.goBack();
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await myPeg(b).click();
  await stock(b, 'ลูกเต๋า').click();
  await b.getByRole('button', { name: /SAVE/ }).click();
  for (const page of [a, b]) {
    await expect(pegOf(page, 'TON')).toHaveAttribute('data-shape', 'cube');
    await expect(pegOf(page, 'TON')).not.toHaveAttribute('data-art');
  }
});

test('a head someone else took first is refused, back in the lobby, with the reason', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await device(browser);
  const line = await onTheLine(b);
  await guest(browser, code, 'TON', b);
  await expect(seats(b)).toHaveText(['MALI', 'TON']);

  // TON has the diamond chosen but not saved, and hears nothing more from the server...
  await myPeg(b).click();
  await stock(b, 'เพชร').click();
  line.hold();
  // ...while MALI takes it.
  await myPeg(a).click();
  await stock(a, 'เพชร').click();
  await a.getByRole('button', { name: /SAVE/ }).click();
  await expect(pegOf(a, 'MALI')).toHaveAttribute('data-shape', 'gem');

  await b.getByRole('button', { name: /SAVE/ }).click();
  line.release();
  await expect(b).toHaveURL(at(`/r/${code}`));
  await expect(b.getByText(/มีคนเลือกไปก่อน/)).toBeVisible();
  await expect(pegOf(b, 'TON')).toHaveAttribute('data-shape', 'cube');
  await expect(pegOf(b, 'MALI')).toHaveAttribute('data-shape', 'gem');
  await expectSoundLayout(b);
});

test('only the host changes the rules; everyone sees the change', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  const rules = (page: Page) => page.getByRole('link', { name: /RULES/ });
  const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
  for (const page of [a, b]) {
    await expect(rules(page)).toContainText('GOAL 30 · 5/3/1 · CART M');
    await expect(rules(page)).toContainText('ซ้ำช่องได้');
  }
  await expect(rules(a)).toContainText('แก้กติกา');
  await expect(rules(b)).toContainText('ดูกติกา');

  // The guest may look, not touch...
  await rules(b).click();
  await expect(b).toHaveURL(at(`/r/${code}/rules`));
  await expect(b.getByRole('heading', { name: 'RULES' })).toBeVisible();
  await expect(b.getByText('เฉพาะเจ้าของห้องแก้กติกาได้')).toBeVisible();
  const controls = b.locator('.stepper__btn, .seg__btn');
  expect(await controls.count()).toBeGreaterThan(20);
  for (const control of await controls.all()) await expect(control).toBeDisabled();

  // ...and sees the host's changes as they are made.
  await rules(a).click();
  await group(a, 'แต้มเส้นชัยสำเร็จรูป').getByRole('button', { name: '40', exact: true }).click();
  await group(a, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ห้ามซ้ำ' }).click();
  for (const page of [a, b]) {
    await expect(group(page, 'แต้มเส้นชัย').getByRole('status')).toHaveText('40');
    await expect(group(page, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ห้ามซ้ำ' })).toHaveAttribute('aria-pressed', 'true');
  }

  // Placing together leaves the other choice as it was, and open.
  await group(a, 'ลำดับปักหมาก').getByRole('button', { name: 'พร้อมกัน' }).click();
  await expect(group(b, 'ลำดับปักหมาก').getByRole('button', { name: 'พร้อมกัน' })).toHaveAttribute('aria-pressed', 'true');
  await group(a, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ซ้ำได้' }).click();
  await expect(group(b, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ซ้ำได้' })).toHaveAttribute('aria-pressed', 'true');
  await group(a, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ห้ามซ้ำ' }).click();
  await expect(group(b, 'ปักซ้ำช่องเดียวกัน').getByRole('button', { name: 'ห้ามซ้ำ' })).toHaveAttribute('aria-pressed', 'true');
  await expectSoundLayout(b);

  await a.getByRole('link', { name: /OK/ }).click();
  await b.getByRole('link', { name: /OK/ }).click();
  for (const page of [a, b]) {
    await expect(page).toHaveURL(at(`/r/${code}`));
    await expect(rules(page)).toContainText('GOAL 40 · 5/3/1 · CART M');
    await expect(rules(page)).toContainText('ห้ามซ้ำช่อง');
  }
});

test('reloading keeps the seat; the host can remove a player; the removed player is told', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  const c = await guest(browser, code, 'FAH');

  await b.reload();
  await expect(b.getByRole('heading', { name: 'LOBBY' })).toBeVisible();
  await expect(seats(b)).toHaveText(['MALI', 'TON', 'FAH']);
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await expect(b.getByRole('button', { name: /JOIN ROOM/ })).toHaveCount(0);
  await expect(seats(a)).toHaveText(['MALI', 'TON', 'FAH']);
  await expect(seatOf(a, 'TON')).not.toContainText('OFFLINE');

  // Only the host removes, and it takes two presses.
  await expect(b.getByRole('button', { name: /FAH/ })).toHaveCount(0);
  await a.getByRole('button', { name: /FAH/ }).click();
  await expect(a.getByRole('button', { name: /FAH/ })).toContainText('แตะซ้ำเพื่อเชิญออก');
  await expect(seats(c)).toHaveText(['MALI', 'TON', 'FAH']);
  // Turning to something else takes the question back.
  await a.getByRole('heading', { name: 'PLAYERS' }).click();
  await expect(a.getByRole('button', { name: /FAH/ })).not.toContainText('แตะซ้ำ');
  await a.getByRole('button', { name: /FAH/ }).click();
  await expect(a.getByRole('button', { name: /FAH/ })).toContainText('แตะซ้ำเพื่อเชิญออก');
  await a.getByRole('button', { name: /TON/ }).click();
  await expect(a.getByRole('button', { name: /FAH/ })).not.toContainText('แตะซ้ำ');
  await expect(a.getByRole('button', { name: /TON/ })).toContainText('แตะซ้ำเพื่อเชิญออก');
  await a.getByRole('button', { name: /FAH/ }).click();
  await expect(a.getByRole('button', { name: /TON/ })).not.toContainText('แตะซ้ำ');
  await a.getByRole('button', { name: /FAH/ }).click();

  await expect(c.getByText(/ถูกเชิญออก/)).toBeVisible();
  await expect(c.getByRole('button', { name: /RETRY/ })).toHaveCount(0); // the seat is not there to try for
  for (const page of [a, b]) await expect(seats(page)).toHaveText(['MALI', 'TON']);
  await expectSoundLayout(c);
  // The seat is gone from the device too: nothing offers to go back to it.
  await c.getByRole('link', { name: /BACK/ }).click();
  await expect(c).toHaveURL(at('/link'));
  await c.goto('/#/');
  await expect(c.getByRole('link', { name: /LINK PLAY/ })).toBeVisible();
  await expect(c.getByRole('link', { name: /REJOIN/ })).toHaveCount(0);
});

test('a seat taken away while its player was gone: the room asks for a name again', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  await b.getByRole('link', { name: 'ย้อนกลับ' }).click();
  await expect(seatOf(a, 'TON')).toContainText('OFFLINE');
  await a.getByRole('button', { name: /TON/ }).click();
  await a.getByRole('button', { name: /TON/ }).click();
  await expect(seats(a)).toHaveText(['MALI']);

  // The device still believes in its seat, until the room says otherwise.
  await b.goto('/#/');
  await b.getByRole('link', { name: `REJOIN ${code}` }).click();
  await expect(b.getByText(/ที่นั่งเดิมของคุณไม่อยู่แล้ว/)).toBeVisible();
  await expect(b.getByLabel(/ชื่อ/)).toHaveValue('TON');
  await b.getByRole('button', { name: /JOIN ROOM/ }).click();
  for (const page of [a, b]) await expect(seats(page)).toHaveText(['MALI', 'TON']);
});

test('leaving gives the seat up, and the room goes to the next player', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  const c = await guest(browser, code, 'FAH');
  await c.getByRole('button', { name: /LEAVE/ }).click();
  await expect(c).toHaveURL(at('/link'));
  for (const page of [a, b]) await expect(seats(page)).toHaveText(['MALI', 'TON']);
  // Nothing is kept of the seat: the first screen does not offer it, and the room's link asks for a name.
  await c.goto('/#/');
  await expect(c.getByRole('link', { name: /LINK PLAY/ })).toBeVisible();
  await expect(c.getByRole('link', { name: /REJOIN/ })).toHaveCount(0);
  await c.goto(`/#/r/${code}`);
  await expect(c.getByRole('button', { name: /JOIN ROOM/ })).toBeVisible();

  // The host leaves: the next in line has the room, and its buttons.
  await expect(b.getByRole('button', { name: /START GAME/ })).toHaveCount(0);
  await a.getByRole('button', { name: /LEAVE/ }).click();
  await expect(a).toHaveURL(at('/link'));
  await expect(seats(b)).toHaveText(['TON']);
  await expect(seatOf(b, 'TON')).toContainText('HOST');
  await expect(b.getByRole('button', { name: /START GAME/ })).toBeVisible();
  await expect(b.getByRole('link', { name: /RULES/ })).toContainText('แก้กติกา');
});

test('someone looking on sees the lobby without a player’s buttons, and can ask for a seat', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const w = await device(browser);
  const lines: string[] = [];
  w.on('websocket', (line) => lines.push(line.url()));
  await watcher(browser, code, w);
  await expect(seats(w)).toHaveText(['MALI']);
  await expect(w.getByText('1 / 10')).toBeVisible();
  await expect(w.getByTestId('room-code')).toHaveText(code);
  await expect(w.getByRole('img', { name: /QR/ })).toBeVisible();
  for (const name of [/START GAME/, /LEAVE/]) await expect(w.getByRole('button', { name })).toHaveCount(0);
  await expect(myPeg(w)).toHaveCount(0);
  await expect(w.getByRole('link', { name: /RULES/ })).toContainText('ดูกติกา');
  // The table does not list who looks on.
  await expect(seats(a)).toHaveText(['MALI']);
  await expectSoundLayout(w);

  await w.getByRole('link', { name: /ขอที่นั่ง/ }).click();
  await expect(w).toHaveURL(at(`/r/${code}/seat`));
  const join = w.getByRole('button', { name: /JOIN ROOM/ });
  await w.getByLabel(/ชื่อ/).fill('mali');
  await join.click();
  await expect(w.getByText(/ชื่อนี้มีคนใช้/)).toBeVisible();
  await expect(w).toHaveURL(at(`/r/${code}/seat`)); // refused, and still looking on
  await expect(seats(a)).toHaveText(['MALI']);
  await w.getByLabel(/ชื่อ/).fill('WIN');
  // The character for the seat: the heads at the table are known to be taken, and saving leads back to the form.
  await myPeg(w).click();
  await expect(w).toHaveURL(at(`/r/${code}/peg`));
  await expect(stock(w, 'ลูกแก้ว')).toBeDisabled();
  await stock(w, 'เพชร').click();
  await w.getByRole('button', { name: /SAVE/ }).click();
  await expect(w).toHaveURL(at(`/r/${code}/seat`));
  await join.click();
  for (const page of [a, w]) {
    await expect(seats(page)).toHaveText(['MALI', 'WIN']);
    await expect(pegOf(page, 'WIN')).toHaveAttribute('data-shape', 'gem');
  }
  await expect(seatOf(w, 'WIN')).toContainText('YOU');
  await expect(w).toHaveURL(at(`/r/${code}`));
  // Looking on and sitting down went over one and the same line.
  expect(lines).toHaveLength(1);
  await expect(w.getByRole('button', { name: /LEAVE/ })).toBeVisible();
  // A seat of their own now: it survives a reload.
  await w.reload();
  await expect(seatOf(w, 'WIN')).toContainText('YOU');
});

test('the game starts with three connected players; who comes later may only watch', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const start = a.getByRole('button', { name: /START GAME/ });
  await expect(start).toBeDisabled();
  await expect(a.getByText(/อย่างน้อย 3 คน/)).toBeVisible();
  const b = await guest(browser, code, 'TON');
  await expect(start).toBeDisabled();
  await expect(b.getByText(/รอ MALI กดเริ่มเกม/)).toBeVisible();
  await expect(a.getByText(/รอ MALI กดเริ่มเกม/)).toHaveCount(0);
  const c = await guest(browser, code, 'FAH');
  await expect(start).toBeEnabled();
  await expect(a.getByText(/อย่างน้อย 3 คน/)).toHaveCount(0);

  // A seat whose player is away does not count.
  await c.getByRole('link', { name: 'ย้อนกลับ' }).click();
  await expect(seatOf(a, 'FAH')).toContainText('OFFLINE');
  await expect(start).toBeDisabled();
  await c.goBack();
  await expect(seatOf(c, 'FAH')).toContainText('YOU');
  await expect(start).toBeEnabled();

  await start.click();
  for (const page of [a, b, c]) await expect(page.getByRole('heading', { name: 'LOBBY' })).toHaveCount(0);
  // The game is on, at the room's own address: the first seat calls, the others wait for the colour.
  await expect(a.getByRole('heading', { name: 'CALLER' })).toBeVisible();
  for (const page of [b, c]) await expect(page.getByTestId('turn')).toContainText('MALI');
  for (const page of [a, b, c]) await expect(page).toHaveURL(new RegExp(`#/r/${code}$`));

  const d = await device(browser);
  await d.goto(`/#/r/${code}`);
  await d.getByLabel(/ชื่อ/).fill('NAM');
  await d.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(d.getByText(/เกมเริ่มไปแล้ว/)).toBeVisible();
  await expect(d.getByRole('button', { name: /WATCH ONLY/ })).toHaveCSS('background-color', 'rgb(22, 41, 28)');
  await d.getByRole('button', { name: /WATCH ONLY/ }).click();
  await expect(d.getByRole('button', { name: /JOIN ROOM/ })).toHaveCount(0);
  await expect(d.getByText(/เกมเริ่มไปแล้ว/)).toHaveCount(0);
  await expect(d.getByText('WATCHING')).toBeVisible();
  await expect(d.getByTestId('turn')).toContainText('MALI');
  // Nothing of the lobby is at a game's address: its side doors lead back to the table.
  await b.goto(`/#/r/${code}/rules`);
  await expect(b).toHaveURL(new RegExp(`#/r/${code}$`));
  await expect(b.getByTestId('turn')).toContainText('MALI');
});

test('copy link: the link is copied and said to be; a browser that will not copy lays it out to take by hand', async ({ browser, baseURL }) => {
  // The test keeps its hands off the real clipboard: it is the machine's, shared by every test running.
  const a = await device(browser);
  await a.addInitScript(() => {
    const win = window as unknown as { copied: string[]; refuse: boolean };
    win.copied = [];
    const writeText = async (text: string): Promise<void> => {
      if (win.refuse) throw new DOMException('not allowed', 'NotAllowedError');
      win.copied.push(text);
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });
  await host(browser, 'MALI', a);
  const code = await codeOf(a);
  const link = `${baseURL}/#/r/${code}`;

  const copy = a.getByRole('button', { name: /COPY LINK/ });
  await copy.click();
  await expect(a.getByText('คัดลอกแล้ว')).toBeVisible();
  expect(await a.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([link]);
  await expect(a.getByLabel('ลิงก์ห้อง')).toHaveCount(0);

  // The browser says no: the link is shown, ready to be selected.
  await a.evaluate(() => {
    (window as unknown as { refuse: boolean }).refuse = true;
  });
  await copy.click();
  const field = a.getByLabel('ลิงก์ห้อง');
  await expect(field).toHaveValue(link);
  await expect(field).toHaveJSProperty('readOnly', true);
  await expect(a.getByText('คัดลอกแล้ว')).toHaveCount(0);
  await expectSoundLayout(a);

  // A page not served over https has no clipboard to ask at all.
  const b = await device(browser);
  await b.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await guest(browser, code, 'TON', b);
  await b.getByRole('button', { name: /COPY LINK/ }).click();
  await expect(b.getByLabel('ลิงก์ห้อง')).toHaveValue(link);
});

// ── the line ────────────────────────────────────────────────────────────────

test('a seat opened in a second tab is taken over there, and the first tab says so', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  const again = await b.context().newPage();
  await again.goto(`/#/r/${code}`);
  await expect(seatOf(again, 'TON')).toContainText('YOU');
  await expect(b.getByText(/แท็บหรือเครื่องอื่น/)).toBeVisible();
  await expect(seats(a)).toHaveText(['MALI', 'TON']);
  await expect(seatOf(a, 'TON')).not.toContainText('OFFLINE');
  await expectSoundLayout(b);

  // The first tab can have the seat back: then the second is the one told.
  await b.getByRole('button', { name: /RETRY/ }).click();
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await expect(again.getByText(/แท็บหรือเครื่องอื่น/)).toBeVisible();
  await expect(seats(a)).toHaveText(['MALI', 'TON']);
});

test('a lost line says so, keeps the table on screen, and comes back by itself', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await device(browser);
  const line = await onTheLine(b);
  await guest(browser, code, 'TON', b);
  await expect(seats(b)).toHaveText(['MALI', 'TON']);
  await expect(b.getByText('LINK OK')).toBeVisible();
  const bar = b.getByText(/กำลังต่อใหม่/);
  await expect(bar).toHaveCount(0);

  line.down(true);
  line.cut();
  await expect(bar).toBeVisible();
  await expect(b.getByText('LINK OK')).toHaveCount(0);
  await expect(seats(b)).toHaveText(['MALI', 'TON']);
  await expect(seatOf(a, 'TON')).toContainText('OFFLINE');
  await expectSoundLayout(b);

  // The network is back: the page does not wait for its next try.
  line.down(false);
  await b.evaluate(() => dispatchEvent(new Event('online')));
  await expect(bar).toHaveCount(0);
  await expect(b.getByText('LINK OK')).toBeVisible();
  await expect(seatOf(b, 'TON')).toContainText('YOU');
  await expect(seatOf(a, 'TON')).not.toContainText('OFFLINE');
});

test('a room being opened is asked for once: the button waits with the player', async ({ browser }) => {
  const a = await device(browser);
  const line = await onTheLine(a);
  await a.goto('/#/link');
  await a.getByLabel(/ชื่อ/).fill('MALI');
  line.hold(); // the server's answer is on its way
  const create = a.getByRole('button', { name: /CREATE ROOM/ });
  await create.click();
  await expect(create).toBeDisabled();
  await expect(create).toContainText('กำลังสร้างห้อง');
  await expect(a).toHaveURL(at('/link'));
  line.release();
  await expect(a.getByRole('heading', { name: 'LOBBY' })).toBeVisible();
  await expect(seats(a)).toHaveText(['MALI']);
});

test('a press made while the line is down is not kept for later', async ({ browser }) => {
  const a = await device(browser);
  const line = await onTheLine(a);
  await host(browser, 'MALI', a);
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');
  await guest(browser, code, 'FAH');
  const start = a.getByRole('button', { name: /START GAME/ });
  const leave = a.getByRole('button', { name: /LEAVE/ });
  for (const button of [start, leave]) await expect(button).toBeEnabled();

  line.down(true);
  line.cut();
  await expect(a.getByText(/กำลังต่อใหม่/)).toBeVisible();
  // What cannot reach the room does not look as if it could...
  for (const button of [start, leave]) await expect(button).toBeDisabled();
  // ...and a question asked of the host here is answered here, and goes no further.
  const seat = a.getByRole('button', { name: /TON/ });
  await seat.click();
  await expect(seat).toContainText('แตะซ้ำเพื่อเชิญออก');
  await seat.click();
  await expect(seat).not.toContainText('แตะซ้ำ');

  line.down(false);
  await a.evaluate(() => dispatchEvent(new Event('online')));
  await expect(a.getByText('LINK OK')).toBeVisible();
  for (const button of [start, leave]) await expect(button).toBeEnabled();
  for (const page of [a, b]) await expect(seats(page)).toHaveText(['MALI', 'TON', 'FAH']);
  await expect(b.getByText(/ถูกเชิญออก/)).toHaveCount(0);
});

test('a server that cannot be reached is said so, and trying again works once it can', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await device(browser);
  const line = await onTheLine(b);
  line.down(true);
  await b.goto('/#/link');
  await b.getByLabel(/ชื่อ/).fill('TON');
  const create = b.getByRole('button', { name: /CREATE ROOM/ });
  await create.click();
  await expect(b.getByText(/ต่อเซิร์ฟเวอร์ไม่ได้/)).toBeVisible();
  await expect(create).toBeEnabled();
  await expect(b).toHaveURL(at('/link'));

  // The same at a room's door, which also offers to try again.
  await b.getByLabel(/รหัสห้อง/).fill(code);
  await b.getByRole('button', { name: 'JOIN', exact: true }).click();
  const retry = b.getByRole('button', { name: /RETRY/ });
  await expect(retry).toBeVisible();
  await expect(b.getByText(/ต่อเซิร์ฟเวอร์ไม่ได้/)).toBeVisible();
  await expect(b).toHaveURL(at(`/r/${code}`));
  await expect(seats(a)).toHaveText(['MALI']);

  line.down(false);
  await retry.click();
  await b.getByRole('button', { name: /JOIN ROOM/ }).click();
  for (const page of [a, b]) await expect(seats(page)).toHaveText(['MALI', 'TON']);
});

test('a page of an older build loads the new one once, and says so when that has not helped', async ({ browser }) => {
  const a = await host(browser, 'MALI');
  const code = await codeOf(a);
  const b = await device(browser);
  // A page that was built before the server was updated: whatever it says first, it says in an older protocol.
  await b.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const said = JSON.parse(String(message)) as Record<string, unknown>;
      server.send(JSON.stringify('v' in said ? { ...said, v: 0 } : said));
    });
    server.onMessage((message) => ws.send(message));
  });
  let loads = 0;
  b.on('load', () => {
    loads += 1;
  });

  await atTheDoor(b, code, 'TON');
  expect(loads).toBe(1);
  await b.getByRole('button', { name: 'JOIN', exact: true }).click();
  // Turned away as outdated, the page loads itself again by itself: a newer build would be fetched here.
  await expect.poll(() => loads).toBe(2);
  await expect(b).toHaveURL(at(`/r/${code}`));

  // The build it got is no newer. It says so, and does not go round again.
  await b.getByRole('button', { name: /JOIN ROOM/ }).click();
  await expect(b.getByText('เกมมีรุ่นใหม่แล้ว ปิดหน้านี้แล้วเปิดใหม่อีกครั้ง')).toBeVisible();
  await b.waitForTimeout(1_500);
  expect(loads).toBe(2);
  await expect(seats(a)).toHaveText(['MALI']);
});

test('a character drawn while the line is down stays in the editor and saves once the line is back', async ({ browser }) => {
  const a = await device(browser);
  const line = await onTheLine(a);
  await host(browser, 'MALI', a);
  const code = await codeOf(a);
  const b = await guest(browser, code, 'TON');

  await myPeg(a).click();
  await expect(a).toHaveURL(at(`/r/${code}/peg`));
  await drawBlock(a);
  const save = a.getByRole('button', { name: /SAVE/ });
  await expect(save).toBeEnabled();

  line.down(true);
  line.cut();
  await expect(save).toBeDisabled();
  await expect(a.locator('.char__side').getByRole('status')).toContainText('กำลังต่อใหม่');
  await expect(a).toHaveURL(at(`/r/${code}/peg`));

  line.down(false);
  await a.evaluate(() => dispatchEvent(new Event('online')));
  // The editor has no badge for the line: the note going and SAVE coming back are how it says so.
  await expect(save).toBeEnabled();
  await expect(a.locator('.char__side').getByRole('status')).toHaveCount(0);
  await save.click();
  await expect(a).toHaveURL(at(`/r/${code}`));
  for (const page of [a, b]) await expect(pegOf(page, 'MALI')).toHaveAttribute('data-art', BLOCK);
});
