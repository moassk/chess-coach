import { defineConfig } from 'vitest/config';

/** اختبارات Maia الطويلة. تعمل مع npm run check:maia، لا مع npm run check. */
export default defineConfig({
  test: { include: ['tests/maia/**/*.test.ts'], testTimeout: 30_000 },
});
