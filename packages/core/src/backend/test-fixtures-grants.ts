import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { confirmed, grant } from './grants/test-grants';
import { validateContract } from './validate';
import { f, type Sample } from './test-fixture-helpers';
import { barber, perfume } from './test-fixtures';
import { review } from './test-fixtures-unfamiliar';
import { marketplaceSellers } from './test-fixtures-seller';
import { typedSample } from './test-fixtures-typed';

/*
 * Controlled confirmed-grant fixtures (C2-C staged activation, tests and CI only). Each takes a
 * sample, has a named person confirm some grants (Go Ship's own proposals, or explicit decisions
 * where the proposal is unresolved or narrower), and validates again: the operations whose every
 * grant is confirmed and enforceable are then decided by grants on all three stacks. Nothing in
 * the product confirms a grant before C2-E; existing projects are never activated by this.
 */

type C = BackendContractContent;

export interface GrantFixture {
  name: string;
  sample: Sample;
  /** The grants a person confirms (proposals of the validated contract, or new decisions). */
  decide: (c: C) => Grant[];
  /**
   * C2-C revocation: a next revision keeping only these of the confirmed grants (the others are
   * withdrawn), validated against the stored revisions (the activated one is history).
   */
  keep?: (g: Grant) => boolean;
}

const policyGrants = (c: C, skip: (g: Grant) => boolean = () => false) =>
  c.grants.filter((g) => g.source.kind === 'policy' && !skip(g));
const role = (r: string) => ({ kind: 'role' as const, role: r });
const list = (entity: string, ...fields: string[]) => ({
  kind: 'list' as const,
  fields: fields.map((field) => ({ entity, field })),
});

/** Barber: Go Ship's proposals, and "barbers may confirm any appointment" (held until now). */
export const barberGrants: GrantFixture = {
  name: 'barber-grants',
  sample: barber,
  decide: (c) => [
    ...policyGrants(c),
    grant({
      principal: role('Barber'),
      entity: 'Appointment',
      action: 'update',
      fields: list('Appointment', 'status'),
    }),
  ],
};

/**
 * Perfume: the proposals, with the shopper's own profile narrowed to id and name. C3-C1: its draft
 * types the stock rule, so placeOrder is live with stock enforced (an untyped one is held).
 */
export const perfumeGrants: GrantFixture = {
  name: 'perfume-grants',
  sample: typedSample(perfume),
  decide: (c) => {
    const profile = c.grants.find((g) => g.entity === 'Customer' && g.action === 'read')!;
    return [
      ...policyGrants(c, (g) => g.id === profile.id),
      grant({
        principal: profile.principal,
        entity: profile.entity,
        action: profile.action,
        scope: profile.scope,
        fields: list('Customer', 'id', 'fullName'),
      }),
    ];
  },
};

/** The seller marketplace with a buyer's note on offers that no operation writes (C0 allowed it). */
const sellersWithNote: Sample = {
  ...marketplaceSellers,
  name: 'marketplace-grants',
  spec: {
    ...marketplaceSellers.spec,
    entities: marketplaceSellers.spec.entities.map((e) =>
      e.name === 'Offer' ? { ...e, fields: [...e.fields, f('note', 'string')] } : e,
    ),
  },
};

/** Marketplace sellers: every proposal (shop membership, buyers' own offers). */
export const marketplaceGrants: GrantFixture = {
  name: 'marketplace-grants',
  sample: sellersWithNote,
  decide: (c) => policyGrants(c),
};

/** Review: both grants assignReviewer needs (it stays held: its second write is not generated). */
export const reviewGrants: GrantFixture = {
  name: 'review-grants',
  sample: review,
  decide: () => [
    grant({
      principal: role('Editor'),
      entity: 'Assignment',
      action: 'create',
      fields: list('Assignment', 'manuscript', 'dueAt'),
    }),
    grant({
      principal: role('Editor'),
      entity: 'Manuscript',
      action: 'update',
      fields: list('Manuscript', 'status'),
    }),
  ],
};

/** Barber activated, then every confirmation withdrawn: its operations stay held (C2-C). */
export const barberRevoked: GrantFixture = {
  ...barberGrants,
  name: 'barber-revoked',
  keep: () => false,
};

/**
 * Barber, partly confirmed (C2 remediation): customers' own bookings and the barbers' confirmation
 * only. The barber list is decided by nobody, so guests and every signed-in user keep reading it
 * exactly as before (a grant never changes who may call an operation it does not decide).
 */
export const barberPartial: GrantFixture = {
  name: 'barber-partial',
  sample: barber,
  decide: (c) => [
    ...policyGrants(c, (g) => !(g.entity === 'Appointment' && g.action === 'create')),
    grant({
      principal: role('Barber'),
      entity: 'Appointment',
      action: 'update',
      fields: list('Appointment', 'status'),
    }),
  ],
};

/** The fixtures whose generated packs run in CI on every stack. */
export const GRANT_FIXTURES = [
  barberGrants,
  perfumeGrants,
  marketplaceGrants,
  barberRevoked,
  barberPartial,
];

/**
 * The next revision as the service makes it: validated against the stored revisions (oldest
 * first; the activation history). `withdrawn`: the person withdrew the latest revision's
 * confirmations, so none carries forward (confirmation and revocation UX are C2-D/E).
 */
export function revise(next: C, stored: C[], withdrawn = false): C {
  const last = stored.at(-1) ?? null;
  const previous = last && withdrawn ? { ...last, grants: [] } : last;
  return validateContract({ ...next, validation: [] }, previous, stored);
}

/** The validated contract with the fixture's grants confirmed by a named person. */
export function withConfirmedGrants(fx: GrantFixture, validated: C): C {
  const activated = confirmGrants(fx, validated);
  if (!fx.keep) return activated;
  const kept = activated.grants.filter((g) => !g.confirmation || fx.keep!(g));
  const withdrawn = validated.grants.filter((g) => !kept.some((k) => k.id === g.id));
  return revise({ ...validated, grants: [...kept, ...withdrawn] }, [validated, activated], true);
}

function confirmGrants(fx: GrantFixture, validated: C): C {
  const decided = fx
    .decide(validated)
    .map((g) =>
      confirmed(
        validated,
        { ...g, source: { kind: 'decision', ref: fx.name }, status: 'proposed' },
        'fixture-editor',
      ),
    );
  const ids = new Set(decided.map((g) => g.id));
  return validateContract({
    ...validated,
    grants: [...decided, ...validated.grants.filter((g) => !ids.has(g.id))],
  });
}
