import type { Page } from '@playwright/test';
import { ANSWER_AFTER_MS } from '../../../src/coach/trainer';
import type { GameRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { DEEP_ON_BOARD, MATE_OR_STALEMATE, MISSED, STALEMATE_BLACK } from '../../coach/mateScripts';
import { trainingGame } from '../../training';
import { readDatabase } from '../database';
import { expect, savedState, setOpponent, test } from '../fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, overflow, reloadScreen, watchErrors } from '../inspect';
import { dragMove, tapMove } from './moves';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const says = (page: Page) => page.locator('.speech-text');
const boardBox = (page: Page) => page.locator('.board').boundingBox();
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const saved = async (page: Page): Promise<GameRecord | undefined> => (await readDatabase(page))[0];
const fenAfter = (moves: readonly string[]) => new Game(moves).position.fen;
const fine = async (page: Page) => {
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
};
const stateOf = (moves: readonly string[], playerColor: 'w' | 'b', change: Partial<GameRecord> = {}) =>
  savedState({ welcomed: true }, [trainingGame(moves, { playerColor, ...change })]);

for (const { moves, playerColor, mate, tries, script } of MISSED) {
  test.describe(`كش مات فاتك، بـ${playerColor === 'w' ? 'الأبيض' : 'الأسود'}`, () => {
    test.use({ storageState: stateOf(moves, playerColor) });

    test('ترجع، ثم «ورّني»، والرقعة لا تتحرك. بالضغطتين ثم بالسحب', async ({ page }, info) => {
      const errors = watchErrors(page);
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      const board = await boardBox(page);
      await tapMove(page, tries[0]);
      await expect(says(page)).toHaveText('لحظة، عندك أقوى بكثير. شوف كل كش عندك.');
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await fine(page);
      await dragMove(page, tries[1]);
      await expect(button(page, 'ورّني')).toBeVisible();
      await expect(button(page, 'كمّل بنقلتي')).toBeVisible();
      await expect(says(page)).toContainText('ما زال عندك كش مات في نقلة وحدة');
      expect(await boardBox(page)).toEqual(board);
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/24-mate-choice-${playerColor}.png` });
      await button(page, 'ورّني').click();
      await expect.poll(() => fenOf(page)).toBe(fenAfter([...moves, mate]));
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await expect(says(page)).toContainText('كش مات. العبها أنت.');
      await expect(page.locator('.square--focus')).toHaveCount(2);
      expect(await boardBox(page)).toEqual(board);
      await fine(page);
      expect((await saved(page))?.training).toMatchObject({ stops: [], alerts: [{ kind: 'missed-mate' }] });
      await dragMove(page, mate);
      await expect(button(page, 'شوف النتيجة')).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('«كمّل بنقلتي» يظهر رده', async ({ page }) => {
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      await dragMove(page, tries[0]);
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await tapMove(page, tries[0]);
      await button(page, 'كمّل بنقلتي').click();
      await expect.poll(() => fenOf(page)).toBe(fenAfter([...moves, tries[0], script.replies[0] as string]));
      await expect(button(page, 'وش أسوي؟')).toBeVisible();
    });

    test('إغلاق وهو يخيّرك: المباراة من قبل نقلتك، والتنبيه محسوب مرة', async ({ page }) => {
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      await tapMove(page, tries[0]);
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await tapMove(page, tries[1]);
      await expect(button(page, 'ورّني')).toBeVisible();
      await reloadScreen(page);
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      expect((await saved(page))?.moves).toEqual(moves);
      await tapMove(page, tries[1]);
      await expect(button(page, 'ورّني')).toBeVisible();
      expect((await saved(page))?.training?.alerts).toHaveLength(1);
    });
  });
}

test.describe('جمود', () => {
  const { moves, playerColor, uci, script } = STALEMATE_BLACK;
  test.use({ storageState: stateOf(moves, playerColor) });
  test('يرجع قبل أن تنتهي المباراة', async ({ page }, info) => {
    await setOpponent(page, script);
    await openScreen(page, '/play/training');
    const board = await boardBox(page);
    await dragMove(page, uci);
    await expect(says(page)).toHaveText('انتبه، ملكي ما بقى له نقلة، وهذا تعادل.');
    await page.screenshot({ path: `screenshots/${info.project.name}/24-stalemate.png` });
    await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
    expect(await boardBox(page)).toEqual(board);
    await fine(page);
    const game = await saved(page);
    expect(game).toMatchObject({ outcome: null, training: { stops: [], alerts: [{ kind: 'stalemate', n: 10 }] } });
  });
});

for (const { moves, playerColor, mate, stale, other, script } of MATE_OR_STALEMATE) {
  test.describe(`فاتك كش مات ثم نقلة جمود، بـ${playerColor === 'w' ? 'الأبيض' : 'الأسود'}`, () => {
    test.use({ storageState: stateOf(moves, playerColor) });
    test('يقول إنها جمود، ومعها «ورّني» و«كمّل بنقلتي»، وتنبيه واحد', async ({ page }, info) => {
      const errors = watchErrors(page);
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      const board = await boardBox(page);
      await tapMove(page, other);
      await expect(says(page)).toHaveText('لحظة، عندك أقوى بكثير. شوف كل كش عندك.');
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await dragMove(page, stale);
      await expect(says(page)).toHaveText('انتبه، ملكي ما بقى له نقلة، وهذا تعادل.');
      await expect(page.locator('.speech-more:visible, .player-row-note:visible')).toHaveText('وعندك كش مات.');
      await expect(button(page, 'كمّل بنقلتي')).toBeVisible();
      expect(await boardBox(page)).toEqual(board);
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/24-mate-or-stalemate-${playerColor}.png` });
      await button(page, 'ورّني').click();
      await expect.poll(() => fenOf(page)).toBe(fenAfter([...moves, mate]));
      await expect.poll(() => fenOf(page)).toBe(fenAfter(moves));
      await tapMove(page, stale);
      await button(page, 'كمّل بنقلتي').click();
      await expect(button(page, 'شوف النتيجة')).toBeVisible();
      expect(await saved(page)).toMatchObject({ outcome: { winner: null, reason: 'stalemate' }, training: { stops: [], alerts: [{ kind: 'missed-mate' }] } });
      expect((await saved(page))?.training?.alerts).toHaveLength(1);
      expect(errors).toEqual([]);
    });
  });
}

