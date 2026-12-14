// The commands for what the selected scopes need (scope-plan.ts): prettier and eslint on the
// changed files, one typecheck over the reached packages, vitest by project and path, the real
// PostgreSQL run, builds, bundle checks and the browser check the agent must do by hand.
import type { ChangedFile } from './scope-classify';
import { byDir, type Graph } from './scope-graph';
import type { Check, Needs } from './scope-plan';

const LINTABLE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;
const UI = /^apps\/(marketing|web)\/.*\.(tsx|jsx|css)$/;
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toChecks(
  n: Needs,
  files: ChangedFile[],
  graph: Graph,
  exists: (p: string) => boolean,
) {
  const present = files.filter((f) => f.status !== 'D').map((f) => f.path);
  const checks: Check[] = [];
  if (present.length)
    checks.push({
      id: 'prettier',
      label: `prettier --check (${present.length} changed files)`,
      cmd: `npx prettier --check --ignore-unknown ${present.map(q).join(' ')}`,
    });
  const lintable = present.filter((p) => LINTABLE.test(p));
  if (n.lintAll) checks.push({ id: 'lint', label: 'eslint (whole repository)', cmd: 'pnpm lint' });
  else if (lintable.length)
    checks.push({
      id: 'lint',
      label: `eslint (${lintable.length} changed files)`,
      cmd: `npx eslint ${lintable.map(q).join(' ')}`,
    });
  const script = (dir: string, s: string): Check | null => {
    const p = byDir(graph, dir);
    const id = `${s}:${dir}`;
    if (!p) return { id, label: `${s} ${dir}`, cmd: '', blocked: `${dir} does not exist` };
    if (!p.scripts.includes(s))
      return { id, label: `${s} ${p.name}`, cmd: '', blocked: `${p.name} has no "${s}" script` };
    return { id, label: `${s} ${p.name}`, cmd: `pnpm --filter ${p.name} ${s}` };
  };
  const tc = [...n.typecheck].sort().map((d) => byDir(graph, d)!);
  const noScript = tc.filter((p) => !p.scripts.includes('typecheck'));
  if (tc.length)
    checks.push({
      id: 'typecheck',
      label: `typecheck ${tc.map((p) => p.name).join(', ')}`,
      cmd: `pnpm --parallel ${tc.map((p) => `--filter ${p.name}`).join(' ')} typecheck`,
      blocked: noScript.length
        ? `no "typecheck" script: ${noScript.map((p) => p.name).join(', ')}`
        : undefined,
    });
  for (const project of [...n.projects].sort())
    checks.push({
      id: `vitest:${project}`,
      label: `vitest --project ${project}`,
      cmd: `npx vitest run --project ${project}`,
    });
  if (n.tests.size) {
    const paths = [...n.tests].sort();
    checks.push({
      id: 'vitest:repo',
      label: `vitest --project repo ${paths.join(' ')}`,
      cmd: `npx vitest run --project repo ${paths.map(q).join(' ')}`,
    });
  }
  if (n.pg.size) {
    const paths = [...n.pg].sort();
    checks.push({
      id: 'vitest:pg',
      label: `PostgreSQL 16: ${paths.join(' ')} (migration, privilege, security)`,
      cmd: `npx vitest run --project repo --reporter=verbose ${paths.map(q).join(' ')}`,
      pg: true,
    });
  }
  const builds: [string, string[]][] = [
    ['marketing', ['build']],
    ['web', ['build']],
    ['api', ['build', 'smoke']],
  ];
  for (const [b, scripts] of builds) {
    if (!n.builds.has(b as 'web')) continue;
    const dir = b === 'web' ? 'apps/web' : `apps/${b}`;
    for (const s of scripts) checks.push(script(dir, s)!);
  }
  if (n.builds.has('marketing'))
    checks.push({
      id: 'bundle:marketing',
      label: 'marketing bundle check (no product code shipped)',
      cmd: 'node scripts/check-marketing-bundle.mjs',
    });
  if (n.builds.has('api'))
    checks.push(
      exists('scripts/check-api-bundle.mjs')
        ? {
            id: 'bundle:api',
            label: 'API bundle boundary check',
            cmd: 'node scripts/check-api-bundle.mjs',
          }
        : {
            id: 'bundle:api',
            label: 'API bundle boundary check',
            cmd: '',
            blocked: 'scripts/check-api-bundle.mjs does not exist',
          },
    );
  for (const app of ['marketing', 'web'])
    if (present.some((p) => UI.test(p) && p.startsWith(`apps/${app}/`)))
      checks.push({
        id: `browser:${app}`,
        label: `browser verification of the changed ${app} UI`,
        cmd: '',
        manual: true,
      });
  return checks;
}
