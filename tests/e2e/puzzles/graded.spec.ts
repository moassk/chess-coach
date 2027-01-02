import type { Page } from '@playwright/test';
import { whyWorks } from '../../../src/coach/puzzles/why';
import { Game } from '../../../src/engine/game';
import { Scene } from '../../../src/engine/scene';
import { fakeLines } from '../../trial';
import { analysesOf, linesOf, WON } from '../../games';
import { readDatabase, readDrills, readPractice } from '../database';
import { expect, savedState, setOpponent, test } from '../fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, watchErrors } from '../inspect';
import {
  A, BANK, board, button, count, fenAt, FOUR, inDays, LAST, MATE, NOW, practiced, QUICK, says, shownPuzzle, solve, tapMove, THREE, TWO, wrongAt,
} from './puzzles';

const MISTAKE_PLY = 31;
const mistakeFen = new Game(A.moves.slice(0, MISTAKE_PLY)).position.fen;
const mistakeBest = linesOf(A)[MISTAKE_PLY]?.[0]?.pv[0] ?? '';
const recordOf = async (page: Page, id: string) => (await readPractice(page)).find(({ key }) => key === `puzzle:${id}`);
const open = async (page: Page, path = '/puzzles') => {
  await page.clock.setFixedTime(NOW);
  await openScreen(page, path);
};
/** «ملفات البنك»: ما نزل من الموقع وفيه أول لغز. */
const watchBank = (page: Page): (() => Promise<number>) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    if (/\.js(\?|$)/.test(response.url())) bodies.push(response.text().catch(() => ''));
  });
  return async () => (await Promise.all(bodies)).filter((body) => body.includes(BANK[0]?.id ?? '-')).length;
};

