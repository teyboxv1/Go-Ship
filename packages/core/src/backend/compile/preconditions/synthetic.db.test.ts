import { describe, expect, it } from 'vitest';
import {
  countSpec,
  reviewTestOnly,
  withPrecondition,
  withSecondMove,
} from '../../test-fixtures-preconditions';
import { asUser, testEngine, type Db } from '../test-db';
import {
  AUTHOR,
  decide,
  deployed,
  EDITOR,
  err,
  M,
  R1,
  R2,
  review,
  statusOf,
  submit,
} from './test-world';

/*
 * T-PRE synthetic (C3-C2 §4, §8.6): the comparators, forms and moves no fixture has, each on the
 * test-only review compile with one rule re-specified. Every form false → refused, true → allowed,
 * and only the declared move is guarded.
 */

const base = reviewTestOnly();
const RULE = /^goship:INV-\d: Synthetic precondition$/;
type Case = [name: string, reviews: string[], allowed: boolean];

/** The status the call left (each call is rolled back: the returned row, else the stored one). */
const moved = async (r: Awaited<ReturnType<typeof asUser>>, db: Db) => ({
  error: err(r),
  status: 'rows' in r && r.rows[0]?.s ? String(r.rows[0].s) : await statusOf(db),
});

async function decideWith(c: typeof base, reviews: string[]) {
  const db = await deployed(c, reviews.join(';'));
  try {
    return moved(await asUser(db, EDITOR, `${decide()} ->> 'status' as s`), db);
  } finally {
    await db.close();
  }
}

const accept = (n: number) => review(n, 'accept', [R1, R2, AUTHOR][n % 3]!);
const COUNTS: [string, ReturnType<typeof countSpec>, Case[]][] = [
  [
    '> 1 accept',
    countSpec('>', 1),
    [
      ['one', [accept(1)], false],
      ['two', [accept(1), accept(2)], true],
    ],
  ],
  [
    '<= 0 reject (lock: parent)',
    countSpec('<=', 0, ['reject']),
    [
      ['none', [accept(1)], true],
      ['one reject', [review(2, 'reject', R2)], false],
    ],
  ],
  [
    '< 1 reject',
    countSpec('<', 1, ['reject']),
    [
      ['none', [], true],
      ['one reject', [review(2, 'reject', R2)], false],
    ],
  ],
  [
    '= 2 accept',
    countSpec('=', 2),
    [
      ['one', [accept(1)], false],
      ['two', [accept(1), accept(2)], true],
      ['three', [accept(1), accept(2), accept(3)], false],
    ],
  ],
  [
    '<> 0 accept',
    countSpec('<>', 0),
    [
      ['none', [review(2, 'reject', R2)], false],
      ['one', [accept(1)], true],
    ],
  ],
];

describe(`T-PRE synthetic counts (${testEngine()})`, { timeout: 60_000 }, () => {
  for (const [label, spec, cases] of COUNTS)
    it(`count ${label}: false → refused (23514), true → allowed`, async () => {
      const c = withPrecondition(base, 'INV-2', spec);
      for (const [name, reviews, allowed] of cases) {
        const got = await decideWith(c, reviews);
        if (allowed) expect(got, name).toEqual({ error: '', status: 'accepted' });
        else expect(got, name).toMatchObject({ status: 'in_review' });
        if (!allowed) expect(got.error, name).toMatch(RULE);
      }
    });

  it('only the declared move is guarded (synthetic second move submitted > accepted, §8.6)', async () => {
    const c = withSecondMove(base);
    const from = async (state: string) => {
      const db: Db = await deployed(c, `update public.manuscripts set status = '${state}'`);
      try {
        return moved(await asUser(db, EDITOR, `${decide()} ->> 'status' as s`), db);
      } finally {
        await db.close();
      }
    };
    expect(await from('submitted')).toEqual({ error: '', status: 'accepted' });
    expect(await from('in_review')).toMatchObject({ status: 'in_review' });
    expect((await from('in_review')).error).toMatch(/goship:INV-2/);
  });
});

const linked = (test: 'in' | 'not-in', values: string[]) =>
  withPrecondition(base, 'INV-5', {
    operation: 'submitReview',
    move: null,
    test: {
      form: 'linked',
      path: [{ entity: 'Review', field: 'manuscript' }],
      field: { entity: 'Manuscript', field: 'status' },
      test,
      values,
    },
  });

describe(`T-PRE synthetic linked and actor forms (${testEngine()})`, { timeout: 60_000 }, () => {
  for (const [label, c] of [
    ['in (in_review)', linked('in', ['in_review'])],
    ['not-in (accepted, rejected)', linked('not-in', ['accepted', 'rejected'])],
  ] as const)
    it(`linked manuscript.status ${label}: false → refused, true → allowed`, async () => {
      const db = await deployed(c);
      try {
        const as = () => asUser(db, AUTHOR, `${submit({ manuscript: M })} ->> 'verdict'`);
        expect(err(await as())).toBe('');
        await db.exec(
          `delete from public.reviews; update public.manuscripts set status = 'accepted'`,
        );
        expect(err(await as())).toMatch(RULE);
      } finally {
        await db.close();
      }
    });

  it('actor is manuscript author (decideManuscript, stored row): only the author; null fails closed', async () => {
    const c = withPrecondition(base, 'INV-2', {
      operation: 'decideManuscript',
      // C3-D1: decideManuscript declares two targets, so the rule names the move it guards.
      move: { from: 'in_review', to: 'accepted' },
      test: { form: 'actor', path: [{ entity: 'Manuscript', field: 'authorId' }], test: 'is' },
    });
    const db = await deployed(c, `insert into public.user_roles values ('${AUTHOR}', 'Editor')`);
    try {
      expect(err(await asUser(db, EDITOR, decide()))).toMatch(RULE);
      await db.exec(`update public.manuscripts set author_id = null`);
      expect(err(await asUser(db, AUTHOR, decide()))).toMatch(RULE);
      await db.exec(`update public.manuscripts set author_id = '${AUTHOR}'`);
      expect(err(await asUser(db, AUTHOR, decide()))).toBe('');
    } finally {
      await db.close();
    }
  });
});
