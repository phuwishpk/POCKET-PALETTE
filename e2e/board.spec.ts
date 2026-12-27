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
  // A board that leans is seen in depth: its far cells are under 40 pixels on every screen, so the D-pad is there.
  const upright = (await page.locator('.board').getAttribute('data-orient')) === 'port';
  await right.click();
  // One step right on screen: the next row letter on an upright board, the next column on one lying down.
  await expect(page.getByRole('button', { name: upright ? 'D11' : 'C12', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: /แว่นขยาย/ })).toBeVisible();

  // Flat, every cell is as big as the next: a phone has cells under 40 pixels whichever way it is held, a desktop
  // has not. (On the test card the D-pad itself takes room from the board, so a tablet can fall either side.)
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(page.locator('.board')).toHaveAttribute('data-flat', '');
  const cell = (await c11.boundingBox())!.width;
  if (sizeOf(info).startsWith('phone')) expect(cell).toBeLessThan(40);
  if (sizeOf(info) === 'desktop') expect(cell).toBeGreaterThanOrEqual(40);
  await expect(right).toHaveCount(cell < 40 ? 1 : 0);
});

test('a board that leans is seen in depth: the far row is drawn smaller than the near one, and still takes a tap', async ({ page }) => {
  await page.goto('/#/dev/board');
  const upright = (await page.locator('.board').getAttribute('data-orient')) === 'port';
  // The far row and the near row of the same column, whichever way the board lies.
  const far = page.getByRole('button', { name: 'A1', exact: true });
  const near = page.getByRole('button', { name: upright ? 'A24' : 'L1', exact: true });
  const farBox = (await far.boundingBox())!;
  const nearBox = (await near.boundingBox())!;
  expect(nearBox.y).toBeGreaterThan(farBox.y);
  expect(farBox.height).toBeLessThan(nearBox.height * 0.75);
  await far.click();
  await expect(far).toHaveAttribute('aria-pressed', 'true');
  await near.click();
  await expect(near).toHaveAttribute('aria-pressed', 'true');

  // Flat, a cell is a cell.
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(page.locator('.board')).toHaveAttribute('data-flat', '');
  await expect.poll(async () => Math.abs((await far.boundingBox())!.height - (await near.boundingBox())!.height)).toBeLessThan(1);
});

test('pegs never swallow a tap meant for the cell under them', async ({ page }) => {
  await page.goto('/#/dev/board');
  // F13 holds three stacked pegs on the test card.
  const crowded = page.getByRole('button', { name: 'F13', exact: true });
  await crowded.click();
  await expect(crowded).toHaveAttribute('aria-pressed', 'true');
});

const TURN = 'หมุนกระดาน';
const BACK = 'กลับมุมเดิม';
const aimed = '[data-cell][aria-pressed="true"]';

test('a 3D board turns all the way round, and at every step a tap still lands on the cell it is meant for', async ({ page }) => {
  await page.goto('/#/dev/board');
  const upright = (await page.locator('.board').getAttribute('data-orient')) === 'port';
  const far = page.getByRole('button', { name: 'A1', exact: true });
  const near = page.getByRole('button', { name: upright ? 'A24' : 'L1', exact: true });
  await expect(page.getByRole('button', { name: BACK })).toHaveCount(0);

  for (let step = 1; step <= 8; step++) {
    await page.getByRole('button', { name: TURN }).click();
    await page.waitForTimeout(450); // the turn itself
    const room = (await page.locator('.board').boundingBox())!;
    for (const label of ['A1', 'L24', 'F13', upright ? 'A24' : 'L1']) {
      const cell = page.getByRole('button', { name: label, exact: true });
      await cell.click();
      await expect(cell).toHaveAttribute('aria-pressed', 'true');
      const box = (await cell.boundingBox())!;
      expect(box.x, `${label} at ${step * 45}`).toBeGreaterThanOrEqual(room.x);
      expect(box.x + box.width, `${label} at ${step * 45}`).toBeLessThanOrEqual(room.x + room.width);
      expect(box.y, `${label} at ${step * 45}`).toBeGreaterThanOrEqual(room.y);
      expect(box.y + box.height, `${label} at ${step * 45}`).toBeLessThanOrEqual(room.y + room.height);
    }
    // Half way round, what was far is near.
    if (step === 4) expect((await far.boundingBox())!.y).toBeGreaterThan((await near.boundingBox())!.y);
  }
  // Eight steps are a whole turn: the far row is far again, and there is nothing to put back.
  await expect(page.getByRole('button', { name: BACK })).toHaveCount(0);
  expect((await far.boundingBox())!.y).toBeLessThan((await near.boundingBox())!.y);
});

