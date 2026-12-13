import { describe, expect, it } from 'vitest';
import { testEngine } from './test-db';
import { appNamed, asUser, baseRow, seeded, states, type Db } from './test-direct-db';

/*
 * R-D behaviour, as the real `authenticated` role (gs_test.probe sets the role and the JWT), on the
 * generated migration with the security suite's fixture rows, in both grant states. A declared
 * write succeeds (or is stopped only by row-level security); an undeclared column is refused by
 * the column grant (42501). `ISOLATE` adds, in this test database only, the read policy whose
 * absence is a known gap (facility/workshop, plan PR #20), so a declared write can show success
 * independently of that gap. It is never part of the generated migration.
 */

const REFUSED = /^refused:42501$/;
const ISOLATE = {
  facility: `create policy zz_sa on public.site_accesses for select to authenticated using (public.has_role('SiteManager') and public.is_member(site_id));
    create policy zz_in on public.inspections for select to authenticated using (public.is_member(site_id));`,
  workshop: `create policy zz_pr on public.projects for select to authenticated using (member_id = auth.uid());`,
};
const upd = (table: string, set: string, id: string) =>
  `update public."${table}" set ${set} where id = '${id}'`;

async function each(name: string, extra: string, f: (db: Db) => Promise<void>) {
  for (const { c } of states(appNamed(name))) {
    const db = await seeded(c, extra);
    await f(db);
    await db.close();
  }
}

describe(`R-D direct writes, both grant states (${testEngine()})`, () => {
  it('facility: status moves through its function; undeclared columns are refused', async () => {
    await each('facility', '', async (db) => {
      const r = await baseRow(db, 'reservations');
      for (const set of [
        `starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'`,
        'equipment_id = equipment_id',
        `status = 'cancelled'`,
      ])
        expect(await asUser(db, upd('reservations', set, r))).toMatch(REFUSED);
      // The declared status move (cancelReservation), and a payload naming another column.
      const cancel = `select public.cancel_reservation('{"id": "${r}", "startsAt": "2031-01-01T00:00:00Z"}'::jsonb)`;
      const watch = `select starts_at::text from public.reservations where id = '${r}'`;
      const out = await db.query<{ r: string }>(
        `select gs_test.probe('c2d00000-0000-4000-8000-000000000001'::uuid, null, '${cancel.replace(/'/g, "''")}', '${watch.replace(/'/g, "''")}', null) as r`,
      );
      expect(out.rows[0]!.r).toBe('rows:1;same');
      for (const t of ['site_accesses', 'inspections'])
        expect(await asUser(db, upd(t, 'site_id = site_id', await baseRow(db, t)))).toMatch(
          REFUSED,
        );
      // Declared columns pass the column grant; the missing read policy (known gap A) stops them.
      expect(
        await asUser(db, upd('site_accesses', 'note = note', await baseRow(db, 'site_accesses'))),
      ).toBe('rows:0');
    });
    await each('facility', ISOLATE.facility, async (db) => {
      const sa = await baseRow(db, 'site_accesses');
      const ins = await baseRow(db, 'inspections');
      expect(await asUser(db, upd('site_accesses', `note = 'checked'`, sa))).toBe('rows:1');
      expect(await asUser(db, upd('inspections', `result = result, notes = 'ok'`, ins))).toBe(
        'rows:1',
      );
      expect(await asUser(db, upd('site_accesses', `note = 'x', site_id = site_id`, sa))).toMatch(
        REFUSED,
      );
      expect(await asUser(db, upd('inspections', 'site_id = site_id', ins))).toMatch(REFUSED);
    });
  }, 240_000);

  it('clinic: the reason stays writable; time and clinic are refused', async () => {
    await each('clinic', '', async (db) => {
      const v = await baseRow(db, 'visits');
      expect(await asUser(db, upd('visits', `reason = 'follow-up'`, v))).toBe('rows:1');
      for (const set of [
        `starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'`,
        'clinic_id = clinic_id',
        `reason = 'x', clinic_id = clinic_id`,
      ])
        expect(await asUser(db, upd('visits', set, v))).toMatch(REFUSED);
      // bookVisit is a database function: the table takes no direct insert at all.
      const insert = `insert into public.visits (clinic_id, starts_at, ends_at, reason) select clinic_id, starts_at + interval '9 days', ends_at + interval '9 days', reason from public.visits where id = '${v}'`;
      expect(await asUser(db, insert)).toMatch(REFUSED);
    });
  }, 240_000);

  it('workshop: project_id is refused, declared writes keep the ownership checks, takeSeat stays held', async () => {
    await each('workshop', '', async (db) => {
      const t = await baseRow(db, 'tasks');
      expect(await asUser(db, upd('tasks', 'project_id = project_id', t))).toMatch(REFUSED);
      // R-B: the owner's declared write now reaches its row (was known gap B: rows:0).
      expect(await asUser(db, upd('tasks', 'title = title', t))).toBe('rows:1');
      // takeSeat and submitReview are held: no function, and their tables take no direct insert.
      for (const fn of ['take_seat', 'submit_review'])
        expect(
          (await db.query(`select 1 from pg_proc where proname = '${fn}'`)).rows,
          fn,
        ).toHaveLength(0);
      const review = `insert into public.reviews (task_id, verdict) values ('${t}', 'ok')`;
      expect(await asUser(db, review)).toMatch(REFUSED);
      const seat = `insert into public.seat_takings (seat_id) select id from public.seats limit 1`;
      expect(await asUser(db, seat)).toMatch(REFUSED);
      // A capacity counter (C3-C1 trigger-maintained) is never writable directly.
      expect(await asUser(db, `update public.seats set "left" = 99`)).toMatch(REFUSED);
    });
    await each('workshop', ISOLATE.workshop, async (db) => {
      const t = await baseRow(db, 'tasks');
      const p = await baseRow(db, 'projects');
      expect(await asUser(db, upd('tasks', `title = 'renamed'`, t))).toBe('rows:1');
      expect(await asUser(db, upd('tasks', `title = 'x', project_id = project_id`, t))).toMatch(
        REFUSED,
      );
      expect(
        await asUser(db, `insert into public.tasks (project_id, title) values ('${p}', 'new')`),
      ).toBe('rows:1');
      expect(
        await asUser(
          db,
          `insert into public.tasks (project_id, title, status) values ('${p}', 'new', 'done')`,
        ),
      ).toMatch(REFUSED);
      // Another owner's task is still refused by its ownership policy (rows:0), not widened.
      expect(
        await asUser(db, upd('tasks', `title = 'x'`, t), 'c2d00000-0000-4000-8000-000000000002'),
      ).toBe('rows:0');
    });
  }, 240_000);

  it('a revoked grant keeps no write surface', async () => {
    const { compileSample } = await import('../test-compile');
    const { GRANT_FIXTURES, withConfirmedGrants } = await import('../test-fixtures-grants');
    const fx = GRANT_FIXTURES.find((x) => x.name === 'barber-revoked')!;
    const db = await seeded(withConfirmedGrants(fx, compileSample(fx.sample)));
    const rights = await db.query(
      `select 1 from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')`,
    );
    expect(rights.rows).toHaveLength(0);
    await db.close();
  }, 120_000);
});
