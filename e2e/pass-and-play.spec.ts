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
