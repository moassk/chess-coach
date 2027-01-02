import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, manyGames, WON } from '../games';
import { readDatabase } from './database';
import { analyzedPositions, expect, maiaRequests, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, startGame, watchErrors } from './inspect';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const myTurn = (page: Page) => expect(page.getByText('دورك')).toBeVisible();
const points = (page: Page) => page.locator('.home-points');

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  welcomed: true,
};
const rated = (count: number): GameRecord[] =>
  manyGames(count).map((game) => ({ ...game, mode: 'rated' }));

test.describe('أول مصنفة', () => {
  // القوة اليدوية لا تنطبق على المصنفة
  test.use({ storageState: savedState({ ...QUICK, strengths: { 'abu-saleh': 1500 } }) });

  test('المدرب ساكت، والاستسلام بتأكيد، والنتيجة تحرك النقاط', async ({ page }, info) => {
    const errors = watchErrors(page);
    await setOpponent(page, {
      replies: ['e7e5', 'b8c6', 'f8c5', 'g8f6'],
      analysis: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 e1g1'.split(' ').map((uci) => [{ score: { cp: 0 }, pv: [uci] }]),
    });
    await openScreen(page, '/');
    await expect(points(page)).toHaveText('700؟');
    await expect(page.getByText('باقي 10 مباريات ويثبت رقمك')).toBeVisible();
    await startGame(page, 'rated');
    await expect(page.locator('.opponent')).toContainText('700');
    await expect(page.locator('.player-row')).toContainText('700؟');

    await tapMove(page, 'e2e4');
    await myTurn(page);
    // يُحلل بصمت، ولا أثر له ولا لأزرار المساعدة
    await expect.poll(async () => (await analyzedPositions(page)).length).toBeGreaterThan(1);
    await expect(page.locator('main')).not.toContainText(/تحلّل|يحلّل|موقف|دقة|فرصت/);
    await expect(page.locator('progress, .speech, .badge')).toHaveCount(0);
    for (const help of ['ليش؟', 'وش أسوي؟', 'تراجع']) {
      await expect(button(page, help)).toHaveCount(0);
    }
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);

    // قبل النقلة الرابعة تُلغى ولا تُحسب: voided.spec.ts
    for (const uci of ['g1f3', 'f1c4', 'd2d3']) {
      await tapMove(page, uci);
      await myTurn(page);
    }
    const resign = button(page, 'استسلام');
    await resign.click();
    const sure = button(page, 'متأكد؟');
    await expect(sure).toBeVisible();
    expect((await readDatabase(page))[0]?.outcome).toBeNull();
    await page.waitForTimeout(450);
    await sure.click();
    await button(page, 'شوف النتيجة').click();
    const line = page.locator('.result-points');
    await expect(line).toHaveText(/^نقاطك \d+؟، نقصت \d+$/);
    await expect(page.getByText('أول 10 مباريات رقمك يتحرك كثير')).toBeVisible();
    await page.screenshot({ path: `screenshots/${info.project.name}/rated-result.png` });
    const after = (await line.textContent())?.match(/\d+/)?.[0];

    await button(page, 'خروج').click();
    await expect(points(page)).toHaveText(`${after}؟`);
    await expect(page.getByText('باقي 9 مباريات ويثبت رقمك')).toBeVisible();
    const [game] = await readDatabase(page);
    expect(game).toMatchObject({ mode: 'rated', strength: 700, playerColor: 'w' });
    // لا يوجد رقم محفوظ: يُحسب من المباريات
    await reloadScreen(page);
    await expect(points(page)).toHaveText(`${after}؟`);
    expect(errors).toEqual([]);
  });
});

test.describe('مصنفة ناقصة', () => {
  const won: GameRecord = { ...WON, mode: 'rated' };
  const open: GameRecord = {
    ...WON,
    id: 'unfinished-rated',
    startedAt: '2026-12-02T09:00:00.000Z',
    mode: 'rated',
    strength: 700,
    moves: ['e2e4', 'e7e5'],
    outcome: null,
  };
  test.use({ storageState: savedState(QUICK, [won, open], analysesOf([won])) });

  test('الخروج والتحديث يرجعان لها، ولا تبدأ ثانية قبلها', async ({ page }) => {
    await setOpponent(page, { replies: ['b8c6'] });
    await openScreen(page, '/');
    await button(page, /^كمّل مصنفتك/).click();
    await myTurn(page);
    await tapMove(page, 'g1f3');
    await expect(page.locator('.board')).toHaveAttribute('data-fen', /^r1bqkbnr\//);
    await button(page, 'خروج').click();
    await expect(button(page, /^كمّل مصنفتك/)).toContainText('نقلتين');

    // «لعبة جديدة» من مصنفة سابقة ترجع للناقصة
    await openScreen(page, `/result?game=${won.id}`);
    await button(page, 'لعبة جديدة').click();
    await expect(page.locator('.board')).toHaveAttribute('data-fen', /^r1bqkbnr\//);
    await reloadScreen(page);
    await expect(page.locator('.board')).toHaveAttribute('data-fen', /^r1bqkbnr\//);
    const games = await readDatabase(page);
    expect(games.filter(({ mode }) => mode === 'rated')).toHaveLength(2);
  });
});

test.describe('سطر «أول 10 مباريات» تحت النقاط', () => {
  const games = rated(11);
  // أطول عنوان، والمباراة نفسها مع جدولها ودرسها
  if (games[0]) games[0] = { ...games[0], outcome: { winner: null, reason: 'fifty-moves' } };
  const [first, tenth, eleventh] = [games[0], games[9], games[10]];
  test.use({ storageState: savedState(QUICK, games, analysesOf([games[0], games[10]].filter((one) => !!one))) });

  test('من الأولى إلى العاشرة فقط، والنتيجة كاملة بلا تمرير', async ({ page }) => {
    const note = page.getByText('أول 10 مباريات رقمك يتحرك كثير');
    for (const [game, shown] of [[first, 1], [tenth, 1], [eleventh, 0]] as const) {
      await openScreen(page, `/result?game=${game?.id}`);
      await expect(page.locator('.result-points')).toBeVisible();
      await expect(note).toHaveCount(shown);
      if (game !== tenth) await expect(page.locator('.result-lesson')).toBeVisible();
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      const over = await page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
      expect(over).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('بعد 10 مصنفات', () => {
  test.use({ storageState: savedState(QUICK, rated(10)) });

  test('يثبت الرقم، والخصم أقرب 100 له، وMaia يعرف نقاطك', async ({ page }) => {
    await openScreen(page, '/');
    const now = Number(await points(page).textContent());
    expect(now).toBeGreaterThan(400);
    await expect(page.getByText('ويثبت رقمك')).toHaveCount(0);
    await startGame(page, 'rated');
    const strength = Math.max(600, Math.round(now / 100) * 100);
    await expect(page.locator('.opponent')).toContainText(String(strength));
    await expect(page.locator('.player-row .play-name-points')).toHaveText(String(now));
    await expect.poll(async () => (await maiaRequests(page)).length).toBeGreaterThan(0);
  });
});
