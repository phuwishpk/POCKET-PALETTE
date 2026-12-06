import { existsSync } from 'node:fs';
import { defineConfig, webkit } from '@playwright/test';

const PORT = 4173;

/** The Chrome already installed on this machine: no browser download needed. */
const chrome = { channel: 'chrome' };

/**
 * Safari's engine, the browser of every iPad and iPhone. It is a separate download
 * (`npx playwright install webkit`); the two projects below appear once it is there.
 */
const safari = existsSync(webkit.executablePath()) ? { browserName: 'webkit' as const } : null;

/**
 * How many tests run at once. Every test opens a browser page for each player in it, and a table of
 * eight is eight pages: on a machine that is also in use, more than a few at a time runs it out of
 * memory. `PW_WORKERS=7 npm run e2e` on a machine with memory to spare.
 */
export const WORKERS = Number(process.env.PW_WORKERS) || 4;

/** The pictures of a full table: far heavier than the rest, they have a run of their own (`npm run shots`). */
export const FULL_TABLES = /link-shots\.spec\.ts/;

export default defineConfig({
  testDir: 'e2e',
  testIgnore: FULL_TABLES,
  outputDir: 'test-results',
  fullyParallel: true,
  workers: WORKERS,
  // The installed Chrome now and then fails to start when several are launched at the same moment
  // (it dies in its own start-up, before any page opens). One more try covers that; a test that
  // only passes on its second try is listed as "flaky" at the end of the run and wants a look.
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // Always the production build, served by the game's own server: the service worker, the hashed
  // assets, the security headers and the rooms are the ones a deployed game has.
  // The per-address limits are off (every player in a test comes from this one machine), and
  // no rooms are written to disk.
  webServer: {
    command: 'npm run build -w @pocket-palette/client && node packages/server/src/main.ts',
    env: { PORT: String(PORT), STATIC_DIR: 'packages/client/dist', DATA_DIR: '', PP_LIMITS: 'off' },
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    { name: 'ipad', use: { ...chrome, viewport: { width: 1180, height: 820 }, hasTouch: true } },
    { name: 'tablet', use: { ...chrome, viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'phone', use: { ...chrome, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    // The same phone turned on its side: the shortest screen the game is laid out for.
    { name: 'phone-land', use: { ...chrome, viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    ...(safari
      ? [
          { name: 'ipad-safari', use: { ...safari, viewport: { width: 1180, height: 820 }, hasTouch: true } },
          { name: 'phone-safari', use: { ...safari, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
        ]
      : []),
  ],
});
