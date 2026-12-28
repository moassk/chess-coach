import { expect } from '@playwright/test';
import { openScreen, watchErrors } from '../e2e/inspect';
import { test } from './persistent';

/** المحركان الحقيقيان من نسخة البناء، بنفس الصفحة المنشورة. */
test('صفحة القياس تشتغل بالمحركين الحقيقيين، وأرقامها معقولة', async ({ openBrowser }, info) => {
  const page = await openBrowser();
  const errors = watchErrors(page);
  await openScreen(page, '/speed');
  await page.getByRole('button', { name: 'ابدأ القياس' }).click();
  await expect(page.getByText('انتهى القياس. صوّر الشاشة.')).toBeVisible({ timeout: 50_000 });
  const values = await page.locator('.speed dd').allTextContents();
  const [half, most, slowest] = values.map((value) => Number.parseInt(value, 10));
  expect(half).toBeGreaterThan(0);
  expect(most).toBeGreaterThanOrEqual(half as number);
  expect(slowest).toBeGreaterThanOrEqual(most as number);
  await page.screenshot({ path: `screenshots/real-speed-${info.project.name}.png` });
  expect(errors).toEqual([]);
  console.log(info.project.name, values.join(' | '));
});
