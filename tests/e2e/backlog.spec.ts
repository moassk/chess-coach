import type { Page } from '@playwright/test';
import { MISTAKES_VERSION } from '../../src/coach/drills/mistakes';
import { DEFAULT_CHOICES, type AnalysisRecord, type GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { analysesOf, DRAWN, linesOf, UNFINISHED, USER_A, USER_B, USER_C } from '../games';
import { readDatabase, readStore } from './database';
import { analyzedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, RESUME, startGame, watchErrors } from './inspect';

/** مباريات منتهية بلا تحليل محفوظ: «حلّلها» بضغطة، والأحدث أولًا، والخروج يوقفها. */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const MISTAKES = '/puzzles?tab=mistakes';
const row = (page: Page) => page.locator('.drill-offer');
const CHOICES = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
const withId = (game: GameRecord, n: number): GameRecord => ({
  ...game,
  id: `00000000-0000-4000-8000-00000000040${n}`,
  startedAt: `2026-12-1${n}T10:00:00.000Z`,
});
// بالأسود، ثم بالأبيض مرتين. الأحدث ج
const [A, B, C] = [withId(USER_A, 1), withId(USER_B, 2), withId(USER_C, 3)];
const GAMES = [A, B, C];
const positions: Record<string, PositionLines> = {};
for (const game of [...GAMES, DRAWN]) {
  for (const [ply, lines] of linesOf(game).entries()) positions[game.moves.slice(0, ply).join(' ')] = lines;
}
const saved = async (page: Page) => (await readStore(page, 'analyses')) as AnalysisRecord[];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

test.describe('ثلاث مباريات بلا تحليل', () => {
  test.use({ storageState: savedState(CHOICES, GAMES) });

  test('العدد و«حلّلها»، ثم التقدم، ثم التمارين، وكلها محفوظة', async ({ page }, info) => {
    test.slow();
    const errors = watchErrors(page);
    await setOpponent(page, { positions, analysisDelay: 6 });
    await openScreen(page, MISTAKES);
    await expect(row(page)).toContainText('عندك 3 مباريات ما تحللت');
    await expect(row(page)).not.toContainText('تطلع من مبارياتك');
    // لا يبدأ وحده
    await page.waitForTimeout(400);
    expect(await analyzedPositions(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/backlog.png` });

    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const now = document.querySelector('.drill-offer p')?.textContent ?? '';
        if (seen.at(-1) !== now) seen.push(now);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await button(page, 'حلّلها').click();
    await expect(row(page)).toContainText('أحلل مبارياتك: 1 من 3');
    await expect(button(page, 'حلّلها')).toBeDisabled();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/backlog-running.png` });
    // الأحدث أولًا
    await expect.poll(async () => (await saved(page)).map(({ id }) => id), { timeout: 15_000 }).toEqual([C.id]);
    await expect(row(page)).toContainText('13 تمرين جاهز', { timeout: 30_000 });
    await expect(button(page, 'درّبني على غلطاتي')).toBeEnabled();
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen).toEqual([...[1, 2, 3].map((n) => `أحلل مبارياتك: ${n} من 3`), '13 تمرين جاهز']);
    const all = await saved(page);
    for (const game of GAMES) expect(all.find(({ id }) => id === game.id)?.lines).toEqual(linesOf(game));
    expect(await readDatabase(page)).toEqual(GAMES);
    await reloadScreen(page);
    await expect(row(page)).toContainText('13 تمرين جاهز');
    expect(errors).toEqual([]);
  });

  test('بدء مباراة في النص: يقف فورًا، وما اكتمل محفوظ، والباقي ينتظر بعدده', async ({ page }) => {
    await setOpponent(page, { positions, analysisDelay: 12 });
    await openScreen(page, MISTAKES);
    await button(page, 'حلّلها').click();
    await expect(row(page)).toContainText('2 من 3', { timeout: 15_000 });
    await button(page, 'خروج').click();
    await startGame(page, 'free');
    await expect(page.locator('.board')).toBeVisible();
    await page.waitForTimeout(100);
    const stopped = (await analyzedPositions(page)).length;
    await page.waitForTimeout(500);
    expect((await analyzedPositions(page)).length).toBe(stopped);
    expect((await saved(page)).map(({ id }) => id)).toEqual([C.id]);
    await button(page, 'خروج').click();
    // عنده تمارين جاهزة الآن: زرها كما هو، والباقي في «مبارياتي»
    await button(page, /^ألغاز/).click();
    await page.getByRole('tab', { name: 'غلطاتي' }).click();
    await expect(button(page, 'درّبني على غلطاتي')).toBeEnabled();
    await expect(button(page, 'حلّلها')).toHaveCount(0);
    await button(page, 'خروج').click();
    await button(page, 'مبارياتي').click();
    await expect(page.locator('.tally')).toContainText('عندك مباراتين ما تحللت');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'حلّلها').click();
    await expect(page.locator('.tally')).toContainText('أحلل مبارياتك: 1 من 2');
    await expect(page.locator('.tally .tally-row strong').first()).toBeVisible({ timeout: 20_000 });
    await expect(button(page, 'حلّلها')).toHaveCount(0, { timeout: 20_000 });
    expect(await saved(page)).toHaveLength(3);
  });

  test('المحرك تعطل: يقولها، والضغط ثانية يكمل', async ({ page }) => {
    await setOpponent(page, { positions, analysisFailures: 2 });
    await openScreen(page, MISTAKES);
    await button(page, 'حلّلها').click();
    await expect(row(page)).toContainText('ما قدرت أكمّل التحليل. جرّب مرة ثانية');
    await button(page, 'حلّلها').click();
    await expect(row(page)).toContainText('13 تمرين جاهز', { timeout: 20_000 });
  });
});

