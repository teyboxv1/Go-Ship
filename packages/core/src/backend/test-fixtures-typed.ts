import type { ContractDraftAiOutput, RuleKind } from '@go-ship/schemas';
import type { Sample } from './test-fixture-helpers';

/*
 * Fake AI output for C3-A: the typed rule (kind, one-line spec, critical) a draft would give for
 * each fixture rule (plan §3). Kept apart from the fixtures, which stay as drafts stored before
 * C3 (typed from structure only). Some specs are wrong on purpose where the fixture cannot carry
 * the rule (workflow's move gate, facility's failed equipment): they must stay unresolved.
 */

type Typed = readonly [statement: string, kind: RuleKind, spec: string, critical: boolean];

const LIVE: Typed = [
  'Buyers read live listings only',
  'grant',
  'Listing read where status in live',
  true,
];
const OFFERS: Typed = ['Sellers read own offers', 'grant', 'Offer read member', true];
const POSTS: Typed = ['Own posts only', 'grant', 'Post create own', true];

export const TYPED_RULES: Record<string, readonly Typed[]> = {
  barber: [
    [
      'One booking per slot',
      'exclusion',
      'Appointment(barber,startsAt,endsAt) where status in pending,confirmed',
      true,
    ],
    [
      'Reminders',
      'external',
      '-: an SMS reaches the customer 2 hours before the appointment',
      false,
    ],
  ],
  travel: [
    [
      'Seats never negative',
      'capacity',
      'Booking per flight limit Flight.seatsLeft remaining active status in held,paid via createBooking',
      true,
    ],
    ['Server computes total', 'derived', 'Booking.total = flight.price', true],
    [
      'Search',
      'service',
      'searchFlights: every flight returned matches the origin, destination and date filters',
      false,
    ],
  ],
  perfume: [
    [
      'Stock never negative',
      'capacity',
      'OrderItem per perfume limit Perfume.stock remaining quantity quantity via placeOrder',
      true,
    ],
    ['Checkout', 'derived', 'OrderItem.unitPrice = perfume.price', true],
  ],
  marketplace: [LIVE, OFFERS],
  'live-listings': [LIVE, OFFERS],
  'marketplace-sellers': [LIVE, OFFERS],
  coffee: [['Own orders only', 'grant', 'Order read own', true]],
  clinic: [
    [
      'No overlapping visits per clinic',
      'exclusion',
      'Visit(clinic,startsAt,endsAt) where status in booked,done',
      true,
    ],
    ['Stars 1–5', 'check', 'Review.stars 1..5', true],
  ],
  review: [
    ['One review per reviewer', 'unique', 'Review(manuscript,reviewer)', true],
    [
      'Two accept reviews before accepting',
      'precondition',
      'decideManuscript in_review>accepted: count Review.manuscript where verdict in accept >= 2',
      true,
    ],
    ['Score 1–5', 'check', 'Review.score 1..5', true],
    ['Authors read own manuscripts', 'grant', 'Manuscript read own', true],
    ['No self-review', 'precondition', 'submitReview: actor is-not manuscript.authorId', true],
  ],
  huddle: [
    [
      'Close after 2h',
      'job',
      'closeExpiredSessions: a session is closed once its end time has passed',
      false,
    ],
    ['One presence per participant', 'unique', 'Presence(session,participant)', true],
    ['Present participants read signals', 'grant', 'Signal read member', true],
  ],
  workflow: [
    ['Versions are immutable', 'immutable', 'DocumentVersion', true],
    ['One approval per approver', 'unique', 'Approval(version,approver)', true],
    [
      'Move only after approval',
      'precondition',
      'moveDocument: count Approval.version where decision in approved >= 1',
      true,
    ],
    ['Unique state names', 'unique', 'WorkflowState(workflow,name)', true],
  ],
  grove: [
    ['One active pledge per sapling', 'unique', 'Pledge(sapling) where status in active', true],
    ['Species max 80', 'check', 'Sapling.species max 80', false],
    [
      'Lapse after a year',
      'job',
      '-: an active pledge becomes lapsed a year after it started',
      false,
    ],
  ],
  facility: [
    [
      'No overlaps',
      'exclusion',
      'Reservation(equipment,startsAt,endsAt) where status in booked',
      true,
    ],
    ['Members see their site', 'grant', 'Equipment read member', true],
    [
      'Failed equipment is not reservable',
      'precondition',
      'reserveEquipment: equipment.status not in failed',
      true,
    ],
    [
      'Monthly reminders',
      'job',
      'sendInspectionReminders: each site gets an inspection reminder once a month',
      false,
    ],
  ],
  workshop: [
    ['Review moves the task', 'transition', 'Task.status todo>review', true],
    [
      'Last seat once',
      'capacity',
      'SeatTaking per seat limit Seat.left remaining via takeSeat',
      true,
    ],
    ['Reviewed before done', 'transition', 'Task.status review>done', true],
  ],
  directory: [POSTS],
  'directory-public': [POSTS],
  practice: [['Own rows only', 'grant', 'Booking, Payment, MedicalNote read own', true]],
};

type DraftRule = ContractDraftAiOutput['invariants'][number];

/**
 * The sample with its draft's rules typed. A rule the fixture draft left out (Go Ship added it
 * for review) is drafted from its spec rule, with the statement Go Ship would have written.
 */
export function typedSample(s: Sample): Sample {
  const typed = TYPED_RULES[s.name] ?? [];
  const find = (statement: string) => typed.find(([t]) => statement.startsWith(t));
  const invariants: DraftRule[] = s.draft.invariants.map((d) => {
    const t = find(d.statement);
    return t ? { ...d, kind: t[1], spec: t[2], critical: t[3] } : d;
  });
  const covered = new Set(invariants.map((d) => d.rule));
  for (const r of s.spec.rules.filter((x) => !covered.has(x.id))) {
    const statement = `${r.given} — when ${r.when}, then ${r.then}`;
    const t = find(statement);
    if (t)
      invariants.push({
        rule: r.id,
        statement,
        enforcement: 'service',
        location: '',
        kind: t[1],
        spec: t[2],
        critical: t[3],
      });
  }
  return { ...s, draft: { ...s.draft, invariants } };
}
