// Shared fixtures for the scope tests: the real workspace graph (optionally with the planned
// apps/api package) and a change set built from a list of paths.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { classify, type ChangeSet } from './scope-classify';
import { loadGraph, type Graph } from './scope-graph';
import { planFor, type Plan } from './scope-plan';

export const root = resolve(__dirname, '../..');
export const repoGraph = loadGraph(root);
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');

/** The repo graph plus the M3B NestJS package (apps/api), with the scripts M3B is to provide. */
export const withApi = (scripts = ['typecheck', 'build', 'smoke']): Graph => [
  ...repoGraph,
  { dir: 'apps/api', name: '@go-ship/api', deps: ['@go-ship/schemas'], scripts },
];

export const changeOf = (paths: string[], extra: Partial<ChangeSet> = {}): ChangeSet => ({
  files: paths.map((path) => ({ path, status: 'M' as const })),
  manifests: {},
  barrels: {},
  lockfile: null,
  ...extra,
});

/** Classify and plan against this repository's files, plus `present` and the changed paths. */
export function planOf(
  change: ChangeSet,
  { graph = repoGraph, present = [] as string[] } = {},
): Plan & { scopes: string[] } {
  const cls = classify(change);
  const tree = [...tracked, ...present, ...change.files.map((f) => f.path)];
  const exists = (p: string) => tree.some((f) => f === p || f.startsWith(p));
  return {
    ...planFor({ cls, files: change.files, graph, exists }),
    scopes: cls.scopes.map((s) => s.scope),
  };
}

export const ids = (p: Plan) => p.checks.map((c) => c.id);
export const cmds = (p: Plan) => p.checks.map((c) => c.cmd).join('\n');
