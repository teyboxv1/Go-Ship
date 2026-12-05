import type { BackendContractContent, ContractEntity, ContractField } from '@go-ship/schemas';
import { compileBackendFiles, supabaseSql } from '../compile';
import { freshDb, uid, type Db } from '../compile/test-db';
import { compileSample } from '../test-compile';
import { barber } from '../test-fixtures';
import type { Rev } from './types';

/*
 * Three revisions of the barber backend for the migration tests (tests only):
 * r2 adds a column, a unique name, a status value and a table; r3 makes the column required.
 */

type C = BackendContractContent;
const r1: C = compileSample(barber);

const text = (name: string, column: string, nullable: boolean): ContractField => ({
  name,
  column,
  nullable,
  unique: false,
  pii: false,
  serverOnly: false,
  staffOnly: false,
  notes: '',
  type: 'text',
});

const mapEntity = (c: C, name: string, f: (e: ContractEntity) => ContractEntity): C => ({
  ...c,
  entities: c.entities.map((e) => (e.name === name ? f(e) : e)),
});

const review = (c: C): ContractEntity => {
  const b = c.entities.find((e) => e.name === 'Barber')!;
  return {
    ...b,
    name: 'Review',
    table: 'reviews',
    description: '',
    checks: [],
    uniques: [],
    exclusions: [],
    fields: [b.fields[0]!, { ...text('stars', 'stars', false), type: 'int' }],
  };
};

/** r1 → r2 → r3 of any barber contract (any stack): the same changes every migration test uses. */
export function revisionsOf(r1: C): [C, C, C] {
  let r2 = mapEntity(r1, 'Appointment', (e) => ({
    ...e,
    fields: [
      ...e.fields.map((f) =>
        f.column === 'status' ? { ...f, enumValues: [...(f.enumValues ?? []), 'no_show'] } : f,
      ),
      text('note', 'note', true),
    ],
  }));
  r2 = mapEntity(r2, 'Barber', (e) => ({
    ...e,
    fields: e.fields.map((f) => (f.column === 'name' ? { ...f, unique: true } : f)),
  }));
  r2 = {
    ...r2,
    entities: [...r2.entities, review(r2)],
    // The new column can be filled by whoever books (r3 makes it required).
    operations: r2.operations.map((o) =>
      o.effect === 'create' && o.entities[0] === 'Appointment'
        ? { ...o, input: [...o.input, 'note'] }
        : o,
    ),
  };
  const r3 = mapEntity(r2, 'Appointment', (e) => ({
    ...e,
    fields: e.fields.map((f) => (f.column === 'note' ? { ...f, nullable: false } : f)),
  }));
  return [r1, r2, r3];
}

const [, r2, r3] = revisionsOf(r1);

export const REVS = { r1, r2, r3 };
const rev = (revision: number, contract: C): Rev => ({ revision, contract, held: [] });
const all = [rev(1, r1), rev(2, r2), rev(3, r3)];

/** The Supabase files of revision `n`'s pack (with every earlier revision as history). */
export function packOf(n: 1 | 2 | 3) {
  const files = compileBackendFiles(all[n - 1]!.contract, n, all.slice(0, n - 1));
  const file = (suffix: string) => {
    const f = files.find((x) => x.path.endsWith(suffix));
    if (!f) throw new Error(`no file ${suffix}`);
    return f.content;
  };
  /** The migrations in the order a migration tool runs them (by file name). */
  const ordered = files
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
  return { files, file, ordered };
}

export async function push(db: Db, n: 1 | 2 | 3) {
  for (const f of packOf(n).ordered) await db.exec(f.content);
}

export const ledger = async (db: Db) =>
  (
    await db.query<{ revision: number; kind: string }>(
      'select revision, kind from public.goship_revisions order by revision',
    )
  ).rows.map((r) => `${r.revision} ${r.kind}`);

export const [CUST, BARBER_ID, APPT] = [uid(1), uid(100), uid(200)];

/** A database with one barber and one appointment, built by `build`. */
export async function seeded(build: (db: Db) => Promise<void>) {
  const db = await freshDb();
  await build(db);
  await db.exec(`insert into auth.users (id) values ('${CUST}');
    insert into public.barbers (id, name) values ('${BARBER_ID}', 'Sami');
    insert into public.appointments (id, barber_id, starts_at, ends_at, customer_id, status)
      values ('${APPT}', '${BARBER_ID}', now(), now() + interval '30 min', '${CUST}', 'pending');`);
  return db;
}

/** A database built before C: the r1 SQL applied as a legacy full migration (no ledger). */
export const legacyR1 = (db: Db) => db.exec(supabaseSql(r1)).then(() => undefined);

export const checks = (results: { rows: Record<string, unknown>[] }[]) =>
  Object.fromEntries(
    results
      .flatMap((r) => r.rows)
      .filter((r) => 'check' in r)
      .map((r) => [r.check, Number(r.found)]),
  );
