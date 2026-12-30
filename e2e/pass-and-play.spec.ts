import { expect, test } from '@playwright/test';
import { expectSoundLayout } from './audit';

test('home shows the menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
  await expect(page.getByRole('link', { name: /PASS & PLAY/ })).toBeVisible();
  await page.getByRole('link', { name: /HOW TO PLAY/ }).click();
  await expect(page).toHaveURL(/#\/how$/);
  await expect(page.getByRole('heading', { name: 'HOW TO PLAY' })).toBeVisible();
});

test('a browser that cannot run the game is told so by the page itself', async ({ browser, page }) => {
  // The nearest thing to a browser too old for the game's code: one that runs none of it.
  const old = await browser.newContext({ javaScriptEnabled: false });
  const stuck = await old.newPage();
  await stuck.goto('/');
  await expect(stuck.getByText(/เบราว์เซอร์นี้เก่าเกินไป/)).toBeVisible();
  await expect(stuck.getByText(/too old/)).toBeVisible();
  await old.close();

  // Where the game runs, the line makes way for it.
  await page.goto('/');
  await expect(page.getByRole('link', { name: /PASS & PLAY/ })).toBeVisible();
  await expect(page.getByText(/เบราว์เซอร์นี้เก่าเกินไป/)).toHaveCount(0);
  await expect(page.getByText(/too old/)).toHaveCount(0);
});

test('language and sound choices stick after a reload', async ({ page }) => {
  await page.goto('/#/options');
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page.getByRole('group', { name: 'Sound', exact: true }).getByRole('button', { name: 'OFF', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Sound', exact: true }).getByRole('button', { name: 'OFF', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  await expect(page.getByText('Clue with words')).toBeVisible();
});

test('setup: the goal, the number of players and their names', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /PASS & PLAY/ }).click();
  await expect(page).toHaveURL(/#\/setup$/);

  const goal = page.getByRole('group', { name: 'แต้มเส้นชัย', exact: true });
  const lessGoal = goal.getByRole('button', { name: /^ลด/ });
  for (let i = 0; i < 4; i++) await lessGoal.click();
  await expect(goal.getByRole('status')).toHaveText('10');
  await expect(lessGoal).toBeDisabled();

  const presets = page.getByRole('group', { name: 'แต้มเส้นชัยสำเร็จรูป' });
  await presets.getByRole('button', { name: '40', exact: true }).click();
  await expect(goal.getByRole('status')).toHaveText('40');
  await expect(presets.getByRole('button', { name: '40', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const players = page.getByRole('group', { name: 'จำนวนผู้เล่น' });
  await expect(players.getByRole('status')).toHaveText('4');
  await players.getByRole('button', { name: /^ลด/ }).click();
  await expect(players.getByRole('status')).toHaveText('3');
  await players.getByRole('button', { name: /^ลด/ }).click();
  await expect(players.getByRole('status')).toHaveText('2');
  await expect(players.getByRole('button', { name: /^ลด/ })).toBeDisabled();
  await expect(page.getByRole('textbox')).toHaveCount(2);
  await players.getByRole('button', { name: /^เพิ่ม/ }).click();
  await expect(page.getByRole('textbox')).toHaveCount(3);

  const start = page.getByRole('button', { name: /START/ });
  await expect(start).toBeEnabled();
  await expect(start).toContainText('ถึง 40 แต้ม · 3 คน');

  const second = page.getByLabel('ชื่อผู้เล่นคนที่ 2');
  await second.fill('');
  await expect(start).toBeDisabled();
  await expect(page.getByText('ใส่ชื่อให้ครบทุกคนก่อน')).toBeVisible();
  await expect(second).toHaveAttribute('aria-invalid', 'true');

  await second.fill('mali');
  await expect(start).toBeDisabled();
  await expect(page.getByText('มีชื่อซ้ำกัน')).toBeVisible();

  await second.fill('ABCDEFGHIJKL');
  await expect(second).toHaveValue('ABCDEFGH');
  await expect(start).toBeEnabled();

  await page.reload();
  await expect(page.getByLabel('ชื่อผู้เล่นคนที่ 2')).toHaveValue('ABCDEFGH');
  await expect(page.getByRole('group', { name: 'แต้มเส้นชัย', exact: true }).getByRole('status')).toHaveText('40');
  await expect(page.getByRole('textbox')).toHaveCount(3);
});

test('rules: points follow the steppers, and every rule can be changed on one device too', async ({ page }) => {
  await page.goto('/#/setup');
  await page.getByRole('link', { name: /RULES/ }).click();
  await expect(page.getByRole('heading', { name: 'RULES' })).toBeVisible();

  const bull = page.getByRole('group', { name: 'BULL', exact: true });
  await bull.getByRole('button', { name: /^เพิ่ม/ }).click();
  await expect(bull.getByRole('status')).toHaveText('6');
  await expect(page.getByRole('img', { name: 'BULL 6, NEAR 3, FAR 1' })).toBeVisible();

  // NEAR may not pass BULL, FAR may not pass NEAR.
  const near = page.getByRole('group', { name: 'NEAR', exact: true });
  for (let i = 0; i < 2; i++) await near.getByRole('button', { name: /^เพิ่ม/ }).click();
  await expect(near.getByRole('status')).toHaveText('5');
  await expect(near.getByRole('button', { name: /^เพิ่ม/ })).toBeDisabled();
  await expect(bull.getByRole('button', { name: /^ลด/ })).toBeDisabled();

  // How pegs go in, and whether they may share a cell: each its own choice, in any order.
  const place = page.getByRole('group', { name: 'ลำดับปักหมาก' });
  const stack = page.getByRole('group', { name: 'ปักซ้ำช่องเดียวกัน' });
  await expect(place.getByRole('button', { name: 'ทีละคน' })).toHaveAttribute('aria-pressed', 'true');
  await expect(stack.getByRole('button', { name: 'ซ้ำได้' })).toHaveAttribute('aria-pressed', 'true');
  await stack.getByRole('button', { name: 'ห้ามซ้ำ' }).click();
  await expect(page.getByText('หมากจะถูกซ่อนไว้')).toHaveCount(0);
  await place.getByRole('button', { name: 'พร้อมกัน' }).click();
  await expect(place.getByRole('button', { name: 'พร้อมกัน' })).toHaveAttribute('aria-pressed', 'true');
  await expect(stack.getByRole('button', { name: 'ห้ามซ้ำ' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('หมากจะถูกซ่อนไว้')).toBeVisible();
  await expect(page.getByText('ใครปักก่อนได้ช่องนั้น')).toBeVisible();
  await expectSoundLayout(page);

  await page.getByRole('button', { name: 'S 16x8' }).click();
  await page.getByRole('button', { name: '60S' }).click();
  await page.getByRole('link', { name: /OK/ }).click();
  await expect(page).toHaveURL(/#\/setup$/);
  await expect(page.getByRole('link', { name: /RULES/ })).toContainText('6/5/1 · CART S');

  await page.reload();
  await expect(page.getByRole('link', { name: /RULES/ })).toContainText('6/5/1 · CART S');
  await page.getByRole('link', { name: /RULES/ }).click();
  await expect(place.getByRole('button', { name: 'พร้อมกัน' })).toHaveAttribute('aria-pressed', 'true');
  await expect(stack.getByRole('button', { name: 'ห้ามซ้ำ' })).toHaveAttribute('aria-pressed', 'true');
});

test('a started game is kept on the device until it is cleared', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /CONTINUE/ })).toHaveCount(0);

  await page.goto('/#/setup');
  await page.getByRole('button', { name: /START/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('pp.local.v1'))).not.toBeNull();

  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /CONTINUE/ })).toContainText('รอบที่ 1');
  await page.reload();
  await expect(page.getByRole('link', { name: /CONTINUE/ })).toBeVisible();

  await page.goto('/#/options');
  const clear = page.getByRole('button', { name: 'ล้างเกมที่บันทึกไว้' });
  await expect(clear).toHaveText('CLEAR');
  await clear.click();
  await expect(clear).toHaveText('SURE?');
  expect(await page.evaluate(() => localStorage.getItem('pp.local.v1'))).not.toBeNull();
  await clear.click();
  await expect(clear).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('pp.local.v1'))).toBeNull();

  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /PASS & PLAY/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /CONTINUE/ })).toHaveCount(0);
});

