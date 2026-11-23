import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Layer boundaries — see docs/PLAN.md "Codebase Architecture & Rules". */
const restrict = (patterns) => ({
  'no-restricted-imports': [
    'error',
    { patterns: patterns.map((group) => ({ group: [group.from], message: group.message })) },
  ],
});
const LAYERS = {
  services: { from: '@go-ship/services', message: 'This layer may not depend on services.' },
  db: { from: '@go-ship/db', message: 'Only packages/services may use the database.' },
  ai: { from: '@go-ship/ai', message: 'Only packages/services may call the AI layer.' },
  core: { from: '@go-ship/core', message: 'This layer may not depend on core.' },
  content: { from: '@go-ship/content', message: 'Only services load content.' },
  sdk: { from: '@anthropic-ai/sdk', message: 'Only packages/ai may use the Anthropic SDK.' },
  sqlite: { from: 'node:sqlite', message: 'Only packages/db may touch SQLite.' },
};

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', '**/next-env.d.ts', '.tmp-ts/**', '.tmp-laravel/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'max-lines': ['warn', { max: 200, skipBlankLines: true, skipComments: true }],
      ...restrict([LAYERS.sdk, LAYERS.sqlite]),
    },
  },
  { files: ['packages/schemas/src/**'], rules: restrict(Object.values(LAYERS)) },
  {
    files: ['packages/core/src/**'],
    ignores: ['**/*.test.ts'],
    rules: restrict([
      LAYERS.services,
      LAYERS.db,
      LAYERS.ai,
      LAYERS.content,
      LAYERS.sdk,
      LAYERS.sqlite,
      { from: 'node:*', message: 'core is pure — no Node I/O.' },
    ]),
  },
  {
    files: ['packages/ai/src/**'],
    rules: restrict([LAYERS.services, LAYERS.db, LAYERS.core, LAYERS.content, LAYERS.sqlite]),
  },
  { files: ['packages/ai/src/anthropic-client.ts'], rules: { 'no-restricted-imports': 'off' } },
  {
    files: ['packages/db/src/**'],
    rules: restrict([LAYERS.services, LAYERS.ai, LAYERS.core, LAYERS.content, LAYERS.sdk]),
  },
  { files: ['packages/db/src/connection.ts'], rules: { 'no-restricted-imports': 'off' } },
  {
    files: ['packages/content/src/**'],
    rules: restrict([
      LAYERS.services,
      LAYERS.db,
      LAYERS.ai,
      LAYERS.core,
      LAYERS.sdk,
      LAYERS.sqlite,
    ]),
  },
  {
    files: ['apps/mcp-server/src/**'],
    rules: restrict([LAYERS.db, LAYERS.ai, LAYERS.core, LAYERS.content, LAYERS.sdk, LAYERS.sqlite]),
  },
  {
    files: [
      'apps/web/src/features/**',
      'apps/web/src/components/**',
      'apps/web/src/app/**/page.tsx',
      'apps/web/src/app/**/layout.tsx',
    ],
    rules: restrict([
      { from: '@go-ship/services', message: 'UI must call the API client, never services.' },
      LAYERS.db,
      LAYERS.ai,
      LAYERS.core,
      LAYERS.content,
      LAYERS.sdk,
      LAYERS.sqlite,
    ]),
  },
  {
    files: ['apps/web/src/app/api/**', 'apps/web/src/server/**'],
    rules: restrict([LAYERS.db, LAYERS.ai, LAYERS.core, LAYERS.content, LAYERS.sdk, LAYERS.sqlite]),
  },
  {
    files: ['**/*.test.ts', 'apps/mcp-server/test/**', 'tests/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', 'max-lines': 'off' },
  },
);
