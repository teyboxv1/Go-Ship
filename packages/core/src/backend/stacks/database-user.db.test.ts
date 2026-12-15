import { describe, expect, it } from 'vitest';
import { freshDb, type Db } from '../compile/test-db';
import { signUpRolesSql } from '../compile/sign-up-sql';
import { SUPABASE_IDENTITY } from '../compile/identity';
import { applySignUpRoles } from '../decisions/sign-up';
import { OWNER } from '../decisions/test-decide';
import { toolLibrary } from '../test-fixtures-toollib';
import { databaseUserFile } from './database-user';
import { typescriptSql } from './typescript/migration';

/*
 * Output quality F-01 and F-08 on a real database: a new account gets the decided roles in the same
 * transaction, also when the app runs as the limited user, who can give nobody a role itself.
 */

const decided = applySignUpRoles(
  { ...toolLibrary(), revision: 1 },
  { projectId: 'p', revision: 1, roles: ['Borrower', 'Tool owner'] },
  OWNER,
).content;
const ID = '00000000-0000-4000-8000-000000000001';
const addUser = (n: string) =>
  `insert into public.users (id, name, email) values ('${n}', 'New', '${n}@example.test')`;
const LEDGER = 'create table if not exists public.goship_revisions (revision integer)';

async function refused(db: Db, sql: string): Promise<boolean> {
  return db.exec(sql).then(
    () => false,
    (e: unknown) => /permission denied|must be owner/.test(String(e)),
  );
}

describe('own-server database', () => {
  it('the app user adds an account with its roles, and cannot give roles or change tables', async () => {
    const db = await freshDb();
    await db.exec(typescriptSql(decided));
    await db.exec(LEDGER);
    const file = databaseUserFile().content;
    await db.exec(file);
    await db.exec(file); // Safe to run again after a later migration.
    await db.exec('set role app_user');
    await db.exec(addUser(ID));
    const roles = await db.query<{ role: string }>('select role from public.user_roles order by 1');
    expect(roles.rows.map((r) => r.role)).toEqual(['Borrower', 'Tool owner']);
    for (const sql of [
      `insert into public.user_roles (user_id, role) values ('${ID}', 'Admin')`,
      `update public.user_roles set role = 'Admin'`,
      'delete from public.goship_revisions',
      'create table public.mine (id int)',
      'drop table public.tools',
      'alter table public.tools disable trigger all',
    ])
      expect(await refused(db, sql), sql).toBe(true);
    await db.exec('reset role');
    await db.close();
  }, 60_000);

  it('an empty decision takes the trigger away again', async () => {
    const db = await freshDb();
    await db.exec(typescriptSql(decided));
    await db.exec(typescriptSql({ ...decided, signUp: { ...decided.signUp!, roles: [] } }));
    await db.exec(addUser(ID));
    expect((await db.query('select 1 from public.user_roles')).rows).toEqual([]);
    await db.close();
  }, 60_000);

  it('Supabase: a registered person gets the roles, an anonymous visitor does not', async () => {
    const db = await freshDb();
    await db.exec(`
      alter table auth.users add column if not exists is_anonymous boolean not null default false;
      create table public.user_roles (user_id uuid, role text, primary key (user_id, role));
    `);
    await db.exec(signUpRolesSql(decided, SUPABASE_IDENTITY));
    await db.exec(`insert into auth.users (id, is_anonymous) values ('${ID}', true)`);
    expect((await db.query('select 1 from public.user_roles')).rows).toHaveLength(0);
    await db.exec(`insert into auth.users (id) values ('00000000-0000-4000-8000-000000000002')`);
    expect((await db.query('select 1 from public.user_roles')).rows).toHaveLength(2);
    await db.close();
  }, 60_000);
});
