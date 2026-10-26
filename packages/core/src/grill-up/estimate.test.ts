import { describe, expect, it } from 'vitest';
import type { TopicMap, TopicStatus } from '@go-ship/schemas';
import { estimateTotalQuestions } from './estimate';

const topics = (s: TopicStatus[]): TopicMap => {
  const [purpose, targetUsers, coreFeatures, modules, uiDirection] = s.map((status) => ({
    status,
    confirmed: 0,
    proposed: 0,
  }));
  return {
    purpose: purpose!,
    targetUsers: targetUsers!,
    coreFeatures: coreFeatures!,
    modules: modules!,
    uiDirection: uiDirection!,
  };
};

describe('estimateTotalQuestions', () => {
  it('counts what is left per topic on top of the answers so far', () => {
    expect(
      estimateTotalQuestions(
        topics(['missing', 'missing', 'missing', 'missing', 'missing']),
        0,
        false,
      ),
    ).toBe(10);
    expect(
      estimateTotalQuestions(
        topics(['covered', 'covered', 'partial', 'missing', 'covered']),
        4,
        false,
      ),
    ).toBe(7);
  });

  it('is never below the current question, and equals the answers when done', () => {
    expect(estimateTotalQuestions(topics(Array(5).fill('covered')), 6, false)).toBe(7);
    expect(estimateTotalQuestions(topics(Array(5).fill('covered')), 6, true)).toBe(6);
  });
});
