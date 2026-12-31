import type { Page } from '@playwright/test';
import bank from '../../src/coach/placement/bank.json' with { type: 'json' };
import { answerOf, type PlacementItem } from '../../src/coach/placement/item';
import type { PlacementRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { manyGames, FORTY_MOVES, WON } from '../games';
import { measured, placement } from '../placement';
import { readDatabase, readPlacements } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, startGame, watchErrors } from './inspect';

const ITEMS = bank as unknown as PlacementItem[];
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const count = (page: Page) => page.locator('.placement-count');
const points = (page: Page) => page.locator('.home-points');

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

/** نقلة كل موقف في مباراة FORTY_MOVES، للطرفين. */
const replyTo = Object.fromEntries(
  FORTY_MOVES.map((uci, i) => [new Game(FORTY_MOVES.slice(0, i)).position.fen, uci]),
);
const QUICK = { settings: { coachStops: 4, confirmMove: false, coordinates: true }, welcomed: true };

/** الموقف المعروض الآن من سجل الاختبار. */
async function currentItem(page: Page): Promise<PlacementItem> {
  const [record] = await readPlacements(page);
  const item = ITEMS.find(({ id }) => id === record?.items[record.answers.length]);
  if (!item) throw new Error('لا موقف حالي');
  return item;
}

/** لا أثر للصح والغلط أثناء الاختبار. */
const noVerdict = (page: Page) =>
  expect(page.locator('main')).not.toContainText(/صح عليك|غلط|أحسن منها|الأفضل/);

test.describe('أول مرة', () => {
  test.use({ storageState: savedState({ ...QUICK, welcomed: false }) });

  test('من أول دخول إلى أول مصنفة: 8 مواقف، ثم 20 نقلة، ثم النتيجة والمراجعة', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const errors = watchErrors(page);
    const shot = (name: string) =>
      page.screenshot({ path: `screenshots/${info.project.name}/placement-${name}.png` });
    await setOpponent(page, { replyTo });
    await openScreen(page, '/');
    await button(page, /^اعرف مستواي/).click();
    await expect(page.getByRole('heading', { name: 'كم تلعب شطرنج؟' })).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await shot('start');
    await button(page, /^ألعب أحيانًا/).click();

    for (let n = 1; n <= 8; n += 1) {
      await expect(count(page)).toHaveText(`${n} من 8`);
      await expect(button(page, 'ما أدري، التالي')).toBeEnabled();
      await noVerdict(page);
      const item = await currentItem(page);
      const color = item.fen.split(' ')[1] === 'w' ? 'بالأبيض' : 'بالأسود';
      await expect(page.getByRole('heading', { level: 2 })).toContainText(color);
      // الأول «ما أدري»، والثاني غلط، والباقي صح
      const legal = new Game([], item.fen).position.legal;
      const wrong = legal.find(({ uci, promotion }) => uci !== answerOf(item) && !promotion);
      if (n === 1) await button(page, 'ما أدري، التالي').click();
      else await tapMove(page, n === 2 ? (wrong?.uci ?? '') : answerOf(item));
      const [record] = await readPlacements(page);
      expect(record?.answers).toHaveLength(n);
      if (n === 3) {
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await shot('position');
        // إغلاق في نص المواقف
        await reloadScreen(page);
        await expect(count(page)).toHaveText('4 من 8');
      }
    }

    for (let n = 1; n <= 20; n += 1) {
      await expect(page.getByText('دورك')).toBeVisible();
      await expect(page.getByText(`نقلتك ${n} من 20`)).toBeVisible();
      if (n === 8) {
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await shot('game');
        // خروج في نص المباراة، وخانة «مصنّف» ترجّعك لمكانك
        await button(page, 'خروج').click();
        await button(page, /^مصنّف/).click();
        await expect(page.getByText(/واقف عند المباراة القصيرة/)).toBeVisible();
        await button(page, 'كمّله').click();
        await expect(page.getByText('دورك')).toBeVisible();
      }
      await tapMove(page, FORTY_MOVES[(n - 1) * 2] ?? '');
    }

    await expect(page.getByText('هذا تقدير أولي، والمصنفة هي اللي تضبطه.')).toBeVisible();
    await expect(points(page)).toHaveText(/^\d+؟$/);
    const shown = Number((await points(page).textContent())?.replace('؟', ''));
    expect(Math.abs(shown - 900)).toBeLessThanOrEqual(200);
    await expect(page.getByText('باقي 10 مباريات ويثبت رقمك')).toBeVisible();
    await expect(page.locator('.placement-skills')).toContainText(/حليت \d من 3/);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await shot('result');
    await reloadScreen(page);
    await expect(points(page)).toHaveText(`${shown}؟`);

    await button(page, 'راجع المواقف').click();
    for (let n = 1; n <= 8; n += 1) {
      await expect(count(page)).toHaveText(`${n} من 8`);
      const title = n === 1 ? 'ما جاوبت' : n === 2 ? 'فيه أحسن منها' : 'صح عليك';
      await expect(page.locator('.placement-verdict h2')).toHaveText(title);
      await expect(page.locator('.placement-verdict p').last()).not.toBeEmpty();
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      if (n === 2) await shot('review');
      await button(page, n < 8 ? 'التالي' : 'خلصنا').click();
    }

    await button(page, 'ابدأ أول مصنفة').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('مصنفة');
    await expect(page.locator('.player-row')).toContainText(`${shown}؟`);
    // المباراة القصيرة ليست من مبارياتك
    expect((await readDatabase(page)).filter(({ mode }) => mode !== 'rated')).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('تصنيف مكتوب: من 400 إلى 2000 فقط', async ({ page }) => {
    await openScreen(page, '/test');
    await button(page, /^أعرف تصنيفي/).click();
    const input = page.getByLabel('تصنيفك');
    await input.fill('300');
    await button(page, 'ابدأ').click();
    await expect(page.locator('.is-refused')).toHaveText('اكتب رقم من 400 إلى 2000');
    await input.fill('1350');
    await button(page, 'ابدأ').click();
    await expect(count(page)).toHaveText('1 من 8');
    const [record] = await readPlacements(page);
    expect(record).toMatchObject({ chosen: 1350, answers: [], game: { strength: 1400 } });
  });
});

test.describe('التأكيد شغّال', () => {
  test.use({ storageState: savedState({ welcomed: true }) });

  test('«العبها» و«رجّعها»، و«ما أدري» موجود معهما، والرقعة لا تتحرك', async ({ page }) => {
    await openScreen(page, '/test');
    await button(page, /^جديد/).click();
    await expect(count(page)).toHaveText('1 من 8');
    const place = await page.locator('.board').boundingBox();
    const item = await currentItem(page);
    await tapMove(page, answerOf(item));
    await expect(button(page, 'العبها')).toBeVisible();
    await expect(button(page, 'ما أدري، التالي')).toBeVisible();
    expect(await page.locator('.board').boundingBox()).toEqual(place);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'رجّعها').click();
    await expect(page.getByText(/ما نقول لك الصح/)).toBeVisible();
    await tapMove(page, answerOf(item));
    await button(page, 'العبها').click();
    await expect(count(page)).toHaveText('2 من 8');
  });
});

