import type { Page } from '@playwright/test';
import { dayOf } from '../../src/coach/drills/schedule';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { analysesOf, linesOf, LONG_WHITE, UNFINISHED, USER_A, USER_B, USER_C, WON } from '../games';
import { readEverything } from './database';
import { analyzedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';
import { screenPath } from './urls';

/** مكان «درّبني على غلطاتي»: تبويب «غلطاتي» في «ألغاز»، ونهاية المباراة، و«أكثر أخطائك» في «مبارياتي». */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const drill = (page: Page) => button(page, 'درّبني على غلطاتي');
const row = (page: Page) => page.locator('.drill-offer');
const CHOICES = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
const withId = (game: GameRecord, n: number, change: Partial<GameRecord> = {}): GameRecord => ({
  ...game,
  id: `00000000-0000-4000-8000-00000000020${n}`,
  startedAt: `2026-12-2${n}T10:00:00.000Z`,
  ...change,
});
const THREE = [withId(USER_A, 1), withId(USER_B, 2), withId(USER_C, 3)];
const NOW = new Date(2026, 11, 30, 12);
const keyAt = (game: GameRecord, ply: number) =>
  new Game(game.moves.slice(0, ply)).position.fen.split(' ').slice(0, 4).join(' ');

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
async function openTab(page: Page) {
  await page.clock.setFixedTime(NOW);
  await setOpponent(page, {});
  await openScreen(page, '/puzzles?tab=mistakes');
}

test.describe('«غلطاتي»، ومباريات محللة', () => {
  const games = [...THREE, { ...UNFINISHED, mode: 'training' as const, training: { stops: [], questions: [] } }];
  test.use({ storageState: savedState(CHOICES, games, analysesOf(THREE)) });
  test('العدد والزر، بلا تمرير، ولا شيء ناقص', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openTab(page);
    await expect(row(page)).toContainText('13 تمرين جاهز');
    await expect(drill(page)).toBeEnabled();
    for (const name of ['متدرجة', 'غلطاتي', 'كمّل الفوز']) {
      await expect(page.getByRole('tab', { name })).toBeInViewport({ ratio: 1 });
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/home-drills.png` });
    // الرئيسية قبلها: لا شيء ناقص، بلا تمرير
    await button(page, 'خروج').click();
    for (const name of ['مبارياتي', 'الإعدادات']) await expect(button(page, name)).toBeVisible();
    for (const name of [/^كمّل التدريب/, /^تدريب/, /^ألغاز/, /^مصنّف/]) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.locator('.skill')).toHaveCount(3);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const before = await page.locator('.home-points').textContent();
    await button(page, /^ألغاز/).click();
    await page.getByRole('tab', { name: 'غلطاتي' }).click();
    await drill(page).click();
    await expect.poll(() => screenPath(page.url())).toBe('/drills');
    await expect(page.locator('.drill-count')).toHaveText('1 من 5');
    // لا نقاط ولا مهارات من التمارين
    await page.locator('[data-square="f6"]').click();
    await page.locator('[data-square="b2"]').click();
    await button(page, 'التالي').click();
    await button(page, 'خروج').click();
    await expect(row(page)).toContainText('12 تمرين جاهز');
    await button(page, 'خروج').click();
    await expect(page.locator('.home-points')).toHaveText(before ?? '');
    expect(errors).toEqual([]);
  });
});

test.describe('«غلطاتي» بلا مباريات', () => {
  test('معطّل والسبب جنبه', async ({ page }) => {
    await openTab(page);
    await expect(row(page)).toContainText('تطلع من مبارياتك بعد ما تلعب');
    await expect(drill(page)).toBeDisabled();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  });
});

test.describe('كلها تنتظر', () => {
  const due = dayOf(new Date(2027, 0, 2, 12));
  const drills = [15, 23, 29, 31].map((ply) => ({
    key: keyAt(USER_A, ply),
    streak: 1,
    due,
    last: dayOf(NOW),
    games: [THREE[0]?.id ?? ''],
  }));
  test.use({ storageState: savedState(CHOICES, THREE.slice(0, 1), analysesOf(THREE.slice(0, 1)), { drills }) });
  test('معطّل، ومتى يرجع أقربها', async ({ page }) => {
    await openTab(page);
    await expect(row(page)).toContainText('أقربها يرجع لك بعد 3 أيام');
    await expect(drill(page)).toBeDisabled();
  });
});

test.describe('مباراة لم تُحلل', () => {
  test.use({ storageState: savedState(CHOICES, THREE) });
  test('لا تُحسب، ولا يبدأ تحليلها وحده', async ({ page }) => {
    await openTab(page);
    await expect(row(page)).toContainText('عندك 3 مباريات ما تحللت');
    expect(await analyzedPositions(page)).toEqual([]);
  });
});

test.describe('نهاية المباراة', () => {
  // أضيق حالة: مصنفة في أول 10 بسطري النقاط، وأطول درس
  const game = withId(LONG_WHITE, 4, { mode: 'rated' });
  test.use({ storageState: savedState(CHOICES, [...THREE, game], analysesOf(THREE)) });
  test('بعد التحليل: كم تمرين جديد، بلا تمرير', async ({ page }, info) => {
    await page.clock.setFixedTime(NOW);
    const all = linesOf(LONG_WHITE);
    await setOpponent(page, { analysis: all });
    await openScreen(page, '/result');
    await expect(page.locator('.result-drills')).toHaveText(/^صار عندك \d+ تمارين جديدة من هذي المباراة$/, {
      timeout: 20_000,
    });
    await expect(page.locator('.result-lesson')).toContainText('افتح نافذة لملكك. بيدقك من h2 إلى h3');
    await expect(page.locator('.result-unsettled')).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/result-drills.png` });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('قبل اكتماله لا شيء', async ({ page }) => {
    await setOpponent(page, { analysis: linesOf(LONG_WHITE).slice(0, 12) });
    await openScreen(page, '/result');
    await expect(page.getByText('12 من 53 موقف')).toBeVisible();
    await expect(page.locator('.result-drills')).toHaveCount(0);
  });
});

test.describe('مباراة بلا غلطات', () => {
  const clean = withId(WON, 5, { moves: WON.moves.slice(0, 8), outcome: { winner: 'b', reason: 'resignation' } });
  const line = (uci: string) => [{ score: { cp: 0 }, pv: [uci] }];
  test.use({ storageState: savedState(CHOICES, [clean]) });
  test('لا سطر، و«غلطاتي» تقول ليش', async ({ page }) => {
    await setOpponent(page, { analysis: [...clean.moves.map(line), line('a2a3')] });
    await openScreen(page, '/result');
    await expect(page.locator('.result-table')).toBeVisible();
    await expect(page.locator('.result-drills')).toHaveCount(0);
    await openScreen(page, '/puzzles?tab=mistakes');
    await expect(row(page)).toContainText('ما لقيت غلطة تصلح تمرين');
  });
});

test.describe('أكثر أخطائك', () => {
  // 20 مباراة: 18 من مباريات المستخدم مكررة، فالاتجاه يظهر والمواقف لا تتكرر
  const many = Array.from({ length: 20 }, (_, i): GameRecord => {
    const game = [USER_A, USER_B, USER_C][i % 3] as GameRecord;
    return {
      ...game,
      id: `00000000-0000-4000-8000-0000000003${String(i).padStart(2, '0')}`,
      startedAt: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    };
  });
  test.use({ storageState: savedState(CHOICES, many, analysesOf(many)) });
  test('أعلى ثلاثة واتجاهها، و«تدرّب عليها» من سببها وحده، ولا يُحفظ عدّاد', async ({ page }, info) => {
    await page.clock.setFixedTime(NOW);
    await setOpponent(page, {});
    await openScreen(page, '/games');
    const tally = page.locator('.tally');
    await expect(tally.getByRole('heading')).toHaveText('أكثر أخطائك من آخر 20 مباراة محللة', {
      timeout: 30_000,
    });
    await expect(tally.locator('.tally-row')).toHaveCount(3);
    await expect(tally.locator('.tally-row').first()).toHaveText(/مرة في \d+ مباراة.*آخر 10 مباريات \d+، وقبلها \d+/);
    await expect(tally).toContainText('ما ثبت لها سبب واحد.');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/tally.png` });
    expect(await readEverything(page)).not.toMatch(/tally|"times":\d/);
    await expect(page.locator('.games-row')).toHaveCount(20);

    const name = (await tally.locator('.tally-row strong').first().textContent()) ?? '';
    expect(['تركت قطعة بلا حماية', 'تركت التهديد', 'خسرت بيدق']).toContain(name);
    await tally.getByRole('button', { name: 'تدرّب عليها' }).first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get('kind')).not.toBeNull();
    // موقفان فقط لكل سبب، مهما تكررت المباراة
    await expect(page.locator('.drill-count')).toHaveText('1 من 2');
  });
});

test.describe('أقل من 3 مباريات محللة', () => {
  test.use({ storageState: savedState(CHOICES, THREE.slice(0, 2), analysesOf(THREE.slice(0, 2))) });
  test('يقول العب، ولا أعداد', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, '/games');
    await expect(page.locator('.tally')).toContainText('العب كم مباراة وأقول لك.');
    await expect(page.locator('.tally-row')).toHaveCount(0);
  });
});

test.describe('سطر التمارين في نهاية المباراة، على كل ارتفاع', () => {
  const HEIGHTS = { phone: [664, 700, 720, 750, 780, 812, 844, 896], desktop: [650, 690, 710, 730, 768, 800, 850, 950, 1100, 1310] };
  for (const [name, game] of [
    ['حرة بأطول درس', LONG_WHITE],
    ['مصنفة بسطري النقاط', { ...LONG_WHITE, mode: 'rated' }],
    ['بلا سبب مثبت', WON],
  ] as [string, GameRecord][]) {
    test.describe(name, () => {
      test.use({ storageState: savedState(CHOICES, [game], analysesOf([game])) });
      test('لا تمرير', async ({ page, isMobile }, info) => {
        test.skip(!['iphone-844', 'desktop-1280'].includes(info.project.name));
        await setOpponent(page, {});
        await openScreen(page, '/result');
        await expect(page.locator('.result-drills')).toBeVisible({ timeout: 15_000 });
        const over: string[] = [];
        for (const height of isMobile ? HEIGHTS.phone : HEIGHTS.desktop) {
          await page.setViewportSize({ width: isMobile ? 390 : Math.max(1280, Math.round(height * 1.9)), height });
          await page.waitForTimeout(80);
          const extra = await overflow(page);
          if (extra > 0) over.push(`${height}: ${extra}`);
        }
        expect(over).toEqual([]);
      });
    });
  }
});
