import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/mcp-server/test/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    environment: 'node',
  },
});
