import { expect, it } from 'vitest';
import rows from '../../../src/coach/puzzles/bank.json';
import { readPuzzle, type PuzzleRow } from '../../../src/coach/puzzles/puzzle';
import { checkWords } from '../../unit/puzzles/words';

const BANK = (rows as unknown as PuzzleRow[]).map(readPuzzle);

/** كلام البنك كله. طويل، فليس مع check. */
it.each([0, 1, 2, 3])('سبب كل لغز وجوابه من الرقعة: ربع %i', { timeout: 300_000 }, (part) => {
  const { plain } = checkWords(BANK.filter((_, i) => i % 4 === part));
  expect(plain).toBeLessThan(25);
});
