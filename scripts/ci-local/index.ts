// pnpm ci:local [--full | --quick] [--only=job,…] [--pg-any] [--keep]
// Runs the GitHub CI jobs on this machine, step by step from .github/workflows/ci.yml, in a
// disposable LF snapshot of the working tree (see docs/local-testing.md). --full (default) runs
// every job and reports BLOCKED, with a nonzero exit, for a job whose tools are missing.
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import postgres from 'postgres';
import { findBash, onPath, runScript } from './exec';
import { JOBS, OUTPUTS, QUICK, localEnv, skipReason, type LocalDb, type Need } from './jobs';
import { startPostgres, urlFor, type Pg } from './postgres';
import { report, type Result } from './report';
import { createSnapshot } from './snapshot';
import { jobEnv, jobSteps } from './workflow';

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

const withPgPath = (env: NodeJS.ProcessEnv, pg: Pg | null): NodeJS.ProcessEnv =>
  pg?.binDir ? { ...env, PATH: `${pg.binDir}${delimiter}${env.PATH ?? env.Path ?? ''}` } : env;

/** Why a job cannot run here, or null. */
function missing(needs: Need[], pg: Pg | null, pgtap: boolean): string | null {
  const why: string[] = [];
  const db = needs.includes('postgres');
  if (db && !pg) why.push('PostgreSQL 16 (Docker Desktop, PG_BIN or GO_SHIP_LOCAL_PG_URL)');
  if (db && pg && pg.major !== 16 && !anyMajor)
    why.push(`PostgreSQL 16 (found ${pg.major}; --pg-any runs on it, without parity)`);
  if (pg && needs.includes('pgtap') && !pgtap) why.push('the pgTAP extension on the test server');
  if (needs.includes('psql') && !onPath('psql', ['--version'], withPgPath(process.env, pg)))
    why.push('psql');
  if (needs.includes('php') && !onPath('php', ['-v'])) why.push('PHP 8.4 (pdo_pgsql, pgsql)');
  if (needs.includes('composer') && !onPath('composer')) why.push('Composer 2');
  return why.length ? `missing: ${why.join('; ')}` : null;
}

async function runJob(
  root: string,
  need: (typeof JOBS)[number],
  pg: Pg | null,
  admin: Sql | null,
  pgtap: boolean,
) {
  const { job, needs } = need;
  const log = join(logs, `${job}.log`);
  writeFileSync(log, `# job ${job}\n`);
  const why = missing(needs, pg, pgtap);
  if (why) return results.push({ job, status: 'BLOCKED', why, secs: 0, log });
  for (const o of OUTPUTS[job] ?? []) rmSync(join(root, o), { recursive: true, force: true });
  let db: LocalDb | null = null;
  if (needs.includes('postgres') && pg && admin) {
    const name = `goship_test_${job}`; // generated suites wipe only a database named *test*
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.unsafe(`create database ${name}`);
    db = { ...pg, name, url: urlFor(pg, name) };
  }
  const runnerTemp = join(tmpdir(), `goship-ci-${job}-${process.pid}`).replace(/\\/g, '/');
  mkdirSync(runnerTemp, { recursive: true });
  const t = Date.now();
  const failed: string[] = [];
  const base = withPgPath({ ...process.env, RUNNER_TEMP: runnerTemp, CI: 'true' }, pg);
  for (const step of jobSteps(root, job)) {
    const label = step.name ?? step.run ?? step.uses ?? '';
    if (!step.run || (failed.length && !step.always)) continue;
    const skip = skipReason(step);
    if (skip) {
      console.log(`\n· [${job}] not run here: "${label}" (${skip})`);
      continue;
    }
    if (step.run.includes('${{'))
      throw new Error(`ci.yml step "${label}" uses a GitHub expression`);
    console.log(`\n▶ [${job}] ${label}`);
    const vars = { ...jobEnv(root, job), ...step.env };
    const env = { ...base, ...(db ? localEnv(vars, db, pg?.major ?? null) : vars) };
    const code = await runScript(bash!, step.run, { cwd: join(root, step.cwd ?? '.'), env, log });
    if (code) {
      failed.push(label);
      console.log(`✖ [${job}] failed: ${label}`);
    }
  }
  rmSync(runnerTemp, { recursive: true, force: true });
  const status = failed.length ? 'FAIL' : 'PASS';
  results.push({
    job,
    status,
    secs: (Date.now() - t) / 1000,
    log,
    why: failed.join('; ') || undefined,
  });
}

async function runAll(root: string) {
  if (quick) {
    for (const q of QUICK) {
      const log = join(logs, `quick-${q.label.split(' ')[0]}.log`);
      writeFileSync(log, '');
      const t = Date.now();
      const code = await runScript(bash!, q.cmd, { cwd: root, env: process.env, log });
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
    for (const j of jobs) await runJob(root, j, pg, admin, pgtap);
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
    await runAll(snap.dir);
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
