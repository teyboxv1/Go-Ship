import { sql, type SQL } from 'drizzle-orm';

/** The part of a Drizzle database the runtime uses (postgres-js in production, PGlite in tests). */
export interface Db {
  execute(query: SQL): Promise<unknown>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

export type Row = Record<string, unknown>;

/** Rows from either driver (postgres-js returns an array, PGlite returns `{ rows }`). */
export async function rows(db: Db, query: SQL): Promise<Row[]> {
  const result = await db.execute(query);
  if (Array.isArray(result)) return result as Row[];
  return ((result as { rows?: Row[] }).rows ?? []) as Row[];
}

/** A quoted SQL identifier (table or column name from the contract, never from the user). */
export const ident = (name: string): SQL => sql.raw('"' + name.replace(/"/g, '""') + '"');

/** Contract SQL with `{{user}}` placeholders, the viewer's id bound as a parameter. */
export function withUser(text: string, userId: string | null): SQL {
  const parts = text.split('{{user}}');
  const chunks: SQL[] = [];
  parts.forEach((part, i) => {
    chunks.push(sql.raw(part));
    if (i < parts.length - 1) chunks.push(sql`${userId}::uuid`);
  });
  return sql.join(chunks, sql.raw(''));
}
