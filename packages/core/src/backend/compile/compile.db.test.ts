import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import type { ToolProfile } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileContract } from '../contract';
import { selectTarget } from '../select-target';
import { SAMPLES, barber, type Sample } from '../test-fixtures';
import { validateContract } from '../validate';
import {
  compileBackendFiles,
  compileRpcs,
  PGTAP_SHIM,
  POSTGRES_TEST_SHIM,
  USER_A,
  USER_B,
} from '.';

/*
 * Executes the compiled SQL on a real Postgres engine (PGlite: Postgres compiled to WebAssembly).
 * Proves the migration applies twice, every pgTAP assertion passes, and the tests catch it when
 * a policy or constraint is removed (mutation check).
 */

const lovable = {
  id: 'lovable',
  name: 'Lovable',
  backend: {
    targets: ['supabase'],
    migrations: true,
    serverFunctions: true,
    runsTests: false,
    notes: [],
    verifiedAt: '2026-11-16',
  },
} as unknown as ToolProfile;

function contractOf(s: Sample) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  return validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: selectTarget(caps, lovable, null),
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
}

function filesOf(s: Sample) {
  const [migration, tests] = compileBackendFiles(contractOf(s));
  // PGlite has no pgtap extension; the shim provides the same functions.
  return {
    migration: migration!.content,
    tests: tests!.content.replace('create extension if not exists pgtap;', ''),
  };
}

async function freshDb() {
  // btree_gist: overlap rules (no double booking of a time range) need it, like on Supabase.
  const db = await PGlite.create({ extensions: { btree_gist } });
  await db.exec(POSTGRES_TEST_SHIM);
  await db.exec(PGTAP_SHIM);
  return db;
}

/** TAP lines (`ok 3 - …` / `not ok …`) from every statement's rows. */
async function tap(db: PGlite, sql: string): Promise<string[]> {
  const results = await db.exec(sql);
  return results
    .flatMap((r) => r.rows.flatMap((row) => Object.values(row)))
    .filter((v): v is string => typeof v === 'string' && /^(not )?ok\b/.test(v));
}

describe('compiled backend on real Postgres (PGlite)', () => {
  for (const s of SAMPLES)
    it(`${s.name}: migration applies twice and every pgTAP assertion passes`, async () => {
      const { migration, tests } = filesOf(s);
      const db = await freshDb();
      await db.exec(migration);
      await db.exec(migration); // idempotent: safe to re-run
      const lines = await tap(db, tests);
      const failed = lines.filter((l) => l.startsWith('not ok'));
      expect(failed).toEqual([]);
      expect(lines.length).toBeGreaterThan(5);
      await db.close();
    }, 60_000);

  it('mutation check: removing a policy or a unique constraint makes the tests fail', async () => {
    const { migration, tests } = filesOf(barber);
    const db = await freshDb();
    await db.exec(migration);
    await db.exec(`
      drop policy "appointments_read_authenticated" on public.appointments;
      create policy "leaky" on public.appointments for select to authenticated using (true);
      alter table public.appointments drop constraint "appointments_barber_id_starts_at_no_overlap";`);
    const failed = (await tap(db, tests)).filter((l) => l.startsWith('not ok'));
    expect(failed.join('\n')).toMatch(/cannot see another user's appointments/);
    expect(failed.join('\n')).toMatch(/overlapping barber_id booking is refused/);
    await db.close();
  }, 60_000);

  it('barber: booking functions block double booking, replay by key, and check roles', async () => {
    const { migration } = filesOf(barber);
    expect(
      compileRpcs(contractOf(barber)).find((r) => r.name === 'create_appointment')?.complete,
    ).toBe(true);
    const db = await freshDb();
    await db.exec(migration);
    const barberUser = '00000000-0000-4000-8000-0000000000cc';
    await db.exec(`
      insert into auth.users (id) values ('${USER_A}'), ('${USER_B}'), ('${barberUser}');
      insert into public.barbers (id, name) values ('00000000-0000-4000-8000-000000000b01', 'Sami');
      insert into public.user_roles (user_id, role) values ('${barberUser}', 'Barber');`);
    const as = (user: string, sql: string) =>
      db.exec(
        `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true); ${sql}; commit;`,
      );
    const payload = `'{"barber": "00000000-0000-4000-8000-000000000b01", "startsAt": "2026-06-01T10:00:00Z", "endsAt": "2026-06-01T10:30:00Z"}'::jsonb`;

    const first = await as(USER_A, `select public.create_appointment(${payload}, 'key-1') as r`);
    const booked = (
      first.at(-2)!.rows[0] as { r: { id: string; customer_id: string; status: string } }
    ).r;
    expect(booked).toMatchObject({ customer_id: USER_A, status: 'pending' });

    const replay = await as(USER_A, `select public.create_appointment(${payload}, 'key-1') as r`);
    expect((replay.at(-2)!.rows[0] as { r: { id: string } }).r.id).toBe(booked.id);

    await db.exec('rollback').catch(() => undefined);
    await expect(as(USER_B, `select public.create_appointment(${payload})`)).rejects.toThrow(
      /exclusion constraint|overlap/i,
    );
    await db.exec('rollback').catch(() => undefined);

    const move = `select public.confirm_appointment('{"id": "${booked.id}"}'::jsonb)`;
    await expect(as(USER_A, move)).rejects.toThrow(/Only Barber can do this/);
    await db.exec('rollback').catch(() => undefined);
    const ok = await as(barberUser, `${move} as r`);
    expect((ok.at(-2)!.rows[0] as { r: { status: string } }).r.status).toBe('confirmed');
    await db.close();
  }, 60_000);
});
