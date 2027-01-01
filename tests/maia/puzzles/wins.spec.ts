import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_CHOICES, type GameRecord } from '../../../src/data/records';
import { winChance } from '../../../src/coach/winChance';
import { Game } from '../../../src/engine/game';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { readDatabase, readDrills, readPractice } from '../../e2e/database';
import { savedState } from '../../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../../e2e/inspect';
import { loadStockfish } from '../../engine/stockfish';
import { analysesOf, USER_A, USER_C } from '../../games';

/** «كمّل الفوز» في المتصفح ضد Maia الحقيقي، وStockfish الحقيقي حكم. اللاعب الآلي يلعب بمحرك Node. */
const board = (page: Page) => page.locator('.board');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.locator('.play-slot-title');
const fenOf = async (page: Page) => (await board(page).getAttribute('data-fen')) ?? '';

async function tap(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  if (uci.length > 4) await button(page, 'وزير').click();
}
/** دورك من جديد، أو انتهى. */
async function settled(page: Page, player: 'w' | 'b'): Promise<string | null> {
  let shown: string | null = null;
  await expect(async () => {
    shown = (await title(page).isVisible()) ? await title(page).textContent() : null;
    expect(shown !== null || ((await button(page, 'أسهم').isVisible()) && (await fenOf(page)).split(' ')[1] === player)).toBe(true);
  }).toPass({ timeout: 25_000, intervals: [30] });
  return shown;
}
/** أفضل نقلة لا ترجعه إلى موقف مر عليه: التكرار تعادل. */
async function best(engine: UciEngine, fen: string, seen: Set<string>): Promise<string> {
  const lines = (await engine.probe(fen)) ?? [];
  const placeOf = (uci: string) => new Game([uci], fen).position.fen.split(' ').slice(0, 4).join(' ');
  const moves = lines.flatMap(({ pv }) => pv[0] ?? []);
  const uci = moves.find((move) => !seen.has(placeOf(move))) ?? moves[0] ?? '';
  seen.add(placeOf(uci));
  return uci;
}

for (const [name, game] of [
  ['بالأبيض', USER_C],
  ['بالأسود', USER_A],
] as [string, GameRecord][]) {
  test.describe(name, () => {
    const choices = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
    test.use({ storageState: savedState(choices, [game], analysesOf([game])) });
    const player = game.playerColor;

    test('ضياع ثم «أعد من هنا» ثم فوز إلى كش المات', async ({ page }, info) => {
      test.setTimeout(240_000);
      const errors = watchErrors(page);
      const engine = await loadStockfish();
      await openScreen(page, '/puzzles/win');
      await expect(page.locator('.speech-text')).toHaveText(/^عندك /);
      const before = await readDatabase(page);
      const start = await fenOf(page);
      const place = await board(page).boundingBox();

      // نقلة يراها المحرك ضياعًا
      let worst = '';
      for (const { uci } of new Game([], start).position.legal) {
        const next = new Game([uci], start).position;
        const [reply] = next.outcome ? [] : ((await engine.probe(next.fen)) ?? []);
        if (reply && 100 - winChance(reply.score) < 45) {
          worst = uci;
          break;
        }
      }
      // في ج كل نقلة تفوز إلا الجمود نفسه
      await tap(page, worst || 'f2g3');
      expect(await settled(page, player)).toBe('ضاع الفوز هنا');
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.screenshot({ path: `screenshots/maia-win-lost-${player}-${info.project.name}.png` });
      await expect.poll(async () => (await readPractice(page))[0]).toMatchObject({ kind: 'win', streak: 0, clean: false });
      await button(page, 'أعد من هنا').click();
      await expect(board(page)).toHaveAttribute('data-fen', start);

      let end: string | null = null;
      let moves = 0;
      const seen = new Set<string>();
      while (end === null) {
        if (moves > 90) throw new Error('لم تنتهِ');
        await tap(page, await best(engine, await fenOf(page), seen));
        moves += 1;
        end = await settled(page, player);
        expect(await board(page).boundingBox()).toEqual(place);
      }
      expect(end).toBe('كملتها');
      expect(new Game([], await fenOf(page)).position.outcome?.winner).toBe(player);
      await expect.poll(async () => (await readPractice(page))[0]?.streak).toBe(2);
      // لا مباراة سُجلت، ولا تمرين
      expect(await readDatabase(page)).toEqual(before);
      expect(await readDrills(page)).toEqual([]);
      expect(errors).toEqual([]);
      console.log(info.project.name, name, `كملتها بعد ${moves} نقلة`);
    });
  });
}
