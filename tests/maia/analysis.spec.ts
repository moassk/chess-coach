import { expect, test, type Page } from '@playwright/test';
import { isMistake, reviewGame } from '../../src/coach/gameReview';
import { openingTalk } from '../../src/coach/talk/gameTalk';
import { bestTalk, playedTalk } from '../../src/coach/talk/moveTalk';
import type { AnalysisRecord, GameRecord } from '../../src/data/records';
import { seededRandom } from '../../src/engine/pick';
import { legalMoves } from '../../src/engine/rules';
import { talkGameOf } from '../coach/talkGame';
import { analyzeGame, loadStockfish } from '../engine/stockfish';
import { readDatabase } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../e2e/inspect';
import { analysesOf, FORTY_MOVES, WON } from '../games';

/** Maia وStockfish الحقيقيان معًا داخل المتصفح. */
const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  strengths: { 'abu-saleh': 1600 },
  welcomed: true,
};
const fenOf = async (page: Page) => (await page.locator('.board').getAttribute('data-fen')) ?? '';
const ended = (page: Page) => page.getByRole('button', { name: 'شوف النتيجة' });
const table = (page: Page) => page.getByRole('table', { name: /مقارنة/ });

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  if (uci.length > 4) await page.getByRole('button', { name: 'وزير', exact: true }).click();
}

for (const [name, color, before] of [
  ['بالأبيض', 'w', []],
  ['بالأسود', 'b', [WON]],
] as const) {
  test.describe(`مباراة كاملة ${name}`, () => {
    test.use({ storageState: savedState(QUICK, [...before], analysesOf(before)) });

    test('التحليل صامت أثناءها، ثم الجدول والتحليل يطابقان محرك Node', async ({ page }, info) => {
      test.setTimeout(120_000);
      const errors = watchErrors(page);
      await openScreen(page, '/play/free');
      const random = seededRandom(color === 'w' ? 5 : 6);
      let slowest = 0;
      for (let moves = 0; ; moves += 1) {
        const asked = Date.now();
        await expect(page.getByText('دورك').or(ended(page))).toBeVisible({ timeout: 25_000 });
        // أول رد قد ينتظر تحميل المحرك
        if (moves > 1) slowest = Math.max(slowest, Date.now() - asked);
        if (await ended(page).isVisible()) break;
        await expect(page.locator('main')).not.toContainText(/يحلّل|موقف/);
        const options = legalMoves(await fenOf(page)).filter((uci) => !/[rbn]$/.test(uci.slice(4)));
        await tapMove(page, options[Math.floor(random() * options.length)] as string);
      }
      const finished = Date.now();
      await ended(page).click();
      await expect(table(page)).toBeVisible({ timeout: 15_000 });
      const waited = Date.now() - finished;
      // الأولوية لرد Maia: التحليل لا يبطئه عن 3 ثوان
      expect(slowest).toBeLessThan(3000);

      const game = (await readDatabase(page)).find(({ id }) => id !== WON.id) as GameRecord;
      expect(game.playerColor).toBe(color);
      const expected = reviewGame(game.moves, await analyzeGame(game.moves), color);
      const shown = await page.locator('.result-row--accuracy strong').allTextContents();
      const theirs = expected.summary[color === 'w' ? 'b' : 'w'];
      expect(shown).toEqual([`${expected.summary[color].accuracy}%`, `${theirs.accuracy}%`]);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/real-result-${color}-${info.project.name}.png` });

      // «ناقشني» بالمحركين: كلامه يطابق المحسوب في Node، ومعه تهديدات مؤكدة بـ«لو مرّرت دورك»
      await page.getByRole('button', { name: 'حلّل المباراة' }).click();
      const engine = await loadStockfish();
      const talk = await talkGameOf(engine, game, await analyzeGame(game.moves, engine));
      if (!game.outcome) throw new Error('المباراة لم تنتهِ');
      const says = page.locator('.talk p');
      // السطران قد يتسعان لأكثر من جملة، والأولى أولها دائمًا
      await expect(says).toContainText(openingTalk(talk, game.outcome)[0]?.text ?? '', { timeout: 15_000 });
      await page.getByRole('button', { name: /^كل النقلات/ }).click();
      for (const [ply, move] of talk.review.moves.entries()) {
        await page.keyboard.press('ArrowLeft');
        // عند نهاية الافتتاح تسبقه الخطة، وهو بعد «المزيد»
        const usual = playedTalk(talk, ply)[0]?.text ?? '';
        await expect(says).toContainText(new RegExp(`${usual.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|^هنا كانت خطتك`));
        for (let i = 0; i < 6 && !((await says.textContent()) ?? '').includes(usual); i += 1) await page.locator('.talk-turn').click();
        await expect(says).toContainText(usual);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
        const [best] = bestTalk(talk, ply);
        if (!best) continue;
        await page.getByRole('button', { name: 'الأفضل', exact: true }).click();
        await expect(says).toHaveText(best.text);
      }
      const mistake = talk.review.moves.findIndex((move) => move.side === color && isMistake(move));
      if (mistake < 0) throw new Error('مباراة عشوائية بلا أي خطأ');
      await openScreen(page, `/review?view=all&at=${mistake + 1}`);
      await expect(says).toContainText(playedTalk(talk, mistake)[0]?.text ?? '');
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/real-review-${color}-${info.project.name}.png` });
      expect(errors).toEqual([]);
      console.log(
        info.project.name,
        name,
        `${game.moves.length} دور، ${game.outcome?.reason}، وأبطأ رد ${slowest}، والتقرير بعد ${waited} مللي ثانية`,
      );
    });
  });
}

const readAnalyses = (page: Page): Promise<AnalysisRecord[]> =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('chess-coach');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('analyses').objectStore('analyses').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result as AnalysisRecord[]);
          };
        };
      }),
  );

test.describe('مباراة 40 نقلة', () => {
  const almost: GameRecord = {
    ...WON,
    moves: FORTY_MOVES.slice(0, -1),
    outcome: null,
    strength: 1000,
  };
  test.use({ storageState: savedState(QUICK, [almost]) });

  for (const [name, wait] of [
    ['لحق التحليل أثناء اللعب', true],
    // أسوأ حالة: فتحت مباراة محفوظة ولعبت آخر نقلة فورًا، فيبدأ من الصفر
    ['لم يبدأ التحليل قبل آخر نقلة', false],
  ] as const) {
    test(`التقرير، ${name}`, async ({ page }, info) => {
      await openScreen(page, '/play/free');
      await expect(page.getByText('دورك')).toBeVisible();
      if (wait) await page.waitForTimeout(16_000);
      await tapMove(page, FORTY_MOVES.at(-1) as string);
      const finished = Date.now();
      await ended(page).click();
      await expect(table(page)).toBeVisible({ timeout: 30_000 });
      const waited = Date.now() - finished;
      if (wait) expect(waited).toBeLessThan(5000);
      await expect.poll(async () => (await readAnalyses(page)).length).toBe(1);
      console.log(info.project.name, name, `${waited} مللي ثانية`);
    });
  }
});
