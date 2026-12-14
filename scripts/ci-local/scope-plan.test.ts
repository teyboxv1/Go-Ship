// What each kind of change verifies (docs/local-testing.md, "Scoped verification"). These are the
// demonstrations the scoped policy rests on: if one fails, a change could be merged under-tested.
import { describe, expect, it } from 'vitest';
import { changeOf, cmds, ids, planOf, withApi } from './scope-fixture.test-helper';

const COMPILER =
  /packages\/core\/src\/backend|packages\/content|backend-samples|vitest run(?! --project)/;

describe('scoped verification plans', () => {
  it('a marketing-only change runs the marketing checks and no compiler, DB or full CI suite', () => {
    const p = planOf(
      changeOf([
        'apps/marketing/src/components/landing/hero.tsx',
        'apps/marketing/src/content/en.ts',
      ]),
    );
    expect(p.full).toBe(false);
    expect(ids(p)).toEqual([
      'prettier',
      'lint',
      'typecheck',
      'vitest:marketing',
      'vitest:repo',
      'build:apps/marketing',
      'bundle:marketing',
      'browser:marketing',
    ]);
    expect(cmds(p)).toContain('pnpm --filter @go-ship/marketing build');
    expect(cmds(p)).toContain('node scripts/check-marketing-bundle.mjs');
    expect(cmds(p)).toContain("vitest run --project repo 'tests/check-marketing-bundle.test.ts'");
    expect(cmds(p)).not.toMatch(COMPILER);
    expect(p.checks.some((c) => c.pg)).toBe(false);
    expect(p.excluded.map((x) => x.label).join('\n')).toMatch(
      /CI job postgres[\s\S]*typescript[\s\S]*laravel/,
    );
  });

  it('a marketing change that touches no UI file needs no browser check', () => {
    const p = planOf(changeOf(['apps/marketing/src/content/en.ts']));
    expect(ids(p)).not.toContain('browser:marketing');
  });

  it('a docs-only change runs no app test, typecheck or build', () => {
    const p = planOf(
      changeOf(['docs/local-testing.md', 'README.md', 'docs/adr/005-nestjs-api.md']),
    );
    expect(p.full).toBe(false);
    expect(ids(p)).toEqual(['prettier']);
  });

  it('an isolated NestJS change runs the API verification: tests, typecheck, lint, build, smoke, boundaries', () => {
    const p = planOf(changeOf(['apps/api/src/modules/health/health.controller.ts']), {
      graph: withApi(),
      present: ['scripts/check-api-bundle.mjs'],
    });
    expect(p.full).toBe(false);
    expect(ids(p)).toEqual([
      'prettier',
      'lint',
      'typecheck',
      'vitest:api',
      'build:apps/api',
      'smoke:apps/api',
      'bundle:api',
    ]);
    expect(cmds(p)).toContain('pnpm --filter @go-ship/api smoke');
    expect(cmds(p)).not.toMatch(COMPILER);
    expect(p.checks.every((c) => !c.blocked)).toBe(true);
  });

  it('an API change whose verification tools are missing is BLOCKED, never skipped', () => {
    const p = planOf(changeOf(['apps/api/src/main.ts']), {
      graph: withApi(['typecheck', 'build']),
    });
    const blocked = p.checks.filter((c) => c.blocked).map((c) => c.id);
    expect(blocked).toEqual(['smoke:apps/api', 'bundle:api']);
  });

  it('a waitlist DB security change runs the PostgreSQL 16 migration, privilege and security tests', () => {
    const p = planOf(changeOf(['packages/db/src/waitlist/migrations/0002_functions_roles.sql']), {
      present: ['packages/db/src/waitlist/roles.db.test.ts'],
    });
    expect(p.full).toBe(false);
    const pg = p.checks.find((c) => c.pg);
    expect(pg?.cmd).toContain("'packages/db/src/waitlist'");
    expect(p.checks.find((c) => c.id === 'typecheck')?.label).toMatch(
      /@go-ship\/db.*@go-ship\/services/,
    );
  });

  it('a compiler security change requires the full CI (pgTAP security suites and mutation checks)', () => {
    for (const path of [
      'packages/core/src/backend/security/known-gaps.ts',
      'scripts/security-evidence.ts',
      'packages/core/src/backend/compile/rls.ts',
    ]) {
      const p = planOf(changeOf([path]));
      expect(p.full, path).toBe(true);
      expect(p.fullWhy.join(' ')).toContain(path);
    }
  });

  it('a shared package change verifies its consumers through the dependency graph', () => {
    const p = planOf(changeOf(['packages/ai/src/prompts.ts']));
    expect(p.full).toBe(false);
    const tc = p.checks.find((c) => c.id === 'typecheck')!.label;
    for (const name of ['@go-ship/ai', '@go-ship/services', '@go-ship/mcp-server', '@go-ship/web'])
      expect(tc).toContain(name);
    expect(cmds(p)).toMatch(
      /'apps\/mcp-server\/test'.*'packages\/ai\/src'.*'packages\/services\/src'/,
    );
    expect(ids(p)).toContain('build:apps/web');
    expect(cmds(p)).not.toMatch(COMPILER);
  });

  it('a waitlist-only barrel export typechecks every consumer of the package', () => {
    const diff = "@@ -40,0 +41 @@\n+export * from './waitlist.schema';\n";
    const p = planOf(
      changeOf(['packages/schemas/src/index.ts', 'packages/schemas/src/waitlist.schema.ts'], {
        barrels: { 'packages/schemas/src/index.ts': diff },
      }),
    );
    expect(p.full).toBe(false);
    expect(p.checks.find((c) => c.id === 'typecheck')!.label.split(', ').length).toBe(10);
    expect(cmds(p)).toContain("'packages/core/src/waitlist'");
  });

  it('any other barrel or schema change is the engine: full CI', () => {
    const diff = "@@ -40,0 +41 @@\n+export * from './billing.schema';\n";
    const barrel = changeOf(['packages/schemas/src/index.ts'], {
      barrels: { 'packages/schemas/src/index.ts': diff },
    });
    expect(planOf(barrel).full).toBe(true);
    expect(planOf(changeOf(['packages/schemas/src/blueprint.schema.ts'])).full).toBe(true);
  });

  it('unknown and high-risk paths fall back to the full CI', () => {
    for (const path of [
      'infra/terraform/main.tf',
      '.prettierrc',
      'package.json',
      'vitest.config.ts',
      '.github/workflows/ci.yml',
      'scripts/ci-local/run-job.ts',
      'docker/test-postgres/compose.yml',
    ]) {
      const p = planOf(changeOf([path]));
      expect(p.full, path).toBe(true);
      expect(p.checks, path).toEqual([]);
    }
  });

  it('a mixed change takes the union, and one full-CI path makes the whole change full', () => {
    const mixed = planOf(
      changeOf(['docs/x.md', 'apps/marketing/src/a.ts', 'apps/mcp-server/src/b.ts']),
    );
    expect(mixed.full).toBe(false);
    expect(cmds(mixed)).toContain("'apps/mcp-server/test'");
    expect(cmds(mixed)).toContain('--project marketing');
    expect(planOf(changeOf(['apps/marketing/src/a.ts', 'unknown/file'])).full).toBe(true);
  });
});
