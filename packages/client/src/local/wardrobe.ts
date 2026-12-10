import { isArt } from '@pocket-palette/core';
import { signal } from '@preact/signals';

const KEY = 'pp.wardrobe.v1';
export const WARDROBE_MAX = 8;

function readWardrobe(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const item of parsed) {
      if (isArt(item) && !out.includes(item) && out.length < WARDROBE_MAX) out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

function writeWardrobe(list: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* private browsing / quota full */
  }
}

/** Up to 8 player-drawn 8x8 character heads saved locally on this device. */
export const wardrobe = signal<string[]>(readWardrobe());

export function saveToWardrobe(art: string): boolean {
  if (!isArt(art)) return false;
  const cur = wardrobe.value;
  if (cur.includes(art)) return true;
  const next = [art, ...cur].slice(0, WARDROBE_MAX);
  wardrobe.value = next;
  writeWardrobe(next);
  return true;
}

export function removeFromWardrobe(index: number): void {
  const next = wardrobe.value.filter((_, i) => i !== index);
  wardrobe.value = next;
  writeWardrobe(next);
}

