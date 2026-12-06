import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './migrations';

export type Db = DatabaseSync;

/** Opens (or creates) the database and applies pending migrations. Use ':memory:' in tests. */
export function openDatabase(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY)');
  const row = db.prepare('SELECT MAX(version) AS v FROM _migrations').get() as { v: number | null };
  const current = row.v ?? 0;
  MIGRATIONS.slice(current).forEach((sql, i) => {
    db.exec('BEGIN');
    db.exec(sql);
    db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(current + i + 1);
    db.exec('COMMIT');
  });
  return db;
}

/** Opens an existing database read-only, without migrating it (diagnostics over a user's data). */
export const openDatabaseReadOnly = (path: string): Db =>
  new DatabaseSync(path, { readOnly: true });
