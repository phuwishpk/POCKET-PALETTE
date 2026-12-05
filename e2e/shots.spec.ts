import { expect, test } from '@playwright/test';

/**
 * Pictures of every screen at every size, for checking the layout by eye:
 * `e2e/shots/<screen>-<project>.png` (not kept in git).
 */
const SCREENS = [
  { name: 'home', path: '/', heading: 'POCKET PALETTE' },
  { name: 'how', path: '/#/how', heading: 'HOW TO PLAY' },
  { name: 'options', path: '/#/options', heading: 'OPTIONS' },
  { name: 'setup', path: '/#/setup', heading: 'PASS & PLAY' },
  { name: 'rules', path: '/#/rules', heading: 'RULES' },
  { name: 'character', path: '/#/setup/peg/2', heading: 'CHARACTER' },
];

for (const screen of SCREENS) {
  test(`shot: ${screen.name}`, async ({ page }, info) => {
    await page.goto(screen.path);
    await expect(page.getByRole('heading', { name: screen.heading })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `e2e/shots/${screen.name}-${info.project.name}.png` });

    // A screen taller than the window gets a second picture of its lower end.
    const scrolls = await page.locator('.screen').evaluate((el) => {
      el.scrollTo(0, el.scrollHeight);
      return el.scrollTop > 0;
    });
    if (scrolls) await page.screenshot({ path: `e2e/shots/${screen.name}-end-${info.project.name}.png` });
  });
}

test('shot: board', async ({ page }, info) => {
  await page.goto('/#/dev/board');
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await expect(c11).toBeVisible();
  await c11.click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `e2e/shots/board-3d-${info.project.name}.png` });

  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'RINGS', exact: true }).click();
  await page.screenshot({ path: `e2e/shots/board-2d-${info.project.name}.png` });
});

test('shot: home with a saved game', async ({ page }, info) => {
  await page.goto('/#/setup');
  await page.getByRole('button', { name: /START/ }).click();
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /CONTINUE/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `e2e/shots/home-saved-${info.project.name}.png` });
});
