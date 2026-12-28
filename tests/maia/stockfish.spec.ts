import { expect, type Page } from '@playwright/test';
import { sampleGame } from '../../src/data/sampleGame';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { loadStockfish } from '../engine/stockfish';
import { openScreen, watchErrors } from '../e2e/inspect';
import { DEV_SITE } from '../e2e/urls';
import { test } from './persistent';

const MOVES = sampleGame.moves.map(({ uci }) => uci);

/** من ملفات المصدر على خادم التطوير، بدون صفحة خاصة. يحلل كل المواقف بالترتيب. */
function analyzeInPage(page: Page, moves: readonly string[]) {
  return page.evaluate(async (all) => {
    const path = '/chess-coach/src/engine/stockfish/client.ts';
    const module = (await import(path)) as typeof import('../../src/engine/stockfish/client');
    const engine = new module.Stockfish();
    const started = performance.now();
    const { fromCache } = await engine.load();
    const loadMs = performance.now() - started;
    const lines = [];
    let slowest = 0;
    const first = performance.now();
    for (let ply = 0; ply <= all.length; ply += 1) {
      const before = performance.now();
      lines.push(await engine.analyze(all.slice(0, ply)));
      slowest = Math.max(slowest, performance.now() - before);
    }
    const totalMs = performance.now() - first;

    // stop مباشرة بعد الطلب. المحرك ينتبه للرسائل كل فترة، فقد يكمل موقفًا قصيرًا بدل أن يقطعه
    const search = engine.analyze(all.slice(0, 30));
    const asked = performance.now();
    engine.stop();
    const stopped = await search;
    const stopMs = performance.now() - asked;
    engine.close();
    return { fromCache, loadMs, lines, totalMs, slowest, stopped, stopMs };
  }, moves);
}

test('Stockfish في Worker: نفس جواب Node حرفيًا، وينزل مرة وحدة، ومخزنه مستقل', async ({
  openBrowser,
}, info) => {
  const page = await openBrowser();
  const errors = watchErrors(page);
  await openScreen(page, '/', DEV_SITE);
  // ملف لمحرك ثانٍ: مخزن كل محرك مستقل
  await page.evaluate(async () => {
    const maia = await caches.open('chess-coach-engines');
    await maia.put('/engine-cache/maia', new Response('Maia'));
  });
  const result = await analyzeInPage(page, MOVES);
  expect(result.fromCache).toBe(false);
  // إما أوقفه، أو أكمله وجوابه كامل. وفي الحالتين لا ينتظر Maia أكثر من نص ثانية
  if (result.stopped) expect(result.stopped).toEqual(result.lines[30]);
  expect(result.stopMs).toBeLessThan(500);
  expect(errors).toEqual([]);

  const engine = await loadStockfish();
  const expected: (PositionLines | null)[] = [];
  for (let ply = 0; ply <= MOVES.length; ply += 1) {
    expected.push(await engine.analyze(MOVES.slice(0, ply)));
  }
  expect(result.lines).toEqual(expected);

  const reopened = await openBrowser();
  const downloads: string[] = [];
  reopened.on('request', (request) => {
    // «?url» استيراد للرابط في خادم التطوير، لا للملف
    const url = request.url();
    if (/stockfish-19.*\.(wasm|js)/.test(url) && !/[?&]url\b/.test(url)) downloads.push(url);
  });
  await openScreen(reopened, '/', DEV_SITE);
  const again = await analyzeInPage(reopened, MOVES.slice(0, 2));
  expect(again.fromCache).toBe(true);
  expect(downloads).toEqual([]);
  const caches_ = await reopened.evaluate(async () => {
    const sizes: Record<string, number> = {};
    for (const name of await caches.keys()) {
      sizes[name] = (await (await caches.open(name)).keys()).length;
    }
    return sizes;
  });
  expect(caches_).toEqual({ 'chess-coach-engines': 1, 'chess-coach-stockfish': 2 });

  console.log(
    info.project.name,
    `${expected.length} موقف في ${Math.round(result.totalMs)} مللي ثانية،`,
    `والأبطأ ${Math.round(result.slowest)}، والتجهيز ${Math.round(result.loadMs)}`,
    `(من المحفوظ ${Math.round(again.loadMs)})، والإيقاف ${Math.round(result.stopMs)}`,
  );
});
