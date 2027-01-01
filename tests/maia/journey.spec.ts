import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { lineMoves } from '../../src/coach/openings/lesson';
import { OPENINGS } from '../../src/coach/openings/book';
import { Game } from '../../src/engine/game';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { readDatabase, readDrills, readPractice } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { openScreen, RESUME, startGame, watchErrors } from '../e2e/inspect';
import { shownPuzzle, solve, tapMove, wrongAt } from '../e2e/puzzles/puzzles';
import { loadStockfish } from '../engine/stockfish';
import { analysesOf, USER_C } from '../games';

/**
 * جولة واحدة بلا تحديث، بالمحركين الحقيقيين: ألغاز، ودرس افتتاحية، و«كمّل المباراة من هنا»، ونتيجتها ومراجعتها،
 * و«غلطاتي»، و«كمّل الفوز» وعندك مباراة ناقصة، ثم هي تكمل، ثم مصنفة.
 */
const choices = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
test.use({ storageState: savedState(choices, [USER_C], analysesOf([USER_C])) });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const says = (page: Page) => page.locator('.speech-text');
const fenOf = async (page: Page) => (await page.locator('.board').getAttribute('data-fen')) ?? '';
const SLOW = { timeout: 25_000 };
const current = async (page: Page): Promise<GameRecord> => {
  const games = await readDatabase(page);
  return [...games].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).at(-1) as GameRecord;
};

/** أفضل نقلة لا ترجعه إلى موقف مر عليه. */
async function bestOf(engine: UciEngine, fen: string, seen = new Set<string>()): Promise<string> {
  const moves = ((await engine.probe(fen)) ?? []).flatMap(({ pv }) => pv[0] ?? []);
  const placeOf = (uci: string) => new Game([uci], fen).position.fen.split(' ').slice(0, 4).join(' ');
  const uci = moves.find((move) => !seen.has(placeOf(move))) ?? moves[0] ?? '';
  seen.add(placeOf(uci));
  return uci;
}

/** نقلة الدرس في هذا الموقف، من الخطوط نفسها. */
const lessonMove = (fen: string): string => {
  for (const opening of OPENINGS) {
    for (const line of opening.lines) {
      const moves = lineMoves(opening, line);
      const ply = moves.findIndex((_, i) => new Game(moves.slice(0, i)).position.fen === fen);
      if (ply >= 0) return moves[ply] as string;
    }
  }
  throw new Error(`ليس من الدرس: ${fen}`);
};

/** يلعب الأفضل إلى أن يرد الخصم count مرة. من الرقعة، لأن الجديدة لا تُحفظ قبل أول نقلة. سؤال المدرب يقفله بـ«ليش؟». */
async function playBest(page: Page, engine: UciEngine, count: number): Promise<void> {
  // أول إطار قد يعرض رقعة المباراة السابقة، ولونها غير هذه
  await page.waitForTimeout(500);
  const corner = await page.locator('.board [data-square]').first().getAttribute('data-square');
  const player = corner === 'a8' ? 'w' : 'b';
  const turn = async () => (await fenOf(page)).split(' ')[1];
  for (let i = 0; i < count; i += 1) {
    await expect.poll(turn, SLOW).toBe(player);
    // الضغطة على سؤال تهديد جواب، لا نقلة
    await page.waitForTimeout(900);
    const said = (await says(page).count()) ? ((await says(page).textContent()) ?? '') : '';
    if (/؟$/.test(said)) await button(page, 'ليش؟').click();
    const fen = await fenOf(page);
    await tapMove(page, await bestOf(engine, fen));
    await expect(async () => {
      const now = await fenOf(page);
      expect(now !== fen && now.split(' ')[1] === player).toBe(true);
    }).toPass({ ...SLOW, intervals: [50] });
  }
}

