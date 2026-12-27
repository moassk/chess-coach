import type { Page } from '@playwright/test';
import { expect, setOpponent, test, type FakeOpponent } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const board = (page: Page) => page.locator('.board');
const fenOf = async (page: Page) => (await board(page).getAttribute('data-fen'))?.split(' ')[0];

async function openGame(page: Page, opponent: FakeOpponent, confirmMoves = true) {
  await setOpponent(page, opponent);
  await openScreen(page, '/settings');
  if (!confirmMoves) await page.getByRole('switch', { name: 'أكّد النقلة قبل اللعب' }).click();
  await button(page, 'رجوع').click();
  await page.getByRole('button', { name: /^لعب حر/ }).click();
  await expect(board(page)).toBeVisible();
}

/** بالضغط: «e2e4» تضغط e2 ثم e4. */
async function tapMove(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
}
const myTurn = (page: Page) => expect(page.getByText('دورك')).toBeVisible();

/** يلعب نقلات اللاعب بدون تأكيد، وينتظر رد الخصم بينها. */
async function playAll(page: Page, moves: string[]) {
  for (const uci of moves) {
    await myTurn(page);
    await tapMove(page, uci);
  }
}

/** صورة للحالة، ومعها فحص الشكل وأن لا شيء يتمرر على الجوال. */
async function capture(page: Page, project: string, name: string) {
  await page.screenshot({
    path: `screenshots/${project}/play-${name}.png`,
    animations: 'disabled',
  });
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  if (project.startsWith('iphone')) {
    const overflow = await page
      .locator('.fit')
      .evaluate((fit) => fit.scrollHeight - fit.clientHeight);
    expect(overflow).toBe(0);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.page-end')).toBeInViewport({ ratio: 1 });
  }
}

test('المربعات القانونية بنقطة، والأكل بحلقة، والضغط الثاني يلغي الاختيار', async ({
  page,
}, info) => {
  await openGame(page, { replies: ['d7d5'] }, false);
  await tapMove(page, 'e2e4');
  await myTurn(page);
  await square(page, 'e4').click();
  await expect(square(page, 'e4')).toHaveClass(/square--selected/);
  await expect(page.locator('.square--target')).toHaveCount(1);
  await expect(page.locator('.square--capture')).toHaveAttribute('data-square', 'd5');
  await capture(page, info.project.name, 'targets');

  await square(page, 'e4').click();
  await expect(page.locator('.square--selected, .square--target')).toHaveCount(0);
  // قطعة الخصم، ومربع فاضي، ونقلة غير قانونية: ما يصير شي
  await square(page, 'd8').click();
  await square(page, 'h5').click();
  await tapMove(page, 'e4e6');
  expect(await fenOf(page)).toBe('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR');
});

test('التأكيد: القطعة تنتقل، و«رجّعها» ترجعها، و«العبها» تلعبها', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openGame(page, { replies: ['e7e5'] });
  const before = await fenOf(page);
  const place = await board(page).boundingBox();

  await tapMove(page, 'e2e4');
  expect(await fenOf(page)).toContain('/4P3/8/PPPP1PPP/');
  await capture(page, info.project.name, 'confirm');
  // الرقعة ما تتحرك من مكانها
  expect(await board(page).boundingBox()).toEqual(place);

  await button(page, 'رجّعها').click();
  expect(await fenOf(page)).toBe(before);
  await tapMove(page, 'd2d4');
  // الضغط على الرقعة أثناء الانتظار يرجعها أيضًا
  await square(page, 'a5').click();
  expect(await fenOf(page)).toBe(before);

  await tapMove(page, 'e2e4');
  await button(page, 'العبها').click();
  await expect(page.getByText('يفكّر')).toBeVisible();
  await myTurn(page);
  expect(await fenOf(page)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
  expect(errors).toEqual([]);
});

