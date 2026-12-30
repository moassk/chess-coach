import type { Page } from '@playwright/test';
import { moveAt, playedTalk } from '../../src/coach/talk/moveTalk';
import { chanceIn, trialMoves, trialTalk, type Trial } from '../../src/coach/talk/trial';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { talkGameWithout } from '../coach/talkGame';
import { analysesOf, linesOf, LONG_BLACK, USER_A, USER_B, USER_C } from '../games';
import { fakeLines, fenAfter, linesFor } from '../trial';
import { readEverything } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** التجربة من نقلتي: في «لعبت»، قطعة لمن لعب النقلة المعروضة تُجرَّب من الموقف قبلها، بدالها. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const says = (page: Page) => page.locator('.talk p');

async function tap(page: Page, from: string, to: string) {
  await square(page, from).click();
  await expect(square(page, from)).toHaveClass(/square--selected/);
  await square(page, to).click();
}
async function drag(page: Page, from: string, to: string) {
  const centerOf = async (name: string): Promise<[number, number]> => {
    const box = await square(page, name).boundingBox();
    if (!box) throw new Error(name);
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  await page.mouse.move(...(await centerOf(from)));
  await page.mouse.down();
  await page.mouse.move(...(await centerOf(to)), { steps: 5 });
  await page.mouse.up();
}

/**
 * ply النقلة المعروضة، من صفر. from المربع الذي تُرى فيه القطعة الآن، وuci نقلتها من الموقف قبل.
 */
const CASES: [name: string, game: GameRecord, ply: number, from: string, uci: string][] = [
  ['بالأبيض، قطعة ثانية', USER_B, 20, 'h4', 'h4f6'],
  ['بالأبيض، القطعة التي تحركت، من مكانها الجديد', USER_B, 40, 'g3', 'h2h4'],
  ['بالأبيض، قطعة ثانية تاخذ ما أكلته النقلة', USER_B, 40, 'a3', 'a3g3'],
  ['بالأسود، قطعة ثانية', USER_A, 15, 'f6', 'f6h5'],
  ['بالأسود، القطعة التي تحركت، من مكانها الجديد', LONG_BLACK, 19, 'g5', 'e4f2'],
  ['بالأسود، قطعة ثانية تاخذ ما أكلته النقلة', LONG_BLACK, 19, 'e7', 'e7g5'],
  ['بعد التبييت، القلعة من مكانها الجديد إلى مكان الملك المعروض', USER_A, 23, 'f8', 'h8g8'],
  ['نقلة المدرب: قطعة له', USER_B, 13, 'f6', 'f6d5'],
  ['آخر نقلة أنهت المباراة بالجمود', USER_C, 86, 'g3', 'f2e3'],
];

for (const [name, game, ply, from, uci] of CASES) {
  const talk = talkGameWithout(game, linesOf(game));
  const shown = game.moves.slice(0, ply + 1);
  const trial: Trial = { base: game.moves.slice(0, ply), tried: [uci] };
  const probes = fakeLines([shown, trialMoves(trial)]);
  const actual = moveAt(talk, ply);
  const isMine = actual.side === game.playerColor;
  const mine = (chance: number) => `${Math.round(isMine ? chance : 100 - chance)}%`;

  test.describe(name, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });
    for (const [how, play] of [
      ['بالسحب', drag],
      ['بضغطتين', tap],
    ] as const) {
      test(how, async ({ page }, info) => {
        const errors = watchErrors(page);
        await setOpponent(page, { probes });
        await openScreen(page, `/review?view=all&at=${ply + 1}`);
        await page.locator('.talk').waitFor();
        await expect(board(page)).toHaveAttribute('data-fen', fenAfter(shown));
        const place = await board(page).boundingBox();
        const stored = await readEverything(page);
        const said = playedTalk(talk, ply)[0]?.text ?? '';
        await expect(says(page)).toContainText(said);

        await play(page, from, uci.slice(2, 4));
        await expect(board(page)).toHaveAttribute('data-fen', fenAfter(trialMoves(trial)));
        await expect(page.locator('.board--trial')).toHaveCount(1);
        // فرصتي قبل النقلة، والآن، وبعد ما انلعب فعلًا
        const linesAt = linesFor(talk, trial, probes);
        const now = chanceIn(talk, new Game(trialMoves(trial)).position, linesAt(ply + 1)) ?? NaN;
        await expect(page.locator('.talk-aside')).toHaveText(
          `فرصتك ${mine(actual.chanceBefore)} ← ${Math.round(now)}%`,
        );
        await expect(page.locator('.trial-played')).toHaveText(`في المباراة صارت ${mine(actual.chanceAfter)}`);
        await expect(says(page)).toContainText(trialTalk(talk, trial, linesAt)[0]?.text ?? '');
        expect(await board(page).boundingBox()).toEqual(place);
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        if (how === 'بالسحب' && ply === 20) {
          await page.screenshot({ path: `screenshots/${info.project.name}/instead.png` });
        }

        await button(page, 'رجّع نقلة').click();
        await expect(board(page)).toHaveAttribute('data-fen', actual.fenBefore);
        await button(page, 'ارجع للمباراة').click();
        await expect(board(page)).toHaveAttribute('data-fen', fenAfter(shown));
        await expect(says(page)).toContainText(said);
        await expect(page.locator('.board-badge')).toHaveCount(1);
        expect(await board(page).boundingBox()).toEqual(place);
        await page.waitForTimeout(200);
        expect(await readEverything(page)).toBe(stored);
        expect(errors).toEqual([]);
      });
    }
  });
}

