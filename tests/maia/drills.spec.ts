import { expect, test, type Page } from '@playwright/test';
import { DEEPER_LIMIT, isDoubtful, judgeAnswer, judgeDeeper } from '../../src/coach/drills/judge';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { readDatabase, readDrills } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from '../e2e/inspect';
import { loadStockfish } from '../engine/stockfish';
import { analysesOf, linesOf, USER_A, USER_B } from '../games';

/** جلسة كاملة بالمحرك الحقيقي: نقلات ليست في التحليل المحفوظ، وحكمها يطابق المحرك نفسه في Node. */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const board = (page: Page) => page.locator('.board');
const says = (page: Page) => page.locator('.speech-text');

for (const [name, game] of [
  ['بالأبيض', USER_B],
  ['بالأسود', USER_A],
] as [string, GameRecord][]) {
  test.describe(name, () => {
    const choices = { settings: { ...DEFAULT_CHOICES.settings, confirmMove: false }, welcomed: true };
    test.use({ storageState: savedState(choices, [game], analysesOf([game])) });

    test('كل تمرين بأول نقلة ليست محفوظة، ثم الأفضل', async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);
      const engine = await loadStockfish();
      await openScreen(page, '/drills');
      const before = await readDatabase(page);
      const verdicts = new Set<string>();
      const total = Number((await page.locator('.drill-count').textContent())?.split(' ').at(-1));
      expect(total).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < total; i += 1) {
        await expect(says(page)).toHaveText(/^دورك/);
        const fen = (await board(page).getAttribute('data-fen')) ?? '';
        const ply = game.moves.findIndex((_, at) => new Game(game.moves.slice(0, at)).position.fen === fen);
        const saved = linesOf(game)[ply] ?? [];
        const known = [...saved.map(({ pv }) => pv[0]), game.moves[ply]];
        const options = new Game([], fen).position.legal.filter(({ uci }) => uci.length === 4 && !known.includes(uci));
        const uci = options[(i * 5) % options.length]?.uci ?? '';
        const after = await engine.probe(new Game([...game.moves.slice(0, ply), uci]).position.fen);
        const answered = { fen, uci, before: saved, after, played: [game.moves[ply] ?? ''] };
        const quick = judgeAnswer(answered);
        // فرق قريب: الحكم الثاني، أو السريع إذا تجاوز ثانيتين على جهاز مشغول
        const possible = new Set([quick]);
        if (isDoubtful(answered)) {
          const probe = (move: string) =>
            engine.probe(new Game([...game.moves.slice(0, ply), move]).position.fen, DEEPER_LIMIT);
          possible.add(judgeDeeper(answered, (await probe(saved[0]?.pv[0] ?? '')) ?? [], (await probe(uci)) ?? []));
        }
        const tap = async (move: string) => {
          await page.locator(`[data-square="${move.slice(0, 2)}"]`).click();
          await page.locator(`[data-square="${move.slice(2, 4)}"]`).click();
        };
        await tap(uci);
        await expect(page.locator('.arrow--his, .drill-source').first()).toBeVisible({ timeout: 15_000 });
        const verdict = (await page.locator('.drill-source').count()) > 0 ? 'right' : 'wrong';
        expect([...possible], `${fen} ${uci}`).toContain(verdict);
        verdicts.add(verdict);
        if (verdict === 'wrong') {
          await expect(page.locator('.arrow--his')).toHaveCount(1, { timeout: 15_000 });
          await expect(board(page)).toHaveAttribute('data-fen', fen, { timeout: 10_000 });
          await tap(saved[0]?.pv[0] ?? '');
        }
        await expect(page.locator('.drill-source')).toBeVisible({ timeout: 15_000 });
        await expect(says(page)).toHaveText(/^(صح عليك|هذي الأفضل|نقلة قوية|هذي زينة)/);
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await button(page, /^(التالي|الختام)$/).click();
      }
      expect(verdicts).toContain('wrong');
      await expect(button(page, 'خلصنا')).toBeVisible();
      expect(await readDrills(page)).toHaveLength(total);
      expect(await readDatabase(page)).toEqual(before);
      expect(errors).toEqual([]);
    });
  });
}
