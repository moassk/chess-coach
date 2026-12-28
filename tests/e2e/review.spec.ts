import type { Page } from '@playwright/test';
import { MOVE_LABELS } from '../../src/coach/moves';
import { closingTalk, openingTalk, turningPoint } from '../../src/coach/talk/gameTalk';
import { moveAt, talkAbout } from '../../src/coach/talk/moveTalk';
import { askAbout, INTENT_TEXT, INTENTS, reply } from '../../src/coach/talk/question';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, linesOf, LONG_BLACK, LONG_WHITE, LOST, TRADED, USER_A, WON } from '../games';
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

const primary = (page: Page) => page.locator('.talk-actions .button--primary');

/** آخر جملة: «اشرح» معطّل، والزر الأصفر واحد وهو الذي يكمل. */
async function expectLastSentence(page: Page, go = 'التالي') {
  await expect(button(page, 'اشرح')).toBeDisabled();
  await expect(primary(page)).toHaveText(go);
}

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

for (const [name, game, corner] of [
  ['بالأبيض', WON, 'a1'],
  ['بالأسود', LOST, 'h8'],
] as const) {
  test.describe(`مباراة ${name}`, () => {
    test.use({ storageState: saved(game) });

    test('كل النقلات للونين: التصنيف والجمل والرقعة من تحليلها، وكلها في مكانها', async ({ page }) => {
      const errors = watchErrors(page);
      const talk = talkOf(game);
      await openScreen(page, '/review?view=all&at=1');
      await expect(title(page)).toBeVisible();
      const place = await boardAt(page);
      const square = await page.locator(`[data-square="${corner}"]`).boundingBox();
      if (!place || !square) throw new Error('الرقعة غير ظاهرة');
      expect(square.x).toBeCloseTo(place.x, 0);
      expect(square.y + square.height).toBeCloseTo(place.y + place.height, 0);

      for (const [ply, move] of talk.review.moves.entries()) {
        await expect(page).toHaveURL(new RegExp(`at=${ply + 1}$`));
        const whose = move.side === game.playerColor ? 'نقلتك' : 'نقلتي';
        await expect(title(page)).toContainText(`${MOVE_LABELS[move.label]}${whose} ${move.n}: ${move.san}`);
        await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
        const sayings = talkAbout(talk, ply);
        for (const [i, { text, focus }] of sayings.entries()) {
          if (i > 0) await button(page, 'اشرح').click();
          await expect(says(page)).toHaveText(text);
          await expect(page.locator('.square--focus')).toHaveCount(new Set(focus).size);
          if (sayings.length > 1) {
            await expect(page.locator('.talk-count')).toHaveText(`${i + 1} من ${sayings.length}`);
          }
          expect(await boardAt(page), text).toEqual(place);
        }
        // كل نقلة: زر أصفر واحد. وتفصيل «اشرح» والعدّاد في اختباره
        await expect(primary(page)).toHaveText('التالي');
        await button(page, 'التالي').click();
      }
      await expect(title(page)).toHaveText('الختام');
      expect(errors).toEqual([]);
    });
  });
}

