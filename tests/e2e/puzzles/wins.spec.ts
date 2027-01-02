import type { Page } from '@playwright/test';
import { Game } from '../../../src/engine/game';
import type { PositionLines } from '../../../src/engine/stockfish/lines';
import { analysesOf, GAME_LINES, linesOf, UNFINISHED, WON } from '../../games';
import { maiaRequests, savedState, setOpponent, expect, test } from '../fixtures';
import { readDatabase, readDrills, readPractice } from '../database';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, RESUME, watchErrors } from '../inspect';
import { board, button, C, count, inDays, NOW, QUICK, says, STALEMATE_PLY, tapMove } from './puzzles';

/** مباراة المستخدم ج: 44.Kg3 جمود وهو فايز. قبلها كش مات في نقلتين: 44.Qg6+ Ke7 45.Qg7 مثلًا. */
const START = C.moves.slice(0, STALEMATE_PLY);
const lines = linesOf(C)[STALEMATE_PLY] ?? [];
const BEST = lines[0]?.pv ?? [];
const at = (moves: readonly string[]) => new Game([...START, ...moves]).position.fen;
const FEN = at([]);
const title = (page: Page) => page.locator('.play-slot-title');
const recordOf = async (page: Page) => (await readPractice(page)).find(({ key }) => key === `win:${C.id}`);
const open = async (page: Page, path = '/puzzles?tab=wins') => {
  await page.clock.setFixedTime(NOW);
  await openScreen(page, path);
};
/** يفتح الموقف وينتظره: قبله رقعة البداية. */
const enter = async (page: Page, path = '/puzzles/win') => {
  await open(page, path);
  await expect(board(page)).toHaveAttribute('data-fen', FEN);
};
const PLAN = { probes: { [FEN]: lines } as Record<string, PositionLines>, replyTo: { [at(BEST.slice(0, 1))]: BEST[1] ?? '' } };

