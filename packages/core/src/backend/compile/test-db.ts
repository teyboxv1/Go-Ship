import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import type { BackendContractContent } from '@go-ship/schemas';
import { compileBackendFiles } from '.';
import { PGTAP_SHIM, POSTGRES_TEST_SHIM } from './test-shims';

/* Shared PGlite harness for the C0 database tests (tests only). */

export async function freshDb() {
  const db = await PGlite.create({ extensions: { btree_gist } });
  await db.exec(POSTGRES_TEST_SHIM);
  await db.exec(PGTAP_SHIM);
  return db;
}

export type Db = Awaited<ReturnType<typeof freshDb>>;

/** The migration and the pgTAP suite of a contract (pgtap comes from the shim). */
export function sqlOf(c: BackendContractContent) {
  const [migration, tests] = compileBackendFiles(c);
  return {
    migration: migration!.content,
    tests: tests!.content.replace('create extension if not exists pgtap;', ''),
  };
}

/** TAP lines (`ok 3 - …` / `not ok …`) from every statement's rows. */
export async function tap(db: Db, sql: string): Promise<string[]> {
  const results = await db.exec(sql);
  return results
    .flatMap((r) => r.rows.flatMap((row) => Object.values(row)))
    .filter((v): v is string => typeof v === 'string' && /^(not )?ok\b/.test(v));
}

/**
 * Runs `sql` as a caller through the API role (`anon`, or `authenticated` with the user's id) in
 * a transaction that is always rolled back, so each probe starts from the seeded rows. Returns
 * the rows of the last statement, or the error message.
 */
export async function asUser(
  db: Db,
  user: string | null,
  sql: string,
): Promise<{ rows: Record<string, unknown>[]; count: number } | { error: string }> {
  const who = user
    ? `set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true);`
    : 'set local role anon;';
  try {
    const r = await db.exec(`begin; ${who} ${sql}; `);
    const last = r.at(-1)!;
    await db.exec('rollback');
    return { rows: last.rows as Record<string, unknown>[], count: last.affectedRows ?? 0 };
  } catch (e) {
    await db.exec('rollback').catch(() => undefined);
    return { error: (e as Error).message };
  }
}

export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
