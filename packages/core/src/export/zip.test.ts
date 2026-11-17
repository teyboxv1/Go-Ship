import { describe, expect, it } from 'vitest';
import { promptBundle } from './prompt-bundle';
import { unzipForTests } from './unzip-for-tests';
import { zipFiles } from './zip';

describe('zipFiles', () => {
  it('stores every file byte for byte, with UTF-8 names and text', () => {
    const files = [
      { path: 'a/README.md', content: '# Hi\n\n- [ ] done' },
      { path: 'a/02-قائمة.md', content: 'مرحبا — “quotes” ✓' },
      { path: 'a/empty.md', content: '' },
    ];
    expect(unzipForTests(zipFiles(files, new Date(2026, 10, 10, 12, 30)))).toEqual(files);
  });
});

describe('promptBundle', () => {
  const phase = (title: string) => ({ title, summary: '', markdown: `# ${title}\n\n## Done when` });
  const prompt = {
    markdown: '# Full prompt',
    recommended: 'phases' as const,
    phases: [
      'Foundation & navigation',
      'Journey: Customer',
      'States, polish & remaining features',
    ].map(phase),
  };
  const followUps = [
    { title: 'Fix: cart total', prompt: '# Fix cart', createdAt: '2026-11-10T10:00:00Z' },
    { title: 'Add gift cards', prompt: '# Gift cards', createdAt: '2026-11-09T10:00:00Z' },
  ];
  const files = promptBundle({
    projectName: 'Bean There!',
    toolName: 'Lovable',
    prompt,
    followUps,
  });

  it('numbers phases in build order and keeps every prompt exactly, once', () => {
    expect(files.map((f) => f.path)).toEqual([
      'bean-there-prompts/README.md',
      'bean-there-prompts/01-foundation-navigation.md',
      'bean-there-prompts/02-journey-customer.md',
      'bean-there-prompts/03-states-polish-remaining-features.md',
      'bean-there-prompts/full-prompt.md',
      'bean-there-prompts/next-prompts/01-add-gift-cards.md',
      'bean-there-prompts/next-prompts/02-fix-cart-total.md',
      // Every phase reads docs/spec.md, so the ZIP always carries it (here: from the full prompt).
      'bean-there-prompts/docs/spec.md',
    ]);
    expect(files[7]!.content).toBe('# Full prompt');
    expect(files.slice(1, 4).map((f) => f.content)).toEqual(prompt.phases.map((p) => p.markdown));
    expect(files[4]!.content).toBe('# Full prompt');
    expect(files[5]!.content).toBe('# Gift cards');
    expect(new Set(files.map((f) => f.path)).size).toBe(files.length);
  });

  it('README tells the order and what to paste', () => {
    const readme = files[0]!.content;
    expect(readme).toContain('Paste the numbered files into Lovable one at a time, in order.');
    expect(readme).toContain('1. `01-foundation-navigation.md` — Foundation & navigation');
    expect(readme).toContain('`next-prompts/02-fix-cart-total.md` — Fix: cart total');
    const full = promptBundle({
      projectName: 'X',
      toolName: 'Claude Code',
      prompt: { ...prompt, recommended: 'full' },
      followUps: [],
    })[0]!.content;
    expect(full).toContain('Paste `full-prompt.md` into Claude Code in one go.');
    expect(full).not.toContain('next-prompts');
  });

  it('pads numbers so 10+ phases still sort in order', () => {
    const many = promptBundle({
      projectName: 'X',
      toolName: 'T',
      prompt: { ...prompt, phases: Array.from({ length: 11 }, (_, i) => phase(`Step ${i + 1}`)) },
      followUps: [],
    });
    expect(many[1]!.path).toBe('x-prompts/01-step-1.md');
    expect(many[11]!.path).toBe('x-prompts/11-step-11.md');
  });
});