// ── designing a character ───────────────────────────────────────────────────

/** The 64 dots on the drawing grid, row by row, as the app stores them. */
const drawn = (page: import('@playwright/test').Page): Promise<string> =>
  page.locator('.canvas [data-dot]').evaluateAll((dots) => dots.map((dot) => (dot as HTMLElement).dataset.tone).join(''));

test('character: a player draws their own head and it is kept', async ({ page }) => {
  await page.goto('/#/setup');
  await page.getByRole('link', { name: 'ออกแบบตัวละครของ TON', exact: true }).click();
  await expect(page).toHaveURL(/#\/setup\/peg\/2$/);
  await expect(page.getByRole('heading', { name: 'CHARACTER' })).toBeVisible();
  await expect(page.getByText('TON', { exact: true })).toBeVisible();

  const save = page.getByRole('button', { name: /SAVE/ });
  await expect(save).toBeEnabled();
  await page.getByRole('button', { name: 'ล้าง' }).click();
  expect(await drawn(page)).toBe('0'.repeat(64));
  await expect(save).toBeDisabled();
  await expect(page.getByText('ต้องมีจุดสีหมึกอย่างน้อย 6 จุด')).toBeVisible();

  const mirror = page.getByRole('button', { name: 'วาดสมมาตร' });
  await expect(mirror).toHaveAttribute('aria-pressed', 'true');
  await mirror.click();
  await expect(mirror).toHaveAttribute('aria-pressed', 'false');

  // Six ink dots: a 2 x 3 block.
  const dot = (x: number, y: number) => page.locator(`.canvas [data-dot="${y * 8 + x}"]`);
  for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4], [3, 5]]) await dot(x, y).click();
  await expect(save).toBeDisabled();
  await dot(4, 5).click();
  await expect(save).toBeEnabled();
  const art = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);
  expect(await drawn(page)).toBe(art);

  await save.click();
  await expect(page).toHaveURL(/#\/setup$/);
  const link = page.getByRole('link', { name: 'ออกแบบตัวละครของ TON · วาดเอง', exact: true });
  await expect(link).toBeVisible();
  await expect(link.locator('svg')).toHaveAttribute('data-art', art);

  await page.reload();
  await expect(page.getByRole('link', { name: 'ออกแบบตัวละครของ TON · วาดเอง', exact: true }).locator('svg')).toHaveAttribute('data-art', art);
});

