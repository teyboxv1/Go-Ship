import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { compileSample } from '../test-compile';
import { barber } from '../test-fixtures';
import { barberPartial, withConfirmedGrants } from '../test-fixtures-grants';

/*
 * C2 remediation: a partial confirmation on a real database (PGlite locally, Postgres 16 in CI).
 * Confirming the customers' bookings and the barbers' confirmation decides those two operations;
 * the barber list is decided by nobody and keeps its containment access for every caller. Each
 * refusal has a positive control, so a test cannot pass by refusing everything.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const [CUST, NOBODY, BARBER] = [uid(1), uid(3), uid(4)];
const [B1, A1] = [uid(100), uid(200)];

const refused = (r: R) =>
  'error' in r
    ? /row-level security|42501|Not allowed|permission denied|Only .* can do this|Sign in first/i.test(
        r.error,
      )
    : r.count === 0 && r.rows.length === 0;
const allowed = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

async function db(c: C): Promise<Db> {
  const d = await freshDb();
  await d.exec(sqlOf(c).migration);
  await d.exec(`
    insert into auth.users (id) values ('${CUST}'), ('${NOBODY}'), ('${BARBER}');
    insert into public.user_roles (user_id, role) values ('${CUST}', 'Customer'), ('${BARBER}', 'Barber');
    insert into public.barbers (id, name) values ('${B1}', 'Sam');
    insert into public.appointments (id, barber_id, starts_at, ends_at, status, customer_id)
      values ('${A1}', '${B1}', now(), now() + interval '1 hour', 'pending', '${CUST}');`);
  return d;
}

const list = `select * from public.barbers`;
const book = (n: number) =>
  `select public.create_appointment('{"barber": "${B1}", "startsAt": "2031-01-0${n}T10:00:00Z", "endsAt": "2031-01-0${n}T11:00:00Z"}'::jsonb)`;
const confirm = `select public.confirm_appointment('{"id": "${A1}"}'::jsonb)`;

type Who = 'guest' | 'norole' | 'customer' | 'barber';
const ID: Record<Who, string | null> = {
  guest: null,
  norole: NOBODY,
  customer: CUST,
  barber: BARBER,
};
const WHO: Who[] = ['guest', 'norole', 'customer', 'barber'];

/** allow / deny for every caller on the list and the booking (each booking a new slot). */
async function matrix(c: C) {
  const d = await db(c);
  const out: Record<string, string> = {};
  let slot = 1;
  for (const w of WHO) {
    const r = await asUser(d, ID[w], list);
    out[`listBarbers:${w}`] = allowed(r) ? 'allow' : refused(r) ? 'deny' : 'unclear';
    const b = await asUser(d, ID[w], book(slot++));
    out[`createAppointment:${w}`] = allowed(b) ? 'allow' : refused(b) ? 'deny' : 'unclear';
  }
  await d.close();
  return out;
}

describe(`C2 remediation: partial confirmation (${testEngine()})`, () => {
  it('the barber list keeps its access; only the decided operations change', async () => {
    const before = await matrix(compileSample(barber));
    const after = await matrix(withConfirmedGrants(barberPartial, compileSample(barber)));
    expect(before).toEqual({
      'listBarbers:guest': 'allow',
      'listBarbers:norole': 'allow',
      'listBarbers:customer': 'allow',
      'listBarbers:barber': 'allow',
      'createAppointment:guest': 'deny',
      'createAppointment:norole': 'allow',
      'createAppointment:customer': 'allow',
      'createAppointment:barber': 'allow',
    });
    expect(after).toEqual({
      // Decided by nobody: exactly as before.
      'listBarbers:guest': 'allow',
      'listBarbers:norole': 'allow',
      'listBarbers:customer': 'allow',
      'listBarbers:barber': 'allow',
      // Decided by the confirmed grant: people with the Customer role only.
      'createAppointment:guest': 'deny',
      'createAppointment:norole': 'deny',
      'createAppointment:customer': 'allow',
      'createAppointment:barber': 'deny',
    });
  }, 60_000);

  it('the confirmed move is the barber role only', async () => {
    const d = await db(withConfirmedGrants(barberPartial, compileSample(barber)));
    expect(refused(await asUser(d, null, confirm))).toBe(true);
    expect(refused(await asUser(d, NOBODY, confirm))).toBe(true);
    expect(refused(await asUser(d, CUST, confirm))).toBe(true);
    expect(allowed(await asUser(d, BARBER, confirm))).toBe(true);
    await d.close();
  }, 60_000);
});
