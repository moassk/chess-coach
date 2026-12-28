import { analysesOf } from '../games';
import { expect, savedState, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';
import { SCREENS, siteOf } from './screens';

for (const screen of SCREENS) {
  const { name, path, disabled, firstVisit, games } = screen;
  test.describe(name, () => {
    test.use({ storageState: savedState(firstVisit ? null : { welcomed: true }, games, analysesOf(games)) });
    test('سليمة', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openScreen(page, path, siteOf(screen));
    await page.screenshot({
      path: `screenshots/${info.project.name}/${name}.png`,
      fullPage: true,
    });

    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    // الزر من سطرين: اسمه هو العنوان
    const names = await page
      .locator('button:disabled:visible')
      .evaluateAll((buttons) =>
        buttons.map(
          (button) => (button.querySelector('.choice-title') ?? button).textContent ?? '',
        ),
      );
    expect(names).toEqual(disabled);
    // القياس بين Maia وMaia لا يثبت أن الرقم تقييم Lichess
    await expect(page.getByText(/lichess/i)).toHaveCount(0);
    await expect(page.getByText('قريبًا')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  });
}

test('الخط العربي محلي ومحمّل بأوزانه الأربعة', async ({ page }) => {
  await openScreen(page, '/play/free');
  const loaded = await page.evaluate(async () => {
    const weights = [400, 500, 600, 700];
    const faces = await Promise.all(
      weights.map((weight) => document.fonts.load(`${weight} 16px "IBM Plex Sans Arabic"`, 'مدرب')),
    );
    return faces.map((list) => list.length > 0 && list.every((face) => face.status === 'loaded'));
  });
  expect(loaded).toEqual([true, true, true, true]);
});

test('وعد التحليل في اللعب الحر وأول دخول والرئيسية', async ({ page }) => {
  await openScreen(page, '/');
  await expect(page.getByText('المدرب ساكت، والتحليل بعد المباراة')).toBeVisible();
  await openScreen(page, '/play/free');
  await expect(
    page.getByText('المدرب ساكت ونقاطك ما تتغير. التحليل يجيك بعد المباراة.'),
  ).toBeVisible();
});

test.describe('أول دخول', () => {
  test.use({ storageState: savedState(null) });
  test('يعد بالتحليل', async ({ page }) => {
    await openScreen(page, '/');
    await expect(page.getByText('بدون اختبار، وبعدها تحليل كامل')).toBeVisible();
  });
});

/** إلى أن تُبنى: المزامنة خطوة 5، والمهارات والهدف 7 و8. */
test('الشاشات ما توعد بشي لم يُبنَ', async ({ page }) => {
  for (const path of ['/', '/play/free', '/settings']) {
    await openScreen(page, path);
    await expect(page.getByText(/المزامنة|هدفك|رؤية التهديد/)).toHaveCount(0);
  }
  await openScreen(page, '/');
  await expect(page.getByText('باقي 10 مباريات مصنفة ويثبت رقمك')).toBeVisible();
});
