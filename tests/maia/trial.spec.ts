import { expect, test, type Page } from '@playwright/test';
import { chanceIn } from '../../src/coach/talk/trial';
import { Game } from '../../src/engine/game';
import { seededRandom } from '../../src/engine/pick';
import { readEverything } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../e2e/inspect';
import { loadStockfish } from '../engine/stockfish';
import { talkGameWithout } from '../coach/talkGame';
import { analysesOf, linesOf, USER_A, USER_B } from '../games';

/** مراجعة كاملة بالمحرك الحقيقي، وفيها عشر تجارب. أرقامها تُقارن بالمحرك نفسه في Node. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const talk = (page: Page) => page.locator('.talk').textContent();
const tap = async (page: Page, uci: string) => {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  if (uci.length > 4) await button(page, 'وزير').click();
};
const BUSY = 'لحظة، أشوفها.';

for (const [name, record] of [
  ['بالأبيض', USER_B],
  ['بالأسود', USER_A],
] as const) {
  test.describe(`مراجعة كاملة بعشر تجارب ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [record], analysesOf([record])) });

    test('الأرقام رقم المحرك، والسريعة لآخرها، والخروج لا يصله شيء، ولا شيء يُكتب', async ({ page }, info) => {
      test.setTimeout(240_000);
      const errors = watchErrors(page);
      const engine = await loadStockfish();
      const game = talkGameWithout(record, linesOf(record));
      const random = seededRandom(record.playerColor === 'w' ? 7 : 8);
      const { moves } = record;
      const did: Record<string, number> = {};
      const count = (what: string) => (did[what] = (did[what] ?? 0) + 1);
      /** نقلات قانونية عشوائية بعد هذه، ولا تنتهي بها المباراة. */
      const walk = (from: readonly string[], length: number): string[] => {
        const made: string[] = [];
        while (made.length < length) {
          const { legal } = new Game([...from, ...made]).position;
          const options = legal.map(({ uci }) => uci).filter((uci) => !/[rbn]$/.test(uci.slice(4)));
          const uci = options[Math.floor(random() * options.length)] as string;
          if (new Game([...from, ...made, uci]).position.outcome) break;
          made.push(uci);
        }
        return made;
      };
      const expectResult = async (all: readonly string[]) => {
        const { position } = new Game(all);
        const lines = await engine.probe(position.fen);
        const chance = Math.round(chanceIn(game, position, lines ?? undefined) ?? NaN);
        await expect(board(page)).toHaveAttribute('data-fen', position.fen);
        await expect(page.locator('.talk-aside')).toHaveText(new RegExp(`← ${chance}%$`), { timeout: 15_000 });
        await expect(page.locator('.talk p')).not.toHaveText(BUSY);
        await expect(page.locator('.arrow')).toHaveCount(1);
        await expect(page.locator('.talk p')).not.toContainText('ما قدرت أحسبها');
        return lines?.[0]?.pv[0] ?? '';
      };

      await openScreen(page, '/review?view=all&at=1');
      await page.locator('.talk').waitFor({ timeout: 60_000 });
      const place = await board(page).boundingBox();
      const before = await readEverything(page);
      // مكان كل تجربة على طول المباراة
      const spots = new Map(
        Array.from({ length: 10 }, (_, i) => [Math.floor(((i + 0.5) * (moves.length - 1)) / 10), i] as const),
      );
      for (const ply of moves.keys()) {
        const real = moves.slice(0, ply + 1);
        await expect(board(page)).toHaveAttribute('data-fen', new Game(real).position.fen);
        const spot = spots.get(ply);
        if (spot !== undefined) {
          const said = await talk(page);
          const kind = (['عادية', 'سريعة', 'خروج', 'رده', 'سريعة ثم خروج'] as const)[spot % 5];
          const tried = walk(real, kind === 'سريعة' || kind === 'سريعة ثم خروج' ? 4 : 2);
          if (kind === 'عادية') {
            for (const i of tried.keys()) {
              await tap(page, tried[i] as string);
              await expectResult([...real, ...tried.slice(0, i + 1)]);
            }
            await button(page, 'رجّع نقلة').click();
            await expectResult([...real, ...tried.slice(0, -1)]);
          } else if (kind === 'سريعة') {
            for (const uci of tried) await tap(page, uci);
            await expectResult([...real, ...tried]);
          } else if (kind === 'رده') {
            await tap(page, tried[0] as string);
            const reply = await expectResult([...real, tried[0] as string]);
            await page.locator('.trial-reply').click();
            await expectResult([...real, ...tried.slice(0, 1), reply]);
          } else {
            // يخرج والمحرك يحسب
            for (const uci of kind === 'خروج' ? tried.slice(0, 1) : tried) await tap(page, uci);
            await button(page, 'ارجع للمباراة').click();
            await page.waitForTimeout(900);
          }
          count(kind ?? '');
          expect(await board(page).boundingBox()).toEqual(place);
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          if (await button(page, 'ارجع للمباراة').isVisible()) await button(page, 'ارجع للمباراة').click();
          await expect(page.locator('.board--trial')).toHaveCount(0);
          expect(await talk(page)).toBe(said);
        }
        await page.keyboard.press('ArrowLeft');
      }
      await expect(page.getByRole('heading', { level: 2 })).toHaveText('الختام');
      expect(Object.values(did).reduce((sum, times) => sum + times, 0)).toBe(10);
      expect(await readEverything(page)).toBe(before);
      expect(errors).toEqual([]);
      console.log(info.project.name, name, 'تجارب:', JSON.stringify(did));
    });
  });
}
