import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compiledModel } from '../migrate/versions';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { barberGrants, revise, withConfirmedGrants } from '../test-fixtures-grants';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { upgradeContract } from '../upgrade';
import { heldOperations } from '../validate';
import { activationHistory, revisionActivated } from './activate';

/*
 * C2-C activation history: derived from the stored revisions, monotonic, and failing closed. A
 * contract's own `grantActivated` only adds; removing it (or a model reset) restores nothing.
 */

type C = BackendContractContent;
const base = compileSample(barberGrants.sample);
const activated = revise(withConfirmedGrants(barberGrants, base), [base]);
const ALL = ['confirmAppointment', 'createAppointment', 'listBarbers'];
const strip = (c: C): C => ({ ...c, grantActivated: undefined });
const held = (c: C) => [...heldOperations(c)].sort();

describe('activation history', () => {
  it('projects that never activated grants keep C0/C1 exactly (no list, model 2)', () => {
    for (const s of [...SAMPLES, ...UNFAMILIAR]) {
      const c = compileSample(s);
      expect(c.grantActivated).toBeUndefined();
      expect(compiledModel(c)).toBe(2);
    }
  });

  it('is read from every stored revision, not only the latest, and only grows', () => {
    const withdrawn = revise(base, [base, activated], true);
    expect(held(withdrawn)).toEqual(ALL);
    // The latest revision stripped of its list: the earlier stored revision still counts.
    const again = revise(base, [base, activated, strip(withdrawn)], true);
    expect(held(again)).toEqual(ALL);
    expect(again.grantActivated).toEqual(ALL);
    expect(compiledModel(again)).toBe(3);
    // Only a stripped revoked revision is stored (no list, no grant policy): its holds count.
    expect(withdrawn.policies.some((p) => p.grant)).toBe(false);
    expect(held(revise(base, [base, strip(withdrawn)], true))).toEqual(ALL);
  });

  it('fails closed: grant policies with no operation named count every operation on them', () => {
    const inconsistent = {
      ...strip(activated),
      validation: activated.validation.filter((f) => f.code !== 'grant-enforced'),
    };
    expect([...revisionActivated(inconsistent)].sort()).toEqual(ALL);
    expect([...activationHistory([base])]).toEqual([]);
  });

  it('survives an upgrade (re-validation of the stored revision) and a recompile', () => {
    // Confirmations withdrawn on the stored row, its list removed: its own findings still count.
    const stored = { ...strip(activated), grants: base.grants };
    const up = upgradeContract(stored, 2).content;
    expect(held(up)).toEqual(ALL);
    expect(up.grantActivated).toEqual(ALL);
    // With the earlier revisions passed, as the service does.
    expect(held(upgradeContract(stored, 2, undefined, [base, activated]).content)).toEqual(ALL);
  });

  it('a proposed or unresolved grant never lifts the hold; only a new confirmation does', () => {
    const withdrawn = revise(base, [base, activated], true);
    expect(withdrawn.grants.every((g) => g.status !== 'confirmed')).toBe(true);
    const proposed = revise(
      { ...base, grants: withdrawn.grants.map((g) => ({ ...g, status: 'proposed' as const })) },
      [base, activated, withdrawn],
      true,
    );
    expect(held(proposed)).toEqual(ALL);
    const reconfirmed = revise(
      withConfirmedGrants(barberGrants, base),
      [base, activated, withdrawn],
      true,
    );
    expect(held(reconfirmed)).toEqual([]);
  });
});
