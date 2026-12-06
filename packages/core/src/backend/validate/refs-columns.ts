import type { ContractEntity, FieldRef, ValidationFinding } from '@go-ship/schemas';
import {
  columnsOf,
  isMiss,
  ownerParent,
  ownerRef,
  resolveColumn,
  resolveLocation,
  UNRESOLVED,
  uniqueColumns,
} from '../resolve';
import { finding, type Contract } from './finding';

/*
 * Pass 1, column part (C0 tasks 2–3): every compiled name must be a real column, or the SQL would
 * fail on Postgres (`column "reviewer" named in key does not exist`). Each miss is a failed
 * `unresolved-ref` with the columns that do exist, so the repair pass and the user can fix it.
 */

const fail = (message: string, subject: string) =>
  finding(1, 'unresolved-ref', 'failed', message, subject);

const exact = (e: ContractEntity, col: string | undefined) => !col || columnsOf(e).includes(col);

const missing = (e: ContractEntity, what: string, cols: (string | undefined)[]) => {
  const bad = cols.filter((c): c is string => !!c && !exact(e, c));
  return bad.length
    ? [
        fail(
          `${e.name}: ${what} names ${bad.map((b) => `"${b}"`).join(', ')}, which ${bad.length > 1 ? 'are not columns' : 'is not a column'} (columns: ${columnsOf(e).join(', ')}).`,
          e.name,
        ),
      ]
    : [];
};

/** Uniques, checks, exclusions and the owner path of each table. */
export function tableColumnFindings(c: Contract): ValidationFinding[] {
  return c.entities.flatMap((e) => [
    ...e.uniques.flatMap((g) => [
      ...foreignRefs(e, g, 'unique key'),
      ...missing(e, `unique (${uniqueColumns(e, g).join(', ')})`, uniqueColumns(e, g)),
    ]),
    ...e.checks.flatMap((k) => missing(e, `check on ${k.column}`, [k.column, k.other])),
    ...e.exclusions.flatMap((x) =>
      missing(e, `no-overlap rule on ${x.resource}`, [x.resource, x.start, x.end, x.statusColumn]),
    ),
    ...ownerFindings(c, e),
  ]);
}

/** References in a key of `e` that name another table (a key can only use its own columns). */
const foreignRefs = (e: ContractEntity, refs: FieldRef[], what: string) =>
  refs
    .filter((r) => r.entity !== e.name)
    .map((r) =>
      fail(`${e.name}: ${what} names ${r.entity}.${r.field}, not a ${e.name} field.`, e.name),
    );

/** The owner path: an owner field of this table, then (through a parent) the parent its link points at. */
function ownerFindings(c: Contract, e: ContractEntity): ValidationFinding[] {
  if (e.owner.via === 'none') return [];
  const [own, parent, ...extra] = e.owner.path;
  if (!own) return [fail(`${e.name}: owned (${e.owner.via}) but has no owner path.`, e.name)];
  const ref = ownerRef(e)!;
  const out = [
    ...foreignRefs(e, [own], 'owner path'),
    ...missing(e, 'the owner path', [ref.column]),
  ];
  if (extra.length)
    out.push(
      fail(`${e.name}: owner path has more than one parent; Go Ship follows one link.`, e.name),
    );
  if (!parent) return out;
  const link = e.fields.find((f) => f.name === own.field);
  if (!ownerParent(c.entities, e))
    out.push(fail(`${e.name}: owner path goes through unknown table "${parent.entity}".`, e.name));
  else if (link && link.ref !== parent.entity)
    out.push(
      fail(
        `${e.name}: owner link ${own.field} points at ${link.ref ?? 'nothing'}, not ${parent.entity}.`,
        e.name,
      ),
    );
  return out;
}

/** Rule locations written as `Table(col1, col2)`. */
export function locationFindings(c: Contract): ValidationFinding[] {
  return c.invariants.flatMap((v) => {
    const loc = v.location ? resolveLocation(c.entities, v.location) : null;
    if (!loc) return [];
    if (!loc.entity) return [fail(`${v.id} is enforced on unknown table "${loc.table}".`, v.id)];
    const miss = loc.columns.filter(isMiss);
    return miss.length
      ? [
          fail(
            `${v.id} is enforced on ${loc.entity.name}(${miss.map((m) => m.unresolved).join(', ')}), which ${miss.length > 1 ? 'are not columns' : 'is not a column'} (columns: ${columnsOf(loc.entity).join(', ')}).`,
            v.id,
          ),
        ]
      : [];
  });
}

/** Names the compiler could not resolve while building (recorded as issues, never guessed). */
export const compileFindings = (c: Contract): ValidationFinding[] =>
  c.issues
    .filter((i) => i.startsWith(UNRESOLVED))
    .map((i) => fail(`${i.slice(UNRESOLVED.length)}.`, ''));

/** Query pattern columns: unknown ones are failed (C0; they were a warning before). */
export function queryFindings(c: Contract): ValidationFinding[] {
  return c.queryPatterns.flatMap((q) => {
    const e = c.entities.find((x) => x.name === q.entity);
    if (!e) return [];
    const bad = [...q.filter, ...q.sort, ...q.where.map((w) => w.column)].filter(
      (col) => isMiss(resolveColumn(e, col)) || !exact(e, col),
    );
    return bad.length
      ? [
          finding(
            1,
            'query-column',
            'failed',
            `Query ${q.id} on ${q.entity} uses unknown columns: ${bad.join(', ')} (columns: ${columnsOf(e).join(', ')}).`,
            q.entity,
          ),
        ]
      : [];
  });
}
