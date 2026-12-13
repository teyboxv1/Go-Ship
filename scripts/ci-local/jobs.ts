// What each GitHub job needs locally, and the only steps the local runner does not execute.
// Every other script step of the job is run exactly as written in ci.yml.

/**
 * Steps that only make sense on a GitHub runner, with the reason. Matched on the step name, or on
 * the script for unnamed steps. Anything not listed here runs.
 */
import type { Step } from './workflow';

export const GITHUB_ONLY: { name?: string; run?: string; why: string }[] = [
  { run: 'pnpm install --frozen-lockfile', why: 'run once at the start of the local run' },
  {
    name: 'Install pgTAP in the Postgres container',
    why: 'the local server must already have pgTAP (checked before the job)',
  },
  { name: 'Composer cache folder', why: 'GitHub cache setup; Composer uses its own local cache' },
];

/** Output folders each job writes; deleted before the job so no stale artifact is reused. */
export const OUTPUTS: Record<string, string[]> = {
  check: [],
  postgres: ['backend-samples-out'],
  typescript: ['.tmp-ts'],
  laravel: ['.tmp-laravel'],
};

/** The security evidence each job writes (ci.yml uploads it); kept in .ci-local/. */
export const EVIDENCE: Record<string, string> = {
  postgres: 'backend-samples-out/security-evidence.json',
  typescript: '.tmp-ts/security-evidence.json',
  laravel: '.tmp-laravel/run/security-evidence.json',
};

/** Jobs in GitHub order, with their local needs. */
export type Need = 'postgres' | 'pgtap' | 'psql' | 'bash' | 'php' | 'composer';

export const JOBS: { job: string; needs: Need[] }[] = [
  { job: 'check', needs: [] },
  { job: 'postgres', needs: ['postgres', 'pgtap', 'psql', 'bash'] },
  { job: 'typescript', needs: ['postgres', 'bash'] },
  { job: 'laravel', needs: ['postgres', 'psql', 'bash', 'php', 'composer'] },
];

/** `--quick`: fast feedback only (no database server, no generated backends). */
export const QUICK = [
  { label: 'typecheck', cmd: 'pnpm typecheck' },
  { label: 'lint', cmd: 'pnpm lint' },
  {
    label: 'unit tests (no *.db.test.ts)',
    cmd: "npx vitest run --exclude '**/*.db.test.ts' --exclude '**/node_modules/**' --exclude 'packages/content/src/backend/runtime/**'",
  },
];

export const skipReason = (step: Step) =>
  GITHUB_ONLY.find((s) => (s.name ? s.name === step.name : !step.name && s.run === step.run))?.why;

/**
 * The job's environment with every database setting pointed at the local server. Keys are taken
 * from the workflow (job and step env) so a new database variable cannot be silently dropped.
 */
export interface LocalDb {
  url: string;
  host: string;
  port: number;
  user: string;
  password: string;
  name: string;
}

export function localEnv(
  env: Record<string, string>,
  db: LocalDb,
  pgMajor: number | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (k === 'TEST_DATABASE_URL') out[k] = db.url;
    else if (k === 'GO_SHIP_REQUIRE_PG') out[k] = String(pgMajor ?? v);
    else if (k === 'PGHOST' || k === 'DB_HOST') out[k] = db.host;
    else if (k === 'PGPORT' || k === 'DB_PORT') out[k] = String(db.port);
    else if (k === 'PGUSER' || k === 'DB_USERNAME') out[k] = db.user;
    else if (k === 'PGPASSWORD' || k === 'DB_PASSWORD') out[k] = db.password;
    else if (k === 'PGDATABASE' || k === 'DB_DATABASE') out[k] = db.name;
    else if (/localhost|127\.0\.0\.1|:5432/.test(v))
      throw new Error(
        `ci.yml env ${k}=${v} points at GitHub's database service: map it in jobs.mjs`,
      );
    else out[k] = v;
  }
  if (env.PGHOST || env.DB_HOST) out.PGPORT = String(db.port); // psql needs the port too
  return out;
}
