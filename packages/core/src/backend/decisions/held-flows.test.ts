import type { Sample } from '../test-fixtures';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, perfume } from '../test-fixtures';
import { marketplaceGrants } from '../test-fixtures-grants';
import { grove, huddle, review, workflow } from '../test-fixtures-unfamiliar';
import { chainOf, decide, failedFor, viewOf, type Choice } from './test-decide';
import { operationStates } from './view';

/*
 * C2-E held operations, end to end: the decision is shown with what it affects, applied, the
 * contract revalidated into a new revision, and an operation stays held while an independent
 * requirement is still unsupported. Expected outcomes are the engine's, not business logic.
 */

const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };

interface Flow {
  name: string;
  sample: Sample;
  grants: string[];
  /** Operation → failed codes after the decisions ([] = generated from the grants). */
  after: Record<string, string[]>;
}

const FLOWS: Flow[] = [
  { name: 'barber', sample: barber, grants: ['G-50be84c7'], after: { confirmAppointment: [] } },
  { name: 'perfume', sample: perfume, grants: ['G-d78b7ffe'], after: { getSalesTotals: [] } },
  {
    // An invariant (INV-1, "live listings only") is not tied to a filter: C3, not a permission.
    name: 'marketplace browse',
    sample: marketplaceGrants.sample,
    grants: ['G-9af389c5', 'G-5249e6ee'],
    after: { browseListings: ['unresolved-permission'] },
  },
  {
    name: 'marketplace offer',
    sample: marketplaceGrants.sample,
    grants: ['G-556c151c'],
    after: { makeOffer: ['linked-row-unreadable'] },
  },
  {
    // Both grants confirmed does not unlock assignReviewer: its second write is unsupported.
    name: 'review assign',
    sample: review,
    grants: ['G-c0914194', 'G-02d732be'],
    after: {
      assignReviewer: ['effect-unsupported', 'unresolved-permission'],
      decideManuscript: [],
    },
  },
  {
    name: 'review reviewer',
    sample: review,
    grants: ['G-dcd44b61', 'G-2bbdf07d'],
    after: { listAssigned: [], submitReview: ['linked-row-unreadable'] },
  },
  {
    name: 'huddle',
    sample: huddle,
    grants: ['G-4b74fc06', 'G-d8818171', 'G-714b2220', 'G-a1c50c85', 'G-1fb8c2e2'],
    after: {
      joinSession: ['linked-row-unreadable'],
      openSession: ['linked-row-unreadable'],
      listSignals: [],
      sendSignal: ['linked-row-unreadable'],
    },
  },
  {
    name: 'grove',
    sample: grove,
    grants: ['G-738dccff', 'G-6ee8a68d', 'G-721858b7'],
    after: { pledgeSapling: ['linked-row-unreadable'] },
  },
  {
    name: 'workflow',
    sample: workflow,
    grants: ['G-178746f5', 'G-7efe61d4', 'G-afefa097', 'G-c0d8e2f4', 'G-37a70b05'],
    after: {
      approveVersion: ['linked-row-unreadable'],
      listDocuments: [],
      moveDocument: [],
      saveVersion: [],
      defineState: ['linked-row-unreadable'],
    },
  },
];

describe('held operations through the permission review', () => {
  for (const f of FLOWS)
    it(`${f.name}: decide, revalidate, and hold what is still unsupported`, () => {
      const c = compileSample(f.sample);
      for (const g of f.grants) {
        const v = viewOf(c, g);
        expect(v.state).toBe('needs-decision');
        expect(v.operations.length).toBeGreaterThan(0);
      }
      const ops = Object.keys(f.after);
      for (const op of ops) expect(operationStates(c).get(op)?.state).toBe('held');
      const out = decide(chainOf(c), ...f.grants.map((g) => [g, YES] as [string, Choice]));
      expect(out.latest.revision).toBe(2);
      for (const op of ops) {
        expect(failedFor(out.latest, op), op).toEqual(f.after[op]);
        const state = operationStates(out.latest).get(op);
        expect(state?.state, op).toBe(f.after[op]!.length ? 'held' : 'granted');
        if (state?.state === 'held') expect(state.reasons.length).toBeGreaterThan(0);
      }
    });

  it('revoking every decision keeps each activated operation held (monotonic history)', () => {
    const f = FLOWS.find((x) => x.name === 'workflow')!;
    const on = decide(
      chainOf(compileSample(f.sample)),
      ...f.grants.map((g) => [g, YES] as [string, Choice]),
    );
    const off = decide(on, ...f.grants.map((g) => [g, { choice: 'revoke' }] as [string, Choice]));
    for (const op of Object.keys(f.after)) {
      expect(operationStates(off.latest).get(op)?.state, op).toBe('held');
      expect(off.latest.grantActivated).toContain(op);
    }
  });
});
