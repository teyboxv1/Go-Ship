import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it, vi } from 'vitest';

// Mutant switch: the generated suite without the [INV-n] refusal cases named here.
const mutant = vi.hoisted(() => ({ dropTests: [] as string[] }));
vi.mock('./c3b-evidence', async (load) => {
  const real = await load<typeof import('./c3b-evidence')>();
  return {
    ...real,
    shippedOutput: (...a: Parameters<typeof real.shippedOutput>) => {
      const out = real.shippedOutput(...a);
      const gone = (t: string) => mutant.dropTests.some((id) => t.includes(`[${id}]`));
      return { ...out, tests: out.tests.filter((t) => !gone(t)) };
    },
  };
});

import { invariantPlan } from '../compile/invariants';
import { heldOf } from '../decisions/test-decide';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import { validateContract } from '../validate';
import { shippedOutput } from './c3b-evidence';
import { dependedRules, filledOperations, ruleGap } from './c3d3-evidence';

/*
 * C3-D3 release gate (plan §9.2 states 3–4, §4 mutations). travel createBooking runs only while
 * every rule it depends on is proven in the shipped pack. Each mutant removes one piece of that
 * evidence and must leave the operation held or failing closed, never running unproven.
 */

type C = BackendContractContent;
const typed = () => compileSample(typedSample(travel));
const op = (c: C) => c.operations.find((o) => o.id === 'createBooking')!;
const holdOf = (c: C) =>
  c.validation.find((f) => f.code === 'critical-rule-unenforced' && f.subject === 'createBooking');

/** Breaks the drafted typed spec of these rules (they become unresolved), then re-validates. */
const untype = (c: C, ids: string[]) =>
  validateContract({
    ...c,
    validation: [],
    invariants: c.invariants.map((v) =>
      ids.includes(v.id) && v.drafted ? { ...v, drafted: { ...v.drafted, spec: '-' } } : v,
    ),
  });

describe('C3-D3 release evidence for travel createBooking', () => {
  it('typed travel: released, both rules proven in the shipped pack, no hold', () => {
    const c = typed();
    const out = shippedOutput(c);
    expect(filledOperations(c, out).map((o) => o.id)).toEqual(['createBooking']);
    const rules = dependedRules(c, op(c), out);
    expect(rules.map((v) => v.id)).toEqual(['INV-1', 'INV-2']);
    expect(rules.map((v) => ruleGap(c, op(c), v, out))).toEqual([null, null]);
    expect(holdOf(c)).toBeUndefined();
  });

  it('untyped travel (stored before C3): nothing fills total, nothing ships, still fails closed', () => {
    const c = compileSample(travel);
    expect(filledOperations(c)).toEqual([]);
    expect(invariantPlan(c).artifacts).toEqual([]);
  });

  it('M1 the derived bound refusal case is missing: createBooking is held', () => {
    mutant.dropTests = ['INV-2'];
    try {
      const c = typed();
      expect(heldOf(c)).toContain('createBooking');
      expect(holdOf(c)!.message).toContain('no bound [INV-2] refusal case');
    } finally {
      mutant.dropTests = [];
    }
  });

  it('M2 the capacity bound refusal case is missing: createBooking is held', () => {
    mutant.dropTests = ['INV-1'];
    try {
      const c = typed();
      expect(heldOf(c)).toContain('createBooking');
      expect(holdOf(c)!.message).toContain('no bound [INV-1] refusal case');
    } finally {
      mutant.dropTests = [];
    }
  });

  it('M3–M6 each missing piece of shipped evidence is named (artifact, pack, operation, typing)', () => {
    const c = typed();
    const out = shippedOutput(c);
    const [cap, der] = dependedRules(c, op(c), out);
    const art = (k: string) => out.plan.artifacts.find((a) => a.kind === k)!;
    const without = (k: string) => ({
      ...out,
      plan: { ...out.plan, artifacts: out.plan.artifacts.filter((a) => a.kind !== k) },
    });
    expect(ruleGap(c, op(c), cap!, without('capacity'))).toBe(
      'no capacity artifact ships for INV-1',
    );
    const withheld = {
      ...out,
      plan: { ...out.plan, withheld: [{ id: 'INV-2', name: art('derived').name, reason: 'x' }] },
    };
    expect(ruleGap(c, op(c), der!, withheld)).toBe('INV-2 is withheld from the pack');
    const notGoverning = {
      ...out,
      plan: {
        ...out.plan,
        artifacts: out.plan.artifacts.map((a) =>
          a.kind === 'capacity' ? { ...a, operations: [] } : a,
        ),
      },
    };
    expect(ruleGap(c, op(c), cap!, notGoverning)).toBe(
      'goship_capacity_bookings_flight_id does not govern createBooking',
    );
    const untypedRule = { ...der!, typing: undefined };
    expect(ruleGap(c, op(c), untypedRule, out)).toBe('INV-2 is not typed');
  });

  it('M7 the capacity rule is not typed: createBooking is held, never left to oversell', () => {
    const c = untype(typed(), ['INV-1']);
    expect(invariantPlan(c).artifacts.map((a) => a.kind)).toEqual(['derived']);
    expect(heldOf(c)).toContain('createBooking');
    expect(holdOf(c)!.message).toContain('INV-1');
  });

  it('M8 the derived rule is not typed: total is never filled, so it fails closed again', () => {
    const c = untype(typed(), ['INV-2']);
    expect(filledOperations(c)).toEqual([]);
    expect(invariantPlan(c).withheld.map((w) => w.id)).toEqual(['INV-1']);
    expect(invariantPlan(c).artifacts).toEqual([]);
  });
});