test.describe('جلسة كاملة', () => {
  test.use({ storageState: savedState(QUICK, [A], analysesOf([A]), { practice: FOUR.map((puzzle) => practiced(puzzle)) }) });

  test('صح وغلط وكل تلميح ولغز من 3 نقلات وموقف من مباراتي، وإغلاق، ثم يرجع كل واحد في موعده', async ({ page }, info) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `screenshots/${info.project.name}/puzzle-${name}.png` });
    const wrong = [wrongAt(TWO, 0), wrongAt(TWO, 0, 5)] as const;
    const probes = Object.fromEntries(
      wrong.map((uci) => {
        const next = new Game([uci], TWO.fen).position;
        return [next.fen, [{ score: { cp: 300 }, pv: [next.legal[3]?.uci ?? '', next.legal[0]?.uci ?? ''] }]];
      }),
    );
    await setOpponent(page, { probes });
    await open(page);
    await expect(page.getByText('5 ألغاز على مستواك')).toBeVisible();
    await button(page, 'ابدأ').click();
    await expect(count(page)).toHaveText('1 من 5');
    const before = await readDatabase(page);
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
    /** السؤال لا يكشف شيئًا: لا نوع ولا تقييم ولا عدد نقلات ولا مصدر. */
    const asks = async (fen: string) => {
      await expect(board(page)).toHaveAttribute('data-fen', fen);
      const turn = fen.split(' ')[1] === 'w' ? 'بالأبيض' : 'بالأسود';
      await expect(says(page)).toHaveText(`دورك ${turn}. العب أقوى نقلة.`);
      await expect(page.locator('.arrow, .square--hint, .square--focus, .unguarded-note')).toHaveCount(0);
      const around = await page.locator('.topbar, .coach-talk, .drill-row, .page-end').allTextContents();
      expect(around.join(' ')).not.toMatch(/كش مات|شوكة|نقلتين|3 نقلات|\d{3,}|مباراتك|غلطات|مستواك/);
      const corner = await page.locator('.square').first().getAttribute('data-square');
      expect(corner).toBe(turn === 'بالأبيض' ? 'a8' : 'h1');
    };

    // 1: كش مات غير نقلة الحل، صح
    await asks(fenAt(MATE, 0));
    await steady();
    await shot('ask');
    const other = new Scene(MATE.fen).matingMoves().find(({ uci }) => uci !== MATE.moves[0])?.uci ?? '';
    await tapMove(page, other);
    await expect(says(page)).toHaveText('صح عليك. كش مات.');
    await steady();
    await shot('right');
    await expect.poll(() => recordOf(page, MATE.id)).toMatchObject({ streak: 2, due: inDays(7), clean: true });

    // 2: غلطتان ثم الحل و«ورّني»
    await button(page, 'التالي').click();
    await asks(fenAt(TWO, 0));
    await tapMove(page, wrong[0]);
    await expect(page.locator('.arrow--his')).toHaveCount(1);
    await expect(says(page)).not.toContainText('الأفضل');
    await steady();
    await shot('punish');
    await expect.poll(() => recordOf(page, TWO.id)).toMatchObject({ streak: 0, due: inDays(1), clean: false });
    const dropped = (await recordOf(page, TWO.id))?.level ?? 0;
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(TWO, 0), { timeout: 5000 });
    await expect(page.getByText('باقي لك محاولة')).toBeVisible();
    await tapMove(page, wrong[1]);
    await expect(page.locator('.arrow--best')).toHaveCount(1, { timeout: 6000 });
    // الغلط الثاني لا ينزّل المستوى مرة ثانية
    expect((await recordOf(page, TWO.id))?.level).toBe(dropped);
    await steady();
    await shot('answer');
    await button(page, 'ورّني وش يصير').click();
    await expect(count(page)).toHaveText(`1 من ${TWO.moves.length}`);
    await steady();
    await expect(count(page)).toHaveText(`${TWO.moves.length} من ${TWO.moves.length}`, { timeout: 10_000 });
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(TWO, TWO.moves.length));
    await button(page, 'ارجع للجواب').click();

    // 3: من مباراتي، ولا يُعرف إلا بعد الجواب. سجله سجل «غلطاتي»
    await button(page, 'التالي').click();
    await asks(mistakeFen);
    await tapMove(page, mistakeBest);
    await expect(page.locator('.drill-source')).toContainText('من مباراتك يوم 26 ديسمبر');
    await steady();
    await shot('from-game');
    expect(await readDrills(page)).toMatchObject([{ streak: 1, due: inDays(3), games: [A.id] }]);
    // مراجعتها، والرجوع للجلسة نفسها
    await button(page, 'شوف مراجعتها').click();
    await page.locator('.talk').waitFor();
    await page.goBack();
    await expect(count(page)).toHaveText('3 من 5');
    await expect(page.locator('.drill-source')).toBeVisible();

    // 4: ثلاث نقلات، ومعها «القطع غير المحمية» والتلميحان
    await button(page, 'التالي').click();
    await asks(fenAt(THREE, 0));
    await tapMove(page, THREE.moves[0] ?? '');
    await expect(says(page)).toHaveText('صح. كمّل.');
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(THREE, 2));
    await steady();
    await button(page, 'لمّح لي').click();
    await expect(says(page)).toHaveText(/^(وش الكشات اللي عندك؟|فيه كش أو أكل؟|وش يهدد خصمك؟)$/);
    await expect(page.locator('.square--hint')).toHaveCount(0);
    await button(page, 'لمّح لي').click();
    await expect(page.locator('.square--hint')).toHaveAttribute('data-square', THREE.moves[2]?.slice(0, 2) ?? '');
    await expect(button(page, 'لمّح لي')).toBeDisabled();
    await steady();
    await shot('hint');
    await expect.poll(() => recordOf(page, THREE.id)).toMatchObject({ streak: 0, due: inDays(1), level: dropped });
    await solve(page, THREE, 2);
    await expect(says(page)).toHaveText('صح عليك. كش مات في 3 نقلات.');
    expect((await recordOf(page, THREE.id))?.level).toBe(dropped);
    await steady();

    // 5: «القطع غير المحمية» ليست غلطًا، وترفع نصف الرفع
    await button(page, 'التالي').click();
    await asks(fenAt(LAST, 0));
    await button(page, 'القطع غير المحمية').click();
    await expect(page.locator('.unguarded-note')).toHaveText('بنفسجي: بلا حمايةأحمر: بتضيع');
    await steady();
    await shot('unguarded');
    await solve(page, LAST);
    await expect(says(page)).toContainText(whyWorks(LAST));
    const last = await recordOf(page, LAST.id);
    expect(last).toMatchObject({ streak: 2, due: inDays(7), clean: true });
    const expected = 1 / (1 + 10 ** ((LAST.rating - dropped) / 400));
    expect(last?.level).toBeCloseTo(dropped + 20 * (1 - expected), 5);

    await button(page, 'الختام').click();
    await expect(says(page)).toHaveText(
      `صح من أول مرة: 3 من 5، والباقي يرجع لك بكرة. مستواك في الألغاز ${Math.round(last?.level ?? 0)}.`,
    );
    await steady();
    await shot('end');
    expect(await readDatabase(page)).toEqual(before);
    await button(page, 'خلصنا').click();
    await expect(page).toHaveURL(/\/puzzles\?tab=graded$/);

    // بكرة: الغلط والتلميح يرجعان، والباقي لا
    await page.clock.setFixedTime(new Date(2026, 11, 31, 9));
    await reloadScreen(page);
    await button(page, 'ابدأ').click();
    const seen: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      await expect(count(page)).toHaveText(`${i} من 5`);
      const puzzle = await shownPuzzle(page);
      if (puzzle) {
        seen.push(puzzle.id);
        await solve(page, puzzle);
      } else {
        // موقف ثانٍ من غلطات المباراة نفسها
        const fen = await board(page).getAttribute('data-fen');
        const ply = A.moves.findIndex((_, at) => new Game(A.moves.slice(0, at)).position.fen === fen);
        expect(ply).not.toBe(MISTAKE_PLY);
        await tapMove(page, linesOf(A)[ply]?.[0]?.pv[0] ?? '');
      }
      await button(page, /^(التالي|الختام)$/).click();
    }
    expect(seen).toEqual(expect.arrayContaining([TWO.id, THREE.id]));
    expect(seen).not.toContain(MATE.id);
    expect(seen).not.toContain(LAST.id);
    await expect.poll(() => recordOf(page, TWO.id)).toMatchObject({ streak: 1, due: inDays(4) });
    expect(errors).toEqual([]);
  });
});

