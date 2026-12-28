import { expect, test } from './fixtures';
import { openScreen } from './inspect';
import { openCase, SCREENS, stateOf } from './screens';
import { DEV_SITE } from './urls';

/** على الجوال: الرقعة كاملة وأزرار الأسفل معًا بدون تمرير. */
for (const screen of SCREENS.filter(({ fits }) => fits)) {
  const { name } = screen;
  test.describe(name, () => {
    test.use({ storageState: stateOf(screen) });
    test('بدون تمرير، والرقعة بعرض الشاشة', async ({ page, viewport }) => {
      if (!viewport) throw new Error('بدون مقاس');
      await openCase(page, screen);
      const overflow = await page.locator('.fit').evaluate((fit) => ({
        fit: fit.scrollHeight - fit.clientHeight,
        page: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(overflow).toEqual({ fit: 0, page: 0 });
      await expect(page.locator('.board')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.page-end')).toBeInViewport({ ratio: 1 });
      expect((await page.locator('.board').boundingBox())?.width).toBe(viewport.width);
    });
  });
}

const THINK = SCREENS.filter(({ name }) => name === '02-what-to-do');
for (const screen of THINK) {
  test.describe('خطوات «وش أسوي؟»', () => {
    test.use({ storageState: stateOf(screen) });
    test('القصير يعرض الحالية ومعها العدّاد، والطويل يعرض الأربع', async ({ page, viewport }) => {
      const short = viewport?.height === 664;
      await openCase(page, screen);
      await expect(page.locator('.step:visible')).toHaveCount(short ? 1 : 4);
      await expect(page.getByText('3 من 4')).toBeVisible({ visible: short });
    });
  });
}

test('المقاس القصير يخفي الثانوي ويعرض العدّاد، والطويل ما يخفي شي', async ({
  page,
  viewport,
}) => {
  const short = viewport?.height === 664;

  await openScreen(page, '/play/training');
  await expect(page.locator('.recent-moves')).toBeVisible({ visible: !short });

  await openScreen(page, '/dev/review', DEV_SITE);
  await expect(page.locator('.moments')).toBeVisible({ visible: !short });
  await expect(page.getByText('3 من 5')).toBeVisible({ visible: short });
});

test('«السابق» و«التالي» يمشون بين اللحظات في كل مقاس', async ({ page, viewport }) => {
  const short = viewport?.height === 664;
  await openScreen(page, '/dev/review', DEV_SITE);
  const board = page.locator('.board');
  const before = await board.boundingBox();

  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page).toHaveURL(/move=21/);
  if (short) await expect(page.getByText('4 من 5')).toBeVisible();
  // الرقعة ما تتحرك من مكانها حتى لو اللحظة بدون شرح
  expect(await board.boundingBox()).toEqual(before);

  await page.getByRole('button', { name: 'السابق' }).click();
  await page.getByRole('button', { name: 'السابق' }).click();
  await expect(page).toHaveURL(/move=15/);
  if (short) await expect(page.getByText('2 من 5')).toBeVisible();
});
