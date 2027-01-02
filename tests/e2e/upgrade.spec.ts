import type { DrillRecord } from '../../src/coach/drills/schedule';
import { gameMistakes, MISTAKES_VERSION } from '../../src/coach/drills/mistakes';
import type { AnalysisRecord, GameRecord } from '../../src/data/records';
import { GAME_LINES, analysesOf, linesOf, manyGames, UNFINISHED, USER_A, USER_B, USER_C, WON } from '../games';
import { placement } from '../placement';
import { PRACTICED } from '../practice';
import { playMove, THREAT_MOVES, THREAT_SCRIPT, trainingGame } from '../training';
import { databaseVersion, readDatabase, readDrills, readPractice, readStore, STORES } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { openScreen, reloadScreen, watchErrors } from './inspect';

/** قاعدة إصدار 4، بكل ما فيها، تصير 5: لا يضيع شيء ولا يتغير حرف، والمخزن الجديد فاضٍ. */
const drill = (key: string, streak: number, due: string | null): DrillRecord => ({
  key,
  streak,
  due,
  last: '2026-12-20',
  games: [USER_A.id],
});
const withId = (game: typeof WON, n: number) => ({ ...game, id: `user-${n}`, startedAt: `2026-12-2${n}T10:00:00.000Z` });
const ANALYZED = [withId(USER_A, 1), withId(USER_B, 2), withId(USER_C, 3)];
const GAMES = [
  ...manyGames(20),
  ...ANALYZED,
  UNFINISHED,
  { ...trainingGame(THREAT_MOVES), id: 'training-open' },
  { ...trainingGame(GAME_LINES.sample.slice(0, 7)), id: 'left', abandoned: true as const },
];
const ANALYSES = analysesOf(ANALYZED).map((record) => ({
  ...record,
  accuracy: 61,
  skills: { protect: 1, threats: 0, plan: { good: 4, total: 6 } },
}));
const DRILLS = [
  drill('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -', 2, '2027-01-06'),
  drill('r3k2r/8/8/8/8/8/8/R3K2R b KQkq -', 4, null),
];
const CHOICES = { coachId: 'noura' as const, strengths: { noura: 1200 }, welcomed: true };

test.describe('إصدار 4', () => {
  test.use({
    storageState: savedState(CHOICES, GAMES, ANALYSES, { version: 4, drills: DRILLS, placements: [placement()] }),
  });

  test('كل المخازن كما هي حرفيًا بعد الترقية إلى 5، وبعد التحديث', async ({ page }) => {
    const errors = watchErrors(page);
    await setOpponent(page, {});
    // الإعدادات لا تحسب شيئًا من التحليلات، فالمقارنة حرفية
    await openScreen(page, '/settings');
    const sorted = async (name: string) =>
      ((await readStore(page, name)) as { id?: string; key?: string }[]).sort((a, b) =>
        (a.id ?? a.key ?? '').localeCompare(b.id ?? b.key ?? ''),
      );
    const byId = <T extends { id?: string; key?: string }>(all: readonly T[]) =>
      [...all].sort((a, b) => (a.id ?? a.key ?? '').localeCompare(b.id ?? b.key ?? ''));
    for (const _ of ['الترقية', 'التحديث']) {
      expect(await databaseVersion(page)).toBe(5);
      expect(await sorted('games')).toEqual(byId(GAMES));
      expect(await sorted('analyses')).toEqual(byId(ANALYSES));
      expect(await sorted('drills')).toEqual(byId(DRILLS));
      expect(await sorted('placements')).toEqual([placement()]);
      expect((await readStore(page, 'choices'))[0]).toMatchObject(CHOICES);
      expect(await readPractice(page)).toEqual([]);
      await reloadScreen(page);
    }
    const names = await page.evaluate(async () => {
      const connection = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('chess-coach');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const all = [...connection.objectStoreNames];
      connection.close();
      return all;
    });
    expect(names.sort()).toEqual([...STORES].sort());
    expect(errors).toEqual([]);
  });
});

