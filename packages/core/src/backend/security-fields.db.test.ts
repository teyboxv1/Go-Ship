import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid } from './compile/test-db';
import { grant } from './grants/test-grants';
import { compileSample } from './test-compile';
import { marketplaceGrants, withConfirmedGrants } from './test-fixtures-grants';
import { heldOperations, validateContract } from './validate';

/*
 * C2-C field widening through pooled column grants (Supabase). Every signed-in user is the one
 * database role `authenticated`, so a table's column grant is the union of its grants' fields, and
 * a database function's grant policies are row policies of its table too. Two roles granted
 * different fields on the same writes would let the narrower one write the other's columns
 * directly. Such an operation must stay held, whatever its transport.
 */

type C = BackendContractContent;
const [BUYER, SELLER] = [uid(5), uid(6)];
const [S1, L1] = [uid(300), uid(400)];

/** makeOffer served by a function, for buyers and sellers; sellers may also write the note. */
function twoRoles(): C {
  const base = compileSample(marketplaceGrants.sample);
  const rpc = validateContract({
    ...base,
    operations: base.operations.map((o) =>
      o.id === 'makeOffer' ? { ...o, transport: 'rpc' as const, roles: ['Buyer', 'Seller'] } : o,
    ),
  });
  return withConfirmedGrants(
    {
      ...marketplaceGrants,
      decide: (c) => {
        const buyer = c.grants.find(
          (g) => g.entity === 'Offer' && g.action === 'create' && g.scope.kind === 'member',
        )!;
        const fields = {
          kind: 'list' as const,
          fields: [
            ...(buyer.fields.kind === 'list' ? buyer.fields.fields : []),
            { entity: 'Offer', field: 'note' },
          ],
        };
        // The meaning only (spreading the grant would carry its id over).
        const seller = grant({
          principal: { kind: 'role', role: 'Seller' },
          entity: buyer.entity,
          action: buyer.action,
          scope: buyer.scope,
          fields,
        });
        return [...marketplaceGrants.decide(c), seller];
      },
    },
    rpc,
  );
}

describe(`C2-C pooled column grants (${testEngine()})`, () => {
  it('an operation whose roles would widen each other through the table stays held', async () => {
    const c = twoRoles();
    expect(c.operations.find((o) => o.id === 'makeOffer')!.transport).toBe('rpc');
    expect(heldOperations(c).has('makeOffer')).toBe(true);
    const d = await freshDb();
    await d.exec(sqlOf(c).migration);
    await d.exec(`
      insert into auth.users (id) values ('${BUYER}'), ('${SELLER}');
      insert into public.user_roles values ('${BUYER}', 'Buyer'), ('${SELLER}', 'Seller');
      insert into public.stores (id, name) values ('${S1}', 'Store');
      insert into public.tenant_members (tenant_id, user_id) values ('${S1}', '${BUYER}'), ('${S1}', '${SELLER}');
      insert into public.listings (id, title, price, status, store_id) values ('${L1}', 'Phone', 100, 'live', '${S1}');`);
    const offer = (cols: string, vals: string) =>
      `insert into public.offers (listing_id, amount${cols}) values ('${L1}', 90${vals}) returning id`;
    const call = `select public.make_offer('{"listing": "${L1}", "amount": "90"}'::jsonb)`;
    for (const who of [BUYER, SELLER]) {
      // Direct table writes: neither the note nor the offer itself (the operation is held).
      expect('error' in (await asUser(d, who, offer(', note', ", 'x'")))).toBe(true);
      expect('error' in (await asUser(d, who, offer('', '')))).toBe(true);
      // The function is not generated for a held operation.
      expect(await asUser(d, who, call)).toHaveProperty('error');
    }
    // Positive control: the store's other operations still work for the seller.
    const listing = `update public.listings set title = 'New' where id = '${L1}' returning id`;
    expect(await asUser(d, SELLER, listing)).toMatchObject({ rows: [{ id: L1 }] });
    await d.close();
  }, 120_000);
});
