import type { ProjectSnapshot, SnapshotFile } from '@go-ship/schemas';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

export const SCAN_LIMITS = {
  maxFiles: 1500,
  maxFileBytes: 256 * 1024,
  maxTotalBytes: 6 * 1024 * 1024,
  maxDepth: 12,
};

/** Folders that never contain the user's own source code (or contain secrets/history). */
const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.vercel',
  '.cache',
  '.output',
  'dist',
  'build',
  'out',
  'coverage',
  '.expo',
  'android',
  'ios',
  'vendor',
  '__pycache__',
  '.idea',
  '.vscode',
]);
// .sql/.toml/.yaml: Supabase migrations and tests, supabase/config.toml, OpenAPI (Phase 2 backend checks).
const SOURCE_EXT =
  /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|html?|css|scss|sass|less|json|md|mdx|sql|toml|ya?ml)$/i;
/** Never read secrets, lockfiles or generated maps. */
const IGNORED_FILE =
  /^\.env|\.(lock|map|min\.js|min\.css)$|^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb)$/i;

export class ScanError extends Error {}

/**
 * Reads the user's project (read-only) into a size-limited snapshot. Symlinks are never followed,
 * so nothing outside the chosen folder can be read.
 */
export async function scanProject(
  rootInput: string,
  limits = SCAN_LIMITS,
): Promise<ProjectSnapshot> {
  if (!isAbsolute(rootInput))
    throw new ScanError('Use the full (absolute) path of your project folder');
  const root = resolve(rootInput);
  const info = await lstat(root).catch(() => null);
  if (!info || !info.isDirectory()) throw new ScanError(`No project folder found at ${root}`);

  const files: SnapshotFile[] = [];
  let skipped = 0;
  let total = 0;
  let truncated = false;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > limits.maxDepth || truncated) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (truncated) return;
      const full = join(dir, e.name);
      if (e.isSymbolicLink()) continue; // never leave the project folder
      if (e.isDirectory()) {
        if (!IGNORED_DIRS.has(e.name) && !e.name.startsWith('.')) await walk(full, depth + 1);
        else if (e.name === '.claude' || e.name === '.cursor') await walk(full, depth + 1);
        continue;
      }
      if (!e.isFile() || IGNORED_FILE.test(e.name) || !SOURCE_EXT.test(e.name)) continue;
      const size = (await lstat(full)).size;
      if (size > limits.maxFileBytes) {
        skipped++;
        continue;
      }
      if (files.length >= limits.maxFiles || total + size > limits.maxTotalBytes) {
        truncated = true;
        return;
      }
      const content = await readFile(full, 'utf8');
      if (content.includes('\u0000')) {
        skipped++;
        continue;
      }
      total += size;
      files.push({ path: relative(root, full).split(sep).join('/'), content });
    }
  }
  await walk(root, 0);

  const pkg = files.find((f) => f.path === 'package.json');
  let dependencies: Record<string, string> = {};
  if (pkg) {
    try {
      const json = JSON.parse(pkg.content) as Record<string, Record<string, string> | undefined>;
      dependencies = { ...json.devDependencies, ...json.dependencies };
    } catch {
      /* invalid package.json — keep scanning */
    }
  }
  return { files, dependencies, skipped, truncated };
}
