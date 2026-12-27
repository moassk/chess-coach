import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { appManifest } from './tools/appManifest.ts';

export default defineConfig({
  plugins: [react(), appManifest()],
  // خادم الاختبارات له كاش مستقل، عشان يشتغل و«npm run dev» مفتوح
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  test: { include: ['tests/unit/**/*.test.ts'] },
});
