import { describe, expect, it } from 'vitest';
import { contract } from '../server/app';
import type { Row } from '../server/runtime/db';
import type { Operation, Policy } from '../server/runtime/types';
import { call, seed, type setup } from './helpers';

/*
 * Names of linked rows (a tool's owner, a booking's borrower): a list shows one only when the
 * linked table's own read rules let this person see that field of that row, and never anything else
 * of it. What must be shown is worked out here from the rules, not with the server's own code.
 */

type Ctx = Awaited<ReturnType<typeof setup>>;
type User = { id: string; cookie: string };
type Fresh = (op: Operation, tag: string) => Promise<User>;

const reads = (entity: string) =>
  contract.policies.filter((p) => p.entity === entity && p.action === 'read');
/** Does a rule show everyone's rows of the linked table to someone with the operation's roles? */
const everyones = (op: Operation) => (p: Policy) =>
  p.condition === 'all' &&
  !p.where.length &&
  !p.operations &&
  p.role !== 'anon' &&
  (!p.checked || op.roles.includes(p.role));

export function relatedCases(ctx: () => Ctx, fresh: Fresh) {
  const lists = contract.operations.filter(
    (op) => op.kind === 'list' && op.related?.length && op.exposure === 'authenticated',
  );
  for (const op of lists.filter((x) => !x.requires?.length && x.checkRoles)) {
    const e = contract.entities[op.entity]!;
    if (e.owner !== 'self' || !reads(op.entity).some((p) => p.condition === 'own')) continue;
    for (const link of op.related!) {
      // The owner of a row: only a list of everyone's rows shows another person there.
      const ofOwner = link.column === e.ownerColumn;
      if (ofOwner && (op.ownRows || !reads(op.entity).some(everyones(op)))) continue;
      const rules = reads(link.entity);
      const open = rules.filter(everyones(op));
      const shown = open.some((p) => !p.fields || p.fields.includes(link.field));
      if (!shown && rules.some((p) => p.condition !== 'own')) continue;
      describe(`${op.id}: ${link.key}`, () => {
        it(
          shown
            ? "shows the linked row's name and nothing else of it"
            : 'leaves the name out: the person may not read the linked row',
          async () => {
            const viewer = await fresh(op, `rel-${link.column}`);
            const other = await fresh(op, `rel-peer-${link.column}`);
            const theirs = await seed(ctx().db, link.entity, other.id);
            const row = ofOwner
              ? await seed(ctx().db, op.entity, other.id)
              : await seed(ctx().db, op.entity, viewer.id, { [link.column]: theirs.id });
            const r = await call(ctx().app, 'GET', op.path + '?limit=100', {
              cookie: viewer.cookie,
            });
            const item = ((r.body.items ?? []) as Row[]).find((x) => x.id === row.id);
            expect(item, JSON.stringify(r.body)).toBeDefined();
            if (shown) expect(item![link.key]).toBe(theirs[link.field]);
            else expect(item).not.toHaveProperty(link.key);
            const known = new Set([
              ...e.columns.map((c) => c.column),
              ...op.related!.map((x) => x.key),
              'created_at',
              'updated_at',
            ]);
            expect(Object.keys(item!).filter((k) => !known.has(k))).toEqual([]);
          },
        );
      });
    }
  }
}
