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

/** Columns a direct insert (`create`) or update may set: grant columns ∩ direct operation inputs. */
export function directWriteColumns(
  c: BackendContractContent,
  e: ContractEntity,
  action: Effect,
): string[] {
  const accepted = new Set(directOperations(c, e, action).flatMap((o) => inputColumnsOf(e, o)));
  return writeColumns(c, e, action).filter((col) => accepted.has(col));
}
