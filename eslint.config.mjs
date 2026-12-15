import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Layer boundaries — see docs/PLAN.md "Codebase Architecture & Rules". */
const restrict = (patterns) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: patterns.map((g) =>
        g.regex ? { regex: g.regex, message: g.message } : { group: [g.from], message: g.message },
      ),
    },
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
/** Shared packages stay framework-independent (ADR-005): no NestJS, Fastify or reflect-metadata. */
const FRAMEWORK_MESSAGE =
  'packages/** must stay framework-independent: no NestJS or Fastify (ADR-005).';
const FRAMEWORK = [
  { regex: '^@nestjs/', message: FRAMEWORK_MESSAGE },
  { regex: '^@fastify/', message: FRAMEWORK_MESSAGE },
  { regex: '^fastify($|/)', message: FRAMEWORK_MESSAGE },
  { regex: '^reflect-metadata$', message: FRAMEWORK_MESSAGE },
];

/** Marketing imports: an allow-list for @go-ship/*, plus the global SDK/SQLite bans. */
const MARKETING_BASE = [
  {
    regex: '^@go-ship/(?!schemas$)',
    message: 'The marketing site may import only @go-ship/schemas (and, from M5, @go-ship/services/waitlist).',
  },
  { group: ['**/apps/web/**', '**/web/src/**'], message: 'The marketing site never imports the product app.' },
  { group: [LAYERS.sdk.from], message: LAYERS.sdk.message },
  { group: [LAYERS.sqlite.from], message: LAYERS.sqlite.message },
];
/** Extra bans for code that can end up in the browser bundle. */
const MARKETING_CLIENT_SAFE = [
  { group: ['@/server', '@/server/**', 'server-only'], message: 'Only route handlers may use server code.' },
];
const marketingRestrict = (extra) => ({
  'no-restricted-imports': ['error', { patterns: [...MARKETING_BASE, ...extra] }],
});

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
  // Every package; the per-package blocks below replace this rule, so each repeats FRAMEWORK.
  { files: ['packages/**'], rules: restrict([LAYERS.sdk, LAYERS.sqlite, ...FRAMEWORK]) },
  { files: ['packages/schemas/src/**'], rules: restrict([...Object.values(LAYERS), ...FRAMEWORK]) },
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
      ...FRAMEWORK,
    ]),
  },
  // @go-ship/core/waitlist is self-contained (ADR-004, marketing plan §6.3): only @go-ship/schemas
  // and its own files. No other core module, no compiler or product code, no Node APIs.
  {
    files: ['packages/core/src/waitlist/**'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^\\.\\./', message: 'core/waitlist may not reach into the rest of core.' },
            { regex: '^@go-ship/(?!schemas$)', message: 'core/waitlist may import only @go-ship/schemas.' },
            { group: [LAYERS.sdk.from], message: LAYERS.sdk.message },
            { group: ['node:*'], message: 'core is pure — no Node I/O.' },
            ...FRAMEWORK,
          ],
        },
      ],
    },
  },
  {
    files: ['packages/ai/src/**'],
    rules: restrict([
      LAYERS.services,
      LAYERS.db,
      LAYERS.core,
      LAYERS.content,
      LAYERS.sqlite,
      ...FRAMEWORK,
    ]),
  },
  { files: ['packages/ai/src/anthropic-client.ts'], rules: { 'no-restricted-imports': 'off' } },
  {
    files: ['packages/db/src/**'],
    rules: restrict([
      LAYERS.services,
      LAYERS.ai,
      LAYERS.core,
      LAYERS.content,
      LAYERS.sdk,
      ...FRAMEWORK,
    ]),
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
      ...FRAMEWORK,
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
  // Public marketing site (ADR-004, docs/plans/marketing-app-architecture.md §6.3): no Go Ship
  // product code may reach it. Only @go-ship/schemas is allowed (M5 adds @go-ship/services/waitlist).
  {
    files: ['apps/marketing/src/**'],
    rules: marketingRestrict([]),
  },
  {
    files: [
      'apps/marketing/src/components/**',
      'apps/marketing/src/features/**',
      'apps/marketing/src/content/**',
      'apps/marketing/src/lib/**',
      // Every App Router UI file (page, layout, not-found, error…); route handlers are .ts.
      'apps/marketing/src/app/**/*.tsx',
    ],
    rules: marketingRestrict(MARKETING_CLIENT_SAFE),
  },
  // NestJS API (ADR-005, docs/plans/api-architecture.md §4): the public profile reaches no product
  // code. Until M5 adds the waitlist packages, @go-ship/schemas is the only workspace import.
  {
    files: ['apps/api/src/**'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@go-ship/(?!schemas$)',
              message:
                'apps/api may import only @go-ship/schemas (api plan §4.1; M5 adds waitlist packages).',
            },
            { group: [LAYERS.sdk.from], message: 'The API never calls the AI SDK directly.' },
            {
              group: [LAYERS.sqlite.from],
              message: 'The API never touches the product SQLite database.',
            },
            {
              group: ['**/apps/web/**', '**/web/src/**', '**/marketing/src/**', '**/mcp-server/src/**'],
              message: 'The API never imports another app.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', 'apps/mcp-server/test/**', 'tests/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', 'max-lines': 'off' },
  },
);
