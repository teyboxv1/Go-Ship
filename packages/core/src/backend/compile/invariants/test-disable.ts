import type { BackendContractContent as C } from '@go-ship/schemas';
import { compileSample } from '../../test-compile';
import { barber } from '../../test-fixtures';
import { typedSample } from '../../test-fixtures-typed';
import { review } from '../../test-fixtures-unfamiliar';
import { capacityDropSql } from './capacity-sql';
import { derivedDropSql } from './derived-sql';
import type { InvArtifact } from './plan';

/* Test helper (never shipped): the SQL that switches one rule artifact off (mutation tests). */

/** The SQL that switches an artifact off (a reused structure constraint is dropped too). */
export const disable = (a: InvArtifact) => {
  const t = `public."${a.table}"`;
  // C3-C1: rollback never drops these (plan §9.3); only this mutation does.
  if (a.kind === 'capacity') return capacityDropSql(a);
  if (a.kind === 'derived') return derivedDropSql(a);
  if (a.kind === 'immutable' || a.kind === 'transition')
    return `drop trigger "${a.name}" on ${t};${a.kind === 'immutable' ? ` drop trigger if exists "${a.name}_truncate" on ${t};` : ''}`;
  if (a.kind === 'unique' && !a.reused) return `drop index public."${a.name}";`;
  return `alter table ${t} drop constraint "${a.name}";`;
};

/** Fixture variants for kinds no release fixture has (T-INV-3, C3-F). */
export function withReference(): C {
  const c = compileSample(typedSample(review));
  return {
    ...c,
    invariants: [
      ...c.invariants,
      {
        id: 'INV-9',
        source: 'T-INV-3',
        statement: 'A review belongs to a real manuscript',
        enforcement: 'constraint',
        location: 'Review(manuscript)',
        verification: 'pgtap',
        testId: 'T-INV-3',
        status: 'planned',
        needsReview: false,
        kind: 'reference',
        spec: {
          kind: 'reference',
          from: { entity: 'Review', field: 'manuscript' },
          to: 'Manuscript',
        },
        critical: false,
        typing: { state: 'typed', basis: 'draft', reasons: [] },
      },
    ],
  };
}

/** Barber with its structure no-overlap rule removed: the typed rule gets its own constraint. */
export function withRuleExclusion(): C {
  const c = compileSample(typedSample(barber));
  return { ...c, entities: c.entities.map((e) => ({ ...e, exclusions: [] })) };
}
