import type { HowItWorksCopy } from '../types';

/*
 * The before/after showcase: one illustrative booking app built two ways. These are mockups,
 * labelled as such on the page; nothing here is a measured result.
 */
const covered = (done: string[]) =>
  [
    'Calendar',
    'Booking form',
    'Sign-in',
    'Double-booking check',
    'Confirmation',
    'Cancellation rules',
    'Saved data',
  ].map((label) => ({ label, done: done.includes(label) }));

export const compareCopy = (brand: string): HowItWorksCopy['compare'] => ({
  ideaLabel: 'The starting idea',
  idea: 'An appointment booking app for my salon.',
  days: [
    { day: 'Mon', date: '14' },
    { day: 'Tue', date: '15' },
    { day: 'Wed', date: '16' },
    { day: 'Thu', date: '17' },
    { day: 'Fri', date: '18' },
  ],
  coveredLabel: 'Requirements covered',
  direct: {
    heading: 'Direct prompt',
    caption: 'The idea sent straight to an AI tool',
    appTitle: 'Book an appointment',
    account: 'No account',
    dayLabel: 'Choose a day',
    timeLabel: 'Choose a time',
    slots: ['9:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'].map((time) => ({
      time,
      state: time === '10:00' ? ('double' as const) : ('free' as const),
    })),
    status: {
      tone: 'warn',
      text: '10:00 was already booked, but nothing stopped a second booking.',
    },
    cta: 'Book',
    covered: covered(['Calendar', 'Booking form']),
  },
  goShip: {
    heading: `With ${brand}`,
    caption: 'The same idea, planned first',
    appTitle: 'Lumen Salon',
    account: 'Sara A.',
    dayLabel: 'Choose a day',
    timeLabel: 'Available times · Haircut, 45 min',
    slots: [
      { time: '9:00', state: 'free' },
      { time: '10:00', state: 'taken' },
      { time: '11:00', state: 'picked' },
      { time: '12:00', state: 'taken' },
      { time: '14:00', state: 'free' },
      { time: '15:00', state: 'free' },
      { time: '16:00', state: 'taken' },
      { time: '17:00', state: 'free' },
    ],
    status: {
      tone: 'good',
      text: 'Tue 15, 11:00 is held for you. A confirmation email is sent when you book.',
    },
    extra: 'Free cancellation up to 24 hours before. Your bookings are saved to your account.',
    cta: 'Confirm booking',
    covered: covered([
      'Calendar',
      'Booking form',
      'Sign-in',
      'Double-booking check',
      'Confirmation',
      'Cancellation rules',
      'Saved data',
    ]),
  },
  note: `Illustrative mockups, not test results. A detailed direct prompt can work well too; ${brand} helps you find what to ask for before you build.`,
});

export const changesCopy = (brand: string): HowItWorksCopy['changes'] => ({
  caption: `What a plan adds to the same booking idea (illustrative)`,
  columns: ['Area', 'Direct prompt', `With ${brand}`],
  rows: [
    {
      area: 'Product requirements',
      direct: 'A calendar and a booking form.',
      goShip:
        'Services, time slots, bookings, client accounts and an owner view, listed as features.',
    },
    {
      area: 'User journeys',
      direct: 'Pick a time and press Book. What happens next is left open.',
      goShip: 'Book, see the slot held, get a confirmation email, cancel from your account.',
    },
    {
      area: 'Business rules',
      direct: 'Not mentioned, so two clients can take the same slot.',
      goShip: 'One booking per slot. Free cancellation until 24 hours before.',
    },
    {
      area: 'Backend constraints',
      direct: 'Unclear; data may stay in the browser.',
      goShip: 'Bookings saved in a database that refuses overlapping bookings.',
    },
    {
      area: 'Permissions and access',
      direct: 'No accounts; anyone can book under any name.',
      goShip: 'Clients see only their own bookings; only the owner confirms them.',
    },
    {
      area: 'Verification',
      direct: 'Done when it looks right.',
      goShip: 'Done when the booking flow works and the generated access tests pass.',
    },
  ],
  note: 'Illustrative example. The questions you get depend on your idea.',
});
