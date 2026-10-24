import { describe, expect, it } from 'vitest';
import type { AiClient, InterpretOutput } from '@go-ship/ai';
import type { StoredQuestion } from '@go-ship/db';
import type { Blueprint } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { patchForAnswer } from './grill-resolve';

const bp: Blueprint = {
  projectId: 'p',
  version: 1,
  summary: '',
  goals: [],
  targetUsers: [],
  coreFeatures: [{ id: 'f1', text: 'Loyalty stars', source: 'user', status: 'confirmed' }],
  pages: [{ id: 'p1', text: 'Menu', source: 'user', status: 'confirmed' }],
  userFlows: [],
  constraints: [],
  uiDirection: [],
  assumptions: [],
  openQuestions: [],
  modules: [],
  journeys: [],
  structureBasis: '',
};

const question = {
  id: 'q1',
  kind: 'ai',
  text: 'Which items earn stars?',
  mapsTo: 'coreFeatures',
  round: 1,
} as unknown as StoredQuestion;

const ctxWith = (out: InterpretOutput) =>
  ({ ai: { interpretAnswer: async () => out } as unknown as AiClient }) as ServiceContext;

describe('patchForAnswer refine', () => {
  it('turns refinements of items in the target section into updates, and drops others', async () => {
    const patch = await patchForAnswer(
      ctxWith({
        add: [],
        refine: [
          { itemId: 'f1', text: 'Loyalty stars: only drinks earn stars' },
          { itemId: 'p1', text: 'Menu with stars' }, // other section: ignored
          { itemId: 'nope', text: 'x' }, // unknown id: ignored
        ],
        conflicts: [],
      }),
      question,
      'Only drinks earn stars',
      false,
      bp,
    );
    expect(patch.update).toEqual([{ itemId: 'f1', text: 'Loyalty stars: only drinks earn stars' }]);
    expect(patch.add).toEqual([]);
  });
});
