// pnpm ci:local [--full | --quick] [--only=job,…] [--pg-any] [--keep]
// Runs the GitHub CI jobs on this machine, step by step from .github/workflows/ci.yml, in a
// disposable LF snapshot of the working tree (see docs/local-testing.md). --full (default) runs
// every job and reports BLOCKED, with a nonzero exit, for a job whose tools are missing.
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { findBash, runScript } from './exec';
import { JOBS, QUICK } from './jobs';
import { startPostgres, urlFor } from './postgres';
import { report, type Result } from './report';
import { createSnapshot } from './snapshot';
import { runJob } from './run-job';
import { localWorkers, withWorkers, type WorkerChoice } from './workers';

const home = resolve(__dirname, '../..');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const anyMajor = args.includes('--pg-any');
const only = args
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .split(',');
const logs = join(home, '.ci-local');
const results: Result[] = [];
type Sql = ReturnType<typeof postgres>;
const bash = findBash();
/** Cleanups still owed (server, snapshot): also run on Ctrl+C so nothing is left behind. */
const owed = new Set<() => void>();
const settle = (fn: () => void) => {
  if (owed.delete(fn)) fn();
};
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    for (const fn of [...owed].reverse()) settle(fn);
    process.exit(130);
  });

async function runAll(root: string, commit: string, workers: WorkerChoice) {
  if (quick) {
    for (const q of QUICK) {
      const log = join(logs, `quick-${q.label.split(' ')[0]}.log`);
      writeFileSync(log, '');
      const t = Date.now();
      const env = withWorkers(process.env, workers);
      const code = await runScript(bash!, q.cmd, { cwd: root, env, log });
      results.push({
        job: q.label,
        status: code ? 'FAIL' : 'PASS',
        secs: (Date.now() - t) / 1000,
        log,
      });
    }
    return;
  }
  const jobs = JOBS.filter((j) => !only || only.includes(j.job));
  const unknown = (only ?? []).filter((n) => !JOBS.some((j) => j.job === n));
  if (unknown.length || (only && !jobs.length))
    throw new Error(
      `--only: unknown job "${unknown.join('", "')}" (jobs: ${JOBS.map((j) => j.job).join(', ')}; in PowerShell quote the list: '--only=a,b')`,
    );
  const pg = jobs.some((j) => j.needs.includes('postgres'))
    ? await startPostgres(root, { anyMajor })
    : null;
  const stopPg = () => pg?.stop();
  if (pg) owed.add(stopPg);
  let admin: Sql | null = null;
  try {
    let pgtap = false;
    if (pg) {
      admin = postgres(urlFor(pg, 'postgres'), { onnotice: () => {} });
      const [v] = await admin`select current_setting('server_version_num')::int / 10000 as major`;
      pg.major = Number(v?.major);
      pgtap = (await admin`select 1 from pg_available_extensions where name = 'pgtap'`).length > 0;
      console.log(
        `PostgreSQL ${pg.major} via ${pg.kind}; pgTAP ${pgtap ? 'available' : 'missing'}`,
      );
    }
    const owe = (fn: () => void) => {
      owed.add(fn);
      return () => settle(fn);
    };
    const ctx = { root, commit, logs, bash: bash!, pg, admin, pgtap, anyMajor, owe, workers };
    for (const j of jobs) results.push(await runJob(ctx, j.job, j.needs));
  } finally {
    await admin?.end();
    if (pg) settle(stopPg);
  }
}

async function main() {
  const started = Date.now();
  rmSync(logs, { recursive: true, force: true });
  mkdirSync(logs, { recursive: true });
  const meta: Record<string, unknown> = { mode: quick ? 'quick' : 'full' };
  let snap: ReturnType<typeof createSnapshot> | null = null;
  let removeSnap = () => {};
  try {
    if (!bash) throw new Error('bash not found: install Git for Windows (or set GO_SHIP_BASH)');
    const workers = localWorkers();
    meta.vitestWorkers = workers.workers;
    console.log(`vitest workers: ${workers.workers} (${workers.why})`);
    snap = createSnapshot(home);
    const made = snap;
    removeSnap = () => made.remove();
    if (!args.includes('--keep')) owed.add(removeSnap);
    Object.assign(meta, { snapshot: snap.commit, uncommittedChangesIncluded: snap.dirty });
    console.log(
      `Snapshot ${snap.commit.slice(0, 10)}${snap.dirty ? ' (HEAD + uncommitted changes)' : ''} → ${snap.dir}`,
    );
    execSync('pnpm install --frozen-lockfile --prefer-offline', {
      cwd: snap.dir,
      stdio: 'inherit',
    });
    await runAll(snap.dir, snap.commit, workers);
  } catch (e) {
    console.error(`\n✖ local CI could not run: ${(e as Error).message}`);
    process.exitCode = 2;
  } finally {
    if (snap && !args.includes('--keep')) settle(removeSnap);
    else if (snap) meta.keptSnapshot = snap.dir;
  }
  meta.totalSeconds = Math.round((Date.now() - started) / 1000);
  report(results, meta, logs);
  if (!results.length || results.some((r) => r.status !== 'PASS')) process.exitCode ||= 1;
}

void main();
