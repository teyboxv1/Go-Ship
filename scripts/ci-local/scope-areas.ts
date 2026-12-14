// Which verification scope a changed path belongs to. Pure: one table, first match wins.
// Anything no rule matches is "unknown" and falls back to the full CI (scope-classify.ts), so a
// new folder can never be silently under-tested; give it a rule here when it appears.

export const SCOPES = [
  'docs',
  'marketing',
  'api',
  'waitlist-domain',
  'waitlist-db',
  'web',
  'services',
  'mcp',
  'lint-config',
  'compiler',
  'full',
] as const;
export type Scope = (typeof SCOPES)[number];

/** What a scope means, for the plan and the evidence. */
export const SCOPE_LABEL: Record<Scope, string> = {
  docs: 'documentation',
  marketing: 'marketing frontend (apps/marketing)',
  api: 'NestJS API (apps/api)',
  'waitlist-domain': 'waitlist domain (schemas, core and services waitlist)',
  'waitlist-db': 'waitlist database (packages/db/src/waitlist, PostgreSQL)',
  web: 'product frontend (apps/web)',
  services: 'product services (packages/services, db, ai, ingest)',
  mcp: 'MCP server (apps/mcp-server)',
  'lint-config': 'shared lint configuration (eslint.config.mjs)',
  compiler: 'compiler and backend generation (core, content, schemas, backend samples)',
  full: 'full repository',
};

/** Scopes whose verification is the full CI: the generated backends are proven only there. */
export const NEEDS_FULL: ReadonlySet<Scope> = new Set(['compiler', 'full']);

export interface Rule {
  scope: Scope;
  /** Why this path lands in the scope (copied into the evidence). */
  why: string;
  test: (path: string) => boolean;
}

const under =
  (...dirs: string[]) =>
  (p: string) =>
    dirs.some((d) => p.startsWith(d));
const exactly =
  (...files: string[]) =>
  (p: string) =>
    files.includes(p);
const rootMarkdown = (p: string) => !p.includes('/') && p.endsWith('.md');

/** Ordered: the first matching rule decides. Manifests and the lockfile are handled separately. */
export const RULES: Rule[] = [
  {
    scope: 'full',
    why: 'shared CI and test infrastructure (high risk)',
    test: (p) =>
      under('.github/', 'docker/', 'scripts/ci-local/', 'packages/config/')(p) ||
      exactly(
        'vitest.config.ts',
        'pnpm-workspace.yaml',
        '.gitattributes',
        '.npmrc',
        '.nvmrc',
        'tsconfig.json',
      )(p),
  },
  {
    scope: 'compiler',
    why: 'security evidence and the known-gap ledger (security-sensitive)',
    test: (p) =>
      under('packages/core/src/backend/security/')(p) || p === 'scripts/security-evidence.ts',
  },
  {
    scope: 'waitlist-db',
    why: 'waitlist PostgreSQL repository, migrations, roles and migrate script',
    test: under('packages/db/src/waitlist/', 'scripts/waitlist/'),
  },
  {
    scope: 'waitlist-domain',
    why: 'waitlist contracts and pure rules',
    test: (p) =>
      under('packages/core/src/waitlist/', 'packages/services/src/waitlist/')(p) ||
      /^packages\/schemas\/src\/waitlist[\w.-]*\.ts$/.test(p),
  },
  {
    scope: 'compiler',
    // core/src/backend imports core's prompt, shared, tech, export and grill-up code and the
    // content root, and core's index re-exports the backend: the engine is one unit.
    why: 'the generation engine (core, content, schemas) and the backend samples',
    test: under(
      'packages/core/',
      'packages/content/',
      'packages/schemas/',
      'scripts/backend-samples/',
      'scripts/runtime/',
      'scripts/contract-reader-pass.ts',
      'tests/fixtures/',
    ),
  },
  {
    scope: 'marketing',
    why: 'marketing site and its bundle check',
    test: (p) =>
      under('apps/marketing/')(p) ||
      exactly('scripts/check-marketing-bundle.mjs', 'tests/check-marketing-bundle.test.ts')(p),
  },
  {
    scope: 'api',
    why: 'NestJS API and its bundle check',
    test: (p) => under('apps/api/')(p) || /^scripts\/check-api-bundle\.m?[jt]s$/.test(p),
  },
  { scope: 'web', why: 'product web app', test: under('apps/web/') },
  { scope: 'mcp', why: 'MCP server', test: under('apps/mcp-server/') },
  {
    scope: 'services',
    why: 'product services and their packages',
    test: under('packages/services/', 'packages/db/', 'packages/ai/', 'packages/ingest/'),
  },
  {
    scope: 'lint-config',
    why: 'every package is linted with it',
    test: exactly('eslint.config.mjs'),
  },
  {
    scope: 'docs',
    why: 'documentation (no code reads it)',
    test: (p) =>
      under('docs/', '.claude/skills/', '.agents/')(p) || rootMarkdown(p) || p === '.gitignore',
  },
];

/** The rule for one path, or null when no rule knows it (the caller falls back to full). */
export const ruleFor = (path: string): Rule | null => RULES.find((r) => r.test(path)) ?? null;

/** Workspace packages and the scope that owns their manifest (package.json). */
export const PACKAGE_SCOPE: Record<string, Scope> = {
  'apps/marketing': 'marketing',
  'apps/api': 'api',
  'apps/web': 'web',
  'apps/mcp-server': 'mcp',
  'packages/services': 'services',
  'packages/db': 'services',
  'packages/ai': 'services',
  'packages/ingest': 'services',
  'packages/core': 'compiler',
  'packages/content': 'compiler',
  'packages/schemas': 'compiler',
};
