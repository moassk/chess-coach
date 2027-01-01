import type { Page } from '@playwright/test';
import type { GameRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { PLANS } from '../../coach/planScripts';
import { trainingGame } from '../../training';
import { readDatabase } from '../database';
import { expect, savedState, setOpponent, test } from '../fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, overflow, reloadScreen, watchErrors } from '../inspect';
import { dragMove, tapMove } from './moves';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const says = (page: Page) => page.locator('.speech-text');
const small = (page: Page) => page.locator('.speech-more:visible, .player-row-note:visible');
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const saved = async (page: Page): Promise<GameRecord | undefined> => (await readDatabase(page))[0];
const fine = async (page: Page) => {
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
};
const stateOf = (moves: readonly string[], playerColor: 'w' | 'b', change: Partial<GameRecord> = {}) =>
  savedState({ welcomed: true }, [trainingGame(moves, { playerColor, ...change })]);

for (const { playerColor, moves, castles, achieves, replies, line, text, script } of PLANS) {
  test.describe(`خطة نص الجيم، بـ${playerColor === 'w' ? 'الأبيض' : 'الأسود'}`, () => {
    test.use({ storageState: stateOf(moves, playerColor) });

    test('تُقال عند نهاية الافتتاح، وتبقى في السطر الصغير بعد الإغلاق، وتتحقق', async ({ page }, info) => {
      const errors = watchErrors(page);
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      const board = await page.locator('.board').boundingBox();
      await expect(page.getByText('خطتك')).toHaveCount(0);
      await dragMove(page, castles);
      await expect(says(page)).toHaveText(text);
      await expect(small(page)).toHaveText(line);
      expect(await page.locator('.board').boundingBox()).toEqual(board);
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/25-plan-${playerColor}.png` });
      await expect.poll(async () => (await saved(page))?.training?.plans).toEqual([{ kind: expect.any(String), from: 6, to: null }]);

      // «وش أسوي؟» يذكرها ولا يلعب عني
      const before = await fenOf(page);
      await button(page, 'وش أسوي؟').click();
      await expect(says(page)).toContainText(line);
      expect(await fenOf(page)).toBe(before);
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/25-plan-think-${playerColor}.png` });

      // إغلاق في النص: ترجع كما هي
      await reloadScreen(page);
      await expect(small(page)).toHaveText(line);
      expect(await page.locator('.board').boundingBox()).toEqual(board);

      await setOpponent(page, { ...script, replies: [replies[1]] });
      await reloadScreen(page);
      await tapMove(page, achieves);
      await expect(says(page)).toHaveText(`زين، تحققت ${line}.`);
      await expect(page.locator('.speech-more:visible, .player-row-note:visible')).not.toContainText(['خطتك']);
      expect(new Game([...moves, castles, replies[0], achieves, replies[1]]).position.fen).toBe(await fenOf(page));
      expect((await saved(page))?.training?.plans).toEqual([{ kind: expect.any(String), from: 6, to: 7 }]);
      await fine(page);
      expect(errors).toEqual([]);
    });
  });

  for (const mode of ['free', 'rated'] as const) {
    test.describe(`${mode === 'free' ? 'المدرب ساكت' : 'المصنفة'}، بـ${playerColor}`, () => {
      test.use({ storageState: stateOf(moves, playerColor, { mode }) });
      test('نهاية الافتتاح: لا خطة ولا كلمة', async ({ page }) => {
        await setOpponent(page, script);
        await openScreen(page, `/play/${mode}`);
        await tapMove(page, castles);
        const after = new Game([...moves, castles, replies[0]]).position.fen;
        await expect.poll(() => fenOf(page)).toBe(after);
        await page.waitForTimeout(800);
        await expect(page.locator('main')).not.toContainText(/خطتك|موقفك/);
        await expect(page.locator('.speech')).toHaveCount(0);
        expect((await saved(page))?.training).toBeUndefined();
      });
    });
  }
}
