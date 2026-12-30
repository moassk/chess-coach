import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { BASE_PATH, staticSite } from './tools/staticSite.ts';

export default defineConfig({
  base: BASE_PATH,
  plugins: [react(), staticSite()],
  // رخص المكتبات والخط الموجودة في الموقع
  build: { license: { fileName: 'legal/LIBRARIES.md' } },
  // خادم الاختبارات له كاش مستقل، عشان يشتغل و«npm run dev» مفتوح
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  // تُستخدم داخل الـ Worker، فيكتشفها Vite متأخرًا ويعيد تحميل الصفحة في أول تشغيل للتطوير
  optimizeDeps: { include: ['chess.js', 'onnxruntime-web/wasm'] },
  // جهاز النشر أبطأ مرتين أو أكثر، وكثير منها بالمحرك الحقيقي
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
