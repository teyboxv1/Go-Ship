import { backendContent, findToolProfile } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { isMiss, resolveColumn, resolveLocation, uniqueColumns } from './resolve';
import { compileSample, packOf } from './test-compile';
import type { Sample } from './test-fixtures';
import { review } from './test-fixtures-unfamiliar';
import { contractBlocked } from './validate';

const CLAUDE_CODE = findToolProfile('claude-code')!;

/* T-REF-1 (fix plan §6): an invalid name can never pass validation or reach the coding tool. */

const variant = (patch: (d: Sample['draft']) => void): Sample => {
  const draft = structuredClone(review.draft);
  patch(draft);
  return { ...review, draft };
};

const submitReview = (d: Sample['draft']) => d.operations.find((o) => o.name === 'submitReview')!;

const VARIANTS: [string, Sample][] = [
  [
    'unique on an unknown column',
    variant((d) => void (submitReview(d).concurrency = 'unique:Review(manuscript,unknown_col)')),
  ],
  [
    'ownership by an unknown alias',
    variant((d) => void (d.ownership = ['Manuscript: author', 'Review: nobody_field'])),
  ],
  ['check on a missing column', variant((d) => void (d.checks = ['Review.missing: 1..5']))],
  [
    'no-overlap rule on an unknown resource',
    variant((d) => void (submitReview(d).concurrency = 'overlap:Review(ghost,createdAt)')),
  ],
  [
    'rule location on a missing column',
    variant((d) => void (d.invariants[0] = { ...d.invariants[0]!, location: 'Review(missing)' })),
  ],
];

describe('T-REF-1: invalid references', () => {
  it.each(VARIANTS)('%s → failed unresolved-ref, contract blocked, no phases', (_, s) => {
    const c = compileSample(s);
    const refs = c.validation.filter((f) => f.code === 'unresolved-ref');
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.every((f) => f.status === 'failed')).toBe(true);
    // The candidates are named, so the repair pass and the user can fix it.
    expect(refs.map((f) => f.message).join(' ')).toMatch(/columns: /);
    expect(contractBlocked(c).length).toBeGreaterThan(0);
    expect(packOf(c, backendContent, CLAUDE_CODE).phases).toEqual([]);
  });

  it('resolves the owner alias `reviewer` to the generated owner column (positive variant)', () => {
    const c = compileSample(review);
    const e = c.entities.find((x) => x.name === 'Review')!;
    expect(e.uniques.map((g) => uniqueColumns(e, g))).toContainEqual([
      'manuscript_id',
      'reviewer_id',
    ]);
    expect(e.fields.filter((f) => /^reviewer/.test(f.column)).map((f) => f.column)).toEqual([
      'reviewer_id',
    ]);
    expect(c.validation.filter((f) => f.code === 'unresolved-ref')).toEqual([]);
  });

  it('matches by fixed rules only, never fuzzily', () => {
    const e = compileSample(review).entities.find((x) => x.name === 'Review')!;
    expect(resolveColumn(e, 'reviewer')).toMatchObject({ column: 'reviewer_id' });
    expect(resolveColumn(e, 'Manuscript')).toMatchObject({ column: 'manuscript_id' });
    expect(resolveColumn(e, 'createdAt')).toEqual({ column: 'created_at' });
    expect(isMiss(resolveColumn(e, 'reviewr'))).toBe(true);
    expect(isMiss(resolveColumn(e, 'score_value'))).toBe(true);
    const loc = resolveLocation(compileSample(review).entities, 'Review(manuscript, reviewer)');
    expect(loc!.columns).toEqual([
      expect.objectContaining({ column: 'manuscript_id' }),
      expect.objectContaining({ column: 'reviewer_id' }),
    ]);
  });
});
