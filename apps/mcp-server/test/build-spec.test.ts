import { createFakeAiClient, type AiClient, type BuildSpecInput } from '@go-ship/ai';
import type { BuildSpecContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine, type Call } from './client';

/** A realistic spec, built from what Go Ship sends (journey role names come from the Blueprint). */
function coffeeSpec(i: BuildSpecInput): BuildSpecContent {
  const role = i.journeys[0]?.split(':')[0] ?? 'Customer';
  return {
    entities: [
      {
        name: 'MenuItem',
        description: 'A drink or sweet on the menu',
        fields: [
          { name: 'id', type: 'string', notes: '' },
          { name: 'nameEn', type: 'string', notes: 'English name' },
          { name: 'price', type: 'number', notes: 'SAR, 2 decimals' },
          { name: 'soldOut', type: 'boolean', notes: 'set by the owner' },
        ],
        relations: [],
        sampleCount: 12,
        sampleExamples: ['Latte — لاتيه — 14.00', 'Iced Mocha — موكا مثلجة — 18.00'],
      },
    ],
    roles: [
      {
        name: 'Customer',
        description: 'Orders for pickup',
        can: ['order', 'earn stars'],
        cannot: ['edit the menu'],
      },
      {
        name: 'Owner',
        description: 'Runs the shop',
        can: ['edit menu', 'mark sold out'],
        cannot: [],
      },
    ],
    screens: [
      {
        name: 'Menu',
        route: '/menu',
        roles: ['Customer'],
        journeys: [role],
        purpose: 'Browse and add drinks to the order.',
        sections: ['Category tabs', 'Item cards'],
        shows: ['MenuItem: name, price, soldOut'],
        actions: [{ label: 'Add', result: 'Adds the item to the cart; disabled when soldOut' }],
        emptyState: 'The menu is being prepared',
        errorState: 'Could not load the menu — retry',
      },
      {
        name: 'Admin menu',
        route: '/admin/menu',
        roles: ['Owner'],
        journeys: [],
        purpose: 'Edit items and prices.',
        sections: ['Item table'],
        shows: ['MenuItem'],
        actions: [{ label: 'Mark sold out', result: 'soldOut = true; customers see it disabled' }],
        emptyState: 'No items yet — add your first drink',
        errorState: 'Saving failed — retry',
      },
    ],
    rules: [
      {
        id: 'R1',
        feature: 'loyalty stars',
        given: 'a customer with 9 stars',
        when: 'they pick up an order with 1 drink',
        then: 'their balance shows 10 stars and a "Free drink" reward appears',
        edgeCases: ['sweets earn no stars'],
        source: 'user',
        screens: ['Menu'],
      },
      {
        id: 'R2',
        feature: 'sold out',
        given: 'an item marked sold out',
        when: 'a customer opens the menu',
        then: 'the item shows "Sold out" and its Add button is disabled',
        edgeCases: [],
        source: 'default',
        screens: ['Admin menu'],
      },
    ],
  };
}

async function planned(call: Call) {
  const id = await startAndRefine(
    call,
    'A coffee shop app: menu, pickup orders, loyalty stars, owner admin. Arabic and English.',
  );
  await grillUntil(call, id);
  await call('edit_blueprint', {
    projectId: id,
    patch: {
      add: ['Menu', 'Admin menu', 'Rewards'].map((text) => ({
        section: 'pages',
        item: { text, source: 'user' },
      })),
    },
  });
  await call('continue_to_tech_stack', { projectId: id, acknowledge: true });
  for (const [q, v] of [
    ['maturity', 'prototype'],
    ['scale', 'lt100'],
    ['budget', 'free'],
    ['tool', 'lovable'],
    ['preferences', 'recommend'],
  ])
    await call('tech_answer', { projectId: id, questionId: q, value: v });
  await call('tech_continue', { projectId: id });
  await call('tech_accept', { projectId: id });
  return id;
}

const scripted = (counter: { n: number }, spec = coffeeSpec): AiClient => ({
  ...createFakeAiClient(),
  async buildSpec(i) {
    counter.n++;
    return spec(i);
  },
});

