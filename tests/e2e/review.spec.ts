import type { Page } from '@playwright/test';
import { MOVE_LABELS } from '../../src/coach/moves';
import type { Say } from '../../src/coach/talk/game';
import { reviewOpening } from '../../src/coach/openings/review';
import { closingTalk, openingTalk, turningPoint } from '../../src/coach/talk/gameTalk';
import { bestTalk, moveAt, playedTalk, secondBest, talkAbout } from '../../src/coach/talk/moveTalk';
import { askAbout, INTENT_TEXT, INTENTS, mainPoint, reply } from '../../src/coach/talk/question';
import { showSteps, type TalkSide } from '../../src/coach/talk/showMe';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { analysesOf, linesOf, LONG_BLACK, LONG_WHITE, LOST, TRADED, USER_A, USER_B, WON } from '../games';
import { noteSpeeches } from '../coach/notes';
import { talkGameWithout } from '../coach/talkGame';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, watchErrors } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const says = (page: Page) => page.locator('.talk p');
const title = (page: Page) => page.getByRole('heading', { level: 2 });
const boardAt = (page: Page) => page.locator('.board').boundingBox();
const saved = (game: GameRecord) => savedState({ welcomed: true }, [game], analysesOf([game]));
/** المحرك الوهمي لا يجيب «لو مرّرت»، فالمراجعة هنا بلا تهديدات مؤكدة. مع الحقيقي: check:maia. */
const talkOf = (game: GameRecord) => talkGameWithout(game, linesOf(game));
const momentPlies = (game: GameRecord) => {
  const { review } = talkOf(game);
  return review.moments.map((one) => review.moves.findIndex((m) => m.n === one.n && m.side === one.side));
};

const arrows = (page: Page, kind: string) => page.locator(`.arrow--${kind}`);
const next = (page: Page) => page.locator('[aria-label="النقلة التالية"]:visible, .talk-actions .button:visible', { hasText: /^(التالي)?$/ }).first();

/** الكلام الظاهر وحده، بلا «المزيد». */
const shownText = (page: Page) =>
  says(page).evaluate((p) =>
    [...p.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join('')
      .trim(),
  );

/** كل ما قاله، بالضغط على الكلام إلى آخره، ثم يرجع لأوله. وكل صفحة سطران أو أقل. */
async function expectSays(page: Page, sayings: readonly Say[]) {
  const all = sayings.map(({ text }) => text).join(' ');
  const turn = page.locator('.talk-turn');
  await expect(async () => expect(all.startsWith(await shownText(page))).toBe(true)).toPass();
  const pages: string[] = [];
  for (;;) {
    pages.push(await shownText(page));
    const { lines, cutX, cutY } = await textFit(page);
    expect({ lines: lines <= 2, cutX, cutY }, pages.at(-1)).toEqual({ lines: true, cutX: false, cutY: false });
    if ((await turn.count()) === 0) break;
    const isLast = (await turn.getAttribute('aria-label')) === 'من أوله';
    await turn.click();
    if (isLast) break;
  }
  expect(pages.join(' ')).toBe(all);
  await expect(async () => expect(await shownText(page)).toBe(pages[0])).toPass();
}

/** كل ما على الشاشة عن نقلة، بقراءة واحدة: مباراة كاملة فيها مئات القراءات. */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
    const count = (selector: string) => document.querySelectorAll(selector).length;
    const said = document.querySelector('.talk p');
    const { x = 0, y = 0, width = 0, height = 0 } = document.querySelector('.board')?.getBoundingClientRect() ?? {};
    const primary = [...document.querySelectorAll<HTMLElement>('.talk-actions .button--primary')];
    return {
      at: new URL(location.href).searchParams.get('at'),
      title: [...document.querySelectorAll('.talk-title h2 > span:not(.badge)')].map((one) => one.textContent).join(' '),
      chance: text('.talk-chance').replace(/^فرصتك /, ''),
      said: [...(said?.childNodes ?? [])]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join('')
        .trim(),
      more: document.querySelector('.talk-turn')?.getAttribute('aria-label') ?? null,
      fen: document.querySelector('.board')?.getAttribute('data-fen'),
      arrows: [count('.arrow--played'), count('.arrow--best'), count('.arrow--his')],
      badge: document.querySelector('.board-badge')?.getAttribute('data-badge'),
      badgeLabel: document.querySelector('.board-badge .badge')?.className.match(/badge--(\w+)$/)?.[1],
      primary: primary.filter((one) => one.offsetParent !== null).length,
      place: { x, y, width, height },
    };
  });

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

