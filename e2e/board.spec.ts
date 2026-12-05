import { expect, test } from '@playwright/test';
import { sizeOf } from './sizes';

test('the aimed cell stays the same cell when the screen turns', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/#/dev/board');
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await c11.click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  const lying = await c11.boundingBox();

  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cell][aria-pressed="true"]')).toHaveCount(1);
  // The board really did turn: C11 is now in the third column from the left, eleven rows down.
  const a1 = (await page.getByRole('button', { name: 'A1', exact: true }).boundingBox())!;
  const upright = (await c11.boundingBox())!;
  expect(upright.y - a1.y).toBeGreaterThan(upright.x - a1.x);
  expect(lying!.x).not.toBeCloseTo(upright.x, 0);
});

test('until the board knows how much room it has, it draws no cells and asks for no help', async ({ page }) => {
  // The first layout can come late: a slow device, a page opened in the background. Until then the board has no size.
  await page.addInitScript(() => {
    const noRoom = new CSSStyleSheet();
    noRoom.replaceSync('.board { display: none }');
    document.adoptedStyleSheets = [noRoom];
  });
  await page.goto('/#/dev/board');
  await expect(page.getByText('TEST CARD')).toBeVisible();
  // Cells drawn for a guessed size would be the wrong cells in the wrong places the moment the real size is known.
  await expect(page.locator('[data-cell]')).toHaveCount(0);
  await expect(page.locator('.dpad')).toHaveCount(0);

  await page.evaluate(() => (document.adoptedStyleSheets = []));
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await c11.click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cell][aria-pressed="true"]')).toHaveCount(1);
});

test('small cells get a d-pad and loupe; big cells do not', async ({ page }, info) => {
  await page.goto('/#/dev/board');
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await c11.click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  const right = page.getByRole('button', { name: 'ขวา', exact: true });
  // Only a phone has cells under 40 pixels, whichever way it is held.
  const cell = (await page.getByRole('button', { name: 'C11', exact: true }).boundingBox())!.width;
  expect(cell < 40).toBe(sizeOf(info).startsWith('phone'));
  if (cell < 40) {
    await right.click();
    // One step right on screen: the next row letter on an upright board, the next column on one lying down.
    await expect(page.getByRole('button', { name: sizeOf(info) === 'phone' ? 'D11' : 'C12', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('img', { name: /แว่นขยาย/ })).toBeVisible();
  } else {
    await expect(right).toHaveCount(0);
  }
});

test('pegs never swallow a tap meant for the cell under them', async ({ page }) => {
  await page.goto('/#/dev/board');
  // F13 holds three stacked pegs on the test card.
  const crowded = page.getByRole('button', { name: 'F13', exact: true });
  await crowded.click();
  await expect(crowded).toHaveAttribute('aria-pressed', 'true');
});
