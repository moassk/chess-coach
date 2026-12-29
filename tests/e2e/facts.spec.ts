import type { Page } from '@playwright/test';
import { factCard, TRIAL_FACT } from '../../src/coach/talk/factCard';
import { trialMoves, type Trial } from '../../src/coach/talk/trial';
import { talkGameWithout } from '../coach/talkGame';
import { analysesOf, linesOf, USER_A, USER_B } from '../games';
import { fakeLines, linesFor } from '../trial';
import { readEverything } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** زر «نسخ بطاقة الحقائق»: على الكمبيوتر الواسع وحده. نصها نفسه في factCard.test.ts. */
const NAME = 'نسخ بطاقة الحقائق';
const copyButton = (page: Page) => page.locator('.copy-facts');
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1100;
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

for (const { name, game, ply, tried } of [
  { name: 'بالأبيض', game: USER_B, ply: 20, tried: ['e7g6', 'e4f6'] },
  { name: 'بالأسود', game: USER_A, ply: 15, tried: ['b1c3', 'a7a6'] },
]) {
  const talk = talkGameWithout(game, linesOf(game));
  const base = game.moves.slice(0, ply + 1);
  const probes = fakeLines(tried.map((_, i) => [...base, ...tried.slice(0, i + 1)]));

  test.describe(`بطاقة الحقائق ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });
    test.beforeEach(async ({ page, context, browserName }) => {
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await setOpponent(page, { probes });
    });

    test('تحت 1100 غير موجود في الصفحة، ومنه يظهر، ومع تغيير العرض أيضًا', async ({ page }) => {
      await openScreen(page, `/review?view=all&at=${ply + 1}`);
      await page.locator('.talk').waitFor();
      await expect(copyButton(page)).toHaveCount(isWide(page) ? 1 : 0);
      if (!isWide(page)) return expect(page.getByText(NAME)).toHaveCount(0);
      await page.setViewportSize({ width: 1099, height: 800 });
      await expect(copyButton(page)).toHaveCount(0);
      await page.setViewportSize({ width: 1100, height: 800 });
      await expect(copyButton(page)).toBeVisible();
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      // البداية والختام بلا نقلة نتكلم عنها
      await openScreen(page, '/review?view=all&at=end');
      await page.locator('.talk').waitFor();
      await expect(copyButton(page)).toHaveCount(0);
    });

    test('مقفل قبل الجواب، ثم ينسخ بطاقة النقلة ويقول «انتسخت»، وفي التجربة بطاقتها', async ({ page }) => {
      test.skip(!isWide(page), 'الزر غير موجود');
      const errors = watchErrors(page);
      await openScreen(page, `/review?view=key&at=${ply + 1}`);
      await expect(page.locator('.talk-answers')).toBeVisible();
      await expect(copyButton(page)).toBeDisabled();
      await page.getByRole('button', { name: 'ما أدري', exact: true }).click();
      const place = await page.locator('.board').boundingBox();
      const before = await readEverything(page);
      await copyButton(page).click();
      await expect(copyButton(page)).toHaveText('انتسخت');
      expect(await copied(page)).toBe(
        factCard({ game: talk, moves: base, tried: null, linesAt: (at) => talk.lines[at], wide: null }),
      );
      await expect(copyButton(page)).toHaveText(NAME, { timeout: 4000 });

      const trial: Trial = { base, tried };
      for (const uci of tried) {
        await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
        await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
        await expect(page.locator('.talk p')).not.toHaveText('لحظة، أشوفها.');
      }
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await copyButton(page).click();
      await expect(copyButton(page)).toHaveText('انتسخت');
      const text = await copied(page);
      expect(text).toBe(
        factCard({
          game: talk,
          moves: trialMoves(trial),
          tried: tried.length,
          linesAt: linesFor(talk, trial, probes),
          // المحرك الوهمي يعطي الموقف خطًا واحدًا
          wide: null,
        }),
      );
      expect(text).toContain(TRIAL_FACT);
      expect(await page.locator('.board').boundingBox()).toEqual(place);
      expect(await readEverything(page)).toBe(before);
      expect(errors).toEqual([]);
    });
  });
}
