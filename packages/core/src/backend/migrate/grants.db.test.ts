import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, testEngine, uid, type Db } from '../compile/test-db';
import { grant } from '../grants/test-grants';
import { emitterFor } from '../stacks';
import { compileSample } from '../test-compile';
import { barberGrants, revise, withConfirmedGrants } from '../test-fixtures-grants';
import { upgradeContract } from '../upgrade';
import type { Rev } from './types';

/*
 * C2-C revocation through C1 deltas: one deployed database follows a project from C0 through
 * activation, narrowing and revocation. Once confirmed grants decided an operation, no later
 * revision gives it back to C0 containment: without confirmed grants it is held (its policies and
 * function dropped by name), proposals change nothing, a reconfirmed grant returns only its own
 * access, and stripping the stored history (`grantActivated`) restores nothing.
 */

type C = BackendContractContent;
const [CUST, NOBODY, BARBER] = [uid(1), uid(3), uid(4)];
const [B1, A1] = [uid(100), uid(200)];

const base = compileSample(barberGrants.sample);
const confirm = (decide: (c: C) => Grant[]) =>
  withConfirmedGrants({ ...barberGrants, decide }, base).grants;
const isBarberMove = (g: Grant) => g.entity === 'Appointment' && g.action === 'update';
const isBarberList = (g: Grant) => g.entity === 'Barber' && g.action === 'read';
const narrowed = (c: C) =>
  barberGrants.decide(c).map((g) =>
    isBarberList(g)
      ? grant({ ...g, principal: { kind: 'signed-in' } }) // anyone → signed-in users only
      : g,
  );

const chain: Array<[string, C]> = [];
const add = (name: string, next: C, withdrawn = true) =>
  chain.push([
    name,
    revise(
      next,
      chain.map(([, c]) => c),
      withdrawn,
    ),
  ]);
chain.push(['r1 C0', base]);
add('r2 grants confirmed', { ...base, grants: confirm(barberGrants.decide) }, false);
add('r3 list narrowed to signed-in', { ...base, grants: confirm(narrowed) });
add('r4 barber grant removed', {
  ...base,
  grants: confirm((c) => narrowed(c).filter((g) => !isBarberMove(g))),
});
add('r5 every grant removed', base);
const extra = grant({ principal: { kind: 'signed-in' }, entity: 'Appointment', action: 'create' });
add('r6 a proposed grant added', { ...base, grants: [...base.grants, extra] });
// C2-D: booking names a barber, so it needs the barber list (a customer books only barbers they
// may see): both are reconfirmed.
add('r7 booking reconfirmed', {
  ...base,
  grants: confirm((c) =>
    barberGrants
      .decide(c)
      .filter((g) => (g.entity === 'Appointment' && g.action === 'create') || isBarberList(g)),
  ),
});
const stored = chain.map(([, c]) => c);
chain.push(['r8 recompiled', upgradeContract(stored.at(-1)!, 7, undefined, stored).content]);
// A reset attempt: every stored list removed, confirmations withdrawn.
const stripped = chain.map(([, c]) => ({ ...c, grantActivated: undefined }));
chain.push(['r9 history stripped', revise({ ...base, grants: base.grants }, stripped, true)]);

const supabase = emitterFor('supabase')!;
const filesOf = (n: number) => {
  const history: Rev[] = chain
    .slice(0, n - 1)
    .map(([, c], i) => ({ revision: i + 1, contract: c, held: [] }));
  return supabase
    .files(chain[n - 1]![1], n, undefined, { history, held: [] })
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
};

const book = `select public.create_appointment('{"barber": "${B1}", "startsAt": "2030-01-01T10:00:00Z", "endsAt": "2030-01-01T11:00:00Z"}'::jsonb)`;
const insert = `insert into public.appointments (barber_id, starts_at, ends_at) values ('${B1}', '2030-02-01T10:00:00Z', '2030-02-01T11:00:00Z') returning id`;
const move = `select public.confirm_appointment('{"id": "${A1}"}'::jsonb)`;
const direct = `update public.appointments set status = 'confirmed' where id = '${A1}' returning id`;
const list = `select id from public.barbers`;
const ok = (r: Awaited<ReturnType<typeof asUser>>) =>
  !('error' in r) && Math.max(r.count, r.rows.length) > 0;
const yn = (b: boolean) => (b ? 'Y' : '-');

async function state(db: Db): Promise<string> {
  const fns = await db.query<{ n: string }>(
    `select string_agg(proname, ',' order by proname) as n from pg_proc where proname in ('create_appointment', 'confirm_appointment')`,
  );
  const model = await db.query<{ v: number }>(
    `select contract_version as v from public.goship_revisions order by revision desc limit 1`,
  );
  const probes = [
    yn(ok(await asUser(db, CUST, book))),
    yn(ok(await asUser(db, NOBODY, book))),
    yn(ok(await asUser(db, CUST, insert))),
    yn(ok(await asUser(db, NOBODY, insert))),
    yn(ok(await asUser(db, BARBER, move))),
    yn(ok(await asUser(db, BARBER, direct))),
    yn(ok(await asUser(db, null, list))),
    yn(ok(await asUser(db, NOBODY, list))),
  ].join('');
  return `${probes} fns=${fns.rows[0]!.n ?? 'none'} model=${model.rows[0]!.v}`;
}

describe(`C2-C revocation through C1 deltas (${testEngine()})`, () => {
  it('once grants decided an operation, revocation holds it; nothing returns C0 access', async () => {
    const db = await freshDb();
    const seen: string[] = [];
    for (let n = 1; n <= chain.length; n++) {
      for (const f of filesOf(n)) await db.exec(f.content);
      if (n === 1)
        await db.exec(`
          insert into auth.users (id) values ('${CUST}'), ('${NOBODY}'), ('${BARBER}');
          insert into public.user_roles values ('${CUST}', 'Customer'), ('${BARBER}', 'Barber');
          insert into public.barbers (id, name) values ('${B1}', 'Sam');
          insert into public.appointments (id, barber_id, starts_at, ends_at, status, customer_id)
            values ('${A1}', '${B1}', now(), now() + interval '1 hour', 'pending', '${CUST}');`);
      seen.push(`${chain[n - 1]![0]}: ${await state(db)}`);
    }
    // Columns: customer books (RPC), no-role books (RPC), customer inserts (table), no-role
    // inserts (table), barber confirms (RPC), barber updates status (table), guest lists barbers,
    // signed-in no-role user lists barbers. R-D: booking is a function, so no revision grants a
    // direct table insert (columns 3 and 4 were Y in r1, r2, r7 and r8 before R-D).
    expect(seen).toEqual([
      'r1 C0: YY----YY fns=create_appointment model=2',
      'r2 grants confirmed: Y---Y-YY fns=confirm_appointment,create_appointment model=3',
      // A narrower grant no longer covers the public list: held (fail closed), not widened.
      // C2-D: no customer may read a barber then, so booking (which names one) is held too.
      'r3 list narrowed to signed-in: ----Y--- fns=confirm_appointment model=3',
      'r4 barber grant removed: -------- fns=none model=3',
      // Before the C2-C correction this revision was C0 again: YYYY--YY.
      'r5 every grant removed: -------- fns=none model=3',
      'r6 a proposed grant added: -------- fns=none model=3',
      'r7 booking reconfirmed: Y-----YY fns=create_appointment model=3',
      'r8 recompiled: Y-----YY fns=create_appointment model=3',
      'r9 history stripped: -------- fns=none model=3',
    ]);
    await db.close();
  }, 300_000);
});
