// Scopes → the checks to run, and the checks left out with the reason. Pure (file existence is
// injected). Each scope adds its own unit; consumers found in the dependency graph add their
// typecheck and tests. A required script or tool that does not exist yet is BLOCKED, never skipped.
import type { Scope } from './scope-areas';
import type { ChangedFile, Classification } from './scope-classify';
import { byDir, withDependents, type Graph, type WorkspacePackage } from './scope-graph';
import { toChecks } from './scope-checks';
import { excludedChecks } from './scope-excluded';

export interface Check {
  id: string;
  label: string;
  cmd: string;
  /** Runs against the real PostgreSQL 16 test server. */
  pg?: boolean;
  /** Not run by the tool: the agent must do it and record the result (browser verification). */
  manual?: boolean;
  /** Cannot run: what is missing. Counts as not passed. */
  blocked?: string;
}

export interface Excluded {
  label: string;
  why: string;
}

export interface Plan {
  full: boolean;
  fullWhy: string[];
  checks: Check[];
  excluded: Excluded[];
  /** Runs vitest over packages or a database: shares the machine's workers with other runs. */
  heavy: boolean;
}

export interface PlanInput {
  cls: Classification;
  files: ChangedFile[];
  graph: Graph;
  exists(path: string): boolean;
}

/** What the selected scopes need, merged before it becomes commands. */
export interface Needs {
  typecheck: Set<string>;
  tests: Set<string>;
  projects: Set<string>;
  pg: Set<string>;
  builds: Set<'marketing' | 'web' | 'api'>;
  lintAll: boolean;
  missing: Excluded[];
}

const TESTS: Record<string, string> = { 'apps/mcp-server': 'apps/mcp-server/test' };

export function planFor({ cls, files, graph, exists }: PlanInput): Plan {
  const n: Needs = {
    typecheck: new Set(),
    tests: new Set(),
    projects: new Set(),
    pg: new Set(),
    builds: new Set(),
    lintAll: false,
    missing: [],
  };
  const pkg = (dir: string) => byDir(graph, dir);
  const tests = (...paths: string[]) => {
    for (const p of paths)
      if (exists(p)) n.tests.add(p);
      else n.missing.push({ label: `tests in ${p}`, why: 'not in the repository yet' });
  };
  /** A consumer: its typecheck and its tests (apps/web has no tests: its build is its check). */
  const consumer = (p: WorkspacePackage) => {
    n.typecheck.add(p.dir);
    if (p.dir === 'apps/web') n.builds.add('web');
    else if (p.dir === 'apps/marketing' || p.dir === 'apps/api') n.projects.add(p.dir.slice(5));
    else tests(TESTS[p.dir] ?? `${p.dir}/src`);
  };
  const own = (dir: string) => {
    const p = pkg(dir);
    if (p) consumer(p);
    else
      n.missing.push({
        label: `${dir} (typecheck, tests)`,
        why: 'package not in the repository yet',
      });
    return p;
  };
  const scopes = new Set<Scope>(cls.scopes.map((s) => s.scope));
  for (const scope of scopes) {
    if (scope === 'marketing' && own('apps/marketing')) {
      n.builds.add('marketing');
      tests('tests/check-marketing-bundle.test.ts');
    }
    if (scope === 'api') {
      own('apps/api');
      n.builds.add('api');
    }
    if (scope === 'web') own('apps/web');
    if (scope === 'mcp') own('apps/mcp-server');
    if (scope === 'lint-config') n.lintAll = true;
    if (scope === 'services') {
      const dirs = cls.packages.filter((d) => /^packages\/(services|db|ai|ingest)$/.test(d));
      for (const p of withDependents(graph, dirs)) consumer(p);
    }
    if (scope === 'waitlist-domain') {
      for (const p of withDependents(graph, cls.barrelPackages)) n.typecheck.add(p.dir);
      for (const d of ['packages/schemas', 'packages/core']) n.typecheck.add(d);
      tests(
        'packages/schemas/src/waitlist',
        'packages/core/src/waitlist',
        ...['packages/services/src/waitlist', 'packages/db/src/waitlist'].filter(exists),
      );
      for (const d of ['apps/marketing', 'apps/api', 'packages/services', 'packages/db']) {
        const p = pkg(d);
        if (p) n.typecheck.add(d);
        if (p && (d === 'apps/marketing' || d === 'apps/api')) n.projects.add(d.slice(5));
      }
    }
    if (scope === 'waitlist-db') {
      for (const p of withDependents(graph, ['packages/db'])) n.typecheck.add(p.dir);
      if (pkg('apps/api')) n.projects.add('api');
      const db = ['packages/db/src/waitlist', 'scripts/waitlist'].filter(exists);
      tests(...db, ...['packages/services/src/waitlist'].filter(exists));
      if (!db.length)
        n.missing.push({
          label: 'waitlist database tests',
          why: 'packages/db/src/waitlist is absent',
        });
      for (const d of db) n.pg.add(d);
    }
  }
  const checks = toChecks(n, files, graph, exists);
  return {
    full: cls.full,
    fullWhy: cls.fullWhy,
    checks: cls.full ? [] : checks,
    excluded: cls.full ? [] : [...n.missing, ...excludedChecks(n, scopes, graph.length)],
    heavy: cls.full || n.tests.size > 0 || n.pg.size > 0,
  };
}
