import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { Db } from '../runtime/db';

/** The production database (any managed Postgres: Neon, Supabase Postgres, RDS…). */
export function createDb(url = process.env.DATABASE_URL): Db {
  if (!url) throw new Error('DATABASE_URL is not set (see .env.example)');
  return drizzle(postgres(url, { max: 10 })) as unknown as Db;
}
