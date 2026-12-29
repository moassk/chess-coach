import type { Page } from '@playwright/test';
import { EMPTY_LOG } from '../../src/coach/trainer';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { placement } from '../placement';
import { MATE_MOVES, MATE_SCRIPT, playMove, QUIET_MOVES, QUIET_SCRIPT, trainingGame } from '../training';
import { readDatabase } from './database';
import { analyzedPositions, expect, maiaRequests, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** الرسم والتفرج أثناء اللعب، على كل مباراة وبالجهتين. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const arrows = (page: Page) => page.locator('.arrow');
const notice = (page: Page) => page.locator('.play-notice');
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const boardAt = (page: Page) => page.locator('.board').boundingBox();
const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1000;
const fenAfter = (moves: readonly string[], ply = moves.length) => new Game(moves.slice(0, ply)).position.fen;

async function centerOf(page: Page, square: string): Promise<[number, number]> {
  const box = await page.locator(`[data-square="${square}"]`).boundingBox();
  if (!box) throw new Error(square);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

/** سحب من مربع لمربع. «e2e4» */
async function drag(page: Page, move: string, which: 'left' | 'right' = 'left'): Promise<void> {
  await page.mouse.move(...(await centerOf(page, move.slice(0, 2))));
  await page.mouse.down({ button: which });
  await page.mouse.move(...(await centerOf(page, move.slice(2, 4))), { steps: 5 });
  await page.mouse.up({ button: which });
}
const tap = (page: Page, square: string) => page.locator(`[data-square="${square}"]`).click();

/** ما رُسم: «mine 2» مثلًا، بعدد كل لون. */
const drawn = (page: Page) =>
  arrows(page).evaluateAll((all) => {
    const count: Record<string, number> = {};
    for (const one of all) {
      const kind = one.getAttribute('class')?.match(/arrow--(\w+)/)?.[1] ?? '';
      count[kind] = (count[kind] ?? 0) + 1;
    }
    return count;
  });

/** 9 نقلات، والدور للأبيض. وللأسود بلا الأخيرة. */
const MOVES = QUIET_MOVES;
const gameFor = (playerColor: 'w' | 'b', mode: GameRecord['mode']): GameRecord => {
  const { training, ...base } = trainingGame(playerColor === 'w' ? MOVES : MOVES.slice(0, -1), {
    id: `table-${mode}-${playerColor}`,
    mode,
    playerColor,
  });
  return mode === 'training' ? { ...base, training: training ?? EMPTY_LOG } : base;
};

/** لكل لون: سهمان من قطعي وسهمان من قطعه إلى d4 الفاضي، ونقلة قانونية ورد الخصم. */
const SIDES = {
  w: { name: 'بالأبيض', mine: ['f3d4', 'c3d4'], his: ['c6d4', 'e5d4'], play: 'a2a3', reply: 'c8d7' },
  b: { name: 'بالأسود', mine: ['c6d4', 'e5d4'], his: ['f3d4', 'c3d4'], play: 'h7h6', reply: 'a2a3' },
} as const;

const PATHS = { free: '/play/free', training: '/play/training', rated: '/play/rated' } as const;

for (const color of ['w', 'b'] as const) {
  const side = SIDES[color];
  for (const mode of ['free', 'training', 'rated'] as const) {
    test.describe(`${mode} ${side.name}`, () => {
      const game = gameFor(color, mode);
      const { moves } = game;
      test.use({ storageState: savedState({ welcomed: true }, [game]) });
      test.beforeEach(async ({ page }) => {
        await setOpponent(page, { replies: [side.reply, side.reply] });
        await openScreen(page, PATHS[mode]);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves));
      });

      test('«أسهم»: الألوان والعدد والسحب والضغطتان و«امسح»، والقطع لا تتحرك', async ({ page }, info) => {
        const errors = watchErrors(page);
        const place = await boardAt(page);
        await button(page, 'أسهم').click();
        await expect(button(page, 'أسهم')).toHaveAttribute('aria-pressed', 'true');
        await expect(notice(page)).toContainText('القطع ما تتحرك وأنت ترسم.');
        await expect(button(page, 'امسح')).toBeDisabled();
        const [first, second] = side.mine;
        await drag(page, first);
        await expect(notice(page)).toContainText('على d4: لك 1، وله 0.');
        await expect(page.locator('.arrow-count')).toHaveCount(0);
        // بضغطتين، والجديد لا يمسح القديم
        await tap(page, second.slice(0, 2));
        await tap(page, second.slice(2, 4));
        await drag(page, side.his[0]);
        await expect(page.locator('.arrow-count')).toHaveText('2:1');
        await expect(notice(page)).toContainText('على d4: لك 2، وله 1.');
        await drag(page, side.his[1]);
        await drag(page, 'g5g4');
        await expect.poll(() => drawn(page)).toEqual({ mine: 2, his: 2, empty: 1 });
        expect(await fenOf(page)).toBe(fenAfter(moves));

        // العدد: لي ثم له، داخل مربع فاضي على الرقعة
        const count = page.locator('.arrow-count');
        await expect(count).toHaveText('2:2');
        await expect(count).toHaveAttribute('data-count', 'd4');
        const at = await count.getAttribute('data-at');
        await expect(page.locator(`[data-square="${at}"] .piece`)).toHaveCount(0);
        const box = await count.boundingBox();
        const cell = await page.locator(`[data-square="${at}"]`).boundingBox();
        if (!box || !cell) throw new Error('العدد غير ظاهر');
        expect(box.x).toBeGreaterThanOrEqual(cell.x - 0.5);
        expect(box.x + box.width).toBeLessThanOrEqual(cell.x + cell.width + 0.5);
        expect(box.y).toBeGreaterThanOrEqual(cell.y - 0.5);
        expect(box.y + box.height).toBeLessThanOrEqual(cell.y + cell.height + 0.5);
        await page.screenshot({ path: `screenshots/${info.project.name}/arrows-${mode}-${color}.png` });
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        expect(await boardAt(page)).toEqual(place);

        // السهم نفسه مرة ثانية يمسحه وحده
        await drag(page, first);
        await expect.poll(() => drawn(page)).toEqual({ mine: 1, his: 2, empty: 1 });
        await button(page, 'امسح').click();
        await expect(arrows(page)).toHaveCount(0);
        // يطفي ويرجع اللعب
        await button(page, 'أسهم').click();
        await expect(notice(page)).toHaveCount(0);
        expect(await page.evaluate(() => [scrollY, document.querySelector('.fit')?.scrollTop])).toEqual([0, 0]);
        expect(errors).toEqual([]);
      });

      test('تُمسح مع نقلتي ومع رده، ولا ترجع مع «تراجع»، ولا تُحفظ، ولا يسأل أحد عنها', async ({ page }) => {
        const before = await readDatabase(page);
        const [asked, analyzed] = [(await maiaRequests(page)).length, (await analyzedPositions(page)).length];
        await button(page, 'أسهم').click();
        await drag(page, side.mine[0]);
        await drag(page, side.his[0]);
        await expect(arrows(page)).toHaveCount(2);
        // لا طلب من أي محرك، ولا كتابة
        expect((await maiaRequests(page)).length).toBe(asked);
        expect((await analyzedPositions(page)).length).toBe(analyzed);
        expect(await readDatabase(page)).toEqual(before);
        await button(page, 'أسهم').click();
        await expect(arrows(page)).toHaveCount(2);

        await playMove(page, side.play);
        await expect(arrows(page)).toHaveCount(0);
        // وهو يفكر أرسم، ورده يمسحها ولا يتأخر
        await button(page, 'أسهم').click();
        await drag(page, side.mine[0]);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...moves, side.play, side.reply]), { timeout: 2000 });
        await expect(arrows(page)).toHaveCount(0);
        const [record] = await readDatabase(page);
        expect(record?.moves).toEqual([...moves, side.play, side.reply]);
        expect(JSON.stringify(record)).not.toMatch(/arrow|سهم/);

        if (mode === 'training') {
          await drag(page, side.mine[0]);
          await button(page, 'أسهم').click();
          // في الشاشة القصيرة أزرار المدرب ترجع بعد إطفاء الرسم
          await button(page, 'تراجع').click();
          await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves));
          await expect(arrows(page)).toHaveCount(0);
        }
      });

      test('الكمبيوتر: الزر الأيمن يرسم ويظلل دائمًا، ونقرة يسار على فاضي تمسح الكل', async ({ page }) => {
        test.skip(!isDesktop(page), 'بلا زر أيمن');
        await drag(page, side.mine[0], 'right');
        await drag(page, side.his[0], 'right');
        await drag(page, 'g5g4', 'right');
        await expect.poll(() => drawn(page)).toEqual({ mine: 1, his: 1, empty: 1 });
        const marked = page.locator('.square--marked');
        for (const square of ['a4', 'e5']) await page.locator(`[data-square="${square}"]`).click({ button: 'right' });
        await expect(marked).toHaveCount(2);
        await page.locator('[data-square="a4"]').click({ button: 'right' });
        await expect(marked).toHaveCount(1);
        // قطعة: لا تمسح. فاضي: يمسح الكل
        await tap(page, color === 'w' ? 'g1' : 'g8');
        await expect(arrows(page)).toHaveCount(3);
        await tap(page, 'h4');
        await expect(arrows(page)).toHaveCount(0);
        await expect(marked).toHaveCount(0);
        // وهو يفكر أيضًا، والزر الأيسر يلعب كالعادة
        await playMove(page, side.play);
        await drag(page, side.mine[0], 'right');
        await expect(arrows(page)).toHaveCount(1);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...moves, side.play, side.reply]));
      });

      test('أتفرج على نقلة قديمة: عرض فقط، وأرجع لمكاني', async ({ page }, info) => {
        const errors = watchErrors(page);
        const before = await readDatabase(page);
        const place = await boardAt(page);
        const live = moves.length;
        const framed = page.locator('.board--framed');
        await expect(button(page, 'النقلة التالية')).toBeDisabled();
        const sans = new Game(moves).position.sans;
        const saying = (ply: number) => {
          const isYours = (ply % 2 === 1) === (color === 'w');
          return `تتفرج على ${isYours ? 'نقلتك' : 'نقلة أبو صالح'} ${Math.ceil(ply / 2)}: ${sans[ply - 1]}`;
        };
        for (const ply of [live - 1, live - 2, live - 3]) {
          await button(page, 'النقلة السابقة').click();
          await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves, ply));
          await expect(notice(page)).toContainText(saying(ply));
          await expect(framed).toHaveCount(1);
          expect(await boardAt(page)).toEqual(place);
        }
        await page.screenshot({ path: `screenshots/${info.project.name}/browse-${mode}-${color}.png` });
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        // لا تُلعب القطع: لا ضغط ولا سحب
        const { legal } = new Game(moves.slice(0, live - 2)).position;
        const some = legal[0]?.uci ?? '';
        await button(page, 'النقلة التالية').click();
        await tap(page, some.slice(0, 2));
        await tap(page, some.slice(2, 4));
        await drag(page, some);
        await expect(page.locator('.square--selected')).toHaveCount(0);
        await expect(button(page, 'العبها')).toHaveCount(0);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves, live - 2));
        // والأسهم مسموحة
        await button(page, 'أسهم').click();
        await drag(page, 'd1d3');
        await expect(arrows(page)).toHaveCount(1);
        await button(page, 'أسهم').click();
        if (mode === 'training') {
          for (const name of ['ليش؟', 'وش أسوي؟', 'تراجع']) {
            const one = page.locator('.play-actions button', { hasText: name });
            await expect(one).toBeDisabled();
          }
        }
        if (isDesktop(page)) {
          // أي نقلة في القائمة، وأول المباراة وآخرها
          await button(page, `نقلة 3: ${sans[4]}`).click();
          await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves, 5));
          await expect(page.locator('.moves-table [aria-current]')).toHaveText(sans[4] ?? '');
          await button(page, 'أول المباراة').click();
          await expect(notice(page)).toContainText('تتفرج على بداية المباراة');
          await button(page, 'آخر المباراة').click();
          await expect(framed).toHaveCount(0);
          await button(page, `نقلة 1: ${sans[0]}`).click();
        }
        await button(page, 'ارجع للمباراة').click();
        await expect(framed).toHaveCount(0);
        await expect(notice(page)).toHaveCount(0);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves));
        expect(await readDatabase(page)).toEqual(before);
        // وتكمل المباراة
        await playMove(page, side.play);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...moves, side.play, side.reply]));
        expect(errors).toEqual([]);
      });

      test('رد الخصم وأنا أتفرج: أبقى مكاني، والزر يخبرني', async ({ page }) => {
        await playMove(page, side.play);
        await button(page, 'النقلة السابقة').click();
        await button(page, 'النقلة السابقة').click();
        const there = fenAfter(moves, moves.length - 1);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', there);
        await expect(button(page, 'رد عليك، ارجع للمباراة')).toBeVisible({ timeout: 2500 });
        await expect(page.locator('.board')).toHaveAttribute('data-fen', there);
        expect((await readDatabase(page))[0]?.moves).toEqual([...moves, side.play, side.reply]);
        expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
        await button(page, 'رد عليك، ارجع للمباراة').click();
        await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...moves, side.play, side.reply]));
      });
    });
  }
}

