// One GitHub job, run locally: every script step of ci.yml in order (a failed step stops the job,
// except `if: always()` steps), on this machine — or, when this machine lacks the job's tools and
// the test database runs in Docker, inside the job container (docker/ci-job), step for step.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type postgres from 'postgres';
import { startJobContainer, type JobContainer } from './docker';
import { onPath, runScript } from './exec';
import { EVIDENCE, OUTPUTS, localEnv, skipReason, type LocalDb, type Need } from './jobs';
import { urlFor, type Pg } from './postgres';
import type { Result } from './report';
import { jobEnv, jobSteps } from './workflow';
import { withWorkers, type WorkerChoice } from './workers';

export interface JobCtx {
  root: string;
  commit: string;
  logs: string;
  bash: string;
  pg: Pg | null;
  admin: ReturnType<typeof postgres> | null;
  pgtap: boolean;
  anyMajor: boolean;
  /** vitest worker cap for every step (workers.ts): keeps PGlite workers within RAM. */
  workers: WorkerChoice;
  /** Registers a cleanup that must also run on Ctrl+C; returns the function that runs it once. */
  owe(fn: () => void): () => void;
}

export const withPgPath = (env: NodeJS.ProcessEnv, pg: Pg | null): NodeJS.ProcessEnv =>
  pg?.binDir ? { ...env, PATH: `${pg.binDir}${delimiter}${env.PATH ?? env.Path ?? ''}` } : env;

/** What the database side lacks (never fixable by the job container). */
function dbMissing(x: JobCtx, needs: Need[]): string[] {
  const why: string[] = [];
  if (!needs.includes('postgres')) return why;
  if (!x.pg) why.push('PostgreSQL 16 (Docker Desktop, PG_BIN or GO_SHIP_LOCAL_PG_URL)');
  else if (x.pg.major !== 16 && !x.anyMajor)
    why.push(`PostgreSQL 16 (found ${x.pg.major}; --pg-any runs on it, without parity)`);
  if (x.pg && needs.includes('pgtap') && !x.pgtap)
    why.push('the pgTAP extension on the test server');
  return why;
}

/** What this machine lacks to run the job's steps itself. */
function toolsMissing(x: JobCtx, needs: Need[]): string[] {
  const why: string[] = [];
  if (needs.includes('psql') && !onPath('psql', ['--version'], withPgPath(process.env, x.pg)))
    why.push('psql');
  if (needs.includes('php') && !onPath('php', ['-v'])) why.push('PHP 8.4 (pdo_pgsql, pgsql)');
  if (needs.includes('composer') && !onPath('composer')) why.push('Composer 2');
  return why;
}

async function database(x: JobCtx, job: string): Promise<LocalDb | null> {
  if (!x.pg || !x.admin) return null;
  const name = `goship_test_${job}`; // generated suites wipe only a database named *test*
  await x.admin.unsafe(`drop database if exists ${name} with (force)`);
  await x.admin.unsafe(`create database ${name}`);
  return { ...x.pg, name, url: urlFor(x.pg, name) };
}

export async function runJob(x: JobCtx, job: string, needs: Need[]): Promise<Result> {
  const log = join(x.logs, `${job}.log`);
  writeFileSync(log, `# job ${job}\n`);
  const blocked = (why: string[]) => ({
    job,
    status: 'BLOCKED' as const,
    why: `missing: ${why.join('; ')}`,
    secs: 0,
    log,
  });
  const dbWhy = dbMissing(x, needs);
  if (dbWhy.length) return blocked(dbWhy);
  const toolWhy = toolsMissing(x, needs);
  if (toolWhy.length && !x.pg?.docker)
    return blocked([...toolWhy, '(or Docker, to run the job in a container)']);
  for (const o of OUTPUTS[job] ?? []) rmSync(join(x.root, o), { recursive: true, force: true });
  const db = needs.includes('postgres') ? await database(x, job) : null;
  const t = Date.now();
  let box: JobContainer | null = null;
  let unbox = () => {};
  if (toolWhy.length && x.pg?.docker) {
    console.log(`\n▶ [${job}] in the job container (this machine lacks: ${toolWhy.join(', ')})`);
    const d = x.pg.docker;
    box = await startJobContainer(d.bin, x.root, x.commit, d.network, {
      cwd: x.root,
      env: process.env,
      log,
    });
    if (!box)
      return {
        job,
        status: 'FAIL',
        why: 'the job container could not start',
        secs: (Date.now() - t) / 1000,
        log,
      };
    const made = box;
    unbox = x.owe(() => made.remove());
  }
  const runnerTemp = join(tmpdir(), `goship-ci-${job}-${process.pid}`).replace(/\\/g, '/');
  mkdirSync(runnerTemp, { recursive: true });
  const dropTemp = x.owe(() => rmSync(runnerTemp, { recursive: true, force: true }));
  const failed: string[] = [];
  for (const step of jobSteps(x.root, job)) {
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
    const vars = { ...jobEnv(x.root, job), ...step.env };
    let code: number;
    if (box && db && x.pg?.docker) {
      const inner = { ...db, host: x.pg.docker.host, port: x.pg.docker.port };
      const env = withWorkers(
        {
          ...localEnv(vars, { ...inner, url: urlFor({ ...x.pg, ...inner }, db.name) }, 16),
          RUNNER_TEMP: '/tmp',
          CI: 'true',
        },
        x.workers,
      );
      writeFileSync(log, `\n$ (job container) ${step.run.split('\n').join('\n  ')}\n`, {
        flag: 'a',
      });
      code = await box.exec(step.run, step.cwd ?? '.', env, { cwd: x.root, env: process.env, log });
    } else {
      const base = withPgPath({ ...process.env, RUNNER_TEMP: runnerTemp, CI: 'true' }, x.pg);
      const env = withWorkers(
        { ...base, ...(db ? localEnv(vars, db, x.pg?.major ?? null) : vars) },
        x.workers,
      );
      code = await runScript(x.bash, step.run, { cwd: join(x.root, step.cwd ?? '.'), env, log });
    }
    if (code) {
      failed.push(label);
      console.log(`✖ [${job}] failed: ${label}`);
    }
  }
  // Keep the security evidence the job wrote (GitHub uploads it as an artifact).
  const evidence = EVIDENCE[job];
  const kept = join(x.logs, `${job}-security-evidence.json`);
  if (evidence && box) box.copyOut(evidence, kept);
  else if (evidence && existsSync(join(x.root, evidence)))
    copyFileSync(join(x.root, evidence), kept);
  unbox();
  dropTemp();
  const secs = (Date.now() - t) / 1000;
  return {
    job,
    status: failed.length ? 'FAIL' : 'PASS',
    secs,
    log,
    why: failed.join('; ') || undefined,
  };
}
