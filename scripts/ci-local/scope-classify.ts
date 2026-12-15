// Changed files → verification scopes, with the reason for each. Pure. Conservative by design:
// an unknown path, a high-risk shared file or a security-sensitive change selects the full CI.
import { NEEDS_FULL, PACKAGE_SCOPE, ruleFor, SCOPE_LABEL, type Scope } from './scope-areas';
import { lockfileChange, manifestChange } from './scope-manifest';

export interface ChangedFile {
  path: string;
  /** A added, M modified, D deleted (renames are reported as D + A). */
  status: 'A' | 'M' | 'D';
}

export interface ChangeSet {
  files: ChangedFile[];
  /** Old and new text of each changed workspace package.json (null = absent). */
  manifests: Record<string, { before: string | null; after: string | null }>;
  /** `git diff -U0` of each changed package barrel (`packages/<name>/src/index.ts`). */
  barrels: Record<string, string>;
  /** Old and new pnpm-lock.yaml and its `git diff -U0`, when it changed. */
  lockfile: { before: string; after: string; diff: string } | null;
}

export interface Selected {
  scope: Scope;
  why: string;
  files: string[];
}

export interface Classification {
  scopes: Selected[];
  /** The full CI is required; `fullWhy` says why (never empty when true). */
  full: boolean;
  fullWhy: string[];
  /** Package folders whose own code or manifest changed (their dependents are verified too). */
  packages: string[];
  /** Packages whose barrel gained or lost waitlist exports: every consumer is typechecked. */
  barrelPackages: string[];
}

export const BARREL = /^(packages\/[^/]+)\/src\/index\.ts$/;

/** True when a barrel diff only adds or removes `export … from './waitlist…'` lines. */
export const waitlistOnlyBarrel = (diff: string): boolean => {
  const lines = diff
    .split(/\r?\n/)
    .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l))
    .map((l) => l.slice(1).trim())
    .filter(Boolean);
  return (
    lines.length > 0 && lines.every((l) => /^export [^;]*from '\.\/waitlist[\w./-]*';?$/.test(l))
  );
};

const MANIFEST = /^((?:apps|packages)\/[^/]+)\/package\.json$/;
const PACKAGE_DIR = /^((?:apps|packages)\/[^/]+)\//;

export function classify(change: ChangeSet): Classification {
  const picked = new Map<string, Selected>();
  const pick = (scope: Scope, why: string, file: string) => {
    const key = `${scope}\0${why}`;
    const s = picked.get(key) ?? { scope, why, files: [] };
    if (!s.files.includes(file)) s.files.push(file);
    picked.set(key, s);
  };
  const packages = new Set<string>();
  const depChanged = new Set<string>();
  const barrelPackages = new Set<string>();

  for (const { path } of change.files) {
    const manifest = MANIFEST.exec(path);
    if (manifest) {
      const dir = manifest[1]!;
      const m = change.manifests[path] ?? { before: null, after: null };
      const mc = manifestChange(m.before, m.after);
      if (mc.dependencies) depChanged.add(dir);
      packages.add(dir);
      const own = PACKAGE_SCOPE[dir];
      if (mc.waitlistExportsOnly && own)
        pick(
          dir === 'packages/db' ? 'waitlist-db' : 'waitlist-domain',
          'package.json: only waitlist subpath exports changed',
          path,
        );
      else if (own) pick(own, `package.json of ${dir} (its consumers are verified too)`, path);
      else pick('full', `package.json of an unclassified package (${dir})`, path);
      continue;
    }
    if (path === 'package.json') {
      pick('full', 'root package.json: scripts and tools shared by every package', path);
      continue;
    }
    if (path === 'pnpm-lock.yaml') continue; // decided below, against the manifests
    const barrel = BARREL.exec(path);
    if (barrel && waitlistOnlyBarrel(change.barrels[path] ?? '')) {
      barrelPackages.add(barrel[1]!);
      pick(
        'waitlist-domain',
        `${path}: only waitlist exports changed (consumers typechecked)`,
        path,
      );
      continue;
    }
    const rule = ruleFor(path);
    if (!rule) {
      pick('full', 'unclassified path (no scope rule): conservative fallback', path);
      continue;
    }
    pick(rule.scope, rule.why, path);
    const dir = PACKAGE_DIR.exec(path)?.[1];
    if (dir && rule.scope === 'services') packages.add(dir);
  }

  if (change.lockfile) {
    const { before, after, diff } = change.lockfile;
    const lc = lockfileChange(before, after, diff);
    const stray = lc.importers.filter((i) => !depChanged.has(i));
    if (lc.unscoped) pick('full', `pnpm-lock.yaml: ${lc.unscoped}`, 'pnpm-lock.yaml');
    else if (stray.length)
      pick(
        'full',
        `pnpm-lock.yaml: ${stray.join(', ')} changed without its package.json`,
        'pnpm-lock.yaml',
      );
    else
      for (const i of lc.importers)
        pick(PACKAGE_SCOPE[i] ?? 'full', `pnpm-lock.yaml: dependencies of ${i}`, 'pnpm-lock.yaml');
  }

  const scopes = [...picked.values()];
  const fullWhy = scopes
    .filter((s) => NEEDS_FULL.has(s.scope))
    .map(
      (s) =>
        `${SCOPE_LABEL[s.scope]}: ${s.why} (${s.files.slice(0, 3).join(', ')}${s.files.length > 3 ? ', …' : ''})`,
    );
  return {
    scopes,
    full: fullWhy.length > 0,
    fullWhy,
    packages: [...packages].sort(),
    barrelPackages: [...barrelPackages].sort(),
  };
}
