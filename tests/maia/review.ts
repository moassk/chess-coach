import { expect, type Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { replay } from '../../src/engine/replay';
import { legalMoves } from '../../src/engine/rules';
import { inspectLayout, NO_PROBLEMS, openScreen } from '../e2e/inspect';
import { wrongMentions, wrongWords } from './words';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const fenOf = async (page: Page) => (await board(page).getAttribute('data-fen')) ?? '';
const title = async (page: Page) => (await page.getByRole('heading', { level: 2 }).textContent()) ?? '';
const next = (page: Page) =>
  page.locator('[aria-label="النقلة التالية"]:visible, .talk-actions .button:visible', { hasText: /^(التالي)?$/ }).first();

/** هل next تصير من fen بنقلة قانونية واحدة. */
const isOneMove = (fen: string, after: string) =>
  legalMoves(fen).some((uci) => new Game([uci], fen).position.fen === after);

/** كل كلام الصفحة، بالضغط عليه إلى آخره. */
async function readAll(page: Page): Promise<string> {
  const says = page.locator('.talk p');
  const more = page.locator('.talk-turn');
  let all = (await says.textContent()) ?? '';
  while ((await more.count()) > 0 && (await more.getAttribute('aria-label')) !== 'من أوله') {
    await more.click();
    all += ` ${await says.textContent()}`;
  }
  return all.replaceAll('المزيد', ' ').replaceAll('من أوله', ' ');
}

/**
 * يقرأ مراجعة مباراة من أولها إلى آخرها: كل سؤال بجواب، ثم كل نقلة بجهتيها وخطوات «ورّني وش يصير».
 * wrong: جملة سمّت قطعة في غير مكانها، أو خطوة غير قانونية، أو رقعة تحركت.
 */
export async function readReview(page: Page, game: GameRecord): Promise<{ seen: Record<string, number>; wrong: string[] }> {
  const wrong: string[] = [];
  const seen: Record<string, number> = {};
  const count = (what: string) => (seen[what] = (seen[what] ?? 0) + 1);
  const moves = replay(game.moves);
  const player = game.playerColor;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'حلّل المباراة').click();
  await expect.poll(() => title(page), { timeout: 20_000 }).toBe('نظرة على المباراة');
  const place = await board(page).boundingBox();
  const check = async (what: string) => {
    if (JSON.stringify(await board(page).boundingBox()) !== JSON.stringify(place)) wrong.push(`تحركت الرقعة: ${what}`);
  };
  const listen = async (fens: readonly string[]) => {
    const text = await readAll(page);
    if (!text.trim()) wrong.push(`بلا كلام: ${await title(page)}`);
    const mistaken = wrongMentions(text, fens, player);
    if (mistaken) wrong.push(mistaken);
  };
  const show = async () => {
    let fen = await fenOf(page);
    const best = button(page, 'الأفضل');
    const isBest = (await best.count()) > 0 && (await best.getAttribute('aria-pressed')) === 'true';
    const ply = Number(new URL(page.url()).searchParams.get('at')) - 1;
    if (isBest) fen = moves[ply]?.fenBefore ?? '';
    await button(page, 'ورّني وش يصير').click();
    const steps = page.locator('.talk-steps button');
    for (let i = 0; i < (await steps.count()); i += 1) {
      await steps.nth(i).click();
      await expect(steps.nth(i)).toHaveAttribute('aria-current', 'step');
      const after = await fenOf(page);
      if (!isOneMove(fen, after)) wrong.push(`خطوة غير قانونية: ${fen} ثم ${after}`);
      // «ياخذ وزيرك على d5»: مكانه قبل الخطوة، والمهددة بعدها
      const words = ((await page.locator('.talk p').textContent()) ?? '').split('، ');
      for (const part of words) {
        const mistaken = wrongWords(part, [after, fen], player);
        if (mistaken) wrong.push(mistaken);
      }
      fen = after;
      count('خطوة');
    }
    await check('ورّني');
    await button(page, 'ارجع للشرح').click();
  };

  // أهم اللحظات
  await button(page, 'التالي').click();
  while ((await title(page)) !== 'الختام') {
    const before = page.url();
    if (await page.locator('.talk-answers').isVisible()) {
      count('سؤال');
      expect(await button(page, 'الأفضل').count()).toBe(0);
      expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
      await page.locator('.talk-answers button').nth((seen['سؤال'] ?? 0) % 4).click();
      await check('الرد');
      // مرة يجرّب ثم يطلب الشرح، ومرة يفتح الجهتين
      const [first, then] = (seen['سؤال'] ?? 0) % 2 === 0 ? ['جرّبها بنفسك', 'اشرحها لي'] : ['الأفضل', 'لعبت'];
      await button(page, first).click();
      await check(first);
      await button(page, then).click();
    }
    if (await button(page, 'ورّني وش يصير').isVisible()) await show();
    await check('لحظة');
    count('لحظة');
    await next(page).click();
    await expect.poll(() => page.url()).not.toBe(before);
  }

  await page.getByRole('button', { name: /^كل النقلات/ }).click();
  await openScreen(page, '/review?view=all&at=1');
  for (const [ply, move] of moves.entries()) {
    const after = new Game([move.uci], move.fenBefore).position.fen;
    await expect(board(page)).toHaveAttribute('data-fen', after);
    const around = [after, move.fenBefore, ...moves.slice(Math.max(0, ply - 1), ply).map(({ fenBefore }) => fenBefore)];
    await listen(around);
    await check(`نقلة ${ply + 1}`);
    count('نقلة');
    if (ply % 3 === 0 && (await button(page, 'ورّني وش يصير').isVisible())) await show();
    if (await button(page, 'الأفضل').isVisible()) {
      await button(page, 'الأفضل').click();
      const best = await fenOf(page);
      if (!isOneMove(move.fenBefore, best)) wrong.push(`الأفضل غير قانونية: ${best}`);
      await listen([move.fenBefore, best]);
      count('الأفضل');
      if (ply % 3 === 0 && (await button(page, 'ورّني وش يصير').isVisible())) await show();
    }
    if (ply % 10 === 0) expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.keyboard.press('ArrowLeft');
  }
  await expect.poll(() => title(page)).toBe('الختام');
  return { seen, wrong };
}
