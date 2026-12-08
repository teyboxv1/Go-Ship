import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { clinic, perfume } from '../test-fixtures';
import { marketplaceSellers } from '../test-fixtures-seller';
import { facility } from '../test-fixtures-workflows';
import { checkedByScope, linkCheckSql, linkedRows, scopeHop } from './linked-rows';
import { compileRpcs } from './rpc';

/* C2-D linked rows: which references a write must check, and where the checks are emitted. */

type C = BackendContractContent;
const op = (c: C, id: string) => c.operations.find((o) => o.id === id)!;
const entity = (c: C, name: string) => c.entities.find((e) => e.name === name)!;

describe('linked rows', () => {
  it("a reference the write's own scope checks needs nothing more (scope path first hop)", () => {
    const cl = compileSample(clinic);
    const review = entity(cl, 'Review');
    const own = cl.policies.find((p) => p.entity === 'Review' && p.action === 'create')!;
    expect(scopeHop(cl, review, own)).toBe('visit_id');
    expect(checkedByScope(cl, review, 'visit_id', ['Patient'], 'create')).toBe(true);
    expect(linkedRows(cl, op(cl, 'addReview'))).toEqual([]);
    const sellers = compileSample(marketplaceSellers);
    expect(linkedRows(sellers, op(sellers, 'createListing'))).toEqual([]);
  });

  it('an own row pointing elsewhere is checked (another shop, a line of an order)', () => {
    const f = compileSample(facility);
    expect(linkedRows(f, op(f, 'reserveEquipment'))).toEqual([
      {
        entity: 'Reservation',
        column: 'equipment_id',
        key: 'equipment',
        target: 'Equipment',
        list: null,
      },
    ]);
    const p = compileSample(perfume);
    expect(linkedRows(p, op(p, 'placeOrder'))).toEqual([
      {
        entity: 'OrderItem',
        column: 'perfume_id',
        key: 'perfume',
        target: 'Perfume',
        list: 'items',
      },
    ]);
  });

  it('table policies check every writable reference except the scope hop (WITH CHECK only)', () => {
    const p = compileSample(perfume);
    const orders = entity(p, 'Order');
    const create = p.policies.find((x) => x.entity === 'Order' && x.action === 'create')!;
    expect(linkCheckSql(p, orders, create)).toBe(
      '("orders"."address_id" is null or exists (select 1 from public."addresses" r where r.id = "orders"."address_id"))',
    );
    const read = p.policies.find((x) => x.entity === 'Order' && x.action === 'read')!;
    expect(linkCheckSql(p, orders, read)).toBe('');
  });

  it('a database function that changes a reference checks it before the update', () => {
    const f = compileSample(facility);
    const reserve = op(f, 'reserveEquipment');
    const move: Operation = {
      ...reserve,
      id: 'moveReservation',
      effect: 'update',
      input: ['equipment'],
    };
    const c: C = {
      ...f,
      operations: [...f.operations, move],
      policies: [
        ...f.policies,
        ...f.policies
          .filter((x) => x.entity === 'Reservation' && x.action === 'create')
          .map((x) => ({ ...x, action: 'update' as const })),
      ],
    };
    const sql = compileRpcs(c).find((r) => r.operation === 'moveReservation')!.sql;
    const deny = sql.indexOf('Not found: a Equipment you may not see');
    expect(deny).toBeGreaterThan(0);
    expect(deny).toBeLessThan(sql.indexOf('update public."reservations"'));
  });
});
