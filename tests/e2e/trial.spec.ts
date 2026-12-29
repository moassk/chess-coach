import type { Page } from '@playwright/test';
import { bestTalk, moveAt, playedTalk } from '../../src/coach/talk/moveTalk';
import { chanceIn, trialMoves, trialTalk, type Trial } from '../../src/coach/talk/trial';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { talkGameWithout } from '../coach/talkGame';
import { analysesOf, linesOf, LONG_BLACK, USER_A, USER_B, USER_C } from '../games';
import { fakeLines, fenAfter, linesFor } from '../trial';
import { readEverything } from './database';
import { analyzedPositions, expect, probedPositions, savedState, setOpponent, test, type FakeOpponent } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

/** وضع التجربة في المراجعة، باللونين. الحساب من محرك وهمي نعرف جوابه، والحقيقي في check:maia. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const says = (page: Page) => page.locator('.talk p');
const trialFrame = (page: Page) => page.locator('.board--trial');
const TITLE = 'تجربة، والمباراة ما تتغير';
const BUSY = 'لحظة، أشوفها.';

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}
async function dragMove(page: Page, uci: string) {
  const centerOf = async (square: string): Promise<[number, number]> => {
    const box = await page.locator(`[data-square="${square}"]`).boundingBox();
    if (!box) throw new Error(square);
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  await page.mouse.move(...(await centerOf(uci.slice(0, 2))));
  await page.mouse.down();
  await page.mouse.move(...(await centerOf(uci.slice(2, 4))), { steps: 5 });
  await page.mouse.up();
}

/** ما طُلب من المحرك بعد هذا العدد: ما قبله «لو مرّرت دورك»، ويُحسب مرة عند فتح المراجعة. */
const askedSince = async (page: Page, count: number) => (await probedPositions(page)).slice(count);
const askedSoFar = async (page: Page) => (await probedPositions(page)).length;

/** لكل لون: نقلة خطأ لي في المباراة، وثلاث نقلات تُجرَّب بعدها، أولها للمدرب. */
const SIDES = {
  w: { name: 'بالأبيض', game: USER_B, ply: 20, tried: ['e7g6', 'e4f6', 'd8f6'], solves: 'h4f6' },
  b: { name: 'بالأسود', game: USER_A, ply: 15, tried: ['b1c3', 'a7a6', 'c1d2'], solves: 'f6h5' },
} as const;

