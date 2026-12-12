import { ownerPathText } from './versions/field-refs';
import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileRpcs } from './compile';
import { compileContract } from './contract';
import { parseWrites } from './nested';
import { SUPABASE } from './test-fixture-helpers';
import { SAMPLES, perfume as storedPerfume } from './test-fixtures';
import { typedSample } from './test-fixtures-typed';
import { listQuery } from './stacks/typescript/list-query';
import { validateContract } from './validate';

/* S5 perfume store: checkout with lines + address, and the customer data leak. */

// C3-C1: the stock rule is typed, so placeOrder is live (an untyped draft holds it).
const perfume = typedSample(storedPerfume);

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
    expect(items.owner.via).toBe('relation');
    expect(ownerPathText(c.entities, items.owner.path)).toBe('order_items.order_id → orders');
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
    expect(customer.owner.via).toBe('self');
    expect(ownerPathText(c.entities, customer.owner.path)).toBe('customers.id');
    expect(c.operations.map((o) => o.id)).not.toContain('registerWithEmail');
  });

  it('no role or guest reads every row of a table with personal data', () => {
    for (const s of SAMPLES) {
      const c = compiled(s);
      const pii = new Set(c.entities.filter((e) => e.fields.some((f) => f.pii)).map((e) => e.name));
      const open = c.policies.filter(
        (p) => p.action === 'read' && p.condition === 'all' && pii.has(p.entity),
      );
      expect(open, s.name).toEqual([]);
    }
  });

  it('keeps tables no query offers closed, and catalog lookups readable', () => {
    const c = compiled();
    const reads = (entity: string) =>
      c.policies.filter((p) => p.entity === entity && p.action === 'read').map((p) => p.role);
    expect(reads('Tag')).toContain('anon'); // a perfume's tags, through the junction
    // C0: no role reaches other users' rows by its name (the Admin totals query is held).
    expect(reads('Customer')).toEqual(['Shopper']);
    expect(c.policies.find((p) => p.entity === 'Customer' && p.role === 'Shopper')!.condition).toBe(
      'own',
    );
  });

  it('never keeps a policy that lets everyone read personal data (pass 4)', () => {
    const c = compiled();
    c.policies.push({
      entity: 'Customer',
      action: 'read',
      role: 'anon',
      condition: 'all',
      where: [],
    });
    // Policies are derived again from the operations on every validation (C0 containment).
    const v = validateContract({ ...c, validation: [] });
    expect(v.policies.some((p) => p.entity === 'Customer' && p.condition === 'all')).toBe(false);
    expect(v.validation.find((f) => f.code === 'unscoped-all')).toBeUndefined();
  });
});

describe('list operations (S5 gaps 38, 39)', () => {
  const readWhere = (c: BackendContractContent, role: string) =>
    c.policies.find((p) => p.entity === 'Perfume' && p.action === 'read' && p.role === role)!.where;

  it('hides drafts from guests and shoppers in the policy itself', () => {
    const c = compiled();
    expect(readWhere(c, 'anon')).toEqual([{ column: 'published', value: 'true' }]);
    expect(readWhere(c, 'Shopper')).toEqual([{ column: 'published', value: 'true' }]);
    // C0: Admin has no operation on perfumes, so no policy (never one from the role's name).
    expect(c.policies.some((p) => p.entity === 'Perfume' && p.role === 'Admin')).toBe(false);
  });

  it('keeps the slice off when the role also sees the table inside other rows', () => {
    const s = structuredClone(perfume);
    s.draft.operations.push({
      name: 'listMyOrderLines',
      source: 'R2',
      kind: 'query',
      exposure: 'authenticated',
      entities: 'OrderItem, Perfume',
      roles: 'Shopper',
      writes: '',
      concurrency: 'none',
    });
    expect(readWhere(compiled(s), 'Shopper')).toEqual([]);
    expect(readWhere(compiled(s), 'anon')).toEqual([{ column: 'published', value: 'true' }]);
  });

  it('gives each list its fixed slice, filters, search and sorts', () => {
    const c = compiled();
    const op = c.operations.find((o) => o.id === 'browsePerfumes')!;
    const q = listQuery(
      c,
      op,
      c.entities.find((e) => e.name === 'Perfume')!,
    );
    expect(q.where).toEqual([{ column: 'published', value: 'true' }]);
    expect(q.filters.map((f) => `${f.key}:${f.match}`)).toEqual([
      'id:eq',
      'name:contains',
      'price:range',
    ]);
    expect(q.search).toEqual(['name']);
    expect(q.sort).toEqual([{ key: 'price', column: 'price' }]);
  });
});
