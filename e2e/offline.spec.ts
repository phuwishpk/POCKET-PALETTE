import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Waits until the service worker has taken the page over, so everything from here on goes through it. */
const takenOver = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
  });

test('plays offline after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await takenOver(page);

  const failed: string[] = [];
  page.on('requestfailed', (request) => failed.push(request.url()));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();

  // A whole game needs nothing from the network: setup, the hand-over, the board.
  await page.getByRole('link', { name: /PASS & PLAY/ }).click();
  await expect(page.getByRole('heading', { name: 'PASS & PLAY' })).toBeVisible();
  await page.getByRole('button', { name: /START/ }).click();
  await page.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).click();
  await page.getByRole('button', { name: /พร้อมแล้ว/ }).click();
  await expect(page.getByRole('button', { name: 'C11', exact: true })).toBeVisible();

  // Both typefaces came from the device too.
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [document.fonts.check('700 16px Silkscreen'), document.fonts.check('700 16px "Chakra Petch"', 'ก')])).toEqual([true, true]);
  expect(failed).toEqual([]);
});

test('offline, any address inside the app opens the app', async ({ page, context }) => {
  await page.goto('/');
  await takenOver(page);
  await context.setOffline(true);

  await page.goto('/?source=homescreen#/how');
  await expect(page.getByRole('heading', { name: 'HOW TO PLAY' })).toBeVisible();
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
});

test('an older version of the app is cleared away, and nothing else on the site', async ({ page }) => {
  // Left behind before the app first opens: a cache of an earlier build, and one that belongs to something else.
  await page.addInitScript(async () => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    await caches.open('pocket-palette-0000000000');
    await caches.open('someone-else');
  });
  await page.goto('/');
  await takenOver(page);

  await expect.poll(() => page.evaluate(() => caches.keys().then((names) => names.sort()))).toEqual([expect.stringMatching(/^pocket-palette-[0-9a-f]{10}$/), 'someone-else']);
});

test('the app can be installed: the manifest and its icons are served', async ({ page, context, browserName }) => {
  await page.goto('/');

  if (browserName === 'chromium') {
    // Chrome's own verdict. A test window is a private one, which is the only thing it may hold against the app.
    const chrome = await context.newCDPSession(page);
    expect((await chrome.send('Page.getAppManifest')).errors).toEqual([]);
    const against = (await chrome.send('Page.getInstallabilityErrors')).installabilityErrors.map((error) => error.errorId);
    expect(against.filter((id) => id !== 'in-incognito')).toEqual([]);
  }

  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();

  const manifest = await page.evaluate(async (at) => {
    const url = new URL(at, location.href);
    const data = await (await fetch(url)).json();
    const icons = await Promise.all(
      (data.icons as { src: string; sizes: string; type: string; purpose?: string }[]).map(async (icon) => {
        const response = await fetch(new URL(icon.src, url));
        const picture = await createImageBitmap(await response.blob());
        return { declared: icon.sizes, type: response.headers.get('content-type'), real: `${picture.width}x${picture.height}`, purpose: icon.purpose };
      }),
    );
    return { ...data, icons, start: new URL(data.start_url, url).pathname, within: new URL(data.scope, url).pathname };
  }, href!);

  expect(manifest).toMatchObject({ name: 'Pocket Palette', display: 'standalone', orientation: 'any', start: '/', within: '/', theme_color: '#16291c', background_color: '#16291c' });
  for (const icon of manifest.icons) expect(icon).toMatchObject({ type: 'image/png', real: icon.declared });
  expect(manifest.icons.map((icon: { declared: string; purpose?: string }) => `${icon.declared} ${icon.purpose}`).sort()).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);

  // The picture iOS puts on the home screen.
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect(await page.evaluate(async (at) => createImageBitmap(await (await fetch(at)).blob()).then((picture) => picture.width), touch!)).toBe(180);
});
