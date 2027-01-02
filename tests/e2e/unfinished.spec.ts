import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, UNFINISHED, USER_A, USER_B } from '../games';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';
import { screenPath } from './urls';
import { Game } from '../../src/engine/game';

/** «لعبة جديدة» وعندك ناقصة في الوضع نفسه: «كمّلها» أو «ابدأ جديدة». */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const board = (page: Page) => page.locator('.board');

const training = { stops: [], questions: [{ n: 3, right: true, wrongTaps: 0 }] };
const older: GameRecord = {
  ...UNFINISHED,
  id: '00000000-0000-4000-8000-000000000050',
  startedAt: '2026-12-01T09:30:00.000Z',
  moves: UNFINISHED.moves.slice(0, 6),
};
const CASES = [
  ['هادي، بالأبيض', 'free', USER_B, 'w', /^تدريب/],
  ['تدريب، بالأسود', 'training', USER_A, 'b', /^تدريب/],
] as const;

for (const [name, mode, finished, playerColor, choice] of CASES) {
  test.describe(name, () => {
    const extra = mode === 'training' ? { training } : {};
    const done: GameRecord = { ...finished, mode, ...extra };
    const moves = UNFINISHED.moves.slice(0, playerColor === 'w' ? 20 : 19);
    const open: GameRecord = { ...UNFINISHED, mode, playerColor, moves, ...extra };
    const games = [done, { ...older, mode, ...extra }, open];
    test.use({ storageState: savedState({ welcomed: true }, games, analysesOf([done])) });

    test('«كمّلها» ترجع لها كما هي', async ({ page }, info) => {
      await setOpponent(page, {});
      await openScreen(page, `/result?game=${done.id}`);
      await button(page, 'لعبة جديدة').click();
      await expect(page.locator('.result-lesson')).toHaveText(/^عندك مباراة ناقصة ضد أبو صالح، 10 نقلات\. الجديدة تنهيها بلا نتيجة\.$/);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `screenshots/${info.project.name}/unfinished-${mode}.png` });
      await button(page, 'كمّلها').click();
      await expect(board(page)).toHaveAttribute('data-fen', new Game(moves).position.fen);
      expect((await readDatabase(page)).find(({ id }) => id === open.id)).toEqual(open);
    });

    test('«ابدأ جديدة» تنهيها بلا نتيجة، ولا تُحسب، وتبقى في السجل', async ({ page }, info) => {
      const errors = watchErrors(page);
      await setOpponent(page, {});
      await openScreen(page, '/');
      const points = await page.locator('.home-points').textContent();
      await openScreen(page, `/result?game=${done.id}`);
      await button(page, 'لعبة جديدة').click();
      await button(page, 'ابدأ جديدة').click();
      await expect.poll(() => screenPath(page.url())).toBe(`/play/${mode}`);
      await expect(page.locator('.square--last')).toHaveCount(0);
      const left = (game: GameRecord) => ({ ...game, savedAt: expect.any(String), abandoned: true });
      await expect
        .poll(async () => (await readDatabase(page)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)))
        .toEqual([done, left(games[1] as GameRecord), left(open)]);

      // الرئيسية لا تعرض إكمالها ولا الأقدم منها، والنقاط كما هي
      await openScreen(page, '/');
      await expect(button(page, choice)).toBeVisible();
      await expect(button(page, /^كمّل/)).toHaveCount(0);
      await expect(page.locator('.home-points')).toHaveText(points ?? '');
      await openScreen(page, '/games');
      const rows = page.locator('.games-row');
      await expect(rows).toHaveCount(3);
      await expect(rows.first()).toContainText('تركتها بعد 10 نقلات');
      // صفوفها ليست أزرارًا: لا نتيجة تفتحها
      await expect(page.locator('button.games-row')).toHaveCount(1);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/${info.project.name}/games-left-${mode}.png` });
      expect(errors).toEqual([]);
    });
  });
}

test.describe('مصنفة ناقصة', () => {
  const done: GameRecord = { ...USER_B, mode: 'rated' };
  const open: GameRecord = { ...UNFINISHED, mode: 'rated' };
  test.use({ storageState: savedState({ welcomed: true }, [done, open], analysesOf([done])) });
  test('تُكمل دائمًا، بلا سؤال ولا ترك', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, '/result');
    await button(page, 'لعبة جديدة').click();
    await expect(board(page)).toHaveAttribute('data-fen', new Game(open.moves).position.fen);
    expect((await readDatabase(page)).some(({ abandoned }) => abandoned)).toBe(false);
  });
});

test.describe('ناقصة في وضع ثانٍ', () => {
  test.use({
    storageState: savedState({ welcomed: true }, [USER_B, { ...UNFINISHED, mode: 'training', training }], analysesOf([USER_B])),
  });
  test('لا تُسأل عنها ولا تُلمس', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, '/result');
    await button(page, 'لعبة جديدة').click();
    await expect.poll(() => screenPath(page.url())).toBe('/play/free');
    expect((await readDatabase(page)).some(({ abandoned }) => abandoned)).toBe(false);
  });
});