test.describe('أول مرة', () => {
  test.use({ storageState: savedState(QUICK) });
  test('ضمن 100 من نقاطي، والأسهل أولًا، والإغلاق في النص يحفظ ما جاوبته ولا يعيده', async ({ page }) => {
    await open(page, '/puzzles/play');
    await expect(count(page)).toHaveText('1 من 5');
    const seen = new Map<string, number>();
    for (let i = 1; i <= 2; i += 1) {
      await expect(count(page)).toHaveText(`${i} من 5`);
      const puzzle = await shownPuzzle(page);
      if (!puzzle) throw new Error('موقف ليس من البنك');
      // 700 نقاط من لم يختبر
      expect(Math.abs(puzzle.rating - 700)).toBeLessThanOrEqual(100);
      expect(puzzle.rating).toBeGreaterThanOrEqual([...seen.values()].at(-1) ?? 0);
      seen.set(puzzle.id, puzzle.rating);
      await solve(page, puzzle);
      await expect(says(page)).toHaveText(/^صح عليك/);
      if (i < 2) await button(page, 'التالي').click();
    }
    await expect.poll(async () => (await readPractice(page)).length).toBe(2);
    await button(page, 'خروج').click();
    await expect(page).toHaveURL(/\/puzzles\?tab=graded$/);
    await reloadScreen(page);
    await button(page, 'ابدأ').click();
    await expect(count(page)).toHaveText('1 من 5');
    for (let i = 1; i <= 5; i += 1) {
      const puzzle = await shownPuzzle(page);
      expect([...seen.keys()]).not.toContain(puzzle?.id);
      if (!puzzle) throw new Error('موقف ليس من البنك');
      seen.set(puzzle.id, puzzle.rating);
      await solve(page, puzzle);
      await button(page, /^(التالي|الختام)$/).click();
    }
    // جلسة ثانية: جديدة كلها
    await button(page, 'جلسة ثانية').click();
    await expect(count(page)).toHaveText('1 من 5');
    expect([...seen.keys()]).not.toContain((await shownPuzzle(page))?.id);
  });

  test('الأسهم والتأكيد: القطع لا تتحرك وأنت ترسم، والتلميح يقفلها', async ({ page }) => {
    await open(page, '/puzzles/play');
    const puzzle = await shownPuzzle(page);
    if (!puzzle) throw new Error('موقف ليس من البنك');
    await button(page, 'أسهم').click();
    await tapMove(page, (puzzle.moves[0] ?? '').slice(0, 4));
    await expect(page.locator('.arrow--mine')).toHaveCount(1);
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(puzzle, 0));
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'أسهم').click();
    await solve(page, puzzle);
    await expect(says(page)).toHaveText(/^صح عليك/);
  });
});