describe('Step B — build spec in the prompt', () => {
  it('puts data model, roles, screens and rules where they are built; checks come from the rules', async () => {
    const counter = { n: 0 };
    const { call } = await connectTestClient(scripted(counter));
    const id = await planned(call);
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;
    const md: string = prompt.markdown;
    const phase = (t: string) =>
      prompt.phases.find((p: { title: string }) => p.title.startsWith(t)).markdown as string;

    expect(md).toContain('## Data Model (typed mock data)');
    expect(md).toContain('- `price`: number — SAR, 2 decimals');
    expect(md).toContain('Seed **12** records, e.g. “Latte — لاتيه — 14.00”');
    expect(md).toContain('## Roles & Permissions');
    expect(md).toContain('role switcher (Customer / Owner)');
    expect(md).toContain('### Menu (`/menu`) — Customer');
    expect(md).toContain('- **Add** → Adds the item to the cart; disabled when soldOut');
    expect(md).toContain('Empty: “The menu is being prepared”');
    expect(md).toContain(
      '- **R1** (loyalty stars): Given a customer with 9 stars, when they pick up an order with 1 drink, then their balance shows 10 stars',
    );
    expect(md).toContain('- **R2** (sold out, default)');
    const acceptance = md.split('## Acceptance Checklist')[1]!;
    expect(acceptance).toContain(
      '- [ ] R1: their balance shows 10 stars and a "Free drink" reward appears',
    );

    const p1 = phase('Foundation');
    expect(p1).toContain('Menu — `/menu`');
    expect(p1).toContain('Admin menu — `/admin/menu`');
    expect(p1).toContain('## Data Model');
    expect(p1).toContain('## Roles & Permissions');
    const journey = phase('Journey');
    expect(journey).toContain('### Screens in this journey');
    expect(journey).toContain('### Menu (`/menu`)');
    expect(journey).not.toContain('### Admin menu');
    expect(journey).toContain('- [ ] R1: their balance shows 10 stars');
    const features = phase('States'); // small app: features + polish share the last phase
    expect(features).toContain('## Business Rules');
    expect(features).toContain('### Other screens');
    expect(features).toContain(
      '- [ ] R2: the item shows "Sold out" and its Add button is disabled',
    );
    // Empty and error texts come once, with the screen — the polish list does not repeat them.
    expect(features).toContain(
      '- Empty: “No items yet — add your first drink” · Error: “Saving failed — retry”',
    );
    expect(features).not.toContain('Admin menu: empty');

    // Gaps are reported, never hidden: "Rewards" page has no screen spec.
    expect(prompt.specGaps).toContain('No screen spec for page: Rewards');
  });

  it('generates the spec once per Blueprint version and regenerates after an edit', async () => {
    const counter = { n: 0 };
    const { call } = await connectTestClient(scripted(counter));
    const id = await planned(call);
    await call('generate_prompt', { projectId: id });
    await call('export_project_files', { projectId: id });
    await call('generate_prompt', { projectId: id });
    expect(counter.n).toBe(1);
    // Requirements change later through a follow-up that adds a feature (new Blueprint version).
    const fu = await call('follow_up', {
      projectId: id,
      feedback: 'Add gift cards customers can buy',
      kind: 'feature',
    });
    expect(fu.data.followUp.featureItemId).toBeTruthy();
    await call('generate_prompt', { projectId: id });
    expect(counter.n).toBe(2);
  });

  it('small format slips from the AI are fixed, not rejected', async () => {
    const counter = { n: 0 };
    const sloppy = (i: BuildSpecInput) => {
      const s = coffeeSpec(i);
      return {
        ...s,
        screens: s.screens.map((sc, n) => (n === 0 ? { ...sc, route: 'menu' } : sc)),
        rules: s.rules.map((r, n) => ({ ...r, id: `rule-${n}` })),
      };
    };
    const { call } = await connectTestClient(scripted(counter, sloppy));
    const id = await planned(call);
    const r = await call('generate_prompt', { projectId: id });
    expect(r.isError, r.text).toBe(false);
    expect(r.data.prompt.markdown).toContain('`/menu`');
    expect(r.data.prompt.markdown).toContain('**R1**');
  });

  it('a spec with the wrong shape is a clear, retryable AI error', async () => {
    const counter = { n: 0 };
    // Simulates a broken reply (wrong type), as an untyped AI response could be.
    const bad = (i: BuildSpecInput) =>
      ({ ...coffeeSpec(i), screens: 'none' }) as unknown as ReturnType<typeof coffeeSpec>;
    const { call } = await connectTestClient(scripted(counter, bad));
    const id = await planned(call);
    const r = await call('generate_prompt', { projectId: id });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^AI_FAILURE: The AI returned an invalid build spec \(.+\) — try again/);
  });

  it('build-check compares exact spec routes', async () => {
    const counter = { n: 0 };
    const { call } = await connectTestClient(scripted(counter));
    const id = await planned(call);
    await call('generate_prompt', { projectId: id });
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const root = mkdtempSync(join(tmpdir(), 'gs-spec-'));
    const w = (p: string, c: string) => {
      mkdirSync(join(root, p, '..'), { recursive: true });
      writeFileSync(join(root, p), c);
    };
    w('package.json', JSON.stringify({ dependencies: { next: '15' } }));
    w('src/app/layout.tsx', '<a href="/menu">Menu</a>');
    w('src/app/menu/page.tsx', 'export default 1');
    const { check } = (await call('check_build', { projectId: id, projectRoot: root })).data;
    const missing = check.findings.filter((f: { title: string }) =>
      f.title.startsWith('Page missing'),
    );
    expect(missing.map((f: { title: string }) => f.title)).toEqual(['Page missing: Admin menu']);
    expect(missing[0].fix).toContain('`/admin/menu`');
  });
});
