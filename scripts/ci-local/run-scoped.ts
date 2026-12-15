// A scoped run: the plan's checks, one after another, with bash in the LF snapshot (as the full
// run does). Checks that need PostgreSQL get the run's own disposable PostgreSQL 16 server and a
// fresh database, with the same variables as ci.yml's C0 step (TEST_DATABASE_URL,
// GO_SHIP_REQUIRE_PG). A failing check does not stop the others: the evidence lists every result.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { runScript } from './exec';
import { startPostgres, urlFor, type Pg } from './postgres';
import type { Check } from './scope-plan';
import { withWorkers, type WorkerChoice } from './workers';

export interface CheckResult {
  id: string;
  label: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED' | 'MANUAL';
  secs: number;
  log?: string;
  why?: string;
}

export interface ScopedCtx {
  root: string;
  logs: string;
  bash: string;
  workers: WorkerChoice;
  anyMajor: boolean;
  /** Registers a cleanup that must also run on Ctrl+C; returns the function that runs it once. */
  owe(fn: () => void): () => void;
}

async function database(pg: Pg, anyMajor: boolean): Promise<{ url: string; major: number }> {
  const admin = postgres(urlFor(pg, 'postgres'), { onnotice: () => {} });
  try {
    const [v] = await admin`select current_setting('server_version_num')::int / 10000 as major`;
    const major = Number(v?.major);
    if (major !== 16 && !anyMajor)
      throw new Error(`PostgreSQL 16 required (found ${major}; --pg-any runs without parity)`);
    const name = 'goship_test_scoped'; // test helpers wipe only databases named *test*
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.unsafe(`create database ${name}`);
    return { url: urlFor(pg, name), major };
  } finally {
    await admin.end();
  }
}

export async function runScoped(x: ScopedCtx, checks: Check[]): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  let pg: Pg | null = null;
  let db: { url: string; major: number } | null = null;
  let stopPg = () => {};
  try {
    for (const [i, c] of checks.entries()) {
      if (c.manual) {
        results.push({
          id: c.id,
          label: c.label,
          status: 'MANUAL',
          secs: 0,
          why: 'agent must verify in a browser and record it',
        });
        continue;
      }
      if (c.blocked) {
        results.push({ id: c.id, label: c.label, status: 'BLOCKED', secs: 0, why: c.blocked });
        console.log(`\n■ BLOCKED ${c.label}: ${c.blocked}`);
        continue;
      }
      const t = Date.now();
      const env: NodeJS.ProcessEnv = { ...process.env, CI: 'true' };
      if (c.pg) {
        try {
          if (!pg) {
            const started = await startPostgres(x.root, { anyMajor: x.anyMajor });
            if (!started)
              throw new Error('no server (Docker Desktop, PG_BIN or GO_SHIP_LOCAL_PG_URL)');
            stopPg = x.owe(() => started.stop());
            db = await database(started, x.anyMajor);
            pg = started;
            console.log(`PostgreSQL ${db.major} via ${started.kind}`);
          }
        } catch (e) {
          const why = `PostgreSQL 16 unavailable: ${(e as Error).message}`;
          results.push({ id: c.id, label: c.label, status: 'BLOCKED', secs: 0, why });
          continue;
        }
        Object.assign(env, { TEST_DATABASE_URL: db!.url, GO_SHIP_REQUIRE_PG: String(db!.major) });
      }
      const log = join(
        x.logs,
        `scoped-${String(i + 1).padStart(2, '0')}-${c.id.replace(/[^\w-]+/g, '_')}.log`,
      );
      writeFileSync(log, `# ${c.label}\n`);
      console.log(`\n▶ ${c.label}`);
      const code = await runScript(x.bash, c.cmd, {
        cwd: x.root,
        env: withWorkers(env, x.workers),
        log,
      });
      const secs = (Date.now() - t) / 1000;
      results.push({ id: c.id, label: c.label, status: code ? 'FAIL' : 'PASS', secs, log });
      if (code) console.log(`✖ failed: ${c.label}`);
    }
  } finally {
    stopPg();
  }
  return results;
}
