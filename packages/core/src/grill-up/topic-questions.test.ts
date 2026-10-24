import { describe, expect, it } from 'vitest';
import { questionBank, reviewCopy } from '@go-ship/content';
import { MULTI_SEPARATOR, type BlueprintItem } from '@go-ship/schemas';
import { computeTopics } from '../topics/compute-topics';
import { emptyBlueprint } from './test-helpers';
import {
  acceptsStructure,
  confirmSetPatch,
  confirmSetQuestion,
  pendingConfirmSet,
  structureQuestion,
} from './topic-questions';
import { selectTopicQuestion } from './topic-select';

const guess = (id: string, text: string): BlueprintItem => ({
  id,
  text,
  source: 'inferred',
  status: 'unconfirmed',
});
const en = reviewCopy.en;

describe('confirm-set questions', () => {
  it('reviews one section at a time, in topic order, as a multiple-choice question', () => {
    const bp = emptyBlueprint({
      pages: [guess('p1', 'Menu')],
      targetUsers: [guess('u1', 'Customers'), guess('u2', 'Owner')],
    });
    const set = pendingConfirmSet(bp)!;
    expect(set.section).toBe('targetUsers');
    const q = confirmSetQuestion(set.section, set.items, en);
    expect(q).toMatchObject({
      kind: 'confirm-set',
      answerType: 'multi',
      topic: 'targetUsers',
      options: ['Customers', 'Owner'],
      optionItemIds: ['u1', 'u2'],
    });
    expect(q.recommended.value).toBe(`Customers${MULTI_SEPARATOR}Owner`);
    expect(confirmSetQuestion('targetUsers', set.items, reviewCopy.ar).text).toMatch(/[؀-ۿ]/);
  });

  it('confirms kept suggestions, rejects the rest and adds own lines', () => {
    const q = confirmSetQuestion(
      'targetUsers',
      [guess('u1', 'Customers'), guess('u2', 'Owner')],
      en,
    );
    const patch = confirmSetPatch('targetUsers', q, `customers${MULTI_SEPARATOR}Baristas`);
    expect(patch.update).toEqual([
      { itemId: 'u1', status: 'confirmed' },
      { itemId: 'u2', status: 'rejected' },
    ]);
    expect(patch.add).toEqual([
      { section: 'targetUsers', item: { text: 'Baristas', source: 'user' } },
    ]);
  });
});

describe('structure question', () => {
  it('covers the modules topic and recognises a yes', () => {
    const q = structureQuestion(emptyBlueprint(), en);
    expect(q).toMatchObject({ kind: 'structure', topic: 'modules' });
    expect(acceptsStructure(en.structure.accept, en)).toBe(true);
    expect(acceptsStructure('نعم', en)).toBe(true);
    expect(acceptsStructure('Split admin into two sections', en)).toBe(false);
  });
});

describe('selectTopicQuestion (offline)', () => {
  const ctx = { projectType: 'web-application' as const, expertise: 'non-technical' as const };

  it('asks the first uncovered topic and skips covered ones', () => {
    const bp = emptyBlueprint({
      goals: [{ id: 'g', text: 'Order coffee', source: 'user', status: 'confirmed' }],
    });
    const q = selectTopicQuestion(questionBank, [], ctx, bp, computeTopics(bp))!;
    expect(q.topic).toBe('targetUsers');
    expect(q.text).toMatch(/Who will use it/);
  });

  it('returns null when every uncovered topic was already asked', () => {
    const bp = emptyBlueprint();
    const answers = ['topic-purpose', 'topic-users', 'topic-features', 'topic-ui'].map((id) => ({
      id: `a_${id}`,
      projectId: 'p',
      questionId: id,
      kind: 'bank' as const,
      section: null,
      topic: null,
      questionText: 'q',
      value: '',
      skipped: true,
      createdAt: 't',
    }));
    expect(selectTopicQuestion(questionBank, answers, ctx, bp, computeTopics(bp))).toBeNull();
  });
});
