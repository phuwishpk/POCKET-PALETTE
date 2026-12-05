import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
    // Gives the client's tests a localStorage; the rules package never touches it.
    setupFiles: ['packages/client/test/setup.ts'],
  },
});
