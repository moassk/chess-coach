import type { Page } from '@playwright/test';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { winChance } from '../../src/coach/winChance';
import { analysesOf, linesOf, USER_A } from '../games';
import { fenAfter } from '../trial';
import { readDrills } from './database';
import { deepenedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { openScreen } from './inspect';

/** ما يقوله التمرين بعد الجواب: الأقوى منه، والسبب الكامل، والحكم الثاني. */
const says = (page: Page) => page.locator('.speech-text');
const CHOICES = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
const state = (game: GameRecord) => savedState(CHOICES, [game], analysesOf([game]));
const tap = async (page: Page, uci: string) => {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
};
/** يفتح الجلسة، وينتظر السؤال نفسه. */
async function start(page: Page, path = '/drills') {
  await openScreen(page, path);
  await expect(says(page)).toHaveText(/^دورك/);
}
const after = (game: GameRecord, ply: number, uci: string) => fenAfter([...game.moves.slice(0, ply), uci]);
/** تقييم الموقف بعد جوابي، بفرق loss بالمئة عن الأفضل، من جهة الخصم. */
function scored(game: GameRecord, ply: number, uci: string, loss: number, base?: number): PositionLines {
  const score = linesOf(game)[ply]?.[0]?.score;
  const best = base ?? (score && 'cp' in score ? score.cp : 900);
  const wanted = winChance({ cp: best }) - loss;
  let cp = best;
  while (winChance({ cp }) > wanted) cp -= 1;
  return [{ score: { cp: -cp }, pv: [new Scene(after(game, ply, uci)).replies()[0] ?? ''] }];
}

test.describe('مباراة أ، بالأسود', () => {
  test.use({ storageState: state(USER_A) });
  const [ply, uci] = [31, 'd6d5'];
  const fen = after(USER_A, ply, uci);
  const bestFen = after(USER_A, ply, 'f6b2');

  test('رفضها السريع بفرق 9%، والأعمق يراها قريبة: صح', async ({ page }) => {
    const deeper = { [bestFen]: scored(USER_A, ply, 'f6b2', 0, 300), [fen]: scored(USER_A, ply, uci, 1, 300) };
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 9) }, deeper });
    await start(page);
    await tap(page, uci);
    await expect(page.locator('.drill-source')).toBeVisible();
    await expect(says(page)).toHaveText(/^(نقلة قوية|هذي زينة)/);
    expect(await deepenedPositions(page)).toEqual([bestFen, fen]);
    expect((await readDrills(page))[0]).toMatchObject({ streak: 1 });
  });

  test('الأعمق يؤيد الرفض: غلط', async ({ page }) => {
    const deeper = { [bestFen]: scored(USER_A, ply, 'f6b2', 0, 300), [fen]: scored(USER_A, ply, uci, 12, 300) };
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 9) }, deeper });
    await start(page);
    await tap(page, uci);
    await expect(says(page)).toContainText('فيه أقوى منها');
    expect((await readDrills(page))[0]).toMatchObject({ streak: 0 });
  });

  test('الأعمق تأخر عن ثانيتين: يبقى الحكم السريع', async ({ page }) => {
    const deeper = { [bestFen]: scored(USER_A, ply, 'f6b2', 0, 300), [fen]: scored(USER_A, ply, uci, 0, 300) };
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 9) }, deeper, deeperDelay: 4000 });
    await start(page);
    await tap(page, uci);
    await expect(says(page)).toHaveText('لحظة، أشوفها.');
    await expect(says(page)).toContainText('فيه أقوى منها', { timeout: 3500 });
  });

  test('فرق 20%، ونقلة المباراة نفسها: لا حساب ثانٍ', async ({ page }) => {
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 20) } });
    await start(page);
    await tap(page, uci);
    await expect(says(page)).toContainText('فيه أقوى منها');
    await expect(page.getByText('باقي لك محاولة')).toBeVisible({ timeout: 5000 });
    await tap(page, USER_A.moves[ply] ?? '');
    await expect(page.locator('.drill-source')).toBeVisible({ timeout: 6000 });
    expect(await deepenedPositions(page)).toEqual([]);
  });
});
