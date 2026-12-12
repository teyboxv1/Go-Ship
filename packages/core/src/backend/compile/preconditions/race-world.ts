import type { BackendContractContent } from '@go-ship/schemas';
import postgres from 'postgres';
import { SUPABASE_DEFAULTS } from '../../test-fixtures-bypass';
import { sqlOf } from '../test-db';
import { POSTGRES_TEST_SHIM } from '../test-shims';
import { WORLD } from './test-world';

/*
 * Two (plus one watching) real connections on a fresh database with the review world (tests only;
 * Postgres 16 in CI via TEST_DATABASE_URL — PGlite has one connection, so it never stands in).
 */

export type Conn = postgres.Sql;
export const url = process.env.TEST_DATABASE_URL;

export interface Race {
  a: Conn;
  b: Conn;
  /** Runs SQL in the connection's open transaction, as `user` (null: the table owner). */
  as: (x: Conn, user: string | null, sql: string) => Promise<unknown>;
  /** How many statements of this database wait on a lock now. */
  waiting: () => Promise<number>;
  one: (sql: string) => Promise<unknown>;
}

export async function race(
  c: BackendContractContent,
  extra: string,
  run: (r: Race) => Promise<void>,
  mutate: (sql: string) => string = (x) => x,
): Promise<void> {
  const admin = postgres(url!, { max: 1, onnotice: () => undefined });
  const name = `goship_pre_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await admin.unsafe(`create database ${name}`);
  const target = new URL(url!);
  target.pathname = `/${name}`;
  const open = () => postgres(target.toString(), { max: 1, onnotice: () => undefined });
  const [a, b, w] = [open(), open(), open()];
  try {
    await a.unsafe('create extension if not exists btree_gist');
    await a.unsafe(POSTGRES_TEST_SHIM).simple();
    await a.unsafe(SUPABASE_DEFAULTS).simple();
    await a.unsafe(mutate(sqlOf(c).migration)).simple();
    await a.unsafe(`${WORLD}; ${extra}`).simple();
    const as = (x: Conn, user: string | null, sql: string) =>
      x
        .unsafe(
          user
            ? `set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true); ${sql}; reset role;`
            : sql,
        )
        .simple();
    const waiting = async () =>
      Number(
        (
          await w.unsafe(
            `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
          )
        )[0]!.n,
      );
    const one = async (sql: string) => Object.values((await w.unsafe(sql))[0] ?? {})[0];
    await run({ a, b, as, waiting, one });
  } finally {
    await Promise.all([a.end(), b.end(), w.end()]);
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.end();
  }
}

/** Settles to the error code (or 'ok'), so a pending call can be awaited later. */
export const outcome = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string; message?: string }) => `${e.code ?? ''} ${e.message ?? ''}`.trim(),
  );

/** Waits until `n` statements wait on a lock (a blocked call is really blocked), at most 5 s. */
export async function blocked(r: Race, n = 1) {
  for (let i = 0; i < 100; i++) {
    if ((await r.waiting()) >= n) return true;
    await new Promise((res) => setTimeout(res, 50));
  }
  return false;
}
