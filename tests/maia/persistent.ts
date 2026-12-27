import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, type BrowserContext, type Page } from '@playwright/test';

/**
 * openBrowser يفتح متصفحًا بملف دائم على القرص، ويغلق اللي قبله بالكامل.
 * سياق الاختبارات العادي مؤقت مثل التصفح الخاص، وWebKit يرمي فيه الملفات المحفوظة.
 */
export const test = base.extend<{ openBrowser: () => Promise<Page> }>({
  openBrowser: async (
    { playwright, browserName, viewport, isMobile, hasTouch, deviceScaleFactor },
    use,
  ) => {
    // خارج test-results: أسماء مجلداته عربية، وWebKit ما يقبلها
    const profile = mkdtempSync(join(tmpdir(), 'chess-coach-'));
    let context: BrowserContext | undefined;
    await use(async () => {
      // قد يكون مقتولًا في الاختبار
      await context?.close().catch(() => undefined);
      context = await playwright[browserName].launchPersistentContext(profile, {
        viewport,
        isMobile,
        hasTouch,
        ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
      });
      return context.newPage();
    });
    await context?.close().catch(() => undefined);
    rmSync(profile, { recursive: true, force: true });
  },
});
