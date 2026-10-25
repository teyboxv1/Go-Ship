import { describe, expect, it } from 'vitest';
import { toolProfiles } from '@go-ship/content';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { checklistExtras, implementationRules, projectTraits } from './rules';

const tool = toolProfiles[0]!;

describe('project rules', () => {
  it('uses mobile-first, PWA and RTL rules when the Blueprint asks for them', () => {
    const bp = emptyBlueprint({
      constraints: [
        { id: 'c1', text: 'Mobile-first, installable PWA', source: 'user', status: 'confirmed' },
        { id: 'c2', text: 'Works in Arabic and English', source: 'user', status: 'confirmed' },
      ],
    });
    const t = projectTraits(bp);
    expect(t).toEqual({ mobileFirst: true, pwa: true, rtl: true, bilingual: true });
    const rules = implementationRules(t, tool).join('\n');
    expect(rules).toContain('Mobile-first');
    expect(rules).not.toContain('Fully responsive');
    expect(rules).toContain('Installable PWA');
    expect(rules).toContain('Right-to-left');
    expect(checklistExtras(t).join('\n')).toContain('right-to-left');
    expect(rules).toContain('language switcher');
    expect(rules).toContain('src/i18n/ar.json');
  });

  it('keeps the generic responsive rule otherwise, and ignores rejected items', () => {
    const bp = emptyBlueprint({
      constraints: [{ id: 'c1', text: 'Arabic support', source: 'inferred', status: 'rejected' }],
    });
    const t = projectTraits(bp);
    expect(t).toEqual({ mobileFirst: false, pwa: false, rtl: false, bilingual: false });
    expect(implementationRules(t, tool).join('\n')).toContain('Fully responsive');
  });
});
