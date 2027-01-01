import { VOICES } from '../../../src/coach/talk/words';
import { solverOf } from '../../../src/coach/puzzles/puzzle';
import { solutionSteps } from '../../../src/coach/puzzles/solve';
import { answerText } from '../../../src/coach/puzzles/why';
import { puzzleSummary, solvedText } from '../../../src/coach/puzzles/words';
import { introText } from '../../../src/coach/wins/words';
import { expect, test } from '../fixtures';
import { openScreen } from '../inspect';
import { BANK, says } from './puzzles';

/** كم لغز يُفحص هنا. الكل: WORDS=1 */
const EVERY = Number(process.env.WORDS ?? 8);

test('كل جمل الألغاز و«كمّل الفوز» سطران أو أقل', async ({ page }, info) => {
  // أكبر خط على الجوال، وعلى الكمبيوتر
  test.skip(!['iphone-844', 'desktop-1280'].includes(info.project.name));
  test.setTimeout(600_000);
  const texts = new Set<string>();
  for (const coachId of Object.keys(VOICES) as (keyof typeof VOICES)[]) {
    texts.add(puzzleSummary(4, 5, 1400));
    for (const puzzle of BANK.filter((_, i) => i % (EVERY * 2) === (coachId === 'noura' ? EVERY : 0) || EVERY === 1)) {
      texts.add(solvedText(puzzle, coachId));
      texts.add(answerText(puzzle, 0));
      texts.add(introText(puzzle.fen, solverOf(puzzle)));
      for (const { text } of solutionSteps(puzzle, 0, coachId)) texts.add(text);
    }
  }
  expect(texts.size).toBeGreaterThan(400);
  await openScreen(page, '/puzzles/play');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const bad = await says(page).evaluate((p, all) => {
    const problems: string[] = [];
    for (const text of all) {
      p.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(p);
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      if (lines > 2 || p.scrollWidth > p.clientWidth) problems.push(`${lines}: ${text}`);
    }
    return problems;
  }, [...texts]);
  expect(bad).toEqual([]);
});
