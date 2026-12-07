import type { BackendContractContent, BackendTarget } from '@go-ship/schemas';

/*
 * File names of the versioned migrations (C1 checkpoint C). Fixed, deterministic version ids:
 * `20000101` + the revision and a slot (0 = delta into the revision, 1 = its baseline), so that a
 * revision's delta always runs before its baseline, every legacy `NNNN_backend_contract` file sorts
 * first, and the same revision always gets the same name. No timestamps.
 */

export type MigrationStack = Exclude<BackendTarget, 'builtin'>;

/**
 * The contract model the generated files follow, recorded in the ledger. Contract v3 (C2) adds
 * grants; the files stay those of the v2 model (packs byte-identical) until confirmed grants
 * decide some access (C2-C staged activation): then the revision records model 3.
 */
export const COMPILED_CONTRACT_MODEL = 2;
export const GRANT_CONTRACT_MODEL = 3;

/** The model a revision's files follow: 3 once confirmed grants decide (or decided) access. */
export const compiledModel = (c: Pick<BackendContractContent, 'policies' | 'grantActivated'>) =>
  c.grantActivated?.length || c.policies.some((p) => p.grant !== undefined)
    ? GRANT_CONTRACT_MODEL
    : COMPILED_CONTRACT_MODEL;

/** The format of the files below (stamped in every header). */
export const MIGRATION_FORMAT = 'c1.c';

const six = (revision: number, slot: 0 | 1) => String(revision * 10 + slot).padStart(6, '0');

/** `20000101000020` for the delta into r2, `20000101000021` for the r2 baseline. */
export const versionId = (revision: number, slot: 0 | 1) => `20000101${six(revision, slot)}`;

const base = (revision: number, slot: 0 | 1) =>
  `goship_r${revision}${slot === 1 ? '_baseline' : ''}`;

/** The SQL file of a delta (slot 0) or baseline (slot 1), per stack. */
export function migrationPath(stack: MigrationStack, revision: number, slot: 0 | 1): string {
  const name = base(revision, slot);
  if (stack === 'supabase') return `supabase/migrations/${versionId(revision, slot)}_${name}.sql`;
  if (stack === 'typescript')
    return `server/db/migrations/${versionId(revision, slot)}_${name}.sql`;
  return `database/migrations/sql/2000_01_01_${six(revision, slot)}_${name}.sql`;
}

/** Laravel's migration class that runs the SQL file (its `down()` runs the rollback). */
export const laravelClassPath = (revision: number, slot: 0 | 1) =>
  `database/migrations/2000_01_01_${six(revision, slot)}_${base(revision, slot)}.php`;

export const preflightPath = (revision: number) => `goship/preflight/r${revision}.sql`;
export const INSTALLED_PATH = 'goship/preflight/installed.sql';
export const adoptPath = (revision: number) => `goship/adopt/r${revision}.sql`;
export const rollbackPath = (revision: number) => `goship/rollback/r${revision}.sql`;
export const recoveryPath = (revision: number) => `goship/recovery/r${revision}.md`;

/** Legacy names (before C) the installed-state inspection recognises. */
export const LEGACY_PATTERNS = ['%backend_contract%', '%goship%', '%go_ship%'];
