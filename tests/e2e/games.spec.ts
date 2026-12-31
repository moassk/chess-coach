import type { Page } from '@playwright/test';
import { outcomeText } from '../../src/coach/outcome';
import { reviewGame } from '../../src/coach/gameReview';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, linesOf, LOST, manyGames, UNFINISHED, USER_A, USER_C, WON } from '../games';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, watchErrors } from './inspect';
import { screenPath } from './urls';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rows = (page: Page) => page.locator('.games-row');
const dated = (game: GameRecord, day: number): GameRecord => ({
  ...game,
  id: `00000000-0000-4000-8000-0000000007${String(day).padStart(2, '0')}`,
  startedAt: `2026-11-${String(day).padStart(2, '0')}T09:00:00.000Z`,
});

const OLDEST = dated(WON, 3);
const MIDDLE = dated(LOST, 9);
const NEWEST = dated(USER_C, 21);

test.describe('«مبارياتي»', () => {
  // أقدم مباراة بلا تحليل محفوظ، والناقصة لا تظهر
  test.use({
    storageState: savedState(
      { welcomed: true },
      [MIDDLE, OLDEST, NEWEST, UNFINISHED],
      analysesOf([MIDDLE, NEWEST]),
    ),
  });

  test('الأحدث أولًا، بنتيجتها ومدربها وقوته وتاريخها ودقتها', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openScreen(page, '/');
    await button(page, 'مبارياتي').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('مبارياتي');
    await expect(rows(page)).toHaveCount(3);
    const accuracy = (game: GameRecord) => {
      const review = reviewGame(game.moves, linesOf(game), game.playerColor);
      return `${review.summary[game.playerColor].accuracy}%`;
    };
    for (const [i, game, coach, date] of [
      [0, NEWEST, 'أبو صالح 700', '21 نوفمبر'],
      [1, MIDDLE, 'نورة 1300', '9 نوفمبر'],
      [2, OLDEST, 'أبو صالح 900', '3 نوفمبر'],
    ] as const) {
      const row = rows(page).nth(i);
      if (!game.outcome) throw new Error('مباراة ناقصة');
      await expect(row).toContainText(outcomeText(game.outcome, game.playerColor));
      await expect(row).toContainText(`${coach}، ${date}`);
      if (game === OLDEST) await expect(row.locator('.games-accuracy')).toHaveCount(0);
      else await expect(row.locator('.games-accuracy')).toContainText(accuracy(game));
    }
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/games.png` });
    expect(errors).toEqual([]);
  });

  test('الضغط يفتح نتيجتها ثم مناقشتها، و«خروج» يرجع للقائمة', async ({ page }) => {
    await openScreen(page, '/games');
    await rows(page).nth(1).click();
    await expect.poll(() => screenPath(page.url())).toBe('/result');
    await expect(page.getByRole('heading', { name: 'خسرت بكش مات' })).toBeVisible();
    await button(page, 'حلّل المباراة').click();
    await expect.poll(() => screenPath(page.url())).toBe('/review');
    await expect(page.locator('.talk p')).toHaveText(/^خسرت بكش مات بعد 39 نقلة/);
    // تبديل العرض والتنقل يبقيان على المباراة نفسها، وبعد التحديث أيضًا
    await button(page, 'التالي').click();
    await reloadScreen(page);
    await expect(page).toHaveURL(new RegExp(`game=${MIDDLE.id}`));
    await button(page, 'خروج').click();
    await expect.poll(() => screenPath(page.url())).toBe('/games');
    await button(page, 'خروج').click();
    await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
  });

  test('مباراة قديمة غير محللة تُحلل عند فتحها، ثم تظهر دقتها', async ({ page }) => {
    await setOpponent(page, { analysis: linesOf(WON) });
    await openScreen(page, '/games');
    await rows(page).nth(2).click();
    await expect(page.getByRole('table')).toBeVisible();
    await button(page, 'خروج').click();
    await expect(rows(page).nth(2).locator('.games-accuracy')).toContainText('76%');
  });

  test('رابط لمباراة محذوفة أو ناقصة يفتح آخر مباراة', async ({ page }) => {
    for (const id of ['لا-توجد', UNFINISHED.id]) {
      await openScreen(page, `/result?game=${id}`);
      await expect(page.getByRole('heading', { name: 'تعادل بالجمود' })).toBeVisible();
    }
  });
});

test.describe('50 مباراة', () => {
  const games = [...manyGames(50), UNFINISHED];
  test.use({ storageState: savedState({ welcomed: true }, games) });
  test('القائمة تتمرر داخل مكانها، والسجلات كما هي', async ({ page }) => {
    await openScreen(page, '/games');
    await expect(rows(page)).toHaveCount(50);
    // «أكثر أخطائك» يكبر لما يكتمل حسابه، فتنزل القائمة تحته. التمرير بعده
    await expect(page.locator('.tally-waiting')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(overflow).toBe(0);
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page).last()).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'خروج')).toBeInViewport({ ratio: 1 });
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    const byId = (all: GameRecord[]) => [...all].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(await readDatabase(page))).toEqual(byId(games));
  });
});

test.describe('بلا مباريات', () => {
  test('القائمة الفاضية تقول ذلك', async ({ page }) => {
    await openScreen(page, '/games');
    await expect(page.getByText('ما عندك مباراة منتهية للحين.')).toBeVisible();
  });
});

test.describe('نسخة احتياطية', () => {
  test.use({
    storageState: savedState({ welcomed: true }, [USER_A], analysesOf([USER_A])),
  });
  const file = (version: number, games: GameRecord[]) =>
    JSON.stringify({
      app: 'chess-coach',
      version,
      savedAt: '2026-12-27T17:30:00.000Z',
      choices: {
        coachId: 'noura',
        strengths: {},
        // كما كتبه الإصدار 1، قبل «كلام المدرب»
        settings: { coachStops: 4, confirmMove: true, coordinates: true },
        welcomed: true,
      },
      games,
    });
  const choose = (page: Page, text: string) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'نسخة.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });

  test('نسخة قديمة تُسترجع وتظهر في القائمة، وأجوبة المراجعة ترجع من الجديدة', async ({ page }) => {
    await openScreen(page, '/settings');
    await choose(page, file(1, manyGames(12)));
    // واحدة منها بمعرّف المباراة الموجودة، فتبقى الموجودة
    await expect(page.getByText(/^رجعت 11 مباراة/)).toBeVisible();
    await openScreen(page, '/games');
    await expect(rows(page)).toHaveCount((await readDatabase(page)).length);

    // المباراة نفسها موجودة بلا أجوبة، والملف فيه أجوبتها
    const answers = [{ n: 8, intent: 'missed-threat' as const }];
    await openScreen(page, '/settings');
    await choose(page, file(2, [{ ...USER_A, answers }]));
    await expect(page.getByText(/^رجعت مباراة وحدة/)).toBeVisible();
    const restored = (await readDatabase(page)).find(({ id }) => id === USER_A.id);
    expect(restored).toEqual({ ...USER_A, answers });
  });
});
