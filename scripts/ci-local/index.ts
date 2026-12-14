// pnpm ci:local [--full | --quick | --scoped | --plan] [--base=ref] [--only=job,…] [--pg-any] [--keep]
// Runs the GitHub CI jobs on this machine, step by step from .github/workflows/ci.yml, in a
// disposable LF snapshot of the working tree (see docs/local-testing.md). --full (default) runs
// every job and reports BLOCKED, with a nonzero exit, for a job whose tools are missing.
// --scoped picks the checks from the branch diff against main (falling back to --full when the
// change needs it); --plan only prints that choice.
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
import { register, shareWorkers } from './run-slots';
import { runScoped } from './run-scoped';
import { buildEvidence, NOT_FULL, writeEvidence } from './scope-evidence';
import { prepare, printPlan, type Scoped } from './scoped';
import { localWorkers, withWorkers, type WorkerChoice } from './workers';

const home = resolve(__dirname, '../..');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const anyMajor = args.includes('--pg-any');
const planOnly = args.includes('--plan');
const scopedMode = args.includes('--scoped') || planOnly;
const base = args.find((a) => a.startsWith('--base='))?.slice(7);
const at = args.find((a) => a.startsWith('--at='))?.slice(5);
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
  let scoped: Scoped | null = null;
  if (scopedMode) {
    try {
      scoped = prepare(home, base, at);
      if (at && !planOnly) throw new Error('--at= replays a past diff: use it with --plan only');
    } catch (e) {
      console.error(`\n✖ scope could not be chosen: ${(e as Error).message}`);
      process.exitCode = 2;
      return;
    }
    printPlan(scoped);
    if (planOnly) return;
  }
  const runScopedChecks = !!scoped && !scoped.plan.full;
  rmSync(logs, { recursive: true, force: true });
  mkdirSync(logs, { recursive: true });
  const mode = quick
    ? 'quick'
    : runScopedChecks
      ? 'scoped'
      : scoped
        ? 'full (required by the scope)'
        : 'full';
  const meta: Record<string, unknown> = { mode };
  if (scoped?.plan.full) meta.fullRequiredBecause = scoped.plan.fullWhy.join(' | ');
  let snap: ReturnType<typeof createSnapshot> | null = null;
  let removeSnap = () => {};
  let scopedResults: Awaited<ReturnType<typeof runScoped>> | null = null;
  try {
    if (!bash) throw new Error('bash not found: install Git for Windows (or set GO_SHIP_BASH)');
    const heavy = quick || !runScopedChecks || !!scoped?.plan.heavy;
    const slot = register(home, heavy);
    owed.add(slot.release);
    const workers = shareWorkers(localWorkers(), heavy ? slot.othersHeavy : 0);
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
    if (runScopedChecks && scoped) {
      const owe = (fn: () => void) => {
        owed.add(fn);
        return () => settle(fn);
      };
      const ctx = { root: snap.dir, logs, bash, workers, anyMajor, owe };
      scopedResults = await runScoped(ctx, scoped.plan.checks);
    } else await runAll(snap.dir, snap.commit, workers);
  } catch (e) {
    console.error(`\n✖ local CI could not run: ${(e as Error).message}`);
    process.exitCode = 2;
  } finally {
    if (snap && !args.includes('--keep')) settle(removeSnap);
    else if (snap) meta.keptSnapshot = snap.dir;
    for (const fn of [...owed].reverse()) settle(fn); // the run slot
  }
  meta.totalSeconds = Math.round((Date.now() - started) / 1000);
  if (runScopedChecks && scoped) return finishScoped(scoped, scopedResults ?? [], meta);
  report(results, meta, logs);
  if (!results.length || results.some((r) => r.status !== 'PASS')) process.exitCode ||= 1;
}

function finishScoped(
  s: Scoped,
  r: NonNullable<Awaited<ReturnType<typeof runScoped>>>,
  meta: Record<string, unknown>,
) {
  const e = buildEvidence(s.changes, s.cls, s.plan, r, {
    snapshot: String(meta.snapshot ?? ''),
    dirty: meta.uncommittedChangesIncluded === true,
    workers: Number(meta.vitestWorkers ?? 0),
    secs: Number(meta.totalSeconds),
  });
  writeEvidence(logs, e);
  console.log('\n══ Local scoped verification ══');
  for (const c of e.checks)
    console.log(
      `${c.status.padEnd(7)} ${c.label}  ${c.secs.toFixed(0)} s  ${c.tests ?? c.why ?? ''}`,
    );
  console.log(`\n${e.verdict}: ${NOT_FULL}`);
  console.log(`Evidence: ${join(logs, 'scoped-evidence.md')} (and .json)`);
  if (e.verdict !== 'PASS') process.exitCode ||= 1;
}

void main();
