import { projectStructure } from '../prompt/architecture';
import { reached, type CheckContext, type Draft } from './context';
import { codeFiles } from './text';

/** Paths compared without the leading `src/` (Next.js may keep `app/` at the root). */
const norm = (p: string) => p.replace(/^\.?\//, '').replace(/^src\//, '');

/** Resolves an import to a project path: `@/x` and `~/x` mean `src/x`; relative paths use the file's folder. */
function resolveImport(from: string, spec: string): string | null {
  if (/^[@~]\//.test(spec)) return norm(spec.slice(2));
  if (!spec.startsWith('.')) return null; // a package
  const parts = from.split('/').slice(0, -1);
  for (const seg of spec.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return norm(parts.join('/'));
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const noExt = (p: string) => p.replace(/\.[^./]+$/, '').replace(/\/index$/, '');
/** `import type …` / `export type …`: types carry no data, so they are not a layer break. */
const TYPE_ONLY = /^(import|export)\s+type\b/;
const lineOf = (content: string, index = 0) => content.slice(0, index).split('\n').length;

/** Every resolved local import of every code file. */
function importsOf(ctx: CheckContext) {
  return codeFiles(ctx.snapshot).flatMap((f) => {
    const path = norm(f.path);
    return [...f.content.matchAll(IMPORT)].flatMap((m) => {
      const target = resolveImport(path, m[1]!);
      if (!target) return [];
      const line = lineOf(f.content, m.index);
      return [
        {
          file: f.path,
          from: path,
          target,
          line,
          excerpt: (f.content.split('\n')[line - 1] ?? '').trim(),
        },
      ];
    });
  });
}

/**
 * The project's folder structure from Phase 1: required folders exist (and, once features are
 * built, each feature folder); only services and the data folder read mock data; a shared
 * component used by one feature only belongs in that feature.
 */
export function checkArchitecture(ctx: CheckContext): {
  findings: Draft[];
  missingFolders: string[] | null;
} {
  const arch = ctx.architecture;
  if (!arch) return { findings: [], missingFolders: null };
  const folders = projectStructure(arch, { spec: ctx.spec, blueprint: ctx.blueprint });
  const paths = ctx.snapshot.files.map((f) => norm(f.path));
  const has = (folder: string) => paths.some((p) => inside(p, norm(folder)));
  // Pages may live wherever the framework keeps routes (`app/`, `pages/`): found routes count.
  const required = folders.filter((f) => !f.optional && !(f.role === 'pages' && ctx.routes.length));
  const missing = required.filter((f) => !has(f.path)).map((f) => f.path);
  const featuresBuilt = reached(ctx.phase, 'features');
  const featureRoot = folders.find((f) => f.perFeature);
  const missingFeatures =
    featuresBuilt && featureRoot && has(featureRoot.path)
      ? featureRoot.subfolders.map((s) => `${featureRoot.path}/${s.name}`).filter((p) => !has(p))
      : [];

  const imports = importsOf(ctx);
  const dataDirs = folders.filter((f) => f.role === 'data').map((f) => norm(f.path));
  const allowed = folders
    .filter((f) => f.role === 'logic' || f.role === 'data')
    .map((f) => norm(f.path));
  const leaks = imports.filter(
    (i) =>
      !allowed.some((d) => inside(i.from, d)) &&
      !/\.(test|spec)\./.test(i.from) &&
      !TYPE_ONLY.test(i.excerpt) &&
      dataDirs.some((d) => inside(i.target, d)),
  );

  // Shared components that only one feature imports should live inside that feature.
  const shared = folders.filter((f) => f.role === 'ui').map((f) => norm(f.path));
  const featureDir = featureRoot ? norm(featureRoot.path) : null;
  const featureOf = (p: string) =>
    featureDir && inside(p, featureDir) ? p.slice(featureDir.length + 1).split('/')[0]! : null;
  const loners =
    featuresBuilt && featureDir
      ? codeFiles(ctx.snapshot).flatMap((f) => {
          const path = norm(f.path);
          if (!shared.some((d) => inside(path, d))) return [];
          // The UI kit the tool scaffolds (shadcn's `components/ui`) stays where it is.
          if (shared.some((d) => inside(path, `${d}/ui`))) return [];
          const users = imports.filter((i) => i.target === noExt(path) && i.from !== path);
          const owners = new Set(users.map((u) => featureOf(u.from)));
          return users.length && owners.size === 1 && !owners.has(null)
            ? [{ path: f.path, excerpt: `only used by features/${[...owners][0]}` }]
            : [];
        })
      : [];

  const findings: Draft[] = [];
  if (missing.length)
    findings.push({
      category: 'architecture',
      severity: missing.length * 2 > required.length ? 'major' : 'minor',
      title: `Folder structure not followed: ${missing.length} folder(s) missing`,
      detail: `The plan uses the ${arch.name} structure; these folders were not found: ${missing.join(', ')}.`,
      evidence: [],
      fix: `Create the missing folders and move the matching code into them: ${missing.map((m) => `\`${m}/\``).join(', ')}. Keep pages thin, shared UI in components, logic and mock data access in services.`,
    });
  if (missingFeatures.length)
    findings.push({
      category: 'architecture',
      severity: 'minor',
      title: `${missingFeatures.length} feature folder(s) from the plan not found`,
      detail: `Each feature keeps its own components and hooks; not found: ${missingFeatures.join(', ')}.`,
      evidence: [],
      fix: `Put each feature's components and hooks in its folder: ${missingFeatures.map((m) => `\`${m}/\``).join(', ')}.`,
    });
  if (leaks.length)
    findings.push({
      category: 'architecture',
      severity: 'major',
      title: `${leaks.length} UI file import(s) read mock data directly`,
      detail:
        'Pages and components import from the data folder, so the real backend cannot replace the mocks without rewriting the UI.',
      evidence: leaks.slice(0, 4).map((l) => ({ path: l.file, line: l.line, excerpt: l.excerpt })),
      fix: 'Move each data read into a typed function in `src/services` and call it from a feature hook; components only receive data through props or hooks.',
    });
  if (loners.length)
    findings.push({
      category: 'architecture',
      severity: 'minor',
      title: `${loners.length} shared component(s) used by one feature only`,
      detail: 'Shared components are for pieces two or more features use.',
      evidence: loners.slice(0, 4),
      fix: 'Move each of these components into the feature folder that uses it.',
    });
  return { findings, missingFolders: missing };
}
