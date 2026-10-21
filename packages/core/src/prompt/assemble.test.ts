import { describe, expect, it } from 'vitest';
import { toolProfiles } from '@go-ship/content';
import type { Project } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { assemblePrompt } from './assemble';

const project = { input: { name: 'Demo' } } as Project;

describe('assemblePrompt', () => {
  it('keeps unconfirmed guesses out of requirements and lists each open decision once', () => {
    const bp = emptyBlueprint({
      coreFeatures: [
        { id: 'f1', text: 'Book a class', source: 'user', status: 'confirmed', priority: 'must' },
        { id: 'f2', text: 'Waitlist', source: 'inferred', status: 'unconfirmed' },
        { id: 'f3', text: 'Chat', source: 'inferred', status: 'rejected' },
      ],
      openQuestions: [
        { id: 'o1', text: 'Brand colors?', source: 'inferred', status: 'unconfirmed' },
        { id: 'o2', text: 'Resolved one?', source: 'inferred', status: 'confirmed' },
      ],
    });
    const { markdown, coverage } = assemblePrompt({
      project,
      blueprint: bp,
      answers: [],
      tool: toolProfiles[0]!,
      sectionTitles: {},
    });
    const checklist = markdown.slice(markdown.indexOf('## Acceptance Checklist'));
    expect(checklist).toContain('Book a class');
    expect(checklist).not.toContain('Waitlist');
    expect(markdown).not.toContain('Chat');
    expect(markdown).toContain('Assumption to verify: Waitlist');
    expect(markdown.match(/Brand colors\?/g)).toHaveLength(1);
    expect(markdown).not.toContain('Resolved one?');
    expect(coverage.missingItemIds).toEqual([]);
  });
});
