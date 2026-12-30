import type { Page } from '@playwright/test';
import { dayOf } from '../../src/coach/drills/schedule';
import { answerSay, passNeeded, punishment, rightSay } from '../../src/coach/drills/words';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { Scene } from '../../src/engine/scene';
import { analysesOf, GAME_LINES, linesOf, USER_A, USER_B, USER_C } from '../games';
import { fakeLines, fenAfter } from '../trial';
import { readDatabase, readDrills } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, watchErrors } from './inspect';
import { screenPath } from './urls';

/** «درّبني على غلطاتي»، من مباريات المستخدم الثلاث. الأجوبة من تحليلها المحفوظ، وغيرها من محرك وهمي. */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const board = (page: Page) => page.locator('.board');
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const says = (page: Page) => page.locator('.speech-text');
const count = (page: Page) => page.locator('.drill-count');
const source = (page: Page) => page.locator('.drill-source');

const QUICK = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
const withId = (game: GameRecord, n: number): GameRecord => ({
  ...game,
  id: `00000000-0000-4000-8000-00000000010${n}`,
  startedAt: `2026-12-2${n}T10:00:00.000Z`,
});
const [A, B, C] = [withId(USER_A, 6), withId(USER_B, 7), withId(USER_C, 8)];
const GAMES = [A, B, C];
const NOW = new Date(2026, 11, 30, 12);
const inDays = (count: number) => dayOf(new Date(2026, 11, 30 + count, 12));

const fenAt = (game: GameRecord, ply: number) => new Game(game.moves.slice(0, ply)).position.fen;
const best = (game: GameRecord, ply: number) => linesOf(game)[ply]?.[0]?.pv[0] ?? '';
const keyAt = (game: GameRecord, ply: number) => fenAt(game, ply).split(' ').slice(0, 4).join(' ');

/** الأكبر خسارة أولًا، ولا يزيد سبب عن اثنين. باللونين. */
const ORDER = [
  [A, 31], // 16...Qd7 خطأ كبير: القطعة مكشوفة
  [C, 86], // 44.Kg3 جمود
  [B, 20], // 11.Ne4 قطعة مكشوفة
  [A, 15], // 8...g5 ترك التهديد
  [B, 12], // 7.Bh4 فاته مكسب
] as const;

async function tapMove(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
}
/** الموقف قبل النقلة، من جهته، ولا أثر لما لعبه ولا لنوع الخطأ. */
async function expectQuestion(page: Page, game: GameRecord, ply: number) {
  await expect(board(page)).toHaveAttribute('data-fen', fenAt(game, ply));
  await expect(says(page)).toHaveText(`دورك ${game.playerColor === 'w' ? 'بالأبيض' : 'بالأسود'}. وش تلعب؟`);
  const first = await page.locator('.square').first().getAttribute('data-square');
  expect(first).toBe(game.playerColor === 'w' ? 'a8' : 'h1');
  await expect(page.locator('.arrow, .square--focus, .square--hint, .badge')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/خطأ|فرصة|ضائعة|لعبت|الأفضل|من مباراتك/);
}
const open = async (page: Page, path = '/drills') => {
  await page.clock.setFixedTime(NOW);
  await openScreen(page, path);
};

