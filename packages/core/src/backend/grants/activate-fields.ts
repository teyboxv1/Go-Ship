import type {
  BackendContractContent,
  ContractEntity,
  Grant,
  Operation,
  Policy,
} from '@go-ship/schemas';
import { writableColumns, writeColumns } from '../compile/grant-columns';

/*
 * Field rules activation must keep (C2-C). On Supabase the read columns a table returns are the
 * same for every caller (a column grant cannot tell app roles apart), so a grant's read fields are
 * enforced only when every read policy of the table agrees with them. V1: the TypeScript and
 * Laravel runtimes return each row only the fields of the read rules it matches, per row.
 * A direct Supabase table write accepts every column its column grant allows, so a grant's write
 * fields must contain all of them. Anything else keeps the operation held (never wider).
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'target'>;

const readable = (e: ContractEntity, p: Policy) =>
  [...(p.fields ?? e.fields.filter((f) => !f.staffOnly).map((f) => f.column))].sort().join(',');

/** Tables whose read policies do not all return the same columns. */
export function readConflicts(c: C, policies: Policy[]): Set<string> {
  const out = new Set<string>();
  // V1: the own-server runtimes return each row only the fields of the read rules it matches.
  if (c.target === 'typescript' || c.target === 'laravel') return out;
  for (const e of c.entities) {
    const reads = policies.filter((p) => p.entity === e.name && p.action === 'read');
    if (!reads.some((p) => p.fields)) continue;
    if (new Set(reads.map((p) => readable(e, p))).size > 1) out.add(e.name);
  }
  return out;
}

/** Operations (any transport) whose grants write a table that accepts columns outside them. */
export function directWriteConflicts(
  c: C,
  policies: Policy[],
  ops: Operation[],
  grantsOf: (op: string) => Pick<Grant, 'entity' | 'action'>[],
): Set<string> {
  const tables = writeConflicts(c, policies);
  return new Set(
    ops
      .filter((o) => grantsOf(o.id).some((g) => tables.has(`${g.entity}:${g.action}`)))
      .map((o) => o.id),
  );
}

/**
 * (table, action) pairs whose direct writes accept a column outside one of their grants' fields.
 * Every transport: a database function's grant policies are also row policies of its table, and
 * the column grant is pooled for every signed-in user, so this is checked per table, not per
 * operation (status moves and the nested rows of a function count too).
 */
export function writeConflicts(c: C, policies: Policy[]): Set<string> {
  const out = new Set<string>();
  if (c.target !== 'supabase') return out;
  for (const e of c.entities)
    for (const action of ['create', 'update'] as const) {
      const grants = policies.filter((p) => p.entity === e.name && p.action === action && p.grant);
      const open = writeColumns({ policies }, e, action);
      if (grants.some((p) => open.some((col) => !(p.fields ?? writableColumns(e)).includes(col))))
        out.add(`${e.name}:${action}`);
    }
  return out;
}
