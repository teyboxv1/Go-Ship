import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES, type Sample } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { marketplaceGrants, revise, withConfirmedGrants } from '../test-fixtures-grants';
import { marketplaceSellers } from '../test-fixtures-seller';
import { practice } from '../test-fixtures-tenantless';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { directory, directoryPublic, liveListings } from '../test-fixtures-visibility';
import { heldOperations } from '../validate';
import { typeRules } from './index';

/*
 * C3-A typing over every fixture with the fake AI's typed rules (plan §3): 41 rules in 17
 * fixtures. Typing is metadata only: no operation, policy, grant or finding changes, so no
 * operation becomes executable. Unresolved rules get a closed decision.
 */

const ALL: Sample[] = [
  ...SAMPLES,
  ...UNFAMILIAR,
  workshop,
  directory,
  directoryPublic,
  liveListings,
  marketplaceSellers,
  practice,
];

const T = (kind: string) => `typed:${kind}`;
const K = (kind: string) => `contract:${kind}`;
const U = 'unresolved:-';

const EXPECTED: Record<string, string[]> = {
  barber: [T('exclusion'), K('external')],
  travel: [T('capacity'), T('derived'), K('service')],
  perfume: [T('capacity'), T('derived')],
  marketplace: [U, U],
  coffee: [U],
  clinic: [T('exclusion'), T('check')],
  review: [T('unique'), T('precondition'), T('check'), U, T('precondition')],
  huddle: [K('job'), T('unique'), U],
  workflow: [T('immutable'), T('unique'), U, T('unique')],
  grove: [T('unique'), T('check'), K('job')],
  facility: [T('exclusion'), U, U, K('job')],
  // C3-C1 (E1): "last seat once" is a remaining capacity over SeatTaking rows.
  workshop: [T('transition'), T('capacity'), T('transition')],
  directory: [U],
  'directory-public': [U],
  'live-listings': [U, U],
  'marketplace-sellers': [U, U],
  practice: [U],
};

const stateOf = (c: BackendContractContent) =>
  c.invariants.map((v) => `${v.typing!.state}:${v.kind ?? '-'}`);

describe.each(ALL.map((s): [string, Sample] => [s.name, s]))('typing: %s', (name, s) => {
  const base = compileSample(s);
  const typed = compileSample(typedSample(s));

  it('types every rule as the plan expects', () => {
    expect(stateOf(typed)).toEqual(EXPECTED[name]);
    for (const v of typed.invariants) {
      if (v.typing!.state !== 'unresolved') expect(v.typing!.basis).toBe('draft');
      expect(v.spec?.kind).toBe(v.kind);
    }
  });

  // C3-C1: an untyped transaction rule holds its operation; typing it into a kind whose artifact
  // ships is the only release, and typing never holds anything new.
  it('holds the same operations, typed or not, except one a shipped transaction rule releases', () => {
    const held = heldOperations(base);
    for (const id of heldOperations(typed)) expect(held.has(id), id).toBe(true);
    const released = [...held].filter((id) => !heldOperations(typed).has(id));
    expect(released).toEqual(name === 'perfume' ? ['placeOrder'] : []);
  });

  it('changes nothing but the rules and their decisions', () => {
    const again = typeRules(base);
    expect({ ...again, invariants: base.invariants, unresolved: base.unresolved }).toEqual(base);
    expect(again).toEqual(base); // deterministic: typing a typed contract gives the same contract
  });

  it('gives every unresolved rule a closed decision naming why', () => {
    const open = typed.invariants.filter((v) => v.typing!.state === 'unresolved');
    const decisions = typed.unresolved.filter((d) => d.id.startsWith('rule-typing-'));
    expect(decisions.map((d) => d.subject)).toEqual(open.map((v) => v.id));
    for (const [d, v] of decisions.map((x, i) => [x, open[i]!] as const)) {
      expect(d.default).toBe('closed');
      expect(d.question).toContain(v.typing!.reasons[0]!);
    }
  });
});

it('covers all 41 fixture rules: 21 typed, 5 contracts, 15 unresolved', () => {
  const all = Object.values(EXPECTED).flat();
  expect(all).toHaveLength(41);
  expect(all.filter((x) => x.startsWith('typed')).length).toBe(21);
  expect(all.filter((x) => x.startsWith('contract')).length).toBe(5);
  expect(all.filter((x) => x === U).length).toBe(15);
});

