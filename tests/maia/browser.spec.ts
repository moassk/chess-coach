import { expect, type Page } from '@playwright/test';
import type { MaiaResult } from '../../src/engine/maia/session';
import { openScreen, watchErrors } from '../e2e/inspect';
import { DEV_SITE } from '../e2e/urls';
import { compareWithReference, REFERENCE } from './compare';
import { test } from './persistent';

const CACHE = 'chess-coach-engines';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const myTurn = (page: Page) => expect(page.getByText('دورك')).toBeVisible({ timeout: 20_000 });

/** النموذج ومشغّله فقط. */
function watchEngineRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/\.onnx$|ort-wasm.*\.wasm$/.test(request.url())) requests.push(request.url());
  });
  return requests;
}

async function playMove(page: Page, from: string, to: string) {
  await myTurn(page);
  await page.locator(`[data-square="${from}"]`).click();
  await page.locator(`[data-square="${to}"]`).click();
  await button(page, 'العبها').click();
}

/** أول تشغيل، ونقلة ضد Maia الحقيقي. */
async function firstGame(page: Page) {
  await openScreen(page, '/');
  await page.getByRole('button', { name: /العب حر الآن/ }).click();
  await playMove(page, 'e2', 'e4');
}

test('يطابق الكود الأصلي داخل الـ Worker في المتصفح', async ({ openBrowser }, info) => {
  const page = await openBrowser();
  const positions = REFERENCE.slice(0, 40).map(({ fen, eloSelf, eloOppo }) => ({
    fen,
    eloSelf,
    eloOppo,
  }));
  // خادم التطوير يعطي ملفات المصدر نفسها، فنشغّل Maia مباشرة بدون صفحة خاصة
  await openScreen(page, '/', DEV_SITE);
  const results = await page.evaluate(async (inputs) => {
    const path = '/chess-coach/src/engine/maia/client.ts';
    const { Maia } = (await import(path)) as typeof import('../../src/engine/maia/client');
    const maia = new Maia();
    await maia.load(() => undefined);
    const all = [];
    for (const input of inputs) all.push(await maia.evaluate(input));
    maia.close();
    return all;
  }, positions);

  const differences = REFERENCE.slice(0, 40).map((expected, i) =>
    compareWithReference(expected, results[i] as MaiaResult),
  );
  const largest = Math.max(...differences.map(({ move }) => move));
  expect(differences.every(({ sameTopMove }) => sameTopMove)).toBe(true);
  expect(largest).toBeLessThan(0.005);
  console.log(info.project.name, `40 من 40، وأكبر فرق ${(largest * 100).toFixed(2)}%`);
});

test('ينزل مرة وحدة، ولا ينزل مرة ثانية بعد إغلاق المتصفح', async ({ openBrowser }) => {
  const page = await openBrowser();
  const errors = watchErrors(page);
  const downloads = watchEngineRequests(page);
  await firstGame(page);
  await myTurn(page);
  expect(downloads).toHaveLength(2);
  expect(errors).toEqual([]);

  const reopened = await openBrowser();
  const again = watchEngineRequests(reopened);
  await openScreen(reopened, '/play/free');
  await playMove(reopened, 'd2', 'd3');
  await myTurn(reopened);
  expect(again).toEqual([]);
});

test('ملف محفوظ خربان ينزل من جديد، والنسخ القديمة تنحذف', async ({ openBrowser }) => {
  const page = await openBrowser();
  await firstGame(page);
  await myTurn(page);
  await page.evaluate(async (name) => {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) await cache.put(request, new Response('خربان'));
    await cache.put('/engine-cache/old-version', new Response('قديم'));
  }, CACHE);

  const downloads = watchEngineRequests(page);
  await page.reload();
  await playMove(page, 'd2', 'd3');
  await myTurn(page);
  expect(downloads).toHaveLength(2);
  const saved = await page.evaluate(async (name) => {
    const keys = await (await caches.open(name)).keys();
    return keys.length;
  }, CACHE);
  expect(saved).toBe(2);
});

test('إذا انقطع التحميل تظهر رسالة، والمحاولة الثانية تكمل المباراة', async ({ openBrowser }) => {
  const page = await openBrowser();
  await page.route(/\.onnx$/, (route) => route.abort());
  await firstGame(page);
  await expect(page.getByText('خصمك ما قدر يلعب')).toBeVisible({ timeout: 15_000 });
  await page.unroute(/\.onnx$/);
  await button(page, 'حاول مرة ثانية').click();
  await myTurn(page);
});
