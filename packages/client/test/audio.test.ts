import { expect, test } from 'vitest';
import { jingleFor } from '../src/audio';

test('a jingle marks the reveal and the end of the game when they come while the page is open', () => {
  expect(jingleFor('place2', 'reveal')).toBe('reveal');
  expect(jingleFor('place1', 'reveal')).toBe('reveal'); // one clue a round
  expect(jingleFor('pick', 'reveal')).toBe('reveal'); // a round called off
  expect(jingleFor('reveal', 'gameover')).toBe('win');
  expect(jingleFor('place1', 'gameover')).toBe('win'); // the host ended the game
});

test('no jingle for a page that opens on the reveal, for more news of the same step, or for any other step', () => {
  expect(jingleFor(null, 'reveal')).toBeNull();
  expect(jingleFor(null, 'gameover')).toBeNull();
  expect(jingleFor('reveal', 'reveal')).toBeNull();
  expect(jingleFor('gameover', 'gameover')).toBeNull();
  expect(jingleFor('reveal', 'pick')).toBeNull();
  expect(jingleFor('clue1', 'place1')).toBeNull();
  expect(jingleFor('gameover', 'lobby')).toBeNull();
});
