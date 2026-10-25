import { describe, expect, it } from 'vitest';
import { decisionLines, decisionsText, type BuildDecision } from './decisions';

const ds: BuildDecision[] = [
  {
    section: 'interactions-rules',
    question: 'Which statuses does an order go through?',
    answer: 'Yes — Received, Preparing, Ready',
  },
  { section: 'responsiveness', question: 'Which device matters most?', answer: 'Phones' },
  { section: null, question: 'Anything else?', answer: 'Cash only at pickup' },
];

describe('build decisions', () => {
  it('render grouped by area, keep the answer and drop "Yes —"', () => {
    const md = decisionsText(ds, { 'interactions-rules': 'Interactions & Business Rules' });
    expect(md).toContain('## Build Decisions');
    expect(md).toContain('### Interactions & Business Rules');
    expect(md).toContain(
      'Which statuses does an order go through? → **Received, Preparing, Ready**',
    );
    expect(md).toContain('### responsiveness');
    expect(md).toContain('### Other decisions');
  });

  it('go to the phase that builds them', () => {
    expect(decisionLines(ds, 'features').join('\n')).toMatch(/statuses[\s\S]*Cash only/);
    expect(decisionLines(ds, 'polish').join('\n')).toContain('Phones');
    expect(decisionLines(ds, 'foundation')).toEqual([]);
  });
});
