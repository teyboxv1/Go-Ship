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
