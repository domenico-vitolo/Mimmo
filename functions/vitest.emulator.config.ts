import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Run through `npm run test:emulators` (starts the emulators first).
export default defineConfig({
  resolve: {
    alias: { '@mimmo/shared': fileURLToPath(new URL('../shared/src', import.meta.url)) },
  },
  test: {
    include: ['functions/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