test('كل الخانات في جولة واحدة', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  const bank: string[] = [];
  page.on('request', (request) => {
    if (/\/bank-[^/]*\.js$/.test(request.url())) bank.push(request.url());
  });
  const engine = await loadStockfish();
  const home = () => expect(button(page, /^ألغاز/)).toBeVisible();
  await openScreen(page, '/');

  // ألغاز: غلطة في أولها، والباقي صح
  const before = bank.length;
  await button(page, /^ألغاز/).click();
  await button(page, 'ابدأ').click();
  for (let i = 1; i <= 5; i += 1) {
    await expect(page.locator('.drill-count')).toHaveText(`${i} من 5`, SLOW);
    // موقف من غلطاتك يدخل وسط الجلسة
    const puzzle = await shownPuzzle(page);
    if (puzzle) {
      if (i === 1) {
        const fen = await fenOf(page);
        await tapMove(page, wrongAt(puzzle, 0));
        await expect(page.locator('.arrow--his')).toHaveCount(1, SLOW);
        await expect.poll(() => fenOf(page), SLOW).toBe(fen);
      }
      await solve(page, puzzle);
    } else {
      await tapMove(page, await bestOf(engine, await fenOf(page)));
    }
    await button(page, i < 5 ? 'التالي' : 'الختام').click(SLOW);
  }
  await expect(says(page)).toContainText('مستواك في الألغاز');
  await button(page, 'خلصنا').click();
  await button(page, 'خروج').click();
  await home();
  // ملف الألغاز وحده، وبعد فتح الخانة
  expect(before).toBe(0);
  expect(new Set(bank).size).toBe(1);

  // درس، ثم المباراة من آخره
  await button(page, /^تدريب/).click();
  await button(page, /^تعلّم الافتتاحيات/).click();
  await button(page, /^الإيطالية/).click();
  const done = button(page, 'كمّل المباراة من هنا');
  for (let i = 0; i < 12 && !(await done.isVisible()); i += 1) {
    // الدور لي بالأبيض: يمشي مع السهم
    await expect(async () => expect((await done.isVisible()) || (await fenOf(page)).split(' ')[1] === 'w').toBe(true)).toPass(SLOW);
    if (await done.isVisible()) break;
    const fen = await fenOf(page);
    await tapMove(page, lessonMove(fen));
    await expect.poll(() => fenOf(page), SLOW).not.toBe(fen);
  }
  await done.click();
  await expect.poll(async () => (await current(page)).opening, SLOW).toMatch(/^italian-/);
  await playBest(page, engine, 4);
  await button(page, 'خروج').click();
  await button(page, 'أنهيها').click();
  await button(page, 'شوف النتيجة').click();

  // النتيجة والمراجعة
  await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
  await button(page, 'حلّل المباراة').click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('نظرة على المباراة', SLOW);
  await expect(button(page, 'راجع الافتتاحية')).toBeVisible();
  await page.getByRole('button', { name: /^كل النقلات/ }).click();
  await expect(page.locator('.board')).toBeVisible();
  await button(page, 'خروج').click();
  for (let i = 0; i < 3 && !(await button(page, /^ألغاز/).isVisible()); i += 1) await button(page, 'خروج').click();
  await home();

  // غلطاتي
  await button(page, /^ألغاز/).click();
  await page.getByRole('tab', { name: 'غلطاتي' }).click();
  await button(page, /^درّبني على غلطاتي/).click(SLOW);
  const total = Number((await page.locator('.drill-count').textContent())?.split(' ').at(-1));
  for (let i = 0; i < total; i += 1) {
    await expect(says(page)).toHaveText(/^دورك/, SLOW);
    await tapMove(page, await bestOf(engine, await fenOf(page)));
    await expect(page.locator('.drill-source')).toBeVisible(SLOW);
    await button(page, /^(التالي|الختام)$/).click();
  }
  await button(page, 'خلصنا').click();
  expect((await readDrills(page)).length).toBeGreaterThanOrEqual(total);
  await button(page, 'خروج').click();

  // مباراة تدريب تبقى ناقصة، وهو يفكر
  await startGame(page, 'training');
  await playBest(page, engine, 1);
  const left = await fenOf(page);
  const { id } = await current(page);
  await page.goBack();
  await button(page, 'خروج').click();

  // كمّل الفوز إلى كش المات
  await button(page, /^ألغاز/).click();
  await page.getByRole('tab', { name: 'كمّل الفوز' }).click();
  await button(page, 'كمّلها').click(SLOW);
  const title = page.locator('.play-slot-title');
  await expect(says(page)).toHaveText(/^عندك /);
  const seen = new Set<string>();
  for (let i = 0; i < 90 && !(await title.isVisible()); i += 1) {
    await tapMove(page, await bestOf(engine, await fenOf(page), seen));
    await expect(async () => {
      const mine = (await fenOf(page)).split(' ')[1] === USER_C.playerColor && (await button(page, 'أسهم').isVisible());
      expect(mine || (await title.isVisible())).toBe(true);
    }).toPass({ ...SLOW, intervals: [30] });
  }
  await expect(title).toHaveText('كملتها');
  expect((await readPractice(page)).filter(({ kind }) => kind === 'win')).toHaveLength(1);
  await button(page, 'خلصنا').click();
  await button(page, 'خروج').click();

  // المباراة الناقصة في مكانها، والخصم يرد
  await button(page, RESUME.training).click();
  await expect.poll(() => fenOf(page), SLOW).toBe(left);
  await playBest(page, engine, 2);
  expect((await current(page)).id).toBe(id);
  await button(page, 'خروج').click();
  await button(page, 'أكمّلها بعدين').click();

  // مصنفة: لا كلمة أثناءها
  await startGame(page, 'rated');
  for (let i = 0; i < 4; i += 1) {
    await playBest(page, engine, 1);
    await expect(page.locator('.speech, .badge, .score, .square--focus')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/خطتك|انتبه|أهدد|لحظة، عندك/);
  }
  expect((await current(page)).training).toBeUndefined();
  await button(page, 'استسلام').click();
  await page.waitForTimeout(450);
  await button(page, 'متأكد؟').click();
  await button(page, 'شوف النتيجة').click();
  await expect(page.locator('.result-points')).toContainText('نقاطك');
  await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
  expect(await current(page)).toMatchObject({ mode: 'rated', outcome: { reason: 'resignation' } });
  expect(errors).toEqual([]);
  console.log(info.project.name, 'الجولة كاملة');
});
