import type { Page } from '@playwright/test';
import { openingEnd } from '../../../src/coach/plan/calm';
import type { GameRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { analysesOf, USER_C } from '../../games';
import { expect, savedState, setOpponent, test } from '../fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, overflow, watchErrors } from '../inspect';

const END = openingEnd(USER_C.moves, 'w') as number;
const fen = new Game(USER_C.moves.slice(0, END)).position.fen;
const text = (page: Page) => page.locator('.talk-text p');
/** كل صفحات كلامه في هذا المكان. */
async function allText(page: Page): Promise<string> {
  let all = await text(page).innerText();
  for (let i = 0; i < 6 && (await page.locator('.talk-turn').count()) > 0; i += 1) {
    await page.locator('.talk-turn').click();
    all += ` ${await text(page).innerText()}`;
  }
  return all;
}

for (const mode of ['free', 'training', 'rated'] as const) {
  test.describe(`مراجعة ${mode}`, () => {
    const game: GameRecord = { ...USER_C, mode };
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });
    test('عند نهاية الافتتاح: خطتي المناسبة، وهل مشيت عليها', async ({ page }, info) => {
      const errors = watchErrors(page);
      // تبييت في النقلة 15، وبيّتّ في 19
      await setOpponent(page, { probes: { [fen]: [{ score: { cp: 200 }, pv: ['e1g1', 'g8h8', 'h2h3', 'h7h6'] }] } });
      await openScreen(page, `/review?view=key&at=${END}`);
      await page.locator('.talk').waitFor();
      // شريط اللحظات مخفي على 390×664، والمكان نفسه بـ«التالي»
      const chip = page.getByRole('button', { name: 'الخطة', exact: true });
      if (info.project.name !== 'iphone-664') await expect(chip).toHaveAttribute('aria-current', 'true');
      await expect(page.locator('.board')).toHaveAttribute('data-fen', fen);
      const board = await page.locator('.board').boundingBox();
      const all = await allText(page);
      expect(all).toContain('هنا كانت خطتك المناسبة: بيّت. ملكك يبعد عن الوسط، وقلعتك تدخل اللعب.');
      expect(all).toContain('ومشيت عليها في نقلتك 19.');
      expect(await page.locator('.board').boundingBox()).toEqual(board);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `screenshots/${info.project.name}/27-review-plan-${mode}.png` });
      expect(errors).toEqual([]);
    });
  });
}
