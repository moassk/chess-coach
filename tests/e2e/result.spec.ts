import type { Page } from '@playwright/test';
import type { Outcome } from '../../src/engine/game';
import { DRAWN, LOST, UNFINISHED, WON } from '../games';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen } from './inspect';
import { screenPath } from './urls';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const expectPath = (page: Page, path: string) =>
  expect.poll(() => screenPath(page.url())).toBe(path);

for (const [name, game, title, coach, strength, corner] of [
  ['فوز بالأبيض', WON, 'فزت بكش مات', 'أبو صالح', '900', 'a1'],
  ['خسارة بالأسود', LOST, 'خسرت بكش مات', 'نورة', '1300', 'h8'],
  ['تعادل', DRAWN, 'تعادل بالجمود', 'أبو صالح', '700', 'a1'],
] as const) {
  test.describe(name, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game]) });

    test('النتيجة والمدرب وقوته والموقف الأخير من جهة اللاعب، بدون تحليل', async ({ page }) => {
      await openScreen(page, '/result');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.getByText('، لعب حر')).toContainText(
        game === DRAWN ? '10 نقلات' : '39 نقلة',
      );
      await expect(page.locator('.result-coach')).toContainText(coach);
      await expect(page.locator('.result-coach')).toContainText(strength);

      const board = page.locator('.board');
      const frame = await board.boundingBox();
      const square = await page.locator(`[data-square="${corner}"]`).boundingBox();
      if (!frame || !square) throw new Error('الرقعة غير ظاهرة');
      expect(square.x).toBeCloseTo(frame.x, 0);
      expect(square.y + square.height).toBeCloseTo(frame.y + frame.height, 0);
      await expect(page.locator('.square--check')).toHaveCount(game === DRAWN ? 0 : 1);

      // لا جدول ولا نسب ولا درس، ولا أرقام مباراة المثال
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(page.getByText(/%|درسك|الدقة|الافتتاح/)).toHaveCount(0);
      await expect(button(page, 'حلّل المباراة')).toBeDisabled();
    });
  });
}

test.describe('الأزرار', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON]) });

  test('نسخ المباراة: PGN للمباراة الحقيقية', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      document.addEventListener('copy', () => {
        document.title = (document.activeElement as HTMLTextAreaElement).value;
      });
    });
    await openScreen(page, '/result');
    await button(page, 'نسخ المباراة').click();
    await expect(button(page, 'تم النسخ')).toBeVisible();
    const pgn = await page.title();
    expect(pgn).toContain('[White "أنت"]');
    expect(pgn).toContain('[Black "أبو صالح"]');
    expect(pgn).toContain('[Date "2026.12.01"]');
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn).toContain('39. Re8# 1-0');
  });

  test('لعبة جديدة: تبدأ بعكس اللون، والنتيجة تبقى بالرابط', async ({ page }) => {
    await setOpponent(page, { replies: ['e2e4'] });
    await openScreen(page, '/result');
    await button(page, 'لعبة جديدة').click();
    await expectPath(page, '/play/free');
    await expect(page.locator('.square-file').first()).toHaveText('h');
    await expect(page.getByText('دورك')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'فزت بكش مات' })).toBeVisible();
  });
});

const OUTCOMES: Outcome[] = [
  { winner: 'w', reason: 'checkmate' },
  { winner: 'b', reason: 'checkmate' },
  { winner: 'w', reason: 'resignation' },
  { winner: 'b', reason: 'resignation' },
  { winner: null, reason: 'stalemate' },
  { winner: null, reason: 'repetition' },
  { winner: null, reason: 'fifty-moves' },
  { winner: null, reason: 'insufficient-material' },
];

for (const outcome of OUTCOMES) {
  test.describe(`خروج، ${outcome.winner ?? 'تعادل'} ${outcome.reason}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [{ ...WON, outcome }]) });

    test('يرجع للرئيسية، والعنوان الطويل لا يسبب تمريرًا', async ({ page }, info) => {
      await openScreen(page, '/result');
      const exit = button(page, 'خروج');
      await expect(exit).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.page-end')).toBeInViewport({ ratio: 1 });
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
      const name = `result-${outcome.reason}-${outcome.winner ?? 'draw'}`;
      await page.screenshot({ path: `screenshots/${info.project.name}/${name}.png` });

      await exit.click();
      await expectPath(page, '/');
      await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
    });
  });
}

test.describe('بدون مباراة منتهية', () => {
  test.use({ storageState: savedState({ welcomed: true }, [UNFINISHED]) });

  test('/result يرجع للرئيسية', async ({ page }) => {
    await openScreen(page, '/result');
    await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
    await expectPath(page, '/');
  });
});
