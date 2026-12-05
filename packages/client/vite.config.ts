import { createRequire } from 'node:module';
import path from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { serviceWorker } from './scripts/sw-plugin.ts';

const require = createRequire(import.meta.url);

/** The folder of font files inside an installed @fontsource package. */
const fontFiles = (pkg: string): string => path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'files');

export default defineConfig({
  // Relative asset URLs: the build works from any folder, not only the domain root.
  base: './',
  plugins: [preact(), serviceWorker()],
  resolve: {
    alias: {
      '@font-silkscreen': fontFiles('@fontsource/silkscreen'),
      '@font-chakra': fontFiles('@fontsource/chakra-petch'),
    },
  },
  build: { target: 'es2022' },
  // While developing, rooms live in the game server (`npm run server`, port 8080); the page reaches it through here.
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
