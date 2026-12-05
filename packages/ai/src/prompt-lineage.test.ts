import { describe, expect, it } from 'vitest';
import { contractPromptHashes, currentPromptListed } from './prompt-lineage';
import { promptHash } from './template';

describe('backend-contract prompt lineage (C1)', () => {
  it('lists the current prompt, so a later prompt change cannot silently re-draft old projects', () => {
    expect(currentPromptListed()).toBe(true);
  });

  it('puts the current hash first and repeats none', () => {
    const all = contractPromptHashes();
    expect(all[0]).toBe(promptHash('backend-contract'));
    expect(new Set(all).size).toBe(all.length);
  });
});
