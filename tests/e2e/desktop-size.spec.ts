import type { Page } from '@playwright/test';
import { analysesOf, WON } from '../games';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen } from './inspect';
import { SITE } from './urls';

/** scale: كم يكبر كل شيء عن الصورة. board: عرض رقعة اللعب، وفي الصورة 660. */
const WINDOWS = [
  { width: 1366, height: 650, scale: 1, board: 526 },
  { width: 1280, height: 800, scale: 1, board: 660 },
  { width: 1920, height: 950, scale: 950 / 800, board: 660 * (950 / 800) },
  { width: 2560, height: 1310, scale: 1000 / 660, board: 1000 },
  // طويلة وضيقة: العرض يوقفها قبل الارتفاع
  { width: 1240, height: 1400, scale: 1240 / 1188, board: 660 * (1240 / 1188) },
  // أكبر من كل الحدود
  { width: 3840, height: 2000, scale: 1000 / 660, board: 1000 },
];

/** full: رقعتها هي رقعة اللعب. النهاية رقعتها أصغر، وتكبر بالنسبة نفسها. button: أقصر زر تحتها. */
const SCREENS = [
  { name: 'اللعب', path: '/play/free', site: SITE, full: true, button: 52, text: '.play-name-text' },
  { name: 'التدريب', path: '/play/training', site: SITE, full: true, button: 52, text: '.speech-text' },
  { name: 'النهاية', path: '/result', site: SITE, full: false, button: 52, text: '.result-header h1' },
  { name: 'التحليل', path: '/review', site: SITE, full: true, button: 48, text: '.verdict h2' },
];
/** مقاس النص نفسه على 1280×800، كما في الصور. */
const TEXT_SIZE: Record<string, number> = { اللعب: 18, التدريب: 20, النهاية: 34, التحليل: 22 };

const box = async (page: Page, selector: string) => {
  const found = await page.locator(selector).first().boundingBox();
  if (!found) throw new Error(`${selector} غير ظاهر`);
  return found;
};

test.use({ storageState: savedState({ welcomed: true }, [WON], analysesOf([WON])) });

for (const { width, height, scale, board } of WINDOWS) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const screen of SCREENS) {
      test(`${screen.name}: الرقعة والنصوص والأزرار بالنسبة نفسها، والمحتوى في الوسط`, async ({ page }) => {
        await openScreen(page, screen.path, screen.site);
        await expect(page.locator(screen.text).first()).toBeVisible();
        if (screen.full) expect((await box(page, '.board')).width).toBeCloseTo(board, 0);

        const size = await page
          .locator(screen.text)
          .first()
          .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
        expect(size).toBeCloseTo((TEXT_SIZE[screen.name] ?? 0) * scale, 1);
        const buttons = page.locator('.page-end .button:visible');
        if (await buttons.count()) {
          expect((await box(page, '.page-end .button:visible')).height).toBeGreaterThanOrEqual(screen.button * scale - 0.5);
        }

        const content = await box(page, '.fit-body, .page.result');
        expect(content.x + content.width / 2).toBeCloseTo(width / 2, 0);
        // إلى ارتفاع 800 المحتوى في مكانه من الصورة، وبعده في وسط النافذة
        if (height > 800) expect(content.y + content.height / 2).toBeCloseTo(height / 2, 0);
        const overflow = await page.evaluate(() => ({
          x: document.documentElement.scrollWidth - innerWidth,
          y: document.documentElement.scrollHeight - innerHeight,
        }));
        expect(overflow).toEqual({ x: 0, y: 0 });
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await page.screenshot({ path: `screenshots/size/${width}x${height}-${screen.name}.png` });
      });
    }
  });
}

test.describe('الشاشات الأخرى', () => {
  test.use({ viewport: { width: 2560, height: 1310 } });
  test('الرئيسية والإعدادات والمدربين كما هي', async ({ page }) => {
    for (const path of ['/', '/settings', '/coaches']) {
      await openScreen(page, path);
      expect((await box(page, 'main')).width).toBe(480);
      expect((await box(page, 'button')).height).toBeLessThanOrEqual(72);
    }
  });
});

test.describe('السحب على الرقعة الكبيرة', () => {
  test.use({
    viewport: { width: 2560, height: 1310 },
    storageState: savedState({ welcomed: true }),
  });
  test('القطعة تتبع الماوس وتنزل في مربعها', async ({ page }) => {
    await setOpponent(page, { replies: ['e7e5'] });
    await openScreen(page, '/play/free');
    const [from, to] = [await box(page, '[data-square="e2"]'), await box(page, '[data-square="e4"]')];
    const center = ({ x, y, width: size }: typeof from) => [x + size / 2, y + size / 2] as const;
    await page.mouse.move(...center(from));
    await page.mouse.down();
    await page.mouse.move(...center(to), { steps: 5 });
    const piece = await box(page, '[data-square="e2"] .piece');
    expect(piece.y + piece.height / 2).toBeCloseTo(center(to)[1], 0);
    await page.mouse.up();
    await page.getByRole('button', { name: 'العبها' }).click();
    await expect(page.locator('.moves-table')).toContainText('e4');
  });
});
