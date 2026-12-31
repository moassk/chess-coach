import type { Locator, Page } from '@playwright/test';
import { EMPTY_LOG } from '../../src/coach/trainer';
import { analysesOf, LONG_GAME, longGame, LOST, WON } from '../games';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, RESUME, startGame } from './inspect';
import { DEV_SITE } from './urls';

/** نوافذ الكمبيوتر المعتادة، ومنها القصيرة بعد أشرطة المتصفح. */
const WINDOWS = [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 1366, height: 650 },
  { width: 1536, height: 730 },
  { width: 1920, height: 950 },
  // نافذة المستخدم
  { width: 2560, height: 1310 },
];
/** عدد النقلات الكاملة (نقلة للأبيض ونقلة للأسود). */
const LENGTHS = [0, 5, 31, 63];

const list = (page: Page) => page.locator('.moves-scroll, .review-scroll');
const rows = (page: Page) => page.locator('.moves-table tbody tr');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** الصفحة لا تتمرر، والرقعة و«خروج» وأزرار الأسفل ظاهرة كاملة، ومعها ما يخص الشاشة. */
async function expectFits(page: Page, own = ['.play-name-text >> nth=0', '.player-row']) {
  const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(overflow, 'الصفحة أطول من النافذة').toBe(0);
  for (const part of ['.board', '.page-end', ...own]) {
    await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  }
  await expect(button(page, 'خروج')).toBeInViewport({ ratio: 1 });
}

/** الصف كامل داخل حدود القائمة نفسها، لا داخل النافذة فقط. */
async function expectInsideList(page: Page, row: Locator) {
  await expect(async () => {
    const [frame, box] = await Promise.all([list(page).boundingBox(), row.boundingBox()]);
    if (!frame || !box) throw new Error('القائمة غير ظاهرة');
    expect(box.y).toBeGreaterThanOrEqual(frame.y - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 1);
  }).toPass({ timeout: 2000 });
}

async function expectLastMoveShown(page: Page, moves: number) {
  await expect(rows(page)).toHaveCount(moves);
  if (moves > 0) await expectInsideList(page, rows(page).last());
}

