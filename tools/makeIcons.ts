/**
 * يرسم الأيقونات في public/icons: حرف «ش» على لون الخلفية.
 * التشغيل: npm run icons (يحتاج Chromium من Playwright)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { tokenColor } from './appManifest.ts';

const root = new URL('../', import.meta.url);
const font = readFileSync(
  new URL(
    'node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2',
    root,
  ),
).toString('base64');

const page = (size: number) => `
  <style>
    @font-face { font-family: Icon; src: url(data:font/woff2;base64,${font}); }
    body {
      margin: 0; width: ${size}px; height: ${size}px;
      display: grid; place-items: center;
      background: ${tokenColor('bg')}; color: ${tokenColor('accent')};
      font: 700 ${size * 0.56}px/1 Icon;
    }
    /* الحرف ينزل تحت السطر، فنرفعه ليصير في وسط المربع بصريًا */
    span { transform: translateY(-13.5%); }
  </style>
  <span>ش</span>`;

const browser = await chromium.launch();
for (const [name, size] of [
  ['icon-192', 192],
  ['icon-512', 512],
  ['apple-touch-icon', 180],
] as const) {
  const tab = await browser.newPage({ viewport: { width: size, height: size } });
  await tab.setContent(page(size));
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: fileURLToPath(new URL(`public/icons/${name}.png`, root)) });
  await tab.close();
}
await browser.close();
