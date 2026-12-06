/**
 * Reads every stored Backend Contract row of a local Go Ship database with the current composed
 * reader (v1 → v2), read-only: the database is opened read-only and no migration runs.
 * Usage: npx tsx scripts/contract-reader-pass.ts <path/to/go-ship.db>
 */
import { readStoredContract } from '../packages/core/src';
import { openDatabaseReadOnly } from '../packages/db/src';

const path = process.argv[2];
if (!path) throw new Error('Usage: contract-reader-pass.ts <go-ship.db>');
const db = openDatabaseReadOnly(path);
const rows = db
  .prepare(
    'SELECT project_id AS p, revision AS r, json FROM backend_contracts ORDER BY project_id, revision',
  )
  .all() as { p: string; r: number; json: string }[];

const tally = new Map<string, number>();
const add = (k: string, by = 1) => tally.set(k, (tally.get(k) ?? 0) + by);
const failures: string[] = [];
for (const row of rows) {
  try {
    const raw = JSON.parse(row.json) as { version?: unknown };
    add(`stored v${String(raw.version)}`);
    const c = readStoredContract(raw);
    add('read ok');
    add('unresolved decisions', c.unresolved.length);
    for (const op of c.operations) add(`effect ${op.effect} (${op.effectSource})`);
    add(
      'effects differing from b5.5',
      c.validation.filter((f) => f.code === 'effect-differs-from-legacy').length,
    );
  } catch (e) {
    failures.push(`${row.p} r${row.r}: ${(e as Error).message.split('\n')[0]}`);
  }
}
db.close();
console.log(JSON.stringify({ rows: rows.length, ...Object.fromEntries(tally), failures }, null, 2));
