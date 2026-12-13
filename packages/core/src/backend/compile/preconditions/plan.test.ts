import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { countSpec, reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { typedSample } from '../../test-fixtures-typed';
import { review } from '../../test-fixtures-unfamiliar';
import { preconditionsKept } from './index';
import { preconditionPlan } from './plan';

/*
 * C3-C2 planner: what compiles (and how it locks), and every case Go Ship refuses to place,
 * with its reason. An uncompiled rule keeps its operation held (the C0 hold is unchanged).
 */

const base = reviewTestOnly();
const reason = (c: typeof base, id: string) =>
  preconditionPlan(c).uncompiled.find((u) => u.id === id)?.reason;

describe('C3-C2 precondition planner', () => {
  it('the test-only review compiles INV-2 (count, rows lock) and INV-5 (actor from the parent)', () => {
    const p = preconditionPlan(base);
    expect(p.uncompiled).toEqual([]);
    const inv2 = p.compiled.find((a) => a.id === 'INV-2')!;
    expect(inv2).toMatchObject({ operation: 'decideManuscript', effect: 'transition' });
    expect(inv2.move).toEqual({ column: 'status', from: 'in_review', to: 'accepted' });
    expect(inv2.test).toMatchObject({ form: 'count', comparator: '>=', n: 2, lock: 'rows' });
    const inv5 = p.compiled.find((a) => a.id === 'INV-5')!;
    expect(inv5).toMatchObject({ operation: 'submitReview', effect: 'create', move: null });
    // The start is the validated manuscript id; the author is read from the stored row.
    expect(inv5.test).toMatchObject({
      form: 'actor',
      test: 'is-not',
      start: { table: 'reviews', column: 'manuscript_id', key: 'manuscript' },
      steps: [{ table: 'manuscripts', column: 'author_id' }],
    });
  });

  it('a held operation gets no artifact (the shipped review compiles none)', () => {
    const shipped = compileSample(typedSample(review), 'supabase');
    expect(preconditionPlan(shipped)).toEqual({ compiled: [], uncompiled: [] });
  });

  it.each([['<'], ['<='], ['='], ['<>']] as const)('%s locks the parent', (cmp) => {
    const p = preconditionPlan(withPrecondition(base, 'INV-2', countSpec(cmp, 1)));
    expect(p.compiled.find((a) => a.id === 'INV-2')?.test).toMatchObject({ lock: 'parent' });
  });

  it('refuses a count on a create (the row does not exist yet)', () => {
    const c = withPrecondition(base, 'INV-5', {
      ...countSpec('>=', 1),
      operation: 'submitReview',
      move: null,
    });
    expect(reason(c, 'INV-5')).toMatch(/does not exist yet/);
  });

  it('refuses a create path whose value would come from the request body', () => {
    const c = withPrecondition(base, 'INV-5', {
      operation: 'submitReview',
      move: null,
      test: { form: 'actor', path: [{ entity: 'Review', field: 'reviewerId' }], test: 'is-not' },
    });
    expect(reason(c, 'INV-5')).toMatch(/request body/);
  });

  it('C3-D1: a rule guards the target it names; a target the operation never makes is refused', () => {
    const rejected = withPrecondition(base, 'INV-2', {
      ...countSpec('<', 2),
      move: { from: 'in_review', to: 'rejected' },
    });
    expect(preconditionPlan(rejected).compiled.find((a) => a.id === 'INV-2')?.move).toEqual({
      column: 'status',
      from: 'in_review',
      to: 'rejected',
    });
    const never = withPrecondition(base, 'INV-2', {
      ...countSpec('>=', 2),
      move: { from: 'in_review', to: 'withdrawn' },
    });
    expect(reason(never, 'INV-2')).toMatch(
      /never moves to withdrawn \(it moves to accepted, rejected\)/,
    );
  });

  it('C3-D1: with several targets, a rule that names no move is not compiled (never all, never a default)', () => {
    const c = withPrecondition(base, 'INV-2', { ...countSpec('>=', 2), move: null });
    expect(reason(c, 'INV-2')).toMatch(
      /moves to accepted or rejected; the rule must name the move/,
    );
  });

  it('refuses a path that does not start at the operation entity or does not link', () => {
    const wrongStart = withPrecondition(base, 'INV-5', {
      operation: 'submitReview',
      move: null,
      test: { form: 'actor', path: [{ entity: 'Manuscript', field: 'author' }], test: 'is-not' },
    });
    expect(reason(wrongStart, 'INV-5')).toMatch(/does not start at Review/);
    const noLink = withPrecondition(base, 'INV-5', {
      operation: 'submitReview',
      move: null,
      test: {
        form: 'actor',
        path: [
          { entity: 'Review', field: 'verdict' },
          { entity: 'Manuscript', field: 'author' },
        ],
        test: 'is-not',
      },
    });
    expect(reason(noLink, 'INV-5')).toMatch(/does not link to Manuscript/);
  });

  it('refuses an operation that writes its table directly', () => {
    const c = {
      ...base,
      operations: base.operations.map((o) =>
        o.id === 'decideManuscript' ? { ...o, transport: 'table' as const } : o,
      ),
    };
    expect(reason(c, 'INV-2')).toMatch(/writes its table directly/);
  });

  it('a rollback keeps the guards a revision added (fail closed), and lists them', () => {
    const shipped = compileSample(typedSample(review), 'supabase');
    expect(preconditionsKept(shipped, base)).toEqual([
      'goship_pre_manuscripts_inv_2 (goship:INV-2)',
      'goship_pre_reviews_inv_5 (goship:INV-5)',
    ]);
    expect(preconditionsKept(base, base)).toEqual([]);
  });
});
