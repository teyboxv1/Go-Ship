import type { BackendContractContent } from '@go-ship/schemas';
import { dropSql, invariantPlan, type InvArtifact } from '../compile/invariants';
import type { Step } from './steps';

/*
 * A limit a rule no longer has. A revision only adds typed rules, so a check whose limit changed
 * (a deposit of 1000 that meant dollars, now 100000 cents) would stay beside the new one and keep
 * refusing. It is dropped only when the same rule is still enforced by another check on the same
 * column: nothing loses its protection.
 */

type C = Pick<BackendContractContent, 'entities'> & Partial<BackendContractContent>;
type Check = Extract<InvArtifact, { kind: 'check' }>;

const checksOf = (c: C): Check[] =>
  c.invariants && c.operations && c.stateMachines
    ? invariantPlan({
        ...c,
        invariants: c.invariants,
        operations: c.operations,
        stateMachines: c.stateMachines,
      }).artifacts.filter((a): a is Check => a.kind === 'check')
    : [];

export function supersededChecks(prev: C, next: C): Step[] {
  const now = checksOf(next);
  return checksOf(prev)
    .filter((a) => !a.reused)
    .filter((a) => {
      const kept = now.filter((b) => b.table === a.table && b.column === a.column);
      const same = (b: Check) => JSON.stringify(b.test) === JSON.stringify(a.test);
      return (
        a.ids.every((id) => kept.some((b) => b.ids.includes(id))) &&
        !kept.some((b) => b.name === a.name && same(b))
      );
    })
    .map((a) => ({
      kind: 'drop-check' as const,
      table: a.table,
      label: `${a.table}: the old limit ${a.name} (${a.ids.join(', ')}) removed (replaced)`,
      sql: dropSql(a),
      kept: 'rows written after the change may break the old limit',
    }));
}
