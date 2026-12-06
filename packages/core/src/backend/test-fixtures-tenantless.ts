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
      op('listServices', 'query', 'public', 'Service', 'Customer', '', 'none', 'read'),
      op(
        'createBooking',
        'command',
        'authenticated',
        'Booking',
        'Customer',
        'service, startsAt',
        'unique:Booking(service,startsAt)',
        'create',
      ),
      op('listMyBookings', 'query', 'authenticated', 'Booking', 'Customer', '', 'none', 'read'),
      op(
        'makePayment',
        'command',
        'authenticated',
        'Payment, Booking',
        'Customer',
        'booking, amount',
        'none',
        'create',
      ),
      op('listMyPayments', 'query', 'authenticated', 'Payment', 'Customer', '', 'none', 'read'),
      op(
        'addNote',
        'command',
        'authenticated',
        'MedicalNote',
        'Customer',
        'notes, contactPhone',
        'none',
        'create',
      ),
      op('listMyNotes', 'query', 'authenticated', 'MedicalNote', 'Customer', '', 'none', 'read'),
      op(
        'listAllBookings',
        'query',
        'authenticated',
        'Booking',
        'Practitioner',
        '',
        'none',
        'read',
      ),
      op('readNotes', 'query', 'authenticated', 'MedicalNote', 'Practitioner', '', 'none', 'read'),
      op('editService', 'command', 'authenticated', 'Service', 'Manager', 'name', 'none', 'update'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Own rows only',
        enforcement: 'rls',
        location: 'Booking, Payment, MedicalNote',
      },
    ],
    stateMachines: [],
    queryPatterns: ['Booking: filter startsAt; sort startsAt; by listMyBookings'],
    ownership: ['Booking: customer', 'Payment: via Booking', 'MedicalNote: customer'],
    checks: [],
    derived: [],
  },
};