for (const viewport of WINDOWS) {
  for (const count of LENGTHS) {
    const size = `${viewport.width}x${viewport.height}`;
    test.describe(`${size}، ${count} نقلة`, () => {
      test.use({
        viewport,
        storageState: savedState({ welcomed: true }, count > 0 ? [longGame(count)] : []),
      });

      test('الصفحة ثابتة، والقائمة تتمرر داخليًا وتلحق آخر نقلة', async ({ page }) => {
        // نقلتان بعد المحفوظ: اللاعب أبيض، والخصم يرد من المباراة نفسها
        const next = LONG_GAME.slice(count * 2, count * 2 + 4);
        await setOpponent(page, { replies: next.filter((_, i) => i % 2 === 1) });
        await openScreen(page, '/');
        if (count > 0) await page.getByRole('button', { name: RESUME.free }).click();
        else await startGame(page, 'free');
        await expect(page.getByText('دورك')).toBeVisible();
        await expectFits(page);
        await expectLastMoveShown(page, count);
        const board = await page.locator('.board').boundingBox();
        await page.screenshot({ path: `screenshots/windows/${size}-${count}.png` });
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);

        for (const [i, uci] of [next[0], next[2]].entries()) {
          if (!uci) throw new Error('المباراة الطويلة ناقصة');
          await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
          await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
          // أثناء التأكيد تكبر الأزرار تحت كلام المدرب، وآخر نقلة تبقى ظاهرة
          await expect(button(page, 'العبها')).toBeVisible();
          await expectFits(page);
          await expectLastMoveShown(page, count + i);
          await button(page, 'العبها').click();
          await expectLastMoveShown(page, count + i + 1);
          await expect(page.getByText('دورك')).toBeVisible();
          await expectFits(page);
          await expectLastMoveShown(page, count + i + 1);
          expect(await page.locator('.board').boundingBox()).toEqual(board);
        }

        // تحديث الصفحة يفتح المباراة المحفوظة من جديد
        await page.reload();
        await expectLastMoveShown(page, count + 2);
        await expectFits(page);

        const scrolls = await list(page).evaluate((box) => box.scrollHeight > box.clientHeight + 1);
        expect(scrolls).toBe(count >= 31);
        // أول نقلة يوصل لها بالتمرير، ولا تنقص من فوق
        await list(page).hover();
        await page.mouse.wheel(0, -10_000);
        await expectInsideList(page, rows(page).first());
        await expectFits(page);
      });
    });
  }

  test.describe(`${viewport.width}x${viewport.height}، بعد المباراة`, () => {
    // بالأسود له درس من سطرين، وبالأبيض أطول جدول
    for (const [name, game] of [
      ['بالأبيض', WON],
      ['بالأسود', LOST],
    ] as const) {
      test.describe(name, () => {
        test.use({
          viewport,
          storageState: savedState({ welcomed: true }, [game], analysesOf([game])),
        });
        test('النتيجة والتحليل: كل شيء ظاهر بدون تمرير', async ({ page }) => {
          const size = `${viewport.width}x${viewport.height}`;
          await openScreen(page, '/result');
          // يصل بعد الجدول بلحظة، والقياس معه
          await expect(page.locator('.result-drills')).toBeVisible();
          await expectFits(page, ['.result-table', '.result-header', '.result-drills']);
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          await page.screenshot({ path: `screenshots/windows/${size}-result-${name}.png` });
          await openScreen(page, '/review');
          await expect(page.locator('.talk')).toBeVisible();
          await expectFits(page, ['.talk', '.chart', '.moments']);
          // وقت السؤال صفّان من الأزرار
          await button(page, 'التالي').click();
          await expect(page.locator('.talk-answers')).toBeVisible();
          await expectFits(page, ['.talk', '.chart', '.moments']);
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          await page.screenshot({ path: `screenshots/windows/${size}-review-${name}.png` });
        });
      });
    }
  });

  test.describe(`${viewport.width}x${viewport.height}، شاشات الخطوات القادمة`, () => {
    test.use({ viewport });

    test.describe('التدريب', () => {
      const game = { ...longGame(63), mode: 'training' as const, training: EMPTY_LOG };
      test.use({ storageState: savedState({ welcomed: true }, [game]) });
      test('قائمة من 63 نقلة لا تمدّد الصفحة', async ({ page }) => {
        await openScreen(page, '/play/training');
        await expect(page.locator('.speech-text')).not.toBeEmpty();
        await expectFits(page);
        await expectLastMoveShown(page, 63);
        // سؤال الخروج مكان الأزرار نفسه
        await button(page, 'خروج').click();
        await expect(button(page, 'أنهيها')).toBeVisible();
        await expectFits(page);
      });
    });

    test('التحليل: الجدول لا يمدّد الصفحة، والنقلة الحالية ظاهرة فيه', async ({ page }) => {
      const current = page.locator('.review-table-move[aria-current]');
      for (const move of [1, 15, 20, 39]) {
        await openScreen(page, `/dev/review?view=all&move=${move}`, DEV_SITE);
        await expectFits(page, ['.verdict', '.moments']);
        await expectInsideList(page, current);
      }
      // والتنقل بالأزرار يلحقها أيضًا
      for (let i = 0; i < 8; i += 1) {
        await button(page, 'السابق').click();
        await expectInsideList(page, current);
      }
      await expectFits(page, ['.verdict', '.moments']);
    });
  });
}

test.describe('الخط يصل بعد فتح الشاشة بنص ثانية', () => {
  test.use({ storageState: savedState({ welcomed: true }, [longGame(63)]) });

  // الخط العربي أطول من الاحتياطي، فتطول الصفوف بعد ما تمررت القائمة أول مرة
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.woff2', async (route) => {
      await new Promise((done) => setTimeout(done, 500));
      await route.continue();
    });
  });

  test('آخر نقلة في اللعب تبقى ظاهرة', async ({ page }) => {
    await openScreen(page, '/play/free');
    await expectLastMoveShown(page, 63);
    await expectFits(page);
  });

  test('آخر نقلة في التحليل تبقى ظاهرة', async ({ page }) => {
    await openScreen(page, '/dev/review?view=all&move=39', DEV_SITE);
    await expectInsideList(page, page.locator('.review-table-move[aria-current]'));
  });
});
