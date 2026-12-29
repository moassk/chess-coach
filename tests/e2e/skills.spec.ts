import type { Page } from '@playwright/test';
import type { GameSkills } from '../../src/coach/skills';
import type { AnalysisRecord, GameRecord } from '../../src/data/records';
import { ANALYSIS_ENGINE } from '../../src/engine/stockfish/lines';
import { analysesOf, manyGames, WON } from '../games';
import { trainingGame } from '../training';
import { expect, savedState, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen } from './inspect';

const skill = (page: Page, name: string) => page.locator('.skill', { hasText: name });
const WAIT = 'نشوفها في مبارياتك';
const NAMES = ['حماية القطع', 'رؤية التهديد', 'خطة الوسط'];

/** مباريات محللة قالت كل واحدة منها هذا عن المهارات. */
const analyzed = (count: number, skills: GameSkills) => {
  const games = manyGames(count);
  const analyses = games.map(
    ({ id, moves }): AnalysisRecord => ({
      id,
      engine: ANALYSIS_ENGINE,
      lines: Array.from({ length: moves.length + 1 }, () => []),
      skills,
    }),
  );
  return { games, analyses };
};

test('بلا مباريات: لا حكم على أي مهارة', async ({ page }) => {
  await openScreen(page, '/');
  for (const name of NAMES) await expect(skill(page, name)).toContainText(WAIT);
  await expect(page.locator('.skill-bar')).toHaveCount(0);
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  // نقاطك والمهارات والاختبار والأوضاع الثلاثة: كلها ظاهرة بلا تمرير في كل مقاس
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe('8 مباريات محللة', () => {
  const { games, analyses } = analyzed(8, { protect: 5, threats: 0, plan: { good: 11, total: 14 } });
  test.use({ storageState: savedState({ welcomed: true }, games, analyses) });

  test('يترك قطعه: ضعيف. والوسط مثل غيره: متوسط. والتهديد نادر: ننتظر', async ({ page }, info) => {
    await openScreen(page, '/');
    await expect(skill(page, 'حماية القطع')).toContainText('ضعيف');
    await expect(skill(page, 'خطة الوسط')).toContainText('متوسط');
    await expect(page.locator('.skill-bar')).toHaveCount(2);
    await expect(skill(page, 'رؤية التهديد')).toContainText(WAIT);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/home-skills.png` });
  });
});

test.describe('أسئلة التهديد في التدريب', () => {
  const asked: GameRecord = trainingGame(WON.moves, {
    outcome: WON.outcome,
    training: {
      stops: [],
      questions: Array.from({ length: 15 }, (_, n) => ({ n, right: true, wrongTaps: 1 })),
    },
  });
  test.use({ storageState: savedState({ welcomed: true }, [asked]) });

  test('جواب بعد ضغطة غلط لا يُحسب صحيحًا', async ({ page }) => {
    await openScreen(page, '/');
    await expect(skill(page, 'رؤية التهديد')).toContainText('ضعيف');
    await expect(skill(page, 'حماية القطع')).toContainText(WAIT);
  });
});

test.describe('مباراة حُللت قبل الخطوة 7', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON], analysesOf([WON])) });

  test('تُحسب مهاراتها مرة من تحليلها المحفوظ، والتحليل نفسه لا يتغير', async ({ page }) => {
    const read = () =>
      page.evaluate(async () => {
        const wait = <T>(request: IDBRequest<T>) =>
          new Promise<T>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        const connection = await wait(indexedDB.open('chess-coach'));
        const [saved] = await wait(connection.transaction('analyses').objectStore('analyses').getAll());
        connection.close();
        return saved as AnalysisRecord;
      });
    await openScreen(page, '/');
    await expect.poll(async () => (await read()).skills?.plan.total).toBeGreaterThan(0);
    const [before] = analysesOf([WON]);
    expect((await read()).lines).toEqual(before?.lines);
    await reloadScreen(page);
    await expect(skill(page, 'حماية القطع')).toContainText(WAIT);
  });
});
