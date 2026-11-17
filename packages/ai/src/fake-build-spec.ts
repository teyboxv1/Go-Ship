import type { BuildSpecAiOutput } from '@go-ship/schemas';
import type { BuildSpecInput } from './types';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'page';

/** Deterministic stand-in for tests: one screen per page, one rule per feature. */
export function fakeBuildSpec(i: BuildSpecInput): BuildSpecAiOutput {
  const pages = i.pages.length ? i.pages : ['Home'];
  return {
    entities: [
      {
        name: 'Item',
        description: 'Main record of the product',
        fields: [
          { name: 'id', type: 'string', notes: '' },
          { name: 'name', type: 'string', notes: '' },
        ],
        relations: [],
        sampleCount: 8,
        sampleExamples: ['Example item'],
      },
    ],
    roles: (i.users.length ? i.users : ['User']).map((u) => ({
      name:
        u
          .split(/[—:,.]/)[0]!
          .trim()
          .slice(0, 40) || 'User',
      description: u,
      can: ['Use the main features'],
      cannot: [],
    })),
    screens: pages.map((p, n) => ({
      name: p,
      route: n === 0 ? '/' : `/${slug(p)}`,
      roles: [],
      journeys: [],
      purpose: p,
      sections: ['Header', 'Content'],
      shows: ['Item'],
      actions: [{ label: 'Open', result: 'Shows the item' }],
      emptyState: 'Nothing here yet',
      errorState: 'Could not load — try again',
    })),
    rules: i.features.map((f, n) => ({
      id: `R${n + 1}`,
      feature: f,
      given: 'the user is on the app',
      when: `they use: ${f}`,
      then: `${f} works with mock data`,
      edgeCases: [],
      source: 'default' as const,
      screens: [pages[0]!],
    })),
    // offline: no tailored folders, so Go Ship falls back to Blueprint sections
    features: [],
    extraFolders: [],
  };
}
