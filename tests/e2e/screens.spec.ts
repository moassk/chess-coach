import { expect, test } from '@playwright/test';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';
import { SCREENS } from './screens';

for (const { name, path, disabled } of SCREENS) {
  test(`${name} سليمة`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await openScreen(page, path);
    await page.screenshot({
      path: `screenshots/${info.project.name}/${name}.png`,
      fullPage: true,
    });

    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    expect(await page.locator('button:disabled:visible').allTextContents()).toEqual(disabled);
    await expect(page.getByText('قريبًا')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('الخط العربي محلي ومحمّل بأوزانه الأربعة', async ({ page }) => {
  await openScreen(page, '/play/training');
  const loaded = await page.evaluate(async () => {
    const weights = [400, 500, 600, 700];
    const faces = await Promise.all(
      weights.map((weight) => document.fonts.load(`${weight} 16px "IBM Plex Sans Arabic"`, 'مدرب')),
    );
    return faces.map((list) => list.length > 0 && list.every((face) => face.status === 'loaded'));
  });
  expect(loaded).toEqual([true, true, true, true]);
});
