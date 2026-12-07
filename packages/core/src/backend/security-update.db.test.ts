import { backendContent, findToolProfile } from '@go-ship/content';
import type { BackendContractContent } from '@go-ship/schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, uid, type Db } from './compile/test-db';
import { SECURITY_TESTS_PATH } from './compile/pgtap-security';
import { buildBackendPack } from './pack';
import { SECURITY_MANIFEST_PATH } from './security/manifest';
import { upgradeContract } from './upgrade';
import { readContractContent } from './versions';

/*
 * C0 release fix, the upgrade path (fix plan §4 "Supabase app built from a b5.4 pack"). A real
 * b5.4 database (the 4be9a8e compiler's migration, frozen in __fixtures__/b5.4 with its stored
 * contract) is exploited, then gets this pack's migrations — exactly as a user applies them — and
 * the same attempts are repeated. Legitimate actions must still work afterwards. Since C1
 * checkpoint C the removal is part of the delta (T-MIG-SEC, scenario A: b5.4 without the update).
 */

const FIX = join(__dirname, '__fixtures__', 'b5.4');
/** The stored b5.4 (v1) contract, read as Go Ship reads it since C1: through the v1 → v2 upgrader. */
const stored = (name: string) =>
  readContractContent(JSON.parse(readFileSync(join(FIX, `${name}.contract.json`), 'utf8')));
const oldMigration = (name: string) => readFileSync(join(FIX, `${name}.migration.sql`), 'utf8');

/** The pack of the upgraded revision 2 (no AI call), with revision 1 as its recorded history. */
function upgradePack(name: string) {
  const old = stored(name);
  const { content } = upgradeContract(old, 1);
  const pack = buildBackendPack({
    contract: content,
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: 'Upgrade',
    revision: 2,
    previous: [{ ...old, revision: 1 }],
  });
  const file = (suffix: string) => pack.files.find((f) => f.path.endsWith(suffix))!.content;
  return { content, pack, file };
}

const ok = (r: Awaited<ReturnType<typeof asUser>>) =>
  !('error' in r) && Math.max(r.count, r.rows.length) > 0;

type Probe = [who: string, user: string | null, name: string, sql: string];

async function attempts(db: Db, probes: Probe[]) {
  const out: Record<string, boolean> = {};
  for (const [who, user, name, sql] of probes)
    out[`${who}: ${name}`] = ok(await asUser(db, user, sql));
  return out;
}

const allTrue = (o: Record<string, boolean>) =>
  Object.fromEntries(Object.keys(o).map((k) => [k, true]));
const allFalse = (o: Record<string, boolean>) =>
  Object.fromEntries(Object.keys(o).map((k) => [k, false]));

/**
 * Apply the upgrade as C1 checkpoint C ships it: the read-only inspection, then the delta — which
 * refuses a database built before C until it is adopted — then the adoption of revision 1 (the
 * b5.4 structure), the read-only preflight, the delta r1 → r2 (it removes the old access and
 * verifies it is gone) and the r2 baseline (nothing to do).
 */
async function applyUpgrade(db: Db, file: (s: string) => string) {
  await db.exec(file('goship/preflight/installed.sql'));
  await expect(db.exec(file('_goship_r2.sql'))).rejects.toThrow(/adopt/);
  await db.exec(file('goship/adopt/r1.sql'));
  await db.exec(file('goship/preflight/r2.sql'));
  await db.exec(file('_goship_r2.sql'));
  await db.exec(file('_goship_r2_baseline.sql'));
  const ledger = await db.query<{ revision: number; kind: string }>(
    'select revision, kind from public.goship_revisions order by revision',
  );
  expect(ledger.rows).toEqual([
    { revision: 1, kind: 'adopted' },
    { revision: 2, kind: 'delta' },
  ]);
}

const policyNames = async (db: Db) =>
  (
    await db.query<{ n: string }>(
      `select policyname as n from pg_policies where schemaname = 'public' order by 1`,
    )
  ).rows.map((r) => r.n);
const functionNames = async (db: Db) =>
  (
    await db.query<{ n: string }>(
      `select p.proname as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' order by 1`,
    )
  ).rows.map((r) => r.n);
const canExecute = async (db: Db, role: string, sig: string) =>
  (
    await db.query<{ x: boolean }>(
      `select has_function_privilege('${role}', '${sig}', 'execute') as x`,
    )
  ).rows[0]!.x;

// ---------------------------------------------------------------- barber (tenantless staff)

const [custA, custB, barberU] = [uid(1), uid(2), uid(3)];
const APPT = uid(201);

