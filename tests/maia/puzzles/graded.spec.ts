import { expect, test } from '@playwright/test';
import { savedState } from '../../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../../e2e/inspect';
import { board, button, count, fenAt, QUICK, says, shownPuzzle, solve, tapMove, wrongAt } from '../../e2e/puzzles/puzzles';

/** جلسة ألغاز كاملة بالمحرك الحقيقي: في كل لغز غلطة لها رد حقيقي، ثم الحل. */
test.use({ storageState: savedState(QUICK) });

test('كل غلطة لها جملة وسهم من المحرك، ثم الحل', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openScreen(page, '/puzzles/play');
  for (let i = 1; i <= 5; i += 1) {
    await expect(count(page)).toHaveText(`${i} من 5`);
    const puzzle = await shownPuzzle(page);
    if (!puzzle) throw new Error('موقف ليس من البنك');
    await tapMove(page, wrongAt(puzzle, 0, i));
    await expect(page.locator('.arrow--his')).toHaveCount(1, { timeout: 15_000 });
    await expect(says(page)).not.toHaveText('فيه أقوى منها بكثير.');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(puzzle, 0), { timeout: 10_000 });
    await solve(page, puzzle);
    await expect(says(page)).toHaveText(/^صح عليك\. /);
    await button(page, i < 5 ? 'التالي' : 'الختام').click();
  }
  await expect(says(page)).toHaveText(/^صح من أول مرة: 0 من 5، وترجع لك بكرة\. مستواك في الألغاز \d+\.$/);
  expect(errors).toEqual([]);
});
