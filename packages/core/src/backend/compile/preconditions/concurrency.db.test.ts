import { describe, expect, it } from 'vitest';
import { countSpec, reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { uid } from '../test-db';
import { blocked, outcome, race, url, type Race } from './race-world';
import { AUTHOR, decide, EDITOR, M, R1, R2, review } from './test-world';

/*
 * T-CONC-PRE (C3-C2 §8.4): a precondition holds under concurrency, at read committed (the
 * default), for every comparator. Each race starts a change of the counted rows on connection B
 * and leaves it open; the guarded move on connection A must wait for it (seen in pg_stat_activity)
 * and then decide on what B committed. The other order: A's open move makes B's change wait.
 */

const base = reviewTestOnly();
const r = (n: number) => uid(200 + n);
const RULE = /^23514 goship:INV-2: Two accept reviews before accepting$/;

/** B changes the reviews (open), A moves the manuscript (waits), B commits: A's result. */
async function behind(x: Race, change: string) {
  await x.a.unsafe('begin').simple();
  await x.b.unsafe('begin').simple();
  await x.as(x.b, null, change);
  const moving = outcome(x.as(x.a, EDITOR, decide()));
  expect(await blocked(x)).toBe(true);
  await x.b.unsafe('commit').simple();
  const got = await moving;
  await x.a.unsafe(got === 'ok' ? 'commit' : 'rollback').simple();
  return got;
}

/** A moves (open), B's change must wait (lock_timeout), then A commits. */
async function ahead(x: Race, change: string) {
  await x.a.unsafe('begin').simple();
  expect(await outcome(x.as(x.a, EDITOR, decide()))).toBe('ok');
  await x.b.unsafe(`begin; set local lock_timeout = '400ms'`).simple();
  const waited = await outcome(x.as(x.b, null, change));
  await x.b.unsafe('rollback').simple();
  await x.a.unsafe('commit').simple();
  return waited;
}

const two = `${review(1, 'accept', R1)}; ${review(2, 'accept', R2)}`;

describe.skipIf(!url)(
  'T-CONC-PRE: preconditions under two connections (postgres)',
  { timeout: 60_000 },
  () => {
    it('>= 2 (locked rows): a review moved out or deleted while the move runs is seen', async () => {
      for (const change of [
        `update public.reviews set verdict = 'reject' where id = '${r(1)}'`,
        `delete from public.reviews where id = '${r(1)}'`,
      ])
        await race(base, two, async (x) => {
          expect(await x.one('show transaction_isolation')).toBe('read committed');
          expect(await behind(x, change)).toMatch(RULE);
          expect(await x.one(`select status from public.manuscripts where id = '${M}'`)).toBe(
            'in_review',
          );
        });
      await race(base, two, async (x) => {
        // The other order: the counted reviews (and the manuscript) wait for the move.
        for (const change of [
          `update public.reviews set verdict = 'reject' where id = '${r(1)}'`,
          `delete from public.manuscripts where id = '${M}'`,
        ]) {
          await x.as(x.a, null, `update public.manuscripts set status = 'in_review'`);
          expect(await ahead(x, change)).toMatch(/^55P03/);
        }
      });
    });

    const PARENT: [string, ReturnType<typeof countSpec>, string, string][] = [
      [
        '<= 0 reject: an inserted reject',
        countSpec('<=', 0, ['reject']),
        '',
        review(3, 'reject', AUTHOR),
      ],
      [
        '<= 0 reject: an accept moved to reject',
        countSpec('<=', 0, ['reject']),
        review(1, 'accept', R1),
        `update public.reviews set verdict = 'reject' where id = '${r(1)}'`,
      ],
      [
        '= 2 accept: a deleted accept',
        countSpec('=', 2),
        two,
        `delete from public.reviews where id = '${r(1)}'`,
      ],
      ['= 2 accept: a third accept', countSpec('=', 2), two, review(3, 'accept', AUTHOR)],
      [
        '<> 0 accept: the only accept deleted',
        countSpec('<>', 0),
        review(1, 'accept', R1),
        `delete from public.reviews where id = '${r(1)}'`,
      ],
    ];
    for (const [label, spec, seed, change] of PARENT)
      it(`${label} (child-side trigger): waits, then is seen; the other order waits`, async () => {
        const c = withPrecondition(base, 'INV-2', spec);
        await race(c, seed, async (x) => {
          expect(await behind(x, change)).toMatch(/23514 goship:INV-2: Synthetic precondition/);
        });
        await race(c, seed, async (x) => {
          expect(await ahead(x, change)).toMatch(/^55P03/);
        });
      });

    it('no deadlock: moves and review changes interleaved, every comparator (lock order)', async () => {
      for (const spec of [
        countSpec('>=', 2),
        countSpec('=', 2),
        countSpec('<=', 2),
        countSpec('<>', 0),
      ])
        await race(withPrecondition(base, 'INV-2', spec), two, async (x) => {
          for (let i = 0; i < 8; i++) {
            await x.as(x.a, null, `update public.manuscripts set status = 'in_review'`);
            const verdict = i % 2 ? 'accept' : 'reject';
            const got = await Promise.all([
              outcome(
                x.a.begin((t) =>
                  t
                    .unsafe(
                      `set local role authenticated; select set_config('request.jwt.claim.sub', '${EDITOR}', true); ${decide()}`,
                    )
                    .simple(),
                ),
              ),
              outcome(
                x.b.begin((t) =>
                  t
                    .unsafe(
                      `update public.reviews set verdict = '${verdict}' where id = '${r(1 + (i % 2))}'; delete from public.reviews where id = '${uid(299)}'`,
                    )
                    .simple(),
                ),
              ),
            ]);
            expect(got.join(' ')).not.toMatch(/40P01|deadlock/);
            expect(got[1]).toBe('ok');
          }
        });
    });
  },
);
