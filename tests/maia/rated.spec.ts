import { expect, test, type Page } from '@playwright/test';
import { pointsText, ratingOf, startingRating, UNKNOWN_POINTS } from '../../src/coach/rating';
import { autoStrength } from '../../src/coach/strength';
import { playerRating } from '../../src/data/playerRating';
import type { GameRecord } from '../../src/data/records';
import { seededRandom } from '../../src/engine/pick';
import { legalMoves } from '../../src/engine/rules';
import { readDatabase } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { openScreen, reloadScreen, startGame, watchErrors } from '../e2e/inspect';
import { loadStockfish } from '../engine/stockfish';
import { manyGames } from '../games';

/** مباراة مصنفة كاملة ضد Maia الحقيقي: كاللاعب، بالمتصفحين وباللونين. */
const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  welcomed: true,
};
/** لاعب آلي: أفضل نقلة في الغالب، وعشوائية في الباقي. */
const RANDOM_MOVES = 0.3;

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const fenOf = async (page: Page) => (await page.locator('.board').getAttribute('data-fen')) ?? '';
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);

async function play(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
  if (uci.length > 4) await button(page, 'وزير').click();
}

/** أي أثر للمدرب أو للتحليل. */
const TRACES = /تحلّل|يحلّل|دقة|فرصت|أفضل نقلة|غلط|انتبه|أهدد|الدرس|درسك/;

const past: GameRecord = {
  ...(manyGames(1)[0] as GameRecord),
  mode: 'rated',
  playerColor: 'w',
  strength: 700,
  outcome: { winner: 'w', reason: 'checkmate' },
};

for (const [name, player, before] of [
  ['بالأبيض', 'w', []],
  ['بالأسود', 'b', [past]],
] as const) {
  test.describe(`مصنفة كاملة ${name}`, () => {
    test.use({ storageState: savedState(QUICK, [...before]) });

    test('المدرب ساكت إلى النهاية، والإغلاق والخروج يرجعان لمكانها، والنقاط من النتيجة', async ({
      page,
    }, info) => {
      test.setTimeout(300_000);
      const errors = watchErrors(page);
      const engine = await loadStockfish();
      const random = seededRandom((player === 'w' ? 31 : 32) + (info.project.name === 'webkit' ? 10 : 0));
      const start = playerRating([...before], []);
      await openScreen(page, '/');
      await expect(page.locator('.home-points')).toHaveText(pointsText(start.points, start.ratedGames));
      await startGame(page, 'rated');
      await expect(page.locator('.opponent')).toContainText(String(autoStrength(start.points)));

      const over = button(page, 'شوف النتيجة');
      for (let turn = 0; ; turn += 1) {
        await expect(async () => {
          const mine = (await fenOf(page)).split(' ')[1] === player;
          expect((await over.isVisible()) || (mine && (await page.getByText('دورك').isVisible()))).toBe(true);
        }).toPass({ timeout: 25_000, intervals: [30] });
        if (await over.isVisible()) break;
        expect(await page.locator('main').textContent()).not.toMatch(TRACES);
        await expect(page.locator('.speech, .badge, .score')).toHaveCount(0);
        const fen = await fenOf(page);
        if (turn === 5) {
          await reloadScreen(page);
          await expect.poll(() => fenOf(page), { timeout: 15_000 }).toBe(fen);
        }
        if (turn === 9) {
          await button(page, 'خروج').click();
          await button(page, /^كمّل مصنفتك/).click();
          await expect.poll(() => fenOf(page)).toBe(fen);
        }
        const best = (await engine.probe(fen))?.[0]?.pv[0];
        const options = legalMoves(fen).filter((uci) => !/[rbn]$/.test(uci.slice(4)));
        const pick = options[Math.floor(random() * options.length)] as string;
        await play(page, best && random() > RANDOM_MOVES ? best : pick);
        await page.locator(`.board:not([data-fen="${fen}"])`).waitFor();
      }

      const games = await readDatabase(page);
      const game = games.find(({ id }) => id !== past.id) as GameRecord;
      expect(game).toMatchObject({ mode: 'rated', playerColor: player });
      expect(game.outcome).not.toBeNull();
      // الرقم المعروض هو نفسه من السجلات، محسوبًا هنا من جديد
      const score = game.outcome?.winner === null ? 0.5 : game.outcome?.winner === player ? 1 : 0;
      const results = [
        ...before.map(({ id, startedAt, strength }) => ({ id, startedAt, strength, score: 1 as const })),
        { id: game.id, startedAt: game.startedAt, strength: game.strength, score } as const,
      ];
      const rating = ratingOf(startingRating(UNKNOWN_POINTS, false), results);
      await over.click();
      const line = page.locator('.result-points');
      await expect(line).toContainText(`نقاطك ${pointsText(rating.points, rating.ratedGames)}`);
      await page.screenshot({ path: `screenshots/maia-rated-${player}-${info.project.name}.png` });
      // التحليل يظهر بعد النهاية
      await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
      await button(page, 'خروج').click();
      await expect(page.locator('.home-points')).toHaveText(pointsText(rating.points, rating.ratedGames));
      console.log(
        info.project.name,
        name,
        `${game.outcome?.reason} بعد ${game.moves.length} نصف نقلة ضد ${game.strength}: ${start.points} ثم ${rating.points}`,
      );
      expect(errors).toEqual([]);
    });
  });
}