test.describe('الحدود', () => {
  const ply = 20;
  const shown = USER_B.moves.slice(0, ply + 1);
  test.use({ storageState: savedState({ welcomed: true }, [USER_B], analysesOf([USER_B])) });

  test('التبديل بين القطعتين، والضغط ثانية يلغي، وصاحب الدور كما هو', async ({ page }) => {
    const reply = 'd5e4';
    await setOpponent(page, { probes: fakeLines([shown, [...shown, reply]]) });
    await openScreen(page, `/review?view=all&at=${ply + 1}`);
    const selected = page.locator('.square--selected');
    // 11.Ne4: الحصان على e4 جاي من c3
    await square(page, 'e4').click();
    await expect(selected).toHaveAttribute('data-square', 'e4');
    const targets = page.locator('.square--target, .square--capture');
    const legal = new Game(shown.slice(0, -1)).position.legal.filter((one) => one.from === 'c3' && one.to !== 'e4');
    await expect(targets).toHaveCount(legal.length);
    await square(page, 'e4').click();
    await expect(selected).toHaveCount(0);
    await square(page, 'h4').click();
    await expect(selected).toHaveAttribute('data-square', 'h4');
    // قطعة لصاحب الدور بعدها، ثم ياخذ القطعة التي تحركت: من الموقف المعروض
    await square(page, 'd5').click();
    await expect(selected).toHaveAttribute('data-square', 'd5');
    await square(page, 'e4').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter([...shown, reply]));
    await expect(page.locator('.trial-played')).toHaveCount(0);
  });

  test('في «الأفضل» قطعة لمن لعبها لا تتحرك: ليست نقلة المباراة', async ({ page }) => {
    await openScreen(page, `/review?view=all&at=${ply + 1}`);
    await button(page, 'الأفضل').click();
    await square(page, 'b4').click();
    await expect(page.locator('.square--selected')).toHaveCount(0);
  });

  test('مقفل قبل جواب «وش كان في بالك؟»', async ({ page }) => {
    await openScreen(page, `/review?view=key&at=${ply + 1}`);
    await expect(page.locator('.talk-answers')).toBeVisible();
    await square(page, 'h4').click();
    await square(page, 'f6').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(shown));
  });
});

test.describe('الترقية بدال النقلة', () => {
  // مباراة ج إلى 41...Ke7، ثم حصان بدال الترقية، واستسلام
  const base = USER_C.moves.slice(0, 82);
  const moves = [...base, 'e5c6'];
  const game: GameRecord = { ...USER_C, moves, outcome: { winner: 'b', reason: 'resignation' } };
  const lines = [...linesOf(USER_C).slice(0, 83), fakeLines([moves])[fenAfter(moves)] ?? []];
  const records = analysesOf([USER_C]).map((record) => ({ ...record, lines }));
  test.use({ storageState: savedState({ welcomed: true }, [game], records) });
  test('القطع تحت الرقعة، و«رجّعها» ترجع للموقف المعروض', async ({ page }) => {
    const after = [...base, 'b7b8r'];
    await setOpponent(page, { probes: fakeLines([after]) });
    await openScreen(page, '/review?view=all&at=83');
    await tap(page, 'b7', 'b8');
    await expect(page.locator('.play-slot--promotion .piece--white')).toHaveCount(4);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'رجّعها').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(moves));
    await tap(page, 'b7', 'b8');
    await button(page, 'قلعة').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(after));
    await expect(page.locator('.trial-played')).toHaveCount(1);
  });
});
