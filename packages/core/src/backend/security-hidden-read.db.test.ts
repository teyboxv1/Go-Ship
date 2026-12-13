import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSecurityTap } from './compile/pgtap-security';
import { asUser, freshDb, sqlOf, tap, testEngine, uid } from './compile/test-db';
import { compileSample } from './test-compile';
import { perfume } from './test-fixtures';
import { perfumeGrants, withConfirmedGrants } from './test-fixtures-grants';
import { typedSample } from './test-fixtures-typed';
import { withoutHeld } from './validate/holds';

/*
 * Hidden-column reads (Supabase). Perfume's cost_price is staff-only: every perfume pack's column
 * grant leaves it out, so a shopper reading it is refused by Postgres (permission denied) while
 * the columns the grant gives still read. The generated security suite probes it, so a migration
 * whose select grant is widened to cost_price fails that suite's field-read assertion.
 */

const SHOPPER = uid(7);
const P1 = uid(700);

const PACKS: { name: string; c: BackendContractContent }[] = [
  { name: 'perfume', c: compileSample(perfume) },
  { name: 'perfume-typed', c: compileSample(typedSample(perfume)) },
  {
    name: 'perfume-grants',
    c: withConfirmedGrants(perfumeGrants, compileSample(perfumeGrants.sample)),
  },
];

const SEED = `
  insert into auth.users (id) values ('${SHOPPER}');
  insert into public.user_roles values ('${SHOPPER}', 'Shopper');
  insert into public.perfumes (id, name, price, stock, published, cost_price)
    values ('${P1}', 'Oud', 300, 5, true, 120);`;

/** The shipped migration with cost_price added to the perfumes select grant. */
const widened = (migration: string) => {
  const out = migration.replace(
    /(grant select \([^)]*)\) on public\."perfumes"/,
    '$1, "cost_price") on public."perfumes"',
  );
  expect(out).not.toBe(migration);
  return out;
};

async function loaded(migration: string) {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(SEED);
  return db;
}

describe(`hidden column perfumes.cost_price (${testEngine()})`, () => {
  for (const { name, c } of PACKS) {
    it(`${name}: a shopper may not select cost_price; granted columns still read`, async () => {
      const db = await loaded(sqlOf(withoutHeld(c)).migration);
      for (const who of [SHOPPER, null]) {
        const hidden = await asUser(db, who, `select cost_price from public.perfumes`);
        expect(hidden).toEqual({ error: expect.stringMatching(/permission denied/) });
        const shown = await asUser(db, who, `select id, name, price from public.perfumes`);
        expect(shown).toMatchObject({ rows: [{ id: P1, name: 'Oud' }] });
      }
      await db.close();
    }, 120_000);

    it(`${name}: the generated suite fails when the select grant includes cost_price`, async () => {
      const db = await loaded(widened(sqlOf(withoutHeld(c)).migration));
      // The widened grant really leaks the column… (as text: Postgres returns numeric as a string,
      // PGlite as a number).
      const leak = `select cost_price::text as cost_price from public.perfumes`;
      expect(await asUser(db, SHOPPER, leak)).toMatchObject({ rows: [{ cost_price: '120' }] });
      // …and the generated field-read probe of cost_price is what catches it.
      const sql = compileSecurityTap(c).sql.replace('create extension if not exists pgtap;', '');
      const failed = [...new Set((await tap(db, sql)).filter((l) => l.startsWith('not ok')))];
      expect(failed.length).toBeGreaterThan(0);
      expect(failed.every((l) => /\/field-read\] refuses: the column cost_price/.test(l))).toBe(
        true,
      );
      await db.close();
    }, 120_000);
  }
});
