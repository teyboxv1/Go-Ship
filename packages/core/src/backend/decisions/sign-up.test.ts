import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { toolLibrary } from '../test-fixtures-toollib';
import { rolesSection } from '../pack/roles';
import { applySignUpRoles, keepSignUp, signUpRefusal, undecidedSignUp } from './sign-up';
import { OWNER } from './test-decide';

/*
 * Output quality F-01: the owner decides once which roles every new account gets. A role that
 * works for the app, or reaches more than the person's own rows, is refused.
 */

const c = { ...toolLibrary(), revision: 1 };
const set = (roles: string[], revision = 1) =>
  applySignUpRoles(c, { projectId: 'p', revision, roles }, OWNER).content;

describe('roles for new accounts', () => {
  it('nothing is given until the owner decides, and the pack says so', () => {
    expect(c.signUp).toBeUndefined();
    expect(undecidedSignUp(c).sort()).toEqual(['Borrower', 'Tool owner']);
    expect(rolesSection(c).join('\n')).toContain('set_sign_up_roles');
  });

  it('keeps the decision with who, when and which revision', () => {
    expect(set(['Tool owner', 'Borrower', 'Borrower']).signUp).toEqual({
      roles: ['Borrower', 'Tool owner'],
      revision: 2,
      ...OWNER,
    });
    expect(rolesSection(set(['Borrower'])).join('\n')).toMatch(
      /Sign-up gives every new account \*\*Borrower\*\*/,
    );
  });

  it('refuses a stale revision, an unknown role and every role that runs the app', () => {
    expect(() => set(['Borrower'], 0)).toThrow(/Reload and decide again/);
    expect(() => set(['Nobody'])).toThrow(/cannot give Nobody/);
    for (const name of ['Admin', 'Salon Manager', 'shop_staff', 'SuperUser', 'Support agent']) {
      const x = { ...c, roles: [...c.roles, { ...c.roles[0]!, name }] };
      expect(signUpRefusal(x, name), name).not.toBeNull();
    }
  });

  it('refuses a role that changes rows of other people, whatever its name', () => {
    const wide = c.policies.find((p) => p.role === 'Borrower')!;
    const x = {
      ...c,
      policies: [...c.policies, { ...wide, action: 'update' as const, condition: 'all' as const }],
    };
    expect(signUpRefusal(x, 'Borrower')).toMatch(/update everyone's/);
  });

  it('a later revision drops a role whose access grew, with a finding', () => {
    const decided = set(['Borrower', 'Tool owner']);
    const wide = c.policies.find((p) => p.role === 'Borrower')!;
    const grown = {
      ...decided,
      signUp: undefined,
      policies: [...c.policies, { ...wide, action: 'delete' as const, condition: 'all' as const }],
    };
    const next = keepSignUp(grown, decided);
    expect(next.signUp?.roles).toEqual(['Tool owner']);
    expect(next.validation.map((f) => f.code)).toContain('sign-up-role-removed');
  });

  it('no staff-like role of any sample can be given by sign-up', () => {
    for (const s of SAMPLES) {
      const x = compileSample(s, 'typescript');
      for (const r of x.roles.filter((y) => /admin|staff|manager|owner/i.test(y.name)))
        if (
          x.policies.some((p) => p.role === r.name && p.condition === 'all' && p.action !== 'read')
        )
          expect(signUpRefusal(x, r.name), `${s.name} ${r.name}`).not.toBeNull();
    }
  });
});
