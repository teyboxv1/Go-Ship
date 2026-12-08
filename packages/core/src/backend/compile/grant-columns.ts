import type { BackendContractContent, ContractEntity, Policy } from '@go-ship/schemas';
import { ownerColumn } from '../resolve';

/*
 * Column rights from confirmed grants (C2-C, field-level security). A grant that lists fields
 * narrows what its table returns or accepts. Supabase cannot tell app roles apart in a column
 * grant (every signed-in user is `authenticated`), so activation keeps only grants whose read
 * fields agree with every other read policy of the table (grants/activate.ts); the hidden set is
 * then the same for everyone and the same on all three stacks. Without grant fields, nothing
 * changes: staff-only columns are hidden, every caller-settable column is writable.
 */

type C = Pick<BackendContractContent, 'policies'>;

/** Columns a signed-in user may write directly: never the id, the owner or server-only fields. */
export const writableColumns = (e: ContractEntity) =>
  e.fields
    .filter(
      (f) =>
        f.column !== 'id' &&
        !f.serverOnly &&
        !(e.owner.via === 'self' && f.column === ownerColumn(e)),
    )
    .map((f) => f.column);

const of = (c: C, e: ContractEntity, action: Policy['action']) =>
  c.policies.filter((p) => p.entity === e.name && p.action === action);

/** Columns no read returns: staff-only ones, and those no read policy's grant fields include. */
export function hiddenColumns(c: C, e: ContractEntity): Set<string> {
  const staff = e.fields.filter((f) => f.staffOnly).map((f) => f.column);
  const reads = of(c, e, 'read');
  if (!reads.some((p) => p.fields)) return new Set(staff);
  const shown = new Set(
    reads.flatMap((p) => p.fields ?? e.fields.filter((f) => !f.staffOnly).map((f) => f.column)),
  );
  return new Set(e.fields.map((f) => f.column).filter((col) => col !== 'id' && !shown.has(col)));
}

/** Columns a direct insert (`create`) or update may set: narrowed to the grants' fields. */
export function writeColumns(c: C, e: ContractEntity, action: 'create' | 'update'): string[] {
  const all = writableColumns(e);
  const policies = of(c, e, action);
  if (!policies.some((p) => p.grant !== undefined)) return all;
  const allowed = new Set(policies.flatMap((p) => p.fields ?? all));
  return all.filter((col) => allowed.has(col));
}
