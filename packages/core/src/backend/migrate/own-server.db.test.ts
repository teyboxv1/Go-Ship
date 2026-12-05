import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import type { BackendFile } from '../compile';
import { freshDb, testEngine, type Db } from '../compile/test-db';
import { typescriptSql } from '../stacks/typescript/migration';
import { laravelSql } from '../stacks/laravel/migrations';
import { emitterFor } from '../stacks';
import { APPT, BARBER_ID, CUST, ledger, REVS, securitySnapshot } from './test-revisions';
import type { Rev } from './types';

/*
 * T-MIG-1 for the own-server stacks (C1 checkpoint C): the TypeScript and Laravel migration files,
 * run in the order their tool runs them, on a real database (PGlite locally, Postgres 16 in CI).
 * Laravel is driven through its generated classes: the SQL each `up()` reads, in class-name order,
 * and on rollback the file each `down()` reads, newest first (what `migrate:rollback` does).
 */

type C = BackendContractContent;
type Stack = 'typescript' | 'laravel';
const N = [1, 2, 3] as const;

const own = (c: C, stack: Stack): C => ({
  ...c,
  target: stack,
  operations: c.operations.map((o) => ({ ...o, transport: 'http' as const })),
});
const contracts = [REVS.r1, REVS.r2, REVS.r3];

function packOf(stack: Stack, n: 1 | 2 | 3): BackendFile[] {
  const history: Rev[] = contracts
    .slice(0, n - 1)
    .map((c, i) => ({ revision: i + 1, contract: own(c, stack), held: [] }));
  return emitterFor(stack)!.files(own(contracts[n - 1]!, stack), n, undefined, {
    history,
    held: [],
  });
}

const read = (files: BackendFile[], path: string) => {
  const f = files.find((x) => x.path === path);
  if (!f) throw new Error(`no file ${path}`);
  return f.content;
};

/** The SQL the stack's migration tool runs for this pack, in its order. */
function upFiles(stack: Stack, files: BackendFile[]): string[] {
  if (stack === 'typescript')
    return files
      .filter((f) => f.path.startsWith('server/db/migrations/') && f.path.endsWith('.sql'))
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => f.content);
  return laravelClasses(files).map((cls) => {
    const sql = /__DIR__\.'\/sql\/([^']+)'/.exec(cls.content)![1]!;
    return read(files, `database/migrations/sql/${sql}`);
  });
}

const laravelClasses = (files: BackendFile[]) =>
  files
    .filter((f) =>
      /^database\/migrations\/2000_01_01_\d+_goship_r\d+(_baseline)?\.php$/.test(f.path),
    )
    .sort((a, b) => a.path.localeCompare(b.path));

/** What `down()` of the newest Laravel class of this pack runs (or the TS rollback file). */
function downFile(stack: Stack, files: BackendFile[], k: number): string {
  if (stack === 'typescript') return read(files, `goship/rollback/r${k}.sql`);
  const cls = laravelClasses(files).find((f) => f.path.endsWith(`_goship_r${k}.php`))!;
  const path = /base_path\('([^']+)'\)/.exec(cls.content)?.[1];
  expect(path, 'the delta class rolls back through the rollback file').toBe(
    `goship/rollback/r${k}.sql`,
  );
  return read(files, path!);
}

async function deploy(db: Db, stack: Stack, n: 1 | 2 | 3) {
  for (const sql of upFiles(stack, packOf(stack, n))) await db.exec(sql);
}

async function seededDb(stack: Stack, build: (db: Db) => Promise<void>) {
  const db = await freshDb();
  if (stack === 'laravel')
    // The runtime's own uuid users migration runs before Go Ship's (Laravel's 0001_… file).
    await db.exec('create table public.users (id uuid primary key, name text, email text);');
  await build(db);
  await db.exec(`insert into public.users (id, name, email) values ('${CUST}', 'C', 'c@example.test');
    insert into public.barbers (id, name) values ('${BARBER_ID}', 'Sami');
    insert into public.appointments (id, barber_id, starts_at, ends_at, customer_id, status)
      values ('${APPT}', '${BARBER_ID}', now(), now() + interval '30 min', '${CUST}', 'pending');`);
  return db;
}

const legacySql = (stack: Stack) =>
  stack === 'typescript' ? typescriptSql(own(REVS.r1, stack)) : laravelSql(own(REVS.r1, stack));

for (const stack of ['typescript', 'laravel'] as const)
  describe(`T-MIG-1 own server: ${stack} (${testEngine()})`, () => {
    it('r1 deployed with data → r2 → r3 in order, re-runs are no-ops, then rolled back newest first', async () => {
      const db = await seededDb(stack, (d) => deploy(d, stack, 1));
      expect(await ledger(db)).toEqual(['1 baseline']);
      await deploy(db, stack, 2);
      await deploy(db, stack, 2);
      expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
      await expect(db.exec(`insert into public.barbers (name) values ('Sami')`)).rejects.toThrow(
        /unique|duplicate/,
      );
      await expect(deploy(db, stack, 3)).rejects.toThrow(/empty values/); // note must be filled
      await db.exec(`update public.appointments set note = 'ok'`);
      await deploy(db, stack, 3);
      expect(await ledger(db)).toEqual(['1 baseline', '2 delta', '3 delta']);
      for (const n of N) await deploy(db, stack, n); // every pack again: nothing changes
      expect(await ledger(db)).toEqual(['1 baseline', '2 delta', '3 delta']);

      const atR3 = await securitySnapshot(db);
      expect(Number(atR3.public_grants)).toBe(0);
      await expect(db.exec(downFile(stack, packOf(stack, 3), 2))).rejects.toThrow(
        /runs only at r2/,
      );
      await db.exec(downFile(stack, packOf(stack, 3), 3));
      await db.exec(downFile(stack, packOf(stack, 3), 2));
      expect(await ledger(db)).toEqual(['1 baseline']);
      await db.exec(`insert into public.barbers (name) values ('Sami')`); // unique removed
      const row = await db.query(`select note from public.appointments where id = '${APPT}'`);
      expect(row.rows).toEqual([{ note: 'ok' }]); // data column and data kept
      expect(await securitySnapshot(db)).toEqual(atR3); // recovery changed no access

      await expect(deploy(db, stack, 3)).rejects.toThrow('repeated (name)'); // guard: names
      expect(await ledger(db)).toEqual(['1 baseline']);
      await db.exec(`delete from public.barbers where id <> '${BARBER_ID}'`);
      await deploy(db, stack, 3); // roll forward
      expect(await ledger(db)).toEqual(['1 baseline', '2 delta', '3 delta']);
      expect(await securitySnapshot(db)).toEqual(atR3);
      await db.close();
    }, 120_000);

    it('no skipping, and a database built before C is refused until adopted', async () => {
      const skip = await seededDb(stack, (d) => deploy(d, stack, 1));
      const onlyR3 = packOf(stack, 3).find((f) => f.path.endsWith('_goship_r3.sql'))!;
      await expect(skip.exec(onlyR3.content)).rejects.toThrow(/no skipping/);
      await skip.close();

      const legacy = await seededDb(stack, (d) => d.exec(legacySql(stack)).then(() => undefined));
      await expect(deploy(legacy, stack, 2)).rejects.toThrow(/adopt/);
      await legacy.exec(read(packOf(stack, 2), 'goship/adopt/r1.sql'));
      await deploy(legacy, stack, 2);
      expect(await ledger(legacy)).toEqual(['1 adopted', '2 delta']);
      await legacy.close();
    }, 120_000);
  });
