import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  // The installed Chrome now and then fails to start when several are launched at the same moment
  // (it dies in its own start-up, before any page opens). One more try covers that; a test that
  // only passes on its second try is listed as "flaky" at the end of the run and wants a look.
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The Chrome already installed on this machine: no browser download needed.
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  // Always the production build, so the service worker and hashed assets are what gets tested.
  webServer: {
    command: `npm run build -w @pocket-palette/client && npm run preview -w @pocket-palette/client -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'ipad', use: { viewport: { width: 1180, height: 820 }, hasTouch: true } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    // The same phone turned on its side: the shortest screen the game is laid out for.
    { name: 'phone-land', use: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
});