test.describe('المدرب يحتاجك', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(MATE_MOVES)]) });

  test('سؤاله يقفل الرسم ويرجّعك من التفرج، والضغطة جواب. والتوقف كذلك', async ({ page }) => {
    await setOpponent(page, { ...MATE_SCRIPT, replies: ['f8c5', 'h4e7', 'h4e7'] });
    await openScreen(page, '/play/training');
    await playMove(page, 'b1d2');
    await button(page, 'النقلة السابقة').click();
    await button(page, 'النقلة السابقة').click();
    await button(page, 'أسهم').click();
    await expect(page.locator('.board--framed')).toHaveCount(1);
    await expect(page.locator('.speech-text')).toHaveText('انتبه لملكك. من وين أهدد بكش مات؟');
    await expect(page.locator('.board--framed')).toHaveCount(0);
    await expect(button(page, 'أسهم')).toHaveAttribute('aria-pressed', 'false');
    await expect(arrows(page)).toHaveCount(0);
    await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...MATE_MOVES, 'b1d2', 'f8c5']));
    await page.waitForTimeout(450);
    await tap(page, 'f2');
    await expect(page.locator('.speech-text')).toHaveText('صح عليك. من هنا أهدد بكش مات.');

    // نقلة تخسّر: يعرض العقاب ويرجّعها، ولو كنت تتفرج
    await playMove(page, 'a2a3');
    await button(page, 'النقلة السابقة').click();
    await expect(page.locator('.speech-text')).toHaveText('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.');
    await expect(page.locator('.board--framed')).toHaveCount(0);
    await expect(page.locator('.speech-more:visible, .player-row-note:visible')).toHaveText('جرّب غيرها.');
    await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter([...MATE_MOVES, 'b1d2', 'f8c5']));
  });
});

