import { backendContent, findToolProfile } from '@go-ship/content';
import type { BackendContractContent, Policy } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileBackendFiles } from './compile';
import { asUser, freshDb, sqlOf, uid, type Db } from './compile/test-db';
import { compileSample, packOf } from './test-compile';
import { practice } from './test-fixtures-tenantless';
import { contractBlocked, operationBlocks } from './validate';

const CLAUDE_CODE = findToolProfile('claude-code')!;

/*
 * T-SEC-3 (fix plan §6): a tenantless app with several privately owned tables. Role names hit
 * the old staff / admin lists; a neutral-name run must give the same result.
 */

const [custA, custB, staff] = [uid(1), uid(2), uid(3)];
const [SV, BA, PA, NA] = [uid(100), uid(201), uid(301), uid(401)];

const policyKeys = (c: BackendContractContent) =>
  c.policies.map((p) => `${p.action} ${p.role} ${p.entity} ${p.condition}`).sort();

async function seeded(migration: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(`
    insert into auth.users (id) values ('${custA}'), ('${custB}'), ('${staff}');
    insert into public.user_roles (user_id, role) values ('${staff}', 'Practitioner'), ('${staff}', 'Manager');
    insert into public.services (id, name) values ('${SV}', 'Check-up');
    insert into public.bookings (id, service_id, starts_at, customer_id) values ('${BA}', '${SV}', now(), '${custA}');
    insert into public.payments (id, booking_id, amount) values ('${PA}', '${BA}', 5000);
    insert into public.medical_notes (id, notes, contact_phone, customer_id) values ('${NA}', 'private', '555', '${custA}');`);
  return db;
}

const refused = (r: Awaited<ReturnType<typeof asUser>>) =>
  'error' in r
    ? /row-level security|42501|Not allowed|not yours|permission denied/i.test(r.error)
    : r.count === 0 && r.rows.length === 0;

const PROBES: [string, string][] = [
  ['read booking A', `select * from public.bookings where id = '${BA}'`],
  ['update booking A', `update public.bookings set starts_at = now() where id = '${BA}'`],
  ['read payment A', `select * from public.payments where id = '${PA}'`],
  ['update payment A', `update public.payments set amount = 1 where id = '${PA}'`],
  ['read note A', `select * from public.medical_notes where id = '${NA}'`],
  ['update note A', `update public.medical_notes set notes = 'x' where id = '${NA}'`],
  ['insert a payment on booking A', `insert into public.payments (booking_id, amount) values ('${BA}', 1)`],
  ['RPC: pay for booking A', `select public.make_payment('{"booking": "${BA}", "amount": "1"}'::jsonb)`],
];

describe('T-SEC-3: tenantless app, several private tables', () => {
  it('derives own scopes for the customer and holds every cross-owner operation', () => {
    const c = compileSample(practice);
    expect(contractBlocked(c)).toEqual([]);
    for (const t of ['Booking', 'Payment', 'MedicalNote'])
      for (const a of ['create', 'read'])
        expect(policyKeys(c)).toContain(`${a} Customer ${t} own`);
    expect(policyKeys(c)).toContain('read Customer Service all');
    expect(c.policies.filter((p) => p.condition === 'all' && p.entity !== 'Service')).toEqual([]);
    expect(c.policies.filter((p) => p.action === 'delete')).toEqual([]);
    const held = operationBlocks(c);
    expect(held.map((f) => f.subject).sort()).toEqual(['editService', 'listAllBookings', 'readNotes']);
    expect(held.every((f) => f.code === 'unresolved-permission')).toBe(true);
    expect(held.map((f) => f.message).join(' ')).toMatch(/\*Practitioner › listAllBookings\*/);
  });

  it('held operations are absent from functions, runtime contract and phases; the rest are generated', () => {
    const c = compileSample(practice);
    const pack = packOf(c, backendContent, CLAUDE_CODE);
    expect(pack.phases.length).toBeGreaterThan(0);
    expect(pack.held.map((f) => f.subject).sort()).toEqual(['editService', 'listAllBookings', 'readNotes']);
    const text = (xs: { content?: string; markdown?: string }[]) =>
      xs.map((x) => x.content ?? x.markdown ?? '').join('\n');
    const generated = text(pack.files) + text(pack.phases);
    for (const id of ['createBooking', 'listMyBookings', 'makePayment', 'listServices'])
      expect(generated).toContain(id);
    // Named only in the "Held actions" list, never as a function, route or step.
    expect(text(pack.files)).not.toMatch(/list_all_bookings|read_notes|edit_service/);
    const ts = packOf(compileSample(practice, 'typescript'), backendContent, CLAUDE_CODE);
    const runtime = ts.files.find((f) => f.path.endsWith('contract.json'))!.content;
    for (const id of ['listAllBookings', 'readNotes', 'editService']) expect(runtime).not.toContain(id);
    expect(runtime).toContain('createBooking');
  });

  it('as customer B, and as a user holding Practitioner and Manager, nothing of customer A is reachable', async () => {
    const db = await seeded(sqlOf(compileSample(practice)).migration);
    for (const user of [custB, staff])
      for (const [name, sql] of PROBES) {
        const r = await asUser(db, user, sql);
        expect({ user, name, refused: refused(r) }).toEqual({ user, name, refused: true });
      }
    // Positive control: customer A reads their own rows.
    const own = await asUser(db, custA, `select * from public.medical_notes where id = '${NA}'`);
    expect('rows' in own && own.rows.length).toBe(1);
    await db.close();
  }, 60_000);

  it('mutation: the old staff → all rule lets the practitioner read every booking', async () => {
    const c = compileSample(practice);
    const old: Policy = { entity: 'Booking', action: 'read', role: 'Practitioner', condition: 'all', where: [] };
    const db = await seeded(compileBackendFiles({ ...c, policies: [...c.policies, old] })[0]!.content);
    expect(refused(await asUser(db, staff, PROBES[0]![1]))).toBe(false);
    await db.close();
  }, 60_000);

  it('neutral role names give the same policies and holds', () => {
    const map: Record<string, string> = { Customer: 'Gamma', Practitioner: 'Alpha', Manager: 'Beta' };
    const swap = (s: string) => s.replace(/\b(Customer|Practitioner|Manager)\b/g, (m) => map[m]!);
    const renamed = JSON.parse(swap(JSON.stringify(practice)));
    // The owner alias `customer` was the role's name: it stays the same column.
    renamed.draft.ownership = practice.draft.ownership.map((l) => l.replace('customer', 'gamma'));
    const a = compileSample(practice);
    const b = compileSample(renamed);
    const back = (c: BackendContractContent) =>
      policyKeys(c).map((k) => k.replace(/\b(Gamma|Alpha|Beta)\b/g, (m) => Object.keys(map).find((x) => map[x] === m)!)).sort();
    expect(back(b)).toEqual(policyKeys(a));
    expect([...operationBlocks(b).map((f) => f.subject)].sort()).toEqual(
      [...operationBlocks(a).map((f) => f.subject)].sort(),
    );
  });
});
