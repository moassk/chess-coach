import type { Page } from '@playwright/test';
import type { GameRecord, PlayMode } from '../../src/data/records';
import { EMPTY_LOG } from '../../src/coach/trainer';
import { DEFAULT_CHOICES } from '../../src/data/records';
import { writeBackup } from '../../src/data/backup';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { openScreen, RESUME, startGame, watchErrors } from './inspect';
import { screenPath } from './urls';

/** مباراة انتهت لا تُفتح من جديد: زر الوضع يبدأ غيرها، من أي طريق رجعت. */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const board = (page: Page) => page.locator('.board');

const QUICK = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
const line = (uci: string) => [{ score: { cp: 0 }, pv: [uci] }];
const MODES: [mode: PlayMode, name: string][] = [
  ['free', 'تدريب هادي'],
  ['training', 'تدريب'],
  ['rated', 'مصنفة'],
];
/** أربع نقلات لك وأربع له: أقل منها يلغيها الاستسلام. */
const OPENING = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6'.split(' ');

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

async function giveUp(page: Page, mode: PlayMode) {
  if (mode === 'training') {
    await button(page, 'خروج').click();
    await button(page, 'أنهيها').click();
    return;
  }
  await button(page, 'استسلام').click();
  await page.waitForTimeout(450);
  await button(page, 'متأكد؟').click();
}

async function playOpening(page: Page) {
  for (let ply = 0; ply < OPENING.length; ply += 2) {
    await tapMove(page, OPENING[ply] ?? '');
    await expect.poll(async () => (await readDatabase(page))[0]?.moves.length).toBe(ply + 2);
  }
}

/** أربع نقلات وردودها، ثم استسلام، وتبقى الرقعة على الموقف الأخير. */
async function playAndGiveUp(page: Page, mode: PlayMode) {
  await setOpponent(page, {
    // ردوده، ثم أول نقلة له في المباراة الثانية وهو بالأبيض
    replies: [...OPENING.filter((_, i) => i % 2 === 1), 'd2d4', 'd2d4', 'd2d4', 'd2d4'],
    analysis: [...OPENING, 'e1g1'].map(line),
  });
  await openScreen(page, '/');
  await startGame(page, mode);
  await playOpening(page);
  await giveUp(page, mode);
  await expect(button(page, 'شوف النتيجة')).toBeVisible();
}

/** المباراة الأولى كما هي، والرقعة لمباراة ثانية بالأسود. */
async function expectNewGame(page: Page, first: GameRecord) {
  await expect.poll(async () => (await readDatabase(page)).length).toBe(2);
  await expect(button(page, 'شوف النتيجة')).toHaveCount(0);
  await expect(board(page)).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/3P4\//);
  const games = await readDatabase(page);
  expect(games.find(({ id }) => id === first.id)).toEqual(first);
  const second = games.find(({ id }) => id !== first.id);
  expect(second).toMatchObject({ mode: first.mode, playerColor: 'b', outcome: null, moves: ['d2d4'] });
}

for (const [mode, name] of MODES) {
  test.describe(name, () => {
    test.use({ storageState: savedState(QUICK) });

    test('النتيجة ثم × ثم زر الوضع: مباراة جديدة', async ({ page }) => {
      const errors = watchErrors(page);
      await playAndGiveUp(page, mode);
      const [first] = await readDatabase(page);
      await button(page, 'شوف النتيجة').click();
      await button(page, 'خروج').click();
      await startGame(page, mode);
      await expectNewGame(page, first as GameRecord);
      expect(errors).toEqual([]);
    });

    test('بعد مراجعة المباراة', async ({ page }) => {
      await playAndGiveUp(page, mode);
      const [first] = await readDatabase(page);
      await button(page, 'شوف النتيجة').click();
      await button(page, 'حلّل المباراة').click();
      await page.locator('.talk').waitFor();
      await button(page, 'خروج').click();
      await startGame(page, mode);
      await expectNewGame(page, first as GameRecord);
    });

    test('بالرجوع من المتصفح', async ({ page }) => {
      await playAndGiveUp(page, mode);
      const [first] = await readDatabase(page);
      await button(page, 'شوف النتيجة').click();
      await expect.poll(() => screenPath(page.url())).toBe('/result');
      await page.goBack();
      await expectNewGame(page, first as GameRecord);
    });
  });
}

test.describe('استرجاع نسخة فيها المباراة المفتوحة منتهية', () => {
  test.use({ storageState: savedState(QUICK) });
  for (const [mode, name] of MODES) {
    test(name, async ({ page }) => {
      await setOpponent(page, { replies: [...OPENING.filter((_, i) => i % 2 === 1), 'd2d4', 'd2d4'] });
      await openScreen(page, '/');
      await startGame(page, mode);
      await playOpening(page);
      // يترك المباراة مفتوحة في الذاكرة، ويروح للإعدادات من المتصفح
      await page.goBack();
      await button(page, 'خروج').click();
      const [open] = (await readDatabase(page)) as [GameRecord];
      const finished: GameRecord = {
        ...open,
        outcome: { winner: 'b', reason: 'resignation' },
        ...(mode === 'training' ? { training: EMPTY_LOG } : {}),
      };
      await button(page, 'الإعدادات').click();
      const choices = { ...DEFAULT_CHOICES, ...QUICK };
      const text = writeBackup({ games: [finished], placements: [], drills: [], practice: [], choices }, new Date());
      await page.locator('input[type="file"]').setInputFiles({
        name: 'نسخة.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      });
      await expect(page.getByText('رجعت مباراة وحدة')).toBeVisible();
      await button(page, 'رجوع').click();
      await startGame(page, mode);
      await expectNewGame(page, finished);
    });
  }
});

test.describe('الناقصة تبقى مفتوحة', () => {
  test.use({ storageState: savedState(QUICK) });
  test('الرجوع من المتصفح في نصها يكملها، ولا يبدأ غيرها', async ({ page }) => {
    await setOpponent(page, { replies: ['e7e5'] });
    await openScreen(page, '/');
    await startGame(page, 'free');
    await tapMove(page, 'e2e4');
    await expect.poll(async () => (await readDatabase(page))[0]?.moves.length).toBe(2);
    const fen = await board(page).getAttribute('data-fen');
    await page.goBack();
    await button(page, RESUME.free).click();
    await expect(board(page)).toHaveAttribute('data-fen', fen ?? '');
    expect(await readDatabase(page)).toHaveLength(1);
  });
});
