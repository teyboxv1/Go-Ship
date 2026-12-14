// Shared dependency files: a workspace package.json and pnpm-lock.yaml. Pure functions over their
// old and new text. A manifest change belongs to its package's scope, and its consumers are then
// verified through the dependency graph; a lockfile change is scoped only when it is plainly
// explained by the changed manifests, otherwise it needs the full CI.

const DEP_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

export interface ManifestChange {
  /** Only `exports` keys that name the waitlist changed (the M3/M4 subpath exports). */
  waitlistExportsOnly: boolean;
  /** A dependency field changed (the lockfile must then change with it). */
  dependencies: boolean;
}

const parse = (text: string | null): Record<string, unknown> =>
  text ? (JSON.parse(text) as Record<string, unknown>) : {};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What changed between two versions of a package.json (null = the file did not exist). */
export function manifestChange(before: string | null, after: string | null): ManifestChange {
  const a = parse(before);
  const b = parse(after);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changed = [...keys].filter((k) => !same(a[k], b[k]));
  const exportsA = (a.exports ?? {}) as Record<string, unknown>;
  const exportsB = (b.exports ?? {}) as Record<string, unknown>;
  const exportKeys = new Set([...Object.keys(exportsA), ...Object.keys(exportsB)]);
  const changedExports = [...exportKeys].filter((k) => !same(exportsA[k], exportsB[k]));
  return {
    waitlistExportsOnly:
      !!before &&
      !!after &&
      changed.length === 1 &&
      changed[0] === 'exports' &&
      changedExports.every((k) => /waitlist/.test(k)),
    dependencies: changed.some((k) => DEP_FIELDS.includes(k)),
  };
}

export interface Hunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
}

/** The hunks of a `git diff -U0` output. */
export const hunksOf = (diff: string): Hunk[] =>
  [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({
    oldStart: Number(m[1]),
    oldCount: m[2] === undefined ? 1 : Number(m[2]),
    newStart: Number(m[3]),
    newCount: m[4] === undefined ? 1 : Number(m[4]),
  }));

/** Top-level section (`importers`, `packages`, …) and importer of a 1-based line. */
function locate(lines: string[], line: number): { section: string; importer: string | null } {
  let importer: string | null = null;
  for (let i = Math.min(line, lines.length) - 1; i >= 0; i--) {
    const l = lines[i]!;
    const imp = /^ {2}(\S[^:]*):\s*$/.exec(l);
    if (imp && importer === null) importer = imp[1]!.replace(/^'(.*)'$/, '$1');
    const top = /^(\w+):/.exec(l);
    if (top) return { section: top[1]!, importer: top[1] === 'importers' ? importer : null };
  }
  return { section: '', importer: null };
}

export interface LockfileChange {
  /** Workspace importers (`apps/marketing`, `.`) whose dependency block changed. */
  importers: string[];
  /** Why the change cannot be scoped, or null when it can. */
  unscoped: string | null;
}

/**
 * Which importers a lockfile diff touches. Outside `importers:` only pure additions (new
 * packages pulled in by a new dependency) are scoped: a removed or rewritten resolution can change
 * what every other package installs, so it needs the full CI.
 */
export function lockfileChange(before: string, after: string, diff: string): LockfileChange {
  const oldLines = before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  const importers = new Set<string>();
  let unscoped: string | null = null;
  for (const h of hunksOf(diff)) {
    const spots = [
      ...(h.oldCount ? [locate(oldLines, h.oldStart)] : []),
      ...(h.newCount ? [locate(newLines, h.newStart)] : []),
    ];
    for (const s of spots) {
      if (s.section === 'importers' && s.importer) importers.add(s.importer);
      else if (
        s.section === 'importers' ||
        s.section === 'lockfileVersion' ||
        s.section === 'settings'
      )
        unscoped ??= `lockfile ${s.section || 'header'} changed`;
    }
    const outside = spots.some((s) => s.section === 'packages' || s.section === 'snapshots');
    if (outside && h.oldCount > 0)
      unscoped ??= 'an existing resolved package changed (it may be shared by every package)';
  }
  if (importers.has('.')) unscoped ??= 'the root importer changed';
  if (!importers.size) unscoped ??= 'resolutions changed with no workspace dependency change';
  return { importers: [...importers].sort(), unscoped };
}
