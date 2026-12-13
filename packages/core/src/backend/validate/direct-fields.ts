import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { directOperations, directWriteColumns, operationColumns } from '../compile/direct-columns';
import { writeColumns } from '../compile/grant-columns';
import { serverControlledColumns } from '../compile/invariants/server-columns';
import { finding } from './finding';

/*
 * R-D per-actor direct writes (Supabase). The column grant is shared by every signed-in user, so
 * a column is granted only when every role a write policy admits has its own direct operation
 * accepting it (`compile/direct-columns.ts`). A direct operation whose own inputs are then not all
 * granted cannot work through the table and would otherwise be live but refused: it is held,
 * named, until the roles' operations agree or it goes through a database function. A direct
 * update left with no field it may set (its fields are server-set or not granted: `status`
 * outside a state machine) is held too: it could only ever be refused. Holding one can narrow
 * another's columns, so this runs to a fixed point (at most one round per operation).
 */

type C = BackendContractContent;

const hold = (op: string, entity: string, cols: string[]): ValidationFinding =>
  finding(
    4,
    'direct-fields-unenforced',
    'failed',
    `${op} writes ${entity} directly, but other roles that may write the same ${entity} rows accept different fields (${cols.join(', ')}). Every signed-in user shares one database role, so the table cannot give each role only its own fields. It stays held until those operations agree or it goes through a database function.`,
    op,
  );

const nothing = (op: string, entity: string): ValidationFinding =>
  finding(
    4,
    'direct-fields-unenforced',
    'failed',
    `${op} updates ${entity} directly, but none of the fields it asked for may be set by a caller on the table (they are set by the server or not granted). It stays held until it names a field the table grants or goes through a database function.`,
    op,
  );

/** One round: direct operations whose own (grantable) inputs the table no longer grants. */
function round(c: C): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  for (const e of c.entities)
    for (const action of ['create', 'update'] as const) {
      const granted = new Set(directWriteColumns(c, e, action));
      const grantable = new Set(writeColumns(c, e, action));
      const server = serverControlledColumns(c, e.table);
      for (const o of directOperations(c, e, action)) {
        const needed = operationColumns(e, o).filter((x) => grantable.has(x) && !server.has(x));
        const missing = needed.filter((x) => !granted.has(x));
        if (missing.length) out.push(hold(o.id, e.name, missing));
        else if (action === 'update' && !operationColumns(e, o).some((x) => granted.has(x)))
          out.push(nothing(o.id, e.name));
      }
    }
  return out;
}

/** Holds for direct operations the shared column grant cannot keep to their own role's fields. */
export function directFieldHolds(c: C): ValidationFinding[] {
  if (c.target !== 'supabase') return [];
  const all: ValidationFinding[] = [];
  for (
    let next = round(c);
    next.length;
    next = round({ ...c, validation: [...c.validation, ...all] })
  )
    all.push(...next);
  return all;
}