test('dragging turns the board and aims at nothing; the d-pad follows the screen; 2D is left alone', async ({ page }) => {
  await page.goto('/#/dev/board');
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await c11.click();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  const rest = (await c11.boundingBox())!;
  const drag = async (dx: number, dy: number): Promise<void> => {
    const box = (await page.locator('.board').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };

  await drag(150, 0);
  await expect(page.getByRole('button', { name: BACK })).toBeVisible();
  await expect(page.locator(aimed)).toHaveAttribute('aria-label', 'C11');
  const turned = (await c11.boundingBox())!;
  expect(Math.hypot(turned.x - rest.x, turned.y - rest.y)).toBeGreaterThan(10);

  // Put back, it lies exactly as before.
  await page.getByRole('button', { name: BACK }).click();
  await expect.poll(async () => Math.round((await c11.boundingBox())!.x)).toBe(Math.round(rest.x));
  await expect(page.getByRole('button', { name: BACK })).toHaveCount(0);

  // Half way round, "right" on the D-pad is still right on the screen.
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: TURN }).click();
  await page.waitForTimeout(450);
  const before = (await page.locator(aimed).boundingBox())!;
  await page.getByRole('button', { name: 'ขวา', exact: true }).click();
  await expect(page.locator(aimed)).not.toHaveAttribute('aria-label', 'C11');
  expect((await page.locator(aimed).boundingBox())!.x).toBeGreaterThan(before.x);

  // Drawn up far enough, the board shows its underside, and no cell can be hit through it.
  await drag(0, -150);
  await drag(0, -150);
  await drag(0, -150);
  const hit = await page.locator('.board').evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2)?.className;
  });
  expect(hit).toContain('tray__side--under');

  // Flat, there is nothing to turn.
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(page.getByRole('button', { name: TURN })).toHaveCount(0);
  await page.waitForTimeout(450);
  const flat = (await c11.boundingBox())!;
  await drag(150, 0);
  expect((await c11.boundingBox())!).toEqual(flat);
});

test('a finger turns the board without scrolling the page', async ({ page, hasTouch, browserName }) => {
  test.skip(!hasTouch || browserName !== 'chromium', 'a raw touch needs a touch screen and Chrome');
  await page.goto('/#/dev/board');
  const c11 = page.getByRole('button', { name: 'C11', exact: true });
  await c11.tap();
  await expect(c11).toHaveAttribute('aria-pressed', 'true');
  const touch = await page.context().newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y) }] : [] });
  const box = (await page.locator('.board').boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await finger('touchStart', at);
  for (let i = 1; i <= 8; i++) await finger('touchMove', { x: at.x + i * 8, y: at.y + i * 6 });
  await finger('touchEnd');
  // The whole way of the finger counted: the browser did not take the gesture over to scroll with.
  const pose = await page.locator('.board .tray').evaluate((el) => (el as HTMLElement).style.transform);
  expect(Number(/rotateZ\((-?[\d.]+)deg\)/.exec(pose)![1])).toBeLessThan(-20);
  await expect(page.locator(aimed)).toHaveAttribute('aria-label', 'C11');
  // And a tap is a tap again.
  const f13 = page.getByRole('button', { name: 'F13', exact: true });
  await f13.tap();
  await expect(f13).toHaveAttribute('aria-pressed', 'true');
});

test('put back from half a turn, the board stays in its room at every step of the way', async ({ page }) => {
  await page.goto('/#/dev/board');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: TURN }).click();
  await page.waitForTimeout(500);
  const seen = await page.locator('.board').evaluate(async (board, back) => {
    const room = board.getBoundingClientRect();
    const tray = board.querySelector('.tray')!;
    const out: { yaw: string; over: number }[] = [];
    board.querySelector<HTMLElement>(`[aria-label="${back}"]`)!.click();
    for (const end = performance.now() + 600; performance.now() < end; ) {
      await new Promise(requestAnimationFrame);
      const box = tray.getBoundingClientRect();
      out.push({ yaw: /rotateZ\(([^)]+)\)/.exec((tray as HTMLElement).style.transform)![1]!, over: Math.max(room.left - box.left, box.right - room.right) });
    }
    return out;
  }, BACK);
  // It went there in steps, sideways on the way, and never stuck out.
  expect(new Set(seen.map((at) => at.yaw)).size).toBeGreaterThanOrEqual(4);
  expect(seen.at(-1)!.yaw).toBe('360deg');
  expect(Math.max(...seen.map((at) => at.over))).toBeLessThanOrEqual(1);
  await expect(page.locator('.board')).not.toHaveAttribute('data-swinging', '');
});

test('two fingers on the board are for zooming: they do not turn it', async ({ page, hasTouch, browserName }) => {
  test.skip(!hasTouch || browserName !== 'chromium', 'a raw touch needs a touch screen and Chrome');
  await page.goto('/#/dev/board');
  const touch = await page.context().newCDPSession(page);
  const box = (await page.locator('.board').boundingBox())!;
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  const both = (type: 'touchStart' | 'touchMove', apart: number) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: x - apart, y, id: 1 }, { x: x + apart, y, id: 2 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 20, y, id: 1 }] });
  await both('touchStart', 20);
  for (let i = 1; i <= 6; i++) await both('touchMove', 20 + i * 10);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('button', { name: BACK })).toHaveCount(0);
});