const CHECKED = ['e2e4', 'e7e5', 'd2d4', 'f8b4'];
const saves = ['c2c3', 'b1c3', 'c1d2'].map((uci, i) => ({ score: { cp: 60 - i * 20 }, pv: [uci] }));
for (const [name, moves, script] of [
  ['بأسئلتها', QUIET_MOVES, QUIET_SCRIPT],
  ['وأنت في كش، بلا أسئلة', CHECKED, { positions: { [CHECKED.join(' ')]: saves }, probes: { [fenAfter(CHECKED)]: saves } }],
] as const) {
  test.describe(`«وش أسوي؟» ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [trainingGame([...moves])]) });

    test('تقفل الرسم، والضغط يرجع للمدرب أو للعب', async ({ page }) => {
      await setOpponent(page, script);
      await openScreen(page, '/play/training');
      await button(page, 'أسهم').click();
      await expect(notice(page)).toBeVisible();
      // في الشاشة القصيرة الأزرار الثلاثة مخفية وأنت ترسم، فلا تجتمعان
      const what = button(page, 'وش أسوي؟');
      test.skip(!(await what.isVisible()), 'لا يُضغط وأنت ترسم');
      await what.click();
      await expect(page.locator('.speech-text')).toHaveText(moves === CHECKED ? /^ملكك في كش/ : /؟$/);
      await expect(notice(page)).toHaveCount(0);
      await tap(page, 'a4');
      await tap(page, 'b3');
      await expect(arrows(page)).toHaveCount(0);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    });
  });
}

for (const color of ['w', 'b'] as const) {
  test.describe(`المباراة القصيرة ${SIDES[color].name}`, () => {
    const moves = color === 'w' ? MOVES.slice(0, 6) : MOVES.slice(0, 7);
    const record = placement({
      items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      answers: Array(8).fill(null),
      game: { coachId: 'abu-saleh', strength: 700, playerColor: color, moves, resigned: false },
    });
    test.use({ storageState: savedState({ welcomed: true }, [], [], { placements: [record] }) });

    test('الرسم والتفرج نفسهما', async ({ page }) => {
      await openScreen(page, '/test');
      await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves));
      await button(page, 'أسهم').click();
      await drag(page, 'e2e5');
      await expect(arrows(page)).toHaveCount(1);
      await button(page, 'النقلة السابقة').click();
      await expect(arrows(page)).toHaveCount(0);
      await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves, moves.length - 1));
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await button(page, 'ارجع للمباراة').click();
      await expect(page.locator('.board')).toHaveAttribute('data-fen', fenAfter(moves));
    });
  });
}
