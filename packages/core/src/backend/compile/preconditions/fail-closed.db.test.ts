import { describe, expect, it } from 'vitest';
import { reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { asUser, testEngine, uid } from '../test-db';
import { AUTHOR, deployed, err, M, R1, R2, submit } from './test-world';

/*
 * C3-C2 final verification §3: every unknown or untrusted input fails closed, and no refusal
 * carries a private id, a count or a stored value. The guarded function is called as a real
 * `authenticated` (or anonymous) caller on the test-only review compile.
 */

const base = reviewTestOnly();
const RULE_5 = 'goship:INV-5: No self-review';
const HIDDEN = 'Not found: a Manuscript you may not see';
const SECRET = uid(777);

/** The refusal names no id, count or stored value (the rule's own marker aside). */
function noLeak(message: string) {
  const text = message.replace(/goship:INV-\d+/, '');
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  expect(text).not.toMatch(/\d/);
  expect(text).not.toMatch(/in_review|accepted|rejected/);
}

// Reviewers lose "read every Manuscript": a manuscript of another author is unreadable to them.
const unreadable = {
  ...base,
  policies: base.policies.filter((p) => !(p.entity === 'Manuscript' && p.role === 'Reviewer')),
};

// Linked on a nullable stored field: the manuscript's author must not be SECRET.
const linkedAuthor = withPrecondition(base, 'INV-5', {
  operation: 'submitReview',
  move: null,
  test: {
    form: 'linked',
    path: [{ entity: 'Review', field: 'manuscript' }],
    field: { entity: 'Manuscript', field: 'authorId' },
    test: 'not-in',
    values: [SECRET],
  },
});

describe(`C3-C2 fail-closed inputs (${testEngine()})`, { timeout: 60_000 }, () => {
  it('a null stored actor id is refused (is-not cannot pass on unknown)', async () => {
    const db = await deployed(base, `update public.manuscripts set author_id = null`);
    const e = err(await asUser(db, R1, submit({ manuscript: M })));
    expect(e).toBe(RULE_5);
    noLeak(e);
    await db.close();
  });

  it('an anonymous caller is refused before any rule is read', async () => {
    const db = await deployed(base);
    const e = err(await asUser(db, null, submit({ manuscript: M })));
    expect(e).toMatch(/permission denied/);
    expect(e).not.toMatch(/goship:/);
    await db.close();
  });

  it('a missing parent and a forged relationship id get the same answer as an unreadable one', async () => {
    const db = await deployed(unreadable);
    const missing = err(await asUser(db, R1, submit({ manuscript: uid(999) })));
    const forged = err(await asUser(db, R1, submit({ manuscript: SECRET })));
    const hidden = err(await asUser(db, R1, submit({ manuscript: M })));
    // One answer for all three: no oracle for which manuscripts exist, nor whose they are.
    expect([missing, forged, hidden]).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    noLeak(hidden);
    const written = await db.query<{ n: number }>(`select count(*)::int as n from public.reviews`);
    expect(written.rows[0]!.n).toBe(0);
    await db.close();
  });

  it('the scope is the operation role: the author, acting as Reviewer, gets the same answer', async () => {
    const db = await deployed(unreadable);
    // Reading the parent uses submitReview's role (Reviewer), never another role the caller has.
    expect(err(await asUser(db, AUTHOR, submit({ manuscript: M })))).toBe(HIDDEN);
    await db.close();
  });

  it('a null linked field is refused (not-in cannot pass on unknown)', async () => {
    const db = await deployed(linkedAuthor);
    expect(err(await asUser(db, R1, `${submit({ manuscript: M })} ->> 'verdict'`))).toBe('');
    await db.exec(`delete from public.reviews; update public.manuscripts set author_id = null`);
    const e = err(await asUser(db, R1, submit({ manuscript: M })));
    expect(e).toBe('goship:INV-5: Synthetic precondition');
    noLeak(e);
    await db.close();
  });

  it('caller-supplied values never replace stored ones', async () => {
    const db = await deployed(
      linkedAuthor,
      `insert into auth.users (id) values ('${SECRET}'); update public.manuscripts set author_id = '${SECRET}'`,
    );
    const forged = {
      manuscript: M,
      authorId: R2,
      author_id: R2,
      reviewerId: R2,
      reviewer_id: R2,
      status: 'in_review',
      manuscript_author_id: R2,
    };
    const e = err(await asUser(db, R1, submit(forged)));
    expect(e).toBe('goship:INV-5: Synthetic precondition');
    noLeak(e);
    await db.close();
  });
});