test.describe('إصدار 4 وفيه أسباب محسوبة بالحكم القديم', () => {
  // غلطاتها كما حفظها الإصدار 1: بلا «فرصتك»، وموعد محفوظ لكل تمرين منها
  const listOf = (game: GameRecord) => gameMistakes(game.moves, linesOf(game), game.playerColor);
  const old = analysesOf(ANALYZED).map((record, i) => ({
    ...record,
    mistakes: {
      version: 1,
      list: listOf(ANALYZED[i] as GameRecord).map(({ chanceBefore: _, chanceAfter: __, ...rest }) => rest),
    },
  })) as unknown as AnalysisRecord[];
  const keys = [...new Set(ANALYZED.flatMap((game) => listOf(game).filter(({ fit }) => fit === 'ok').map(({ key }) => key)))];
  const scheduled = keys.map((key, i) => ({
    ...drill(key, i % 4, i % 4 === 0 ? '2099-01-01' : '2099-02-01'),
    games: ANALYZED.filter((game) => listOf(game).some((one) => one.key === key)).map(({ id }) => id),
  }));
  test.use({ storageState: savedState({ welcomed: true }, ANALYZED, old, { version: 4, drills: scheduled }) });

  test('تُعاد الأسباب، والمواعيد كما هي، وتظهر مواقف «كمّل الفوز»', async ({ page }) => {
    expect(keys.length).toBeGreaterThan(5);
    const errors = watchErrors(page);
    await setOpponent(page, {});
    await openScreen(page, '/puzzles?tab=mistakes');
    const versions = async () =>
      ((await readStore(page, 'analyses')) as AnalysisRecord[]).map(({ mistakes }) => mistakes?.version);
    await expect.poll(versions).toEqual([MISTAKES_VERSION, MISTAKES_VERSION, MISTAKES_VERSION]);
    // كلها في موعدها البعيد: لا شيء حان وقته، ولا تمرين رجع جديدًا
    await expect(page.getByRole('button', { name: /^درّبني على غلطاتي/ })).toBeDisabled();
    await openScreen(page, '/puzzles?tab=wins');
    await expect(page.getByRole('button', { name: 'كمّلها', exact: true })).toBeVisible();
    const byKey = (all: readonly DrillRecord[]) => [...all].sort((a, b) => a.key.localeCompare(b.key));
    expect(byKey(await readDrills(page))).toEqual(byKey(scheduled));
    expect(errors).toEqual([]);
  });
});

test.describe('إصدار 5', () => {
  test.use({ storageState: savedState(CHOICES, [WON], [], { practice: PRACTICED }) });
  test('السجلات ترجع في ملف النسخة، و«امسح التقدم» يمسحها', async ({ page }) => {
    await openScreen(page, '/settings');
    expect((await readPractice(page)).sort((a, b) => a.key.localeCompare(b.key))).toEqual(
      [...PRACTICED].sort((a, b) => a.key.localeCompare(b.key)),
    );
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'تنزيل', exact: true }).click(),
    ]);
    const path = await download.path();
    await page.getByRole('button', { name: 'امسح التقدم وابدأ من جديد' }).click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'متأكد؟' }).click();
    await expect.poll(() => readPractice(page)).toEqual([]);

    await openScreen(page, '/settings');
    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByText(/^رجعت مباراة وحدة/)).toBeVisible();
    await expect.poll(async () => (await readPractice(page)).length).toBe(PRACTICED.length);
  });
});

test.describe('مباراة بدأت من خط افتتاحية، وفيها تنبيهات وخطة', () => {
  const log = {
    stops: [],
    questions: [],
    alerts: [{ kind: 'missed-mate' as const, n: 2 }],
    plans: [{ kind: 'castle', from: 1, to: null }],
  };
  const game = { ...trainingGame(THREAT_MOVES), opening: 'italian-1', training: log };
  test.use({ storageState: savedState(CHOICES, [game]) });
  test('إكمالها لا يضيّع منها شيئًا', async ({ page }) => {
    await setOpponent(page, THREAT_SCRIPT);
    await openScreen(page, '/play/training');
    await playMove(page, 'd2d3');
    await expect.poll(async () => (await readDatabase(page))[0]?.training?.stops.length).toBe(1);
    const [saved] = await readDatabase(page);
    expect(saved).toMatchObject({ opening: 'italian-1', training: { alerts: log.alerts, plans: log.plans } });
    expect(saved?.moves.length).toBeGreaterThan(game.moves.length);
  });
});
