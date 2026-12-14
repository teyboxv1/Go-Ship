import type { Invariant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { visibilityRules } from './visibility';

const entities = [{ name: 'Tool', fields: [{ name: 'ownerId', column: 'owner_id' }] }];
const rule = (id: string, drafted?: Invariant['drafted']) =>
  ({ id, statement: id, enforcement: 'rls', location: 'Tool(ownerId)', drafted }) as Invariant;
const c = (invariants: Invariant[]) =>
  ({ entities, operations: [], invariants }) as unknown as Parameters<typeof visibilityRules>[0];

describe('visibilityRules (V1)', () => {
  it('a rule the draft writes as a write-only permission does not limit who sees rows', () => {
    const v = rule('INV-1', { kind: 'grant', spec: 'Tool create, update own', critical: true });
    expect(visibilityRules(c([v])).get('Tool')).toBeUndefined();
  });

  it('a read permission, an unparsable line or no draft still limits reads (fail closed)', () => {
    const rules = [
      rule('INV-2', { kind: 'grant', spec: 'Tool read own', critical: true }),
      rule('INV-3', { kind: 'grant', spec: 'only owners edit tools', critical: true }),
      rule('INV-4'),
    ];
    expect(
      visibilityRules(c(rules))
        .get('Tool')
        ?.map((r) => r.rule.id),
    ).toEqual(['INV-2', 'INV-3', 'INV-4']);
  });
});
