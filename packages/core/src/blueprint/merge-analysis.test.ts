import { describe, expect, it } from 'vitest';
import type { Extraction } from '@go-ship/schemas';
import { sequentialIds } from '../shared/deps';
import { mergeAnalysis, settledTexts } from './merge-analysis';

const ex = (over: Partial<Extraction> = {}): Extraction => ({
  summary: 's',
  goals: [],
  targetUsers: [],
  coreFeatures: [],
  pages: [],
  userFlows: [],
  constraints: [],
  uiDirection: [],
  assumptions: [],
  openQuestions: [],
  ...over,
});

describe('mergeAnalysis (BR-12)', () => {
  it('keeps settled items and decisions when new input is analyzed', () => {
    const ids = sequentialIds();
    const v1 = mergeAnalysis(
      null,
      'p',
      ex({
        assumptions: [{ text: 'Demo only', source: 'inferred' }],
        coreFeatures: [{ text: 'Menu', source: 'user' }],
      }),
      ids,
    );
    v1.assumptions[0]!.status = 'rejected';
    v1.pages.push({
      id: 'x',
      text: 'Rewards page',
      source: 'user',
      status: 'confirmed',
      answerId: 'ans_1',
    });
    const v2 = mergeAnalysis(
      v1,
      'p',
      ex({
        assumptions: [{ text: 'demo only', source: 'inferred' }],
        coreFeatures: [
          { text: 'Menu', source: 'user' },
          { text: 'Order ahead', source: 'user' },
        ],
      }),
      ids,
    );
    expect(v2.version).toBe(2);
    expect(v2.assumptions).toHaveLength(1);
    expect(v2.assumptions[0]!.status).toBe('rejected'); // a rejected guess is not re-proposed
    expect(v2.pages.map((p) => p.text)).toEqual(['Rewards page']); // Grill Up answer survives
    expect(v2.coreFeatures.map((f) => f.text)).toEqual(['Menu', 'Order ahead']);
    expect(settledTexts(v2)).toContain('Rewards page');
  });
});
