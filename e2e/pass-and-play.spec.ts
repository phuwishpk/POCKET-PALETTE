import { expect, test } from '@playwright/test';

test('home shows the menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
  await expect(page.getByRole('link', { name: /PASS & PLAY/ })).toBeVisible();
  await page.getByRole('link', { name: /HOW TO PLAY/ }).click();
  await expect(page).toHaveURL(/#\/how$/);
  await expect(page.getByRole('heading', { name: 'HOW TO PLAY' })).toBeVisible();
});

test('language and sound choices stick after a reload', async ({ page }) => {
  await page.goto('/#/options');
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page.getByRole('button', { name: 'OFF', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'OFF', exact: true })).toHaveAttribute('aria-pressed', 'true');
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
  await expect(players.getByRole('button', { name: /^ลด/ })).toBeDisabled();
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

test('rules: points follow the steppers, and one shared device always places in turn', async ({ page }) => {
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

  for (const name of ['ลำดับปักหมาก', 'ปักซ้ำช่องเดียวกัน']) {
    for (const choice of await page.getByRole('group', { name }).getByRole('button').all()) await expect(choice).toBeDisabled();
  }
  await expect(page.getByRole('group', { name: 'ลำดับปักหมาก' }).getByRole('button', { name: 'ทีละคน' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'ปักซ้ำช่องเดียวกัน' }).getByRole('button', { name: 'ซ้ำได้' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('เล่นเครื่องเดียว ปักทีละคน ซ้ำช่องได้เสมอ')).toBeVisible();

  await page.getByRole('button', { name: 'S 16x8' }).click();
  await page.getByRole('button', { name: '60S' }).click();
  await page.getByRole('link', { name: /OK/ }).click();
  await expect(page).toHaveURL(/#\/setup$/);
  await expect(page.getByRole('link', { name: /RULES/ })).toContainText('6/5/1 · CART S');

  await page.reload();
  await expect(page.getByRole('link', { name: /RULES/ })).toContainText('6/5/1 · CART S');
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
  const cube = page.getByRole('button', { name: 'แบบสำเร็จ ลูกบาศก์' });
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

test('character: dragging paints a line, and tapping a dot of the brush tone rubs it out', async ({ page }) => {
  await page.goto('/#/setup/peg/1');
  await page.getByRole('button', { name: 'ล้าง' }).click();
  await page.getByRole('button', { name: 'วาดสมมาตร' }).click();

  const centre = async (x: number, y: number) => {
    const box = (await page.locator(`.canvas [data-dot="${y * 8 + x}"]`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await centre(1, 2);
  const to = await centre(6, 2);

  // A finger, as on a phone or an iPad.
  const touch = await page.context().newCDPSession(page);
  const finger = (type: string, at?: { x: number; y: number }) =>
    touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y) }] : [] });
  await finger('touchStart', from);
  for (let step = 1; step <= 10; step++) await finger('touchMove', { x: from.x + ((to.x - from.x) * step) / 10, y: from.y });
  await finger('touchEnd');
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