test.describe('لاعب من قبل الخطوة 7', () => {
  const games = [WON, ...manyGames(5).map((game) => ({ ...game, id: `old-${game.id}` }))];
  test.use({ storageState: savedState({ welcomed: true }, games, [], { version: 2 }) });

  test('مبارياته كما هي، والاختبار معروض في «مصنّف» بلا إجبار', async ({ page }) => {
    await openScreen(page, '/');
    await expect(points(page)).toHaveText('700؟');
    await button(page, /^مصنّف/).click();
    await expect(button(page, 'اعرف مستواي')).toBeVisible();
    await button(page, 'خروج').click();
    const byId = (all: { id: string }[]) => [...all].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(await readDatabase(page))).toEqual(byId(games));
    await startGame(page, 'free');
    await expect(page.locator('.board')).toBeVisible();
    expect(await readPlacements(page)).toEqual([]);
  });
});

test.describe('إعادة الاختبار', () => {
  const first = measured('first', '2026-12-02T10:00:00.000Z', 900);
  const again: PlacementRecord = {
    ...measured('again', '2026-12-20T10:00:00.000Z', 1040),
    items: ITEMS.slice(0, 8).map(({ id }) => id),
    answers: ITEMS.slice(0, 8).map((item) => answerOf(item)),
  };
  const rated = manyGames(10).map((game, i) => ({
    ...game,
    mode: 'rated' as const,
    startedAt: `2026-12-${String(i + 5).padStart(2, '0')}T09:00:00.000Z`,
  }));

  test.describe('بعد 10 مصنفات', () => {
    test.use({ storageState: savedState({ welcomed: true }, rated, [], { placements: [first] }) });
    test('تُعرض للمقارنة', async ({ page }) => {
      await openScreen(page, '/rated');
      await expect(page.getByText('لعبت 10 مصنفة بعد اختبارك. قارن نفسك')).toBeVisible();
      await button(page, 'اختبار جديد').click();
      await expect(page.getByRole('heading', { name: 'كم تلعب شطرنج؟' })).toBeVisible();
    });
  });

  test.describe('انتهت', () => {
    test.use({
      storageState: savedState({ welcomed: true }, rated, [], { placements: [first, again] }),
    });
    test('تقارنك بنفسك ولا تغيّر نقاطك', async ({ page }) => {
      await openScreen(page, '/');
      const before = await points(page).textContent();
      await openScreen(page, '/rated');
      await expect(page.locator('.rated-test')).toHaveCount(0);
      await openScreen(page, '/test?result=again');
      await expect(points(page)).toHaveText('1040');
      await expect(page.getByText('الاختبار اللي قبله: 900')).toBeVisible();
      await expect(page.getByText(`نقاطك ${before} تبقى كما هي`)).toBeVisible();
      await expect(button(page, 'العب مصنفة')).toBeVisible();
    });
  });
});

test.describe('فشل المحرك في الحساب', () => {
  const almost = placement({
    items: ITEMS.slice(0, 8).map(({ id }) => id),
    answers: ITEMS.slice(0, 8).map(() => null),
    game: { ...placement().game, moves: FORTY_MOVES.slice(0, 38) },
  });
  test.use({ storageState: savedState(QUICK, [], [], { placements: [almost] }) });

  test('رسالة وزر، ولا يضيع شيء', async ({ page }) => {
    await setOpponent(page, { replyTo, failures: 2 });
    await openScreen(page, '/test');
    await tapMove(page, FORTY_MOVES[38] ?? '');
    await expect(page.getByText('ما قدرنا نحسب مستواك')).toBeVisible();
    await button(page, 'حاول مرة ثانية').click();
    await expect(page.getByText('هذا تقدير أولي، والمصنفة هي اللي تضبطه.')).toBeVisible();
  });
});
