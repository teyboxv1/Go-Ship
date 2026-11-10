import { describe, expect, it } from 'vitest';
import { architectures } from '@go-ship/content';
import type { BuildSpecAiOutput, BuildSpecContent } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { architectureText, nameAs, projectStructure } from './architecture';
import { normalizeBuildSpec } from './normalize-spec';

const next = architectures.find((a) => a.id === 'nextjs')!;
const screen = (name: string) => ({
  name,
  route: `/${name.toLowerCase()}`,
  roles: [],
  journeys: [],
  purpose: '',
  sections: [],
  shows: [],
  actions: [],
  emptyState: 'e',
  errorState: 'r',
});
const entity = (name: string) => ({
  name,
  description: '',
  fields: [{ name: 'id', type: 'string', notes: '' }],
  relations: [],
  sampleCount: 3,
  sampleExamples: [],
});
const spec: BuildSpecContent = {
  entities: [entity('MenuItem'), entity('Order')],
  roles: [],
  screens: [screen('Menu'), screen('Cart'), screen('Rewards')],
  rules: [],
  structure: {
    features: [
      { folder: 'ordering', purpose: 'Browse and order', screens: ['Menu', 'Cart'] },
      { folder: 'loyalty', purpose: 'Stars and rewards', screens: ['Rewards'] },
    ],
    extraFolders: [{ path: 'src/i18n', purpose: 'Arabic and English strings' }],
  },
};

describe('project folder structure', () => {
  it('names things the way the stack does', () => {
    expect(nameAs('kebab', 'Menu Item')).toBe('menu-item');
    expect(nameAs('kebab', 'MenuItem')).toBe('menu-item');
    expect(nameAs('snake', 'Menu Item')).toBe('menu_item');
    expect(nameAs('camel', 'menu item')).toBe('menuItem');
  });

  it('fills the base structure with the AI-tailored feature folders, entity files and extras', () => {
    const text = architectureText(next, projectStructure(next, { spec }));
    expect(text).toContain('- `src/features/` — ');
    expect(text).toContain('  - `ordering/` — Browse and order (screens: Menu, Cart)');
    expect(text).toContain('  - `loyalty/` — Stars and rewards (screens: Rewards)');
    expect(text).toContain('Files: `menu-item.ts`, `order.ts`');
    expect(text).toContain('`src/i18n/` — Arabic and English strings (added for this project)');
    expect(text).toContain('only when a second feature needs it');
  });

  it('falls back to the Blueprint sections, and to a plain pattern with nothing known', () => {
    const bp = emptyBlueprint({
      modules: [
        { id: 'm', name: 'Order Ahead', source: 'inferred', status: 'confirmed', featureIds: [] },
      ],
    });
    expect(architectureText(next, projectStructure(next, { blueprint: bp }))).toContain(
      '  - `order-ahead/` — Order Ahead',
    );
    expect(architectureText(next)).toContain('`src/features/<feature>/`');
  });

  it('keeps the AI tailoring safe: unique names, real screens, extras only under src, max 3', () => {
    const raw = {
      entities: [],
      roles: [],
      screens: [screen('Menu')],
      rules: [],
      structure: {
        features: [
          { folder: 'src/features/Ordering Flow', purpose: ' Order ', screens: ['menu', 'Nope'] },
          { folder: 'ordering-flow', purpose: 'dup', screens: [] },
          { folder: '  ', purpose: 'empty', screens: [] },
        ],
        extraFolders: [
          { path: './src/i18n/', purpose: 'two languages' },
          { path: 'src/components', purpose: 'already in base' },
          { path: '../outside', purpose: 'escape' },
          { path: 'lib/x', purpose: 'other root' },
        ],
      },
    } satisfies BuildSpecAiOutput;
    const s = normalizeBuildSpec(
      raw,
      [],
      next.folders.map((f) => f.path),
    ).structure!;
    expect(s.features).toEqual([{ folder: 'ordering-flow', purpose: 'Order', screens: ['Menu'] }]);
    expect(s.extraFolders).toEqual([{ path: 'src/i18n', purpose: 'two languages' }]);
  });
});
