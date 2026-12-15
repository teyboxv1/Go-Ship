import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Runtime templates for generated apps: they run inside each generated app, not here.
    exclude: ['**/node_modules/**', 'packages/content/src/backend/runtime/**'],
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'repo',
          include: [
            'packages/*/src/**/*.test.ts',
            'apps/mcp-server/test/**/*.test.ts',
            'tests/**/*.test.ts',
            'scripts/ci-local/*.test.ts',
          ],
        },
      },
      {
        // The marketing app has its own "@/" alias (apps/marketing/src), so it gets its own project.
        extends: true,
        resolve: {
          alias: { '@': fileURLToPath(new URL('./apps/marketing/src', import.meta.url)) },
        },
        test: { name: 'marketing', include: ['apps/marketing/src/**/*.test.{ts,tsx}'] },
      },
      {
        // The NestJS API (ADR-005). Its tsconfig enables legacy decorators without metadata.
        extends: true,
        test: { name: 'api', include: ['apps/api/src/**/*.test.ts'] },
      },
    ],
  },
});
