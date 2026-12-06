import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { perfume } from '../test-fixtures';
import { conditionsFromText, conditionsFromWhere, typedValue } from './conditions';

/* C2-A, correction 3: conditions are typed structures; nothing that looks like SQL is trusted. */

const c = compileSample(perfume);
const Perfume = c.entities.find((e) => e.name === 'Perfume')!;
const Order = c.entities.find((e) => e.name === 'Order')!;
const field = (n: string) => Perfume.fields.find((f) => f.name === n)!;
const text = (e: typeof Perfume, t: string) => conditionsFromText(e, t, c.stateMachines);

describe('typed values', () => {
  it('reads a literal only as the field type, never across types', () => {
    expect(typedValue(field('published'), 'true')).toEqual({ ok: true, value: true });
    expect(typedValue(field('published'), '1')).toEqual({ ok: false });
    expect(typedValue(field('stock'), '12')).toEqual({ ok: true, value: 12 });
    expect(typedValue(field('stock'), '1.5')).toEqual({ ok: false });
    expect(typedValue(field('price'), '12abc')).toEqual({ ok: false });
    expect(typedValue(field('name'), "'Oud'")).toEqual({ ok: true, value: 'Oud' });
    expect(typedValue(field('id'), 'x')).toEqual({ ok: false });
  });
});

describe('draft condition text', () => {
  it('types field = value pairs, one-of values and state-machine states', () => {
    expect(text(Perfume, 'published = true and stock=3')).toEqual([
      { kind: 'equals', field: { entity: 'Perfume', field: 'published' }, value: true },
      { kind: 'equals', field: { entity: 'Perfume', field: 'stock' }, value: 3 },
    ]);
    expect(text(Perfume, 'name = a|b')).toEqual([
      { kind: 'in', field: { entity: 'Perfume', field: 'name' }, values: ['a', 'b'] },
    ]);
    expect(text(Order, 'status = paid|shipped')).toEqual([
      { kind: 'state', field: { entity: 'Order', field: 'status' }, in: ['paid', 'shipped'] },
    ]);
    expect(text(Perfume, '')).toEqual([]);
  });

  it.each([
    'published = true or 1=1',
    'price > 0',
    'stock != 0',
    'nosuchfield = 1',
    'published = yes',
    'costPrice <= price',
  ])('keeps %s verbatim as unsupported', (t) => {
    const out = text(Perfume, t);
    expect(out.some((x) => x.kind === 'unsupported')).toBe(true);
    for (const x of out) if (x.kind === 'unsupported') expect(t).toContain(x.text);
  });

  it('keeps SQL-looking text on a text field as an inert literal, never as an expression', () => {
    for (const v of ['(select name from users)', "'x'; drop table perfumes"])
      expect(text(Perfume, `name = ${v}`)).toEqual([
        { kind: 'equals', field: { entity: 'Perfume', field: 'name' }, value: v },
      ]);
  });

  it('refuses a state that is not in the machine', () => {
    expect(text(Order, 'status = refunded')).toEqual([
      { kind: 'unsupported', text: 'status = refunded' },
    ]);
  });
});

describe('policy fixed slices', () => {
  it('types a column = value slice by the column it names', () => {
    expect(conditionsFromWhere(Perfume, [{ column: 'published', value: 'true' }])).toEqual([
      { kind: 'equals', field: { entity: 'Perfume', field: 'published' }, value: true },
    ]);
    expect(conditionsFromWhere(Perfume, [{ column: 'missing', value: '1' }])).toEqual([
      { kind: 'unsupported', text: 'missing = 1' },
    ]);
  });
});
