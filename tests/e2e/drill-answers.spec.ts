import type { Page } from '@playwright/test';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { winChance } from '../../src/coach/winChance';
import { analysesOf, linesOf, USER_A, USER_B, USER_C } from '../games';
import { fenAfter } from '../trial';
import { readDrills } from './database';
import { deepenedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** ما يقوله التمرين بعد الجواب: الأقوى منه، والسبب الكامل، والحكم الثاني. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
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
async function fits(page: Page) {
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  const over = await page.evaluate(() => {
    const fit = document.querySelector('.fit');
    return [document.documentElement.scrollHeight - innerHeight, (fit?.scrollHeight ?? 0) - (fit?.clientHeight ?? 0)];
  });
  expect(over.every((extra) => extra <= 0)).toBe(true);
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

test.describe('جواب صحيح وليس الأفضل، بالأبيض', () => {
  test.use({ storageState: state(USER_C) });
  test('44.Ke1: صح، والأقوى بسببه وسهمه و«ورّني»', async ({ page }, info) => {
    const errors = watchErrors(page);
    const mate: PositionLines = [{ score: { mate: -3 }, pv: ['f5f4'] }];
    await setOpponent(page, { probes: { [after(USER_C, 86, 'f2e1')]: mate } });
    await start(page);
    const place = await page.locator('.board').boundingBox();
    await tap(page, 'f2e1');
    await expect(says(page)).toHaveText('هذي زينة. والأقوى الوزير إلى g6: كش مات في نقلتين.');
    await expect(page.locator('.arrow--best')).toHaveCount(1);
    await expect(page.locator('.board')).toHaveAttribute('data-fen', after(USER_C, 86, 'f2e1'));
    expect(await page.locator('.board').boundingBox()).toEqual(place);
    await fits(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/drill-stronger.png` });
    // محسوب صح من أول مرة
    expect((await readDrills(page))[0]).toMatchObject({ streak: 1 });
    await button(page, 'ورّني وش يصير').click();
    await expect(page.locator('.board')).toHaveAttribute('data-fen', after(USER_C, 86, 'b6g6'));
    await button(page, 'ارجع للجواب').click();
    await expect(says(page)).toHaveText(/^هذي زينة\. والأقوى/);
    // المراجعة والرجوع: الكلام نفسه
    await button(page, 'شوف مراجعتها').click();
    await page.locator('.talk').waitFor();
    await page.goBack();
    await expect(says(page)).toHaveText('هذي زينة. والأقوى الوزير إلى g6: كش مات في نقلتين.');
    expect(errors).toEqual([]);
  });
});

test.describe('مباراة أ، بالأسود', () => {
  test.use({ storageState: state(USER_A) });
  const [ply, uci] = [31, 'd6d5'];
  const fen = after(USER_A, ply, uci);
  const bestFen = after(USER_A, ply, 'f6b2');

  test('فرق 4%: يُذكر الأقوى. وفرق 1%: لا', async ({ page }) => {
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 4) } });
    await start(page);
    await tap(page, uci);
    await expect(says(page)).toHaveText('هذي زينة. والأقوى الفيل إلى b2: ياخذ بيدقي على b2 بلا مقابل.');
    await fits(page);
    expect(await deepenedPositions(page)).toEqual([]);
  });

  test('فرق 1%: صح بلا ذكر الأقوى ولا سهمه', async ({ page }) => {
    await setOpponent(page, { probes: { [fen]: scored(USER_A, ply, uci, 1) } });
    await start(page);
    await tap(page, uci);
    await expect(says(page)).toHaveText(/^(نقلة قوية|هذي زينة بعد)/);
    await expect(says(page)).not.toContainText('والأقوى');
    await expect(page.locator('.arrow')).toHaveCount(0);
    await expect(button(page, 'ورّني وش يصير')).toHaveCount(0);
  });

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

for (const [name, game, ply, take, answer, right] of [
  ['بالأسود', USER_A, 15, 'e5f6', 'حصانك كان بيروح. الأفضل الحصان إلى h5: ينقذه ويهدد وزيري على f4.', 'حصانك كان بيروح. أنقذته وهددت وزيري على f4.'],
  ['بالأبيض', USER_B, 46, 'g4d1', 'قلعتك كانت بتروح. الأفضل القلعة إلى e1: تنقذها.', 'قلعتك كانت بتروح. أنقذتها.'],
] as const) {
  test.describe(`السبب الكامل ${name}`, () => {
    test.use({ storageState: state(game) });
    const idle = new Scene(fenAfter(game.moves.slice(0, ply))).pass()?.fen ?? '';
    const [quiet = ''] = new Scene(idle).after(take)?.replies() ?? [];
    const probes = { [idle]: [{ score: { cp: 700 }, pv: [take, quiet] }] };
    const best = linesOf(game)[ply]?.[0]?.pv[0] ?? '';

    test('للجواب الصحيح، وللجواب بعد غلطتين', async ({ page }, info) => {
      await setOpponent(page, { probes });
      await start(page, '/drills?kind=ignored-threat');
      await expect(page.locator('.drill-count')).toHaveText('1 من 1');
      await tap(page, best);
      await expect(says(page)).toHaveText(`صح عليك، هذي هي. ${right}`);
      await fits(page);
      await start(page, '/drills?kind=ignored-threat');
      for (let i = 0; i < 2; i += 1) {
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(game.moves.slice(0, ply)), { timeout: 6000 });
        await tap(page, game.moves[ply] ?? '');
        await expect(button(page, 'لمّح لي')).toBeDisabled();
      }
      await expect(says(page)).toHaveText(answer, { timeout: 6000 });
      await fits(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/drill-reason-${game.playerColor}.png` });
    });

    test('في المراجعة، جهة «الأفضل»', async ({ page }) => {
      await setOpponent(page, { probes });
      await openScreen(page, `/review?view=all&at=${ply + 1}`);
      await page.locator('.talk').waitFor();
      await button(page, 'الأفضل').click();
      await expect(page.locator('.talk p')).toContainText(answer);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    });
  });
}
