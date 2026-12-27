import { expect, type Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { setOpponent } from '../e2e/fixtures';
import { openScreen } from '../e2e/inspect';
import { killBrowser } from './freeze';
import { test } from './persistent';

const GAMES = 50;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');

async function tapMove(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
}

const readGames = (page: Page) =>
  page.evaluate(async () => {
    const connection = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('chess-coach');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const games = await new Promise<unknown[]>((resolve, reject) => {
      const request = connection.transaction('games').objectStore('games').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    connection.close();
    return games as GameRecord[];
  });

/** أول تشغيل: يتجاوز أول دخول، ويلغي التأكيد. */
async function firstRun(page: Page) {
  await openScreen(page, '/');
  await page.getByRole('button', { name: /العب حر الآن/ }).click();
  await button(page, 'خروج').click();
  await button(page, 'الإعدادات').click();
  await page.getByRole('switch', { name: 'أكّد النقلة قبل اللعب' }).click();
  await button(page, 'رجوع').click();
  await page.getByRole('button', { name: /^لعب حر/ }).click();
}

test('50 مباراة ومباراة ناقصة، ثم إغلاق المتصفح وفتحه: ترجع كلها', async ({ openBrowser }, info) => {
  test.setTimeout(110_000);
  const page = await openBrowser();
  // بالأبيض يبدأ اللاعب، وبالأسود يبدأ الخصم: كل المباريات تنتهي بالاستسلام
  await setOpponent(page, { replies: Array.from({ length: GAMES + 2 }, () => 'e2e4') });
  await firstRun(page);
  for (let number = 0; number < GAMES; number += 1) {
    const white = number % 2 === 0;
    if (white) await tapMove(page, 'd2d4');
    else await expect(square(page, 'e4')).toHaveAttribute('aria-label', 'e4، بيدق أبيض');
    await button(page, 'استسلام').click();
    await page.waitForTimeout(410);
    await button(page, 'متأكد؟').click();
    await button(page, 'لعبة جديدة').click();
  }
  await tapMove(page, 'g1f3');
  await expect.poll(async () => (await readGames(page)).length).toBe(GAMES + 1);
  const before = await readGames(page);
  const fen = await fenOf(page);

  const reopened = await openBrowser();
  await setOpponent(reopened, {});
  await openScreen(reopened, '/');
  expect(await readGames(reopened)).toEqual(before);
  expect(new Set(before.map(({ id }) => id)).size).toBe(GAMES + 1);
  expect(before.filter(({ outcome }) => outcome?.reason === 'resignation')).toHaveLength(GAMES);
  // اللون يتبدل كل مباراة
  const colors = [...before]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map(({ playerColor }) => playerColor);
  expect(colors).toEqual(before.map((_, i) => (i % 2 === 0 ? 'w' : 'b')));

  await reopened.getByRole('button', { name: /^كمّل مباراتك/ }).click();
  expect(await fenOf(reopened)).toBe(fen);
  console.log(info.project.name, `${GAMES} مباراة وناقصة، حجمها ${JSON.stringify(before).length} حرف`);
});

test('قتل المتصفح فجأة بعد رد الخصم: ترجع لنفس الموقف', async ({ openBrowser }) => {
  const page = await openBrowser();
  await setOpponent(page, { replies: ['e7e5', 'b8c6'] });
  await firstRun(page);
  for (const uci of ['e2e4', 'g1f3']) {
    await tapMove(page, uci);
    await expect(page.getByText('دورك')).toBeVisible();
  }
  const fen = await fenOf(page);
  killBrowser();

  const reopened = await openBrowser();
  await setOpponent(reopened, {});
  await openScreen(reopened, '/');
  await reopened.getByRole('button', { name: /^كمّل مباراتك/ }).click();
  expect(await fenOf(reopened)).toBe(fen);
  await expect(reopened.getByText('دورك')).toBeVisible();
});
