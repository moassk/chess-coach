import type { Page } from '@playwright/test';
import type { GameRecord, PlayMode } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { ANALYSIS_ENGINE } from '../../src/engine/stockfish/lines';
import { analysesOf, UNFINISHED, USER_A, USER_B, voided } from '../games';
import { trainingGame } from '../training';
import { readDatabase, readStore } from './database';
import { analyzedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, watchErrors } from './inspect';

/** استسلام قبل نقلتك الرابعة: «ملغاة»، ولا تُحسب في شيء. */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const CHOICES = {
  settings: { coachStops: 4, coachStyle: 'chatty' as const, confirmMove: false, coordinates: true },
  welcomed: true,
};
const COLORS = [
  ['بالأبيض', 'w'],
  ['بالأسود', 'b'],
] as const;

/** مباراة ناقصة لعبت فيها أنت هذا العدد، والدور لك. */
function openGame(mode: PlayMode, playerColor: 'w' | 'b', own: number): GameRecord {
  const moves = UNFINISHED.moves.slice(0, playerColor === 'w' ? own * 2 : own * 2 + 1);
  if (mode === 'training') return trainingGame(moves, { playerColor });
  return { ...UNFINISHED, mode, playerColor, moves };
}

for (const [name, playerColor] of COLORS) {
  for (const mode of ['free', 'training', 'rated'] as const) {
    for (const own of [3, 4]) {
      test.describe(`${mode} ${name}، ${own} نقلات`, () => {
        const game = openGame(mode, playerColor, own);
        test.use({ storageState: savedState(CHOICES, [game]) });
        test(own < 4 ? 'الزر يقول إنها تُلغى، ثم لا نتيجة ولا تحليل' : 'تُحسب كالعادة', async ({ page }, info) => {
          const errors = watchErrors(page);
          await setOpponent(page, {});
          await openScreen(page, `/play/${mode}`);
          await expect(page.locator('.board')).toBeVisible();
          const place = await page.locator('.board').boundingBox();
          const isVoid = own < 4;
          if (mode === 'training') {
            await button(page, 'خروج').click();
            await expect(button(page, 'أنهيها')).toHaveCount(isVoid ? 0 : 1);
            expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
            await button(page, isVoid ? 'تُلغى ولا تُحسب' : 'أنهيها').click();
          } else {
            await button(page, 'استسلام').click();
            await expect(button(page, 'متأكد؟')).toHaveCount(isVoid ? 0 : 1);
            expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
            await page.screenshot({ path: `screenshots/${info.project.name}/resign-${mode}-${own}.png` });
            await page.waitForTimeout(450);
            await button(page, isVoid ? 'تُلغى ولا تُحسب؟' : 'متأكد؟').click();
          }
          expect(await page.locator('.board').boundingBox()).toEqual(place);
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          await expect.poll(async () => (await readDatabase(page))[0]?.outcome?.reason).toBe('resignation');
          if (!isVoid) {
            await expect(button(page, 'شوف النتيجة')).toBeVisible();
            await expect(page.getByText('خسرت بالاستسلام')).toBeVisible();
            return;
          }
          const slot = page.locator('.play-slot');
          await expect(slot).toContainText('ملغاة');
          await expect(slot).toContainText('استسلمت قبل نقلتك الرابعة، فما تنحسب.');
          await expect(button(page, 'شوف النتيجة')).toHaveCount(0);
          await expect(page.locator('main')).not.toContainText('نراجعها في التحليل');
          await page.screenshot({ path: `screenshots/${info.project.name}/voided-${mode}.png` });
          const asked = (await analyzedPositions(page)).length;
          await page.waitForTimeout(400);
          expect((await analyzedPositions(page)).length).toBe(asked);
          expect(await readStore(page, 'analyses')).toEqual([]);
          // جديدة في الوضع نفسه، والملغاة في السجل بنتيجتها، بلا حقل جديد
          await button(page, 'لعبة جديدة').click();
          await expect(slot.getByText('ملغاة')).toHaveCount(0);
          const [saved] = await readDatabase(page);
          expect(Object.keys(saved ?? {}).filter((key) => !(key in game)).sort()).toEqual(['times']);
          expect(saved).toMatchObject({ id: game.id, moves: game.moves, mode });
          expect(errors).toEqual([]);
        });
      });
    }
  }
}

