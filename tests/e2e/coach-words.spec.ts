import { allSpeeches } from '../coach/speeches';
import { expect, test } from './fixtures';
import { openScreen } from './inspect';
import { DEV_SITE } from './urls';

/** إلى أن تُبنى شاشة التدريب (الجزء 5) نقيس الجمل في مكانها على الشاشة التجريبية. */
test('كل جمل أبو صالح سطران أو أقل، بلا قص', async ({ page }) => {
  await openScreen(page, '/play/training', DEV_SITE);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const texts = allSpeeches().map(({ text }) => text);
  expect(texts.length).toBeGreaterThan(300);
  const bad = await page.locator('.speech p').evaluate((p, all) => {
    const problems: string[] = [];
    for (const text of all) {
      p.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(p);
      const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
      const lines = new Set(tops).size;
      if (lines > 2) problems.push(`${lines} أسطر: ${text}`);
      if (p.scrollWidth > p.clientWidth || p.scrollHeight > p.clientHeight) problems.push(`قص: ${text}`);
    }
    return problems;
  }, texts);
  expect(bad).toEqual([]);
});
