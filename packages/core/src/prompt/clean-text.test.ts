import { describe, expect, it } from 'vitest';
import type { BlueprintItem } from '@go-ship/schemas';
import { dedupeItems, pageText, requirementText } from './clean-text';

const item = (id: string, text: string): BlueprintItem => ({
  id,
  text,
  source: 'user',
  status: 'confirmed',
});

describe('requirementText', () => {
  it('drops a leading reply word and capitalizes', () => {
    expect(requirementText('Yes — guests can order with just a name.')).toBe(
      'Guests can order with just a name.',
    );
    expect(requirementText('sure, pickup only')).toBe('Pickup only');
    expect(requirementText('نعم، الدفع عند الاستلام')).toBe('الدفع عند الاستلام');
  });

  it('keeps "No" because it carries meaning, and leaves normal text alone', () => {
    expect(requirementText('No — admin is menu only')).toBe('No — admin is menu only');
    expect(requirementText('Yesterday orders show first')).toBe('Yesterday orders show first');
  });
});

describe('pageText', () => {
  it('bolds a short page name before a description', () => {
    expect(pageText('Yes — admin Orders screen: new orders appear with a sound')).toBe(
      '**Admin Orders screen** — new orders appear with a sound',
    );
  });

  it('leaves plain names and long sentences as they are', () => {
    expect(pageText('Menu (home)')).toBe('Menu (home)');
    expect(pageText('a very long thing that is clearly not a page name: more')).toBe(
      'a very long thing that is clearly not a page name: more',
    );
  });
});

describe('dedupeItems', () => {
  it('drops repeats that differ only by reply words, case or punctuation', () => {
    const out = dedupeItems([
      item('a', 'Pickup only — no delivery'),
      item('b', 'Yes, pickup only, no delivery!'),
      item('c', 'Loyalty stars'),
    ]);
    expect(out.map((i) => i.id)).toEqual(['a', 'c']);
  });
});
