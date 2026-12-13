import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * C3-C2 final verification §2: the test-only release is unreachable from ordinary generation,
 * the web app, the MCP server and every package entry point. Every import (static, re-export,
 * dynamic, workspace package) is followed from those entry points; neither the release nor its
 * fixture may be reached. Tests and the CI sample scripts are not entry points.
 */

const ROOT = join(__dirname, '../../../../../..');
const PACKAGES = readdirSync(join(ROOT, 'packages')).filter((p) =>
  existsSync(join(ROOT, 'packages', p, 'src/index.ts')),
);
const FORBIDDEN =
  /packages\/core\/src\/backend\/(compile\/test-only\/|test-fixtures-preconditions)/;
const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

const rel = (f: string) => relative(ROOT, f).split(sep).join('/');
const isTest = (f: string) => /\.test\.tsx?$|\/test\//.test(rel(f));

function file(base: string): string | null {
  for (const c of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ])
    if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}

function resolveImport(from: string, spec: string): string | null {
  const pkg = /^@go-ship\/([a-z-]+)$/.exec(spec);
  if (pkg) return file(join(ROOT, 'packages', pkg[1]!, 'src/index'));
  if (spec.startsWith('@/')) return file(join(ROOT, 'apps/web/src', spec.slice(2)));
  if (spec.startsWith('.')) return file(resolve(dirname(from), spec));
  return null;
}

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (['node_modules', '.next', 'dist'].includes(d.name)) return [];
    const p = join(dir, d.name);
    return d.isDirectory() ? sources(p) : /\.tsx?$/.test(d.name) && !isTest(p) ? [p] : [];
  });
}

/** Every file reachable from `entries`, with the path that reached it. */
function reach(entries: string[]): Map<string, string> {
  const seen = new Map<string, string>(entries.map((e) => [e, rel(e)]));
  const todo = [...entries];
  while (todo.length) {
    const f = todo.pop()!;
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      const next = resolveImport(f, m[1]!);
      if (!next || seen.has(next)) continue;
      seen.set(next, `${seen.get(f)} -> ${rel(next)}`);
      todo.push(next);
    }
  }
  return seen;
}

const ENTRIES = {
  web: sources(join(ROOT, 'apps/web/src')),
  mcp: sources(join(ROOT, 'apps/mcp-server/src')),
  packages: PACKAGES.map((p) => join(ROOT, 'packages', p, 'src/index.ts')),
};

describe('C3-C2 test-only release reachability', { timeout: 60_000 }, () => {
  it('the scan sees the production graph (services, core backend, the stack emitters)', () => {
    const all = [...reach([...ENTRIES.web, ...ENTRIES.mcp, ...ENTRIES.packages]).keys()].map(rel);
    expect(ENTRIES.web.length).toBeGreaterThan(10);
    expect(ENTRIES.mcp.length).toBeGreaterThan(3);
    expect(all).toContain('packages/services/src/index.ts');
    expect(all).toContain('packages/core/src/backend/stacks/index.ts');
    expect(all).toContain('packages/core/src/backend/compile/preconditions/plan.ts');
  });

  for (const [name, entries] of Object.entries(ENTRIES))
    it(`${name}: never reaches the test-only release or its fixture`, () => {
      const hits = [...reach(entries).entries()].filter(([f]) => FORBIDDEN.test(rel(f)));
      expect(hits.map(([, how]) => how)).toEqual([]);
    });

  it('the scan finds a planted path (mutation check of this test)', () => {
    const planted = join(ROOT, 'packages/core/src/backend/compile/test-only/isolation.test.ts');
    expect([...reach([planted]).keys()].some((f) => FORBIDDEN.test(rel(f)))).toBe(true);
  });
});
