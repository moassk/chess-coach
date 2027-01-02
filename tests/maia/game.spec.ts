import { expect, test, type Page } from '@playwright/test';
import { seededRandom } from '../../src/engine/pick';
import { legalMoves } from '../../src/engine/rules';
import { RETURNING_PLAYER } from '../e2e/fixtures';
import { openScreen, setQuiet, watchErrors } from '../e2e/inspect';
import { freezePage } from './freeze';

test.use({ storageState: RETURNING_PLAYER });

const board = (page: Page) => page.locator('.board');
const fenOf = async (page: Page) => (await board(page).getAttribute('data-fen')) ?? '';
const ended = (page: Page) => page.getByRole('button', { name: 'شوف النتيجة' });

/** يفتح مباراة بدون تأكيد النقلات، ضد أقوى خصم عشان تنتهي أسرع. */
async function openGame(page: Page) {
  await openScreen(page, '/settings');
  await page.getByRole('switch', { name: 'أكّد النقلة قبل اللعب' }).click();
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.getByRole('button', { name: /^تدريب/ }).click();
  await page.getByRole('slider').fill('1600');
  await setQuiet(page, true);
  await page.getByRole('button', { name: /^مباراة تدريب/ }).click();
  await expect(board(page)).toBeVisible();
}

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  if (uci.length > 4) await page.getByRole('button', { name: 'وزير', exact: true }).click();
}

test('مباراة كاملة ضد Maia الحقيقي، من أولها إلى المات أو التعادل', async ({ page }, info) => {
  test.setTimeout(110_000);
  const errors = watchErrors(page);
  await openGame(page);
  const random = seededRandom(5);
  let slowest = 0;
  let moves = 0;
  for (;;) {
    await expect(page.getByText('دورك').or(ended(page))).toBeVisible({ timeout: 20_000 });
    if (await ended(page).isVisible()) break;
    const options = legalMoves(await fenOf(page)).filter((uci) => !/[rbn]$/.test(uci.slice(4)));
    const uci = options[Math.floor(random() * options.length)] as string;
    await tapMove(page, uci);
    const asked = Date.now();
    await expect(page.getByText('دورك').or(ended(page))).toBeVisible({ timeout: 20_000 });
    moves += 1;
    // أول رد قد ينتظر تحميل المحرك
    if (moves > 1) slowest = Math.max(slowest, Date.now() - asked);
  }
  const result = await page.locator('.play-slot-title').textContent();
  expect(result).toMatch(/كش مات|تعادل/);
  expect(legalMoves(await fenOf(page)).length === 0 || result?.startsWith('تعادل')).toBe(true);
  // الرد لا يظهر قبل 0.5 ثانية، والمطلوب أقل من 3
  expect(slowest).toBeGreaterThanOrEqual(450);
  expect(slowest).toBeLessThan(3000);
  expect(errors).toEqual([]);
  await ended(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(result ?? '');
  await page.screenshot({ path: `screenshots/maia-game-${info.project.name}.png` });
  console.log(info.project.name, result, `بعد ${moves} نقلة، وأبطأ رد ${slowest} مللي ثانية`);
});

for (const seconds of [2, 8]) {
  test(`خرجت للتطبيقات ${seconds} ثوان أثناء تفكير الخصم: المباراة تكمل`, async ({ page }) => {
    await openGame(page);
    await expect(page.getByText('دورك')).toBeVisible();
    const ticks = await page.evaluateHandle(() => {
      const counter = { count: 0 };
      setInterval(() => (counter.count += 1), 100);
      return counter;
    });
    await tapMove(page, 'e2e4');
    await freezePage(seconds * 1000);
    // لو ما تجمّدت الصفحة فعلًا لكان العدّاد 10 لكل ثانية
    expect(await ticks.evaluate((counter) => counter.count)).toBeLessThan(seconds * 5);

    await expect(page.getByText('دورك')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('خصمك ما قدر يلعب')).toHaveCount(0);
    expect((await fenOf(page)).split(' ')[1]).toBe('w');
    // وتكمل بعدها عادي
    const reply = legalMoves(await fenOf(page)).find((uci) => /^[bg]1/.test(uci)) as string;
    await tapMove(page, reply);
    await expect(page.getByText('يفكّر')).toBeVisible();
    await expect(page.getByText('دورك')).toBeVisible({ timeout: 10_000 });
  });
}
