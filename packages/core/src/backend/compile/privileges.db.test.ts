import { describe, expect, it } from 'vitest';
import { packOf, push } from '../migrate/test-revisions';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { marketplaceSellers } from '../test-fixtures-seller';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { freshDb, sqlOf, testEngine, type Db } from './test-db';
import { preC2D, PRIVILEGE_AUDIT_SQL } from './test-privileges';

/*
 * C2-D Supabase privilege hardening on a real database (PGlite locally, Postgres 16 in CI), with
 * Supabase's default privileges (the test shim grants the API roles ALL on new objects in
 * public). TRUNCATE ignores row-level security, so a remaining grant is a hole even though no
 * HTTP endpoint issues it: the audit reads the catalog, not the API.
 */

const audit = async (db: Db) =>
  (await db.query<{ problem: string }>(PRIVILEGE_AUDIT_SQL)).rows.map((r) => r.problem);

const CONTRACTS = [
  ...[...SAMPLES, marketplaceSellers, ...UNFAMILIAR].map((s) => ({
    name: s.name,
    c: compileSample(s),
  })),
  ...GRANT_FIXTURES.map((fx) => ({
    name: fx.name,
    c: withConfirmedGrants(fx, compileSample(fx.sample)),
  })),
];

describe(`C2-D privilege hardening (${testEngine()})`, () => {
  for (const { name, c } of CONTRACTS)
    it(`${name}: fresh install and re-run leave the API roles no extra privilege`, async () => {
      const db = await freshDb();
      const { migration } = sqlOf(c);
      await db.exec(migration);
      expect(await audit(db)).toEqual([]);
      await db.exec(migration);
      expect(await audit(db)).toEqual([]);
      await db.close();
    }, 120_000);

  it('a database migrated before C2-D keeps TRUNCATE until its next delta takes it back', async () => {
    // A re-run of an applied revision is a no-op (ledger): only a new revision's delta re-applies
    // access, which is how an existing project receives the hardening.
    const db = await freshDb();
    for (const f of packOf(1).ordered) await db.exec(preC2D(f.content));
    const before = await audit(db);
    expect(before).toContain('anon may truncate appointments');
    expect(before).toContain('authenticated may truncate barbers');
    expect(before).toContain('anon may write appointments');
    // The hole is real although no HTTP endpoint issues TRUNCATE: RLS does not apply to it.
    await db.exec(`insert into public.barbers (name) values ('Sami');`);
    const emptied = await db.exec(
      `begin; set local role authenticated; truncate public.barbers cascade; reset role; select count(*)::int as n from public.barbers; rollback;`,
    );
    expect(emptied.at(-2)!.rows).toEqual([{ n: 0 }]);
    await push(db, 2);
    expect(await audit(db)).toEqual([]);
    await expect(
      db.exec(`begin; set local role authenticated; truncate public.barbers cascade;`),
    ).rejects.toThrow(/permission denied/);
    await db.exec('rollback');
    await db.close();
  }, 120_000);

  it('versioned migrations: r1 baseline then the r2 delta keep the hardening', async () => {
    const db = await freshDb();
    await push(db, 1);
    expect(await audit(db)).toEqual([]);
    await push(db, 2);
    expect(await audit(db)).toEqual([]);
    await db.close();
  }, 120_000);
});
