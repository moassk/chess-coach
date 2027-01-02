import type { Page } from '@playwright/test';
import type { Outcome } from '../../src/engine/game';
import { reviewGame } from '../../src/coach/gameReview';
import { LABEL_ORDER, MOVE_LABELS } from '../../src/coach/moves';
import { PHASE_ORDER, PHASES } from '../../src/coach/summary';
import { playerRating } from '../../src/data/playerRating';
import { analysesOf, DRAWN, linesOf, LOST, UNFINISHED, WON } from '../games';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen } from './inspect';
import { screenPath } from './urls';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const expectPath = (page: Page, path: string) =>
  expect.poll(() => screenPath(page.url())).toBe(path);

const rows = (page: Page) =>
  page.locator('.result-row').evaluateAll((all) =>
    all.map((row) => [...row.querySelectorAll('[role]')].map((cell) => cell.textContent)),
  );

for (const [name, game, title, count, coach, corner] of [
  ['فوز بالأبيض', WON, 'فزت بكش مات', '39 نقلة، تدريب هادي', 'أبو صالح', 'a1'],
  ['خسارة بالأسود', LOST, 'خسرت بكش مات', '39 نقلة، تدريب هادي', 'نورة', 'h8'],
  ['تعادل', DRAWN, 'تعادل بالجمود', '10 نقلات، تدريب هادي', 'أبو صالح', 'a1'],
] as const) {
  test.describe(name, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });

    test('النتيجة، والجدول من تحليل هذه المباراة، وعمودك للونك', async ({ page, viewport }) => {
      await openScreen(page, '/result');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.getByText(count)).toBeVisible();

      // نفس حساب التطبيق على نفس التحليل، والعمود الأول للاعب
      const review = reviewGame(game.moves, linesOf(game), game.playerColor, game.strength);
      const mine = review.summary[game.playerColor];
      const theirs = review.summary[game.playerColor === 'w' ? 'b' : 'w'];
      const shown = await rows(page);
      const percent = (value: number | null) => (value === null ? '-' : `${value}%`);
      // قوة الخصم جنب اسمه
      expect(shown[0]?.slice(1)).toEqual([
        expect.stringMatching(/أنت$/),
        expect.stringMatching(`${coach} ${game.strength}$`),
      ]);
      expect(shown[1]).toEqual(['الدقة', percent(mine.accuracy), percent(theirs.accuracy)]);
      const level = (value: number | null) => String(value ?? '-');
      expect(shown[2]).toEqual([
        'مستوى الأداء',
        level(mine.performance),
        level(theirs.performance),
      ]);
      await expect(page.getByText('تقدير من مباراة وحدة، وما يغيّر نقاطك')).toBeVisible();
      expect(shown.slice(3, 10)).toEqual(
        LABEL_ORDER.map((label) => [
          MOVE_LABELS[label],
          String(mine.counts[label]),
          String(theirs.counts[label]),
        ]),
      );
      expect(shown.slice(10)).toEqual(
        PHASE_ORDER.map((phase) => [
          PHASES[phase].name,
          percent(mine.phases[phase]),
          percent(theirs.phases[phase]),
        ]),
      );
      if (review.lesson) await expect(page.locator('.result-lesson')).toContainText(review.lesson);
      else await expect(page.locator('.result-lesson')).toHaveCount(0);
      await expect(button(page, 'حلّل المباراة')).toHaveClass(/button--primary/);

      // الموقف الأخير على الكمبيوتر، من جهة اللاعب
      const board = page.locator('.board');
      await expect(board).toBeVisible({ visible: (viewport?.width ?? 0) >= 1000 });
      const frame = await board.boundingBox();
      const square = await page.locator(`[data-square="${corner}"]`).boundingBox();
      if (!frame || !square) return;
      expect(square.x).toBeCloseTo(frame.x, 0);
      expect(square.y + square.height).toBeCloseTo(frame.y + frame.height, 0);
      await expect(page.locator('.square--check')).toHaveCount(game === DRAWN ? 0 : 1);
    });
  });
}

test.describe('الأزرار', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON], analysesOf([WON])) });

  test('حلّل المباراة يفتح تحليلها، و«خروج» يرجع للرئيسية', async ({ page }) => {
    await openScreen(page, '/result');
    await button(page, 'حلّل المباراة').click();
    await expectPath(page, '/review');
    await expect(page.getByRole('button', { name: 'كل النقلات 39' })).toBeVisible();
    await button(page, 'خروج').click();
    await expectPath(page, '/');
  });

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
    // ما كان له رقم وقتها: قوة الخصم وحدها
    expect(pgn).toContain('[BlackElo "900"]');
    expect(pgn).not.toContain('WhiteElo');
  });

  test.describe('نسخ مصنفة بالأسود', () => {
    const first = { ...LOST, id: 'first', mode: 'rated' as const, startedAt: '2026-12-01T08:00:00.000Z' };
    const second = { ...LOST, id: 'second', mode: 'rated' as const, startedAt: '2026-12-01T09:00:00.000Z' };
    test.use({ storageState: savedState({ welcomed: true }, [first, second], analysesOf([second])) });
    test('نقاطي وقتها، لا نقاطي الآن', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: undefined });
        document.addEventListener('copy', () => {
          document.title = (document.activeElement as HTMLTextAreaElement).value;
        });
      });
      const { steps } = playerRating([first, second], []);
      await openScreen(page, '/result?game=second');
      await button(page, 'نسخ المباراة').click();
      await expect(button(page, 'تم النسخ')).toBeVisible();
      const pgn = await page.title();
      expect(pgn).toContain(`[WhiteElo "${LOST.strength}"]`);
      expect(pgn).toContain(`[BlackElo "${steps.get('second')?.before}"]`);
    });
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
    test.use({ storageState: savedState({ welcomed: true }, [{ ...WON, outcome }], analysesOf([WON])) });

    test('يرجع للرئيسية، والعنوان الطويل لا يسبب تمريرًا', async ({ page }, info) => {
      await openScreen(page, '/result');
      const exit = button(page, 'خروج');
      await expect(exit).toBeInViewport({ ratio: 1 });
      // يصل بعد الجدول بلحظة، والقياس معه
      await expect(page.locator('.result-drills')).toBeVisible();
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
