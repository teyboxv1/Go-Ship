import { describe, expect, it } from 'vitest';
import type { Extraction } from '@go-ship/schemas';
import { sequentialIds } from '../shared/deps';
import { applyPatch } from './apply-patch';
import { blueprintFromExtraction } from './from-extraction';
import { computeCompleteness, pendingInferred } from './completeness';

const extraction: Extraction = {
  summary: 'A habit app',
  goals: [{ text: 'Build habits', source: 'user' }],
  targetUsers: [{ text: 'Busy people', source: 'inferred' }],
  coreFeatures: [{ text: 'Track habits', source: 'user', priority: 'must' }],
  pages: [],
  userFlows: [],
  constraints: [],
  uiDirection: [],
  assumptions: [],
  openQuestions: [],
};

describe('blueprint', () => {
  it('user items start confirmed, inferred items start unconfirmed', () => {
    const bp = blueprintFromExtraction('p1', extraction, sequentialIds());
    expect(bp.goals[0]!.status).toBe('confirmed');
    expect(bp.targetUsers[0]!.status).toBe('unconfirmed');
    expect(pendingInferred(bp)).toHaveLength(1);
  });

  it('applies patches immutably, bumps version and reports a diff', () => {
    const ids = sequentialIds();
    const bp = blueprintFromExtraction('p1', extraction, ids);
    const userId = bp.targetUsers[0]!.id;
    const { blueprint, diff } = applyPatch(
      bp,
      {
        add: [{ section: 'pages', item: { text: 'Home', source: 'user' } }],
        update: [{ itemId: userId, status: 'confirmed' }],
        remove: [],
      },
      ids,
      'ans_1',
    );
    expect(blueprint.version).toBe(2);
    expect(bp.pages).toHaveLength(0);
    expect(blueprint.pages[0]).toMatchObject({ text: 'Home', answerId: 'ans_1' });
    expect(diff.updated).toEqual([userId]);
    expect(pendingInferred(blueprint)).toHaveLength(0);
  });

  it('rejects unknown item ids', () => {
    const bp = blueprintFromExtraction('p1', extraction, sequentialIds());
    expect(() =>
      applyPatch(bp, { add: [], update: [], remove: ['nope'] }, sequentialIds()),
    ).toThrow(/Unknown item/);
  });

  it('computes completeness from confirmed items only', () => {
    const c = computeCompleteness(blueprintFromExtraction('p1', extraction, sequentialIds()));
    expect(c.sections.goals).toBe(100);
    expect(c.sections.targetUsers).toBe(0);
  });
});
