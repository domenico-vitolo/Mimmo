import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const shared = fileURLToPath(new URL('./shared/src', import.meta.url));

// Unit tests for all workspaces. Emulator tests: functions/vitest.emulator.config.ts.
export default defineConfig({
  resolve: { alias: { '@mimmo/shared': shared } },
  test: {
    projects: [
      {
        resolve: { alias: { '@mimmo/shared': shared } },
        test: { name: 'shared', include: ['shared/src/**/*.test.ts'], environment: 'node' },
      },
      {
        resolve: { alias: { '@mimmo/shared': shared } },
        test: { name: 'functions', include: ['functions/src/**/*.test.ts'], environment: 'node' },
      },
      {
        resolve: { alias: { '@mimmo/shared': shared } },
        define: { __OWNER_UID__: JSON.stringify('test-owner') },
        test: {
          name: 'web',
          include: ['web/src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
        },
      },
    ],
  },
});
