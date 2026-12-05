import { expect, test } from '@playwright/test';

/**
 * Pictures of every screen at every size, for checking the layout by eye:
 * `e2e/shots/<screen>-<project>.png` (not kept in git).
 */
const SCREENS = [
  { name: 'home', path: '/', heading: 'POCKET PALETTE' },
  { name: 'how', path: '/#/how', heading: 'HOW TO PLAY' },
  { name: 'options', path: '/#/options', heading: 'OPTIONS' },
];

for (const screen of SCREENS) {
  test(`shot: ${screen.name}`, async ({ page }, info) => {
    await page.goto(screen.path);
    await expect(page.getByRole('heading', { name: screen.heading })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `e2e/shots/${screen.name}-${info.project.name}.png` });
  });
}
