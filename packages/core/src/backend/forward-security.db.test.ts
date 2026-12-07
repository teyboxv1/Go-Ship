import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileBackendFiles } from './compile';
import { payloadOf } from './compile/pgtap-payload';
import { asUser, freshDb, uid, type Db } from './compile/test-db';
import { MUTATIONS } from './compile/test-mutations';
import { preC2D, PRIVILEGE_AUDIT_SQL } from './compile/test-privileges';
import { CONTRACT_COMPILER_VERSION } from './contract';
import { securityUpdateOfPack } from './pack/security';
import { compileSample } from './test-compile';
import { perfumeGrants, withConfirmedGrants } from './test-fixtures-grants';
import { securityUpdateOf, upgradeContract } from './upgrade';

/*
 * C2-D forward security migration (vulnerable before, protected after). A perfume store generated
 * by an earlier compiler (c1.b) is built from the migration it had then: the current one without
 * the C2-D privilege hardening, without linked-row checks, and with place_order copying an
 * unpublished perfume (the C2-C leak). The upgrade to the current compiler (no AI call) makes
 * revision 2 with a flagged security update; its migrations, applied to that same database, close
 * every hole while a live perfume can still be ordered. Nothing is patched automatically: the
 * database is unsafe until revision 2's migrations are applied.
 */

type C = BackendContractContent;
const OLD = 'c1.b';
const r1: C = {
  ...withConfirmedGrants(perfumeGrants, compileSample(perfumeGrants.sample)),
  compilerVersion: OLD,
};
const mutation = (id: string) => MUTATIONS.find((m) => m.id === id)!.apply;
const before = (sql: string) =>
  preC2D(mutation('linked-row')(mutation('unpublished-product')(sql)));
const migrations = (files: { path: string; content: string }[]) =>
  files
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));

const [U, LIVE, SECRET, AD] = [uid(1), uid(500), uid(501), uid(600)];

async function seed(db: Db) {
  await db.exec(`
    insert into auth.users (id) values ('${U}');
    insert into public.user_roles values ('${U}', 'Shopper');
    insert into public.perfumes (id, name, price, stock, published)
      values ('${LIVE}', 'Live', 100, 5, true), ('${SECRET}', 'Secret', 999, 5, false);
    insert into public.addresses (id, customer_id, city, street) values ('${AD}', '${U}', 'C', 'S');`);
}

const order = (c: C, perfume: string) => {
  const op = c.operations.find((o) => o.id === 'placeOrder')!;
  const payload = payloadOf(c, op, 1, (e) =>
    e === 'Perfume' ? perfume : e === 'Address' ? AD : null,
  );
  return `select public.place_order('${JSON.stringify(payload)}'::jsonb) as o`;
};
const audit = async (db: Db) =>
  (await db.query<{ problem: string }>(PRIVILEGE_AUDIT_SQL)).rows.map((r) => r.problem);
const truncate = (db: Db) => asUser(db, U, 'truncate public.perfumes cascade');

describe('C2-D forward security migration: vulnerable before, protected after', () => {
  const { content: r2, securityUpdate } = upgradeContract(r1, 1);
  const rev1 = { revision: 1, contract: r1, held: [] };

  it('the upgrade is a new revision with a flagged security update (never silent)', () => {
    expect(r2.compilerVersion).toBe(CONTRACT_COMPILER_VERSION);
    expect(securityUpdate?.fromRevision).toBe(1);
    const lines = securityUpdateOf(r2)!.changes.join('\n');
    expect(lines).toMatch(/TRUNCATE/);
    expect(lines).toMatch(/unless the caller may read that row/);
    expect(lines).toMatch(/unpublished or hidden product can no longer be ordered/);
    const files = compileBackendFiles(r2, 2, [rev1]).map((f) => f.path);
    const u = securityUpdateOfPack(r2, [r1], files)!;
    expect(u.changes.some((x) => /TRUNCATE/.test(x))).toBe(true);
  });

  it('a current-compiler contract gets no compiler notes', () => {
    expect(upgradeContract(r2, 2).securityUpdate).toBeNull();
  });

  it('the old database leaks; revision 2 migrations close it; a live perfume still sells', async () => {
    const db = await freshDb();
    for (const f of migrations(compileBackendFiles(r1, 1))) await db.exec(before(f.content));
    await seed(db);
    // Vulnerable before: the unpublished perfume's price is copied into an order, TRUNCATE works.
    const leak = await asUser(db, U, order(r1, SECRET));
    expect(leak).toMatchObject({ rows: [{}] });
    expect(JSON.stringify(leak)).toContain('999');
    expect(await truncate(db)).not.toHaveProperty('error');
    expect(await audit(db)).toContain('authenticated may truncate perfumes');

    // Protected after: the shopper (or their admin) applies revision 2's migrations.
    for (const f of migrations(compileBackendFiles(r2, 2, [rev1]))) await db.exec(f.content);
    expect(await asUser(db, U, order(r2, SECRET))).toEqual({
      error: expect.stringMatching(/Not found: a Perfume/),
    });
    expect(await truncate(db)).toEqual({ error: expect.stringMatching(/permission denied/) });
    expect(await audit(db)).toEqual([]);
    // Positive control: the protection is not a blanket refusal.
    const ok = await asUser(db, U, order(r2, LIVE));
    expect(ok).toMatchObject({ rows: [{}] });
    expect(JSON.stringify(ok)).toContain('100');
    await db.close();
  }, 120_000);
});
