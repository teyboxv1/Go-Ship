import { describe, expect, it } from 'vitest';
import { techCopy, toolProfiles } from '@go-ship/content';
import type { ProjectInput, TechAnswer, TechState } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { chosenTool, dynamicTopics, matchTool, prefillFor, techPhase } from './flow';
import { isValidAnswer, mandatoryQuestion, nextMandatory } from './questions';
import { keepUserChoices, recommendStack } from './recommend-stack';
import { productSignals, type ProductSignals } from './signals';

const en = techCopy.en;
const tool = (id: string) => toolProfiles.find((t) => t.id === id)!;
const ans = (questionId: string, value: string, extra: Partial<TechAnswer> = {}): TechAnswer => ({
  questionId,
  kind: questionId.startsWith('dyn:') ? 'dynamic' : 'mandatory',
  topic: questionId.replace('dyn:', ''),
  questionText: 'q',
  value,
  detail: '',
  skipped: false,
  answeredAt: 't',
  ...extra,
});
const state = (answers: TechAnswer[], over: Partial<TechState> = {}): TechState => ({
  projectId: 'p',
  version: 1,
  detailLevel: 'non-technical',
  answers,
  pending: null,
  dynamicDone: false,
  decisions: [],
  assumptions: [],
  unresolved: [],
  confirmed: false,
  ...over,
});
const five = (
  maturity = 'prototype',
  scale = 'lt100',
  budget = 'free',
  t = 'lovable',
  prefs = 'recommend',
) => [
  ans('maturity', maturity),
  ans('scale', scale),
  ans('budget', budget),
  ans('tool', t),
  ans('preferences', prefs),
];
const coffee = productSignals(
  emptyBlueprint({
    coreFeatures: [
      { id: 'f', text: 'Customer account to earn stars', source: 'user', status: 'confirmed' },
      { id: 'g', text: 'Order status: received → ready', source: 'user', status: 'confirmed' },
      { id: 'h', text: 'Shop location on a map', source: 'user', status: 'confirmed' },
    ],
    constraints: [
      {
        id: 'c',
        text: 'Pay at the counter on pickup only — no payment in the app.',
        source: 'user',
        status: 'confirmed',
      },
    ],
    assumptions: [
      {
        id: 'a',
        text: 'The first version is a clickable demo',
        source: 'inferred',
        status: 'confirmed',
      },
    ],
  }),
  'web-application',
);

describe('mandatory questions', () => {
  it('go in order, cannot be skipped, and adapt wording to the detail level (FR-01/04)', () => {
    expect(nextMandatory(state([]))).toBe('maturity');
    expect(nextMandatory(state(five().slice(0, 3)))).toBe('tool');
    expect(techPhase(state(five()))).toBe('dynamic');
    expect(mandatoryQuestion('tool', en, 'non-technical').text).toMatch(
      /Where do you want to build/,
    );
    expect(mandatoryQuestion('tool', en, 'vibe-coder').text).toMatch(/Target AI coding tool/);
    expect(mandatoryQuestion('scale', techCopy.ar, 'non-technical').text).toMatch(/[؀-ۿ]/);
  });

  it('accepts options, Not sure, and Other with detail; rejects empty or unknown values', () => {
    const q = mandatoryQuestion('tool', en, 'semi-technical');
    expect(isValidAnswer(q, 'recommend', '')).toBe(true);
    expect(isValidAnswer(q, 'other', 'Cursor')).toBe(true);
    expect(isValidAnswer(q, '', '')).toBe(false);
    expect(isValidAnswer(mandatoryQuestion('scale', en, 'vibe-coder'), 'lots', '')).toBe(false);
  });

  it('prefills from earlier modules (BR-05)', () => {
    const input = {
      existingProject: { hasExisting: true },
      preferredTool: 'Lovable',
    } as ProjectInput;
    const c = { input, signals: coffee, copy: en, profiles: toolProfiles };
    expect(prefillFor('maturity', c)?.value).toBe('prototype');
    expect(prefillFor('tool', c)?.value).toBe('lovable');
    expect(prefillFor('preferences', c)?.value).toBe('existing');
    expect(matchTool('cursor', toolProfiles)).toBe('cursor');
  });
});

