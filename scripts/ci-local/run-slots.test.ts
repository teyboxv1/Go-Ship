// Independent agents: each worktree verifies on its own. Only one run per worktree, and heavy runs
// share the machine's vitest worker budget; nothing else is locked.
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { liveRuns, register, shareWorkers } from './run-slots';

const fresh = () => mkdtempSync(join(tmpdir(), 'goship-slots-'));
const other = (dir: string, pid: number, root: string, heavy: boolean) =>
  writeFileSync(join(dir, `${pid}.json`), JSON.stringify({ pid, root, heavy, started: '' }));

describe('run slots', () => {
  it('lets agents in different worktrees run at once and counts the heavy ones', () => {
    const dir = fresh();
    other(dir, process.ppid, 'C:/repo/.claude/worktrees/marketing-m4', true); // a live process
    const a = register('C:/repo/.claude/worktrees/api-m3b', true, dir);
    expect(a.othersHeavy).toBe(1);
    a.release();
    expect(readdirSync(dir)).toEqual([`${process.ppid}.json`]);
  });

  it('refuses a second run in the same worktree (both would write its .ci-local/)', () => {
    const dir = fresh();
    other(dir, process.ppid, 'C:/Repo/wt', false);
    expect(() => register('c:/repo/wt', false, dir)).toThrow(/same worktree|this worktree/);
  });

  it('forgets runs whose process is gone', () => {
    const dir = fresh();
    other(dir, 999_999_999, 'C:/repo/wt', true);
    expect(liveRuns(dir)).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('splits the worker budget between concurrent heavy runs, never below one', () => {
    const base = { workers: 7, why: '16 GB of RAM at 2 GB per worker' };
    expect(shareWorkers(base, 0)).toBe(base);
    expect(shareWorkers(base, 1).workers).toBe(3);
    expect(shareWorkers(base, 10).workers).toBe(1);
  });

  it('keeps an explicit worker setting as it is', () => {
    const set = { workers: 6, why: 'GO_SHIP_LOCAL_VITEST_WORKERS is set' };
    expect(shareWorkers(set, 2)).toBe(set);
  });
});
