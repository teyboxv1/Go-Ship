import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { camel } from '../names';
import { heldOperations } from '../validate/holds';
import { writeColumns } from './grant-columns';

/*
 * Remediation R-D: the columns a signed-in user may write on a table itself (the Supabase column
 * grant). A grant's fields say what the caller may change; the operations say how. A direct write
 * reaches only what an operation that writes this table directly (transport `table`) accepts, and
 * only while that operation is not held. Database functions run as their owner (`security
 * definer`) and need no column grant; edge functions run server-side. So a column no direct
 * operation accepts is never granted, whatever a proposed grant or the contract's containment
 * allows, and never more than the confirmed grants' fields (`writeColumns`).
 *
 * Per actor, never the union: every signed-in user is the one database role `authenticated`, so a
 * column grant reaches everyone a write policy of the table admits. A column is granted only when
 * every such policy's role has a direct operation of its own that accepts it; otherwise one role
 * could set another role's fields (a writer changing a tagger's label). An operation whose inputs
 * are then not all granted is held (`validate/direct-fields.ts`), never left live and refused.
 */

type Effect = 'create' | 'update';

/** The table columns an operation's inputs name (`project` → `project_id`). */
function inputColumnsOf(e: ContractEntity, op: Pick<Operation, 'input'>): string[] {
  return op.input
    .map(
      (key) =>
        e.fields.find(
          (f) => f.name === key || camel(f.column) === key || camel(f.column) === `${key}Id`,
        )?.column,
    )
    .filter((col): col is string => !!col && col !== 'id');
}

/** The table columns an operation's inputs name, exported for the hold that uses the same map. */
export const operationColumns = inputColumnsOf;

/** Operations that write `e` on the table itself with `effect`, held ones left out. */
export function directOperations(c: BackendContractContent, e: ContractEntity, effect: Effect) {
  const held = heldOperations(c);
  return c.operations.filter(
    (o) =>
      o.transport === 'table' &&
      o.effect === effect &&
      o.target.entity === e.name &&
      !held.has(o.id),
  );
}

/** Write policies of `e` for `action`: who the shared column grant actually reaches. */
const admitted = (c: BackendContractContent, e: ContractEntity, action: Effect) =>
  c.policies.filter((p) => p.entity === e.name && p.action === action && p.condition !== 'none');

/**
 * Columns a direct insert (`create`) or update may set: grant columns ∩ direct operation inputs,
 * kept only where every admitted policy's role has its own direct operation accepting the column.
 */
export function directWriteColumns(
  c: BackendContractContent,
  e: ContractEntity,
  action: Effect,
): string[] {
  const ops = directOperations(c, e, action);
  const acceptedBy = (role: string | null) =>
    new Set(
      ops
        .filter((o) => role === null || o.roles.includes(role))
        .flatMap((o) => inputColumnsOf(e, o)),
    );
  const any = acceptedBy(null);
  const actors = admitted(c, e, action).map((p) => acceptedBy(p.role));
  return writeColumns(c, e, action).filter(
    (col) => any.has(col) && actors.every((mine) => mine.has(col)),
  );
}
