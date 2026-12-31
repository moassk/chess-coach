import type { Page } from '@playwright/test';
import type { AnalysisRecord, GameRecord } from '../../src/data/records';
import { ANALYSIS_ENGINE } from '../../src/engine/stockfish/lines';
import { analysesOf, DRAWN, linesOf, manyGames, UNFINISHED, WON } from '../games';
import { readDatabase } from './database';
import { analyzedPositions, expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, RESUME, watchErrors } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const myTurn = (page: Page) => expect(page.getByText('دورك')).toBeVisible();

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

/** المكتوب في مخزن التحليلات، بدون المرور على التطبيق. */
const readAnalyses = (page: Page): Promise<AnalysisRecord[]> =>
  page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const connection = await wait(indexedDB.open('chess-coach'));
    const all = await wait(connection.transaction('analyses').objectStore('analyses').getAll());
    connection.close();
    return all as AnalysisRecord[];
  });

const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  welcomed: true,
};
const PROGRESS = /تحلّل|يحلّل|موقف|تحليل مباراتك/;

test.describe('أثناء اللعب', () => {
  // مباراة الجمود ناقصة نقلتين: الأبيض ثم الأسود ثم الأبيض وينتهي
  const almost: GameRecord = { ...DRAWN, moves: DRAWN.moves.slice(0, 16), outcome: null };
  test.use({ storageState: savedState(QUICK, [almost]) });

  test('يحلل بصمت، ثم الجدول بعد النهاية، ويُحفظ ولا يُعاد', async ({ page }) => {
    const errors = watchErrors(page);
    const [mine, reply, last] = DRAWN.moves.slice(16) as [string, string, string];
    await setOpponent(page, { replies: [reply], analysis: linesOf(DRAWN) });
    await openScreen(page, '/play/free');
    await myTurn(page);
    // يلحق مواقف المباراة المحفوظة، ولا يظهر أي أثر
    await expect.poll(async () => (await analyzedPositions(page)).at(-1)).toBe(16);
    await expect(page.locator('main')).not.toContainText(PROGRESS);
    await expect(page.locator('progress')).toHaveCount(0);
    expect(await readAnalyses(page)).toEqual([]);

    await tapMove(page, mine);
    await myTurn(page);
    await expect.poll(async () => (await analyzedPositions(page)).at(-1)).toBe(18);
    await expect(page.locator('main')).not.toContainText(PROGRESS);
    await tapMove(page, last);
    await expect(page.getByText('تعادل بالجمود')).toBeVisible();
    // كل موقف مرة، بترتيبه
    await expect
      .poll(() => analyzedPositions(page))
      .toEqual(Array.from({ length: 20 }, (_, i) => i));
    await expect
      .poll(() => readAnalyses(page))
      .toEqual([{ id: almost.id, engine: ANALYSIS_ENGINE, lines: linesOf(DRAWN) }]);

    await button(page, 'شوف النتيجة').click();
    await expect(page.getByRole('table')).toBeVisible();
    await reloadScreen(page);
    await expect(page.getByRole('table')).toBeVisible();
    expect(await analyzedPositions(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('الخصم يفكر: ما يبدأ أي موقف إلى أن يرد', async ({ page }) => {
    await setOpponent(page, { replies: [], analysis: linesOf(DRAWN) });
    await openScreen(page, '/play/free');
    await expect.poll(async () => (await analyzedPositions(page)).at(-1)).toBe(16);
    // الخصم الوهمي بلا ردود، فيبقى يفكر
    await tapMove(page, DRAWN.moves[16] as string);
    await expect(page.getByText('يفكّر')).toBeVisible();
    await page.waitForTimeout(600);
    expect((await analyzedPositions(page)).at(-1)).toBe(16);
  });
});

test.describe('مباراة منتهية بدون تحليل محفوظ', () => {
  test.use({ storageState: savedState(QUICK, [WON]) });

  test('التقدم بالأرقام، والنتيجة ظاهرة، والتحليل ينتظر', async ({ page }, info) => {
    await setOpponent(page, { analysis: linesOf(WON).slice(0, 34) });
    await openScreen(page, '/result');
    await expect(page.getByText('34 من 78 موقف')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'فزت بكش مات' })).toBeVisible();
    await expect(button(page, 'حلّل المباراة')).toBeDisabled();
    await expect(button(page, 'لعبة جديدة')).toBeEnabled();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/analysis-progress.png` });

    await openScreen(page, '/review');
    await expect(page.getByText('34 من 78 موقف')).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  });

  test('الفشل: رسالة وزر، والنتيجة باقية، والإعادة تكمل', async ({ page }, info) => {
    // تعطل واحد يُصلح لوحده، واثنان يوصلان للاعب
    await setOpponent(page, { analysis: linesOf(WON), analysisFailures: 2 });
    await openScreen(page, '/result');
    await expect(page.getByText('ما قدرنا نحلّل المباراة')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'فزت بكش مات' })).toBeVisible();
    await expect(page.getByText('39 نقلة، تدريب هادي')).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/analysis-failed.png` });
    await button(page, 'حاول مرة ثانية').click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect.poll(async () => (await readAnalyses(page)).length).toBe(1);
  });

  test('امسح التقدم يمسح التحليل أيضًا', async ({ page }) => {
    await setOpponent(page, { analysis: linesOf(WON) });
    await openScreen(page, '/result');
    await expect.poll(async () => (await readAnalyses(page)).length).toBe(1);
    await openScreen(page, '/settings');
    await button(page, 'امسح التقدم وابدأ من جديد').click();
    await page.waitForTimeout(450);
    await button(page, 'متأكد؟').click();
    await expect.poll(() => readAnalyses(page)).toEqual([]);
    expect(await readDatabase(page)).toEqual([]);
  });
});

