import { describe, expect, it } from 'vitest';
import { architectures, responsiveGuide, toolProfiles } from '@go-ship/content';
import type { Project } from '@go-ship/schemas';
import { buildProjectFiles } from '../export/project-files';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { assemblePrompt } from './assemble';
import { buildPhases } from './phases';
import { mobileRules, navigationRule, projectTraits } from './rules';

const project = { input: { name: 'Bean There' } } as Project;
const tool = (id: string) => toolProfiles.find((t) => t.id === id)!;
const mod = (id: string) => ({
  id,
  name: `Section ${id}`,
  source: 'inferred' as const,
  status: 'confirmed' as const,
  featureIds: [],
});
const bp = emptyBlueprint({
  summary: 'Coffee pickup app for phones',
  coreFeatures: [{ id: 'f', text: 'Order for pickup', source: 'user', status: 'confirmed' }],
  modules: ['a', 'b', 'c'].map(mod),
  constraints: [
    { id: 'k', text: 'Most customers order on their phones', source: 'user', status: 'confirmed' },
  ],
});
const doneCheck = responsiveGuide.doneCheck;

describe('mobile rules', () => {
  it('phone navigation fits the number of sections: tabs for a few, a drawer for many', () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `S${i + 1}`);
    expect(navigationRule(responsiveGuide, names(3))).toEqual([
      expect.stringContaining('bottom tab bar with the 3 main sections (S1, S2, S3)'),
    ]);
    expect(navigationRule(responsiveGuide, names(7))[0]).toContain(
      'drawer with the 7 main sections',
    );
  });

  it('staff sections stay out of the customer navigation; an all-staff app keeps them', () => {
    const [main, staff] = navigationRule(responsiveGuide, ['Shop', 'Cart', 'Store Admin']);
    expect(main).toContain('bottom tab bar with the 2 main sections (Shop, Cart)');
    expect(staff).toContain('Staff sections (Store Admin)');
    expect(navigationRule(responsiveGuide, ['Admin', 'Dashboard'])).toEqual([
      expect.stringContaining('2 main sections (Admin, Dashboard)'),
    ]);
  });

  it('"phone number" does not make a product phone-first', () => {
    const signIn = (text: string) =>
      emptyBlueprint({
        constraints: [{ id: 'k', text, source: 'user', status: 'confirmed' }],
      });
    expect(projectTraits(signIn('Login with Saudi phone numbers')).mobileFirst).toBe(false);
    expect(projectTraits(signIn('Customers order on their phones')).mobileFirst).toBe(true);
  });

  it('phone-first products get the phones-first line on top of the shared rules', () => {
    const rules = mobileRules(responsiveGuide, projectTraits(bp), ['A', 'B', 'C']);
    expect(rules[0]).toMatch(/^Most users are on phones/);
    expect(rules).toContain(responsiveGuide.rules[0]);
    expect(rules.some((r) => /dvh/.test(r))).toBe(true);
  });

  it('Phase 1 lists the mobile rules and every phase ends with the screen-size check', () => {
    const { phases } = buildPhases({
      project,
      blueprint: bp,
      tech: null,
      tool: tool('lovable'),
      responsive: responsiveGuide,
    });
    expect(phases[0]!.markdown).toContain('Mobile rules for every screen:');
    expect(phases[0]!.markdown).toContain('bottom tab bar');
    for (const p of phases) expect(p.markdown.split(doneCheck)).toHaveLength(2); // exactly once
    expect(phases.at(-1)!.markdown).toContain('Re-check every screen against the mobile rules');
    expect(phases.at(-1)!.markdown).not.toContain('All screens work at 360px');
  });

  it('the full prompt (Claude Code, Codex) carries the folder structure and the mobile rules', () => {
    const arch = architectures.find((a) => a.id === 'nextjs')!;
    const { markdown } = assemblePrompt({
      project,
      blueprint: bp,
      decisions: [],
      tool: tool('claude-code'),
      sectionTitles: {},
      architecture: arch,
      responsive: responsiveGuide,
    });
    expect(markdown).toContain('## Folder Structure\nUse exactly this folder structure:');
    expect(markdown).toContain('  - `section-a/` — Section a');
    expect(markdown).toContain('Tables become stacked cards on phones');
    expect(markdown).toContain(`- [ ] ${doneCheck}`);
    expect(markdown).not.toContain('Fully responsive: mobile (≥360px)');
    expect(markdown).not.toContain('Keep UI components presentational');
  });

  it('rules files get a short Mobile section with the end-of-phase check', () => {
    const [rules] = buildProjectFiles({
      project,
      blueprint: bp,
      tech: null,
      tool: tool('codex'),
      spec: '# s',
      responsive: responsiveGuide,
    });
    expect(rules!.content).toContain('## Mobile (every screen)');
    expect(rules!.content).toContain(`Before finishing a phase: ${doneCheck}.`);
    expect(rules!.content).not.toContain('Mobile-first: design for 360px phones first');
  });
});