test('character: taking a ready-made head another player holds swaps the two', async ({ page }) => {
  await page.goto('/#/setup');
  const peg = (name: string) => page.getByRole('link', { name: `ออกแบบตัวละครของ ${name}`, exact: true }).locator('svg');
  await expect(peg('MALI')).toHaveAttribute('data-shape', 'orb');
  await expect(peg('TON')).toHaveAttribute('data-shape', 'cube');

  await page.getByRole('link', { name: 'ออกแบบตัวละครของ MALI', exact: true }).click();
  const cube = page.getByRole('button', { name: 'แบบสำเร็จ ลูกเต๋า' });
  await expect(cube).toHaveAttribute('aria-pressed', 'false');
  await cube.click();
  await expect(cube).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /SAVE/ }).click();

  await expect(page).toHaveURL(/#\/setup$/);
  await expect(peg('MALI')).toHaveAttribute('data-shape', 'cube');
  await expect(peg('TON')).toHaveAttribute('data-shape', 'orb');
});

test('character: a copy of someone else is refused, and going back keeps the old look', async ({ page }) => {
  await page.goto('/#/setup/peg/1');
  await page.getByRole('button', { name: 'ล้าง' }).click();
  const dot = (x: number, y: number) => page.locator(`.canvas [data-dot="${y * 8 + x}"]`);
  // Mirror is on: three taps make the 2 x 3 block.
  for (const y of [3, 4, 5]) await dot(3, y).click();
  await page.getByRole('button', { name: /SAVE/ }).click();
  await expect(page).toHaveURL(/#\/setup$/);

  await page.getByRole('link', { name: 'ออกแบบตัวละครของ FAH', exact: true }).click();
  await page.getByRole('button', { name: 'ล้าง' }).click();
  for (const y of [3, 4, 5]) await dot(4, y).click();
  await expect(page.getByText('ซ้ำกับตัวละครของคนอื่น')).toBeVisible();
  await expect(page.getByRole('button', { name: /SAVE/ })).toBeDisabled();

  await page.getByRole('link', { name: 'ย้อนกลับ' }).click();
  await expect(page).toHaveURL(/#\/setup$/);
  await expect(page.getByRole('link', { name: 'ออกแบบตัวละครของ FAH', exact: true }).locator('svg')).toHaveAttribute('data-shape', 'pyra');
});

test('character: dragging paints a line, and tapping a dot of the brush tone rubs it out', async ({ page, browserName }) => {
  await page.goto('/#/setup/peg/1');
  await page.getByRole('button', { name: 'ล้าง' }).click();
  await page.getByRole('button', { name: 'วาดสมมาตร' }).click();

  const centre = async (x: number, y: number) => {
    const box = (await page.locator(`.canvas [data-dot="${y * 8 + x}"]`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  // Raw touches land where they are told to: the grid has to be on screen first.
  await page.locator('.canvas').scrollIntoViewIfNeeded();
  const from = await centre(1, 2);
  const to = await centre(6, 2);

  if (browserName === 'chromium') {
    // A finger, as on a phone or an iPad. Only Chrome lets a test put down a raw touch and move it.
    const touch = await page.context().newCDPSession(page);
    const finger = (type: string, at?: { x: number; y: number }) =>
      touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y) }] : [] });
    await finger('touchStart', from);
    for (let step = 1; step <= 10; step++) await finger('touchMove', { x: from.x + ((to.x - from.x) * step) / 10, y: from.y });
    await finger('touchEnd');
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  }
  expect((await drawn(page)).slice(16, 24)).toBe('01111110');

  // A mouse, with the highlight brush: the stroke goes over the ink.
  await page.getByRole('button', { name: 'ไฮไลต์' }).click();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 6 });
  await page.mouse.up();
  const row = (await drawn(page)).slice(16, 24);
  expect(row.startsWith('022')).toBe(true);
  expect(row.endsWith('110')).toBe(true);

  // Tapping a highlight dot with the highlight brush rubs it out; the eraser always does.
  await page.locator('.canvas [data-dot="17"]').click();
  expect((await drawn(page))[17]).toBe('0');
  await page.getByRole('button', { name: 'ลบ', exact: true }).click();
  await page.locator('.canvas [data-dot="22"]').click();
  expect((await drawn(page))[22]).toBe('0');
});

