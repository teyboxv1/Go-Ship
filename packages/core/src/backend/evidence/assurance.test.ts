import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { emitterFor } from '../stacks';
import { compileSample } from '../test-compile';
import { typedSample } from '../test-fixtures-typed';
import { review } from '../test-fixtures-unfamiliar';
import { workflow } from '../test-fixtures-workflows';
import { heldOperations } from '../validate/holds';
import { ASSURANCE_PATH, assuranceRows } from './assurance';
import { MUTATION_PROVEN } from './generator-assurance';
import { packOf } from './test-evidence';

/*
 * C3-F: the assurance table comes from the generated files (the manifest) and Go Ship's
 * generator-assurance table, never from an assigned state, and never calls an app verified.
 */

describe('C3-F assurance table', () => {
  it('review-typed on Supabase: bound rules enforced, held rules held, the rest manual', () => {
    const c = compileSample(typedSample(review), 'supabase');
    const { manifest } = packOf(c, 'supabase', backendContent.runtime);
    const rows = assuranceRows(c, manifest);
    for (const r of manifest.rules) {
      const row = rows.find((x) => x.id === r.id)!;
      const want = { bound: 'enforced', unbound: 'enforced, untested', held: 'held' }[
        r.generation as 'bound'
      ];
      expect(row.pack, r.id).toBe(want ?? 'manual');
    }
    expect(rows.some((r) => r.pack === 'held')).toBe(heldOperations(c).size > 0);
  });

  it('a TypeScript database rule is enforced, tested by name, and its kind is mutation-proven', () => {
    const c = compileSample(typedSample(workflow), 'typescript');
    const { manifest } = packOf(c, 'typescript', backendContent.runtime);
    const rows = assuranceRows(c, manifest).filter((r) => r.kind === 'unique');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.pack).toBe('enforced');
      expect(r.tests).toMatch(/\d+ named/);
      expect(r.generator).toContain(MUTATION_PROVEN.typescript.unique!);
    }
  });

  it('every pack ships it, unverified, and never claims verification or readiness', () => {
    for (const stack of ['supabase', 'typescript', 'laravel'] as const) {
      const c = compileSample(typedSample(review), stack);
      const files = emitterFor(stack)!.files(c, 1, backendContent.runtime);
      const md = files.find((f) => f.path === ASSURANCE_PATH)!.content;
      expect(md).toContain('not** production-ready');
      expect(md).not.toMatch(/\b(is|are|was) verified\b|production-ready\.|\bsecure\b/i);
      const rows = md.split('\n').filter((l) => /^\| INV-\d+ /.test(l));
      expect(rows.length).toBeGreaterThan(0);
      for (const l of rows) expect(l.trimEnd().endsWith('| unverified |'), l).toBe(true);
    }
  });
});
