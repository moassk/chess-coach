import type { Page } from '@playwright/test';
import { dayOf, addDays } from '../../../src/coach/drills/schedule';
import { OPENINGS } from '../../../src/coach/openings/book';
import { LESSON_WORDS } from '../../../src/coach/openings/lesson';
import { lineById, movesOf } from '../../../src/coach/openings/lines';
import { practiceKey, type GameRecord, type PracticeRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { analysesOf, USER_A } from '../../games';
import { THREAT_MOVES, trainingGame } from '../../training';
import { readDatabase, readPractice } from '../database';
import { expect, savedState, setOpponent, test } from '../fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, overflow, reloadScreen, watchErrors } from '../inspect';
import { screenPath } from '../urls';
import { dragMove, tapMove } from './moves';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const says = (page: Page) => page.locator('.speech-text');
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const boardBox = (page: Page) => page.locator('.board').boundingBox();
const fine = async (page: Page) => {
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
};
const TODAY = dayOf(new Date());
const known = (id: string, due: string | null, change: Partial<PracticeRecord> = {}): PracticeRecord => ({
  key: practiceKey('opening', id), kind: 'opening', streak: 1, due, last: addDays(TODAY, -3), at: '2026-12-01T10:00:00.000Z', clean: true, level: null, stage: 2, ...change,
});
const lineOf = (id: string) => {
  const found = lineById(id);
  if (!found) throw new Error(id);
  return { ...found, moves: movesOf(found.line, found.opening.side) };
};
/** يلعب نقلاتي من الخط، بالضغطتين وبالسحب بالتناوب. each قبل كل نقلة لي. */
async function playLine(page: Page, id: string, each: (i: number) => Promise<void> = async () => undefined): Promise<void> {
  const { moves } = lineOf(id);
  for (const [i, { uci, isMine }] of moves.entries()) {
    const before = new Game(moves.slice(0, i).map((move) => move.uci)).position.fen;
    if (!isMine) continue;
    await expect.poll(() => fenOf(page)).toBe(before);
    await each(i);
    await (i % 4 < 2 ? tapMove : dragMove)(page, uci);
  }
}
const played = (id: string) => lineOf(id).moves.map(({ uci }) => uci);

test('القائمة: الثلاث، وحالة كل واحدة، وكم خط حان وقته', async ({ page }) => {
  await openScreen(page, '/openings');
  await expect(page.locator('.opening')).toHaveCount(3);
  await expect(page.locator('.opening-state')).toHaveText(OPENINGS.map(({ lines }) => `جديدة، ${lines.length === 2 ? 'خطين' : `${lines.length} خطوط`}`));
  await fine(page);
});

test.describe('القائمة بعد تدريب', () => {
  const mastered = OPENINGS[2]!.lines.map(({ id }) => known(id, null, { streak: 4 }));
  test.use({ storageState: savedState({ welcomed: true }, [], [], { practice: [known('e5-qh5', TODAY), known('e5-ng5', addDays(TODAY, 5)), ...mastered] }) });
  test('تتعلمها، وأتقنتها، وحان وقته', async ({ page }, info) => {
    await openScreen(page, '/openings');
    await expect(page.locator('.opening-state')).toHaveText(['جديدة، 8 خطوط', 'تتعلمها: 2 من 4 خطوط. حان وقت خط واحد', 'أتقنتها']);
    await fine(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/26-openings-states.png` });
    // الذي حان وقته أولًا، ومن الذاكرة
    await page.locator('.opening').nth(1).click();
    await expect(says(page)).toHaveText('من ذاكرتك هالمرة. أنا أبدأ.');
    await playLine(page, 'e5-qh5');
    await expect(says(page)).toContainText('زين عليك، الخط كله صح. يرجع لك بعد 7 أيام.');
    expect((await readPractice(page)).find(({ key }) => key === 'opening:e5-qh5')).toMatchObject({ streak: 2, clean: true, stage: 2 });
  });
});

for (const id of ['italian-bc5', 'e5-qh5', 'd5-c4']) {
  test(`${id}: أول مرة يشرح ويرسم السهم، ثم من ذاكرتي`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const errors = watchErrors(page);
    const { opening, moves } = lineOf(id);
    await openScreen(page, `/openings/learn?line=${id}`);
    const board = await boardBox(page);
    await playLine(page, id, async (i) => {
      await expect(says(page)).toHaveText(moves[i]?.why ?? '');
      await expect(page.locator('.arrow--best')).toHaveCount(1);
      if (i < 2) {
        await fine(page);
        await page.screenshot({ path: `screenshots/${info.project.name}/26-lesson-${id}.png` });
      }
    });
    await expect(says(page)).toHaveText('خلصنا الخط. يرجع لك بكرة.');
    expect(await boardBox(page)).toEqual(board);
    await fine(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/26-lesson-done-${id}.png` });
    expect(await readPractice(page)).toMatchObject([{ key: practiceKey('opening', id), stage: 1, streak: 0, due: addDays(TODAY, 1), clean: false }]);

    await button(page, 'من ذاكرتك').click();
    await expect(says(page)).toHaveText(LESSON_WORDS.recall(opening));
    await playLine(page, id, async () => {
      await expect(page.locator('.arrow')).toHaveCount(0);
    });
    await expect(says(page)).toHaveText('زين عليك، الخط كله صح. يرجع لك بكرة.');
    await expect(button(page, 'خط ثاني')).toBeVisible();
    expect(await readPractice(page)).toMatchObject([{ stage: 2, due: addDays(TODAY, 1) }]);
    expect(await boardBox(page)).toEqual(board);
    expect(errors).toEqual([]);
  });
}

test.describe('الغلط من الذاكرة', () => {
  test.use({ storageState: savedState({ welcomed: true }, [], [], { practice: [known('e5-qh5', TODAY)] }) });
  test('يقول لماذا وأعيد، وبعد غلطتين يرجع السهم، ويُحفظ من أول غلطة', async ({ page }, info) => {
    const fen = new Game(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']).position.fen;
    await setOpponent(page, { probes: { [fen]: [{ score: { mate: 1 }, pv: ['h5f7'] }] } });
    await openScreen(page, '/openings/learn?line=e5-qh5');
    const board = await boardBox(page);
    const book = played('e5-qh5');
    for (const [i, uci] of ['e7e5', 'b8c6'].entries()) {
      await expect.poll(() => fenOf(page)).toBe(new Game(book.slice(0, i * 2 + 1)).position.fen);
      await tapMove(page, uci);
    }
    const before = new Game(book.slice(0, 5)).position.fen;
    await expect.poll(() => fenOf(page)).toBe(before);
    await tapMove(page, 'g8f6');
    await expect(says(page)).toHaveText('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f7.');
    await expect(page.locator('.arrow--his')).toHaveCount(1);
    await fine(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/26-lesson-wrong.png` });
    expect(await readPractice(page)).toMatchObject([{ streak: 0, clean: false, due: addDays(TODAY, 1) }]);
    await expect.poll(() => fenOf(page)).toBe(before);
    await expect(page.locator('.arrow')).toHaveCount(0);
    await dragMove(page, 'g8f6');
    await expect(page.locator('.arrow--his')).toHaveCount(1);
    await expect.poll(() => fenOf(page)).toBe(before);
    await expect(page.locator('.arrow--best')).toHaveCount(1);
    expect(await boardBox(page)).toEqual(board);
  });
});

test('نقلة خارج الخط وقريبة من الأفضل: زينة، ولا تُحسب غلطًا', async ({ page }) => {
  await openScreen(page, '/openings/learn?line=italian-bc5');
  await tapMove(page, 'd2d4');
  await expect(says(page)).toHaveText('زينة، بس نتعلم الحين خط ثاني.');
  await expect.poll(() => fenOf(page)).toBe(new Game([]).position.fen);
  expect(await readPractice(page)).toEqual([]);
});

test.describe('كمّل المباراة من هنا', () => {
  test('تدريب من آخر الخط، بلوني، وحقل opening في سجلها، ويبقى بعد الإغلاق', async ({ page }, info) => {
    test.setTimeout(90_000);
    await setOpponent(page, { replies: ['c4b5', 'a2a3'] });
    await openScreen(page, '/openings/learn?line=e5-ng5');
    await playLine(page, 'e5-ng5');
    await button(page, 'كمّل المباراة من هنا').click();
    await expect.poll(() => screenPath(page.url())).toBe('/play/training');
    const moves = [...played('e5-ng5'), 'c4b5'];
    await expect.poll(() => fenOf(page)).toBe(new Game(moves).position.fen);
    await fine(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/26-play-on.png` });
    const saved = async () => (await readDatabase(page))[0] as GameRecord;
    await expect.poll(async () => (await readDatabase(page)).length).toBe(1);
    expect(await saved()).toMatchObject({ mode: 'training', opening: 'e5-ng5', playerColor: 'b', moves });
    await reloadScreen(page);
    await expect.poll(() => fenOf(page)).toBe(new Game(moves).position.fen);
    await tapMove(page, 'c7c6');
    await expect.poll(async () => (await saved()).moves.length).toBeGreaterThan(moves.length);
    // الإكمال لا يضيّعه
    expect((await saved()).opening).toBe('e5-ng5');
  });

  test.describe('وعندي مباراة تدريب ناقصة', () => {
    test.use({ storageState: savedState({ welcomed: true }, [trainingGame(THREAT_MOVES)], [], { practice: [known('d5-london', TODAY)] }) });
    test('«كمّلها» أو «ابدأ جديدة»', async ({ page }, info) => {
      test.setTimeout(90_000);
      await openScreen(page, '/openings/learn?line=d5-london');
      await playLine(page, 'd5-london');
      await button(page, 'كمّل المباراة من هنا').click();
      await expect(says(page)).toHaveText('عندك مباراة تدريب ناقصة. تكمّلها، أو تبدأ من هنا؟');
      await fine(page);
      await page.screenshot({ path: `screenshots/${info.project.name}/26-play-on-ask.png` });
      await button(page, 'كمّلها').click();
      await expect.poll(() => fenOf(page)).toBe(new Game(THREAT_MOVES).position.fen);
      expect((await readDatabase(page)).filter(({ abandoned }) => abandoned)).toEqual([]);
      await openScreen(page, '/openings/learn?line=d5-london');
      await playLine(page, 'd5-london');
      await button(page, 'كمّل المباراة من هنا').click();
      await button(page, 'ابدأ جديدة').click();
      await expect.poll(() => fenOf(page)).toBe(new Game(played('d5-london')).position.fen);
      await expect.poll(async () => (await readDatabase(page)).filter(({ abandoned }) => abandoned).length).toBe(1);
    });
  });
});

test.describe('في المراجعة', () => {
  test.use({ storageState: savedState({ welcomed: true }, [USER_A], analysesOf([USER_A])) });
  test('اسم الافتتاحية، وأول خروج عن الخط، وزرها يفتح الدرس نفسه', async ({ page }, info) => {
    await openScreen(page, '/review');
    await page.locator('.talk').waitFor();
    const board = await boardBox(page);
    // تحت سطرين: يعرض الباقي بالضغط
    let all = await page.locator('.talk-text p').innerText();
    for (let i = 0; i < 8 && !all.includes('يروح فيها بيدق') && (await page.locator('.talk-turn').count()) > 0; i += 1) {
      await page.locator('.talk-turn').click();
      all += ` ${await page.locator('.talk-text p').innerText()}`;
    }
    for (const text of ['الافتتاحية: الرد على e4.', 'خرجت عن الخط في نقلتك 2: الحصان إلى f6، والخط الحصان إلى c6.']) expect(all).toContain(text);
    expect(await boardBox(page)).toEqual(board);
    await fine(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/27-review-opening.png` });
    await button(page, 'راجع الافتتاحية').click();
    await expect.poll(() => new URL(page.url()).search).toBe('?line=e5-qh5');
    await expect(page.locator('.board')).toBeVisible();
  });
});