test.describe('مباراة تعادلت وأنا فايز', () => {
  test.use({ storageState: savedState(QUICK, [C, WON], analysesOf([C, WON])) });

  test('ضياع بسببه، وإعادة، ثم فوز: 7 أيام. ولا مباراة ولا نقاط ولا تمارين', async ({ page }, info) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `screenshots/${info.project.name}/win-${name}.png` });
    await setOpponent(page, PLAN);
    await open(page);
    await expect(page.getByRole('tabpanel')).toContainText('موقف كنت فايز فيه');
    const before = await readDatabase(page);
    await button(page, 'كمّلها').click();
    await expect(board(page)).toHaveAttribute('data-fen', FEN);
    await expect(says(page)).toHaveText(/^عندك .+ زيادة\. انتبه من الجمود\.$/);
    const place = await board(page).boundingBox();
    const steady = async () => {
      expect(await board(page).boundingBox()).toEqual(place);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      const over = await page.evaluate(() => {
        const fit = document.querySelector('.fit');
        return [document.documentElement.scrollHeight - innerHeight, (fit?.scrollHeight ?? 0) - (fit?.clientHeight ?? 0)];
      });
      expect(over.every((extra) => extra <= 0)).toBe(true);
    };
    await steady();
    await shot('start');

    await tapMove(page, 'f2g3');
    await expect(title(page)).toHaveText('ضاع الفوز هنا');
    await expect(says(page)).toHaveText('ما بقى لي ولا نقلة وأنا مو في كش. هذي جمود وتعادل.');
    await expect(page.getByText('باقي لك 3 إعادات')).toBeVisible();
    await steady();
    await shot('lost');
    await expect.poll(() => recordOf(page)).toMatchObject({ streak: 0, due: inDays(1), clean: false, level: null });

    await button(page, 'أعد من هنا').click();
    await expect(board(page)).toHaveAttribute('data-fen', FEN);
    await tapMove(page, BEST[0] ?? '');
    await expect(board(page)).toHaveAttribute('data-fen', at(BEST.slice(0, 2)));
    await expect(says(page)).toHaveText('كمّلها إلى كش المات.');
    await steady();
    await shot('playing');
    await tapMove(page, BEST[2] ?? '');
    await expect(title(page)).toHaveText('كملتها');
    await expect(page.getByText('يرجع لك بعد 7 أيام')).toBeVisible();
    await steady();
    await shot('won');
    await expect.poll(() => recordOf(page)).toMatchObject({ kind: 'win', due: inDays(7), clean: false });

    expect(await readDatabase(page)).toEqual(before);
    expect(await readDrills(page)).toEqual([]);
    // الخصم بقوة مباراته، من الموقف نفسه
    const asked = (await maiaRequests(page)).flatMap((request) => (request.type === 'evaluate' ? [request.input.fen] : []));
    expect(asked).toEqual([at(BEST.slice(0, 1))]);
    await button(page, 'خلصنا').click();
    await expect(page.getByRole('tabpanel')).toContainText('أقربها يرجع لك بعد 7 أيام');

    // قبل موعده لا يرجع، وفي موعده يرجع
    await page.clock.setFixedTime(new Date(2027, 0, 5, 9));
    await reloadScreen(page);
    await expect(page.getByRole('tabpanel')).toContainText('أقربها يرجع لك بكرة');
    await page.clock.setFixedTime(new Date(2027, 0, 6, 9));
    await reloadScreen(page);
    await expect(button(page, 'كمّلها')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ثلاث إعادات ثم يوريني الخط، ويرجع بكرة', async ({ page }, info) => {
    await setOpponent(page, PLAN);
    await enter(page);
    for (const left of ['3 إعادات', 'إعادتين', 'إعادة وحدة']) {
      await tapMove(page, 'f2g3');
      await expect(page.getByText(`باقي لك ${left}`)).toBeVisible();
      await button(page, 'أعد من هنا').click();
    }
    await tapMove(page, 'f2g3');
    await expect(says(page)).toHaveText('الأفضل كان الوزير إلى g6: كش مات في نقلتين.');
    await expect(page.locator('.arrow--best')).toHaveCount(1);
    await expect(button(page, 'أعد من هنا')).toHaveCount(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/win-answer.png` });
    await button(page, 'ورّني وش يصير').click();
    await expect(count(page)).toHaveText('1 من 3');
    await expect(count(page)).toHaveText('3 من 3', { timeout: 10_000 });
    await button(page, 'ارجع للجواب').click();
    await button(page, 'خلصنا').click();
    await expect(page.getByRole('tabpanel')).toContainText('أقربها يرجع لك بكرة');
    expect(await recordOf(page)).toMatchObject({ streak: 0, due: inDays(1) });
  });

  test('الخروج في النص لا يُحسب شيئًا، والتحديث يبدأ من الموقف', async ({ page }) => {
    await setOpponent(page, PLAN);
    await enter(page, `/puzzles/win?game=${C.id}`);
    await tapMove(page, BEST[0] ?? '');
    await expect(board(page)).toHaveAttribute('data-fen', at(BEST.slice(0, 2)));
    await reloadScreen(page);
    await expect(board(page)).toHaveAttribute('data-fen', FEN);
    await tapMove(page, BEST[0] ?? '');
    await button(page, 'خروج').click();
    await expect(button(page, 'كمّلها')).toBeVisible();
    expect(await readPractice(page)).toEqual([]);
  });

  test('الخصم ما قدر يلعب: يقولها، والإعادة تكمل', async ({ page }) => {
    await setOpponent(page, { ...PLAN, failures: 2 });
    await enter(page);
    await tapMove(page, BEST[0] ?? '');
    await expect(title(page)).toHaveText('خصمك ما قدر يلعب');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'حاول مرة ثانية').click();
    await expect(board(page)).toHaveAttribute('data-fen', at(BEST.slice(0, 2)));
  });
});

test.describe('مباراة ناقصة، والخصم واحد لها ولـ«كمّل الفوز»', () => {
  test.use({ storageState: savedState(QUICK, [C, UNFINISHED], analysesOf([C])) });
  const [mine = '', his = '', next = '', last = ''] = GAME_LINES.sample.slice(20, 24);
  const matchAt = (count: number) => new Game(GAME_LINES.sample.slice(0, 20 + count)).position.fen;
  /** إلى الموقف ونقلة فيه، ثم خروج. waits: بعد رد الخصم، أو وهو يفكر */
  const visitWin = async (page: Page, waits: boolean) => {
    await button(page, /^ألغاز/).click();
    await page.getByRole('tab', { name: 'كمّل الفوز' }).click();
    await button(page, 'كمّلها').click();
    await expect(board(page)).toHaveAttribute('data-fen', FEN);
    await tapMove(page, BEST[0] ?? '');
    if (waits) await expect(board(page)).toHaveAttribute('data-fen', at(BEST.slice(0, 2)));
    await button(page, 'خروج').click();
    await button(page, 'خروج').click();
    await button(page, RESUME.free).click();
  };

  for (const waits of [true, false]) {
    test(`خرجت ${waits ? 'بعد رده' : 'وهو يفكر'}: المباراة تكمل، والمحرك حُمّل مرة`, async ({ page }) => {
      const errors = watchErrors(page);
      // positions: محرك التحليل يجيب عن مواقف المباراة أيضًا، وإلا علّق وراءها موقف «كمّل الفوز»
      await setOpponent(page, { ...PLAN, positions: {}, replyTo: { ...PLAN.replyTo, [matchAt(1)]: his, [matchAt(3)]: last } });
      await open(page, '/');
      await button(page, RESUME.free).click();
      await tapMove(page, mine);
      await expect(board(page)).toHaveAttribute('data-fen', matchAt(2));
      // رجوع المتصفح لا يغلق المباراة، وزر «خروج» يغلقها
      if (waits) await page.goBack();
      else await button(page, 'خروج').click();
      await visitWin(page, waits);
      await expect(board(page)).toHaveAttribute('data-fen', matchAt(2));
      await tapMove(page, next);
      await expect(board(page)).toHaveAttribute('data-fen', matchAt(4));
      expect((await maiaRequests(page)).filter(({ type }) => type === 'load')).toHaveLength(1);
      await expect.poll(async () => (await readDatabase(page)).find(({ id }) => id === UNFINISHED.id)?.moves.length).toBe(24);
      expect(await readPractice(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('لا مواقف', () => {
  test.use({ storageState: savedState(QUICK, [WON], analysesOf([WON])) });
  test('يقول من وين تطلع، والرابط المباشر لا يعلّق', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('tabpanel')).toContainText('تطلع من مباراة كنت فايز فيها وما فزت');
    await openScreen(page, '/puzzles/win');
    await expect(says(page)).toHaveText('ما فيه موقف حان وقته الحين.');
    await button(page, 'خلصنا').click();
    await expect(page).toHaveURL(/tab=wins$/);
  });
});

test.describe('مباريات ما تحللت', () => {
  test.use({ storageState: savedState(QUICK, [C]) });
  test('يعرض تحليلها، ثم يطلع الموقف', async ({ page }) => {
    await setOpponent(page, { analysis: linesOf(C) });
    await open(page);
    await expect(page.getByRole('tabpanel')).toContainText('ما تحللت');
    await button(page, 'حلّلها').click();
    await expect(button(page, 'كمّلها')).toBeVisible({ timeout: 15_000 });
  });
});
