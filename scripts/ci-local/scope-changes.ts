// What this branch changes against main: committed since the merge base, plus uncommitted and
// untracked (not ignored) files, so the scope matches what the snapshot will test. Read-only git.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BARREL, type ChangedFile, type ChangeSet } from './scope-classify';

const git = (root: string, args: string[]) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 ** 2,
  });

const tryGit = (root: string, args: string[]): string | null => {
  try {
    return git(root, args);
  } catch {
    return null;
  }
};

/** The base to diff against: `--base=<ref>`, else origin/main, else main. */
export function baseRef(root: string, wanted?: string): string {
  for (const ref of wanted ? [wanted] : ['origin/main', 'main'])
    if (tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])) return ref;
  throw new Error(`base ${wanted ?? 'origin/main or main'} not found (git fetch origin first)`);
}

export interface Changes extends ChangeSet {
  base: string;
  mergeBase: string;
  head: string;
  /** Every tracked or untracked (not ignored) file now: test paths must exist to be selected. */
  tree: string[];
}

/**
 * The change set of the working tree (default), or of a commit (`at`: replays a past PR's diff
 * without checking it out, for demonstrations; untracked files are then not included).
 */
export function readChanges(root: string, base: string, at?: string): Changes {
  const mergeBase = git(root, ['merge-base', at ?? 'HEAD', base]).trim();
  const head = git(root, ['rev-parse', at ?? 'HEAD']).trim();
  const files = new Map<string, ChangedFile['status']>();
  const range = at ? [mergeBase, head] : [mergeBase]; // no `at`: commits + uncommitted edits
  for (const line of git(root, ['diff', '--name-status', '--no-renames', ...range]).split('\n')) {
    const [s, path] = line.split('\t');
    if (s && path) files.set(path, s === 'A' ? 'A' : s === 'D' ? 'D' : 'M');
  }
  const untracked = at
    ? []
    : git(root, ['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean);
  const read = (path: string) =>
    at ? tryGit(root, ['show', `${head}:${path}`]) : readWorking(root, path);
  for (const path of untracked) files.set(path, 'A');
  const show = (path: string) => tryGit(root, ['show', `${mergeBase}:${path}`]);
  const manifests: ChangeSet['manifests'] = {};
  for (const path of files.keys())
    if (/^(apps|packages)\/[^/]+\/package\.json$/.test(path))
      manifests[path] = { before: show(path), after: read(path) };
  const barrels: ChangeSet['barrels'] = {};
  for (const path of files.keys())
    if (BARREL.test(path)) barrels[path] = git(root, ['diff', '-U0', ...range, '--', path]);
  const lockfile = files.has('pnpm-lock.yaml')
    ? {
        before: show('pnpm-lock.yaml') ?? '',
        after: read('pnpm-lock.yaml') ?? '',
        diff: git(root, ['diff', '-U0', ...range, '--', 'pnpm-lock.yaml']),
      }
    : null;
  const listed = at ? ['ls-tree', '-r', '--name-only', head] : ['ls-files'];
  const tree = [...git(root, listed).split('\n').filter(Boolean), ...untracked];
  return {
    files: [...files]
      .map(([path, status]) => ({ path, status }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    manifests,
    barrels,
    lockfile,
    base,
    mergeBase,
    head,
    tree,
  };
}

function readWorking(root: string, path: string): string | null {
  const file = join(root, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}
