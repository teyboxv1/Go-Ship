import type { BackendContractContent, ContractEntity, Operation, Policy } from '@go-ship/schemas';
import { writableColumns, writeColumns } from '../compile/grant-columns';

/*
 * Field rules activation must keep (C2-C). The read columns a table returns are the same for
 * every caller on all three stacks (Supabase cannot tell app roles apart in a column grant), so
 * a grant's read fields are enforced only when every read policy of the table agrees with them.
 * A direct Supabase table write accepts every column its column grant allows, so a grant's write
 * fields must contain all of them. Anything else keeps the operation held (never wider).
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'target'>;

const readable = (e: ContractEntity, p: Policy) =>
  [...(p.fields ?? e.fields.filter((f) => !f.staffOnly).map((f) => f.column))].sort().join(',');

/** Tables whose read policies do not all return the same columns. */
export function readConflicts(c: C, policies: Policy[]): Set<string> {
  const out = new Set<string>();
  for (const e of c.entities) {
    const reads = policies.filter((p) => p.entity === e.name && p.action === 'read');
    if (!reads.some((p) => p.fields)) continue;
    if (new Set(reads.map((p) => readable(e, p))).size > 1) out.add(e.name);
  }
  return out;
}

/** Direct-table write operations whose table accepts columns outside one of its grants' fields. */
export function directWriteConflicts(c: C, policies: Policy[], ops: Operation[]): Set<string> {
  const out = new Set<string>();
  if (c.target !== 'supabase') return out;
  for (const op of ops.filter((o) => o.transport === 'table' && o.effect !== 'read')) {
    const e = c.entities.find((x) => x.name === op.target.entity);
    if (!e || (op.effect !== 'create' && op.effect !== 'update')) continue;
    const action = op.effect;
    const open = writeColumns({ policies }, e, action);
    const grants = policies.filter((p) => p.entity === e.name && p.action === action && p.grant);
    if (grants.some((p) => open.some((col) => !(p.fields ?? writableColumns(e)).includes(col))))
      out.add(op.id);
  }
  return out;
}
