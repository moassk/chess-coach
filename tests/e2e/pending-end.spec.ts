import type { Page } from '@playwright/test';
import { DEFAULT_CHOICES, type GameRecord, type PlayMode } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { manyGames } from '../games';
import { placement } from '../placement';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** المباراة انتهت ونقلتك ما زالت تنتظر الترقية أو التأكيد: تُلغى، والرقعة ترجع للموقف القانوني. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const promotion = (page: Page) => page.getByRole('group', { name: 'رقّ البيدق إلى' });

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

const WHITE = 'h2h4 g7g5 h4g5 h7h6 g5h6 g8f6 h6h7 h8g8 a2a3 a7a6'.split(' ');
const BLACK = 'g2g4 h7h5 h2h3 h5g4 g1f3 g4h3 h1g1 h3h2 a2a3'.split(' ');
const quick = (confirmMove: boolean) => ({
  settings: { ...DEFAULT_CHOICES.settings, confirmMove },
  welcomed: true,
});
const unfinished = (mode: PlayMode, playerColor: 'w' | 'b'): GameRecord => {
  const [base] = manyGames(1) as [GameRecord];
  const training = mode === 'training' ? { training: { stops: [], questions: [] } } : {};
  const moves = playerColor === 'w' ? WHITE : BLACK;
  return { ...base, mode, playerColor, moves, outcome: null, ...training };
};

for (const [color, name, uci] of [
  ['w', 'بالأبيض', 'h7g8'],
  ['b', 'بالأسود', 'h2g1'],
] as const) {
  for (const mode of ['free', 'training', 'rated'] as const) {
    test.describe(`${name}، ${mode}`, () => {
      const game = unfinished(mode, color);
      const { fen } = new Game(game.moves).position;
      test.use({ storageState: savedState(quick(false), [game]) });

      test('الاستسلام وشريط الترقية مفتوح', async ({ page }) => {
        const errors = watchErrors(page);
        await setOpponent(page, {});
        await openScreen(page, `/play/${mode}`);
        await expect(board(page)).toHaveAttribute('data-fen', fen);
        const place = await board(page).boundingBox();
        await tapMove(page, uci);
        await expect(promotion(page)).toBeVisible();
        await expect(board(page)).not.toHaveAttribute('data-fen', fen);

        await giveUp(page, mode);
        await expect(button(page, 'شوف النتيجة')).toBeVisible();
        await expect(promotion(page)).toHaveCount(0);
        await expect(board(page)).toHaveAttribute('data-fen', fen);
        await expect(page.locator('.square--selected')).toHaveCount(0);
        expect(await board(page).boundingBox()).toEqual(place);
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await expect
          .poll(async () => (await readDatabase(page))[0])
          .toMatchObject({ moves: game.moves, outcome: { reason: 'resignation' } });
        expect(errors).toEqual([]);
      });
    });
  }
}

test.describe('نقلة تنتظر «العبها»', () => {
  test.use({ storageState: savedState(quick(true), [unfinished('free', 'w')]) });
  test('الاستسلام يلغيها أيضًا', async ({ page }) => {
    await setOpponent(page, {});
    const { fen } = new Game(WHITE).position;
    await openScreen(page, '/play/free');
    await tapMove(page, 'b1c3');
    await expect(button(page, 'العبها')).toBeVisible();
    await expect(board(page)).not.toHaveAttribute('data-fen', fen);
    await giveUp(page, 'free');
    await expect(button(page, 'شوف النتيجة')).toBeVisible();
    await expect(board(page)).toHaveAttribute('data-fen', fen);
  });
});

test.describe('مباراة اختبار المستوى', () => {
  const base = placement();
  const test1 = { ...base, game: { ...base.game, playerColor: 'w' as const, moves: WHITE } };
  test.use({ storageState: savedState(quick(false), [], [], { placements: [test1] }) });
  test('الاستسلام وشريط الترقية مفتوح', async ({ page }) => {
    await setOpponent(page, {});
    const { fen } = new Game(WHITE).position;
    await openScreen(page, '/test');
    await expect(board(page)).toHaveAttribute('data-fen', fen);
    await tapMove(page, 'h7g8');
    await expect(promotion(page)).toBeVisible();
    await giveUp(page, 'free');
    await expect(promotion(page)).toHaveCount(0);
    await expect(board(page)).toHaveAttribute('data-fen', fen);
  });
});