test('المحرك لا يجيب: الغلط غلط بلا سبب، واللغز يكمل', async ({ page }) => {
  await setOpponent(page, { analysisFailures: 9 });
  await page.addInitScript(() => localStorage.clear());
  await open(page, '/puzzles/play');
  const puzzle = await shownPuzzle(page);
  if (!puzzle) throw new Error('موقف ليس من البنك');
  const uci = wrongAt(puzzle, 0);
  await tapMove(page, uci);
  await button(page, 'العبها').click();
  await expect(says(page)).toHaveText('فيه أقوى منها بكثير.', { timeout: 15_000 });
  await expect(board(page)).toHaveAttribute('data-fen', fenAt(puzzle, 0), { timeout: 5000 });
});

test.describe('البنك ينزل عند الحاجة', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON, A], analysesOf([WON, A])) });
  test('الرئيسية والتدريب والمراجعة والمصنفة لا تطلبه، وخانة «ألغاز» تطلبه مرة', async ({ page }) => {
    const loaded = watchBank(page);
    for (const path of ['/', '/train', '/play/training', '/rated', '/review', '/games', '/puzzles?tab=mistakes', '/puzzles?tab=wins']) {
      await openScreen(page, path);
      await page.waitForLoadState('networkidle');
      expect(await loaded(), path).toBe(0);
    }
    await openScreen(page, '/');
    await button(page, /^ألغاز/).click();
    await expect(button(page, 'ابدأ')).toBeVisible();
    expect(await loaded()).toBe(1);
    await button(page, 'ابدأ').click();
    await expect(count(page)).toHaveText('1 من 5');
    expect(await loaded()).toBe(1);
  });

  test('الفشل يُقال وله إعادة، والتبويبان الآخران يعملان بدونه', async ({ page }) => {
    let blocked = true;
    await page.route(/\/assets\/bank-[^/]*\.js/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (blocked) return route.abort();
      return route.continue();
    });
    await open(page);
    await expect(page.getByText('أحمّل الألغاز…')).toBeVisible();
    await expect(page.getByText('ما قدرت أحمّل الألغاز')).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.getByRole('tab', { name: 'غلطاتي' }).click();
    await expect(button(page, 'درّبني على غلطاتي')).toBeEnabled();
    await page.getByRole('tab', { name: 'كمّل الفوز' }).click();
    await expect(page.getByRole('tabpanel')).toContainText(/كنت فايز/);
    await page.getByRole('tab', { name: 'متدرجة' }).click();
    await expect(button(page, 'حاول مرة ثانية')).toBeVisible();
    blocked = false;
    await button(page, 'حاول مرة ثانية').click();
    await expect(button(page, 'ابدأ')).toBeVisible();
    // ومن الرابط المباشر
    blocked = true;
    await openScreen(page, '/puzzles/play');
    await expect(says(page)).toHaveText('ما قدرت أحمّل الألغاز');
    blocked = false;
    await button(page, 'حاول مرة ثانية').click();
    await expect(count(page)).toHaveText('1 من 5');
  });
});

test.describe('«القطع غير المحمية» في «غلطاتي»', () => {
  test.use({ storageState: savedState(QUICK, [A], analysesOf([A])) });
  test('تلوّن وتشرح، ولا تُحسب غلطًا', async ({ page }) => {
    await setOpponent(page, { probes: fakeLines([]) });
    await open(page, '/drills');
    await expect(board(page)).toHaveAttribute('data-fen', mistakeFen);
    const colorOf = (name: string) =>
      page.locator(`[data-square="${name}"]`).evaluate((square) => getComputedStyle(square).backgroundColor);
    const plain = await colorOf('g3');
    await button(page, 'القطع غير المحمية').click();
    await expect(page.locator('.unguarded-note')).toBeVisible();
    await expect(button(page, 'القطع غير المحمية')).toHaveAttribute('aria-pressed', 'true');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    expect(await colorOf('f6')).not.toBe(plain);
    await button(page, 'القطع غير المحمية').click();
    await expect(page.locator('.unguarded-note')).toHaveCount(0);
    await tapMove(page, mistakeBest);
    await expect.poll(() => readDrills(page)).toMatchObject([{ streak: 1, due: inDays(3) }]);
  });
});
