import { expect, test } from '@playwright/test';
import { expectSoundLayout } from './audit';

const STEPS = 7;

for (const lang of ['th', 'en'] as const) {
  test(`the guide shows every step with arrows, whole on the screen (${lang})`, async ({ page }, info) => {
    await page.addInitScript((lang) => localStorage.setItem('pp.prefs.v1', JSON.stringify({ sound: false, music: 'off', lang, flat: false })), lang);
    // The arrows stand still for the pictures.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#/how');
    await page.evaluate(() => document.fonts.ready);
    const next = page.getByRole('button', { name: lang === 'th' ? 'ถัดไป' : 'Next' });
    const back = page.getByRole('button', { name: lang === 'th' ? 'ก่อนหน้า' : 'Previous' });
    await expect(back).toBeDisabled();
    const titles = new Set<string>();
    for (let n = 1; n <= STEPS; n++) {
      await expect(page.locator('.guide__at')).toHaveText(`${n}/${STEPS}`);
      expect(await page.locator('.guide__pic [data-arrow]').count()).toBeGreaterThanOrEqual(2);
      titles.add((await page.locator('.guide__title').textContent())!);
      await expectSoundLayout(page, { fits: true });
      // The words in a picture stay inside it, clear of one another.
      const clashes = await page.locator('.guide__pic').evaluate((pic) => {
        const frame = pic.getBoundingClientRect();
        const words = [...pic.querySelectorAll('text')].map((el) => ({ word: el.textContent!, box: el.getBoundingClientRect() }));
        const out = words.filter(({ box }) => box.left < frame.left + 3 || box.right > frame.right - 3 || box.top < frame.top || box.bottom > frame.bottom).map(({ word }) => `${word} leaves the picture`);
        for (const [i, a] of words.entries()) {
          for (const b of words.slice(i + 1)) {
            const over = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            const deep = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (over > 1 && deep > Math.min(a.box.height, b.box.height) * 0.4) out.push(`${a.word} runs into ${b.word}`);
          }
        }
        return out;
      });
      expect(clashes).toEqual([]);
      await page.screenshot({ path: `e2e/shots/how-${n}-${lang}-${info.project.name}.png` });
      if (n < STEPS) await next.click();
    }
    expect(titles.size).toBe(STEPS);
    await expect(next).toHaveCount(0);
    await page.getByRole('button', { name: lang === 'th' ? 'เข้าใจแล้ว' : 'Got it' }).click();
    await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
  });
}

test('the guide turns with the arrow keys, and stops at both ends', async ({ page }) => {
  await page.goto('/#/how');
  const at = page.locator('.guide__at');
  await expect(at).toHaveText('1/7');
  await page.keyboard.press('ArrowLeft');
  await expect(at).toHaveText('1/7');
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await expect(at).toHaveText('7/7');
  await page.keyboard.press('ArrowLeft');
  await expect(at).toHaveText('6/7');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
});
