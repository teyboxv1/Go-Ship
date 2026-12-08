import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSecurityTap } from '../compile/pgtap-security';
import { compileSample } from '../test-compile';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { securityPlan } from './plan';

/* C2-D: the security plan is deterministic, has positive controls, and reads grants, not names. */

const contracts = GRANT_FIXTURES.map((fx) => ({
  name: fx.name,
  c: withConfirmedGrants(fx, compileSample(fx.sample)),
}));

/** The same contract with every application role renamed (names carry no meaning). */
function renameRoles(c: BackendContractContent): BackendContractContent {
  let json = JSON.stringify(c);
  c.roles.forEach((r, i) => {
    json = json.split(`"${r.name}"`).join(`"zz-role-${i}"`);
  });
  return JSON.parse(json) as BackendContractContent;
}

/** A containment rule's id spells its table and role (`P-Barber.read.Customer.all`): not compared. */
const shape = (c: BackendContractContent) =>
  securityPlan(c).map(
    (k) =>
      `${k.id.startsWith('P-') ? `P ${k.kind} ${k.operation}` : k.id} ${k.expect} ${k.caller}/${k.row}`,
  );

describe('security plan (C2-D)', () => {
  for (const { name, c } of contracts) {
    it(`${name}: deterministic, unique ids, every grant case has a positive control`, () => {
      const plan = securityPlan(c);
      expect(securityPlan(c)).toEqual(plan);
      expect(new Set(plan.map((k) => k.id)).size).toBe(plan.length);
      const grants = new Set(plan.filter((k) => k.grant).map((k) => k.grant));
      for (const g of grants)
        expect(plan.some((k) => k.grant === g && k.kind === 'allowed')).toBe(true);
      // Positive controls exist wherever a grant is enforced (a revoked contract may have none).
      if (grants.size)
        expect(plan.filter((k) => k.grant && k.expect === 'allow').length).toBeGreaterThan(0);
    });

    it(`${name}: renaming roles changes no case or expectation`, () => {
      expect(shape(renameRoles(c))).toEqual(shape(c));
    });

    it(`${name}: every case is in the Supabase file, tagged or listed unsupported with a reason`, () => {
      const tap = compileSecurityTap(c);
      expect(tap.cases.map((x) => x.id)).toEqual(securityPlan(c).map((k) => k.id));
      for (const k of tap.cases) {
        const mark =
          k.status === 'generated' ? `[${k.id}]` : `-- unsupported [${k.id}]: ${k.reason}`;
        expect(tap.sql).toContain(mark);
        if (k.status === 'unsupported') expect(k.reason).toBeTruthy();
      }
    });
  }

  it('an own-scope create never lets the caller name another owner', () => {
    const perfume = contracts.find((x) => x.name === 'perfume-grants')!.c;
    const forged = securityPlan(perfume).filter(
      (k) => k.kind === 'other-owner' && k.action === 'create',
    );
    expect(forged.length).toBeGreaterThan(0);
    for (const k of forged) expect(k.expect).toBe('deny');
  });
});
