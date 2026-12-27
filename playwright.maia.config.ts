import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/** Maia الحقيقي داخل المتصفح. يعمل مع npm run check:maia، لا مع npm run check. */
export default defineConfig({
  ...base,
  testDir: 'tests/maia',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  workers: 2,
  projects: [
    {
      name: 'webkit',
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 664 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: 'chromium', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  ],
});