test.describe('المناقشة من أولها إلى آخرها', () => {
  test.use({ storageState: saved(USER_A) });

  test('افتتاحية، وسؤال قبل كل جواب، ورد، ومحاولة، وختام، والأجوبة محفوظة', async ({ page }, info) => {
    const errors = watchErrors(page);
    await setOpponent(page, { probes: {} });
    const talk = talkOf(USER_A);
    const plies = momentPlies(USER_A);
    if (!USER_A.outcome) throw new Error('المباراة ناقصة');
    await openScreen(page, '/review');
    await expect(title(page)).toHaveText('نظرة على المباراة');
    const place = await boardAt(page);
    const chart = await page.locator('.chart').boundingBox();
    for (const [i, { text }] of openingTalk(talk, USER_A.outcome).entries()) {
      if (i > 0) await button(page, 'اشرح').click();
      await expect(says(page)).toHaveText(text);
    }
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
      // يسأل قبل أن يكشف: لا سبب ولا أفضل ولا لون على الرقعة
      await expect(says(page)).toHaveText(askAbout(talk, variant).text);
      await expect(page.locator('.talk-answers button')).toHaveText(INTENTS.map((one) => INTENT_TEXT[one]));
      await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
      await expect(page.locator('.square--focus, .arrow')).toHaveCount(0);
      await expect(button(page, 'الأفضل')).toHaveCount(0);
      expect(await boardAt(page)).toEqual(place);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      if (i === 0) await page.screenshot({ path: `screenshots/${info.project.name}/talk-ask.png` });

      await button(page, INTENT_TEXT[intent]).click();
      if (intent !== 'skip') {
        const replies = reply(talk, ply, intent, variant);
        for (const [j, { text }] of replies.entries()) {
          if (j > 0) await button(page, 'اشرح').click();
          await expect(says(page)).toHaveText(text);
        }
        if (i === 0) await page.screenshot({ path: `screenshots/${info.project.name}/talk-reply.png` });
        await button(page, 'جرّبها بنفسك').click();
        await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenBefore);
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
      const sayings = talkAbout(talk, ply, variant);
      await expect(says(page)).toHaveText(sayings[0]?.text ?? '');
      await button(page, 'التالي').click();
    }

    const answers = intents.map((intent, i) => ({ n: moveAt(talk, plies[i] ?? 0).n, intent }));
    await expect(title(page)).toHaveText('الختام');
    for (const [i, { text }] of closingTalk(talk, answers).entries()) {
      if (i > 0) await button(page, 'اشرح').click();
      await expect(says(page)).toHaveText(text);
    }
    await expect(says(page)).toHaveText(/^عادتك الجاية/);
    await page.screenshot({ path: `screenshots/${info.project.name}/talk-end.png` });
    // الأجوبة مع المباراة، وبقية سجلها كما هو
    const [record] = await readDatabase(page);
    expect(record).toEqual({ ...USER_A, savedAt: record?.savedAt, answers });

    // جاوبت من قبل: يشرح مباشرة ولا يسأل
    await reloadScreen(page);
    await openScreen(page, `/review?view=key&at=${(plies[0] ?? 0) + 1}`);
    await expect(says(page)).toHaveText(talkAbout(talk, plies[0] ?? 0, 1)[0]?.text ?? '');
    await expect(page.locator('.talk-answers')).toHaveCount(0);

    await openScreen(page, '/review?at=end');
    await button(page, 'خلصنا').click();
    await expect(page.getByRole('heading', { name: 'خسرت بالاستسلام' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('العدّاد يرجع جملة جملة، و«اشرح» يقف عند الآخرة: الافتتاحية ونقلة والختام', async ({ page }) => {
    const talk = talkOf(USER_A);
    if (!USER_A.outcome) throw new Error('المباراة ناقصة');
    const [ply = 0] = momentPlies(USER_A);
    const count = page.locator('.talk-count');
    const back = page.locator('button.talk-count');
    for (const [at, sayings, go] of [
      ['start', openingTalk(talk, USER_A.outcome), 'التالي'],
      [ply + 1, talkAbout(talk, ply), 'التالي'],
      ['end', closingTalk(talk, []), 'خلصنا'],
    ] as const) {
      await openScreen(page, `/review?view=all&at=${at}`);
      const total = sayings.length;
      const place = await boardAt(page);
      await expect(count).toHaveText(`1 من ${total}`);
      // أول جملة: رقم فقط، لا شيء قبلها
      await expect(back).toHaveCount(0);
      for (let i = 1; i < total; i += 1) {
        await expect(primary(page)).toHaveText('اشرح');
        await button(page, 'اشرح').click();
      }
      await expect(count).toHaveText(`${total} من ${total}`);
      await expectLastSentence(page, go);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      for (let i = total - 2; i >= 0; i -= 1) {
        await back.click();
        await expect(count).toHaveText(`${i + 1} من ${total}`);
        await expect(says(page)).toHaveText(sayings[i]?.text ?? '');
        await expect(button(page, 'اشرح')).toBeEnabled();
      }
      await expect(back).toHaveCount(0);
      expect(await boardAt(page)).toEqual(place);
    }
  });

  test('«الأفضل» يعرض النقلة على الرقعة، والضغطة الثانية ترجع', async ({ page }) => {
    const talk = talkOf(USER_A);
    const [ply = 0] = momentPlies(USER_A);
    const move = moveAt(talk, ply);
    await openScreen(page, `/review?view=all&at=${ply + 1}`);
    await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
    const place = await boardAt(page);
    await button(page, 'الأفضل').click();
    await expect(button(page, 'الأفضل')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[data-square="${move.bestUci.slice(2, 4)}"]`)).toHaveClass(/square--last/);
    await expect(page.locator('.board')).not.toHaveAttribute('data-fen', move.fenAfter);
    expect(await boardAt(page)).toEqual(place);
    await button(page, 'الأفضل').click();
    await expect(page.locator('.board')).toHaveAttribute('data-fen', move.fenAfter);
    // نقلة هي الأفضل: لا شيء يُعرض
    const best = talk.review.moves.findIndex(({ label }) => label === 'best');
    await openScreen(page, `/review?view=all&at=${best + 1}`);
    await expect(button(page, 'الأفضل')).toBeDisabled();
  });

  test('«الأفضل» قبل أن تجرّب يكشف الشرح أيضًا', async ({ page }) => {
    const [ply = 0] = momentPlies(USER_A);
    await openScreen(page, `/review?view=key&at=${ply + 1}`);
    await button(page, 'ما أدري').click();
    await button(page, 'الأفضل').click();
    await expect(button(page, 'الأفضل')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'جرّبها بنفسك')).toHaveCount(0);
    await expect(says(page)).toHaveText(talkAbout(talkOf(USER_A), ply, 1)[0]?.text ?? '');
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
    // نقلة ليست من اللحظات تنفتح في «كل النقلات»
    await page.mouse.click(area.x + area.width * 0.12, area.y + area.height / 2);
    await expect(page).toHaveURL(/view=all&at=\d+$/);
    const at = Number(await chart.getAttribute('aria-valuenow'));
    await chart.focus();
    await page.keyboard.press('ArrowRight');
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
    await expect(title(page)).toContainText('نقلتك 8: g5');
    if (viewport?.height !== 664) {
      await page.getByRole('button', { name: 'البداية' }).click();
      await expect(title(page)).toHaveText('نظرة على المباراة');
    }
  });
});

/** في كم سطر ظهرت الجملة، وهل انقص منها شيء. */
const textFit = (page: Page) =>
  says(page).evaluate((p) => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
    return {
      lines: new Set(tops).size,
      cutX: p.scrollWidth > p.clientWidth,
      cutY: p.scrollHeight > p.clientHeight,
    };
  });

/** الجمل التي لا يكفيها مكان الكلام: أكثر من سطرين أو مقصوصة. */
async function tooLong(page: Page, texts: Iterable<string>): Promise<string[]> {
  await openScreen(page, '/review');
  await expect(says(page)).not.toBeEmpty();
  const bad: string[] = [];
  for (const text of texts) {
    await says(page).evaluate((p, value) => void (p.textContent = value), text);
    const { lines, cutX, cutY } = await textFit(page);
    if (lines > 2 || cutX || cutY) bad.push(`${lines}: ${text}`);
  }
  return bad;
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
      const talk = talkOf(game);
      const texts = new Set(
        talk.review.moves.flatMap((_, ply) =>
          [0, 1, 2].flatMap((variant) => talkAbout(talk, ply, variant).map(({ text }) => text)),
        ),
      );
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
