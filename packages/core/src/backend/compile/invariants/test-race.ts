import type { BackendContractContent } from '@go-ship/schemas';
import postgres from 'postgres';
import { fixtureRows } from '../pgtap';
import { sqlOf } from '../test-db';
import { POSTGRES_TEST_SHIM } from '../test-shims';

/*
 * Two real connections on one fresh database (tests only; CI Postgres 16 via TEST_DATABASE_URL).
 * PGlite has one connection, so it never stands in for these (plan §10.5).
 */

export type Conn = postgres.Sql;
export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';

export async function twoConnections(
  c: BackendContractContent,
  run: (a: Conn, b: Conn, ids: Map<string, string>) => Promise<void>,
  extra = '',
) {
  const url = process.env.TEST_DATABASE_URL!;
  const admin = postgres(url, { max: 1, onnotice: () => undefined });
  const name = `goship_race_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await admin.unsafe(`create database ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const a = postgres(target.toString(), { max: 1, onnotice: () => undefined });
  const b = postgres(target.toString(), { max: 1, onnotice: () => undefined });
  try {
    await a.unsafe('create extension if not exists btree_gist');
    await a.unsafe(POSTGRES_TEST_SHIM).simple();
    await a.unsafe(sqlOf(c).migration).simple();
    if (extra) await a.unsafe(extra).simple();
    const { ids, setup } = fixtureRows(c);
    await a.unsafe(setup.join('\n')).simple();
    await run(a, b, ids);
  } finally {
    await a.end();
    await b.end();
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.end();
  }
}

/** The outcome of a statement: 'ok', or its SQLSTATE. */
export const outcome = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string }) => e.code ?? 'error',
  );

/**
 * A races B: both open a transaction, A writes first (and holds its locks), B's write starts and
 * must wait; A commits; B's outcome is returned. `write` runs inside the open transaction.
 */
export async function race(
  a: Conn,
  b: Conn,
  write: (x: Conn, who: 'a' | 'b') => Promise<unknown>,
): Promise<[string, string]> {
  await a.unsafe('begin');
  await b.unsafe('begin');
  const first = await outcome(write(a, 'a'));
  const second = outcome(write(b, 'b'));
  // Give B time to reach A's lock before A commits (B blocks; it must not finish first).
  await new Promise((r) => setTimeout(r, 300));
  await a.unsafe(first === 'ok' ? 'commit' : 'rollback');
  const got = await second;
  await b.unsafe(got === 'ok' ? 'commit' : 'rollback');
  return [first, got];
}

/** Calls a Go Ship function as a signed-in user inside the caller's open transaction. */
export async function asUser(x: Conn, user: string, sql: string, params: unknown[] = []) {
  await x.unsafe('set local role authenticated');
  await x.unsafe(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
  const out = await x.unsafe(sql, params as postgres.ParameterOrJSON<never>[]);
  await x.unsafe('reset role');
  return out;
}
