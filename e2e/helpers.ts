import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';

/**
 * Playing with others takes several devices. Each one here is a browser context of its own:
 * its own storage (so its own seat and name) and its own connection to the room.
 */

const devices: BrowserContext[] = [];

/** A device that has not opened the game yet. */
export async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  devices.push(context);
  return context.newPage();
}

/** Put every device away. Call it after each test that used one. */
export async function closeDevices(): Promise<void> {
  await Promise.all(devices.splice(0).map((context) => context.close()));
}

const lobby = (page: Page) => page.getByRole('heading', { name: 'LOBBY' });

/** Type a name and a room code on the Link Play screen. */
export async function atTheDoor(page: Page, code: string, name: string | null): Promise<void> {
  await page.goto('/#/link');
  if (name !== null) await page.getByLabel(/ชื่อ/).fill(name);
  await page.getByLabel(/รหัสห้อง/).fill(code);
}

/** Open a room as `name`, on a new device or on `on`. The page comes back in the lobby, as the host. */
export async function host(browser: Browser, name: string, on?: Page): Promise<Page> {
  const page = on ?? (await device(browser));
  await page.goto('/#/link');
  await page.getByLabel(/ชื่อ/).fill(name);
  await page.getByRole('button', { name: /CREATE ROOM/ }).click();
  await expect(lobby(page)).toBeVisible();
  return page;
}

/** Sit down in room `code` as `name`, by typing the code. The page comes back in the lobby. */
export async function guest(browser: Browser, code: string, name: string, on?: Page): Promise<Page> {
  const page = on ?? (await device(browser));
  await atTheDoor(page, code, name);
  await page.getByRole('button', { name: 'JOIN', exact: true }).click();
  await expect(lobby(page)).toBeVisible();
  return page;
}

/** Look on in room `code` without a seat, on a new device or on `on`. */
export async function watcher(browser: Browser, code: string, on?: Page): Promise<Page> {
  const page = on ?? (await device(browser));
  await atTheDoor(page, code, null);
  await page.getByRole('button', { name: 'WATCH', exact: true }).click();
  await expect(lobby(page)).toBeVisible();
  return page;
}

/** The code of the room a page is in. */
export async function codeOf(page: Page): Promise<string> {
  const code = await page.getByTestId('room-code').innerText();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  return code;
}

/** The names at the table, in seating order, as a page shows them. */
export const seats = (page: Page) => page.getByTestId('seat-name');

/** The seat of the player called `name`, with everything shown on it. */
export const seatOf = (page: Page, name: string) => page.getByRole('list', { name: 'ผู้เล่นในห้อง' }).getByRole('listitem').filter({ hasText: name });

/** The peg drawn on that seat. */
export const pegOf = (page: Page, name: string) => seatOf(page, name).locator('svg.peg');

/** A hand on one device's line to the game server. */
export interface Line {
  /** The line dies now. The device may make a new one at once. */
  cut(): void;
  /** While down, no new line gets through. */
  down(is: boolean): void;
  /** From now on, what the server says waits... */
  hold(): void;
  /** ...until it is let through, in order. */
  release(): void;
}

/** Stand between a device and the game server. Call it before the page opens the game. */
export async function onTheLine(page: Page): Promise<Line> {
  let down = false;
  let holding = false;
  const held: (() => void)[] = [];
  let lines: { close(): Promise<void> }[] = [];
  const quietly = (closing: Promise<void>): void => void closing.catch(() => {});
  await page.routeWebSocket(/\/ws$/, (ws) => {
    if (down) return quietly(ws.close());
    const server = ws.connectToServer();
    lines.push(ws, server);
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      if (holding) held.push(() => ws.send(message));
      else ws.send(message);
    });
  });
  return {
    cut: () => {
      for (const end of lines) quietly(end.close());
      lines = [];
    },
    down: (is) => {
      down = is;
    },
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      for (const send of held.splice(0)) send();
    },
  };
}
