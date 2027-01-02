import { expect, type Page } from '@playwright/test';
import type { Side } from '../../src/coach/moves';
import { parseFen } from '../../src/engine/fen';
import { Game } from '../../src/engine/game';

/** ما يفعله اللاعب بالرقعة غير اللعب، وسط مباراة حقيقية: يرسم، ويتفرج. */
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const board = (page: Page) => page.locator('.board');
const fenAt = (moves: readonly string[], ply: number) => new Game(moves.slice(0, ply)).position.fen;

async function draw(page: Page, from: string, to: string, byDrag: boolean) {
  const [start, end] = [page.locator(`[data-square="${from}"]`), page.locator(`[data-square="${to}"]`)];
  if (!byDrag) {
    await start.click();
    await end.click();
    return;
  }
  await start.hover();
  await page.mouse.down();
  await end.hover();
  await page.mouse.up();
}

/**
 * يرسم سهمًا من قطعة له وسهمًا من قطعة خصمه إلى مربع فاضي، ويمشي ثلاث نقلات لورا، ثم يرجع.
 * needsYou: سؤال المدرب قد يصل متأخرًا ويقفل هذا كله، وعندها يتوقف. يرجع هل أكمل.
 */
export async function drawAndBrowse(
  page: Page,
  moves: readonly string[],
  player: Side,
  turn: number,
  needsYou: () => Promise<boolean>,
): Promise<boolean> {
  const live = fenAt(moves, moves.length);
  const squares = parseFen(live);
  // ملك وحده في آخر المباراة: لا قطعة ثانية، فيرسم منه
  const from = (isMine: boolean) => {
    const pieces = squares.filter(({ piece }) => piece && (piece.white === (player === 'w')) === isMine);
    return (pieces[turn % 3] ?? pieces[0])?.name;
  };
  const empty = squares.filter(({ piece }) => !piece)[turn % 9]?.name ?? '';
  const [mine, his] = [from(true), from(false)];
  /** ينتظر الشرط، أو يصل السؤال */
  const until = async (isReady: () => Promise<boolean>): Promise<boolean> => {
    let asked = false;
    await expect(async () => {
      asked = await needsYou();
      expect(asked || (await isReady())).toBe(true);
    }).toPass({ timeout: 5000, intervals: [20] });
    return !asked;
  };
  const arrows = (count: number) => until(async () => (await page.locator('.arrow').count()) === count);
  const shows = (fen: string) => until(async () => (await board(page).getAttribute('data-fen')) === fen);

  await button(page, 'أسهم').click();
  if (mine) await draw(page, mine, empty, turn % 2 === 0);
  if (!(await arrows(1))) return false;
  if (his) await draw(page, his, empty, turn % 2 === 1);
  const drawn = his ? 2 : 1;
  if (!(await arrows(drawn))) return false;
  await expect(page.locator('.arrow-count')).toHaveCount(drawn === 2 ? 1 : 0);
  await button(page, 'أسهم').click();
  // تبقى بعد إطفاء الوضع، وتُمسح مع أي موقف ثانٍ
  if (!(await shows(live)) || !(await arrows(drawn))) return false;
  for (const back of [1, 2, 3].filter((back) => back <= moves.length)) {
    if (await needsYou()) return false;
    await button(page, 'النقلة السابقة').click();
    if (!(await shows(fenAt(moves, moves.length - back)))) return false;
  }
  if (!(await arrows(0))) return false;
  await button(page, 'ارجع للمباراة').click();
  return shows(live);
}

/**
 * بعد نقلته مباشرة يرجع لنقلة قبلها، وينتظر الرد هناك، ثم يرجع. isAnswered: رد الخصم محفوظ، أو انتهت المباراة.
 * يرجع هل رد عليه وهو يتفرج. إذا أوقفه المدرب فالرقعة رجعت وحدها.
 */
export async function browseWhileThinking(page: Page, isAnswered: () => Promise<boolean>): Promise<boolean> {
  await button(page, 'النقلة السابقة').click();
  await expect(async () => {
    const isAway = (await page.locator('.board--framed').count()) > 0;
    expect(!isAway || (await isAnswered())).toBe(true);
  }).toPass({ timeout: 25_000, intervals: [20] });
  const replied = await button(page, 'رد عليك، ارجع للمباراة').isVisible();
  // قد يكون المدرب رجّعه في اللحظة نفسها
  const back = page.getByRole('button', { name: /ارجع للمباراة$/ });
  if (await back.isVisible()) await back.click({ timeout: 1000 }).catch(() => undefined);
  await expect(page.locator('.board--framed')).toHaveCount(0);
  return replied;
}
