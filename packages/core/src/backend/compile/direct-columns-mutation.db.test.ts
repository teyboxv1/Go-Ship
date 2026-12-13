import { describe, expect, it } from 'vitest';
import { writeColumns } from './grant-columns';
import { testEngine } from './test-db';
import {
  appNamed,
  asUser,
  baseRow,
  seeded,
  states,
  surface,
  tableRights,
  type Db,
} from './test-direct-db';

/*
 * R-D permission-widening mutations: each widens the write surface the way a regression would, and
 * the R-D checks must notice it, both in the privilege catalog (the access matrix) and in what the
 * real `authenticated` role can then do.
 */

const mismatches = async (db: Db, c: Parameters<typeof surface>[1]) =>
  (await surface(db, c)).filter((r) => r.granted.join() !== r.expected.join());

describe(`R-D widening mutations are caught (${testEngine()})`, () => {
  it('a table-level UPDATE grant (covers every column)', async () => {
    const { c } = states(appNamed('facility'))[0]!;
    const db = await seeded(c, 'grant update on public.reservations to authenticated;');
    expect(await tableRights(db, 'authenticated', 'UPDATE')).toEqual(['reservations']);
    expect((await mismatches(db, c)).map((r) => `${r.table}:${r.action}`)).toEqual([
      'reservations:update',
    ]);
    const r = await baseRow(db, 'reservations');
    const move = `update public.reservations set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' where id = '${r}'`;
    expect(await asUser(db, move)).toBe('rows:1');
    await db.close();
  }, 120_000);

  it('one undeclared column granted back (site_accesses.site_id)', async () => {
    for (const { c } of states(appNamed('facility'))) {
      const db = await seeded(
        c,
        `grant update ("site_id") on public.site_accesses to authenticated;
         create policy zz_sa on public.site_accesses for select to authenticated using (public.has_role('SiteManager') and public.is_member(site_id));`,
      );
      expect((await mismatches(db, c)).map((r) => `${r.table}:${r.action}`)).toEqual([
        'site_accesses:update',
      ]);
      const sa = await baseRow(db, 'site_accesses');
      expect(
        await asUser(db, `update public.site_accesses set site_id = site_id where id = '${sa}'`),
      ).toBe('rows:1');
      await db.close();
    }
  }, 120_000);

  it('the pre-R-D rule (every column the grants allow) restored', async () => {
    for (const name of ['clinic', 'facility', 'workshop']) {
      const { c } = states(appNamed(name))[0]!;
      const widen = c.entities
        .flatMap((e) =>
          (['create', 'update'] as const).map((a) => {
            const cols = writeColumns(c, e, a).map((x) => `"${x}"`);
            const priv = a === 'create' ? 'insert' : 'update';
            return cols.length
              ? `grant ${priv} (${cols.join(', ')}) on public."${e.table}" to authenticated;`
              : '';
          }),
        )
        .join('\n');
      const db = await seeded(c, widen);
      expect((await mismatches(db, c)).length).toBeGreaterThan(0);
      if (name === 'clinic') {
        const v = await baseRow(db, 'visits');
        expect(
          await asUser(db, `update public.visits set clinic_id = clinic_id where id = '${v}'`),
        ).toBe('rows:1');
      }
      await db.close();
    }
  }, 240_000);
});
