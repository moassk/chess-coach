import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { ROUTES } from '../../src/ui/routes';
import { analysesOf, WON } from '../games';
import { savedState } from './fixtures';
import { fontsReady, watchErrors } from './inspect';
import { screenPath, SITE } from './urls';

/** الشاشة كاملة: التحليل المحفوظ انقرأ وظهر، وكل خطوطها وصلت. */
async function fontsLoaded(page: Page) {
  await expect(page.locator('.analysis-status, .review-preparing')).toHaveCount(0);
  // الدقة في «مبارياتي» تصل بعد القائمة، وخطها معها
  if (screenPath(page.url()) === '/games') {
    await expect(page.locator('.games-accuracy')).toBeVisible();
  }
  await fontsReady(page);
}

/** الخادم هنا يقلّد GitHub Pages: ما عنده تحويل تلقائي للمسارات. */
test.use({ storageState: savedState({ welcomed: true }, [WON], analysesOf([WON])) });

test('كل شاشة منشورة تنفتح برابطها المباشر، وبعد التحديث', async ({ page }) => {
  const errors = watchErrors(page);
  const screens = new Map<string, string>();
  // أول دخول له اختباره، لأنه يظهر مرة وحدة
  const routes = ROUTES.filter((route) => route !== '/welcome');
  for (const route of routes) {
    const opened = await page.goto(`${SITE}${route}`);
    expect(opened?.status(), route).toBe(200);
    const title = await page.getByRole('heading', { level: 1 }).textContent();
    // الانتقال قبل اكتمال الخط يلغي تحميله، ويُحسب طلبًا فاشلًا
    await fontsLoaded(page);
    // «تدريب» عنوان الخانة والمباراة: تفرّقهما الرقعة
    if (route === '/play/training') await expect(page.locator('.board')).toBeVisible();
    const hasBoard = (await page.locator('.board').count()) > 0;
    if (route === '/train') expect(hasBoard).toBe(false);
    screens.set(`${title}${title === 'تدريب' && hasBoard ? '، رقعة' : ''}`, route);

    const reloaded = await page.reload();
    expect(reloaded?.status(), route).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title ?? '');
    expect(screenPath(page.url())).toBe(route);
    await fontsLoaded(page);
  }
  // شاشة مختلفة لكل مسار، يعني ما رجعت كلها للرئيسية
  expect(screens.size).toBe(routes.length);
  expect(errors).toEqual([]);
});

test('الشاشات التجريبية غير منشورة: روابطها ترجع للرئيسية', async ({ page }) => {
  const hidden = [
    '/dev',
    '/dev/result',
    '/dev/review',
    '/maia',
  ];
  for (const path of hidden) {
    const response = await page.goto(`${SITE}${path}`);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
    // الرابط نفسه يتصحح، فالتحديث بعدها سليم
    await expect.poll(() => screenPath(page.url())).toBe('/');
    await fontsLoaded(page);
  }
});

test('الحالة في الرابط تبقى بعد التحديث', async ({ page }) => {
  await page.goto(`${SITE}/review?view=all&move=22`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 2 })).toContainText('نقلة 22');
  await expect(page.getByRole('button', { name: 'كل النقلات 39' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('الرابط بدون شرطة، وبشرطة زايدة، والرابط الغلط', async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
  await fontsLoaded(page);
  await page.goto(`${SITE}/result/`);
  await expect(page.getByRole('heading', { name: 'فزت بكش مات' })).toBeVisible();
  await fontsLoaded(page);
  // «puzzles» ملف ومجلد معًا: بالشرطة يفتح المجلد، وهو الشاشة نفسها
  for (const [path, title] of [['/puzzles/', 'ألغاز'], ['/openings/', 'تعلّم الافتتاحيات']] as const) {
    expect((await page.goto(`${SITE}${path}`))?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await fontsLoaded(page);
  }
  const missing = await page.goto(`${SITE}/ما-له-وجود`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
});

test('«الكود والرخص» يفتح المستودع في صفحة جديدة', async ({ page }) => {
  await page.goto(`${SITE}/settings`);
  const link = page.getByRole('link', { name: 'الكود والرخص' });
  await expect(link).toHaveAttribute('href', 'https://github.com/moassk/chess-coach');
  await expect(link).toHaveAttribute('target', '_blank');
});