for (const { moves, reply, played, starts, playerColor, script } of DEEP_ON_BOARD) {
  test.describe(`يهدد بكش مات في نقلتين، وأنت ${playerColor === 'w' ? 'أبيض' : 'أسود'}`, () => {
    test.use({ storageState: stateOf(moves, playerColor) });
    test('يسأل بالطريقة نفسها، والجواب القطعة التي تبدأ', async ({ page }, info) => {
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      const board = await boardBox(page);
      await tapMove(page, played);
      await expect(says(page)).toHaveText('انتبه لملكك. أهدد بكش مات في نقلتين. من وين أبدأ؟');
      expect(await boardBox(page)).toEqual(board);
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/24-deep-threat-${playerColor}.png` });
      await page.waitForTimeout(ANSWER_AFTER_MS);
      await page.locator(`[data-square="${starts.slice(0, 2)}"]`).click();
      await expect(says(page)).toHaveText('صح عليك. من هنا أبدأ كش مات في نقلتين.');
      const game = await saved(page);
      expect(game?.moves.at(-1)).toBe(reply);
      expect(game?.training).toMatchObject({ stops: [], alerts: [{ kind: 'mate-threat' }], questions: [{ right: true }] });
    });
  });
}

/** المدرب ساكت والمصنفة: الجمود ينهي المباراة بلا تنبيه. */
for (const mode of ['free', 'rated'] as const) {
  const { moves, playerColor, uci, script } = STALEMATE_BLACK;
  test.describe(mode === 'free' ? 'المدرب ساكت' : 'المصنفة', () => {
    test.use({ storageState: stateOf(moves, playerColor, { mode }) });
    test('جمود: تُلعب، وتنتهي المباراة', async ({ page }) => {
      await setOpponent(page, script);
      await openScreen(page, `/play/${mode}`);
      await tapMove(page, uci);
      await expect(button(page, 'شوف النتيجة')).toBeVisible();
      expect(await fenOf(page)).toBe(fenAfter([...moves, uci]));
      await expect(page.locator('.speech')).toHaveCount(0);
      const game = await saved(page);
      expect(game?.outcome).toEqual({ winner: null, reason: 'stalemate' });
      expect(game?.training).toBeUndefined();
    });
  });
}

/** المدرب ساكت والمصنفة: الموقف نفسه والنقلة نفسها، ولا كلمة ولا زر. */
for (const mode of ['free', 'rated'] as const) {
  const [{ moves, tries, script }] = MISSED as [(typeof MISSED)[number]];
  test.describe(mode === 'free' ? 'المدرب ساكت' : 'المصنفة', () => {
    test.use({ storageState: stateOf(moves, 'w', { mode }) });
    test('كش مات فاتك: لا يظهر شيء من المدرب', async ({ page }) => {
      await setOpponent(page, script);
      await openScreen(page, `/play/${mode}`);
      await tapMove(page, tries[0]);
      await expect.poll(() => fenOf(page)).toBe(fenAfter([...moves, tries[0], script.replies[0] as string]));
      await page.waitForTimeout(800);
      expect(await fenOf(page)).toBe(fenAfter([...moves, tries[0], script.replies[0] as string]));
      for (const gone of ['.speech', '.coach-talk', '.square--focus']) await expect(page.locator(gone)).toHaveCount(0);
      for (const name of ['ورّني', 'كمّل بنقلتي', 'ليش؟', 'وش أسوي؟']) await expect(button(page, name)).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText(/كش مات|لحظة|خطتك|انتبه/);
      expect((await saved(page))?.training).toBeUndefined();
    });
  });
}
