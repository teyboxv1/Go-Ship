import type { ApplicationEvidence, ManifestRule, TestManifest } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { ruleStatuses } from './rule-status';

const rule = (id: string, generation: ManifestRule['generation']): ManifestRule => ({
  id,
  statement: `rule ${id}`,
  generation,
  reason: `why ${id}`,
  tag: `[${id}]`,
  names: [],
  min: generation === 'agent' ? 1 : 0,
});

const manifest = {
  revision: 3,
  rules: [
    rule('INV-1', 'bound'),
    rule('INV-2', 'unbound'),
    rule('INV-3', 'agent'),
    rule('INV-4', 'held'),
    rule('INV-5', 'unsupported'),
    rule('INV-6', 'agent'),
  ],
} as unknown as TestManifest;

const run = (revision: number, rules: ApplicationEvidence['rules']) => ({ revision, rules });
const out = (id: string, state: ApplicationEvidence['rules'][number]['state']) => ({
  id,
  statement: '',
  state,
  detail: `${state} ${id}`,
});

describe('V1 rule status (five plain states)', () => {
  it('before any Build Check: enforced, requires implementation, or blocked for safety', () => {
    expect(ruleStatuses(manifest).map((r) => r.state)).toEqual([
      'enforced',
      'enforced_untested',
      'requires_implementation',
      'blocked',
      'blocked',
      'requires_implementation',
    ]);
  });

  it("after a check: the user's run is reported (never verified), an unproven agent rule is not verified", () => {
    const e = run(3, [
      out('INV-1', 'reported'),
      out('INV-3', 'reported'),
      out('INV-4', 'reported'),
      out('INV-6', 'not_verified'),
    ]);
    const got = ruleStatuses(manifest, e);
    expect(got.map((r) => r.state)).toEqual([
      'reported',
      'enforced_untested',
      'reported',
      // A held rule stays blocked whatever a run says.
      'blocked',
      'blocked',
      'implemented_not_verified',
    ]);
  });

  it("another revision's run never counts", () => {
    const got = ruleStatuses(manifest, run(2, [out('INV-3', 'reported')]));
    expect(got.find((r) => r.id === 'INV-3')?.state).toBe('requires_implementation');
  });
});
