import type { Page } from '@playwright/test';
import { analysesOf, longGame, WON } from '../games';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen } from './inspect';
import { openCase, SCREENS as ALL_SCREENS, stateOf } from './screens';
import { SITE } from './urls';

const SCREENS_WITH_BOARD = [
  '01-training',
  '02-what-to-do',
  '03-quiet-training',
  '03-rated',
  '04-won',
  '04-rated',
  '05-talk-start',
  '05-talk-ask',
  '05-talk-explain',
  '05-talk-show',
  '05-talk-trial',
  '05-talk-end',
  '07-placement',
  '07-game',
  '07-review',
];

/** scale: كم يكبر كل شيء عن الصورة. board: عرض رقعة اللعب، وفي الصورة 692، وأقصاها 1200. */
const WINDOWS = [
  { width: 1366, height: 650, scale: 1, board: 542 },
  { width: 1280, height: 800, scale: 1, board: 692 },
  { width: 1920, height: 950, scale: 950 / 800, board: 692 * (950 / 800) },
  // نافذة المستخدم
  { width: 2560, height: 1310, scale: 1310 / 800, board: 692 * (1310 / 800) },
  // طويلة وضيقة: العرض يوقفها قبل الارتفاع
  { width: 1240, height: 1400, scale: 1, board: 692 },
  { width: 1040, height: 900, scale: 1, board: 500 },
  // أكبر من كل الحدود
  { width: 3840, height: 2000, scale: 1200 / 692, board: 1200 },
];

/**
 * board: كم تنقص رقعتها عن رقعة اللعب. في التحليل شريط التقييم 18 و12 بينهما، والنهاية لها رقعة أصغر.
 * button: أقصر زر تحتها.
 */
const SCREENS = [
  { name: 'اللعب', path: '/play/free', site: SITE, less: 0, button: 52, text: '.play-name-text' },
  { name: 'التدريب', path: '/play/training', site: SITE, less: 0, button: 52, text: '.speech-text' },
  { name: 'النهاية', path: '/result', site: SITE, less: null, button: 52, text: '.result-header h1' },
  { name: 'التحليل', path: '/review', site: SITE, less: 30, button: 48, text: '.verdict h2' },
];
/** مقاس النص نفسه على 1280×800، كما في الصور. */
const TEXT_SIZE: Record<string, number> = { اللعب: 18, التدريب: 18, النهاية: 34, التحليل: 22 };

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
        if (screen.less !== null) {
          expect((await box(page, '.board')).width).toBeCloseTo(board - screen.less * scale, 0);
        }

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

/** كل شاشة فيها رقعة على الكمبيوتر: الرقعة يمين، وكل ما عداها يسارها. */
const WITH_BOARD = SCREENS_WITH_BOARD.map((name) => {
  const found = ALL_SCREENS.find((screen) => screen.name === name);
  if (!found) throw new Error(name);
  return found;
});
for (const screen of WITH_BOARD) {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1366, height: 650 },
  ]) {
    test.describe(`الرقعة يمين: ${screen.name} على ${viewport.width}×${viewport.height}`, () => {
      test.use({ viewport, storageState: stateOf(screen) });
      test('واللوحة يسارها، بلا تمرير', async ({ page }) => {
        await openCase(page, screen);
        // سطر التمارين يصل بعد الجدول بلحظة، والقياس معه
        if (/^04/.test(screen.name)) await expect(page.locator('.result-drills')).toBeVisible();
        const wrong = await page.evaluate(() => {
          const board = document.querySelector('.board')?.getBoundingClientRect();
          if (!board) return ['لا توجد رقعة'];
          return [...document.querySelectorAll('.fit-body > *, .page.result > *')]
            .filter((part) => !part.matches('.board, .result-board, .fit-body > header'))
            .map((part) => ({ part, box: part.getBoundingClientRect() }))
            // في النهاية الدرس والتمارين والأزرار تحت الرقعة نفسها
            .filter(({ part, box }) => box.width > 0 && !part.matches('.result-lesson, .result-drills, .result-actions, .save-warning'))
            .filter(({ box }) => box.right > board.left + 1)
            .map(({ part }) => part.className);
        });
        expect(wrong).toEqual([]);
        const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        expect(over).toBeLessThanOrEqual(0);
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      });
    });
  }
}

test.describe('الشاشات الأخرى', () => {
  test.use({ viewport: { width: 2560, height: 1310 } });
  test('الرئيسية وخاناتها والإعدادات والمدربين كما هي', async ({ page }) => {
    for (const path of ['/', '/train', '/puzzles', '/rated', '/openings', '/settings', '/coaches']) {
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

for (const [name, playerColor, heads] of [
  ['بالأبيض', 'w', ['أنت', 'أبو صالح']],
  ['بالأسود', 'b', ['أبو صالح', 'أنت']],
] as const) {
  test.describe(`جدول النقلات من اليمين، ${name}`, () => {
    const live = { ...longGame(20), playerColor, id: 'live' };
    const done = { ...WON, playerColor, id: 'done' };
    test.use({
      viewport: { width: 1280, height: 800 },
      storageState: savedState({ welcomed: true }, [done, live], analysesOf([done])),
    });
    test('الأبيض في العمود الأيمن، والاسم فوق كل عمود، وكتابة النقلة من اليسار', async ({ page }) => {
      for (const [path, table, first] of [
        ['/play/free', '.moves-table', 'd4'],
        ['/review?view=all&at=1', '.review-table', 'e4'],
      ] as const) {
        await openScreen(page, path);
        await expect(page.locator(`${table} th`)).toHaveText(['', ...heads]);
        const row = page.locator(`${table} tbody tr`).first();
        await expect(row.locator('bdi').first()).toHaveText(first);
        const [number, white, black] = await Promise.all([0, 1, 2].map((i) => row.locator('td').nth(i).boundingBox()));
        if (!number || !white || !black) throw new Error('الصف غير ظاهر');
        expect(number.x).toBeGreaterThan(white.x);
        expect(white.x).toBeGreaterThan(black.x);
        for (const san of await page.locator(`${table} bdi`).all()) {
          expect(await san.evaluate((node) => getComputedStyle(node).direction)).toBe('ltr');
        }
        // الرأس فوق عموده، ويبقى ظاهرًا والقائمة تتمرر
        const head = await page.locator(`${table} th`).nth(1).boundingBox();
        expect(head?.x).toBeCloseTo(white.x, 0);
        await expect(page.locator(`${table} th`).nth(1)).toBeInViewport({ ratio: 1 });
      }
    });
  });
}
