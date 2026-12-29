import { expect, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen } from './inspect';
import { openCase, SCREENS, stateOf } from './screens';
import { DEV_SITE } from './urls';

const SAFE = { top: 59, bottom: 34 };

/** كل شاشة كما تفتح من الشاشة الرئيسية للآيفون، بحواف 59 فوق و34 تحت. */
for (const screen of SCREENS) {
  const { name, fits } = screen;
  test.describe(name, () => {
    test.use({ storageState: stateOf(screen) });
    test('داخل الحواف', async ({ page, viewport }, info) => {
    if (!viewport) throw new Error('بدون مقاس');
    await openCase(page, screen);
    await page.addStyleTag({
      content: `:root { --safe-top: ${SAFE.top}px; --safe-bottom: ${SAFE.bottom}px; }`,
    });
    await page.screenshot({
      path: `screenshots/${info.project.name}/${name}.png`,
      fullPage: true,
    });
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);

    // لا شيء تحت الساعة
    const highest = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('main button, main h1, main .board')];
      const tops = boxes
        .filter((box) => getComputedStyle(box).clipPath === 'none')
        .map((box) => box.getBoundingClientRect())
        .filter((rect) => rect.width > 0)
        .map((rect) => rect.top);
      return Math.min(...tops);
    });
    expect(highest).toBeGreaterThanOrEqual(SAFE.top);

    if (!fits) return;
    const overflow = await page
      .locator('.fit')
      .evaluate((fit) => fit.scrollHeight - fit.clientHeight);
    expect(overflow).toBe(0);
    await expect(page.locator('.board')).toBeInViewport({ ratio: 1 });
    expect((await page.locator('.board').boundingBox())?.width).toBe(viewport.width);

    // الحشوة السفلية هي الأكبر من 20 و34، لا مجموعهما
    const buttons = page.locator('.play-actions, .review-actions, .talk-actions');
    if ((await buttons.count()) > 0) {
      const box = await buttons.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(viewport.height - SAFE.bottom, 0);
    }
  });
  });
}

for (const screen of SCREENS.filter(({ name }) => name === '02-what-to-do')) {
  test.describe('خطوات «وش أسوي؟»', () => {
    test.use({ storageState: stateOf(screen) });
    test('حوالي 760 متاح: الأربع ظاهرة', async ({ page }) => {
      await openCase(page, screen);
      await page.addStyleTag({
        content: `:root { --safe-top: ${SAFE.top}px; --safe-bottom: ${SAFE.bottom}px; }`,
      });
      await expect(page.locator('.step:visible')).toHaveCount(4);
      await expect(page.locator('.step-count')).toBeHidden();
    });
  });
}

test('حوالي 760 متاح: الفراغات تصغر ولا يختفي شي', async ({ page }) => {
  const addInsets = () =>
    page.addStyleTag({
      content: `:root { --safe-top: ${SAFE.top}px; --safe-bottom: ${SAFE.bottom}px; }`,
    });
  await openScreen(page, '/play/training');
  await addInsets();
  await expect(page.locator('.recent-moves')).toBeVisible();

  await openScreen(page, '/dev/review', DEV_SITE);
  await addInsets();
  await expect(page.locator('.moment:visible')).toHaveCount(5);
  await expect(page.locator('.review-count')).toBeHidden();
});
