import { expect, test } from '@playwright/test';
import { expectSoundLayout } from './audit';
import { sizeOf } from './sizes';

/**
 * Pictures of every screen at every size, for checking the layout by eye:
 * `e2e/shots/<screen>-<project>.png` (not kept in git).
 */
/** A phone on its side is 390 pixels high: the menus and forms scroll there, the board screens do not. */
const SHORT = 'phone-land';

/** `scrolls`: the sizes at which a screen is too long to show at once, and scrolls down. Everywhere else it fits. */
const SCREENS: { name: string; path: string; heading: string; scrolls?: string[] }[] = [
  { name: 'home', path: '/', heading: 'POCKET PALETTE' },
  { name: 'how', path: '/#/how', heading: 'HOW TO PLAY', scrolls: ['phone', SHORT] },
  { name: 'options', path: '/#/options', heading: 'OPTIONS', scrolls: [SHORT] },
  { name: 'setup', path: '/#/setup', heading: 'PASS & PLAY', scrolls: [SHORT] },
  { name: 'rules', path: '/#/rules', heading: 'RULES', scrolls: ['phone', SHORT] },
  { name: 'character', path: '/#/setup/peg/2', heading: 'CHARACTER', scrolls: [SHORT] },
];

for (const screen of SCREENS) {
  test(`shot: ${screen.name}`, async ({ page }, info) => {
    await page.goto(screen.path);
    await expect(page.getByRole('heading', { name: screen.heading })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `e2e/shots/${screen.name}-${info.project.name}.png` });

    const scrolls = screen.scrolls?.includes(sizeOf(info)) ?? false;
    await expectSoundLayout(page, { fits: !scrolls });
    if (scrolls) {
      // A screen taller than the window gets a second picture of its lower end.
      await page.locator('.screen').evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await page.screenshot({ path: `e2e/shots/${screen.name}-end-${info.project.name}.png` });
    }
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

/** The cell `dCol` columns and `dRow` rows from `label`, counted towards the middle of the board so it always exists. */
const towardsMiddle = (label: string, dCol: number, dRow: number): string => {
  const row = label.charCodeAt(0) - 65;
  const col = Number(label.slice(1)) - 1;
  return String.fromCharCode(65 + row + (row >= 6 ? -dRow : dRow)) + (col + (col >= 12 ? -dCol : dCol) + 1);
};

/** The sizes at which the colour board lies down (24 across); at the others it stands upright (12 across). */
const LYING = ['desktop', 'ipad', 'phone-land'];

/** Where the seven guessers put their first and second pegs, as steps from the target. */
const FIRST: [number, number][] = [[0, 0], [0, 0], [1, 0], [1, 1], [2, 0], [5, 3], [0, 0]];
const SECOND: [number, number][] = [[1, 0], [0, 1], [1, 1], [0, 0], [2, 2], [6, 2], [1, 0]];

test('shot: a round of eight players, from the hand-over to the winner', async ({ page }, info) => {
  test.slow();
  /** `form`: a screen with a form on it, which may scroll on a phone turned on its side. */
  const shot = async (name: string, form = false): Promise<void> => {
    await page.evaluate(() => document.fonts.ready);
    // Moving parts are shown where they come to rest: the board after it has tilted, the target frame unlit.
    await page.screenshot({ path: `e2e/shots/${name}-${info.project.name}.png`, animations: 'disabled' });
    // The screens of a game show everything at once, even with all eight players.
    await expectSoundLayout(page, { fits: !(form && sizeOf(info) === SHORT) });
  };
  const press = (name: string | RegExp) => page.getByRole('button', { name }).click();
  const place = async (label: string): Promise<void> => {
    await page.getByRole('button', { name: label, exact: true }).click();
    await press(/^A /);
  };

  await page.goto('/#/setup');
  for (let n = 4; n < 8; n++) await press('เพิ่ม จำนวนผู้เล่น');
  for (let goal = 30; goal > 10; goal -= 5) await press('ลด แต้มเส้นชัย');
  await press(/START/);

  // 11: the device goes to the caller.
  await shot('handoff', true);
  await page.getByRole('button', { name: 'กดค้างเพื่อดูสี' }).dispatchEvent('pointerdown');
  const target = await page.getByTestId('option-1').innerText();
  await shot('handoff-peek', true);
  await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).dispatchEvent('pointerup');
  await press('เลือกสีหมายเลข 1');
  await page.getByLabel(/คำใบ้ที่ 1/).fill('ทะเล');
  await shot('handoff-picked', true);
  await press(/พร้อมแล้ว/);

  // 10 / 08: the guessers place in turn.
  for (let g = 0; g < 4; g++) await place(towardsMiddle(target, ...FIRST[g]!));
  await page.getByRole('button', { name: towardsMiddle(target, ...FIRST[4]!), exact: true }).click();
  await shot('play');
  // The board lies the way that gives the bigger cells: down on wide screens, upright on tall ones
  // (A2 is then under A1, not beside it).
  const a1 = (await page.getByRole('button', { name: 'A1', exact: true }).boundingBox())!;
  const a2 = (await page.getByRole('button', { name: 'A2', exact: true }).boundingBox())!;
  expect(Math.abs(a2.y - a1.y) < 1 ? 'lying down' : 'upright').toBe(LYING.includes(sizeOf(info)) ? 'lying down' : 'upright');
  // Cells too small for a fingertip get the D-pad and loupe: leaning, the far cells of every board; flat, only small boards.
  await expect(page.locator('.dpad')).toHaveCount(1);
  await press('2D');
  await expect(page.locator('.board')).toHaveAttribute('data-flat', '');
  const flatA1 = (await page.getByRole('button', { name: 'A1', exact: true }).boundingBox())!;
  await expect(page.locator('.dpad')).toHaveCount(flatA1.width < 40 ? 1 : 0);
  await shot('play-2d');
  await press('3D');
  await press('เมนู');
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot('menu');
  await press(/BACK/);
  await press(/^A /);
  for (let g = 5; g < 7; g++) await place(towardsMiddle(target, ...FIRST[g]!));
  await shot('play-done');
  await press('ไปต่อ');

  await page.getByLabel(/คำใบ้ที่ 2/).fill('น้ำตื้น ใส');
  await shot('handoff-clue2', true);
  // Held open: the target stands on the board among the first pegs.
  const hold = page.getByRole('button', { name: 'กดค้างเพื่อดูสี' });
  await hold.scrollIntoViewIfNeeded();
  await hold.dispatchEvent('pointerdown');
  await shot('handoff-clue2-peek', true);
  await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).dispatchEvent('pointerup');
  await press(/เริ่มปักหมากตัวที่ 2/);
  for (let g = 0; g < 7; g++) await place(towardsMiddle(target, ...SECOND[g]!));
  await press('ไปต่อ');

  // 09: the reveal, once the pawns have walked to their new scores. The caller leads on 10.
  await expect(page.getByRole('heading', { name: 'REVEAL' })).toBeVisible();
  await expect(page.locator('.rrow__total').first()).toHaveText('10');
  await shot('reveal');
  // Eight players are the longest list there is: the way on stays on screen without scrolling, in either view.
  await expect(page.getByRole('button', { name: /FINISH/ })).toBeInViewport({ ratio: 1 });
  await press('2D');
  await shot('reveal-2d');
  await expect(page.getByRole('button', { name: /FINISH/ })).toBeInViewport({ ratio: 1 });
  await press('3D');
  await press(/FINISH/);

  await expect(page.getByTestId('winner')).toHaveText('MALI');
  await shot('gameover', true);
});