test('الترقية: القطع الأربع تحت الرقعة، والاختيار هو التأكيد', async ({ page }, info) => {
  const replies = ['g7g5', 'h7h6', 'g8f6', 'h8g8', 'a7a6'];
  await openGame(page, { replies }, false);
  await playAll(page, ['h2h4', 'h4g5', 'g5h6', 'h6h7', 'h7g8']);
  expect(await fenOf(page)).toContain('rnbqkbP1/');
  await capture(page, info.project.name, 'promotion');

  await button(page, 'رجّعها').click();
  expect(await fenOf(page)).toContain('rnbqkbr1/pppppp1P/');
  await tapMove(page, 'h7g8');
  await button(page, 'حصان').click();
  await myTurn(page);
  expect(await fenOf(page)).toContain('rnbqkbN1/');
  await expect(page.getByText('hxg8=N').first()).toBeAttached();
});

test('السحب: يلعب النقلة، وخارج الرقعة أو على مربع غلط ترجع القطعة', async ({ page }) => {
  await openGame(page, { replies: ['e7e5'] }, false);
  const before = await fenOf(page);
  const drag = async (from: string, to: string | null) => {
    const start = await square(page, from).boundingBox();
    const end = to ? await square(page, to).boundingBox() : { x: 3, y: 3, width: 0, height: 0 };
    if (!start || !end) throw new Error('المربع غير ظاهر');
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2, start.y, { steps: 3 });
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await drag('e2', 'e5');
  expect(await fenOf(page)).toBe(before);
  await drag('e2', null);
  expect(await fenOf(page)).toBe(before);
  await expect(page.locator('.square[data-dragging]')).toHaveCount(0);

  await drag('g1', 'f3');
  await myTurn(page);
  expect(await fenOf(page)).toBe('rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R');
});

test('المات: مربع الملك بلون التهديد، والنتيجة ولعبة جديدة تحت الرقعة', async ({ page }, info) => {
  await openGame(page, { replies: ['e7e5', 'd8h4', 'e2e4'] }, false);
  await playAll(page, ['f2f3', 'g2g4']);
  await expect(page.getByText('خسرت بكش مات')).toBeVisible();
  await expect(page.getByText('نقلتين، لعب حر')).toBeVisible();
  await expect(square(page, 'e1')).toHaveClass(/square--check/);
  await expect(button(page, 'استسلام')).toHaveCount(0);
  await expect(page.getByText('دورك')).toHaveCount(0);
  await capture(page, info.project.name, 'over');
  // ما فتحت مباراة المثال
  await expect(page).toHaveURL(/\/play\/free$/);

  // المباراة الثانية بالأسود، والرقعة مقلوبة
  await button(page, 'لعبة جديدة').click();
  await myTurn(page);
  const frame = await board(page).boundingBox();
  const h8 = await square(page, 'h8').boundingBox();
  if (!frame || !h8) throw new Error('الرقعة غير ظاهرة');
  expect(h8.x).toBeCloseTo(frame.x, 0);
  expect(h8.y + h8.height).toBeCloseTo(frame.y + frame.height, 0);
  await expect(page.locator('.square-rank').first()).toHaveText('1');
  await expect(page.locator('.square-file').first()).toHaveText('h');
  await capture(page, info.project.name, 'black');
});

test('جمود: تعادل', async ({ page }) => {
  // أقصر جمود معروف. الخصم يلعب نقلات الأسود
  const white = 'e2e3 d1h5 h5a5 h2h4 a5c7 c7d7 d7b7 b7b8 b8c8 c8e6'.split(' ');
  const replies = 'a7a5 a8a6 h7h5 a6h6 f7f6 e8f7 d8d3 d3h7 f7g6'.split(' ');
  test.setTimeout(45_000);
  await openGame(page, { replies }, false);
  await playAll(page, white);
  await expect(page.getByText('تعادل بالجمود')).toBeVisible();
});

test('الاستسلام: ضغطتان، والمزدوجة بالغلط لا تكفي، وبعد 3 ثوان يرجع الزر', async ({
  page,
}, info) => {
  await openGame(page, { replies: ['e7e5'] }, false);
  await tapMove(page, 'e2e4');
  await myTurn(page);
  await button(page, 'استسلام').dblclick();
  await expect(button(page, 'متأكد؟')).toBeVisible();
  await capture(page, info.project.name, 'resign-sure');
  await expect(button(page, 'استسلام')).toBeVisible({ timeout: 4000 });

  await button(page, 'استسلام').click();
  await page.waitForTimeout(450);
  await button(page, 'متأكد؟').click();
  await expect(page.getByText('خسرت بالاستسلام')).toBeVisible();
});

