// The workspace dependency graph, read from each package's package.json (`workspace:*` deps).
// Consumers of a changed package are found here, never from a hand-kept list.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface WorkspacePackage {
  /** Folder, relative to the repo root: `packages/core`. */
  dir: string;
  name: string;
  /** Workspace packages it depends on, by name. */
  deps: string[];
  scripts: string[];
}

export type Graph = WorkspacePackage[];

/** Every `apps/*` and `packages/*` package of a checkout. */
export function loadGraph(root: string): Graph {
  const out: Graph = [];
  for (const top of ['apps', 'packages']) {
    if (!existsSync(join(root, top))) continue;
    for (const name of readdirSync(join(root, top)).sort()) {
      const file = join(root, top, name, 'package.json');
      if (!existsSync(file)) continue;
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as {
        name: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      const all = { ...pkg.dependencies, ...pkg.devDependencies };
      out.push({
        dir: `${top}/${name}`,
        name: pkg.name,
        deps: Object.keys(all).filter((d) => all[d]!.startsWith('workspace:')),
        scripts: Object.keys(pkg.scripts ?? {}),
      });
    }
  }
  return out;
}

export const byDir = (g: Graph, dir: string) => g.find((p) => p.dir === dir) ?? null;

/** The package's folders and every package that depends on them, directly or not. */
export function withDependents(g: Graph, dirs: string[]): WorkspacePackage[] {
  const names = new Set(dirs.map((d) => byDir(g, d)?.name).filter((n): n is string => !!n));
  for (let grew = true; grew;) {
    grew = false;
    for (const p of g)
      if (!names.has(p.name) && p.deps.some((d) => names.has(d))) {
        names.add(p.name);
        grew = true;
      }
  }
  return g.filter((p) => names.has(p.name));
}
