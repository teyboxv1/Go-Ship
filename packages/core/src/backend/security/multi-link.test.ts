import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import contract from '../__fixtures__/v1/tool-library.contract.json';
import { compileSecurityTap } from '../compile/pgtap-security';
import { securityPlan } from './plan';

/* V1: a real contract from an unfamiliar idea (a tool library) whose booking write sets several
   links the caller may not read. Each link is its own case, so the plan no longer throws. */

const c = contract as unknown as BackendContractContent;

describe('security plan with several unchecked links on one write', () => {
  it('builds one invalid-link case per link, with unique ids', () => {
    const plan = securityPlan(c);
    expect(new Set(plan.map((k) => k.id)).size).toBe(plan.length);
    const links = plan.filter((k) => k.kind === 'invalid-link' && k.entity === 'Booking');
    expect(links.length).toBeGreaterThan(1);
    for (const k of links) expect(k.id.endsWith(`/invalid-link/${k.link!.column}`)).toBe(true);
  });

  it('compiles the security tests without error', () => {
    expect(() => compileSecurityTap(c)).not.toThrow();
  });
});
