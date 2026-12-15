// Several agents verify at once, each in its own worktree. Everything a run touches is already its
// own (snapshot folder, PostgreSQL container and port, .ci-local/ of its worktree), so there is no
// global lock. Two things are coordinated:
// - one run per worktree at a time (both would write the same .ci-local/);
// - heavy runs (vitest over packages, PostgreSQL, the full CI) share the machine's memory: a heavy
//   run that starts while others are running takes its share of the worker budget (workers.ts).
// Light runs (docs, marketing-only) never register and never wait.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WorkerChoice } from './workers';

export const RUNS_DIR = join(tmpdir(), 'goship-ci-runs');

export interface RunEntry {
  pid: number;
  root: string;
  heavy: boolean;
  started: string;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** Live runs (stale entries of killed runs are removed). */
export function liveRuns(dir = RUNS_DIR, isAlive = alive): RunEntry[] {
  if (!existsSync(dir)) return [];
  const out: RunEntry[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    try {
      const e = JSON.parse(readFileSync(join(dir, f), 'utf8')) as RunEntry;
      if (isAlive(e.pid)) out.push(e);
      else rmSync(join(dir, f), { force: true });
    } catch {
      rmSync(join(dir, f), { force: true });
    }
  }
  return out;
}

/** Splits a worker budget between this run and the heavy runs already going. */
export function shareWorkers(choice: WorkerChoice, othersHeavy: number): WorkerChoice {
  if (!othersHeavy || /is set$/.test(choice.why)) return choice; // an explicit setting wins
  const workers = Math.max(1, Math.floor(choice.workers / (othersHeavy + 1)));
  return { workers, why: `${choice.why}; shared with ${othersHeavy} other heavy local run(s)` };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Registers this run. Throws when another live run uses the same worktree. Returns the release
 * function and the number of other heavy runs going now.
 */
export function register(root: string, heavy: boolean, dir = RUNS_DIR) {
  const others = liveRuns(dir).filter((e) => e.pid !== process.pid);
  const clash = others.find((e) => same(e.root, root));
  if (clash)
    throw new Error(
      `another local verification (pid ${clash.pid}) is running in this worktree; wait for it, or use your own worktree`,
    );
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${process.pid}.json`);
  const entry: RunEntry = { pid: process.pid, root, heavy, started: new Date().toISOString() };
  writeFileSync(file, JSON.stringify(entry));
  return {
    othersHeavy: others.filter((e) => e.heavy).length,
    release: () => rmSync(file, { force: true }),
  };
}
