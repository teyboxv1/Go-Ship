import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, testEngine, uid, type Db } from '../compile/test-db';
import { emitterFor } from '../stacks';
import { compileSample } from '../test-compile';
import { barberGrants, withConfirmedGrants } from '../test-fixtures-grants';
import type { Rev } from './types';

/*
 * C2-C × C1 migrations: one deployed database follows a project through grant changes. Each
 * delta must leave exactly the access of its revision: a confirmed grant adds its policy and
 * function, removing it drops them by name (never left behind), and the ledger records the
 * contract model the files follow (3 while grants decide, 2 again without them).
 */

type C = BackendContractContent;
const [CUST, NOBODY, BARBER] = [uid(1), uid(3), uid(4)];
const [B1, A1] = [uid(100), uid(200)];

const base = compileSample(barberGrants.sample);
const withGrants = withConfirmedGrants(barberGrants, base);
const withoutMove = withConfirmedGrants(
  {
    ...barberGrants,
    decide: (c) =>
      barberGrants.decide(c).filter((g) => !(g.entity === 'Appointment' && g.action === 'update')),
  },
  base,
);
const steps: Array<[string, C]> = [
  ['r1 containment', base],
  ['r2 grants confirmed', withGrants],
  ['r3 barber grant removed', withoutMove],
  ['r4 no confirmed grant', base],
];

const supabase = emitterFor('supabase')!;
const filesOf = (n: number) => {
  const history: Rev[] = steps
    .slice(0, n - 1)
    .map(([, c], i) => ({ revision: i + 1, contract: c, held: [] }));
  return supabase
    .files(steps[n - 1]![1], n, undefined, { history, held: [] })
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
};

const book = `select public.create_appointment('{"barber": "${B1}", "startsAt": "2030-01-01T10:00:00Z", "endsAt": "2030-01-01T11:00:00Z"}'::jsonb)`;
const confirm = `select public.confirm_appointment('{"id": "${A1}"}'::jsonb)`;
const ok = (r: Awaited<ReturnType<typeof asUser>>) => !('error' in r);

async function state(db: Db): Promise<string> {
  const fn = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_proc where proname = 'confirm_appointment'`,
  );
  const pol = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_policies where tablename = 'appointments' and policyname = 'appointments_update_authenticated'`,
  );
  const model = await db.query<{ v: number }>(
    `select contract_version as v from public.goship_revisions order by revision desc limit 1`,
  );
  return [
    `function ${fn.rows[0]!.n}`,
    `update policy ${pol.rows[0]!.n}`,
    `no-role user books ${ok(await asUser(db, NOBODY, book))}`,
    `barber confirms ${ok(await asUser(db, BARBER, confirm))}`,
    `model ${model.rows[0]!.v}`,
  ].join(', ');
}

describe(`C2-C grant changes through C1 deltas (${testEngine()})`, () => {
  it('each delta leaves exactly the access of its revision', async () => {
    const db = await freshDb();
    const seen: string[] = [];
    for (let n = 1; n <= steps.length; n++) {
      for (const f of filesOf(n)) await db.exec(f.content);
      if (n === 1)
        await db.exec(`
          insert into auth.users (id) values ('${CUST}'), ('${NOBODY}'), ('${BARBER}');
          insert into public.user_roles values ('${CUST}', 'Customer'), ('${BARBER}', 'Barber');
          insert into public.barbers (id, name) values ('${B1}', 'Sam');
          insert into public.appointments (id, barber_id, starts_at, ends_at, status, customer_id)
            values ('${A1}', '${B1}', now(), now() + interval '1 hour', 'pending', '${CUST}');`);
      seen.push(`${steps[n - 1]![0]}: ${await state(db)}`);
    }
    expect(seen).toEqual([
      'r1 containment: function 0, update policy 0, no-role user books true, barber confirms false, model 2',
      'r2 grants confirmed: function 1, update policy 1, no-role user books false, barber confirms true, model 3',
      'r3 barber grant removed: function 0, update policy 0, no-role user books false, barber confirms false, model 3',
      'r4 no confirmed grant: function 0, update policy 0, no-role user books true, barber confirms false, model 2',
    ]);
    await db.close();
  }, 180_000);
});
