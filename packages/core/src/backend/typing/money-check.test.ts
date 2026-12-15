import { describe, expect, it } from 'vitest';
import { OWN_SERVER_IDENTITY } from '../compile/identity';
import { schemaDiff } from '../migrate/schema-diff';
import { invariantPlan } from '../compile/invariants';
import { toolLibrary } from '../test-fixtures-toollib';
import { typescriptSql } from '../stacks/typescript/migration';

/*
 * Output quality F-18 (monetary units): "deposit 0..1000" is dollars and the column holds cents.
 * The typed rule once kept 1000 as it was, so the database refused every deposit over $10.
 */
describe('a money limit in a typed rule', () => {
  const c = toolLibrary();

  it('is stored in minor units and reuses the table’s own check', () => {
    const rule = c.invariants.find((v) => v.id === 'INV-2')!;
    expect(rule.spec).toMatchObject({ test: { op: 'range', min: 0, max: 100000 } });
    const artifact = invariantPlan(c).artifacts.find((a) => a.ids.includes('INV-2'))!;
    expect(artifact).toMatchObject({ kind: 'check', reused: true });
  });

  it('leaves no second, tighter limit in the database', () => {
    const sql = typescriptSql(c);
    expect(sql).toMatch(/"deposit_amount" <= 100000/);
    expect(sql).not.toMatch(/"deposit_amount" <= 1000\b/);
  });
});

describe('a database already deployed with the old limit', () => {
  const next = toolLibrary();
  const old = {
    ...next,
    invariants: next.invariants.map((v) =>
      v.id === 'INV-2' && v.spec?.kind === 'check'
        ? { ...v, spec: { ...v.spec, test: { op: 'range' as const, min: 0, max: 1000 } } }
        : v,
    ),
  };
  const id = OWN_SERVER_IDENTITY;

  it('drops it on upgrade, and only it', () => {
    const dropped = schemaDiff(old, next, id).steps.filter((s) => s.kind === 'drop-check');
    expect(dropped.map((s) => s.sql)).toEqual([
      expect.stringContaining('drop constraint if exists "tools_deposit_amount_range_rule"'),
    ]);
    expect(schemaDiff(next, next, id).steps).toEqual([]);
  });

  it('keeps a limit whose rule is gone from the next revision', () => {
    const without = { ...next, invariants: next.invariants.filter((v) => v.id !== 'INV-2') };
    expect(schemaDiff(old, without, id).steps).toEqual([]);
  });
});
