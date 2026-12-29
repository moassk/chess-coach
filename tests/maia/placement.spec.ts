import { expect, test, type Page } from '@playwright/test';
import bank from '../../src/coach/placement/bank.json' with { type: 'json' };
import { answerOf, type PlacementItem } from '../../src/coach/placement/item';
import { TEST_REACH } from '../../src/coach/rating';
import type { PlacementRecord } from '../../src/data/records';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import { readDatabase, readPlacements } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { openScreen, reloadScreen, watchErrors } from '../e2e/inspect';
import { measured } from '../placement';
import { loadMaia } from './node';

/** «اعرف مستواي» كاملًا ضد Maia الحقيقي. اللاعب Maia آخر داخل Node، بقوة معروفة. */
const ITEMS = bank as unknown as PlacementItem[];
const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  welcomed: true,
};
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
/** قصيرة المهلة: الرقعة تختفي إذا انتهت المباراة بين سطرين */
const fenOf = async (page: Page) =>
  (await page.locator('.board').getAttribute('data-fen', { timeout: 2_000 }).catch(() => null)) ?? '';
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const PROMOTIONS: Record<string, string> = { q: 'وزير', r: 'قلعة', b: 'فيل', n: 'حصان' };

async function play(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
  if (uci.length > 4) await button(page, PROMOTIONS[uci.slice(4)] ?? 'وزير').click();
}

const earlier = measured('earlier', '2026-12-10T10:00:00.000Z', 800);
for (const [name, color, strength, choice, before] of [
  ['أول اختبار بالأبيض', 'w', 1000, /^ألعب أحيانًا/, []],
  ['إعادة بالأسود', 'b', 700, /^جديد/, [earlier]],
] as const) {
  test.describe(name, () => {
    test.use({ storageState: savedState(QUICK, [], [], { placements: [...before] }) });

    test('8 مواقف و20 نقلة، بإغلاق في كل مرحلة، ثم النتيجة والمراجعة', async ({ page }, info) => {
      test.setTimeout(300_000);
      const errors = watchErrors(page);
      const maia = await loadMaia();
      const random = seededRandom(strength + (info.project.name === 'webkit' ? 1 : 0));
      const choose = async (fen: string, opponent: number) =>
        pickMove((await maia.evaluate({ fen, ...opponentElos(strength, opponent) })).moves, random);
      const current = async () =>
        (await readPlacements(page)).find(({ id }) => id !== earlier.id) as PlacementRecord;

      await openScreen(page, '/test');
      await button(page, choice).click();
      for (let n = 1; n <= 8; n += 1) {
        await expect(page.locator('.placement-count')).toHaveText(`${n} من 8`);
        const { items } = await current();
        const item = ITEMS.find(({ id }) => id === items[n - 1]) as PlacementItem;
        await play(page, await choose(item.fen, strength));
        if (n === 4) await reloadScreen(page);
      }

      const { strength: opponent, playerColor } = (await current()).game;
      expect(playerColor).toBe(color);
      for (let n = 1; n <= 20; n += 1) {
        const finished = page.locator('.placement-points');
        await expect(async () => {
          // كش مات قبل النقلة 20: النتيجة ظهرت، ولا رقعة نقرأ منها
          if (await finished.isVisible()) return;
          const mine = (await fenOf(page)).split(' ')[1] === color;
          expect(mine && (await page.getByText('دورك').isVisible())).toBe(true);
        }).toPass({ timeout: 25_000, intervals: [30] });
        if (await finished.isVisible()) break;
        const fen = await fenOf(page);
        if (n === 7) {
          await reloadScreen(page);
          await expect.poll(() => fenOf(page), { timeout: 15_000 }).toBe(fen);
          await expect(page.getByText('دورك')).toBeVisible();
        }
        await play(page, await choose(fen, opponent));
        // إغلاق أثناء حساب النتيجة: يكمله لما يرجع
        if (n === 20) await reloadScreen(page);
        else await page.locator(`.board:not([data-fen="${fen}"]), .placement-points`).waitFor();
      }

      await expect(page.locator('.home-points')).toHaveText(/^\d+/, { timeout: 60_000 });
      const { result, chosen, items, answers, game } = await current();
      expect(result).not.toBeNull();
      const shown = Number.parseInt((await page.locator('.home-points').textContent()) ?? '', 10);
      if (before.length === 0) {
        expect(Math.abs(shown - chosen)).toBeLessThanOrEqual(TEST_REACH);
        await expect(page.getByText('هذا تقدير أولي، والمصنفة هي اللي تضبطه.')).toBeVisible();
      } else {
        expect(shown).toBe(result?.level);
        await expect(page.getByText('الاختبار اللي قبله: 800')).toBeVisible();
      }
      await page.screenshot({ path: `screenshots/maia-placement-${color}-${info.project.name}.png` });

      await button(page, 'راجع المواقف').click();
      for (let n = 1; n <= 8; n += 1) {
        await expect(page.locator('.placement-count')).toHaveText(`${n} من 8`);
        const item = ITEMS.find(({ id }) => id === items[n - 1]) as PlacementItem;
        const title = answers[n - 1] === answerOf(item) ? 'صح عليك' : 'فيه أحسن منها';
        await expect(page.locator('.placement-verdict h2')).toHaveText(title);
        await button(page, n < 8 ? 'التالي' : 'خلصنا').click();
      }
      // المباراة القصيرة لا تدخل «مبارياتي»
      expect(await readDatabase(page)).toEqual([]);
      console.log(
        info.project.name,
        `${name}: لاعب آلي بقوة ${strength} اختار ${chosen}، حل ${answers.filter((move, i) => move === answerOf(ITEMS.find(({ id }) => id === items[i]) as PlacementItem)).length} من 8 ولعب ${Math.ceil(game.moves.length / 2)} نقلة، والقياس ${result?.level} ± ${result?.margin}`,
      );
      expect(errors).toEqual([]);
    });
  });
}