for (const side of Object.values(SIDES)) {
  const { game, ply, tried } = side;
  const talk = talkGameWithout(game, linesOf(game));
  const base = game.moves.slice(0, ply + 1);
  const positions = [1, 2, 3].map((n) => [...base, ...tried.slice(0, n)]);
  const probes = fakeLines(positions);
  const flipped = game.playerColor === 'b';
  const open = async (page: Page, change: Partial<FakeOpponent> = {}, path = `/review?view=all&at=${ply + 1}`) => {
    await setOpponent(page, { probes, ...change });
    await openScreen(page, path);
    await page.locator('.talk').waitFor();
  };
  const percent = (trial: Trial, moves: readonly string[]) => {
    const lines = linesFor(talk, trial, probes)(moves.length);
    return `${Math.round(chanceIn(talk, new Game(moves).position, lines) ?? NaN)}%`;
  };
  /** كل ما على الشاشة عن موقف التجربة: من مصدر الكود نفسه. */
  const expectTrial = async (page: Page, trial: Trial) => {
    const moves = trialMoves(trial);
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(moves));
    await expect(page.locator('.talk-aside')).toHaveText(
      `فرصتك ${percent(trial, trial.base)} ← ${percent(trial, moves)}`,
    );
    const [first] = trialTalk(talk, trial, linesFor(talk, trial, probes));
    await expect(says(page)).toContainText(first?.text ?? '');
    await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
    await expect(trialFrame(page)).toHaveCount(1);
    // سهم واحد: أقوى رد. أخضر إذا كان دوري، وأحمر إذا كان دوره
    const kind = new Game(moves).position.turn === game.playerColor ? 'best' : 'his';
    await expect(page.locator('.arrow')).toHaveCount(1);
    await expect(page.locator(`.arrow--${kind}`)).toHaveCount(1);
    await expect(page.locator('.board-badge, .talk-card, .talk-steps, .talk-sides')).toHaveCount(0);
  };

  test.describe(`التجربة ${side.name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });

    test('سحب وضغطتان للطرفين، والرقم والسهم والجملة، والرجوع، ولا شيء يُكتب', async ({ page }, info) => {
      const errors = watchErrors(page);
      await open(page);
      const place = await board(page).boundingBox();
      const before = await readEverything(page);
      const analyzed = (await analyzedPositions(page)).length;
      const opening = await askedSoFar(page);
      // قطعة ليس دورها، ونقلة غير قانونية: لا شيء
      await page.locator(`[data-square="${tried[1].slice(0, 2)}"]`).click();
      await expect(page.locator('.square--selected')).toHaveCount(0);
      await tapMove(page, `${tried[0].slice(0, 2)}${flipped ? 'h5' : 'a3'}`);
      await expect(trialFrame(page)).toHaveCount(0);

      await dragMove(page, tried[0]);
      await expectTrial(page, { base, tried: tried.slice(0, 1) });
      await tapMove(page, tried[1]);
      await expectTrial(page, { base, tried: tried.slice(0, 2) });
      await page.screenshot({ path: `screenshots/${info.project.name}/trial-${game.playerColor}.png` });
      await dragMove(page, tried[2]);
      await expectTrial(page, { base, tried });
      expect(await board(page).boundingBox()).toEqual(place);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      const scrolls = await page.evaluate(() => {
        const fit = document.querySelector('.fit');
        return [document.documentElement.scrollHeight - innerHeight, (fit?.scrollHeight ?? 0) - (fit?.clientHeight ?? 0)];
      });
      expect(scrolls).toEqual([0, 0]);

      await button(page, 'رجّع نقلة').click();
      await expectTrial(page, { base, tried: tried.slice(0, 2) });
      // سهما لوحة المفاتيح لا يخرجان من التجربة
      await page.keyboard.press('ArrowLeft');
      await expectTrial(page, { base, tried: tried.slice(0, 2) });
      await button(page, 'رجّع نقلة').click();
      await button(page, 'رجّع نقلة').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(base));
      await expect(button(page, 'رجّع نقلة')).toBeDisabled();
      await expect(says(page)).toHaveText('حرّك أي قطعة، لك أو لي، وأقول لك وش يصير.');
      await button(page, 'ارجع للمباراة').click();
      await expect(trialFrame(page)).toHaveCount(0);
      await expect(says(page)).toContainText(playedTalk(talk, ply)[0]?.text ?? '');
      await expect(page.locator('.board-badge')).toHaveCount(1);
      expect(await board(page).boundingBox()).toEqual(place);
      await page.waitForTimeout(300);
      expect(await readEverything(page)).toBe(before);
      // مواقف التجربة وحدها طُلبت، ولم يُعد تحليل المباراة
      expect((await analyzedPositions(page)).length).toBe(analyzed);
      const asked = await askedSince(page, opening);
      expect(asked.length).toBeGreaterThanOrEqual(3);
      expect(asked.filter((fen) => positions.some((moves) => fenAfter(moves) === fen))).toHaveLength(asked.length);
      expect(errors).toEqual([]);
    });

    test('«العب رده» يلعب أقوى رد، وفي دوري أقوى نقلة لي', async ({ page }) => {
      const first = [...base, tried[0]];
      const best = probes[fenAfter(first)]?.[0]?.pv[0] ?? '';
      const next = [...first, best];
      const more = fakeLines([[], [], [], [], next]);
      await open(page, { probes: { ...probes, ...more } });
      await tapMove(page, tried[0]);
      await button(page, 'العب أقوى نقلة لي').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(next));
      const his = more[fenAfter(next)]?.[0]?.pv[0] ?? '';
      await button(page, 'العب رده').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter([...next, his]));
      // المحرك لا يجيب عن هذا الموقف: يقولها، ولا رد يُلعب
      await expect(says(page)).toHaveText('ما قدرت أحسبها الحين. رجّع النقلة وجرّبها مرة ثانية.');
      await expect(button(page, 'العب أقوى نقلة لي')).toBeDisabled();
      await expect(page.locator('.arrow')).toHaveCount(0);
    });

    test('من جهة «الأفضل» ومن خطوة في «ورّني»: تبدأ من الموقف المعروض، وترجع له', async ({ page }) => {
      const { bestUci } = moveAt(talk, ply);
      const bestBase = [...base.slice(0, -1), bestUci];
      const reply = new Game(bestBase).position.legal[3]?.uci ?? '';
      const trial = { base: bestBase, tried: [reply] };
      await open(page, { probes: fakeLines([bestBase, trialMoves(trial)]) });
      await button(page, 'الأفضل').click();
      await tapMove(page, reply);
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(trialMoves(trial)));
      await expect(page.locator('.talk-aside')).toHaveText(/فرصتك \d+% ← \d+%/);
      await button(page, 'ارجع للمباراة').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(bestBase));
      await expect(says(page)).toContainText(bestTalk(talk, ply)[0]?.text ?? '');

      await button(page, 'لعبت').click();
      await button(page, 'ورّني وش يصير').click();
      const first = await board(page).getAttribute('data-fen');
      const shown = [...base, linesOf(game)[ply + 1]?.[0]?.pv[0] ?? ''];
      expect(first).toBe(fenAfter(shown));
      const uci = new Game(shown).position.legal[0]?.uci ?? '';
      await tapMove(page, uci);
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter([...shown, uci]));
      await expect(page.locator('.talk-steps')).toHaveCount(0);
      await button(page, 'ارجع للمباراة').click();
      // «ورّني» واقف عند الخطوة نفسها، ولا يمشي
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(shown));
      await expect(page.locator('.talk-steps')).toHaveCount(1);
    });

    test('مقفل قبل جواب «وش كان في بالك؟»، ويفتح بعده', async ({ page }) => {
      await open(page, {}, `/review?view=key&at=${ply + 1}`);
      await expect(page.locator('.talk-answers')).toBeVisible();
      await expect(board(page).locator('button')).toHaveCount(0);
      const opening = await askedSoFar(page);
      const [from, to] = [tried[0].slice(0, 2), tried[0].slice(2, 4)];
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(base));
      expect(await askedSince(page, opening)).toEqual([]);
      await button(page, 'ما أدري').click();
      await tapMove(page, tried[0]);
      await expectTrial(page, { base, tried: tried.slice(0, 1) });
    });

    test('«جرّبها بنفسك» كما هي، وإذا أصبت: «كمّل التجربة» من الموقف نفسه', async ({ page }) => {
      const solved = [...base.slice(0, -1), side.solves];
      const { fenBefore } = moveAt(talk, ply);
      await open(page, { probes: fakeLines([solved]) });
      await button(page, 'جرّبها بنفسك').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenBefore);
      await expect(trialFrame(page)).toHaveCount(0);
      await expect(button(page, 'كمّل التجربة')).toHaveCount(0);
      await tapMove(page, side.solves);
      await expect(button(page, 'كمّل الشرح')).toBeVisible();
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await button(page, 'كمّل التجربة').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(solved));
      await expect(trialFrame(page)).toHaveCount(1);
      await expect(button(page, 'رجّع نقلة')).toBeDisabled();
      await button(page, 'ارجع للمباراة').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(base));
    });

    test('نقلتان سريعتان: نتيجة الأخيرة وحدها. والخروج أثناء الحساب: لا يصل شيء', async ({ page }) => {
      // الأولى بطيئة، والثانية سريعة
      const slow = { [fenAfter(positions[0] ?? [])]: 900 };
      await open(page, { probeDelays: slow });
      await page.evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { seen });
        new MutationObserver(() => {
          const now = document.querySelector('.talk')?.textContent ?? '';
          if (seen.at(-1) !== now) seen.push(now);
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      const one = { base, tried: tried.slice(0, 1) };
      const two = { base, tried: tried.slice(0, 2) };
      await tapMove(page, tried[0]);
      await expect(says(page)).toHaveText(BUSY);
      await expect(button(page, 'العب أقوى نقلة لي')).toBeDisabled();
      await tapMove(page, tried[1]);
      await expectTrial(page, two);
      const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
      const old = percent(one, trialMoves(one));
      expect(old).not.toBe(percent(two, trialMoves(two)));
      expect(seen.filter((text) => text.includes(`← ${old}`))).toEqual([]);

      // يخرج والحساب جارٍ، ثم يبدأ غيرها
      await button(page, 'ارجع للمباراة').click();
      await tapMove(page, tried[0]);
      await expect(says(page)).toHaveText(BUSY);
      await button(page, 'ارجع للمباراة').click();
      const calm = await page.locator('.talk').textContent();
      await page.waitForTimeout(1300);
      expect(await page.locator('.talk').textContent()).toBe(calm);
      await expect(trialFrame(page)).toHaveCount(0);
      // ويترك المكان كله والحساب جارٍ
      await tapMove(page, tried[0]);
      await page.locator('[aria-label="النقلة التالية"]:visible, .talk-actions .button:visible').first().waitFor();
      await page.locator('.chart').focus();
      await page.getByRole('button', { name: /^أهم/ }).click();
      await expect(trialFrame(page)).toHaveCount(0);
      const place = await page.locator('.talk').textContent();
      await page.waitForTimeout(1200);
      expect(await page.locator('.talk').textContent()).toBe(place);
    });

    test('تكرار الموقف يُحسب مع نقلات المباراة نفسها: تعادل، بلا سؤال المحرك عنه', async ({ page }) => {
      const start = game.moves.slice(0, 1);
      const dance = ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8', 'f3g1'];
      const all = dance.map((_, i) => [...start, ...dance.slice(0, i + 1)]);
      await open(page, { probes: fakeLines(all) }, '/review?view=all&at=1');
      for (const uci of dance) await tapMove(page, uci);
      await expect(says(page)).toHaveText('هنا تنتهي المباراة: تعادل بتكرار الموقف.');
      await expect(page.locator('.talk-aside')).toContainText('← 50%');
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    });
  });
}

/** النهايات والترقية داخل التجربة. at الموقف الذي تبدأ منه. */
const ENDS: [name: string, game: GameRecord, at: number, uci: string, text: string, chance: number][] = [
  ['كش مات لي بالأبيض', USER_C, 58, 'c1c8', 'هنا تنتهي المباراة: فزت بكش مات.', 100],
  ['كش مات لي بالأسود', LONG_BLACK, 49, 'c8h3', 'هنا تنتهي المباراة: فزت بكش مات.', 100],
  ['كش مات علي بالأسود', { ...USER_C, playerColor: 'b' }, 58, 'c1c8', 'هنا تنتهي المباراة: خسرت بكش مات.', 0],
  ['جمود', USER_C, 84, 'b8c8', 'هنا تنتهي المباراة: تعادل بالجمود.', 50],
];
for (const [name, game, at, uci, text, chance] of ENDS) {
  test.describe(`نهاية في التجربة: ${name}`, () => {
    test.use({ storageState: savedState({ welcomed: true }, [game], analysesOf([game])) });
    test('تُعرض، ولا تُطلب من المحرك', async ({ page }) => {
      await openScreen(page, `/review?view=all&at=${at}`);
      await page.locator('.talk').waitFor();
      const opening = await askedSoFar(page);
      await tapMove(page, uci);
      await expect(says(page)).toHaveText(text);
      await expect(page.locator('.talk-aside')).toContainText(`← ${chance}%`);
      await expect(page.locator('.arrow')).toHaveCount(0);
      await expect(page.locator('.trial-reply')).toBeDisabled();
      expect(await askedSince(page, opening)).toEqual([]);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await button(page, 'رجّع نقلة').click();
      await expect(board(page)).toHaveAttribute('data-fen', fenAfter(game.moves.slice(0, at)));
    });
  });
}

test.describe('الترقية في التجربة', () => {
  test.use({ storageState: savedState({ welcomed: true }, [USER_C], analysesOf([USER_C])) });
  test('يختار القطعة تحت الرقعة، بلون البيدق', async ({ page }) => {
    const base = USER_C.moves.slice(0, 82);
    const after = [...base, 'b7b8r'];
    await setOpponent(page, { probes: fakeLines([after]) });
    await openScreen(page, '/review?view=all&at=82');
    await tapMove(page, 'b7b8');
    await expect(button(page, 'قلعة')).toBeVisible();
    await expect(page.locator('.play-slot--promotion .piece--white')).toHaveCount(4);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await button(page, 'رجّعها').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(base));
    await tapMove(page, 'b7b8');
    await button(page, 'قلعة').click();
    await expect(board(page)).toHaveAttribute('data-fen', fenAfter(after));
    await expect(trialFrame(page)).toHaveCount(1);
  });
});

test.describe('تحليل المباراة لم يكتمل', () => {
  test.use({ storageState: savedState({ welcomed: true }, [USER_B]) });
  test('لا رقعة تتحرك، ويقول انتظر', async ({ page }) => {
    await setOpponent(page, { analysis: linesOf(USER_B).slice(0, 10) });
    await openScreen(page, '/review');
    await expect(page.getByText('انتظر يخلص تحليل المباراة.')).toBeVisible();
    await expect(page.getByText('10 من 49 موقف')).toBeVisible();
    await expect(page.locator('[data-square]')).toHaveCount(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  });
});
