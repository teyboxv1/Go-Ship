import type { BackendContractContent, Grant, Invariant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { grantId, grantSemantics } from '../grants/semantics';
import { compileSample } from '../test-compile';
import { barberGrants, revise, withConfirmedGrants } from '../test-fixtures-grants';
import { heldOperations, operationBlocks } from '../validate';
import { grantLink } from './link-kinds';

/*
 * C3-D2 authorization links (plan §2.3, §9.3). Proven on a grant fixture only (E6): barber with
 * the Customer's confirmed `create own` permission on Appointment, which decides createAppointment.
 * The default fixtures carry no such grant, so their grant rules stay unresolved.
 */

type C = BackendContractContent;
const LINE = 'Appointment create own';
const linked = withConfirmedGrants(barberGrants, compileSample(barberGrants.sample));
const G = linked.grants.find((g) => g.entity === 'Appointment' && g.action === 'create')!;

const withGrant = (c: C, change: (g: Grant) => Grant): C => ({
  ...c,
  grants: c.grants.map((g) => (g.id === G.id ? change(g) : g)),
});
const missOf = (c: C) => {
  const got = grantLink(c, LINE);
  return 'miss' in got ? got.miss : null;
};

/** A drafted authorization rule, typed by every validation (never by its text alone). */
const RULE: Invariant = {
  id: 'INV-9',
  source: 'R9',
  statement: 'Customers book only their own appointments',
  enforcement: 'rls',
  location: 'Appointment',
  verification: 'pgtap',
  testId: 'T-D2-GRANT',
  status: 'planned',
  needsReview: false,
  drafted: { kind: 'grant', spec: LINE, critical: true },
};
const typingOf = (c: C) => c.invariants.find((v) => v.id === RULE.id)!;

describe('C3-D2 grant links (plan §9.3)', () => {
  it('links the confirmed, enforced grant that decides every governed operation and role', () => {
    expect(grantLink(linked, LINE)).toEqual({
      ok: { kind: 'grant', entities: ['Appointment'], grants: [G.id] },
    });
  });

  it('V1: a rule naming several actions parses, and every action needs its own grant', () => {
    const miss = (line: string) => {
      const got = grantLink(linked, line);
      return 'miss' in got ? got.miss : null;
    };
    // Parsed as the table Appointment, never a table called "Appointment create".
    expect(miss('Appointment create, delete own')).toBe(
      'no confirmed permission on Appointment (delete own) enforces it yet',
    );
    // The linked create grant alone is not enough for a rule that also names read.
    expect(miss('Appointment create, read own')).toMatch(/Appointment \(read\)/);
  });

  it('1. a missing or unconfirmed grant does not link', () => {
    expect(missOf({ ...linked, grants: linked.grants.filter((g) => g.id !== G.id) })).toMatch(
      /no confirmed permission/,
    );
    expect(missOf(withGrant(linked, (g) => ({ ...g, status: 'proposed' })))).toMatch(
      /no confirmed permission/,
    );
    const denied = withGrant(linked, (g) => ({
      ...g,
      confirmation: { ...g.confirmation!, choice: 'denied' },
    }));
    expect(missOf(denied)).toMatch(/no confirmed permission/);
  });

  it('2. mutant "accept a wrong meaning hash": a confirmation for another meaning does not link', () => {
    const wrong = withGrant(linked, (g) => ({
      ...g,
      confirmation: { ...g.confirmation!, semantics: '0000000000000000' },
    }));
    expect(missOf(wrong)).toMatch(/no confirmed permission/);
    // An id that is not the hash of the meaning does not link either.
    expect(missOf(withGrant(linked, (g) => ({ ...g, id: 'G-00000000' })))).not.toBeNull();
  });

  it('3. a grant narrower than required (an operation role it does not cover) does not link', () => {
    const wider = {
      ...linked,
      operations: linked.operations.map((o) =>
        o.id === 'createAppointment' ? { ...o, roles: [...o.roles, 'Barber'] } : o,
      ),
    };
    expect(missOf(wider)).toMatch(/createAppointment runs as Barber, which no linked permission/);
  });

  it('4. a grant for the wrong role or operation does not link', () => {
    const wrongRole = {
      ...linked,
      policies: linked.policies.map((p) => (p.grant === G.id ? { ...p, role: 'Barber' } : p)),
    };
    expect(missOf(wrongRole)).toMatch(/runs as Customer/);
    const notDecided = {
      ...linked,
      validation: linked.validation.filter(
        (f) => !(f.code === 'grant-enforced' && f.subject === 'createAppointment'),
      ),
    };
    expect(missOf(notDecided)).toMatch(/createAppointment is not decided by confirmed permissions/);
    const notEnforced = { ...linked, policies: linked.policies.filter((p) => p.grant !== G.id) };
    expect(missOf(notEnforced)).toMatch(
      /no linked permission on Appointment \(create\) is enforced/,
    );
  });

  it('6. a grant that matched before but changed meaning no longer links', () => {
    const changed = withGrant(linked, (g) => ({ ...g, scope: { kind: 'all' } }));
    expect(grantSemantics(changed.grants.find((g) => g.id === G.id)!)).not.toBe(
      G.confirmation!.semantics,
    );
    expect(missOf(changed)).not.toBeNull();
    // Re-identified under its new meaning, it is a new grant nobody confirmed.
    const renamed = withGrant(changed, (g) => ({ ...g, id: grantId(g) }));
    expect(missOf(renamed)).not.toBeNull();
  });

  describe('through validation (revisions)', () => {
    const withRule = revise({ ...linked, invariants: [...linked.invariants, RULE] }, [linked]);

    it('a revision with the confirmed grant types the rule as a link to exactly that grant', () => {
      expect(typingOf(withRule)).toMatchObject({
        kind: 'grant',
        spec: { kind: 'grant', grants: [G.id] },
        typing: { state: 'typed' },
      });
      expect(heldOperations(withRule).has('createAppointment')).toBe(false);
    });

    it('5 + 7. mutant "accept a revoked grant": the next revision after revocation re-holds', () => {
      const stored = structuredClone(withRule);
      // The person withdraws the confirmation (as the barber-revoked fixture does).
      const withdrawn = withGrant(withRule, (g) => ({
        ...g,
        status: 'proposed',
        confirmation: null,
      }));
      const next = revise(withdrawn, [linked, withRule], true);
      expect(typingOf(next).typing).toMatchObject({ state: 'unresolved' });
      expect(typingOf(next).typing!.reasons.join(' ')).toMatch(/no confirmed permission/);
      expect(
        operationBlocks(next)
          .filter((f) => f.subject === 'createAppointment')
          .map((f) => f.code),
      ).toContain('grant-revoked');
      // The stored revision is never rewritten: only a new revision changes.
      expect(withRule).toEqual(stored);
    });
  });
});
