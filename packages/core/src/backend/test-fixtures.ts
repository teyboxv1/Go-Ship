/* The four sample apps of the Phase 2 plan, small but realistic. Tests only. */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

import { clinic } from './test-fixtures-clinic';
import { coffee, marketplace, perfume } from './test-fixtures-commerce';

export { clinic, coffee, marketplace, perfume };
export type { Sample };

export const barber: Sample = {
  name: 'barber',
  blueprint: bp('Customers book a barber and a time slot; barbers manage their schedule.', [
    'Book an appointment slot with a barber',
    'Sign in to book; reminders by SMS',
  ]),
  spec: spec(
    [
      entity('Barber', [f('name', 'string')]),
      entity('Appointment', [
        f('barber', 'Barber id'),
        f('startsAt', 'date time'),
        f('status', 'enum(pending|confirmed|cancelled)'),
      ]),
    ],
    ['Customer', 'Barber'],
    [
      rule('R1', 'Booking', 'A taken slot cannot be booked again'),
      rule('R2', 'Reminders', 'SMS 2h before'),
    ],
  ),
  draft: {
    operations: [
      op('listBarbers', 'query', 'public', 'Barber', 'Customer', '', 'none', 'read'),
      op(
        'createAppointment',
        'command',
        'authenticated',
        'Appointment, Barber',
        'Customer',
        'barber, startsAt, endsAt',
        'overlap:Appointment(barber,startsAt)',
        'create',
      ),
      op(
        'confirmAppointment',
        'command',
        'authenticated',
        'Appointment',
        'Barber',
        '',
        'none',
        'transition',
      ),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'One booking per slot',
        enforcement: 'constraint',
        location: 'Appointment(barber,startsAt)',
      },
    ],
    stateMachines: [
      'Appointment.status: pending>confirmed by Barber via confirmAppointment; pending>cancelled by Customer via cancelAppointment',
    ],
    queryPatterns: ['Appointment: filter barber,startsAt; sort startsAt; by listAppointments'],
    ownership: ['Appointment: customer'],
    checks: [],
    derived: [],
  },
};

export const travel: Sample = {
  name: 'travel',
  blueprint: bp(
    'Search flights and hotels, book and pay online.',
    [
      'Search flights by destination and date',
      'Book and pay with card at checkout',
      'Email confirmation',
    ],
    ['Checkout allows guest booking without logging in or signing up'],
  ),
  spec: spec(
    [
      entity('Flight', [
        f('origin', 'string'),
        f('destination', 'string'),
        f('departDate', 'date'),
        f('price', 'number', 'SAR'),
        f('seatsLeft', 'number'),
      ]),
      entity('Booking', [
        f('flight', 'Flight id'),
        f('total', 'number'),
        f('email', 'string'),
        f('status', 'enum(held|paid|cancelled)'),
      ]),
    ],
    ['Guest', 'Traveler', 'Admin'],
    [
      rule('R1', 'Search', 'Results match the filters'),
      rule('R2', 'Booking', 'Seats never go below zero'),
      rule('R3', 'Payment', 'Total computed by server'),
    ],
  ),
  draft: {
    operations: [
      op('searchFlights', 'query', 'public', 'Flight', 'Guest, Traveler', '', 'none', 'read'),
      op(
        'createBooking',
        'command',
        'public',
        'Booking, Flight',
        'Guest, Traveler',
        'flight, email',
        'lock:Flight',
        'create',
      ),
      op('handlePaymentWebhook', 'command', 'internal', 'Booking', '', '', 'none', 'transition'),
    ],
    invariants: [
      {
        rule: 'R2',
        statement: 'Seats never negative',
        enforcement: 'transaction',
        location: 'createBooking',
      },
      {
        rule: 'R3',
        statement: 'Server computes total',
        enforcement: 'service',
        location: 'createBooking',
      },
    ],
    stateMachines: ['Booking.status: held>paid by Payments via handlePaymentWebhook'],
    queryPatterns: ['Flight: filter origin,destination,departDate; sort price; by searchFlights'],
    ownership: ['Booking: traveler'],
    checks: [],
    derived: [],
  },
};

export const SAMPLES = [barber, travel, perfume, marketplace, coffee, clinic];