/** ما على الرقعة لجهة: موقفها وأسهمها وشارتها ومربعا آخر نقلة، ولا شيء من الجهة الثانية. */
async function expectSide(page: Page, game: GameRecord, ply: number, side: TalkSide) {
  const move = moveAt(talkOf(game), ply);
  const differs = move.uci !== move.bestUci;
  const uci = side === 'best' ? move.bestUci : move.uci;
  const fen = side === 'best' ? new Game([uci], move.fenBefore).position.fen : move.fenAfter;
  await expect(page.locator('.board')).toHaveAttribute('data-fen', fen);
  await expect(arrows(page, 'played')).toHaveCount(side === 'played' ? 1 : 0);
  await expect(arrows(page, 'best')).toHaveCount(side === 'best' || differs ? 1 : 0);
  await expect(arrows(page, 'his')).toHaveCount(0);
  await expect(page.locator('.board-badge')).toHaveAttribute('data-badge', uci.slice(2, 4));
  await expect(page.locator('.board-badge .badge')).toHaveClass(
    new RegExp(`badge--${side === 'best' ? 'best' : move.label}\\b`),
  );
  await expect(page.locator('.square--last')).toHaveCount(2);
}

for (const [name, game, corner] of [
  ['بالأبيض', WON, 'a1'],
  ['بالأسود', LOST, 'h8'],
] as const) {
  test.describe(`مباراة ${name}`, () => {
    test.use({ storageState: saved(game) });

    test('كل النقلات للونين: التصنيف والسبب والرقعة والأسهم من تحليلها، وكلها في مكانها', async ({ page }) => {
      test.slow();
      const errors = watchErrors(page);
      const talk = talkOf(game);
      await openScreen(page, '/review?view=all&at=1');
      await expect(title(page)).toBeVisible();
      const place = await boardAt(page);
      const square = await page.locator(`[data-square="${corner}"]`).boundingBox();
      if (!place || !square) throw new Error('الرقعة غير ظاهرة');
      expect(square.x).toBeCloseTo(place.x, 0);
      expect(square.y + square.height).toBeCloseTo(place.y + place.height, 0);

      const turn = page.locator('.talk-turn');
      for (const [ply, move] of talk.review.moves.entries()) {
        const isMine = move.side === game.playerColor;
        // فرصتك أنت رقم صغير، لا جملة
        const chance = (value: number) => `${Math.round(isMine ? value : 100 - value)}%`;
        const differs = move.uci !== move.bestUci;
        const shown = {
          at: String(ply + 1),
          title: `${MOVE_LABELS[move.label]} ${isMine ? 'نقلة' : 'نقلتي'} ${move.n}`,
          chance: `${chance(move.chanceBefore)} ← ${chance(move.chanceAfter)}`,
          fen: move.fenAfter,
          arrows: [1, differs ? 1 : 0, 0],
          badge: move.uci.slice(2, 4),
          badgeLabel: move.label,
          primary: 1,
          place,
        };
        await expect.poll(() => snapshot(page), { message: move.san }).toMatchObject(shown);
        // كل الكلام صفحة صفحة، والرقعة والأسهم كما هي
        const all = playedTalk(talk, ply).map(({ text }) => text).join(' ');
        const pages: string[] = [];
        for (let more: string | null = 'المزيد'; more === 'المزيد'; ) {
          const now = await snapshot(page);
          expect(now).toMatchObject(shown);
          pages.push(now.said);
          more = now.more;
          if (more === 'المزيد') await turn.click();
        }
        expect(pages.join(' '), move.san).toBe(all);
        await next(page).click();
      }
      await expect(title(page)).toHaveText('الختام');
      expect(errors).toEqual([]);
    });

    test('المبدّل: الرقعة والأسهم والكلام معًا، والبطاقات على الكمبيوتر', async ({ page, viewport }) => {
      test.slow();
      const talk = talkOf(game);
      const isDesktop = (viewport?.width ?? 0) >= 1000;
      const plies = [...talk.review.moves.keys()].filter((ply) => ply % 9 === 0);
      for (const ply of plies) {
        const move = moveAt(talk, ply);
        await openScreen(page, `/review?view=all&at=${ply + 1}`);
        await expect(title(page)).toBeVisible();
        const place = await boardAt(page);
        const second = secondBest(talk, ply);
        const cards = ['لعبت', move.uci === move.bestUci ? null : 'الأفضل', second && 'ثاني أفضل'];
        await expect(page.locator('.talk-card-text')).toHaveCount(cards.filter(Boolean).length);
        if (isDesktop) await expect(page.locator('.talk-card').first()).toBeVisible();
        else await expect(page.locator('.talk-card').first()).toBeHidden();
        if (move.uci === move.bestUci) {
          // لعبت الأفضل: لا جهة ثانية
          await expect(button(page, 'الأفضل')).toHaveCount(0);
          continue;
        }
        await button(page, 'الأفضل').click();
        await expect(button(page, 'الأفضل')).toHaveAttribute('aria-pressed', 'true');
        await expect(title(page)).toHaveText(new RegExp(`الأفضل.* ${move.n}$`));
        await expectSide(page, game, ply, 'best');
        await expectSays(page, bestTalk(talk, ply));
        expect(await boardAt(page)).toEqual(place);
        await button(page, 'لعبت').click();
        await expectSide(page, game, ply, 'played');
        await expectSays(page, playedTalk(talk, ply));
      }
    });

    test('«ورّني وش يصير»: كل خطوة رقعتها وسهمها وجملتها، والضغط عليها، و«أعدها» و«ارجع للشرح»', async ({ page }) => {
      test.slow();
      const talk = talkOf(game);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const ply of momentPlies(game)) {
        await openScreen(page, `/review?view=all&at=${ply + 1}`);
        await expect(title(page)).toBeVisible();
        const place = await boardAt(page);
        for (const side of ['played', 'best'] as const) {
          const steps = showSteps(talk, ply, side);
          const differs = moveAt(talk, ply).uci !== moveAt(talk, ply).bestUci;
          if (steps.length === 0 || (side === 'best' && !differs)) continue;
          if (side === 'best') await button(page, 'الأفضل').click();
          await button(page, 'ورّني وش يصير').click();
          const chips = page.locator('.talk-steps button');
          await expect(chips).toHaveText(steps.map(({ short }) => short));
          for (const [i, step] of steps.entries()) {
            await chips.nth(i).click();
            await expect(chips.nth(i)).toHaveAttribute('aria-current', 'step');
            await expect(page.locator('.talk-aside')).toHaveText(`${i + 1} من ${steps.length}`);
            await expect(says(page)).toHaveText(step.text);
            await expect(page.locator('.board')).toHaveAttribute('data-fen', step.fen);
            // نقلتك أخضر ونقلة المدرب أحمر، وسهم ثانٍ لما صار يهدده
            const [kind, other] = step.isYours ? ['best', 'his'] : ['his', 'best'];
            await expect(arrows(page, kind)).toHaveCount(step.threat ? 2 : 1);
            await expect(page.locator(`.arrow--${other}, .arrow--played, .board-badge`)).toHaveCount(0);
            await expect(page.locator('.square--focus')).toHaveCount(step.threat ? 1 : 0);
            expect(await boardAt(page)).toEqual(place);
          }
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          await button(page, 'أعدها').click();
          await expect(says(page)).toHaveText(steps[0]?.text ?? '');
          await button(page, 'ارجع للشرح').click();
          await expectSide(page, game, ply, side);
        }
      }
    });
  });
}

