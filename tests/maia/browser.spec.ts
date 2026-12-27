import { expect, type Page } from '@playwright/test';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../e2e/inspect';
import { test } from './persistent';

const CACHE = 'chess-coach-engines';

async function measure(page: Page, button: string): Promise<Record<string, string>> {
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('status')).toContainText('انتهى القياس', { timeout: 45_000 });
  const rows = await page
    .locator('.lab-rows > div')
    .evaluateAll((all) =>
      all.map((row) => [
        row.querySelector('dt')?.textContent ?? '',
        row.querySelector('dd')?.textContent ?? '',
      ]),
    );
  return Object.fromEntries(rows) as Record<string, string>;
}

/** النموذج ومشغّله فقط. */
function watchEngineRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/\.(onnx|wasm)$/.test(request.url())) requests.push(request.url());
  });
  return requests;
}

test('يطابق الكود الأصلي داخل المتصفح، ولا ينزل مرة ثانية بعد إغلاقه', async ({
  openBrowser,
}, info) => {
  const page = await openBrowser();
  const errors = watchErrors(page);
  const downloads = watchEngineRequests(page);
  await openScreen(page, '/maia');
  const first = await measure(page, 'ابدأ القياس');
  expect(first['نفس أعلى نقلة في الأصل']).toBe('40 من 40');
  expect(parseFloat(first['أكبر فرق عن الأصل'] ?? '100')).toBeLessThan(0.5);
  expect(first).toHaveProperty('تحميل الملفات');
  expect(first['محفوظ على الجهاز']).toBe('نعم');
  expect(downloads).toHaveLength(2);
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  await page.screenshot({ path: `screenshots/maia-${info.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);

  const reopened = await openBrowser();
  const again = watchEngineRequests(reopened);
  await openScreen(reopened, '/maia');
  const second = await measure(reopened, 'ابدأ القياس');
  expect(second).toHaveProperty('قراءة الملفات المحفوظة');
  expect(second['نفس أعلى نقلة في الأصل']).toBe('40 من 40');
  expect(again).toEqual([]);
  console.log(info.project.name, JSON.stringify({ first, second }));
});

test('ملف محفوظ خربان ينزل من جديد، والنسخ القديمة تنحذف', async ({ openBrowser }) => {
  const page = await openBrowser();
  await openScreen(page, '/maia');
  await measure(page, 'ابدأ القياس');
  await page.evaluate(async (name) => {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) await cache.put(request, new Response('خربان'));
    await cache.put('/engine-cache/old-version', new Response('قديم'));
  }, CACHE);

  const result = await measure(page, 'قِس مرة ثانية');
  expect(result).toHaveProperty('تحميل الملفات');
  expect(result['نفس أعلى نقلة في الأصل']).toBe('40 من 40');
  const saved = await page.evaluate(async (name) => {
    const keys = await (await caches.open(name)).keys();
    return keys.length;
  }, CACHE);
  expect(saved).toBe(2);
});

test('إذا انقطع التحميل تظهر رسالة، والمحاولة الثانية تنجح', async ({ openBrowser }) => {
  const page = await openBrowser();
  await openScreen(page, '/maia');
  await page.route(/\.onnx$/, (route) => route.abort());
  await page.getByRole('button', { name: 'ابدأ القياس' }).click();
  await expect(page.getByRole('status')).toContainText('ما اشتغل المحرك');
  await page.unroute(/\.onnx$/);
  const result = await measure(page, 'قِس مرة ثانية');
  expect(result['نفس أعلى نقلة في الأصل']).toBe('40 من 40');
});