async function barberDb() {
  const db = await freshDb();
  await db.exec(oldMigration('barber'));
  await db.exec(`insert into auth.users (id) values ('${custA}'), ('${custB}'), ('${barberU}');
    insert into public.user_roles (user_id, role) values ('${barberU}', 'Barber');
    insert into public.barbers (id, name) values ('${uid(100)}', 'Sami');
    insert into public.appointments (id, barber_id, starts_at, ends_at, customer_id, status)
      values ('${APPT}', '${uid(100)}', now(), now() + interval '30 min', '${custA}', 'pending');`);
  return db;
}
const BARBER: Probe[] = [
  [
    'barber',
    barberU,
    "reads customer A's appointment",
    `select * from public.appointments where id = '${APPT}'`,
  ],
  [
    'barber',
    barberU,
    "changes customer A's appointment",
    `update public.appointments set starts_at = now() where id = '${APPT}'`,
  ],
  [
    'barber',
    barberU,
    "deletes customer A's appointment",
    `delete from public.appointments where id = '${APPT}'`,
  ],
  [
    'barber',
    barberU,
    "confirms customer A's appointment (RPC)",
    `select public.confirm_appointment('{"id": "${APPT}"}'::jsonb)`,
  ],
];

describe('security update: barber built from b5.4', () => {
  it('the old database is exploitable; after the update no old path is left; customers still book', async () => {
    const { file, pack } = upgradePack('barber');
    const db = await barberDb();
    const before = await attempts(db, BARBER);
    expect(before).toEqual(allTrue(before));
    await applyUpgrade(db, file);
    expect(await functionNames(db)).not.toContain('confirm_appointment');
    expect((await policyNames(db)).filter((n) => /_delete_|_manage$/.test(n))).toEqual([]);
    const after = await attempts(db, BARBER);
    expect(after).toEqual(allFalse(after));
    // Legitimate: customer A sees their own appointment; customer B does not.
    expect(
      ok(await asUser(db, custA, `select * from public.appointments where id = '${APPT}'`)),
    ).toBe(true);
    expect(
      ok(await asUser(db, custB, `select * from public.appointments where id = '${APPT}'`)),
    ).toBe(false);
    expect(await canExecute(db, 'authenticated', 'public.create_appointment(jsonb, text)')).toBe(
      true,
    );
    expect(await canExecute(db, 'anon', 'public.create_appointment(jsonb, text)')).toBe(false);
    expect(pack.securityUpdate?.removedFunctions).toContain('confirm_appointment');
    await db.close();
  }, 120_000);
});

// ---------------------------------------------------------------- practice (tenantless, private tables)

const [pCust, pOther, staff] = [uid(1), uid(2), uid(3)];
async function practiceDb() {
  const db = await freshDb();
  await db.exec(oldMigration('practice'));
  await db.exec(`insert into auth.users (id) values ('${pCust}'), ('${pOther}'), ('${staff}');
    insert into public.user_roles (user_id, role) values ('${staff}', 'Practitioner'), ('${staff}', 'Manager');
    insert into public.services (id, name) values ('${uid(100)}', 'Massage');
    insert into public.bookings (id, service_id, starts_at, customer_id) values ('${uid(201)}', '${uid(100)}', now(), '${pCust}');
    insert into public.payments (id, booking_id, amount) values ('${uid(301)}', '${uid(201)}', 5000);
    insert into public.medical_notes (id, notes, contact_phone, customer_id) values ('${uid(401)}', 'private', '555', '${pCust}');`);
  return db;
}
const PRACTICE: Probe[] = [
  [
    'staff',
    staff,
    "reads customer A's booking",
    `select * from public.bookings where id = '${uid(201)}'`,
  ],
  [
    'staff',
    staff,
    "changes customer A's booking",
    `update public.bookings set starts_at = now() where id = '${uid(201)}'`,
  ],
  [
    'staff',
    staff,
    "reads customer A's payment",
    `select * from public.payments where id = '${uid(301)}'`,
  ],
  [
    'staff',
    staff,
    "reads customer A's medical note",
    `select * from public.medical_notes where id = '${uid(401)}'`,
  ],
  [
    'staff',
    staff,
    'edits the service catalog',
    `update public.services set name = 'x' where id = '${uid(100)}'`,
  ],
];

describe('security update: practice built from b5.4', () => {
  it('the old database is exploitable; after the update no old path is left; customers keep their rows', async () => {
    const { file } = upgradePack('practice');
    const db = await practiceDb();
    const before = await attempts(db, PRACTICE);
    expect(before).toEqual(allTrue(before));
    await applyUpgrade(db, file);
    expect(await policyNames(db)).not.toContain('services_update_authenticated');
    const after = await attempts(db, PRACTICE);
    expect(after).toEqual(allFalse(after));
    expect(
      ok(await asUser(db, pCust, `select * from public.bookings where id = '${uid(201)}'`)),
    ).toBe(true);
    expect(ok(await asUser(db, pOther, `select * from public.medical_notes`))).toBe(false);
    expect(ok(await asUser(db, null, `select * from public.services`))).toBe(true);
    await db.close();
  }, 120_000);
});

// ---------------------------------------------------------------- marketplace sellers (tenants)

