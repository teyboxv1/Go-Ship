import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/mcp-server/test/**/*.test.ts',
      'tests/**/*.test.ts',
      'scripts/ci-local/*.test.ts',
    ],
    // Runtime templates for generated apps: they run inside each generated app, not here.
    exclude: ['**/node_modules/**', 'packages/content/src/backend/runtime/**'],
    environment: 'node',
  },
});
