import { defineConfig } from '@playwright/test';
import { DEV_SITE, SITE } from './tests/e2e/urls.ts';

const iphone = (width: number, height: number) =>
  ({
    browserName: 'webkit',
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  }) as const;

const desktop = (width: number, height: number) =>
  ({ browserName: 'chromium', viewport: { width, height } }) as const;

const EVERYWHERE = [
  'screens.spec.ts',
  'board.spec.ts',
  'navigation.spec.ts',
  'direct-links.spec.ts',
  'play.spec.ts',
  'saving.spec.ts',
  'result.spec.ts',
  'backup.spec.ts',
  'analysis.spec.ts',
  'review.spec.ts',
  'speed.spec.ts',
  'coach-words.spec.ts',
  'training.spec.ts',
  'games.spec.ts',
  'rated.spec.ts',
  'placement.spec.ts',
  'skills.spec.ts',
  'table.spec.ts',
  'times.spec.ts',
  'trial.spec.ts',
  'instead.spec.ts',
  'unfinished.spec.ts',
  'drills.spec.ts',
  'drills-home.spec.ts',
  'backlog.spec.ts',
  'drill-answers.spec.ts',
  'facts.spec.ts',
  'upgrade.spec.ts',
  'slots.spec.ts',
  'voided.spec.ts',
  // كل جلسة تضيف اختباراتها هنا بلا تعديل هذا الملف
  'puzzles/*.spec.ts',
  'coach/*.spec.ts',
];

/** تدفقات لا يغيّرها المقاس: مقاس لكل متصفح يكفي */
const FLOWS = ['reopen.spec.ts', 'pending-end.spec.ts'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  workers: '75%',
  reporter: [['list']],
  use: { locale: 'ar' },
  webServer: [
    {
      command: 'npm run build && npm run preview',
      url: `${SITE}/`,
    },
    {
      command: 'npx vite --port 4174 --strictPort --bypass-lock',
      env: { VITE_CACHE_DIR: 'node_modules/.vite-e2e' },
      url: `${DEV_SITE}/`,
    },
  ],
  projects: [
    {
      name: 'iphone-844',
      testMatch: [...EVERYWHERE, 'fit.spec.ts', 'dev.spec.ts'],
      use: iphone(390, 844),
    },
    { name: 'iphone-664', testMatch: [...EVERYWHERE, ...FLOWS, 'fit.spec.ts'], use: iphone(390, 664) },
    // من الشاشة الرئيسية: حواف WebKit هنا صفر، فالاختبار يحط 59 فوق و34 تحت بنفسه
    { name: 'iphone-standalone', testMatch: ['standalone.spec.ts'], use: iphone(393, 852) },
    { name: 'desktop-1280', testMatch: [...EVERYWHERE, ...FLOWS, 'dev.spec.ts'], use: desktop(1280, 800) },
    { name: 'desktop-1920', testMatch: EVERYWHERE, use: desktop(1920, 1080) },
    // المقاسات داخل الملف: نوافذ الكمبيوتر المعتادة، ومنها القصيرة
    {
      name: 'desktop-windows',
      testMatch: ['long-game.spec.ts', 'desktop-size.spec.ts'],
      use: desktop(1366, 650),
    },
  ],
});
