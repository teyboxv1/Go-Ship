/* Clinic sample: lists of your own rows, updates, staff-only moves, child records, input checks. */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

export const clinic: Sample = {
  name: 'clinic',
  blueprint: bp('Patients book visits at clinics, change the reason, and review finished visits.', [
    'Patients sign in and book a visit slot with a clinic',
    'Doctors finish visits; patients review them',
  ]),
  spec: spec(
    [
      entity('Clinic', [f('name', 'string')]),
      entity('Visit', [
        f('clinic', 'Clinic id'),
        f('startsAt', 'date time'),
        f('endsAt', 'date time'),
        f('reason', 'string', 'max 200 chars'),
        f('status', 'enum(booked|done|cancelled)'),
      ]),
      entity('Review', [
        f('visit', 'Visit id'),
        f('stars', 'number', '1–5'),
        f('comment', 'string'),
      ]),
    ],
    ['Patient', 'Doctor'],
    [
      rule('R1', 'Visits', 'Two visits at one clinic never overlap'),
      rule('R2', 'Reviews', 'Stars are between 1 and 5'),
    ],
  ),
  draft: {
    operations: [
      op('listClinics', 'query', 'public', 'Clinic', 'Patient', '', 'none', 'read'),
      op('listMyVisits', 'query', 'authenticated', 'Visit', 'Patient', '', 'none', 'read'),
      op(
        'bookVisit',
        'command',
        'authenticated',
        'Visit, Clinic',
        'Patient',
        'clinic, startsAt, endsAt, reason',
        'overlap:Visit(clinic,startsAt,endsAt)',
        'create',
      ),
      op(
        'changeVisitReason',
        'command',
        'authenticated',
        'Visit',
        'Patient',
        'reason',
        'none',
        'update',
      ),
      op('finishVisit', 'command', 'authenticated', 'Visit', 'Doctor', '', 'none', 'transition'),
      op(
        'addReview',
        'command',
        'authenticated',
        'Review, Visit',
        'Patient',
        'visit, stars, comment',
        'none',
        'create',
      ),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'No overlapping visits per clinic',
        enforcement: 'constraint',
        location: 'Visit(clinic,startsAt,endsAt)',
      },
      { rule: 'R2', statement: 'Stars 1–5', enforcement: 'constraint', location: 'Review(stars)' },
    ],
    stateMachines: ['Visit.status: booked>done by Doctor via finishVisit'],
    queryPatterns: ['Visit: filter clinic; sort startsAt; by listMyVisits'],
    ownership: ['Visit: patient', 'Review: via Visit'],
    checks: ['Review.stars: 1..5'],
    derived: [],
  },
};