test('character: the grid can be drawn on from the keyboard', async ({ page }) => {
  await page.goto('/#/setup/peg/1');
  await page.getByRole('button', { name: 'ล้าง' }).click();
  await page.locator('.canvas [data-dot="0"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  const art = await drawn(page);
  expect(art.slice(0, 16)).toBe('0100001001000010');
  // One stop for Tab: only the dot the cursor is on can be tabbed to.
  await expect(page.locator('.canvas [data-dot][tabindex="0"]')).toHaveCount(1);
  await expect(page.locator('.canvas [data-dot="1"]')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#\/setup$/);
});

test('character: RANDOM always gives something that can be saved', async ({ page }) => {
  await page.goto('/#/setup/peg/3');
  const before = await drawn(page);
  await page.getByRole('button', { name: 'สุ่ม' }).click();
  const after = await drawn(page);
  expect(after).not.toBe(before);
  await expect(page.getByRole('button', { name: /SAVE/ })).toBeEnabled();
  await page.getByRole('button', { name: /SAVE/ }).click();
  await expect(page.getByRole('link', { name: 'ออกแบบตัวละครของ FAH · วาดเอง', exact: true }).locator('svg')).toHaveAttribute('data-art', after);
});

test('character: a seat that is not playing has no editor', async ({ page }) => {
  for (const seat of ['5', '9', '0', 'x']) {
    await page.goto(`/#/setup/peg/${seat}`);
    await expect(page).toHaveURL(/#\/setup$/);
    await expect(page.getByRole('heading', { name: 'PASS & PLAY' })).toBeVisible();
  }
});

// ── playing a round ─────────────────────────────────────────────────────────

type Page = import('@playwright/test').Page;

/** Home → PASS & PLAY → set the goal and the number of players → START. */
async function setupGame(page: Page, want: { goal: number; players: number }): Promise<void> {
  await page.goto('/');
  await page.getByRole('link', { name: /PASS & PLAY/ }).click();
  const dial = async (group: string, value: number): Promise<void> => {
    const stepper = page.getByRole('group', { name: group, exact: true });
    for (let guard = 0; guard < 20; guard++) {
      const now = Number(await stepper.getByRole('status').innerText());
      if (now === value) return;
      await stepper.getByRole('button', { name: now > value ? /^ลด/ : /^เพิ่ม/ }).click();
    }
    throw new Error(`could not set ${group} to ${value}`);
  };
  await dial('แต้มเส้นชัย', want.goal);
  await dial('จำนวนผู้เล่น', want.players);
  await page.getByRole('button', { name: /START/ }).click();
  await expect(page).toHaveURL(/#\/play$/);
}

/** The caller's hand-over screen: peek at the three colours, take number 1, put the device down. Returns its label. */
async function pickFirstOption(page: Page, clue?: string): Promise<string> {
  await page.getByRole('button', { name: 'กดค้างเพื่อดูสี' }).dispatchEvent('pointerdown');
  const label = await page.getByTestId('option-1').innerText();
  expect(label).toMatch(/^[A-L]\d{1,2}$/);
  await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).dispatchEvent('pointerup');
  await expect(page.getByTestId('option-1')).toHaveText('?');
  await page.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).click();
  if (clue !== undefined) await page.getByLabel(/คำใบ้ที่ 1/).fill(clue);
  await page.getByRole('button', { name: /พร้อมแล้ว/ }).click();
  return label;
}

/** The label of the next cell in the same row (the last column steps back instead). */
const neighbour = (label: string): string => {
  const column = Number(label.slice(1));
  return `${label[0]}${column === 24 ? 23 : column + 1}`;
};

async function placeAt(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.getByRole('button', { name: /^A / }).click();
}

/** Pegs standing on the colour board: not the one being aimed, not the pawns on the score track. */
const placedPegs = (page: Page) => page.locator('.bpeg:not(.bpeg--ghost):not(.bpeg--pawn)');

test('a three-player game runs to the winner', async ({ page }) => {
  await setupGame(page, { goal: 10, players: 3 });
  for (let round = 1; round <= 2; round++) {
    const label = await pickFirstOption(page);
    for (const peg of [1, 2]) {
      for (let guesser = 0; guesser < 2; guesser++) await placeAt(page, peg === 1 ? label : neighbour(label));
      await page.getByRole('button', { name: 'ไปต่อ' }).click();
      if (peg === 1) await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();
    }
    // Both guessers: on target (5) and next to it (3).
    await expect(page.getByRole('heading', { name: 'REVEAL' })).toBeVisible();
    await expect(page.getByText('+8')).toHaveCount(2);
    await page.getByRole('button', { name: round === 2 ? /FINISH/ : /NEXT ROUND/ }).click();
  }
  // Round 2 leaves FAH alone in front on 16.
  await expect(page.getByRole('heading', { name: /WINNER/ })).toBeVisible();
  await expect(page.getByTestId('winner')).toHaveText('FAH');
});

test('the clue stands large in the middle, between whose turn it is and the board', async ({ page }, info) => {
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page, 'ทะเล');
  const text = page.getByTestId('clue-1');
  await expect(text).toHaveText('ทะเล');
  const band = (await page.locator('.play__clues').boundingBox())!;
  const clue = (await page.locator('.clue').boundingBox())!;
  const size = await text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  // The number and the word stand together in the middle of their band.
  expect(Math.abs(clue.x + clue.width / 2 - (band.x + band.width / 2))).toBeLessThanOrEqual(1);

  if (info.project.name === 'phone-land') {
    // A phone on its side: the board has the left, and the clue is in the middle of the column beside it.
    expect(size).toBeGreaterThanOrEqual(26);
    return;
  }
  const view = page.viewportSize()!;
  expect(size).toBeGreaterThanOrEqual(34);
  expect(Math.abs(band.x + band.width / 2 - view.width / 2)).toBeLessThanOrEqual(1);
  const turn = (await page.locator('.play__turn').boundingBox())!;
  const board = (await page.locator('.play > .board').boundingBox())!;
  expect(band.y).toBeGreaterThanOrEqual(turn.y + turn.height - 1);
  expect(band.y + band.height).toBeLessThanOrEqual(board.y + 1);
});

test('a clue as long as a clue may be is still read whole, and smaller', async ({ page }) => {
  const long = 'กขคงจฉชซญดตถทธนบปผฝพฟภมย';
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page, long);
  const text = page.getByTestId('clue-1');
  await expect(text).toHaveText(long);
  const band = (await page.locator('.play__clues').boundingBox())!;
  const box = (await text.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(band.x);
  expect(box.x + box.width).toBeLessThanOrEqual(band.x + band.width + 1);
  // Nothing of it is cut, and it does not push the page sideways.
  expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
});

test('reload mid-round resumes without showing the target', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page, 'ทะเล');
  const turn = page.getByTestId('turn');
  await expect(turn).toContainText('TON');
  await expect(page.getByTestId('clue-1')).toHaveText('ทะเล');
  await placeAt(page, label);
  await expect(turn).toContainText('FAH');

  await page.reload();
  await expect(page.getByTestId('turn')).toContainText('FAH');
  await expect(page.getByTestId('clue-1')).toHaveText('ทะเล');
  await expect(placedPegs(page)).toHaveCount(1);
  // Nothing on the page gives the target away: no rings, and no cell is aimed for the next player.
  await expect(page.locator('.ring')).toHaveCount(0);
  await expect(page.locator('.cell[aria-pressed="true"]')).toHaveCount(0);
});