test.describe('مباراة وحدة، والباقي محلل ولا شيء جاهز', () => {
  const clean = withId(DRAWN, 0);
  test.use({ storageState: savedState(CHOICES, [clean, C], analysesOf([clean]).map((one) => ({ ...one, mistakes: { version: MISTAKES_VERSION, list: [] } }))) });
  test('بصيغة المفرد', async ({ page }) => {
    await setOpponent(page, { positions });
    await openScreen(page, MISTAKES);
    await expect(row(page)).toContainText('عندك مباراة وحدة ما تحللت');
    await expect(button(page, 'حلّلها')).toBeEnabled();
  });
});

test.describe('ناقصة ومتروكة فقط', () => {
  const left: GameRecord = { ...withId(UNFINISHED, 5), abandoned: true };
  test.use({ storageState: savedState(CHOICES, [left, UNFINISHED]) });
  test('ليست منتهية: «تطلع من مبارياتك بعد ما تلعب»', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, MISTAKES);
    await expect(row(page)).toContainText('تطلع من مبارياتك بعد ما تلعب');
    await expect(button(page, 'درّبني على غلطاتي')).toBeDisabled();
  });
});

/** النقلة دورك ودوره معًا، بالعدّ نفسه في كل شاشة. */
for (const [name, playerColor] of [
  ['بالأبيض', 'w'],
  ['بالأسود', 'b'],
] as const) {
  for (const [plies, text] of [
    [1, 'نقلة وحدة'],
    [2, 'نقلة وحدة'],
    [3, 'نقلتين'],
    [19, '10 نقلات'],
    [20, '10 نقلات'],
  ] as const) {
    test.describe(`عدد النقلات ${name}، ${plies}`, () => {
      const moves = UNFINISHED.moves.slice(0, plies);
      const open: GameRecord = { ...UNFINISHED, playerColor, moves };
      const left: GameRecord = { ...withId(open, 6), abandoned: true };
      // تعادل: استسلام بهذا القصر يلغيها، فلا نتيجة لها
      const done: GameRecord = { ...withId(open, 7), outcome: { winner: null, reason: 'repetition' } };
      test.use({ storageState: savedState(CHOICES, [left, done, open]) });
      test('الرئيسية و«تركتها» والنتيجة و«عندك مباراة ناقصة»: نفس العدد', async ({ page }) => {
        expect(new Game(moves).position.outcome).toBeNull();
        await setOpponent(page, {});
        await openScreen(page, '/');
        await expect(button(page, RESUME.free)).toContainText(`ضد أبو صالح، ${text}`);
        await openScreen(page, '/games');
        await expect(page.locator('.games-title--left')).toHaveText(`تركتها بعد ${text}`);
        await openScreen(page, `/result?game=${done.id}`);
        await expect(page.locator('.result-title p').first()).toHaveText(`${text}، تدريب هادي`);
        await button(page, 'لعبة جديدة').click();
        await expect(page.locator('.result-lesson')).toContainText(`ضد أبو صالح، ${text}.`);
      });
    });
  }
}