describe('authorization links need confirmed, typed grants (plan §10.3)', () => {
  const sample = typedSample({ ...marketplaceGrants.sample, name: 'marketplace-sellers' });
  const confirmed = withConfirmedGrants({ ...marketplaceGrants, sample }, compileSample(sample));
  const rule = (c: BackendContractContent, id: string) => c.invariants.find((v) => v.id === id)!;

  it('links "sellers read own offers" to the confirmed shop-member grant', () => {
    const v = rule(confirmed, 'INV-2');
    expect(v.typing!.state).toBe('typed');
    expect(v.spec).toMatchObject({ kind: 'grant', entities: ['Offer'] });
    const ids = v.spec?.kind === 'grant' ? v.spec.grants : [];
    for (const id of ids)
      expect(confirmed.grants.find((g) => g.id === id)).toMatchObject({
        status: 'confirmed',
        scope: { kind: 'member' },
      });
  });

  it('keeps "live listings only" unresolved: no confirmed grant carries the live slice', () => {
    expect(rule(confirmed, 'INV-1').typing!.state).toBe('unresolved');
    expect(heldOperations(confirmed).has('browseListings')).toBe(true);
  });

  it('drops the link once the grant is denied or withdrawn', () => {
    const denied = {
      ...confirmed,
      grants: confirmed.grants.map((g) =>
        g.confirmation
          ? { ...g, confirmation: { ...g.confirmation, choice: 'denied' as const } }
          : g,
      ),
    };
    expect(rule(typeRules(denied), 'INV-2').typing!.state).toBe('unresolved');
    const withdrawn = revise({ ...confirmed, grants: [] }, [confirmed], true);
    expect(rule(withdrawn, 'INV-2').typing!.state).toBe('unresolved');
  });
});

describe('criticality is monotonic (plan §10.7)', () => {
  const grove = UNFAMILIAR.find((s) => s.name === 'grove')!;
  const typed = typedSample(grove);
  const species = (c: BackendContractContent) =>
    c.invariants.find((v) => v.statement === 'Species max 80')!;

  it('the draft cannot unmark a rule Go Ship classifies as critical', () => {
    expect(typed.draft.invariants.find((d) => d.statement === 'Species max 80')!.critical).toBe(
      false,
    );
    expect(species(compileSample(typed)).critical).toBe(true);
  });

  it('a rule critical in a stored revision stays critical after a new draft unmarks it', () => {
    const lapse = (c: BackendContractContent) => c.invariants.find((v) => v.source === 'R3')!;
    const marked = {
      ...typed,
      draft: {
        ...typed.draft,
        invariants: typed.draft.invariants.map((d) =>
          d.rule === 'R3' ? { ...d, critical: true } : d,
        ),
      },
    };
    const first = compileSample(marked);
    expect(lapse(first).critical).toBe(true);
    const next = revise(compileSample(typed), [first]);
    expect(lapse(compileSample(typed)).critical).toBe(false);
    expect(lapse(next).critical).toBe(true);
  });

  it('a critical rule a new draft drops is carried, unresolved, and holds what it held', () => {
    const review = UNFAMILIAR.find((s) => s.name === 'review')!;
    const first = compileSample(review);
    const dropped = compileSample({
      ...review,
      draft: {
        ...review.draft,
        invariants: review.draft.invariants.filter((d) => d.rule !== 'R5'),
      },
      spec: { ...review.spec, rules: review.spec.rules.filter((r) => r.id !== 'R5') },
    });
    expect(dropped.invariants.some((v) => v.source === 'R5')).toBe(false);
    const next = revise(dropped, [first]);
    const carried = next.invariants.find((v) => v.source === 'R5')!;
    expect(carried).toMatchObject({ carried: true, critical: true, location: 'submitReview' });
    expect(carried.typing!.state).toBe('unresolved');
    expect(next.unresolved.some((d) => d.subject === carried.id)).toBe(true);
    expect(heldOperations(next).has('submitReview')).toBe(true);
  });
});
