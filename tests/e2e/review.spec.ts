import type { Page } from '@playwright/test';
import { reviewGame } from '../../src/coach/gameReview';
import { describeMove, MOVE_LABELS } from '../../src/coach/moves';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, linesOf, LONG_BLACK, LONG_WHITE, LOST, TRADED, WON } from '../games';
import { readDatabase } from './database';
import { expect, savedState, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const reviewOf = (game: GameRecord) => reviewGame(game.moves, linesOf(game), game.playerColor);

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

for (const [name, game, corner] of [
  ['بالأبيض', WON, 'a1'],
  ['بالأسود', LOST, 'h8'],
] as const) {
  test.describe(`مباراة ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });

    test('اللحظات والنقلات والشرح والأسهم من تحليلها، والرقعة من جهتك', async ({ page }) => {
      const errors = watchErrors(page);
      const review = reviewOf(game);
      await openScreen(page, '/review');
      await expect(button(page, `أهم ${review.moments.length} لحظات`)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const frame = await page.locator('.board').boundingBox();
      const square = await page.locator(`[data-square="${corner}"]`).boundingBox();
      if (!frame || !square) throw new Error('الرقعة غير ظاهرة');
      expect(square.x).toBeCloseTo(frame.x, 0);
      expect(square.y + square.height).toBeCloseTo(frame.y + frame.height, 0);

      await openScreen(page, '/review?view=all&move=1');
      for (const [i, move] of review.mine.entries()) {
        if (i > 0) await button(page, 'التالي').click();
        await expect(page).toHaveURL(new RegExp(`move=${move.n}$`));
        await expect(page.getByRole('heading', { level: 2 })).toHaveText(MOVE_LABELS[move.label]);
        await expect(page.locator('.verdict p')).toHaveText(move.explanation?.text ?? '');
        await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
        await expect(page.locator('.square--focus')).toHaveCount(
          move.explanation?.focus.length ?? 0,
        );
        await expect(page.locator('.move-card').first()).toContainText(describeMove(move.san));
        await expect(page.locator('.move-card').last()).toContainText(describeMove(move.bestSan));
        await expect(page.locator('.arrow')).toHaveCount(move.uci === move.bestUci ? 1 : 2);
      }
      expect(errors).toEqual([]);
    });

    test('جرّبها بنفسك: الغلط يرجع، والصح يُقال، والمباراة لا تتغير', async ({ page }, info) => {
      // خطأ أفضل نقلته ليست ترقية، وليس لها بديل قريب
      const move = reviewOf(game).moments.find(
        ({ label, alsoGood, bestUci }) => label !== 'great' && !alsoGood && bestUci.length === 4,
      );
      if (!move) throw new Error('لا يوجد خطأ مناسب للاختبار');
      const saved = await openAndRead(page, `/review?view=all&move=${move.n}`);
      const place = await page.locator('.board').boundingBox();
      await button(page, 'جرّبها بنفسك').click();

      // الجواب مخفي: لا سهم ولا بطاقة ولا تصنيف
      await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenBefore);
      expect(await page.locator('.board').boundingBox()).toEqual(place);
      await expect(page.locator('.arrow, .move-card')).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText(describeMove(move.bestSan));
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/${info.project.name}/review-try-${name}.png` });

      // نقلته الأصلية هي الغلط
      await tapMove(page, move.uci);
      await expect(page.getByRole('heading', { name: 'فيه أفضل منها' })).toBeVisible();
      await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenBefore);
      await tapMove(page, move.bestUci);
      await expect(page.getByRole('heading', { name: 'صح عليك' })).toBeVisible();
      await page.waitForTimeout(900);
      await expect(page.locator('.board')).not.toHaveAttribute('data-fen', move.fenBefore);

      await button(page, 'ارجع للتحليل').click();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(MOVE_LABELS[move.label]);
      expect(await readDatabase(page)).toEqual(saved);
      expect(saved).toEqual([game]);
    });
  });
}

