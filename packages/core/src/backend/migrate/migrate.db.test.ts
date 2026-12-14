import { describe, expect, it } from 'vitest';
import { freshDb, tap, testEngine } from '../compile/test-db';
import { compilePgTap } from '../compile';
import {
  APPT,
  BARBER_ID,
  checks,
  ledger,
  legacyR1,
  packOf,
  push,
  REVS,
  seeded,
} from './test-revisions';

/*
 * T-MIG-1 (C1 checkpoint C): the ordered migration path on a real database (PGlite locally,
 * Postgres 16 in CI). Fresh installs, chained upgrades, re-runs, no skipping, databases built
 * before C (adoption), foreign histories, data preconditions.
 */

const pgtapOk = async (db: Awaited<ReturnType<typeof freshDb>>, n: 1 | 2 | 3) => {
  const c = n === 1 ? REVS.r1 : n === 2 ? REVS.r2 : REVS.r3;
  // The suite seeds its own rows and counts them: start it from empty tables.
  await db.exec('delete from public.appointments; delete from public.barbers;');
  const lines = await tap(
    db,
    // C3-E: revision n's suite, which also checks the ledger is at n.
    compilePgTap(c, n).sql.replace('create extension if not exists pgtap;', ''),
  );
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.filter((l) => l.startsWith('not ok'))).toEqual([]);
};

describe(`T-MIG-1 (${testEngine()})`, () => {
  it('1. fresh install of r1: the baseline installs it and records it', async () => {
    const db = await freshDb();
    await push(db, 1);
    expect(await ledger(db)).toEqual(['1 baseline']);
    await pgtapOk(db, 1);
    await db.close();
  }, 120_000);

  it('2. fresh install from the r2 pack: the delta does nothing, the baseline installs r2', async () => {
    const db = await freshDb();
    await push(db, 2);
    expect(await ledger(db)).toEqual(['2 baseline']);
    await pgtapOk(db, 2);
    await db.close();
  }, 120_000);

  it('3. r1 deployed with data → r2 pack: the delta migrates it, rows kept, r2 tests pass', async () => {
    const db = await seeded((d) => push(d, 1));
    await push(db, 2);
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
    const row = await db.query(`select note, status from public.appointments where id = '${APPT}'`);
    expect(row.rows).toEqual([{ note: null, status: 'pending' }]);
    await db.exec(`update public.appointments set status = 'no_show' where id = '${APPT}'`);
    await expect(db.exec(`insert into public.barbers (name) values ('Sami')`)).rejects.toThrow(
      /unique|duplicate/,
    );
    await pgtapOk(db, 2);
    await db.close();
  }, 120_000);

  it('4. re-running every file is safe: nothing changes the second time', async () => {
    const db = await seeded((d) => push(d, 1));
    await push(db, 2);
    await push(db, 2);
    await push(db, 1);
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
    await db.close();
  }, 120_000);

  it('5. r1 deployed, r3 requested: the pack carries r2 and r3 and the ledger walks both', async () => {
    const db = await seeded((d) => push(d, 1));
    await db.exec(`update public.appointments set status = 'pending'`); // no data issue
    await expect(push(db, 3)).rejects.toThrow(/empty values/); // r3 needs note filled (case 9)
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
    await db.exec(`update public.appointments set note = 'ok'`);
    await push(db, 3);
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta', '3 delta']);
    await pgtapOk(db, 3);
    await db.close();
  }, 120_000);

  it('6. no skipping: a database at r1 cannot take the r3 delta alone', async () => {
    const db = await seeded((d) => push(d, 1));
    await expect(db.exec(packOf(3).file('_goship_r3.sql'))).rejects.toThrow(/needs r2/);
    expect(await ledger(db)).toEqual(['1 baseline']);
    await db.close();
  }, 120_000);

  it('7. a database built before C is refused until adopted; installed.sql tells which revision it is', async () => {
    const db = await seeded(legacyR1);
    const p = packOf(2);
    await expect(db.exec(p.file('_goship_r2.sql'))).rejects.toThrow(/adopt/);
    await expect(db.exec(p.file('_goship_r2_baseline.sql'))).rejects.toThrow(/adopt/);
    const seen = (await db.exec(p.file('goship/preflight/installed.sql')))
      .flatMap((r) => r.rows)
      .filter((r) => 'missing' in r)
      .map((r) => `r${r.revision} missing ${r.missing} different ${r.different}`);
    expect(seen[0]).toBe('r1 missing 0 different 0');
    expect(seen[1]).toMatch(/^r2 missing [1-9]/);
    await expect(db.exec(p.file('goship/adopt/r2.sql'))).rejects.toThrow(/does not match r2/);
    await db.exec(p.file('goship/adopt/r1.sql'));
    await expect(db.exec(p.file('goship/adopt/r1.sql'))).rejects.toThrow(
      /already has a Go Ship ledger/,
    );
    await push(db, 2);
    expect(await ledger(db)).toEqual(['1 adopted', '2 delta']);
    await db.close();
  }, 120_000);

  it('8. a ledger from another contract history (other fingerprint) is refused', async () => {
    const db = await seeded((d) => push(d, 1));
    await db.exec(`update public.goship_revisions set fingerprint = 'feedfeedfeedfeed'`);
    await expect(db.exec(packOf(2).file('_goship_r2.sql'))).rejects.toThrow(/another structure/);
    expect(await ledger(db)).toEqual(['1 baseline']);
    await db.close();
  }, 120_000);

  it('9. data the change does not allow: the preflight counts it, the delta stops, nothing changes', async () => {
    const db = await seeded((d) => push(d, 1));
    await db.exec(`insert into public.barbers (name) values ('Sami')`); // a repeated name
    const p = packOf(2);
    expect(checks(await db.exec(p.file('goship/preflight/r2.sql')))).toMatchObject({
      'barbers: (name) becomes unique': 1,
    });
    await expect(db.exec(p.file('_goship_r2.sql'))).rejects.toThrow(/repeated \(name\)/);
    expect(await ledger(db)).toEqual(['1 baseline']);
    const cols = await db.query(
      `select 1 from information_schema.columns where table_name = 'appointments' and column_name = 'note'`,
    );
    expect(cols.rows).toEqual([]); // the whole delta rolled back
    await db.exec(`update public.barbers set name = 'Sami 2' where id <> '${BARBER_ID}'`);
    expect(
      checks(await db.exec(p.file('goship/preflight/r2.sql')))['barbers: (name) becomes unique'],
    ).toBe(0);
    await db.exec(p.file('_goship_r2.sql'));
    expect(await ledger(db)).toEqual(['1 baseline', '2 delta']);
    await db.close();
  }, 120_000);
});
