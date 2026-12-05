import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

/*
 * T-SEC-3 (fix plan §6): a tenantless app with three privately owned tables reached through
 * different owner paths, plus a shared catalog. `Practitioner` and `Manager` hit the old
 * staff / admin name lists on purpose. Tests only.
 *
 * Deviation from the plan text: the payment operation is `makePayment`, not `payBooking`. Until
 * C1 adds operation effects, the legacy verb rule reads "pay…" as an update, which would hold it.
 */
export const practice: Sample = {
  name: 'practice',
  blueprint: bp('Customers book services, pay online and keep private medical notes.', [
    'Book a service and pay online with a card',
    'Keep private medical notes',
  ]),
  spec: spec(
    [
      entity('Service', [f('name', 'string')]),
      entity('Booking', [f('service', 'Service id'), f('startsAt', 'date time')]),
      entity('Payment', [f('booking', 'Booking id'), f('amount', 'number')]),
      entity('MedicalNote', [f('notes', 'text'), f('contactPhone', 'string')]),
    ],
    ['Customer', 'Practitioner', 'Manager'],
    [rule('R1', 'Privacy', 'Customers see only their own bookings, payments and notes')],
  ),
  draft: {
    operations: [
      op('listServices', 'query', 'public', 'Service', 'Customer'),
      op('createBooking', 'command', 'authenticated', 'Booking', 'Customer', 'service, startsAt', 'unique:Booking(service,startsAt)'),
      op('listMyBookings', 'query', 'authenticated', 'Booking', 'Customer'),
      op('makePayment', 'command', 'authenticated', 'Payment, Booking', 'Customer', 'booking, amount'),
      op('listMyPayments', 'query', 'authenticated', 'Payment', 'Customer'),
      op('addNote', 'command', 'authenticated', 'MedicalNote', 'Customer', 'notes, contactPhone'),
      op('listMyNotes', 'query', 'authenticated', 'MedicalNote', 'Customer'),
      op('listAllBookings', 'query', 'authenticated', 'Booking', 'Practitioner'),
      op('readNotes', 'query', 'authenticated', 'MedicalNote', 'Practitioner'),
      op('editService', 'command', 'authenticated', 'Service', 'Manager', 'name'),
    ],
    invariants: [
      { rule: 'R1', statement: 'Own rows only', enforcement: 'rls', location: 'Booking, Payment, MedicalNote' },
    ],
    stateMachines: [],
    queryPatterns: ['Booking: filter startsAt; sort startsAt; by listMyBookings'],
    ownership: ['Booking: customer', 'Payment: via Booking', 'MedicalNote: customer'],
    checks: [],
    derived: [],
  },
};