test.describe('جلسة كاملة', () => {
  test.use({ storageState: savedState(QUICK, GAMES, analysesOf(GAMES)) });

  test('صح وغلط وتلميح، ثم إغلاق في النص، ثم يرجع كل واحد في وقته', async ({ page }, info) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `screenshots/${info.project.name}/drill-${name}.png` });
    // محاولة ثانية غلط في 44.Kg3: أي نقلة غير الأفضل والمحرك يراها خسرانة
    const wrong = [...C.moves.slice(0, 86), 'f2g2'];
    const lost = fakeLines([wrong]);
    const [line] = Object.values(lost)[0] ?? [];
    if (line) lost[fenAfter(wrong)] = [{ ...line, score: { cp: 0 } }];
    await setOpponent(page, { probes: lost });
    await open(page);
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

    // 1: صح من أول مرة
    const [first, second, third] = ORDER;
    await expect(count(page)).toHaveText('1 من 5');
    await expectQuestion(page, ...first);
    await steady();
    await shot('ask');
    await tapMove(page, best(...first));
    await expect(says(page)).toHaveText('صح عليك، هذي هي. ياخذ بيدقي على b2 بلا مقابل.');
    await expect(source(page)).toHaveText('من مباراتك يوم 26 ديسمبر ضد أبو صالح. لعبت وقتها: الوزير إلى d7.');
    await steady();
    await shot('right');
    expect(await readDrills(page)).toEqual([
      { key: keyAt(...first), streak: 1, due: inDays(3), last: inDays(0), games: [A.id] },
    ]);

    // 2: غلطتان. أول واحدة نقلته في المباراة
    await button(page, 'التالي').click();
    await expect(count(page)).toHaveText('2 من 5');
    await expectQuestion(page, ...second);
    await tapMove(page, 'f2g3');
    await expect(says(page)).toHaveText('انتبه، هذي تحبس ملكي بلا كش: جمود وتعادل.');
    await expect(page.locator('main')).not.toContainText('الأفضل');
    await expect(button(page, 'لمّح لي')).toBeDisabled();
    // يُحفظ فورًا، قبل أن يكمل
    await expect.poll(async () => (await readDrills(page)).find(({ key }) => key === keyAt(...second))?.due).toBe(inDays(1));
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(...second), { timeout: 5000 });
    // الجملة تبقى، ومعها أن له محاولة
    await expect(says(page)).toHaveText(/جمود/);
    await expect(page.getByText('باقي لك محاولة')).toBeVisible();
    await steady();
    await tapMove(page, 'f2g2');
    await expect(says(page)).toContainText('فيه أقوى منها. أقوى رد عندي:');
    await expect(page.locator('.arrow--his')).toHaveCount(1);
    await expect(page.locator('.arrow')).toHaveCount(1);
    await steady();
    await shot('punish');
    await expect(says(page)).toHaveText('الأفضل كان الوزير إلى g6: كش مات في نقلتين.', { timeout: 5000 });
    await expect(page.locator('.arrow--best')).toHaveCount(1);
    await expect(source(page)).toContainText('من مباراتك يوم 28 ديسمبر ضد أبو صالح. لعبت وقتها: الملك إلى g3.');
    await steady();
    await shot('answer');
    await button(page, 'ورّني وش يصير').click();
    await expect(count(page)).toHaveText('1 من 3');
    await steady();
    await button(page, 'ارجع للجواب').click();
    await expect(says(page)).toHaveText(/^الأفضل كان/);

    // 3: تلميحان، ثم صح
    await button(page, 'التالي').click();
    await expectQuestion(page, ...third);
    await button(page, 'لمّح لي').click();
    await expect(says(page)).toHaveText('فيه كش أو أكل؟');
    await expect(page.locator('.square--hint')).toHaveCount(0);
    await button(page, 'لمّح لي').click();
    await expect(says(page)).toHaveText('حرّك القطعة المظللة.');
    await expect(page.locator('.square--hint')).toHaveAttribute('data-square', best(...third).slice(0, 2));
    await expect(button(page, 'لمّح لي')).toBeDisabled();
    await steady();
    await shot('hint');
    await tapMove(page, best(...third));
    await expect(says(page)).toHaveText(/^صح عليك/);
    expect((await readDrills(page)).find(({ key }) => key === keyAt(...third))).toMatchObject({ streak: 0, due: inDays(1) });

    // مراجعتها عند النقلة نفسها، والرجوع للتمرين نفسه
    await button(page, 'شوف مراجعتها').click();
    await page.locator('.talk').waitFor();
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(third[0], third[1] + 1));
    await expect(page.locator('.talk-title')).toContainText('نقلة 11');
    await page.goBack();
    await expect(count(page)).toHaveText('3 من 5');
    await expect(says(page)).toHaveText(/^صح عليك/);

    // إغلاق في النص: ما تدرّب عليه محفوظ، والباقي ينتظر
    await button(page, 'خروج').click();
    await expect.poll(() => screenPath(page.url())).toBe('/');
    await reloadScreen(page);
    await openScreen(page, '/drills');
    await expect(says(page)).toHaveText(/^دورك/);
    await expectQuestion(page, ...ORDER[3]);
    expect(await readDrills(page)).toHaveLength(3);
    // التمرين لا يلمس المباريات
    expect(await readDatabase(page)).toEqual(before);

    // بكرة: الغلط والتلميح أولًا، والأكبر خسارة أول. والصح لم يحن
    await page.clock.setFixedTime(new Date(2026, 11, 31, 9));
    await reloadScreen(page);
    await expectQuestion(page, ...second);
    await tapMove(page, best(...second));
    await expect(says(page)).toHaveText(/^صح عليك/);
    await button(page, 'التالي').click();
    await expectQuestion(page, ...third);
    expect((await readDrills(page)).find(({ key }) => key === keyAt(...second))).toMatchObject({ streak: 1, due: inDays(4) });
    // بعد 3 أيام: الأول رجع
    await page.clock.setFixedTime(new Date(2027, 0, 2, 9));
    await reloadScreen(page);
    await expectQuestion(page, ...first);
    await tapMove(page, best(...first));
    await expect(says(page)).toHaveText(/^صح عليك/);
    await expect.poll(async () => (await readDrills(page)).find(({ key }) => key === keyAt(...first))).toMatchObject({
      streak: 2,
      due: inDays(10),
    });
    expect(errors).toEqual([]);
  });

  test('الجلسة إلى ختامها، وعددها، و«جلسة ثانية»', async ({ page }, info) => {
    await setOpponent(page, {});
    await open(page);
    for (const [game, ply] of ORDER) {
      await expectQuestion(page, game, ply);
      await tapMove(page, best(game, ply));
      await expect(says(page)).toHaveText(/^(صح عليك|هذي الأفضل)/);
      await button(page, /^(التالي|الختام)$/).click();
    }
    await expect(says(page)).toHaveText('كلها صح من أول مرة: 5 تمارين. زين عليك.');
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/drill-end.png` });
    await button(page, 'جلسة ثانية').click();
    await expect(count(page)).toHaveText('1 من 5');
    expect(ORDER.map(([game, ply]) => fenAt(game, ply))).not.toContain(await board(page).getAttribute('data-fen'));
  });

  test('الأسهم: ترسم وتمسح، والقطع لا تتحرك وأنت ترسم، والتلميح يقفلها', async ({ page }) => {
    await setOpponent(page, {});
    await open(page);
    await expectQuestion(page, ...ORDER[0]);
    const place = await board(page).boundingBox();
    await button(page, 'أسهم').click();
    await tapMove(page, best(...ORDER[0]));
    await expect(page.locator('.arrow--mine')).toHaveCount(1);
    await expect(board(page)).toHaveAttribute('data-fen', fenAt(...ORDER[0]));
    expect(await board(page).boundingBox()).toEqual(place);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'أسهم').click();
    await tapMove(page, best(...ORDER[0]));
    await expect(says(page)).toHaveText(/^صح عليك/);
    await expect(page.locator('.arrow--mine')).toHaveCount(0);
  });

  test('المحرك لا يجيب: لا صح ولا غلط، ولا يُحسب عليك', async ({ page }) => {
    await setOpponent(page, {});
    await open(page);
    await expectQuestion(page, ...ORDER[0]);
    const other = new Game(ORDER[0][0].moves.slice(0, 31)).position.legal.find(({ uci }) => uci === 'a7a6')?.uci ?? '';
    await tapMove(page, other);
    await expect(says(page)).toHaveText('ما قدرت أحسبها الحين. جرّبها مرة ثانية.', { timeout: 10_000 });
    expect(await readDrills(page)).toEqual([]);
    await tapMove(page, best(...ORDER[0]));
    await expect.poll(async () => (await readDrills(page))[0]?.streak).toBe(1);
  });
});

test.describe('لا شيء حان وقته', () => {
  const rows = [A].flatMap((game) =>
    [15, 23, 29, 31].map((ply) => ({ key: keyAt(game, ply), streak: 1, due: inDays(2), last: inDays(-1), games: [game.id] })),
  );
  test.use({ storageState: savedState(QUICK, [A], analysesOf([A]), { drills: rows }) });
  test('يقولها، ولا رقعة تنتظر', async ({ page }) => {
    await setOpponent(page, {});
    await open(page);
    await expect(says(page)).toHaveText('ما فيه تمرين حان وقته الحين.');
    await button(page, 'خلصنا').click();
    await expect.poll(() => screenPath(page.url())).toBe('/');
  });
});

test.describe('قاعدة قبل 7د', () => {
  test.use({ storageState: savedState(QUICK, GAMES, analysesOf(GAMES), { version: 3 }) });
  test('الترقية تضيف مخزنها، والمباريات وتحليلها كما هي', async ({ page }) => {
    await setOpponent(page, {});
    await open(page);
    await expectQuestion(page, ...ORDER[0]);
    await tapMove(page, best(...ORDER[0]));
    await expect.poll(async () => (await readDrills(page)).length).toBe(1);
    expect(await readDatabase(page)).toEqual(GAMES);
  });
});

test.describe('مباريات تمرين حُذفت', () => {
  const gone = { key: keyAt(B, 20), streak: 2, due: inDays(1), last: inDays(-6), games: [B.id] };
  const kept = { key: keyAt(A, 31), streak: 1, due: inDays(1), last: inDays(-2), games: [A.id, B.id] };
  test.use({ storageState: savedState(QUICK, [A], analysesOf([A]), { drills: [gone, kept] }) });
  test('يُحذف سجل ما ليس له مصدر آخر وحده', async ({ page }) => {
    await setOpponent(page, {});
    await open(page);
    await expect(says(page)).toHaveText(/^دورك/);
    await expect.poll(() => readDrills(page)).toEqual([kept]);
  });
});

test('كل جمل التمارين سطران أو أقل: العقاب والجواب والفائدة، على مباريات الاختبار', async ({ page }, info) => {
  // أكبر خط على الجوال، وعلى الكمبيوتر. الحساب نفسه في كل المقاسات
  test.skip(!['iphone-844', 'desktop-1280'].includes(info.project.name));
  test.setTimeout(180_000);
  const texts = new Set<string>();
  for (const moves of Object.values(GAME_LINES)) {
    const lines = linesOf({ moves });
    for (const [ply, uci] of moves.entries()) {
      // نقلات طرف واحد من كل مباراة: فيها كل الأنواع
      if (ply % 2 === (moves.length % 4 < 2 ? 0 : 1)) continue;
      const [before, after] = [lines[ply] ?? [], lines[ply + 1] ?? []];
      const answer = before[0]?.pv[0] ?? '';
      const base = { moves: moves.slice(0, ply), previous: lines[ply - 1], before, pass: null, coachId: 'abu-saleh' as const };
      for (const variant of [0, 1]) texts.add(rightSay({ ...base, uci: answer, after: [] }, variant).say.text);
      // السبب الكامل و«والأقوى»: بتمرير مكتوب يبدأ بأخذ القطعة، وجواب ينقص 4%
      const scene = new Scene(new Game(base.moves).position.fen);
      const idle = passNeeded(scene.fen, answer) ? scene.pass() : null;
      const [taker] = idle?.capturers(answer.slice(0, 2)) ?? [];
      const take = taker ? `${taker.square}${answer.slice(0, 2)}` : '';
      const [quiet] = (take && idle?.after(take)?.replies()) || [];
      const pass = quiet ? [{ score: { cp: 1500 }, pv: [take, quiet] }] : null;
      if (pass) {
        texts.add(rightSay({ ...base, uci: answer, after: [], pass }, 0).say.text);
        texts.add(answerSay({ ...base, uci, after, pass }).say.text);
      }
      const score = before[0]?.score;
      const other = scene.replies().find((one) => one !== answer && one.length === 4 && !scene.after(one)?.isCheckmate);
      if (other && score && 'cp' in score && Math.abs(score.cp) < 400) {
        const then = [{ score: { cp: 60 - score.cp }, pv: ['a1a1'] }];
        texts.add(rightSay({ ...base, uci: other, after: then, pass }, 0).say.text);
      }
      if (uci === answer) continue;
      for (const variant of [0, 1]) texts.add(punishment({ ...base, uci, after }, variant).text);
      const { say, steps } = answerSay({ ...base, uci, after });
      for (const text of [say.text, ...steps.map((step) => step.text)]) texts.add(text);
    }
  }
  expect(texts.size).toBeGreaterThan(600);
  const kinds = [/^هذي زينة\. والأقوى .*(كان بيروح|كانت بتروح)/, /^\S+ (كان بيروح|كانت بتروح)\. الأفضل/, /أنقذته[ا]? وأخذت/];
  for (const kind of kinds) expect([...texts].some((text) => kind.test(text)), String(kind)).toBe(true);
  await setOpponent(page, {});
  await openScreen(page, '/drills');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const bad = await says(page).evaluate((p, all) => {
    const problems: string[] = [];
    for (const text of all) {
      p.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(p);
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      if (lines > 2 || p.scrollWidth > p.clientWidth) problems.push(`${lines}: ${text}`);
    }
    return problems;
  }, [...texts]);
  expect(bad).toEqual([]);
});
