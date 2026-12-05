import { signal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';

/** `#/setup` → `/setup`; anything else is the home screen. */
const read = (): string => {
  const hash = location.hash.replace(/^#/, '');
  return hash.startsWith('/') ? hash : '/';
};

const current = signal(read());

addEventListener('hashchange', () => {
  current.value = read();
});

/** The current route. Hash routing keeps the static build working from any folder. */
export const route: ReadonlySignal<string> = current;

export function go(path: string): void {
  if (read() === path) return;
  location.hash = path;
}

/** Like `go`, but the page being left drops out of the history: for addresses that lead nowhere. */
export function redirect(path: string): void {
  if (read() !== path) location.replace(`#${path}`);
}

/** The href for a route, for real links. */
export const to = (path: string): string => `#${path}`;
