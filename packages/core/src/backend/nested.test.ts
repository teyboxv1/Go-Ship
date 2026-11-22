import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileRpcs } from './compile';
import { compileContract } from './contract';
import { parseWrites } from './nested';
import { SUPABASE } from './test-fixture-helpers';
import { SAMPLES, perfume } from './test-fixtures';
import { validateContract } from './validate';

/* S5 perfume store: checkout with lines + address, and the customer data leak. */

const compiled = (s = perfume): BackendContractContent =>
  validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: SUPABASE,
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );

describe('nested create inputs', () => {
  it('splits a writes line into fields and groups', () => {
    expect(parseWrites('items (productId, quantity), address [city, street], notes')).toEqual({
      fields: ['notes'],
      groups: [
        { key: 'items', fields: ['productId', 'quantity'] },
        { key: 'address', fields: ['city', 'street'] },
      ],
    });
    expect(parseWrites('barber, startsAt').fields).toEqual(['barber', 'startsAt']);
  });

  it('places an order with its lines and delivery address', () => {
    const c = compiled();
    const op = c.operations.find((o) => o.id === 'placeOrder')!;
    expect(op.nested).toEqual([
      {
        key: 'items',
        entity: 'OrderItem',
        link: 'child',
        column: 'order_id',
        input: ['perfume', 'quantity'],
      },
      {
        key: 'address',
        entity: 'Address',
        link: 'parent',
        column: 'address_id',
        input: ['city', 'street'],
      },
    ]);
    const items = c.entities.find((e) => e.name === 'OrderItem')!;
    expect(items.owner).toEqual({ via: 'relation', path: 'order_items.order_id → orders' });
    // The text column that held the lines is replaced by the child table.
    expect(c.entities.find((e) => e.name === 'Order')!.fields.map((f) => f.name)).not.toContain(
      'items',
    );
    const sql = compileRpcs(c).find((r) => r.operation === 'placeOrder')!;
    expect(sql.complete).toBe(true);
    expect(sql.sql).toContain('insert into public."order_items"');
    expect(sql.sql).toContain('returning id into nested_2');
    expect(sql.sql).not.toContain('TODO: lock');
  });

  it('removes server-set fields sent inside a line (pass 5)', () => {
    const s = structuredClone(perfume);
    s.draft.operations.find((o) => o.name === 'placeOrder')!.writes =
      'items (perfume, quantity, unitPrice), address (city, street)';
    const c = compiled(s);
    expect(c.operations.find((o) => o.id === 'placeOrder')!.nested[0]!.input).toEqual([
      'perfume',
      'quantity',
    ]);
    expect(c.validation.map((f) => f.code)).toContain('nested-input');
  });
});

describe('customer data stays private', () => {
  it('never stores the mock password and owns the account row by the user id', () => {
    const c = compiled();
    const customer = c.entities.find((e) => e.name === 'Customer')!;
    expect(customer.fields.map((f) => f.name)).not.toContain('password');
    expect(customer.owner).toEqual({ via: 'self', path: 'customers.id' });
    expect(c.operations.map((o) => o.id)).not.toContain('registerWithEmail');
  });

  it('no user or guest reads every row of a table with personal data', () => {
    for (const s of SAMPLES) {
      const c = compiled(s);
      const pii = new Set(c.entities.filter((e) => e.fields.some((f) => f.pii)).map((e) => e.name));
      const open = c.policies.filter(
        (p) =>
          p.action === 'read' &&
          p.condition === 'all' &&
          pii.has(p.entity) &&
          c.roles.some((r) => r.name === p.role && (r.auth === 'user' || r.auth === 'anonymous')),
      );
      expect(open, s.name).toEqual([]);
    }
  });

  it('keeps tables no query offers staff-only, and catalog lookups readable', () => {
    const c = compiled();
    const reads = (entity: string) =>
      c.policies.filter((p) => p.entity === entity && p.action === 'read').map((p) => p.role);
    expect(reads('Tag')).toContain('Visitor'); // a perfume's tags, through the junction
    expect(reads('Customer')).toEqual(['Shopper', 'Admin']);
    expect(c.policies.find((p) => p.entity === 'Customer' && p.role === 'Shopper')!.condition).toBe(
      'own',
    );
  });

  it('fails validation when personal data is readable by everyone (pass 4)', () => {
    const c = compiled();
    c.policies.push({ entity: 'Customer', action: 'read', role: 'Visitor', condition: 'all' });
    const v = validateContract({ ...c, validation: [] });
    expect(v.validation.find((f) => f.code === 'pii-read-all')?.status).toBe('failed');
  });
});
