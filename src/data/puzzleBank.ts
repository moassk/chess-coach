import { readPuzzle, type Puzzle, type PuzzleRow } from '../coach/puzzles/puzzle';

/** بنك الألغاز ملف كبير، فلا ينزل إلا مع خانة «ألغاز». */
export const loadPuzzleBank = (): Promise<Puzzle[]> =>
  import('../coach/puzzles/bank.json').then(({ default: bank }) => (bank as unknown as PuzzleRow[]).map(readPuzzle));