test('undo gives the turn back, and SKIP in the menu passes it on', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 4 });
  const label = await pickFirstOption(page);
  const turn = page.getByTestId('turn');
  const undo = page.getByRole('button', { name: /ย้อน 1 คน/ });
  await expect(turn).toContainText('TON');
  await expect(undo).toBeDisabled();

  await placeAt(page, label);
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);
  // After a peg goes in, nothing is aimed: the next player is not led to the same cell.
  await expect(page.locator('.cell[aria-pressed="true"]')).toHaveCount(0);

  await undo.click();
  await expect(turn).toContainText('TON');
  await expect(placedPegs(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: /SKIP/ }).click();
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(0);
});

test('for the second clue the caller sees the whole board with the first pegs, and the target on it only while holding', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page);
  // One peg beside the target and one far across the board: a close-up of the target would lose the second.
  const far = label.startsWith('A') || label.startsWith('B') || label.startsWith('C') ? 'L24' : 'A1';
  await placeAt(page, neighbour(label));
  await placeAt(page, far);
  await page.getByRole('button', { name: 'ไปต่อ' }).click();

  const board = page.locator('.hand .board');
  const hold = page.getByRole('button', { name: 'กดค้างเพื่อดูสี' });
  await expect(hold).toBeVisible();
  // Where the pegs stand is no secret: the table watched them go in.
  await expect(board.locator('.bpeg')).toHaveCount(2);
  await expect(board.locator(`[aria-label="${far}"]`)).toHaveAttribute('data-pegs', '1');
  // The target is covered: nothing on the page says where it is.
  await expect(board.locator('.ring')).toHaveCount(0);
  await expect(page.getByTestId('target')).toHaveText('?');

  await hold.scrollIntoViewIfNeeded();
  await hold.dispatchEvent('pointerdown');
  await expect(page.getByTestId('target')).toHaveText(label);
  const bull = board.locator('.ring--bull');
  await expect(bull).toBeVisible();
  const ring = (await bull.boundingBox())!;
  // The finger is on the button and the eye on the board: both are on the screen at once.
  // (Measured, not asked of the browser: WebKit reports nothing of a leaning board as in view.)
  const screen = page.viewportSize()!;
  const button = (await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).boundingBox())!;
  for (const box of [ring, button]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
  }
  const cell = (await board.locator(`[aria-label="${label}"]`).boundingBox())!;
  expect(Math.abs(ring.x + ring.width / 2 - (cell.x + cell.width / 2))).toBeLessThan(cell.width / 2);
  expect(Math.abs(ring.y + ring.height / 2 - (cell.y + cell.height / 2))).toBeLessThan(cell.height / 2 + 2);
  // A board to read, not one to squint at.
  expect(cell.width).toBeGreaterThanOrEqual(9);

  await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).dispatchEvent('pointerup');
  await expect(board.locator('.ring')).toHaveCount(0);
  await expect(page.getByTestId('target')).toHaveText('?');
  // The first clue has no pegs to show: it keeps the plain colour.
});

test('one device, placing together and no sharing: pegs stay hidden until all are in, and a taken cell is refused', async ({ page }) => {
  await page.goto('/#/rules');
  await page.getByRole('group', { name: 'ลำดับปักหมาก' }).getByRole('button', { name: 'พร้อมกัน' }).click();
  await page.getByRole('group', { name: 'ปักซ้ำช่องเดียวกัน' }).getByRole('button', { name: 'ห้ามซ้ำ' }).click();
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page);
  const turn = page.getByTestId('turn');

  await expect(turn).toContainText('TON');
  await placeAt(page, label);
  // The device goes on to FAH, and nothing on it tells where TON's peg went.
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(0);
  await placeAt(page, label);
  await expect(page.getByRole('alert')).toHaveText('ช่องนี้มีหมากแล้ว');
  await expect(turn).toContainText('FAH');
  await placeAt(page, neighbour(label));
  await expect(turn).toContainText('ครบทุกคนแล้ว');
  await expect(placedPegs(page)).toHaveCount(0);
  await expectSoundLayout(page, { fits: true });

  // Undo gives FAH the turn back, as in any game on one device.
  await page.getByRole('button', { name: /^B / }).click();
  await expect(turn).toContainText('FAH');
  await placeAt(page, neighbour(label));

  // The second pegs go in with the first ones in sight.
  await page.getByRole('button', { name: 'ไปต่อ' }).click();
  await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();
  await expect(turn).toContainText('TON');
  await expect(placedPegs(page)).toHaveCount(2);
  await placeAt(page, neighbour(label));
  await expect(page.getByRole('alert')).toHaveText('ช่องนี้มีหมากแล้ว');
});

test('a second peg may not stand on your own first peg', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page);
  await placeAt(page, label);
  await placeAt(page, label); // FAH shares the cell: allowed, and the stack is counted
  await expect(placedPegs(page).locator('.bpeg__badge')).toHaveText('x2');
  await page.getByRole('button', { name: 'ไปต่อ' }).click();
  await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();

  const turn = page.getByTestId('turn');
  await expect(turn).toContainText('TON');
  await placeAt(page, label);
  await expect(page.getByRole('alert')).toHaveText('ห้ามซ้ำหมากตัวแรกของตัวเอง');
  await expect(turn).toContainText('TON');
  await expect(placedPegs(page)).toHaveCount(2);

  await placeAt(page, neighbour(label));
  await expect(turn).toContainText('FAH');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the first clue is one word, and a clue that was not typed is spoken', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  await page.getByRole('button', { name: 'เลือกสีหมายเลข 2' }).click();
  const clue = page.getByLabel(/คำใบ้ที่ 1/);
  const ready = page.getByRole('button', { name: /พร้อมแล้ว/ });
  await clue.fill('น้ำ ทะเล');
  await expect(ready).toBeDisabled();
  await expect(page.getByText('คำใบ้ที่ 1 ใช้ได้คำเดียว')).toBeVisible();
  await clue.fill('');
  await ready.click();
  await expect(page.getByTestId('clue-1')).toHaveText('ฟังจากผู้ใบ้');
});

