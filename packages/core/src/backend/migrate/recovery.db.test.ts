import { backendContent, findToolProfile } from '@go-ship/content';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { supabaseSql } from '../compile';
import { securityDropSql, securityUpdatePlan } from '../compile/security-update';
import { asUser, freshDb, testEngine, uid, type Db } from '../compile/test-db';
import { buildBackendPack } from '../pack';
import { upgradeContract } from '../upgrade';
import { readContractContent } from '../versions';
import { ledger, packOf, push, seeded } from './test-revisions';

/*
 * T-MIG-1 case 10 and D2 (rollback), and the C0 compatibility scenarios T-MIG-SEC B and C
 * (scenario A — b5.4 without the update — is security-update.db.test.ts; D and E are T-MIG-1).
 */

const security = async (db: Db) => ({
  policies: (
    await db.query(
      `select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2`,
    )
  ).rows,
  functions: (
    await db.query(
      `select p.oid::regprocedure::text as f, p.proacl::text as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1`,
    )
  ).rows,
  grants: (
    await db.query(
      `select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') order by 1, 2, 3`,
    )
  ).rows,
});

describe(`rollback, D2 (${testEngine()})`, () => {
  it('10. rollback r2: reversible structure removed, data columns kept, access unchanged; roll forward again', async () => {
    const db = await seeded((d) => push(d, 1));
    await push(db, 2);
    const before = await security(db);
    await db.exec(packOf(2).file('goship/rollback/r2.sql'));
    expect(await ledger(db)).toEqual(['1 baseline']);
    expect(await security(db)).toEqual(before); // never restores or removes access
    await db.exec(`insert into public.barbers (name) values ('Sami')`); // unique removed
    const note = await db.query(
      `select 1 from information_schema.columns where table_name = 'appointments' and column_name = 'note'`,
    );
    expect(note.rows).toHaveLength(1); // data column kept
    await expect(db.exec(packOf(2).file('goship/rollback/r2.sql'))).rejects.toThrow(
      /runs only at r2/,
    );
    await db.exec(`delete from public.barbers where name = 'Sami' and id <> '${uid(100)}'`);
    await push(db, 2); // re-apply after rollback
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
    expect(await security(db)).toEqual(before); // roll forward restores nothing looser either
    await db.close();
  }, 120_000);

  it('a revision installed by its baseline has nothing earlier to roll back to', async () => {
    const db = await freshDb();
    await push(db, 2);
    await expect(db.exec(packOf(2).file('goship/rollback/r2.sql'))).rejects.toThrow(
      /installed as baseline/,
    );
    await db.close();
  }, 120_000);
});

// ---------------------------------------------------------------- C0 scenarios on barber

const FIX = join(__dirname, '..', '__fixtures__');
const json = (p: string) => readContractContent(JSON.parse(readFileSync(join(FIX, p), 'utf8')));
const [custA, custB, barberU] = [uid(1), uid(2), uid(3)];
const APPT = uid(201);

function upgrade(stored: ReturnType<typeof json>) {
  const { content } = upgradeContract(stored, 1);
  const pack = buildBackendPack({
    contract: content,
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: 'C0',
    revision: 2,
    previous: [{ ...stored, revision: 1 }],
  });
  const file = (s: string) => pack.files.find((f) => f.path.endsWith(s))!.content;
  return { content, file };
}

async function legacy(build: string) {
  const db = await freshDb();
  await db.exec(build);
  await db.exec(`insert into auth.users (id) values ('${custA}'), ('${custB}'), ('${barberU}');
    insert into public.user_roles (user_id, role) values ('${barberU}', 'Barber');
    insert into public.barbers (id, name) values ('${uid(100)}', 'Sami');
    insert into public.appointments (id, barber_id, starts_at, ends_at, customer_id, status)
      values ('${APPT}', '${uid(100)}', now(), now() + interval '30 min', '${custA}', 'pending');`);
  return db;
}

async function migrate(db: Db, file: (s: string) => string) {
  await db.exec(file('goship/adopt/r1.sql'));
  await db.exec(file('_goship_r2.sql'));
  await db.exec(file('_goship_r2_baseline.sql'));
  expect(await ledger(db)).toEqual(['1 adopted', '2 delta']);
}

const sees = async (db: Db, user: string, sql: string) => {
  const r = await asUser(db, user, sql);
  return !('error' in r) && Math.max(r.count, r.rows.length) > 0;
};

async function contained(db: Db) {
  const fns = (
    await db.query<{ n: string }>(
      `select proname as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'`,
    )
  ).rows.map((r) => r.n);
  expect(fns).not.toContain('confirm_appointment');
  expect(
    await sees(
      db,
      barberU,
      `update public.appointments set starts_at = now() where id = '${APPT}'`,
    ),
  ).toBe(false);
  expect(await sees(db, barberU, `delete from public.appointments where id = '${APPT}'`)).toBe(
    false,
  );
  expect(await sees(db, custA, `select * from public.appointments where id = '${APPT}'`)).toBe(
    true,
  );
  expect(await sees(db, custB, `select * from public.appointments where id = '${APPT}'`)).toBe(
    false,
  );
}

describe(`T-MIG-SEC C0 compatibility (${testEngine()})`, () => {
  it('B. b5.4 with the C0 security update already applied: the delta cleanup re-runs safely', async () => {
    const stored = json('b5.4/barber.contract.json');
    const { content, file } = upgrade(stored);
    const db = await legacy(readFileSync(join(FIX, 'b5.4/barber.migration.sql'), 'utf8'));
    // What the C0 file `_backend_contract_security.sql` ran (the same block, refactored into C).
    await db.exec(securityDropSql(securityUpdatePlan(content, [{ ...stored, revision: 1 }])!));
    await migrate(db, file);
    await contained(db);
    const before = await security(db);
    await db.exec(file('_goship_r2.sql')); // already applied: does nothing
    expect(await security(db)).toEqual(before);
    await db.close();
  }, 120_000);

  it('C. built from b5.5 (C0 compiler): adopted at r1, then the delta; contained access throughout', async () => {
    const stored = json('b5.5/barber.supabase.contract.json');
    const { file } = upgrade(stored);
    const db = await legacy(supabaseSql(stored));
    await migrate(db, file);
    await contained(db);
    await db.close();
  }, 120_000);

  it('rollback after the security delta never restores the removed function or rules', async () => {
    const stored = json('b5.4/barber.contract.json');
    const { file } = upgrade(stored);
    const db = await legacy(readFileSync(join(FIX, 'b5.4/barber.migration.sql'), 'utf8'));
    await migrate(db, file);
    const after = await security(db);
    await db.exec(file('goship/rollback/r2.sql'));
    expect(await ledger(db)).toEqual(['1 adopted']);
    expect(await security(db)).toEqual(after);
    await contained(db);
    await db.close();
  }, 120_000);
});
