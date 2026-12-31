import type { Page } from '@playwright/test';
import rows from '../../../src/coach/puzzles/bank.json' with { type: 'json' };
import { readPuzzle, type Puzzle, type PuzzleRow } from '../../../src/coach/puzzles/puzzle';
import { addDays, dayOf } from '../../../src/coach/drills/schedule';
import { DEFAULT_CHOICES, type GameRecord, type PracticeRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { Scene } from '../../../src/engine/scene';
import { USER_A, USER_C } from '../../games';

export const BANK = (rows as unknown as PuzzleRow[]).map(readPuzzle);
export const NOW = new Date(2026, 11, 30, 12);
export const TODAY = dayOf(NOW);
export const inDays = (count: number) => addDays(TODAY, count);
export const QUICK = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };

const first = (test: (puzzle: Puzzle) => boolean): Puzzle => {
  const found = BANK.find(test);
  if (!found) throw new Error('لا يوجد لغز بهذا الشرط');
  return found;
};
const turn = ({ fen }: Puzzle) => fen.split(' ')[1];

/** أربعة ألغاز معروفة، من الأسهل: كش مات له غير نقلة الحل، ونقلتان بالأبيض، وثلاث بالأسود، ونقلتان. */
export const MATE = first((puzzle) => puzzle.moves.length === 1 && new Scene(puzzle.fen).matingMoves().length > 1);
export const TWO = first((puzzle) => puzzle.moves.length === 3 && turn(puzzle) === 'w' && puzzle.theme === 'fork' && puzzle.rating > MATE.rating);
export const THREE = first((puzzle) => puzzle.moves.length === 5 && turn(puzzle) === 'b' && puzzle.theme === 'mate' && puzzle.rating > TWO.rating);
export const LAST = first((puzzle) => puzzle.moves.length === 3 && puzzle.theme === 'hanging' && puzzle.rating > THREE.rating);
export const FOUR = [MATE, TWO, THREE, LAST];

export const practiced = (puzzle: Puzzle, change: Partial<PracticeRecord> = {}): PracticeRecord => ({
  key: `puzzle:${puzzle.id}`,
  kind: 'puzzle',
  streak: 1,
  due: TODAY,
  last: inDays(-3),
  at: '2026-12-27T10:00:00.000Z',
  clean: true,
  level: 900,
  stage: 0,
  ...change,
});

const withId = (game: GameRecord, n: number): GameRecord => ({
  ...game,
  id: `00000000-0000-4000-8000-00000000020${n}`,
  startedAt: `2026-12-2${n}T10:00:00.000Z`,
});
/** بالأسود، وفيها أكبر غلطة تصير تمرينًا: 16...Qd7 */
export const A = withId(USER_A, 6);
/** بالأبيض، تعادل بالجمود وهو فايز: 44.Kg3 */
export const C = withId(USER_C, 8);
export const STALEMATE_PLY = 86;

export const fenAt = (puzzle: Pick<Puzzle, 'fen' | 'moves'>, count: number) => new Game(puzzle.moves.slice(0, count), puzzle.fen).position.fen;
/** نقلة قانونية ليست الحل ولا كش مات ولا تنهي المباراة. */
export const wrongAt = (puzzle: Puzzle, count: number, skip = 0): string => {
  const { legal, fen } = new Game(puzzle.moves.slice(0, count), puzzle.fen).position;
  const options = legal.filter(
    ({ uci }) => uci.length === 4 && uci !== puzzle.moves[count] && !new Game([uci], fen).position.outcome,
  );
  return options[skip]?.uci ?? '';
};

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
export const board = (page: Page) => page.locator('.board');
export const says = (page: Page) => page.locator('.speech-text');
export const count = (page: Page) => page.locator('.drill-count');
export async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  if (uci.length > 4) await button(page, 'وزير').click();
}
/** اللغز المعروض، من موقفه. */
export const shownPuzzle = async (page: Page): Promise<Puzzle | undefined> => {
  const fen = await board(page).getAttribute('data-fen');
  return BANK.find((puzzle) => fenAt(puzzle, 0) === fen);
};
/** ينتظر الموقف ثم يلعب ما بقي من الحل، والخصم يرد وحده. */
export async function solve(page: Page, puzzle: Puzzle, from = 0): Promise<void> {
  for (let at = from; at < puzzle.moves.length; at += 2) {
    await page.locator(`.board[data-fen="${fenAt(puzzle, at)}"]`).waitFor();
    await tapMove(page, puzzle.moves[at] ?? '');
  }
}
