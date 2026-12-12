import { describe, expect, it } from 'vitest';
import { countSpec, reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { acc2, CASES, del, REFUSED, WORLD2 } from './matrix-world';
import { blocked, outcome, race, url, type Race } from './race-world';
import { decide, EDITOR, M } from './test-world';

/*
 * C3-C2 final concurrency verification: every count comparator against every kind of change of
 * the counted rows (insert, delete, cascade delete, state change, parent reference moved in or
 * out), on two real connections, in both orders. Each case starts with the rule TRUE and B's
 * change makes it FALSE:
 * - B first (open), then the guarded move on A: A must wait, then be refused once B commits.
 * - A first (open), then B: B must wait; A's move stands (true when it ran) and B lands after.
 * Both the guarded call's outcome and the final committed rows are checked.
 */

const qualifying = (x: Race, verdicts: string[]) =>
  x.one(
    `select count(*)::int from public.reviews where manuscript_id = '${M}' and verdict in (${verdicts.map((v) => `'${v}'`).join(', ')})`,
  );
const status = (x: Race) => x.one(`select status from public.manuscripts where id = '${M}'`);

async function bFirst(x: Race, change: string, begin: string) {
  await x.b.unsafe(begin).simple();
  await x.as(x.b, null, change);
  await x.a.unsafe(begin).simple();
  const moving = outcome(x.as(x.a, EDITOR, decide()));
  const waited = await blocked(x);
  await x.b.unsafe('commit').simple();
  const got = await moving;
  await x.a.unsafe(got === 'ok' ? 'commit' : 'rollback').simple();
  return { waited, got };
}

async function aFirst(x: Race, change: string, begin: string) {
  await x.a.unsafe(begin).simple();
  const moved = await outcome(x.as(x.a, EDITOR, decide()));
  await x.b.unsafe(begin).simple();
  const changing = outcome(x.as(x.b, null, change));
  const waited = await blocked(x);
  await x.a.unsafe(moved === 'ok' ? 'commit' : 'rollback').simple();
  const changed = await changing;
  await x.b.unsafe(changed === 'ok' ? 'commit' : 'rollback').simple();
  return { waited, moved, changed };
}

const RC = 'begin isolation level read committed';

describe.skipIf(!url)(
  'C3-C2 count locking matrix (postgres, two connections)',
  { timeout: 120_000 },
  () => {
    for (const k of CASES) {
      const c = withPrecondition(reviewTestOnly(), 'INV-2', k.spec);
      const seed = [WORLD2, ...k.seed].join('; ');
      const verdicts = k.spec.test.form === 'count' ? (k.spec.test.where?.in ?? []) : [];

      it(`${k.label}: B's open change first → the move waits, then is refused`, async () => {
        await race(c, seed, async (x) => {
          const r = await bFirst(x, k.change, RC);
          expect(r.waited).toBe(true);
          expect(r.got).toMatch(REFUSED);
          expect(await status(x)).toBe('in_review');
          expect(await qualifying(x, verdicts)).toBe(k.after);
        });
      });

      it(`${k.label}: the move first → B's change waits for it, then lands`, async () => {
        await race(c, seed, async (x) => {
          const r = await aFirst(x, k.change, RC);
          expect(r.moved).toBe('ok');
          expect(r.waited).toBe(true);
          expect(r.changed).toBe('ok');
          expect(await status(x)).toBe('accepted');
          expect(await qualifying(x, verdicts)).toBe(k.after);
        });
      });
    }

    it('control: B rolls its change back → the move waits, then is allowed', async () => {
      const c = withPrecondition(reviewTestOnly(), 'INV-2', countSpec('=', 2));
      await race(c, [WORLD2, ...acc2].join('; '), async (x) => {
        await x.b.unsafe(RC).simple();
        await x.as(x.b, null, del(1));
        await x.a.unsafe(RC).simple();
        const moving = outcome(x.as(x.a, EDITOR, decide()));
        expect(await blocked(x)).toBe(true);
        await x.b.unsafe('rollback').simple();
        expect(await moving).toBe('ok');
        await x.a.unsafe('commit').simple();
        expect(await status(x)).toBe('accepted');
      });
    });

    for (const level of ['repeatable read', 'serializable'])
      for (const k of CASES.filter((_, i) => [0, 5, 8, 12].includes(i)))
        it(`${level}: ${k.label}: never allowed on a stale count`, async () => {
          const c = withPrecondition(reviewTestOnly(), 'INV-2', k.spec);
          await race(c, [WORLD2, ...k.seed].join('; '), async (x) => {
            const r = await bFirst(x, k.change, `begin isolation level ${level}`);
            // Repeatable read: a parent-locked count refuses the level (25000), a row-locked one
            // aborts on the changed row (40001). Serializable: the conflict aborts (40001).
            expect(r.got).toMatch(
              level === 'serializable' ||
                k.spec.test.form !== 'count' ||
                ['>', '>='].includes(k.spec.test.comparator)
                ? /^40001/
                : /^25000 goship:INV-2: this check needs read committed or serializable isolation$/,
            );
            expect(await status(x)).toBe('in_review');
          });
        });
  },
);
