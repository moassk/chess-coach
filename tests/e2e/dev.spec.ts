import { expect, test } from '@playwright/test';
import { DEV_SERVER } from '../../playwright.config';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

test('/dev في وضع التطوير: كل رابط يفتح شاشته', async ({ page }) => {
  const errors = watchErrors(page);
  await openScreen(page, `${DEV_SERVER}/dev`);
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);

  const paths = await page
    .locator('.dev a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  expect(paths).toEqual(expect.arrayContaining(['/result', '/welcome', '/review', '/test']));
  for (const path of paths) {
    await page.locator(`.dev a[href="${path}"]`).click();
    await expect(page).toHaveURL(`${DEV_SERVER}${path}`);
    await expect(page.locator('main:not(.dev)')).toBeVisible();
    await page.goBack();
  }
  expect(errors).toEqual([]);
});

test('/dev ما لها وجود في نسخة البناء', async ({ page }) => {
  await openScreen(page, '/dev');
  await expect(page.locator('.dev')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
});

test('الأيقونة وmanifest: المستقل يفتح الرئيسية، وفي التطوير يفتح /dev', async ({ request }) => {
  for (const [server, start] of [
    ['', '/'],
    [DEV_SERVER, '/dev'],
  ]) {
    const response = await request.get(`${server}/manifest.webmanifest`);
    const manifest = await response.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe(start);
    for (const { src } of manifest.icons) {
      expect((await request.get(`${server}${src}`)).headers()['content-type']).toBe('image/png');
    }
  }
  const icon = await request.get('/icons/apple-touch-icon.png');
  expect(icon.headers()['content-type']).toBe('image/png');
});