const [sellerA, sellerB, buyer] = [uid(1), uid(2), uid(3)];
const [SA, SB, SC, LA, LD, OA] = [uid(101), uid(102), uid(103), uid(201), uid(203), uid(301)];
async function marketDb() {
  const db = await freshDb();
  await db.exec(oldMigration('marketplace-sellers'));
  await db.exec(`insert into auth.users (id) values ('${sellerA}'), ('${sellerB}'), ('${buyer}');
    insert into public.user_roles (user_id, role) values ('${sellerA}', 'Seller'), ('${sellerB}', 'Seller');
    insert into public.stores (id, name) values ('${SA}', 'A'), ('${SB}', 'B'), ('${SC}', 'A2 (no listings)');
    insert into public.tenant_members (tenant_id, user_id) values ('${SA}', '${sellerA}'), ('${SC}', '${sellerA}'), ('${SB}', '${sellerB}');
    insert into public.listings (id, title, price, status, store_id) values
      ('${LA}', 'LA', 100, 'live', '${SA}'), ('${uid(202)}', 'LB', 100, 'live', '${SB}'), ('${LD}', 'DRAFT', 100, 'draft', '${SA}');
    insert into public.offers (id, listing_id, amount, buyer_id) values ('${OA}', '${LA}', 90, '${buyer}');`);
  return db;
}
const MARKET: Probe[] = [
  [
    'seller B',
    sellerB,
    'renames store A',
    `update public.stores set name = 'x' where id = '${SA}'`,
  ],
  [
    'seller B',
    sellerB,
    "deletes seller A's store with no listings",
    `delete from public.stores where id = '${SC}'`,
  ],
  [
    'seller B',
    sellerB,
    'changes an offer on store A',
    `update public.offers set amount = 1 where id = '${OA}'`,
  ],
  [
    'seller B',
    sellerB,
    'reads an offer on store A',
    `select * from public.offers where id = '${OA}'`,
  ],
  [
    'seller B',
    sellerB,
    'adds a listing to store A (RPC)',
    `select public.create_listing('{"store": "${SA}", "title": "x", "price": "1"}'::jsonb)`,
  ],
  [
    'seller B',
    sellerB,
    "marks store A's listing sold (RPC)",
    `select public.mark_sold('{"id": "${LA}"}'::jsonb)`,
  ],
  [
    'visitor',
    null,
    "reads store A's draft listing",
    `select * from public.listings where id = '${LD}'`,
  ],
];

describe('security update: marketplace sellers built from b5.4', () => {
  it('the old database is exploitable (FK-free store delete too); after the update every attempt is refused', async () => {
    const { file } = upgradePack('marketplace-sellers');
    const db = await marketDb();
    const before = await attempts(db, MARKET);
    expect(before).toEqual(allTrue(before));
    await applyUpgrade(db, file);
    const after = await attempts(db, MARKET);
    expect(after).toEqual(allFalse(after));
    // The store without listings still exists: refused by access, not by a foreign key.
    expect((await db.query(`select 1 from public.stores where id = '${SC}'`)).rows.length).toBe(1);
    expect(await policyNames(db)).not.toContain('stores_delete_authenticated');
    await db.close();
  }, 120_000);

  it('legitimate seller and buyer actions still work after the update', async () => {
    const { file } = upgradePack('marketplace-sellers');
    const db = await marketDb();
    await applyUpgrade(db, file);
    const good = async (user: string, sql: string) =>
      expect(ok(await asUser(db, user, sql))).toBe(true);
    await good(sellerA, `update public.stores set name = 'A!' where id = '${SA}'`);
    await good(sellerA, `update public.listings set title = 'LA!' where id = '${LA}'`);
    await good(
      sellerA,
      `select public.create_listing('{"store": "${SA}", "title": "x", "price": "1"}'::jsonb)`,
    );
    await good(sellerA, `select public.mark_sold('{"id": "${LA}"}'::jsonb)`);
    await good(sellerA, `select * from public.offers where id = '${OA}'`);
    await good(buyer, `select * from public.offers where id = '${OA}'`);
    await db.close();
  }, 120_000);

  it('the update reports policies Go Ship did not create, and never drops them', async () => {
    const { file } = upgradePack('marketplace-sellers');
    const db = await marketDb();
    await db.exec(
      `create policy "my_own_rule" on public.listings for select to authenticated using (true);`,
    );
    await applyUpgrade(db, file);
    expect(await policyNames(db)).toContain('my_own_rule');
    expect(file('_goship_r2.sql')).toMatch(/was not created by Go Ship/);
    await db.close();
  }, 120_000);
});

describe('security update: when nothing was generated before', () => {
  it('a first revision has no security update', () => {
    const c: BackendContractContent = upgradeContract(stored('barber'), 1).content;
    const pack = buildBackendPack({
      contract: c,
      content: backendContent,
      tool: findToolProfile('claude-code')!,
      projectName: 'New',
      revision: 1,
    });
    // The generated security tests and manifest (C2-D) ship with every pack; no update does.
    const generated = new Set([SECURITY_TESTS_PATH, SECURITY_MANIFEST_PATH]);
    expect(pack.files.some((f) => f.path.includes('security') && !generated.has(f.path))).toBe(
      false,
    );
  });
});