for (const [name, game] of [
  ['بالأبيض', USER_B],
  ['بالأسود', USER_A],
] as const) {
  test.describe(`بعد الجواب، ${name}`, () => {
    test.use({ storageState: saved(game) });

    test('الأهم أول جملة ظاهرة، و«ما لقيت تهديد» لا تبقى وحدها قبل «المزيد»', async ({ page }) => {
      test.slow();
      const talk = talkOf(game);
      const NONE = /^ما لقيت تهديد أكيد عليك قبلها\./;
      const turn = page.locator('.talk-turn');
      for (const [i, ply] of momentPlies(game).entries()) {
        const intent = i % 2 === 0 ? 'missed-threat' : 'protect';
        await openScreen(page, `/review?view=key&at=${ply + 1}`);
        // «رائع» بلا سؤال
        if (!(await page.locator('.talk-answers').isVisible())) continue;
        await button(page, INTENT_TEXT[intent]).click();
        await expect.poll(() => shownText(page)).toContain(mainPoint(talk, ply, i + 1).text);
        expect((await shownText(page)).startsWith(mainPoint(talk, ply, i + 1).text)).toBe(true);
        for (;;) {
          const more = (await turn.count()) > 0 ? await turn.getAttribute('aria-label') : null;
          if (more === 'المزيد') expect(await shownText(page)).not.toMatch(NONE);
          if (more !== 'المزيد') break;
          await turn.click();
        }
      }
    });
  });
}

