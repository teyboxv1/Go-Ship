import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { Db } from '../server/runtime/db';

const MIGRATIONS = join(import.meta.dirname, '..', 'server', 'db', 'migrations');

/** Runs SQL text (one or several statements) on the test database. */
export interface RawDb {
  exec: (text: string) => Promise<void>;
  /** The first row of a one-statement query. */
  one: (text: string) => Promise<Record<string, unknown> | undefined>;
  close: () => Promise<void>;
}

/**
 * A fresh database with the migrations applied. PGlite (Postgres in memory) by default; set
 * TEST_DATABASE_URL to run on a real Postgres — its database name must contain "test", because
 * the schema is wiped first.
 */
export async function openDatabase(): Promise<{ raw: RawDb; db: Db }> {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const sqlText = files.map((f) => readFileSync(join(MIGRATIONS, f), 'utf8'));
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    if (!/test/i.test(new URL(url).pathname))
      throw new Error('TEST_DATABASE_URL must point to a test database');
    const client = postgres(url, { max: 1, onnotice: () => {} });
    await client.unsafe('drop schema if exists public cascade; create schema public;');
    for (const s of sqlText) await client.unsafe(s);
    const raw: RawDb = {
      exec: async (text) => void (await client.unsafe(text)),
      one: async (text) => (await client.unsafe(text))[0] as Record<string, unknown> | undefined,
      close: () => client.end(),
    };
    return { raw, db: drizzlePostgres(client) as unknown as Db };
  }
  const pg = await PGlite.create({ extensions: { btree_gist } });
  for (const s of sqlText) await pg.exec(s);
  const raw: RawDb = {
    exec: async (text) => void (await pg.exec(text)),
    one: async (text) => (await pg.query<Record<string, unknown>>(text)).rows[0],
    close: () => pg.close(),
  };
  return { raw, db: drizzlePglite(pg) as unknown as Db };
}
