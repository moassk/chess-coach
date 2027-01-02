import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { movesOf, lineById } from '../../../src/coach/openings/lines';
import type { GameRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { loadStockfish } from '../../engine/stockfish';
import { USER_C } from '../../games';
import { trainingGame } from '../../training';
import { readDatabase, readPractice } from '../../e2e/database';
import { savedState } from '../../e2e/fixtures';
import { dragMove, tapMove } from '../../e2e/coach/moves';
import { openScreen, reloadScreen, watchErrors } from '../../e2e/inspect';

/** المحركان الحقيقيان: كش مات فاتني، وجمود، وخطة مع إغلاق في النص، ودرس ثم «كمّل المباراة من هنا». */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const says = (page: Page) => page.locator('.speech-text');
const small = (page: Page) => page.locator('.speech-more:visible, .player-row-note:visible');
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const fenAfter = (moves: readonly string[]) => new Game(moves).position.fen;
const saved = async (page: Page): Promise<GameRecord> => (await readDatabase(page))[0] as GameRecord;
const SLOW = { timeout: 25_000 };

test.describe('كش مات فاتني', () => {
  const moves = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6'.split(' ');
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(moves)]) });
  test('يوقف، ثم «ورّني»، ثم ألعبه', async ({ page }) => {
    const errors = watchErrors(page);
    await openScreen(page, '/play/training');
    await tapMove(page, 'b1c3');
    await expect(says(page)).toHaveText('لحظة، عندك أقوى بكثير. شوف كل كش عندك.', SLOW);
    await expect.poll(() => fenOf(page), SLOW).toBe(fenAfter(moves));
    await dragMove(page, 'd2d3');
    await button(page, 'ورّني').click(SLOW);
    await expect(says(page)).toHaveText('الوزير إلى f7، كش مات. العبها أنت.');
    await expect.poll(() => fenOf(page), SLOW).toBe(fenAfter(moves));
    await tapMove(page, 'h5f7');
    await expect(button(page, 'شوف النتيجة')).toBeVisible(SLOW);
    expect((await saved(page)).training).toMatchObject({ stops: [], alerts: [{ kind: 'missed-mate', n: 4 }] });
    expect(errors).toEqual([]);
  });
});

test.describe('جمود', () => {
  // نقلة قبلها: عنده وزير وقطع، ولا كش مات في نقلتين يسبق الجمود
  const moves = USER_C.moves.slice(0, 86);
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(moves)]) });
  test('44.Kg3 من مباراة المستخدم: لا تنتهي المباراة', async ({ page }) => {
    await openScreen(page, '/play/training');
    // المحرك ينزل ويحلل الموقف وأنت تفكر. قبله يسقط التوقف بمهلته: COACH_WAIT_MS
    await page.waitForTimeout(4000);
    await tapMove(page, 'f2g3');
    await expect(says(page)).toHaveText(/^(لحظة، عندك أقوى بكثير|انتبه، ملكي ما بقى له نقلة)/, SLOW);
    await expect.poll(() => fenOf(page), SLOW).toBe(fenAfter(moves));
    expect(await saved(page)).toMatchObject({ outcome: null });
    expect((await saved(page)).training?.alerts).toHaveLength(1);
  });
});

test.describe('خطة', () => {
  const moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6'.split(' ');
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(moves)]) });
  test('أبيّت وألعب الأفضل: خطة واحدة، وتبقى بعد الإغلاق', async ({ page }, info) => {
    test.setTimeout(180_000);
    const engine = await loadStockfish();
    await openScreen(page, '/play/training');
    let played = [...moves];
    /** يلعب وينتظر رد Maia. */
    const play = async (uci: string) => {
      await tapMove(page, uci);
      await expect.poll(async () => (await saved(page)).moves.length, SLOW).toBe(played.length + 2);
      played = [...(await saved(page)).moves];
      await expect.poll(() => fenOf(page), SLOW).toBe(fenAfter(played));
    };
    await play('e1g1');
    const plans = async () => (await saved(page)).training?.plans ?? [];
    for (let i = 0; i < 6 && (await plans()).length === 0; i += 1) {
      await page.waitForTimeout(1500);
      if ((await plans()).length > 0) break;
      if (/أهدد/.test((await says(page).textContent()) ?? '')) await button(page, 'ليش؟').click();
      const best = (await engine.probe(fenAfter(played)))?.[0]?.pv[0] as string;
      await play(best);
    }
    const [plan] = await plans();
    expect(plan).toBeDefined();
    console.log(info.project.name, 'الخطة:', JSON.stringify(plan), await says(page).textContent());
    await expect(says(page)).toHaveText(/^خطتك: /);
    const line = await small(page).textContent();
    expect(line).toMatch(/^خطتك: /);
    await reloadScreen(page);
    await expect(small(page)).toHaveText(line ?? '');
    expect(await plans()).toEqual([plan]);
  });
});

test('درس افتتاحية بغلطة يشرحها المحرك، ثم «كمّل المباراة من هنا» ضد Maia', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  const found = lineById('e5-qh5');
  if (!found) throw new Error('لا يوجد الخط');
  const book = movesOf(found.line, 'b');
  await page.goto('about:blank');
  await openScreen(page, '/welcome');
  await openScreen(page, '/openings/learn?line=e5-qh5');
  for (const [i, { uci, isMine }] of book.entries()) {
    if (!isMine) continue;
    const before = fenAfter(book.slice(0, i).map((move) => move.uci));
    await expect.poll(() => fenOf(page), SLOW).toBe(before);
    if (i === 5) {
      await dragMove(page, 'g8f6');
      await expect(says(page)).toContainText('كش مات', SLOW);
      await expect.poll(() => fenOf(page), SLOW).toBe(before);
    }
    await tapMove(page, uci);
  }
  await expect(says(page)).toHaveText('خلصنا الخط. يرجع لك بكرة.');
  expect(await readPractice(page)).toHaveLength(1);
  await button(page, 'كمّل المباراة من هنا').click();
  await expect.poll(async () => (await readDatabase(page))[0]?.moves.length, SLOW).toBe(book.length + 1);
  expect(await saved(page)).toMatchObject({ mode: 'training', opening: 'e5-qh5', playerColor: 'b' });
  expect(errors).toEqual([]);
});