test('a guesser who runs out of time is passed over', async ({ page }) => {
  await page.clock.install();
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page);
  const turn = page.getByTestId('turn');
  await expect(turn).toContainText('TON');
  // The clock keeps running in real time between the steps below, so each reading allows a second or two.
  const clock = page.getByRole('timer');
  await expect(clock).toContainText(/00:(30|29)/);
  await page.clock.runFor(12_000);
  await expect(clock).toContainText(/00:1[678]/);
  await expect(turn).toContainText('TON');
  await page.clock.runFor(19_000);
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(0);
  // The next player starts with a full clock, not with what was left of the last one.
  await expect(clock).toContainText(/00:(30|2[789])/);
  // Nobody has to guess why the turn moved on. The note goes when the next peg is in.
  const note = page.getByText('หมดเวลา · ข้าม TON');
  await expect(note).toBeVisible();
  await placeAt(page, 'C11');
  await expect(placedPegs(page)).toHaveCount(1);
  await expect(note).toHaveCount(0);
});

test('the aim moves with the arrow keys, Enter places and Escape lets go', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page);
  const aimed = page.locator('.cell[aria-pressed="true"]');
  await page.keyboard.press('ArrowRight');
  await expect(aimed).toHaveCount(1);
  const first = await aimed.getAttribute('aria-label');
  await page.keyboard.press('Escape');
  await expect(aimed).toHaveCount(0);
  await expect(page).toHaveURL(/#\/play$/);

  await page.getByRole('button', { name: 'C11', exact: true }).click();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp'); // row A is the edge: the third press stays there
  await expect(aimed).toHaveAttribute('aria-label', /^A11$|^C\d+$/);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('turn')).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);
  expect(first).toMatch(/^[A-L]\d{1,2}$/);
});

test('leaving the game keeps it, and CONTINUE returns to the same turn', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page);
  await placeAt(page, label);
  await page.getByRole('button', { name: 'เมนู' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: /ออกจากเกม/ }).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.getByRole('link', { name: /CONTINUE/ }).click();
  await expect(page.getByTestId('turn')).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);
});

test('PLAY AGAIN keeps the players and starts from zero', async ({ page }) => {
  await setupGame(page, { goal: 10, players: 3 });
  for (let round = 1; round <= 2; round++) {
    const label = await pickFirstOption(page);
    for (const peg of [1, 2]) {
      for (let guesser = 0; guesser < 2; guesser++) await placeAt(page, peg === 1 ? label : neighbour(label));
      await page.getByRole('button', { name: 'ไปต่อ' }).click();
      if (peg === 1) await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();
    }
    await page.getByRole('button', { name: /FINISH|NEXT ROUND/ }).click();
  }
  await page.getByRole('button', { name: /PLAY AGAIN/ }).click();
  await expect(page.getByRole('heading', { name: 'MALI' })).toBeVisible(); // the device goes to the first caller again
  await expect(page.getByText('ROUND 1')).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pp.local.v1')!));
  expect(saved.players.map((p: { name: string; score: number }) => [p.name, p.score])).toEqual([
    ['MALI', 0],
    ['TON', 0],
    ['FAH', 0],
  ]);
});

test('with no game to play, the play screen leads to the setup', async ({ page }) => {
  await page.goto('/#/play');
  await expect(page).toHaveURL(/#\/setup$/);
});

// ── fingers, clocks and second thoughts ─────────────────────────────────────

/** Who has finished placing, as the saved game has it. */
const savedDone = (page: Page): Promise<string[]> => page.evaluate(() => JSON.parse(localStorage.getItem('pp.local.v1')!).round.done);

/** Three players, the first clue is out, and TON is up with thirty seconds on a clock the test can move. */
async function tonIsUp(page: Page): Promise<void> {
  await page.clock.install();
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page);
  await expect(page.getByTestId('turn')).toContainText('TON');
  await expect(page.getByRole('timer')).toContainText(/00:(30|29)/);
}

/** What the page is told when it is put in the background or brought back. */
const setVisible = (page: Page, visible: boolean): Promise<void> =>
  page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible ? 'visible' : 'hidden');

for (const late of [false, true]) {
  test(`character: a press paints a dot once${late ? ', however late the browser sends its click' : ''}`, async ({ page, hasTouch }) => {
    await page.goto('/#/setup/peg/2');
    await page.getByRole('button', { name: 'ล้าง' }).click();
    if (late) {
      // An iPad sends the click of a tap only after the page has finished with the touch itself.
      // Here every click is held back for a moment, to arrive the same way.
      await page.evaluate(() => {
        addEventListener(
          'click',
          (e) => {
            if (!e.isTrusted) return;
            e.stopImmediatePropagation();
            const again = new MouseEvent('click', { bubbles: true, cancelable: true, detail: e.detail, clientX: e.clientX, clientY: e.clientY });
            setTimeout(() => e.target?.dispatchEvent(again), 50);
          },
          true,
        );
      });
    }
    const dot = page.locator('.canvas [data-dot="27"]');
    const press = (): Promise<void> => (hasTouch ? dot.tap() : dot.click());
    await press();
    await expect(dot).toHaveAttribute('data-tone', '1');
    await page.waitForTimeout(200);
    await expect(dot).toHaveAttribute('data-tone', '1');
    // A second press on the same dot rubs it out, once.
    await press();
    await page.waitForTimeout(200);
    await expect(dot).toHaveAttribute('data-tone', '0');
  });
}

