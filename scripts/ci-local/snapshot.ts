// The full run works on a disposable copy of the code as GitHub would check it out: LF line
// endings (Git for Windows defaults to core.autocrlf=true, which turns every text file into CRLF;
// tests that read prompt templates and the bash scripts both depend on LF) and only files git
// would commit. The copy holds HEAD plus uncommitted and untracked (not ignored) changes, built
// through a temporary index: the user's index, branches, stash and config are never touched.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Snapshot {
  dir: string;
  commit: string;
  dirty: boolean;
  remove(): void;
}

const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env) =>
  execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

export function createSnapshot(root: string): Snapshot {
  const tmp = mkdtempSync(join(tmpdir(), 'goship-ci-'));
  const env = { ...process.env, GIT_INDEX_FILE: join(tmp, 'index') };
  git(root, ['read-tree', 'HEAD'], env);
  git(root, ['add', '-A', '.'], env); // stores LF in the object database (autocrlf input side)
  const tree = git(root, ['write-tree'], env);
  const head = git(root, ['rev-parse', 'HEAD']);
  const dirty = tree !== git(root, ['rev-parse', 'HEAD^{tree}']);
  const commit = dirty
    ? git(root, ['commit-tree', tree, '-p', head, '-m', 'ci:local snapshot (not a branch)'])
    : head;
  const dir = join(tmp, 'tree');
  const lf = ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf'];
  git(root, [...lf, 'worktree', 'add', '--detach', dir, commit]);
  return {
    dir,
    commit,
    dirty,
    remove() {
      try {
        git(root, ['worktree', 'remove', '--force', dir]);
      } catch {
        rmSync(dir, { recursive: true, force: true });
        git(root, ['worktree', 'prune']);
      }
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}