for (const mode of ['free', 'training'] as const) {
  test.describe(`ناقصة أقدم في الوضع نفسه، ${mode}`, () => {
    // رجعت من نسخة احتياطية مثلًا
    const older = { ...openGame(mode, 'w', 6), id: 'older', startedAt: '2026-11-01T09:00:00.000Z' };
    const game = openGame(mode, 'w', 2);
    test.use({ storageState: savedState(CHOICES, [older, game]) });
    test('«لعبة جديدة» بعد الإلغاء ترجع لها، ولا تنهيها بلا سؤال', async ({ page }) => {
      await setOpponent(page, {});
      await openScreen(page, `/play/${mode}`);
      await button(page, mode === 'training' ? 'خروج' : 'استسلام').click();
      await page.waitForTimeout(450);
      await button(page, /^تُلغى ولا تُحسب/).click();
      await button(page, 'لعبة جديدة').click();
      await expect(page.locator('.board')).toHaveAttribute('data-fen', new Game(older.moves).position.fen);
      expect((await readDatabase(page)).find(({ id }) => id === 'older')).toEqual(older);
    });
  });
}

for (const [name, playerColor] of COLORS) {
  test.describe(`مباريات ملغاة قديمة ${name}`, () => {
    const counted = { ...(playerColor === 'w' ? USER_B : USER_A), id: 'counted', startedAt: '2026-12-10T10:00:00.000Z' };
    const lines = (playerColor === 'w' ? analysesOf([USER_B]) : analysesOf([USER_A]))[0]?.lines ?? [];
    const modes: PlayMode[] = ['rated', 'free', 'training'];
    const old = modes.map((mode, i): GameRecord => {
      // 15 جوابًا غلط في التدريب: لو حُسبت لقالت «ضعيف»
      const questions = Array.from({ length: 15 }, (_, n) => ({ n, right: false, wrongTaps: 2 }));
      return voided(20 + i, { playerColor, mode, ...(mode === 'training' ? { training: { stops: [], questions } } : {}) });
    });
    // حُللت قبل هذه القاعدة، وفيها مهارات وغلطات محفوظة
    const analyses = old.map(({ id, moves }) => ({
      id,
      engine: ANALYSIS_ENGINE,
      lines: lines.slice(0, moves.length + 1),
      accuracy: 12,
      skills: { protect: 9, threats: 9, plan: { good: 0, total: 16 } },
    }));
    test.use({
      storageState: savedState(CHOICES, [counted, ...old], [...analyses, ...analysesOf([counted].map((g) => ({ ...g })))]),
    });

    test('في «مبارياتي» باسمها، ولا نقاط ولا مهارات ولا تمارين ولا نتيجة', async ({ page }, info) => {
      const errors = watchErrors(page);
      await setOpponent(page, {});
      await openScreen(page, '/');
      await expect(page.locator('.home-points')).toHaveText('700؟');
      await expect(page.getByText('باقي 10 مباريات ويثبت رقمك')).toBeVisible();
      await expect(page.locator('.skill-bar')).toHaveCount(0);

      await openScreen(page, '/games');
      const rows = page.locator('.games-row');
      await expect(rows).toHaveCount(4);
      await expect(rows.filter({ hasText: 'ملغاة' })).toHaveCount(3);
      await expect(page.locator('button.games-row')).toHaveCount(1);
      await expect(page.locator('.games-accuracy')).toHaveCount(1);
      await expect(page.locator('.tally')).toContainText('العب كم مباراة وأقول لك.');
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/${info.project.name}/games-voided-${playerColor}.png` });

      // رابطها المباشر يفتح آخر مباراة محسوبة
      await openScreen(page, `/result?game=${old[0]?.id}`);
      await expect(page.locator('.result-title')).toContainText(`${Math.ceil(counted.moves.length / 2)} نقلة`);
      await openScreen(page, '/puzzles?tab=mistakes');
      await expect(page.locator('.drill-offer')).toContainText(/جاهزة?/);
      await expect(page.locator('.drill-offer')).not.toContainText('ما تحللت');
      expect(await analyzedPositions(page)).toEqual([]);
      await reloadScreen(page);
      expect((await readDatabase(page)).filter(({ id }) => id !== counted.id)).toEqual(old);
      expect(errors).toEqual([]);
    });
  });

  test.describe(`كل ما لعبته ملغى ${name}`, () => {
    test.use({ storageState: savedState(CHOICES, [voided(3, { playerColor, mode: 'rated' })]) });
    test('شاشة النتيجة ترجع للرئيسية', async ({ page }) => {
      await openScreen(page, '/result');
      await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
    });
  });
}