describe('dynamic topics', () => {
  it('asks only what is relevant and not already settled by the Blueprint', () => {
    const topics = dynamicTopics(state(five()), coffee, tool('lovable'), 'non-technical');
    expect(topics).toContain('auth');
    expect(topics).toContain('integrations');
    expect(topics).not.toContain('payments'); // "no payment in the app" is already known
    expect(topics).not.toContain('framework'); // non-technical
    expect(topics).not.toContain('hosting'); // app builder hosts it
  });

  it('never repeats an answered or skipped topic', () => {
    const s = state([...five(), ans('dyn:auth', '', { skipped: true })]);
    expect(dynamicTopics(s, coffee, tool('lovable'), 'non-technical')).not.toContain('auth');
  });
});

describe('recommendStack', () => {
  const run = (
    answers: TechAnswer[],
    signals: ProductSignals = coffee,
    t = 'lovable',
    source: 'user' | 'recommended' = 'user',
  ) =>
    recommendStack({ state: state(answers), signals, tool: tool(t), toolSource: source, copy: en });
  const area = (r: ReturnType<typeof run>, a: string) => r.decisions.find((d) => d.area === a)!;

  it('keeps a prototype simple: one frontend app, mock data, backend only planned (FR-08, BR-08/11)', () => {
    const r = run(five());
    expect(area(r, 'architecture').choice).toMatch(/Single frontend app/);
    expect(area(r, 'data').scope).toBe('now');
    expect(area(r, 'backend')).toMatchObject({ scope: 'future' });
    expect(area(r, 'frontend').choice).toBe('React + Vite'); // what Lovable builds
    expect(r.decisions.some((d) => /micro-?service/i.test(d.choice))).toBe(false);
  });

  it('never jumps to microservices for large scale (BR-09) and respects budget (BR-10)', () => {
    const r = run(five('production', 'gt10k', 'free', 'claude-code'), coffee, 'claude-code');
    expect(area(r, 'architecture').choice).toMatch(/Modular single app/);
    expect(area(r, 'architecture').reason).toMatch(/split only/);
    expect(area(r, 'backend').reason).toMatch(/free tier/);
    expect(area(r, 'hosting').choice).toMatch(/free tier/);
  });

  it('respects explicit preferences and warns about incompatibility (BR-06)', () => {
    const r = run([
      ...five('prototype', 'lt100', 'free', 'lovable', 'preferred').slice(0, 4),
      ans('preferences', 'preferred', { detail: 'Vue' }),
    ]);
    expect(area(r, 'frontend')).toMatchObject({ choice: 'Vue', source: 'user' });
    expect(area(r, 'frontend').warning).toMatch(/Lovable works best with React/);
  });

  it('writes choices and reasons in the project language (FR-12)', () => {
    const r = recommendStack({
      state: state(five()),
      signals: coffee,
      tool: tool('lovable'),
      toolSource: 'user',
      copy: techCopy.ar,
    });
    const arch = r.decisions.find((d) => d.area === 'architecture')!;
    expect(arch.choice).toMatch(/[؀-ۿ]/);
    expect(arch.reason).toMatch(/[؀-ۿ]/);
  });

  it('labels assumptions and records skipped topics as unresolved (BR-07)', () => {
    const r = run([
      ...five('not-sure', 'not-sure', 'flexible'),
      ans('dyn:auth', '', { skipped: true }),
    ]);
    expect(r.assumptions).toHaveLength(3);
    expect(r.unresolved[0]).toMatch(/Signing in/);
  });

  it("a new recommendation keeps the user's customized areas", () => {
    const fresh = run(five()).decisions;
    const old = fresh.map((d) =>
      d.area === 'ui' ? { ...d, choice: 'MUI', source: 'user' as const } : d,
    );
    expect(keepUserChoices(fresh, old).find((d) => d.area === 'ui')!.choice).toBe('MUI');
    expect(chosenTool(state([ans('tool', 'other', { detail: 'Cursor' })]), toolProfiles)?.id).toBe(
      'cursor',
    );
  });
});
