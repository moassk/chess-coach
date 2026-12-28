import { defineConfig } from 'vitest/config';

/** يعيد توليد بيانات الاختبارات من المحركات الحقيقية. لا يعمل مع أي فحص. */
export default defineConfig({ test: { include: ['tests/fixtures/**/*.test.ts'] } });
