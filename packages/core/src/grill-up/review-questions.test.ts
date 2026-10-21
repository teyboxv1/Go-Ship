import { describe, expect, it } from 'vitest';
import { applyPatch } from '../blueprint/apply-patch';
import { sequentialIds } from '../shared/deps';
import {
  challengePatch,
  confirmationPatch,
  followupPatch,
  itemsCreatedBy,
} from './review-questions';
import { emptyBlueprint } from './test-helpers';

describe('review questions', () => {
  it('confirmation: yes / no / corrected text (incl. Arabic yes)', () => {
    expect(confirmationPatch('i', 'Yes').update[0]).toEqual({ itemId: 'i', status: 'confirmed' });
    expect(confirmationPatch('i', 'نعم').update[0]!.status).toBe('confirmed');
    expect(confirmationPatch('i', 'no').update[0]!.status).toBe('rejected');
    expect(confirmationPatch('i', 'Only 2 roles').update[0]).toEqual({
      itemId: 'i',
      text: 'Only 2 roles',
      status: 'confirmed',
    });
  });

  it('challenge and follow-up answers resolve the item and record the decision', () => {
    expect(challengePatch('c', 'Keep login').add[0]!.item.text).toBe('Resolved: Keep login');
    const f = followupPatch(
      { id: 'o', text: 'Which style?', source: 'inferred', status: 'unconfirmed' },
      'Minimal',
    );
    expect(f.add[0]!.item.text).toBe('Which style: Minimal');
    expect(f.update[0]!.status).toBe('confirmed');
  });

  it('dedupes added items and tracks which answer created which item', () => {
    const ids = sequentialIds();
    const bp = emptyBlueprint({
      pages: [{ id: 'p1', text: 'Home page', source: 'user', status: 'confirmed' }],
    });
    const { blueprint, diff } = applyPatch(
      bp,
      {
        add: [
          { section: 'pages', item: { text: 'home page.', source: 'user' } },
          { section: 'pages', item: { text: 'Pricing', source: 'user' } },
          { section: 'pages', item: { text: 'pricing', source: 'user' } },
        ],
        update: [],
        remove: [],
      },
      ids,
      'ans_1',
    );
    expect(blueprint.pages.map((p) => p.text)).toEqual(['Home page', 'Pricing']);
    expect(diff.added).toHaveLength(1);
    expect(itemsCreatedBy(blueprint, 'ans_1')).toEqual(diff.added);
  });
});
