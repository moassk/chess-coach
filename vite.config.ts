import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { appManifest } from './tools/appManifest';

export default defineConfig({
  plugins: [react(), appManifest()],
  test: { include: ['tests/unit/**/*.test.ts'] },
});
