import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import type { BackendContractContent } from '@go-ship/schemas';
import postgres from 'postgres';
import { compileBackendFiles } from '.';
import { PGTAP_SHIM, POSTGRES_TEST_SHIM } from './test-shims';

/*
 * Shared harness for the C0 database tests (tests only). PGlite by default; with
 * TEST_DATABASE_URL set (CI `postgres` job), every test gets its own fresh database on that
 * real Postgres server, dropped on close.
 */

type Row = Record<string, unknown>;
export interface Db {
  exec(sql: string): Promise<{ rows: Row[]; affectedRows?: number }[]>;
  query<T = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows?: number }>;
  close(): Promise<void>;
}

/** Which engine the database tests run on (asserted in CI so a fallback cannot go unnoticed). */
export const testEngine = () => (process.env.TEST_DATABASE_URL ? 'postgres' : 'pglite');

export async function freshDb(): Promise<Db> {
  const db = process.env.TEST_DATABASE_URL
    ? await serverDb(process.env.TEST_DATABASE_URL)
    : await PGlite.create({ extensions: { btree_gist } });
  await db.exec(POSTGRES_TEST_SHIM);
  await db.exec(PGTAP_SHIM);
  return db;
}

/** A new database on a real server, one connection (so `begin` … `rollback` share it). */
async function serverDb(url: string): Promise<Db> {
  if (!/test/.test(new URL(url).pathname))
    throw new Error('TEST_DATABASE_URL must name a test database');
  const name = `goship_c0_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const admin = postgres(url, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`create database ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const sql = postgres(target.toString(), { max: 1, onnotice: () => undefined });
  await sql.unsafe('create extension if not exists btree_gist');
  const shape = (r: postgres.RowList<Row[]>) => ({ rows: [...r] as Row[], affectedRows: r.count });
  return {
    async exec(text) {
      const res = (await sql.unsafe(text).simple()) as unknown as
        postgres.RowList<Row[]>[] | postgres.RowList<Row[]>;
      // One statement gives one result; several give a list of results.
      const list =
        res.length > 0 && Array.isArray(res[0])
          ? (res as postgres.RowList<Row[]>[])
          : [res as postgres.RowList<Row[]>];
      return list.map(shape);
    },
    async query<T = Row>(text: string, params: unknown[] = []) {
      const r = await sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return { rows: [...r] as T[], affectedRows: r.count };
    },
    async close() {
      await sql.end();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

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
