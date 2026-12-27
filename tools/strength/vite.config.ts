import { defineConfig } from 'vite';

/** يجمع أداة القياس لـ Node خارج dist، فلا يدخل شيء منها الموقع. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'tools/strength/main.ts',
    outDir: 'node_modules/.strength',
    target: 'node22',
    emptyOutDir: true,
  },
});
