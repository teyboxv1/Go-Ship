import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { Db } from '../runtime/db';

/**
 * The production database (any managed Postgres: Neon, Supabase Postgres, RDS…). Connect as the
 * app's own limited user (`goship/database/app-user.sql`), never as the database owner.
 */
export function createDb(url = process.env.DATABASE_URL): Db {
  if (!url) throw new Error('DATABASE_URL is not set (see .env.example)');
  // Money and counts are whole numbers in the API: Postgres sends bigint as text by default.
  const types = { bigint: { to: 20, from: [20], parse: Number, serialize: String } };
  return drizzle(postgres(url, { max: 10, types })) as unknown as Db;
}