test.describe('المناقشة من أولها إلى آخرها', () => {
  test.use({ storageState: saved(USER_A) });

  test('افتتاحية، وسؤال قبل كل جواب، ورد، ومحاولة، وختام، والأجوبة محفوظة', async ({ page }, info) => {
    test.slow();
    const errors = watchErrors(page);
    await setOpponent(page, { probes: {} });
    const talk = talkOf(USER_A);
    const plies = momentPlies(USER_A);
    if (!USER_A.outcome) throw new Error('المباراة ناقصة');
    await openScreen(page, '/review');
    await expect(title(page)).toHaveText('نظرة على المباراة');
    const place = await boardAt(page);
    const chart = await page.locator('.chart').boundingBox();
    // وبعدها الافتتاحية: مباراته بدأت بواحدة من الثلاث
    await expectSays(page, [...openingTalk(talk, USER_A.outcome), ...(reviewOpening(USER_A.moves, 'b')?.says ?? [])]);
    // الرقعة على مكان الانقلاب، والجدول على الكمبيوتر يعلّم النقلة نفسها
    const turn = moveAt(talk, turningPoint(talk) ?? 0);
    await expect(page.locator('.board')).toHaveAttribute('data-fen', turn.fenAfter);
    await expect(page.locator('.review-table [aria-current]')).toContainText(turn.san);
    await page.screenshot({ path: `screenshots/${info.project.name}/talk-start.png` });
    await button(page, 'التالي').click();

    const intents = ['missed-threat', 'attack', 'protect', 'missed-threat', 'skip'] as const;
    for (const [i, ply] of plies.entries()) {
      const move = moveAt(talk, ply);
      const intent = intents[i] ?? 'unsure';
      const variant = i + 1;
      // يسأل قبل أن يكشف: سهم ما لعبت وحده، ولا سبب ولا أفضل ولا «ورّني»
      await expect(says(page)).toHaveText(askAbout(talk, variant).text);
      await expect(page.locator('.talk-answers button')).toHaveText(INTENTS.map((one) => INTENT_TEXT[one]));
      await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
      await expect(arrows(page, 'played')).toHaveCount(1);
      await expect(page.locator('.square--focus, .arrow--best, .arrow--his, .talk-card--best, .talk-card--second')).toHaveCount(0);
      for (const hidden of ['الأفضل', 'لعبت', 'ورّني وش يصير', 'جرّبها بنفسك']) {
        await expect(button(page, hidden)).toHaveCount(0);
      }
      expect(await boardAt(page)).toEqual(place);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      if (i === 0) await page.screenshot({ path: `screenshots/${info.project.name}/talk-ask.png` });

      await button(page, INTENT_TEXT[intent]).click();
      if (intent !== 'skip') {
        await expectSays(page, reply(talk, ply, intent, variant));
        // قد يجرّب الآن: الأخضر ينتظر
        await expect(arrows(page, 'best')).toHaveCount(0);
        if (i === 0) await page.screenshot({ path: `screenshots/${info.project.name}/talk-reply.png` });
        await button(page, 'جرّبها بنفسك').click();
        await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenBefore);
        await expect(page.locator('.arrow, .board-badge')).toHaveCount(0);
        expect(await boardAt(page)).toEqual(place);
        expect(await page.locator('.chart').boundingBox()).toEqual(chart);
        if (i === 0) {
          // نقلته الأصلية ترجع، ثم الأفضل يبقى
          await tapMove(page, move.uci);
          await expect(says(page)).toHaveText('هذي نفس نقلتك في المباراة. جرّب غيرها.');
          await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenBefore);
          await tapMove(page, move.bestUci);
          await expect(title(page).locator('span')).toHaveClass(/label-text--best/);
          await page.waitForTimeout(1000);
          await expect(page.locator('.board')).not.toHaveAttribute('data-fen', move.fenBefore);
          expect(await boardAt(page)).toEqual(place);
          expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
          await page.screenshot({ path: `screenshots/${info.project.name}/talk-solved.png` });
          await button(page, 'كمّل الشرح').click();
        } else {
          await button(page, 'اشرحها لي').click();
        }
      }
      await expectSide(page, USER_A, ply, 'played');
      await expectSays(page, playedTalk(talk, ply, variant));
      await next(page).click();
    }

    // «تخطّى» ليس جوابًا، فلا يُحفظ
    const answers = intents
      .map((intent, i) => ({ n: moveAt(talk, plies[i] ?? 0).n, intent }))
      .filter(({ intent }) => intent !== 'skip');
    await expect(title(page)).toHaveText('الختام');
    await expectSays(page, closingTalk(talk, answers));
    await page.screenshot({ path: `screenshots/${info.project.name}/talk-end.png` });
    // الأجوبة مع المباراة، وبقية سجلها كما هو
    const [record] = await readDatabase(page);
    expect(record).toEqual({ ...USER_A, savedAt: record?.savedAt, answers });

    // جاوبت من قبل: يشرح مباشرة ولا يسأل
    await reloadScreen(page);
    await openScreen(page, `/review?view=key&at=${(plies[0] ?? 0) + 1}`);
    await expectSays(page, playedTalk(talk, plies[0] ?? 0, 1));
    await expect(page.locator('.talk-answers')).toHaveCount(0);

    await openScreen(page, '/review?at=end');
    await button(page, 'خلصنا').click();
    await expect(page.getByRole('heading', { name: 'خسرت بالاستسلام' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('«تخطّى» لهذه الزيارة وحدها: لا يُحفظ، ويسأل في الزيارة الثانية', async ({ page }) => {
    const [first = 0] = momentPlies(USER_A);
    await openScreen(page, `/review?view=key&at=${first + 1}`);
    const before = await readDatabase(page);
    await button(page, INTENT_TEXT.skip).click();
    await expect(page.locator('.talk-answers')).toHaveCount(0);
    // يروح ويرجع في الزيارة نفسها: ما يعيد السؤال
    await next(page).click();
    await expect(page.locator('.talk-answers')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`at=${first + 1}$`));
    await expectSide(page, USER_A, first, 'played');
    await expect(page.locator('.talk-answers')).toHaveCount(0);
    expect(await readDatabase(page)).toEqual(before);

    await openScreen(page, `/review?view=key&at=${first + 1}`);
    await expect(page.locator('.talk-answers')).toBeVisible();
  });

  test.describe('«تخطّى» محفوظ من نسخة سابقة', () => {
    const plies = momentPlies(USER_A);
    const n = moveAt(talkOf(USER_A), plies[0] ?? 0).n;
    const old: GameRecord = { ...USER_A, answers: [{ n, intent: 'skip' }] };
    test.use({ storageState: savedState({ welcomed: true }, [old], analysesOf([old])) });
    test('كأنه لم يُجب: يسأل، والجواب يحل محله', async ({ page }) => {
      await openScreen(page, `/review?view=key&at=${(plies[0] ?? 0) + 1}`);
      await expect(page.locator('.talk-answers')).toBeVisible();
      await button(page, INTENT_TEXT.attack).click();
      await expect.poll(async () => (await readDatabase(page))[0]?.answers).toEqual([{ n, intent: 'attack' }]);
    });
  });

  test('بعد الجواب «الأفضل» أو «ورّني» يكشف الشرح', async ({ page }) => {
    const talk = talkOf(USER_A);
    const [first = 0, second = 0] = momentPlies(USER_A);
    await openScreen(page, `/review?view=key&at=${first + 1}`);
    await button(page, 'ما أدري').click();
    await button(page, 'الأفضل').click();
    await expectSide(page, USER_A, first, 'best');
    await expectSays(page, bestTalk(talk, first, 1));
    await button(page, 'لعبت').click();
    await expectSays(page, playedTalk(talk, first, 1));
    await openScreen(page, `/review?view=key&at=${second + 1}`);
    await button(page, 'ما أدري').click();
    await button(page, 'ورّني وش يصير').click();
    await expect(says(page)).toHaveText(showSteps(talk, second, 'played')[0]?.text ?? '');
    await button(page, 'ارجع للشرح').click();
    await expectSide(page, USER_A, second, 'played');
  });

  test('«ورّني وش يصير» يمشي وحده إلى آخره، والضغط يوقفه، ومع تقليل الحركة ينتظر الضغط', async ({ page }) => {
    const talk = talkOf(USER_A);
    const ply = momentPlies(USER_A).find((one) => showSteps(talk, one, 'played').length >= 3) ?? 0;
    const steps = showSteps(talk, ply, 'played');
    const current = page.locator('.talk-steps [aria-current]');
    const at = (i: number) => expect(page.locator('.talk-aside')).toHaveText(`${i} من ${steps.length}`, { timeout: 4000 });
    await openScreen(page, `/review?view=all&at=${ply + 1}`);
    await button(page, 'ورّني وش يصير').click();
    for (const i of steps.keys()) await at(i + 1);
    await page.waitForTimeout(2800);
    await at(steps.length);
    await button(page, 'أعدها').click();
    await at(1);
    await page.locator('.talk-steps button').first().click();
    await page.waitForTimeout(2900);
    await expect(current).toHaveText(steps[0]?.short ?? '');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button(page, 'أعدها').click();
    await page.waitForTimeout(2900);
    await at(1);
    await page.locator('.talk-steps button').nth(1).click();
    await at(2);
  });

  test('الرسم: نقطة لكل خطأ، والضغط ينقل لها، وبالأسهم أيضًا', async ({ page, viewport }) => {
    const talk = talkOf(USER_A);
    const mistakes = talk.review.moves.flatMap(({ side, label }, ply) =>
      side === 'b' && ['weak', 'miss', 'mistake', 'blunder'].includes(label) ? [ply] : [],
    );
    const plies = momentPlies(USER_A);
    await openScreen(page, '/review');
    const chart = page.getByRole('slider', { name: 'فرصتك على طول المباراة' });
    await expect(chart.locator('.chart-dot')).toHaveCount(mistakes.length);
    const area = await chart.boundingBox();
    if (!area) throw new Error('الرسم غير ظاهر');
    expect(area.height).toBeGreaterThanOrEqual(44);
    const third = plies[2] ?? 0;
    const dot = await chart.locator('.chart-dot').nth(mistakes.indexOf(third)).boundingBox();
    if (!dot) throw new Error('النقطة غير ظاهرة');
    // إصبع قريب منها، لا عليها بالضبط
    await page.mouse.click(dot.x + dot.width / 2 + 5, area.y + area.height / 2);
    await expect(page).toHaveURL(new RegExp(`view=key&at=${third + 1}$`));
    // في الشاشة القصيرة السؤال مكان الرسم، وبعد الجواب يرجع
    await expect(button(page, 'تخطّى')).toBeVisible();
    await expect(chart).toHaveCount(viewport?.height === 664 ? 0 : 1);
    await button(page, 'تخطّى').click();
    await expect(chart).toHaveAttribute('aria-valuenow', String(third + 1));
    // أول المباراة يمين. نقلة ليست من اللحظات تنفتح في «كل النقلات»
    await page.mouse.click(area.x + area.width * 0.88, area.y + area.height / 2);
    await expect(page).toHaveURL(/view=all&at=\d+$/);
    const at = Number(await chart.getAttribute('aria-valuenow'));
    expect(at).toBeLessThan(third);
    await chart.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(chart).toHaveAttribute('aria-valuenow', String(at + 1));
  });

  test('التنقل: الشريط، وتغيير العرض لأقرب لحظة، ورابط قديم برقم النقلة', async ({ page, viewport }) => {
    const plies = momentPlies(USER_A);
    const last = plies.at(-1) ?? 0;
    // النقلة التي بعدها ليست من اللحظات
    await openScreen(page, `/review?view=all&at=${last + 2}`);
    await button(page, 'أهم 5 لحظات').click();
    await expect(page).toHaveURL(new RegExp(`view=key&at=${last + 1}$`));
    await button(page, 'كل النقلات 17').click();
    await expect(page).toHaveURL(new RegExp(`view=all&at=${last + 1}$`));
    await openScreen(page, '/review?view=all&move=8');
    await expect(title(page)).toContainText('نقلة 8');
    if (viewport?.height !== 664) {
      await page.getByRole('button', { name: 'البداية' }).click();
      await expect(title(page)).toHaveText('نظرة على المباراة');
    }
  });

  test('السابق والتالي، ولوحة المفاتيح بالاتجاه نفسه، وأول المباراة وآخرها', async ({ page, viewport }) => {
    const isDesktop = (viewport?.width ?? 0) >= 1000;
    const total = USER_A.moves.length;
    const at = (value: number | string) => expect(page).toHaveURL(new RegExp(`at=${value}$`));
    await openScreen(page, '/review?view=all&at=3');
    await expect(title(page)).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await at(4);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await at(2);
    const [previous, following] = isDesktop ? ['النقلة السابقة', 'النقلة التالية'] : ['السابق', 'التالي'];
    await button(page, following).click();
    await at(3);
    await button(page, previous).click();
    await at(2);
    // التالي يسار السابق، مثل السهم
    const [right, left] = await Promise.all([button(page, previous).boundingBox(), button(page, following).boundingBox()]);
    expect(left?.x ?? 0).toBeLessThan(right?.x ?? 0);
    if (isDesktop) {
      await button(page, 'آخر المباراة').click();
      await at('end');
      await expect(button(page, 'النقلة التالية')).toBeDisabled();
      await button(page, 'أول المباراة').click();
      await at('start');
      await expect(button(page, 'النقلة السابقة')).toBeDisabled();
      // نقلة من الجدول
      const row = page.locator('.review-table button').nth(2);
      const [, n, san] = (await row.getAttribute('aria-label'))?.match(/^نقلة (\d+): (.+)$/) ?? [];
      await row.click();
      await expect(title(page)).toContainText(new RegExp(`نقلت?ي? ${n}$|نقلة ${n}$`));
      await expect(page.locator('.review-table [aria-current]')).toContainText(san ?? '');
    } else {
      for (const hidden of ['أول المباراة', 'آخر المباراة']) await expect(button(page, hidden)).toHaveCount(0);
      await openScreen(page, '/review');
      await expect(button(page, 'السابق')).toBeDisabled();
    }
    expect(total).toBeGreaterThan(20);
  });
});

for (const [name, game] of [
  ['بالأبيض', WON],
  ['بالأسود', LOST],
] as const) {
  test.describe(`شريط التقييم ${name}`, () => {
    test.use({ storageState: saved(game) });
    test('ملاصق للرقعة على الكمبيوتر، ولونك من تحت بقدر فرصتك', async ({ page, viewport }) => {
      const talk = talkOf(game);
      const bar = page.locator('.eval-bar');
      const isDesktop = (viewport?.width ?? 0) >= 1000;
      for (const ply of [4, 5, 40]) {
        const move = moveAt(talk, ply);
        await openScreen(page, `/review?view=all&at=${ply + 1}`);
        if (!isDesktop) {
          await expect(bar).toBeHidden();
          return;
        }
        const chance = move.side === game.playerColor ? move.chanceAfter : 100 - move.chanceAfter;
        await expect(bar).toHaveAttribute('aria-label', `التقييم: فرصتك ${Math.round(chance)}%`);
        const [box, fill, board] = await Promise.all([bar.boundingBox(), bar.locator('i').boundingBox(), boardAt(page)]);
        if (!box || !fill || !board) throw new Error('الشريط غير ظاهر');
        expect(box.height).toBeCloseTo(board.height, 0);
        expect(fill.height / box.height).toBeCloseTo(chance / 100, 1);
        expect(fill.y + fill.height).toBeCloseTo(box.y + box.height, -1);
        const gap = Math.min(Math.abs(board.x - (box.x + box.width)), Math.abs(box.x - (board.x + board.width)));
        expect(gap).toBeLessThan(20);
        await expect(bar).toHaveClass(new RegExp(`eval-bar--${game.playerColor}`));
      }
      // في المراجعة فقط
      for (const path of ['/play/free', '/play/training', '/result']) {
        await openScreen(page, path);
        await expect(bar).toHaveCount(0);
      }
    });
  });
}

/** في كم سطر ظهرت الجملة، وهل انقص منها شيء. */
const textFit = (page: Page) =>
  says(page).evaluate((p) => {
    // المكان محجوز لسطرين، فالثالث يكبّره. «المزيد» من السطرين
    const { height } = p.getBoundingClientRect();
    return {
      lines: Math.round(height / parseFloat(getComputedStyle(p).lineHeight)),
      cutX: p.scrollWidth > p.clientWidth,
      cutY: p.scrollHeight > p.clientHeight,
    };
  });

/** الجمل التي لا يكفيها مكان الكلام: أكثر من سطرين أو مقصوصة. */
async function tooLong(page: Page, texts: Iterable<string>): Promise<string[]> {
  await openScreen(page, '/review');
  await expect(says(page)).not.toBeEmpty();
  // بلا «المزيد»: الجملة وحدها
  await expect(page.locator('.talk')).toBeVisible();
  // كلها في قراءة واحدة: مئات الجمل
  return says(page).evaluate((p, all) => {
    const lineHeight = parseFloat(getComputedStyle(p).lineHeight);
    return all.flatMap((text) => {
      p.textContent = text;
      const lines = Math.round(p.getBoundingClientRect().height / lineHeight);
      const isCut = p.scrollWidth > p.clientWidth || p.scrollHeight > p.clientHeight;
      return lines > 2 || isCut ? [`${lines}: ${text}`] : [];
    });
  }, [...texts]);
}

/** كل ما يقوله في مباراتين فيهما أطول الجمل: كل جملة في سطرين أو أقل، بلا قص. */
for (const [name, game] of [
  ['الأبيض', LONG_WHITE],
  ['الأسود', LONG_BLACK],
  ['تبادل عادي', TRADED],
] as const) {
  test.describe(`الجمل الطويلة، ${name}`, () => {
    test.use({ storageState: saved(game) });

    test('سطران أو أقل، بلا قص', async ({ page }) => {
      test.slow();
      const talk = talkOf(game);
      const texts = new Set(
        talk.review.moves.flatMap((_, ply) =>
          [0, 1, 2].flatMap((variant) => talkAbout(talk, ply, variant).map(({ text }) => text)),
        ),
      );
      for (const ply of talk.review.moves.keys()) {
        for (const side of ['played', 'best'] as const) {
          for (const { text } of showSteps(talk, ply, side)) texts.add(text);
        }
      }
      for (const ply of momentPlies(game)) {
        for (const intent of INTENTS) {
          for (const { text } of reply(talk, ply, intent, 0)) texts.add(text);
        }
      }
      expect(texts.size).toBeGreaterThan(40);
      expect(await tooLong(page, texts)).toEqual([]);
    });
  });
}

test.describe('الملاحظات وأسباب البيدق', () => {
  test.use({ storageState: saved(USER_A) });

  test('كلها سطران أو أقل، وحدها وفي الرد على جوابك', async ({ page }) => {
    expect(await tooLong(page, noteSpeeches())).toEqual([]);
  });
});
