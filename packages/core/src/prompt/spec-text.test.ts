import type { BuildSpecContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { journeySpec, ruleChecks, specGaps } from './spec-text';

const spec: BuildSpecContent = {
  entities: [],
  roles: [],
  screens: [
    {
      name: 'Menu',
      route: '/menu',
      roles: [],
      journeys: ['Customer'],
      purpose: '',
      sections: [],
      shows: [],
      actions: [],
      emptyState: '',
      errorState: '',
    },
    {
      name: 'Admin',
      route: '/admin',
      roles: [],
      journeys: ['Owner'],
      purpose: '',
      sections: [],
      shows: [],
      actions: [],
      emptyState: '',
      errorState: '',
    },
  ],
  rules: [
    {
      id: 'R1',
      feature: 'Loyalty stars',
      given: 'g',
      when: 'w',
      then: '10 stars shown',
      edgeCases: [],
      source: 'user',
      screens: ['Menu'],
    },
    {
      id: 'R2',
      feature: 'Sold out',
      given: 'g',
      when: 'w',
      then: 'Add disabled',
      edgeCases: [],
      source: 'default',
      screens: ['admin'],
    },
  ],
};

describe('build spec helpers', () => {
  it('reports features without a rule and pages without a screen', () => {
    expect(specGaps(spec, ['Loyalty stars', 'Gift cards'], ['Menu', 'Rewards'])).toEqual([
      'No business rule for feature: Gift cards',
      'No screen spec for page: Rewards',
    ]);
  });
  it('picks the screens and rules of one journey (case-insensitive)', () => {
    const js = journeySpec(spec, 'owner');
    expect(js.screens.map((s) => s.name)).toEqual(['Admin']);
    expect(js.rules.map((r) => r.id)).toEqual(['R2']);
  });
  it('turns each rule "then" into a testable check', () => {
    expect(ruleChecks(spec.rules)).toEqual(['R1: 10 stars shown', 'R2: Add disabled']);
  });
});

describe('specGaps matches short AI labels to long requirements', () => {
  const labels = [
    'Flights: search bar',
    'Flights: results sorting',
    'Flights: filters',
    'Flights: Mada payment',
    'Hotels: search',
    'Hotels: filters',
    'Hotels: detail page',
    'Hotels: ratings and reviews',
    'Hotels: payment',
    'Destinations: homepage section',
    'Destinations: country page',
    'Account: sign up and log in',
    'Account: booking history',
    'Account: booking confirmation',
    'Admin: hotel and offer management',
    'Admin: statistics',
    'Admin: commissions',
  ];
  const s = {
    ...spec,
    rules: labels.map((feature, i) => ({ ...spec.rules[0]!, id: `R${i + 1}`, feature })),
  };
  const features = [
    'Flight search bar with From, To, dates, passengers',
    'Flight results sorted from cheapest to most expensive',
    'Filters to customize flight search results: price range, stops',
    'Book flights and pay with Mada cards',
    'Hotel search covering countries worldwide with booking details',
    'Hotel detail page showing all services and details',
    'Ratings and reviews from previous hotel guests',
    'Hotel payment either on arrival or with Mada cards',
    'Filters to customize hotel search results: price per night, stars',
    'Homepage section showing selected countries as recommended destinations',
    'Country page showing top tourist attractions',
    'User sign up, log in and personal accounts',
    'Admin management of hotels, offers and other platform content',
    'Admin booking statistics and analytics',
    'Admin tracking of commission earned per booking',
    'User booking history in their account',
    'Booking confirmation summary after payment',
  ];

  it('the travel spec covers every feature', () => {
    expect(specGaps(s, features, [])).toEqual([]);
  });

  it('still reports a feature no rule talks about', () => {
    expect(specGaps(s, ['Loyalty points for frequent flyers'], [])).toEqual([
      'No business rule for feature: Loyalty points for frequent flyers',
    ]);
  });
});