/** في كم سطر ظهرت الجملة، وهل انقص منها شيء. */
const textFit = (page: Page) =>
  page.locator('.verdict p').evaluate((p) => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
    return {
      lines: new Set(tops).size,
      cutX: p.scrollWidth > p.clientWidth,
      cutY: p.scrollHeight > p.clientHeight,
    };
  });

/** أطول جمل الشرح من مباراتين حقيقيتين: كل جملة في سطرين أو أقل، والرقعة ثابتة تحتها. */
for (const [name, game] of [
  ['الأبيض', LONG_WHITE],
  ['الأسود', LONG_BLACK],
] as const) {
  test.describe(`الجمل الطويلة، ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });

    test('لا تنقص ولا تحرك الرقعة', async ({ page }, info) => {
      const { mine } = reviewOf(game);
      const [longest] = mine.toSorted(
        (a, b) => (b.explanation?.text.length ?? 0) - (a.explanation?.text.length ?? 0),
      );
      expect(longest?.explanation?.text.length).toBeGreaterThanOrEqual(65);
      await openScreen(page, '/review?view=all&move=1');
      const place = await page.locator('.board').boundingBox();
      for (const [i, move] of mine.entries()) {
        if (i > 0) await button(page, 'التالي').click();
        await expect(page.locator('.verdict p')).toHaveText(move.explanation?.text ?? '');
        const size = await textFit(page);
        expect(size.lines, move.explanation?.text).toBeLessThanOrEqual(2);
        expect(size).toMatchObject({ cutX: false, cutY: false });
        expect(await page.locator('.board').boundingBox(), move.explanation?.text).toEqual(place);
        if (move !== longest) continue;
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await page.screenshot({
          path: `screenshots/${info.project.name}/review-long-${game.playerColor}.png`,
        });
      }
    });
  });
}

test.describe('تبادل عادي', () => {
  test.use({ storageState: savedState({ welcomed: true }, [TRADED], analysesOf([TRADED])) });

  test('«وتقدر ترد» في سطرين أو أقل، والرقعة لا تتحرك', async ({ page }, info) => {
    await openScreen(page, '/review?view=all&move=8');
    const place = await page.locator('.board').boundingBox();
    await button(page, 'التالي').click();
    await expect(page.locator('.verdict p')).toHaveText(
      'أقوى رد لخصمك: الوزير إلى d1، كش وياخذ وزيرك، وتقدر ترد.',
    );
    const { lines, ...cut } = await textFit(page);
    expect(lines).toBeLessThanOrEqual(2);
    expect(cut).toEqual({ cutX: false, cutY: false });
    expect(await page.locator('.board').boundingBox()).toEqual(place);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/review-trade.png` });
  });
});

async function openAndRead(page: Page, path: string) {
  await openScreen(page, path);
  return readDatabase(page);
}

test.describe('شرح الصورة المرجعية', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON], analysesOf([WON])) });

  test('النقلة 20 بنفس الجملة، محسوبة لا مكتوبة', async ({ page }) => {
    await openScreen(page, '/review?view=all&move=20');
    await expect(
      page.getByText('وزيره على b6. لو نقلت الحصان إلى d5، تهجم عليه ويضطر يهرب.'),
    ).toBeVisible();
    await expect(page.locator('.square--focus')).toHaveAttribute('data-square', 'b6');
  });

  test('التنقل واللحظة في الرابط، وتغيير العرض يلغي المحاولة', async ({ page }) => {
    await openScreen(page, '/review');
    await button(page, 'جرّبها بنفسك').click();
    await button(page, 'كل النقلات 39').click();
    await expect(button(page, 'جرّبها بنفسك')).toBeVisible();
    await expect(page).toHaveURL(/view=all/);
    await openScreen(page, '/review?view=all&move=1');
    await expect(button(page, 'السابق')).toBeDisabled();
    await button(page, 'التالي').click();
    await expect(page).toHaveURL(/move=2$/);
  });
});
