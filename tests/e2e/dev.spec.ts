import { expect, test } from '@playwright/test';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';
import { ROUTES } from '../../src/ui/routes';
import { DEV_SITE, SITE } from './urls';

test('/dev في وضع التطوير: كل رابط يفتح شاشته', async ({ page }) => {
  const errors = watchErrors(page);
  await openScreen(page, '/dev', DEV_SITE);
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);

  const paths = await page
    .locator('.dev a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  // كل شاشة لها رابط
  const origin = new URL(DEV_SITE).origin;
  expect(paths.map((path) => `${origin}${path}`)).toEqual(
    expect.arrayContaining(ROUTES.map((route) => `${DEV_SITE}${route}`)),
  );
  for (const path of paths) {
    await page.locator(`.dev a[href="${path}"]`).click();
    await expect(page).toHaveURL(`${origin}${path}`);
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

test('manifest والأيقونات والرخص على المسار الجديد', async ({ request }) => {
  const read = async (site: string) =>
    (await request.get(`${site}/manifest.webmanifest`)).json();
  const published = await read(SITE);
  expect(published.display).toBe('standalone');
  expect(published.scope).toBe('/chess-coach/');
  // مؤقت إلى ما قبل الجزء 5: بدون start_url تفتح الأيقونة الصفحة اللي انضافت منها
  expect(published.start_url).toBeUndefined();
  expect((await read(DEV_SITE)).start_url).toBe('/chess-coach/dev');

  const origin = new URL(SITE).origin;
  const icons = published.icons.map(({ src }: { src: string }) => `${origin}${src}`);
  for (const icon of [...icons, `${SITE}/icons/apple-touch-icon.png`]) {
    const response = await request.get(icon);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  }
  for (const [file, text] of [
    ['LICENSE.txt', 'GNU AFFERO GENERAL PUBLIC LICENSE'],
    ['NOTICE.md', 'Maia-3'],
    ['LIBRARIES.md', 'SIL OPEN FONT LICENSE'],
    ['chess.js-LICENSE.txt', 'Jeff Hlywa'],
    ['onnxruntime-LICENSE.txt', 'Microsoft Corporation'],
    ['onnxruntime-ThirdPartyNotices.txt', 'THIRD PARTY'],
  ]) {
    const response = await request.get(`${SITE}/legal/${file}`);
    expect(await response.text()).toContain(text);
  }
});

for (const [name, site] of [
  ['المنشور', SITE],
  ['التطوير', DEV_SITE],
]) {
  test(`روابط manifest والأيقونات في صفحة ${name} تفتح ملفاتها`, async ({ page, request }) => {
    await openScreen(page, '/', site);
    const links = await page
      .locator('link[rel="manifest"], link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((all) => all.map((link) => (link as HTMLLinkElement).href));
    const types = await Promise.all(
      links.map(async (link) => (await request.get(link)).headers()['content-type']),
    );
    expect(types.sort()).toEqual(['application/manifest+json', 'image/png', 'image/png']);
  });
}
