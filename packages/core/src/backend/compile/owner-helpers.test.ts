import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { marketplaceSellers } from '../test-fixtures-seller';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { ownerHelpersSql, ownedThroughUnreadable } from './owner-helpers';
import { accessSql } from './rls';

/*
 * R-B scope: only an app whose owner chain ends at a table with no read policy gets the helpers.
 * That is workshop (plain and typed; only the typed one is a shipped Supabase pack). Every other
 * sample keeps its policies exactly as before.
 */

const APPS = [...SAMPLES, ...UNFAMILIAR, marketplaceSellers, workshop];

describe('R-B ownership helpers: scope', () => {
  for (const s of APPS)
    for (const [kind, c] of [
      ['plain', compileSample(s)],
      ['typed', compileSample(typedSample(s))],
    ] as const)
      it(`${s.name} (${kind})`, () => {
        const helpers = ownerHelpersSql(c);
        const sql = accessSql(c);
        if (s.name === workshop.name) {
          expect(helpers).toHaveLength(4); // schema, owns_project, owns_task, owns_invoice
          // No policy reads projects any more (only the definer helpers do).
          const policies = sql.split(';').filter((x) => x.includes('create policy'));
          expect(policies.filter((x) => x.includes('public."projects"'))).toEqual([]);
          expect(c.policies.some((p) => p.entity === 'Project' && p.action === 'read')).toBe(false);
        } else {
          expect(helpers).toEqual([]);
          expect(sql).not.toContain('goship_private');
        }
      });

  it('an owner chain through a readable owner table keeps the plain predicate', () => {
    const c = compileSample(typedSample(workshop));
    const readable = {
      ...c,
      policies: [
        ...c.policies,
        {
          ...c.policies.find((p) => p.entity === 'Task')!,
          entity: 'Project',
          action: 'read' as const,
        },
      ],
    };
    const task = readable.entities.find((e) => e.name === 'Task')!;
    expect(ownedThroughUnreadable(c, task)).toBe(true);
    expect(ownedThroughUnreadable(readable, task)).toBe(false);
    expect(ownerHelpersSql(readable)).toEqual([]);
  });
});
