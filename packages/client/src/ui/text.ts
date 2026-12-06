/** Thai vowels and tone marks that sit above or below a letter: they add nothing to the width of a word. */
const ABOVE_OR_BELOW = /[ัิ-ฺ็-๎]/g;

/** How many letters wide a word is on a line: for sizing it by its length in CSS (`--len`). */
export const lettersWide = (words: string): number => words.replace(ABOVE_OR_BELOW, '').length;