test('with fingers alone: hold to peek, tap a colour to aim, tap A to place', async ({ page, hasTouch, browserName }) => {
  test.skip(!hasTouch || browserName !== 'chromium', 'a raw touch needs a touch screen and Chrome');
  await setupGame(page, { goal: 30, players: 3 });

  const touch = await page.context().newCDPSession(page);
  const finger = (type: string, at?: { x: number; y: number }) =>
    touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y) }] : [] });
  const peek = page.getByRole('button', { name: 'กดค้างเพื่อดูสี' });
  await peek.scrollIntoViewIfNeeded();
  const box = (await peek.boundingBox())!;
  await finger('touchStart', { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const option = page.getByTestId('option-1');
  await expect(option).toHaveText(/^[A-L]\d{1,2}$/);
  const label = await option.innerText();
  // A long hold: the colours stay up for as long as the finger is down.
  await page.waitForTimeout(700);
  await expect(option).toHaveText(label);
  await finger('touchEnd');
  await expect(option).toHaveText('?');

  await page.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).tap();
  await page.getByRole('button', { name: /พร้อมแล้ว/ }).tap();
  await expect(page.getByTestId('turn')).toContainText('TON');
  await page.getByRole('button', { name: label, exact: true }).tap();
  await expect(page.locator('.cell[aria-pressed="true"]')).toHaveAttribute('aria-label', label);
  await page.getByRole('button', { name: /^A / }).tap();
  await expect(page.getByTestId('turn')).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);
});

test('a turn is not lost while the device sleeps: the player comes back to the whole time', async ({ page }) => {
  await tonIsUp(page);
  await page.clock.runFor(12_000);
  // Ten minutes go by without the page running at all, as when an iPad is locked.
  await page.clock.fastForward(600_000);
  await expect(page.getByRole('timer')).toContainText(/00:(30|29)/);
  await expect(page.getByTestId('turn')).toContainText('TON');
  expect(await savedDone(page)).toEqual([]);
});

test('the clock waits while the page is in the background, and starts again with the whole time', async ({ page }) => {
  await tonIsUp(page);
  await page.clock.runFor(12_000);
  await setVisible(page, false);
  await page.clock.runFor(45_000);
  await expect(page.getByTestId('turn')).toContainText('TON');
  await setVisible(page, true);
  await expect(page.getByRole('timer')).toContainText(/00:(30|29)/);
  await page.clock.runFor(12_000);
  await expect(page.getByRole('timer')).toContainText(/00:1[678]/);
  expect(await savedDone(page)).toEqual([]);
});

