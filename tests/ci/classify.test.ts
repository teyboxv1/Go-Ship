import { describe, expect, it } from 'vitest';
import { classify, isDoc, isMarketing } from '../../scripts/ci/classify.mjs';

const pr = (files: unknown, filterOutcome = 'success') =>
  classify({ event: 'pull_request', filterOutcome, files });

describe('CI path classification (fail-closed)', () => {
  it('docs only: allow-listed Markdown', () => {
    const r = pr(['docs/PLAN.md', 'docs/audits/x.md', 'README.md', '.claude/skills/a/SKILL.md']);
    expect(r).toMatchObject({ mode: 'docs', classifierOk: true });
    expect(r.docsFiles).toHaveLength(4);
  });

  it('marketing only, and marketing with docs, stay marketing', () => {
    expect(pr(['apps/marketing/src/page.tsx']).mode).toBe('marketing');
    const mixed = pr(['apps/marketing/src/page.tsx', 'docs/PLAN.md']);
    expect(mixed.mode).toBe('marketing');
    expect(mixed.docsFiles).toEqual(['docs/PLAN.md']);
  });

  it('any engine or unknown path makes it full', () => {
    for (const f of [
      'packages/core/src/backend/compile/compile.ts',
      'packages/content/prompts/x.md',
      'packages/core/src/backend/security/known-gaps.ts',
      'apps/web/src/app/page.tsx',
      'apps/mcp-server/src/index.ts',
      'tests/fixtures/a.json',
      'pnpm-lock.yaml',
      'package.json',
      'vitest.config.ts',
      '.github/workflows/ci.yml',
      'scripts/ci/gate.mjs',
      'docs/diagram.png',
      'docs/data.json',
      '.claude/launch.json',
      'notes.md',
      'apps/marketing-old/x.ts',
      'Docs/PLAN.md',
      'docs/PLAN.MD',
      'some/unknown/path',
    ]) {
      expect(pr([f]).mode, f).toBe('full');
      expect(pr(['docs/PLAN.md', 'apps/marketing/a.ts', f]).mode, f).toBe('full');
    }
  });

  it('suspicious paths never match an allow-list', () => {
    for (const f of [
      'docs/../package.json',
      '/docs/a.md',
      'docs\\a.md',
      'docs//a.md',
      './README.md',
      '',
    ])
      expect(isDoc(f) || isMarketing(f), f).toBe(false);
  });

  it('classifier failure, unreadable or empty lists are full; failure is flagged', () => {
    expect(pr(['docs/PLAN.md'], 'failure')).toMatchObject({ mode: 'full', classifierOk: false });
    expect(pr(['docs/PLAN.md'], 'skipped')).toMatchObject({ mode: 'full', classifierOk: false });
    expect(pr(null)).toMatchObject({ mode: 'full', classifierOk: false });
    expect(pr('docs/PLAN.md')).toMatchObject({ mode: 'full', classifierOk: false });
    expect(pr([1])).toMatchObject({ mode: 'full', classifierOk: false });
    expect(pr([])).toMatchObject({ mode: 'full', classifierOk: true });
    const many = Array.from({ length: 3000 }, (_, i) => `docs/n${i}.md`);
    expect(pr(many).mode).toBe('full');
  });

  it('push and workflow_dispatch are always full', () => {
    for (const event of ['push', 'workflow_dispatch'])
      expect(classify({ event, filterOutcome: 'skipped', files: null })).toMatchObject({
        mode: 'full',
        classifierOk: true,
      });
  });
});
