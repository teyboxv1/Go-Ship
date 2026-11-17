import type { ToolProfile } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { planIndexes } from '../compile/indexes';
import { compileContract } from '../contract';
import { selectTarget } from '../select-target';
import { coffee, marketplace, perfume, type Sample } from '../test-fixtures';
import { validateContract } from '../validate';
import { parseCheck, parseDerived } from './parse';

const lovable = { name: 'Lovable', backend: { targets: ['supabase'] } } as unknown as ToolProfile;
const build = (s: Sample) => {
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
};
const c = build(coffee);
const entity = (name: string, from = c) => from.entities.find((e) => e.name === name)!;

describe('check lines', () => {
  const es = c.entities;
  it('parses ranges (money in minor units), bounds, lengths, allowed values and comparisons', () => {
    expect(parseCheck('MenuItem.price: 0.50..50.00', es, 'R1')).toMatchObject({
      check: { kind: 'range', column: 'price', min: 50, max: 5000 },
    });
    expect(parseCheck('OrderLine.quantity: >= 1', es, 'R1')).toMatchObject({
      check: { kind: 'range', min: 1 },
    });
    expect(parseCheck('OrderLine.quantity: < 11', es, 'R1')).toMatchObject({
      check: { kind: 'range', max: 10 },
    });
    expect(parseCheck('Customer.name: max 80 chars', es, 'R1')).toMatchObject({
      check: { kind: 'length', max: 80 },
    });
    expect(parseCheck('MenuItem.category: in(Hot Drinks|tea)', es, 'R1')).toMatchObject({
      check: { kind: 'in', values: ['hot_drinks', 'tea'] },
    });
    expect(parseCheck('Order: createdAt < starsEarned', es, 'R1')).toMatchObject({
      check: { kind: 'compare', op: '<' },
    });
  });
  it('reports lines it cannot use instead of guessing', () => {
    expect(parseCheck('Unicorn.horn: 1..2', es, 'R1')).toHaveProperty('issue');
    expect(parseCheck('MenuItem.price: cheap', es, 'R1')).toHaveProperty('issue');
  });
});

describe('calculated columns', () => {
  const es = c.entities;
  it('allows only arithmetic on the same row in formulas', () => {
    expect(parseDerived('Order.starsEarned = floor(total / 100)', es)).toMatchObject({
      derived: { kind: 'formula', expr: 'floor("total" / 100)' },
    });
    expect(parseDerived('Order.starsEarned = (select 1)', es)).toHaveProperty('issue');
    expect(parseDerived('Order.starsEarned = total; drop table orders', es)).toHaveProperty(
      'issue',
    );
    expect(parseDerived('Order.starsEarned = starsEarned + 1', es)).toHaveProperty('issue');
  });
  it('turns sum/count of a child table into a synced column', () => {
    expect(parseDerived('Customer.orderCount = count(Order)', es)).toMatchObject({
      derived: { kind: 'count', child: 'Order', via: 'customer_id' },
    });
    expect(parseDerived('Customer.orderCount = count(Barber)', es)).toHaveProperty('issue');
  });
  it('marks calculated columns server-only in the contract', () => {
    expect(entity('Order').fields.find((f) => f.column === 'stars_earned')).toMatchObject({
      serverOnly: true,
      derived: { kind: 'formula' },
    });
  });
});

describe('database rules from the contract', () => {
  it('detects the currency and reads limits from the spec notes', () => {
    expect(c.currency).toBe('SAR');
    expect(build(marketplace).validation.map((f) => f.code)).toContain('currency');
  });
  it('caps text, and makes unique emails case-insensitive', () => {
    const email = entity('Customer').fields.find((f) => f.column === 'email')!;
    expect(email).toMatchObject({ caseInsensitive: true, unique: false });
    expect(entity('Customer').checks).toContainEqual(
      expect.objectContaining({ kind: 'length', column: 'email', max: 320, source: 'default' }),
    );
  });
  it('keeps the product name on order lines as a snapshot filled by the server', () => {
    const p = build(perfume);
    expect(entity('OrderItem', p).fields.find((f) => f.column === 'name')).toMatchObject({
      snapshotOf: 'Perfume.name',
      serverOnly: true,
    });
  });
  it('treats notes-like fields as optional', () => {
    const r = compileContract({
      spec: {
        ...coffee.spec,
        entities: [
          {
            ...coffee.spec.entities[0]!,
            fields: [
              ...coffee.spec.entities[0]!.fields,
              { name: 'note', type: 'string', notes: '' },
            ],
          },
          ...coffee.spec.entities.slice(1),
        ],
      },
      caps: capabilityProfile(coffee.blueprint, coffee.spec, null),
      selection: { target: 'supabase', reasons: [], blocked: [] },
      guestAllowed: false,
      draft: coffee.draft,
    });
    expect(r.entities[0]!.fields.find((f) => f.column === 'note')!.nullable).toBe(true);
  });
});

describe('index planning', () => {
  it('puts the owner first for "my rows" lists and makes fixed filters partial', () => {
    const { indexes } = planIndexes({
      entities: c.entities,
      queryPatterns: [
        { id: 'Q1', entity: 'Customer', filter: [], sort: ['created_at'], where: [], by: 'x' },
        {
          id: 'Q2',
          entity: 'MenuItem',
          filter: ['category'],
          sort: [],
          where: [{ column: 'category', value: 'tea' }],
          by: 'y',
        },
      ],
    });
    expect(indexes.find((i) => i.reason === 'Q2')).toMatchObject({
      where: [{ column: 'category', value: 'tea' }],
    });
    expect(indexes.find((i) => i.reason === 'Q1')!.columns).toEqual(['created_at']);
  });
});