for (const [name, change] of [
  ['بمحرك أقدم', { engine: 'stockfish-18/10/2' }],
  ['لا يخص نقلات المباراة', { lines: linesOf(WON).slice(0, 40) }],
] as const) {
  test.describe(`تحليل محفوظ ${name}`, () => {
    const [record] = analysesOf([WON]) as [AnalysisRecord];
    test.use({ storageState: savedState(QUICK, [WON], [{ ...record, ...change }]) });
    test('يُعاد ويُكتب فوقه', async ({ page }) => {
      await setOpponent(page, { analysis: linesOf(WON) });
      await openScreen(page, '/result');
      await expect(page.getByRole('table')).toBeVisible();
      await expect.poll(() => readAnalyses(page)).toEqual([record]);
    });
  });
}

test.describe('ترقية قاعدة قبل الخطوة 4', () => {
  const games = [...manyGames(50), UNFINISHED];
  test.use({ storageState: savedState({ ...QUICK, coachId: 'noura' }, games, [], { version: 1 }) });

  test('50 مباراة وواحدة ناقصة تبقى كلها كما هي، والتحليل ينحفظ', async ({ page }) => {
    await openScreen(page, '/');
    await expect(page.getByRole('button', { name: RESUME.free })).toBeVisible();
    await openScreen(page, '/train');
    await expect(page.locator('.coach-line')).toContainText('نورة');
    await openScreen(page, '/');
    const byId = (all: GameRecord[]) => [...all].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(await readDatabase(page))).toEqual(byId(games));
    expect(await readAnalyses(page)).toEqual([]);

    await page.getByRole('button', { name: RESUME.free }).click();
    await expect(page.locator('.moves-table tbody tr')).toHaveCount(UNFINISHED.moves.length / 2);
    await myTurn(page);
    const version = await page.evaluate(async () => {
      const databases = await indexedDB.databases();
      return databases.find(({ name }) => name === 'chess-coach')?.version;
    });
    expect(version).toBe(5);
  });
});

test.describe('النسخة الاحتياطية', () => {
  test.use({ storageState: savedState(QUICK, [WON], analysesOf([WON])) });
  test('فيها المباراة بدون تحليلها', async ({ page, isMobile }) => {
    test.skip(isMobile, 'الجوال يفتح ورقة المشاركة، ومحتوى الملف نفسه');
    await openScreen(page, '/settings');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(page, 'تنزيل').click(),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(backup.games).toEqual([WON]);
    expect(Object.keys(backup).sort()).toEqual([
      'app',
      'choices',
      'drills',
      'games',
      'placements',
      'practice',
      'savedAt',
      'version',
    ]);
    expect(JSON.stringify(backup)).not.toMatch(/analys|stockfish|"pv"/);
  });
});
