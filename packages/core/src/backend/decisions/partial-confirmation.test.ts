import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { operationChecksRoles } from '../access/roles';
import { admits, type Caller, type RowKind } from '../security/oracle';
import { ACTION } from '../security/rules';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { marketplaceSellers } from '../test-fixtures-seller';
import { facility } from '../test-fixtures-workflows';
import { chainOf, decide, heldOf, type Choice } from './test-decide';
import { decisionViews } from './view';

/*
 * C2 remediation (metamorphic): confirming one permission never changes who may call an operation
 * it does not decide. For every sample and every permission the review shows, confirmed alone:
 * each operation not decided by grants (and not held) keeps its operation role check on every
 * stack, and when no grant decides any of its tables, every caller reaches exactly the rows it
 * reached before. (An operation sharing a table with a grant is listed by the review's preview.)
 */

type C = BackendContractContent;
const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const CALLERS: Caller[] = ['holder', 'peer', 'outsider', 'norole', 'guest'];
const ROWS: RowKind[] = ['base', 'peer', 'outsider', 'hidden'];

/** Every (caller, row) the operation's tables admit for its action. */
function reach(c: C, op: Operation): Set<string> {
  const action = ACTION[op.effect];
  const out = new Set<string>();
  if (!action) return out;
  for (const entity of op.entities)
    for (const who of CALLERS)
      for (const row of ROWS)
        if (admits(c, entity, action, who, row)) out.add(`${entity}|${who}|${row}`);
  return out;
}

/** The operation's tables and every table they reference (link checks, tenant paths). */
function tablesOf(c: C, op: Operation): Set<string> {
  const out = new Set(op.entities);
  for (let grew = true; grew;) {
    grew = false;
    for (const name of [...out])
      for (const f of c.entities.find((e) => e.name === name)?.fields ?? [])
        if (f.ref && !out.has(f.ref)) grew = !!out.add(f.ref);
  }
  return out;
}

/** No confirmed grant decides any table the operation depends on. */
const untouched = (c: C, op: Operation) => {
  const tables = tablesOf(c, op);
  return !c.policies.some((p) => p.grant !== undefined && tables.has(p.entity));
};

describe('C2 remediation: a grant never changes an operation it does not decide', () => {
  for (const sample of [...SAMPLES, marketplaceSellers, facility])
    it(sample.name, () => {
      const base = compileSample(sample);
      const rtBase = runtimeContract(base);
      for (const d of decisionViews(base).filter((x) => !x.unsupportedReasons.length)) {
        const after = decide(chainOf(base), [d.grant, YES]).latest;
        const rtAfter = runtimeContract(after);
        const held = new Set([...heldOf(base), ...heldOf(after)]);
        const decided = new Set(after.grantActivated ?? []);
        for (const op of base.operations) {
          if (held.has(op.id) || decided.has(op.id)) continue;
          const at = `${sample.name} ${d.grant} ${op.id}`;
          expect(operationChecksRoles(after, op), at).toBe(operationChecksRoles(base, op));
          const rb = rtBase.operations.find((o) => o.id === op.id);
          const ra = rtAfter.operations.find((o) => o.id === op.id);
          expect(ra?.checkRoles, at).toBe(rb?.checkRoles);
          // A table a grant now decides is shared: the review lists the operation (preview test).
          if (untouched(after, op))
            expect([...reach(after, op)].sort(), at).toEqual([...reach(base, op)].sort());
        }
      }
    });
});
