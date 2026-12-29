import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { playMove, QUIET_MOVES, THREAT_MOVES, THREAT_SCRIPT, trainingGame } from '../training';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { openScreen } from './inspect';

/** زمن كل نقلة لي في سجل المباراة: لا يُعرض، ولا يحسب وقت إخفاء الصفحة. */
const saved = async (page: Page): Promise<GameRecord | undefined> => (await readDatabase(page))[0];

/** الصفحة تختفي أو ترجع، كما يخبرها المتصفح. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((isHidden) => {
    Object.defineProperty(document, 'visibilityState', { value: isHidden ? 'hidden' : 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

for (const [name, color, before, first, second] of [
  ['بالأبيض', 'w', QUIET_MOVES, ['a2a3', 'c8d7'], ['f1e1', 'a8b8']],
  ['بالأسود', 'b', QUIET_MOVES.slice(0, -1), ['h7h6', 'a2a3'], ['c8d7', 'b3c2']],
] as const) {
  test.describe(`مباراة قديمة بلا أزمنة ${name}`, () => {
    const { training, ...game } = trainingGame(before, { mode: 'free', playerColor: color });
    test.use({ storageState: savedState({ welcomed: true }, [game]) });

    test('ما قبلها null، والجديد مقيس، ووقت الإخفاء لا يُحسب', async ({ page }) => {
      expect(training).toBeDefined();
      await setOpponent(page, { replies: [first[1], second[1]] });
      await openScreen(page, '/play/free');
      await expect(page.getByText('دورك')).toBeVisible();
      await page.waitForTimeout(700);
      await setHidden(page, true);
      await page.waitForTimeout(2500);
      await setHidden(page, false);
      const from = Date.now();
      await playMove(page, first[0]);
      const spent = Date.now() - from;
      await expect.poll(async () => (await saved(page))?.moves.length).toBe(before.length + 2);
      await playMove(page, second[0]);
      await expect.poll(async () => (await saved(page))?.moves.length).toBe(before.length + 4);
      const { times = [] } = (await saved(page)) ?? {};
      const old = Math.floor(before.length / 2);
      expect(times).toHaveLength(old + 2);
      expect(times.slice(0, old)).toEqual(Array(old).fill(null));
      const [one, two] = times.slice(old);
      expect(one).toBeGreaterThan(650);
      // لو حُسب الإخفاء لزاد 2500
      expect(one).toBeLessThan(700 + spent + 1500);
      expect(two).toBeGreaterThan(0);
      // ولا أثر له على الشاشة
      await expect(page.locator('main')).not.toContainText(/ثانية|ثواني|ثوان/);
    });
  });
}

test.describe('في التدريب', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(THREAT_MOVES)]) });
  test('«تراجع» يحذف زمن نقلته، والموقف نفسه يكمل زمنه', async ({ page }) => {
    await setOpponent(page, THREAT_SCRIPT);
    await openScreen(page, '/play/training');
    await page.waitForTimeout(900);
    await playMove(page, 'd2d3');
    await expect.poll(async () => (await saved(page))?.moves.length).toBe(10);
    const old = (await saved(page))?.times ?? [];
    expect(old).toHaveLength(5);
    await page.getByRole('button', { name: 'تراجع', exact: true }).click();
    await expect.poll(async () => (await saved(page))?.times?.length).toBe(4);
    await playMove(page, 'd2d3');
    await expect.poll(async () => (await saved(page))?.times?.length).toBe(5);
    const { times = [] } = (await saved(page)) ?? {};
    expect(times.at(-1)).toBeGreaterThan(old.at(-1) ?? Infinity);
  });
});
