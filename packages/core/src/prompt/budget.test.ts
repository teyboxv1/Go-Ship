import { describe, expect, it } from 'vitest';
import { fitPromptToTool, fitToBudget } from './budget';

const md = [
  '## Core Features',
  '- Order for pickup',
  '## Screens',
  '### Menu (`/menu`)',
  'Browse drinks.',
  '- Layout: header → list',
  '- Shows: name; price',
  '- **Add** → item in cart',
  '## Design System',
  '### Avoid',
  '- Emoji as icons',
  '',
  '### UI quality checklist',
  '- [ ] Touch targets ≥ 44px',
  '- [ ] Visible focus',
  '',
  '## Business Rules',
  '- **R1** (Order): Given a cart, when paid, then the order is Received.',
].join('\n');

describe('fitToBudget', () => {
  it('leaves a prompt that fits untouched', () => {
    expect(fitToBudget(md, 10_000)).toEqual({ markdown: md, trimmed: [], overBy: 0 });
  });

  it('trims boilerplate in order and never requirements', () => {
    const r = fitToBudget(md, md.length - 90);
    expect(r.trimmed).toEqual(['UI quality checklist', 'design "Avoid" list']);
    expect(r.markdown).not.toContain('Touch targets');
    expect(r.markdown).not.toContain('Emoji as icons');
    for (const keep of ['Order for pickup', 'R1', '**Add** → item in cart', '- Layout:'])
      expect(r.markdown).toContain(keep);
  });

  it('compacts screens next and reports what is still over', () => {
    const r = fitToBudget(md, 50);
    expect(r.trimmed).toContain('screen layout details');
    expect(r.markdown).not.toContain('- Layout:');
    expect(r.markdown).toContain('**Add** → item in cart');
    expect(r.markdown).toContain('R1');
    expect(r.overBy).toBe(r.markdown.length - 50);
  });
});

describe('fitPromptToTool', () => {
  const phases = [{ title: 'Foundation', markdown: '# Phase 1', summary: 'Set up' }];
  const tool = (phased: boolean, maxChars: number) => ({
    name: 'T',
    promptStyle: { phased, maxChars },
  });

  it('recommends phases for phased tools and the full prompt otherwise', () => {
    expect(fitPromptToTool(md, phases, tool(true, 10_000)).recommended).toBe('phases');
    expect(fitPromptToTool(md, phases, tool(false, 10_000)).recommended).toBe('full');
  });

  it('recommends phases for 3+ phases even in tools that take one big prompt', () => {
    const three = [1, 2, 3].map((n) => ({ ...phases[0]!, title: `P${n}` }));
    expect(fitPromptToTool(md, three, tool(false, 10_000)).recommended).toBe('phases');
  });

  it('switches to phases with a warning when the full prompt cannot fit', () => {
    const r = fitPromptToTool(md, phases, tool(false, 50));
    expect(r.recommended).toBe('phases');
    expect(r.warnings.join('\n')).toMatch(/still \d+ characters over T's limit/);
    expect(r.warnings.join('\n')).toContain('removed UI quality checklist');
  });
});
