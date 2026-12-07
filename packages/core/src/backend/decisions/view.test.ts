import { describe, expect, it } from 'vitest';
import { rolesSection } from '../pack/roles';
import { compileSample } from '../test-compile';
import { barber, perfume } from '../test-fixtures';
import { roleProvisioning, unprovisionable } from './provisioning';
import { chainOf, decide, viewOf, type Choice } from './test-decide';
import { backendDecisionsView } from '.';

/* C2-E: what the person reads, and how roles named by permissions are given to people. */

const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const b = compileSample(barber);

describe('permission views', () => {
  it('says who, what, which rows and fields, and what "nobody" means', () => {
    const v = viewOf(b, 'G-50be84c7');
    expect(v.sentence).toBe(
      'People with the Barber role can change every Appointment row (fields: status).',
    );
    expect(v.ifDenied).toContain('confirmAppointment');
    expect(v.risks).toEqual(['owned-rows']);
    expect(v.needsAcknowledgement).toBe(true);
    expect(v.operations).toEqual([
      expect.objectContaining({ operation: 'confirmAppointment', state: 'held' }),
    ]);
  });

  it('counts states and never reports an operation as deployed-verified', () => {
    const view = backendDecisionsView(
      { ...b, projectId: 'p', revision: 1, createdAt: '' } as never,
      'not-recorded',
    );
    expect(view.counts['needs-decision']).toBe(view.decisions.length);
    expect(view.operations.every((o) => o.deployed === 'not-verified')).toBe(true);
    expect(view.operations.every((o) => o.executed === 'not-recorded')).toBe(true);
  });
});

describe('role provisioning', () => {
  it('only the owner gives a role; signed-out and unknown roles cannot be provisioned', () => {
    const roles = roleProvisioning(b, b.grants);
    expect(roles.find((r) => r.role === 'Barber')).toMatchObject({ mode: 'operator' });
    expect(unprovisionable(b, 'anon')).toMatch(/not a role accounts can hold/);
    expect(unprovisionable(b, 'Ghost')).toMatch(/no Ghost role/);
  });

  it('the pack explains how to give a role once a permission requires it, and not before', () => {
    expect(rolesSection(b)).toEqual([]);
    const on = decide(chainOf(compileSample(perfume)), ['G-d78b7ffe', YES]);
    const lines = rolesSection(on.latest).join('\n');
    expect(lines).toContain('## Giving people a role');
    expect(lines).toContain("values ('<the person''s user id>', 'Admin');");
    expect(lines).toMatch(/nobody can give one to themselves/);
  });
});
