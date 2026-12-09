import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { typescriptSql } from '../../stacks/typescript/migration';
import { compileSample } from '../../test-compile';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { grove, workflow } from '../../test-fixtures-unfamiliar';
import { compileBackendFiles } from '..';
import { copyRow, USER_A, USER_B } from '../pgtap-fixtures';
import { fixtureRows } from '../pgtap';
import { asUser, freshDb, sqlOf, testEngine, type Db } from '../test-db';

/*
 * T-INV-4 (C3-B): the write paths around typed database rules, on a real database (Postgres 16 in
 * CI). A Go Ship function (security definer) still moves a state legally; a signed-in user writing
 * the table directly cannot; the own-server SQL enforces the same rules; and an existing database
 * gets the rules through the next migration delta (refused while rows break them) and loses them
 * on rollback.
 */

type C = BackendContractContent;
const B = USER_B;
const idOf = (c: C, entity: string) => fixtureRows(c).ids.get(entity)!;

async function seeded(c: C): Promise<Db> {
  const db = await freshDb();
  await db.exec(sqlOf(c).migration);
  await db.exec(fixtureRows(c).setup.join('\n'));
  return db;
}

const status = async (db: Db, id: string) =>
  (await db.query<{ status: string }>(`select status from public.tasks where id = '${id}'`)).rows[0]
    ?.status;

describe(`T-INV-4 write paths of typed rules (${testEngine()})`, () => {
  it('workshop transition: the RPC moves legally; direct and illegal moves are refused', async () => {
    const c = compileSample(typedSample(workshop));
    const db = await seeded(c);
    const task = idOf(c, 'Task');
    // The owner path (what submitReview would do; it stays held in C3-B): todo → review is legal.
    await db.exec(`update public.tasks set status = 'review' where id = '${task}'`);
    // A signed-in member cannot move it by writing the column, even along a legal move.
    const direct = await asUser(
      db,
      B,
      `update public.tasks set status = 'done' where id = '${task}'`,
    );
    expect('error' in direct).toBe(true);
    expect(await status(db, task)).toBe('review');
    // Through its operation (complete_task, security definer) the legal move succeeds (the probe
    // is rolled back afterwards: the function returns the row it moved).
    const rpc = await asUser(db, B, `select public.complete_task('{"id": "${task}"}'::jsonb) as r`);
    expect(rpc).not.toHaveProperty('error');
    expect('rows' in rpc && (rpc.rows[0]?.r as { status: string }).status).toBe('done');
    await db.exec(`update public.tasks set status = 'done' where id = '${task}'`);
    // An illegal move is refused on every path, the table owner's included.
    await expect(
      db.exec(`update public.tasks set status = 'todo' where id = '${task}'`),
    ).rejects.toThrow(/goship:INV-1 goship:INV-3: tasks.status cannot move from done to todo/);
    await db.close();
  }, 120_000);

  it('workflow immutable versions: no path updates, deletes or truncates them', async () => {
    const c = compileSample(typedSample(workflow));
    const db = await seeded(c);
    const v = idOf(c, 'DocumentVersion');
    for (const sql of [
      `update public.document_versions set id = id where id = '${v}'`,
      `delete from public.document_versions where id = '${v}'`,
      'truncate public.document_versions cascade',
    ])
      await expect(db.exec(sql)).rejects.toThrow(/goship:INV-1/);
    await db.close();
  }, 120_000);

  it('own-server SQL (TypeScript/Laravel identity) carries the same triggers and checks', async () => {
    const c = { ...compileSample(typedSample(workshop)), target: 'typescript' as const };
    const db = await freshDb();
    await db.exec(typescriptSql(c));
    const e = c.entities.find((x) => x.name === 'Task')!;
    const ids = fixtureRows(c).ids;
    // Own servers keep users in public.users (Better Auth / Laravel), not auth.users.
    const users = `insert into public.users (id, name, email) values ('${USER_A}', 'A', 'a@test.local'), ('${USER_B}', 'B', 'b@test.local');`;
    const rows = fixtureRows(c).setup.filter((x) => !/auth\.users|user_roles/.test(x));
    await db.exec([users, ...rows].join('\n'));
    await db.exec(copyRow(e, ids.get('Task')!, '00000000-0000-4000-8099-000000000001', {}));
    await expect(
      db.exec(
        `update public.tasks set status = 'done' where id = '00000000-0000-4000-8099-000000000001'`,
      ),
    ).rejects.toThrow(/cannot move from todo to done/);
    await db.exec(
      `update public.tasks set status = 'review' where id = '00000000-0000-4000-8099-000000000001'`,
    );
    await expect(db.exec('update public.seats set "left" = -1')).rejects.toThrow(
      /seats_left_range_rule/,
    );
    await db.close();
  }, 120_000);

  it('grove r1 → r2 (typed): the delta adds the partial unique; refused while two pledges are active; rollback drops it', async () => {
    const r1 = compileSample(grove);
    const r2 = compileSample(typedSample(grove));
    const r1Files = compileBackendFiles(r1, 1, []);
    const r2Files = compileBackendFiles(r2, 2, [{ revision: 1, contract: r1, held: [] }]);
    const migrations = (fs: typeof r2Files) =>
      fs
        .filter((f) => f.path.startsWith('supabase/migrations/'))
        .sort((a, b) => a.path.localeCompare(b.path));
    const db = await freshDb();
    for (const f of migrations(r1Files)) await db.exec(f.content);
    await db.exec(fixtureRows(r1).setup.join('\n'));
    const pledge = r1.entities.find((e) => e.name === 'Pledge')!;
    const p1 = idOf(r1, 'Pledge');
    const p2 = '00000000-0000-4000-8099-000000000002';
    await db.exec(
      `update public.pledges set status = 'active' where id = '${p1}'; ${copyRow(pledge, p1, p2, { status: `'active'` })}`,
    );
    const index = `select to_regclass('public.pledges_sapling_id_when_status_key') is not null as present`;
    const present = async () => (await db.query<{ present: boolean }>(index)).rows[0]!.present;
    const ledger = async () =>
      (await db.query<{ n: number }>('select max(revision) as n from public.goship_revisions'))
        .rows[0]!.n;

    let failed = '';
    for (const f of migrations(r2Files))
      await db.exec(f.content).catch((e: Error) => (failed ||= e.message));
    expect(failed).toMatch(/Go Ship INV-1: existing pledges rows break the rule/);
    expect(await ledger()).toBe(1);
    expect(await present()).toBe(false);

    await db.exec(`update public.pledges set status = 'lapsed' where id = '${p2}'`);
    for (const f of migrations(r2Files)) await db.exec(f.content);
    expect(await ledger()).toBe(2);
    expect(await present()).toBe(true);
    await expect(
      db.exec(`update public.pledges set status = 'active' where id = '${p2}'`),
    ).rejects.toThrow(/duplicate key/);

    await db.exec(r2Files.find((f) => f.path === 'goship/rollback/r2.sql')!.content);
    expect(await ledger()).toBe(1);
    expect(await present()).toBe(false);
    // The rows are untouched by the rollback; roll forward again once the data allows it.
    for (const f of migrations(r2Files)) await db.exec(f.content);
    expect(await present()).toBe(true);
    await db.close();
  }, 180_000);
});
