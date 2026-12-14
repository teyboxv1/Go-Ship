import type { CheckTest } from '@go-ship/schemas';
import { lit, q } from '../sql';
import { rangeSql } from '../range';
import type { InvArtifact, Where } from './plan';

/*
 * The rows that break a rule, as a query (C3-B). One definition serves the migration (a new
 * constraint is added only when it finds nothing) and the `[INV-n]` direct-path tests (after a
 * direct write it must still find nothing). Trigger kinds have no such query: they guard a change.
 */

const t = (a: InvArtifact) => `public.${q(a.table)}`;
export const inList = (w: Where, alias = '') =>
  `${alias ? `${alias}.` : ''}${q(w.column)} in (${w.in.map(lit).join(', ')})`;

/** The boolean a CHECK holds. */
export function checkBody(column: string, test: CheckTest, other: string | null): string {
  const c = q(column);
  if (test.op === 'range')
    return (
      [
        test.min !== null ? `${c} >= ${test.min}` : '',
        test.max !== null ? `${c} <= ${test.max}` : '',
      ]
        .filter(Boolean)
        .join(' and ') || 'true'
    );
  if (test.op === 'length') return `char_length(${c}) <= ${test.max}`;
  if (test.op === 'in') return `${c} in (${test.values.map(lit).join(', ')})`;
  return `${c} ${test.comparator} ${q(other!)}`;
}

export function brokenSql(a: InvArtifact): string {
  if (a.kind === 'unique') {
    const cols = a.columns.map(q).join(', ');
    const filled = a.columns.map((c) => `${q(c)} is not null`).join(' and ');
    return `select 1 from ${t(a)} where ${filled}${a.where ? ` and ${inList(a.where)}` : ''} group by ${cols} having count(*) > 1`;
  }
  if (a.kind === 'check')
    return `select 1 from ${t(a)} where not (${checkBody(a.column, a.test, a.other)})`;
  if (a.kind === 'exclusion') {
    const on = (x: string) => (a.active ? ` and ${inList(a.active, x)}` : '');
    const r = (x: string) =>
      rangeSql(a.dates, `${x}.${q(a.start)}`, `${x}.${q(a.end)}`, a.inclusive);
    return `select 1 from ${t(a)} x join ${t(a)} y on x.ctid < y.ctid and x.${q(a.resource)} = y.${q(a.resource)} and ${r('x')} && ${r('y')}${on('x')}${on('y')}`;
  }
  if (a.kind === 'reference')
    return `select 1 from ${t(a)} c where c.${q(a.column)} is not null and not exists (select 1 from public.${q(a.to)} p where p.id = c.${q(a.column)})`;
  return 'select 1 where false';
}
