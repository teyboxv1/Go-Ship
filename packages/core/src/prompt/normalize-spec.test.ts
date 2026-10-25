import { describe, expect, it } from 'vitest';
import type { BuildSpecAiOutput } from '@go-ship/schemas';
import { BuildSpecContentSchema } from '@go-ship/schemas';
import { normalizeBuildSpec, normalizeRoute } from './normalize-spec';
import { journeySpec } from './spec-text';
import { roleKey, sameRole } from './role-match';

const screen = (name: string, route: string, journeys: string[]) => ({
  name,
  route,
  roles: [],
  journeys,
  purpose: '',
  sections: [],
  shows: [],
  actions: [],
  emptyState: 'Nothing yet',
  errorState: 'Try again',
});
const rule = (id: string, screens: string[], then = 'it works') => ({
  id,
  feature: 'Order',
  given: 'g',
  when: 'w',
  then,
  edgeCases: [],
  source: 'default' as const,
  screens,
});

const sloppy: BuildSpecAiOutput = {
  entities: [
    {
      name: 'Order',
      description: '',
      fields: [],
      relations: [],
      sampleCount: 999.4,
      sampleExamples: [],
    },
    { name: ' ', description: '', fields: [], relations: [], sampleCount: 1, sampleExamples: [] },
  ],
  roles: [{ name: 'Customer', description: '', can: [], cannot: [] }],
  screens: [
    screen('Menu', 'menu', ['Customers']),
    screen('Order Details', 'Order Details', ['customer journey']),
    screen('Menu copy', '/menu', []),
  ],
  rules: [rule('rule-1', ['menu']), rule('R7', ['order details']), rule('x', [], ' ')],
};

describe('normalizeBuildSpec', () => {
  it('fixes format slips instead of rejecting the whole spec', () => {
    const s = normalizeBuildSpec(sloppy, ['Customer']);
    expect(BuildSpecContentSchema.safeParse(s).success).toBe(true);
    expect(s.screens.map((x) => x.route)).toEqual(['/menu', '/order-details', '/menu-2']);
    expect(s.rules.map((r) => r.id)).toEqual(['R1', 'R2']); // renumbered, empty "then" dropped
    expect(s.entities).toHaveLength(1);
    expect(s.entities[0]!.sampleCount).toBe(200);
    expect(s.entities[0]!.fields).toEqual([{ name: 'id', type: 'string', notes: '' }]);
  });

  it('maps journey roles and rule screens to the exact names the prompt uses', () => {
    const s = normalizeBuildSpec(sloppy, ['Customer']);
    expect(s.screens[0]!.journeys).toEqual(['Customer']);
    expect(s.screens[1]!.journeys).toEqual(['Customer']);
    expect(s.rules[0]!.screens).toEqual(['Menu']);
    expect(s.rules[1]!.screens).toEqual(['Order Details']);
    const js = journeySpec(s, 'Customer');
    expect(js.screens.map((x) => x.name)).toEqual(['Menu', 'Order Details']);
    expect(js.rules).toHaveLength(2);
  });

  it('keeps route parameters', () => {
    expect(normalizeRoute('orders/:id', 'Order')).toBe('/orders/:id');
    expect(normalizeRoute('https://x.app/Cart/', 'Cart')).toBe('/cart');
    expect(normalizeRoute('', 'Home')).toBe('/home');
  });
});

describe('role matching', () => {
  it('treats plural and filler words as the same role, but not different roles', () => {
    expect(sameRole('Customer', 'Customers')).toBe(true);
    expect(sameRole('Customer', "The customer's journey")).toBe(true);
    expect(sameRole('Shop owner', 'Shop Owners flow')).toBe(true);
    expect(sameRole('Customer', 'Barista')).toBe(false);
    expect(sameRole('Admin', 'Super admin')).toBe(false);
    expect(sameRole('العميل', 'العميل')).toBe(true);
    expect(roleKey('Business')).toBe('business'); // "ss" is not a plural
  });
});
