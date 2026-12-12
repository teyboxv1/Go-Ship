import type { ContractTarget, Policy } from '@go-ship/schemas';
import { testOnlyRelease, type TestRelease } from './compile/test-only/release';
import { compileSample } from './test-compile';
import { typedSample } from './test-fixtures-typed';
import { review } from './test-fixtures-unfamiliar';

/*
 * C3-C2 test-only fixture (plan §3.5): review with its two precondition-guarded operations
 * generated anyway, so INV-2 (count) and INV-5 (actor) run on every stack. Go Ship ships review
 * with both operations held; nothing here changes that. The permissions are stated here, by the
 * test, and are the narrowest that let each operation work at all.
 */

const p = (
  entity: string,
  action: Policy['action'],
  role: string,
  condition: Policy['condition'],
  fields?: string[],
): Policy => ({ entity, action, role, condition, where: [], ...(fields ? { fields } : {}) });

export const REVIEW_RELEASE: TestRelease = {
  operations: ['submitReview', 'decideManuscript'],
  policies: [
    // decideManuscript: editors move any manuscript's status (and see it).
    p('Manuscript', 'update', 'Editor', 'all', ['status']),
    p('Manuscript', 'read', 'Editor', 'all'),
    // submitReview: reviewers see the manuscript they review and add their own review.
    p('Manuscript', 'read', 'Reviewer', 'all'),
    p('Review', 'create', 'Reviewer', 'own'),
  ],
};

export const REVIEW_TEST_ONLY = 'review-preconditions';

/** Review, compiled for `target`, with its guarded operations generated (tests only). */
export const reviewTestOnly = (target: ContractTarget = 'supabase') =>
  testOnlyRelease(compileSample(typedSample(review), target), REVIEW_RELEASE);

type C = ReturnType<typeof reviewTestOnly>;
type PreTest = Extract<NonNullable<C['invariants'][number]['spec']>, { kind: 'precondition' }>;

/** A synthetic variant (tests only): rule `id` re-specified, the rest of the contract unchanged. */
export function withPrecondition(
  c: C,
  id: string,
  spec: Omit<PreTest, 'kind'>,
  statement = 'Synthetic precondition',
): C {
  return {
    ...c,
    invariants: c.invariants.map((v) =>
      v.id === id ? { ...v, statement, spec: { kind: 'precondition', ...spec } } : v,
    ),
  };
}

/** A synthetic second move of decideManuscript to the same target (submitted > accepted). */
export const withSecondMove = (c: C): C => ({
  ...c,
  stateMachines: c.stateMachines.map((m) =>
    m.entity === 'Manuscript'
      ? {
          ...m,
          transitions: [
            ...m.transitions,
            { from: 'submitted', to: 'accepted', by: 'Editor', operation: 'decideManuscript' },
          ],
        }
      : m,
  ),
});

const REVIEW_LINK = { entity: 'Review', field: 'manuscript' };
const VERDICT = { entity: 'Review', field: 'verdict' };

/** decideManuscript in_review>accepted: count Review.manuscript where verdict in `verdicts` … n. */
export const countSpec = (
  comparator: '<' | '<=' | '>' | '>=' | '=' | '<>',
  n: number,
  verdicts = ['accept'],
): Omit<PreTest, 'kind'> => ({
  operation: 'decideManuscript',
  move: { from: 'in_review', to: 'accepted' },
  test: {
    form: 'count',
    child: 'Review',
    link: REVIEW_LINK,
    where: { field: VERDICT, in: verdicts },
    comparator,
    n,
  },
});
