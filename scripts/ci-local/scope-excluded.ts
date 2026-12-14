// The checks a scoped run leaves out, each with the reason, so the evidence says what was NOT
// verified. Every CI job of ci.yml is listed: a scoped run never stands in for any of them.
import type { Scope } from './scope-areas';
import type { Excluded, Needs } from './scope-plan';

const NO_ENGINE =
  'no compiler, backend-security or shared-infrastructure path changed (the generated backends are unaffected)';

export function excludedChecks(n: Needs, scopes: Set<Scope>, packages: number): Excluded[] {
  const out: Excluded[] = [
    {
      label: 'CI job check: pnpm test (every repo unit test and PGlite DB test)',
      why: n.tests.size
        ? 'only the test paths the change reaches are run (listed in the checks)'
        : 'no test path is reached by the change',
    },
    {
      label:
        'CI job postgres: sample migrations + pgTAP, Supabase security evidence, C0 DB tests on PostgreSQL 16',
      why: NO_ENGINE,
    },
    {
      label: 'CI job typescript: generated TypeScript backends, security evidence, mutation checks',
      why: NO_ENGINE,
    },
    {
      label: 'CI job laravel: generated Laravel backends, Pest, mutation checks, migration chain',
      why: NO_ENGINE,
    },
  ];
  if (!n.typecheck.size)
    out.push({ label: 'pnpm typecheck', why: 'no TypeScript package is reached by the change' });
  else if (n.typecheck.size < packages)
    out.push({
      label: 'pnpm typecheck of the other packages',
      why: 'not reached: neither changed nor consumers of a changed package',
    });
  if (!n.lintAll)
    out.push({
      label: 'pnpm lint (whole repository)',
      why: 'lint is per file (no type-aware rules): the changed files are linted',
    });
  if (!n.builds.has('web'))
    out.push({ label: 'pnpm --filter @go-ship/web build', why: 'no change reaches @go-ship/web' });
  if (!n.builds.has('marketing'))
    out.push({
      label: 'marketing build and bundle check',
      why: 'no change reaches apps/marketing',
    });
  if (!n.builds.has('api'))
    out.push({
      label: 'API build, startup smoke and bundle check',
      why: 'no change reaches apps/api',
    });
  if (!n.pg.size)
    out.push({ label: 'waitlist PostgreSQL tests', why: 'no waitlist database path changed' });
  if (!scopes.has('marketing') && !scopes.has('web'))
    out.push({ label: 'browser verification', why: 'no UI change' });
  return out;
}