test('الخروج في نص المباراة يسأل، وقبل أول نقلة أو بعد النهاية لا يسأل', async ({ page }, info) => {
  await openGame(page, { replies: ['e7e5'] }, false);
  await button(page, 'خروج').click();
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();

  await page.getByRole('button', { name: /^لعب حر/ }).click();
  await tapMove(page, 'e2e4');
  await myTurn(page);
  await button(page, 'خروج').click();
  await expect(button(page, 'متأكد؟')).toBeVisible();
  await capture(page, info.project.name, 'exit-sure');
  await page.waitForTimeout(450);
  await button(page, 'متأكد؟').click();
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();

  // المتروكة انلعبت فيها نقلة، فالجديدة بالأسود
  await page.getByRole('button', { name: /^لعب حر/ }).click();
  await expect(page.locator('.square-file').first()).toHaveText('h');
});

test('الرجوع بالمتصفح في نص المباراة لا يضيّعها', async ({ page }) => {
  await openGame(page, { replies: ['e7e5'] }, false);
  await tapMove(page, 'e2e4');
  await myTurn(page);
  const fen = await fenOf(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
  await page.getByRole('button', { name: /^لعب حر/ }).click();
  expect(await fenOf(page)).toBe(fen);
  await myTurn(page);
});

test('فشل الخصم: رسالة وزر، والمباراة تكمل من مكانها', async ({ page }, info) => {
  // فشل واحد يُصلَح لوحده، واثنان يوصلان للاعب
  await openGame(page, { replies: ['e7e5'], failures: 2 }, false);
  await tapMove(page, 'e2e4');
  await expect(page.getByText('خصمك ما قدر يلعب')).toBeVisible();
  await capture(page, info.project.name, 'failed');
  await button(page, 'حاول مرة ثانية').click();
  await myTurn(page);
  expect(await fenOf(page)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
});

test('خصم سكت بدون رد: يُعاد تشغيله لوحده وتكمل', async ({ page }) => {
  await openGame(page, { replies: ['e7e5'], silences: 1 }, false);
  await tapMove(page, 'e2e4');
  await expect(page.getByText('دورك')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('خصمك ما قدر يلعب')).toHaveCount(0);
});

test('أول تحميل: النسبة تحت الرقعة، واللعب متاح أثناءها', async ({ page }, info) => {
  await openGame(page, { stuckAt: 0.45 }, false);
  await expect(page.getByText('ينزل خصمك أول مرة: 45%')).toBeVisible();
  await capture(page, info.project.name, 'download');
  await tapMove(page, 'e2e4');
  expect(await fenOf(page)).toContain('/4P3/');
});

test('امسح التقدم: ضغطتان، وترجع كل الاختيارات وأول مباراة بالأبيض', async ({ page }) => {
  await openGame(page, { replies: ['e7e5'] }, false);
  await tapMove(page, 'e2e4');
  await myTurn(page);
  await page.goBack();
  await page.getByRole('slider').fill('1200');
  await button(page, 'الإعدادات').click();
  await button(page, 'امسح التقدم وابدأ من جديد').click();
  await page.waitForTimeout(450);
  await button(page, 'متأكد؟').click();
  await page.getByRole('button', { name: /العب حر الآن/ }).click();
  await expect(page.locator('.opponent')).toContainText('700');
  await expect(page.locator('.square-file').first()).toHaveText('a');
  // رجع إعداد التأكيد
  await tapMove(page, 'e2e4');
  await expect(button(page, 'العبها')).toBeVisible();
});

test('حركة القطعة 200 مللي ثانية، وتُلغى مع تقليل الحركة', async ({ page }) => {
  await openGame(page, {}, true);
  await tapMove(page, 'e2e4');
  await expect(page.locator('.piece--slide')).toHaveCSS('animation-duration', '0.2s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.piece--slide')).toHaveCSS('animation-name', 'none');
});