test('the clock waits while the game menu is open, and starts again when it closes', async ({ page }) => {
  await tonIsUp(page);
  await page.clock.runFor(12_000);
  await page.getByRole('button', { name: 'เมนู' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.runFor(31_000);
  await expect(page.getByRole('button', { name: /SKIP/ })).toContainText('ข้ามตาของ TON');
  await page.getByRole('button', { name: /BACK/ }).click();
  await expect(page.getByTestId('turn')).toContainText('TON');
  await expect(page.getByRole('timer')).toContainText(/00:(30|29)/);
  expect(await savedDone(page)).toEqual([]);
});

test('START takes a second press when it would throw away a game in progress', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  const label = await pickFirstOption(page);
  await placeAt(page, label);
  // The browser's Back, or a swipe from the edge of an iPad, lands on the setup screen.
  await page.goBack();
  await expect(page).toHaveURL(/#\/setup$/);
  await expect(page.getByText('เริ่มเกมใหม่จะทับเกมที่เล่นค้างไว้')).toBeVisible();

  const start = page.getByRole('button', { name: /START/ });
  await start.click();
  await expect(page.getByRole('status').filter({ hasText: 'กด START อีกครั้ง' })).toBeVisible();
  await expect(page).toHaveURL(/#\/setup$/);
  expect(await savedDone(page)).toEqual(['p2']); // the game is still there

  // Going on to something else takes the question back.
  await page.getByLabel('ชื่อผู้เล่นคนที่ 1').focus();
  await expect(page.getByText('กด START อีกครั้ง')).toHaveCount(0);
  await start.click();
  await expect(page).toHaveURL(/#\/setup$/);

  await start.click();
  await expect(page).toHaveURL(/#\/play$/);
  await expect(page.getByText('ROUND 1')).toBeVisible();
  expect(await savedDone(page)).toEqual([]);
});

test('with no game in progress START starts at once', async ({ page }) => {
  await page.goto('/#/setup');
  await page.getByRole('button', { name: /START/ }).click();
  await expect(page).toHaveURL(/#\/play$/);
});

test('the page cannot be pulled down to reload: overscroll is off on the root, where Safari looks for it', async ({ page }) => {
  await page.goto('/');
  const overscroll = await page.evaluate(() => [document.documentElement, document.body].map((el) => getComputedStyle(el).overscrollBehaviorY));
  expect(overscroll).toEqual(['none', 'none']);
});

const yawOf = async (board: import('@playwright/test').Locator): Promise<number> =>
  Number(/rotateZ\((-?[\d.]+)deg\)/.exec(await board.locator('.tray').evaluate((el) => (el as HTMLElement).style.transform))![1]);

test('while the caller holds the button another finger turns the board, and the next player gets it as it was', async ({ page, hasTouch, browserName, viewport }) => {
  test.skip(!hasTouch || browserName !== 'chromium', 'a raw touch needs a touch screen and Chrome');
  test.skip(Math.min(viewport!.width, viewport!.height) < 700, 'on a phone the button and the board are not under two thumbs at once');
  await setupGame(page, { goal: 30, players: 3 });
  const board = page.locator('.hand .board');
  const touch = await page.context().newCDPSession(page);
  const middle = async (what: import('@playwright/test').Locator): Promise<{ x: number; y: number }> => {
    const box = (await what.boundingBox())!;
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  };
  const [thumb, finger] = [await middle(page.getByRole('button', { name: 'กดค้างเพื่อดูสี' })), await middle(board)];
  const points = (dx: number) => [{ ...thumb, id: 1 }, { x: finger.x + dx, y: finger.y, id: 2 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...thumb, id: 1 }] });
  await expect(page.getByTestId('option-1')).toHaveText(/^[A-L]\d{1,2}$/);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
  for (let i = 1; i <= 10; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(i * 12) });
  // It turned under the second finger, and the colours are still up.
  expect(Math.abs(await yawOf(board))).toBeGreaterThan(30);
  await expect(page.getByTestId('option-1')).toHaveText(/^[A-L]\d{1,2}$/);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByTestId('option-1')).toHaveText('?');

  // Which side the caller brought forward is a hint: it stays with the caller.
  await page.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).tap();
  await page.getByRole('button', { name: /พร้อมแล้ว/ }).tap();
  await expect(page.getByTestId('turn')).toContainText('TON');
  expect(await yawOf(page.locator('.play .board'))).toBe(0);
  await expect(page.getByRole('button', { name: 'กลับมุมเดิม' })).toHaveCount(0);
});

test('turning the board leaves the keyboard alone: Enter places the peg, and a press of RESET places nothing', async ({ page }) => {
  await setupGame(page, { goal: 30, players: 3 });
  await pickFirstOption(page);
  const turn = page.getByTestId('turn');
  if ((await page.locator('.play .board').getAttribute('data-flat')) !== null) await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.getByRole('button', { name: 'D9', exact: true }).click();
  await page.getByRole('button', { name: 'หมุนกระดาน' }).click();
  await page.keyboard.press('Enter');
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);

  // RESET goes away under the key that presses it. The key, pressed again, turns the board: no peg goes in unasked.
  await page.getByRole('button', { name: 'D9', exact: true }).click();
  const back = page.getByRole('button', { name: 'กลับมุมเดิม' });
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(back).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'หมุนกระดาน' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(back).toBeVisible();
  await expect(turn).toContainText('FAH');
  await expect(placedPegs(page)).toHaveCount(1);
});

test('ten players on one device play the daily: the round is shown with everybody on it and the way on in reach', async ({ page }) => {
  await page.goto('/#/daily');
  await page.getByRole('button', { name: /เครื่องเดียว/ }).click();
  const more = page.getByRole('group', { name: /จำนวนผู้เล่น/ }).getByRole('button', { name: /^เพิ่ม/ });
  while (await more.isEnabled()) await more.click();
  await page.getByRole('button', { name: /START DAILY/ }).click();
  await page.getByRole('button', { name: /READY/ }).click();
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: `${'ABCDEFGHIJ'[i]}${i + 3}`, exact: true }).click();
    await page.getByRole('button', { name: /PLACE/ }).click();
  }
  await expect(page.locator('.daily__rrows .rrow')).toHaveCount(10);
  await page.waitForTimeout(450);
  await expectSoundLayout(page, { fits: true });
  const next = page.getByRole('button', { name: /NEXT/ });
  await expect(next).toBeInViewport({ ratio: 1 });
  // The board is still there to be looked at, and lies under nothing.
  const [board, rows] = [(await page.locator('.play .board').boundingBox())!, (await page.locator('.daily__rrows').boundingBox())!];
  expect(board.height).toBeGreaterThan(200);
  expect(rows.y >= board.y + board.height - 1 || rows.y + rows.height <= board.y + 1 || rows.x >= board.x + board.width - 1).toBe(true);
  await next.click();
  await expect(page.getByRole('button', { name: /READY/ })).toBeVisible();
});

test('two players on one device play to the winner', async ({ page }) => {
  await setupGame(page, { goal: 10, players: 2 });
  for (let round = 1; round <= 3; round++) {
    const label = await pickFirstOption(page);
    for (const peg of [1, 2]) {
      await expect(page.getByTestId('turn')).toContainText(round % 2 ? 'TON' : 'MALI');
      await placeAt(page, peg === 1 ? label : neighbour(label));
      await expectSoundLayout(page, { fits: true });
      await page.getByRole('button', { name: 'ไปต่อ' }).click();
      if (peg === 1) await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();
    }
    // The guesser: on target (5) and next to it (3). The caller: one for each of the two.
    await expect(page.getByRole('heading', { name: 'REVEAL' })).toBeVisible();
    await expect(page.getByText('+8')).toHaveCount(1);
    await expect(page.getByText('+2')).toHaveCount(1);
    await expectSoundLayout(page, { fits: true });
    await page.getByRole('button', { name: round === 3 ? /FINISH/ : /NEXT ROUND/ }).click();
  }
  // Level on 10 after two rounds, the game goes on; the third leaves TON in front on 18.
  await expect(page.getByTestId('winner')).toHaveText('TON');
  await expectSoundLayout(page, { fits: true });
});
