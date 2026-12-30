import { defineConfig } from 'vite';

/** يجمع أداة القياس لـ Node خارج dist، فلا يدخل شيء منها الموقع. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: true,
    rollupOptions: {
      input: [
        'tools/strength/main.ts',
        'tools/strength/curve.ts',
        'tools/placement/makeBank.ts',
        'tools/placement/measureLevel.ts',
        'tools/placement/measureSkills.ts',
        'tools/drills/analyzeGames.ts',
        'tools/drills/measure.ts',
      ],
    },
    outDir: 'node_modules/.strength',
    target: 'node22',
    emptyOutDir: true,
  },
});
