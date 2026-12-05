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
