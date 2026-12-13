import type { BackendContractContent, Invariant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { planInvariants } from '../compile/invariants';
import { compileSample } from '../test-compile';
import { typedSample } from '../test-fixtures-typed';
import { grove, huddle, workflow } from '../test-fixtures-unfamiliar';
import { travel } from '../test-fixtures';
import { contractBlocked, withoutHeld } from '../validate';
import { COMPILED_RULE, shippedRuleHolds } from '../validate/invariants';
import { c3bEvidence, shippedOutput } from './c3b-evidence';

/*
 * C3-D2 (plan §2.2, §4 mutations, §9.2): a table rule counts as enforced only by a typed C3-B
 * artifact that ships with its marker and a bound [INV-n] refusal case. Each mutant below is one
 * way a rule could be counted as enforced when it is not; every one must be caught.
 */

type C = BackendContractContent;
const wf = compileSample(typedSample(workflow));
const gr = compileSample(typedSample(grove));
const rule = (c: C, id: string) => c.invariants.find((v) => v.id === id)!;
const withRule = (c: C, id: string, change: (v: Invariant) => Invariant): C => ({
  ...c,
  invariants: c.invariants.map((v) => (v.id === id ? change(v) : v)),
});
const proof = (c: C, id: string) => c3bEvidence(c, rule(c, id));
const reason = (c: C, id: string) => {
  const p = proof(c, id);
  return p.ok ? null : p.reason;
};

describe('C3-D2 C3-B evidence', () => {
  it('workflow INV-1/2/4 and grove INV-1 are enforced by their shipped artifacts', () => {
    expect(proof(wf, 'INV-1')).toMatchObject({ ok: true, artifact: { kind: 'immutable' } });
    expect(proof(wf, 'INV-2')).toMatchObject({ ok: true, artifact: { kind: 'unique' } });
    expect(proof(wf, 'INV-4')).toMatchObject({ ok: true, artifact: { kind: 'unique' } });
    expect(proof(gr, 'INV-1')).toMatchObject({
      ok: true,
      artifact: { kind: 'unique', where: { column: 'status', in: ['active'] } },
    });
    for (const c of [wf, gr]) {
      const ok = c.validation.filter((f) => f.code === COMPILED_RULE).map((f) => f.subject);
      expect(ok.sort()).toEqual(c === wf ? ['INV-1', 'INV-2', 'INV-4'] : ['INV-1']);
    }
  });

  it('huddle INV-3 (an unresolved authorization rule) has no artifact and keeps blocking', () => {
    const h = compileSample(typedSample(huddle));
    expect(reason(h, 'INV-3')).toMatch(/not typed/);
    expect(contractBlocked(h).map((f) => `${f.code}:${f.subject}`)).toEqual([
      'invariant-unenforced:INV-3',
    ]);
  });

  it('untyped fixtures (no typed rule) stay blocked exactly as before', () => {
    expect(contractBlocked(compileSample(grove)).map((f) => f.subject)).toEqual(['INV-1']);
    expect(contractBlocked(compileSample(workflow)).length).toBeGreaterThan(0);
  });

  describe('mutants', () => {
    it('M1 "count a rule as compiled when it is not": unresolved, contract or uncompiled', () => {
      const unresolved = withRule(wf, 'INV-2', (v) => ({
        ...v,
        typing: { state: 'unresolved', basis: 'none', reasons: [] },
      }));
      expect(reason(unresolved, 'INV-2')).toMatch(/not typed/);
      const noSpec = withRule(wf, 'INV-2', (v) => ({ ...v, spec: undefined }));
      expect(reason(noSpec, 'INV-2')).toMatch(/not typed/);
      const server = withRule(wf, 'INV-2', (v) => ({
        ...v,
        spec: { kind: 'service', operation: null, outcome: '' },
      }));
      expect(reason(server, 'INV-2')).toMatch(/not a C3-B database kind/);
      // A rule the shipped plan does not build (its table gone from the plan's view).
      const gone = { ...wf, entities: wf.entities.filter((e) => e.name !== 'Approval') };
      expect(reason(gone, 'INV-2')).not.toBeNull();
    });

    it('M2 "ignore the bound-test requirement": no [INV-n] refusal case, no release', () => {
      const out = shippedOutput(wf);
      const unbound = { ...out, tests: out.tests.filter((t) => !t.includes('[INV-2]')) };
      expect(c3bEvidence(wf, rule(wf, 'INV-2'), unbound)).toMatchObject({
        ok: false,
        reason: /bound \[INV-2\]/,
      });
      // A marker check alone is not a bound case.
      const markerOnly = {
        ...out,
        tests: out.tests.filter((t) => !(t.includes('[INV-2]') && t.includes('throws_ok('))),
      };
      expect(c3bEvidence(wf, rule(wf, 'INV-2'), markerOnly).ok).toBe(false);
    });

    it("M3 the artifact must be on the rule's own table and columns", () => {
      const other = withRule(wf, 'INV-2', (v) => ({ ...v, location: 'Approval(version)' }));
      expect(reason(other, 'INV-2')).toMatch(/constrains/);
      const table = withRule(wf, 'INV-2', (v) => ({ ...v, location: 'Document(title)' }));
      expect(reason(table, 'INV-2')).not.toBeNull();
      const onOp = withRule(wf, 'INV-2', (v) => ({ ...v, location: 'approveVersion' }));
      expect(reason(onOp, 'INV-2')).toMatch(/located on an operation/);
    });

    it('M4 an rls rule counts only as an immutable artifact', () => {
      const rls = withRule(wf, 'INV-2', (v) => ({ ...v, enforcement: 'rls' }));
      expect(reason(rls, 'INV-2')).toMatch(/\(rls\) is not enforced by a unique artifact/);
      expect(proof(wf, 'INV-1').ok).toBe(true); // INV-1 is rls, typed immutable
    });

    it('M5 test-only and withheld artifacts never count (travel capacity / derived)', () => {
      const t = compileSample(typedSample(travel));
      const all = planInvariants(t, { all: true }).artifacts.flatMap((a) => a.ids);
      expect(all).toEqual(expect.arrayContaining(['INV-1', 'INV-2']));
      for (const id of ['INV-1', 'INV-2']) expect(proof(t, id).ok).toBe(false);
    });

    it('M6 the shipped pack must equal the prediction (E1): otherwise the rule blocks again', () => {
      expect(shippedRuleHolds(wf, withoutHeld(wf))).toBe(wf);
      const drifted = withRule(withoutHeld(wf), 'INV-4', (v) => ({
        ...v,
        typing: { state: 'unresolved', basis: 'none', reasons: [] },
      }));
      const back = shippedRuleHolds(wf, drifted);
      expect(contractBlocked(back).map((f) => `${f.code}:${f.subject}`)).toEqual([
        'invariant-unenforced:INV-4',
      ]);
      expect(back.validation.some((f) => f.code === COMPILED_RULE && f.subject === 'INV-4')).toBe(
        false,
      );
      expect(contractBlocked(back)[0]!.message).toMatch(
        /in the pack Go Ship ships \(INV-4 is not typed\)/,
      );
    });
  });
});
