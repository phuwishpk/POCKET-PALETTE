import { effect } from '@preact/signals';
import { render } from 'preact';
import './styles/base.css';
import './styles/ui.css';
import './styles/board.css';
import './styles/screens.css';
import { App } from './app';
import { sfx } from './audio';
import { prefs } from './prefs';

// Screen readers and hyphenation follow the chosen language.
effect(() => {
  document.documentElement.lang = prefs.value.lang;
});

// Every button and link beeps. Controls that make their own sound opt out with data-quiet.
addEventListener('click', (e) => {
  const hit = e.target instanceof Element ? e.target.closest('a, button') : null;
  if (hit && !hit.closest('[data-quiet]')) sfx('tap');
});

const root = document.getElementById('app')!;
// The page came with a line for browsers that cannot run this. This one can.
root.textContent = '';
render(<App />, root);

// The finished build keeps itself on the device, so the game opens and plays with no network.
// Not while developing: a worker would hand out yesterday's files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    // Without it the game still runs, only not offline: nothing to tell the player.
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
