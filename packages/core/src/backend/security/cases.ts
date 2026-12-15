import type {
  BackendContractContent,
  ContractEntity,
  Policy,
  SecurityCase,
  SecurityCaseKind,
} from '@go-ship/schemas';
import { hiddenColumns, writeColumns } from '../compile/grant-columns';
import { uncheckedRefColumns } from '../compile/linked-rows';
import { ownerColumn } from '../resolve';
import { heldOperations } from '../validate/holds';
import { admits, type Caller, type RowKind } from './oracle';
import type { Rule } from './rules';

/*
 * C2-D T-SEC-2: the security cases of each confirmed grant the contract enforces, chosen from
 * the grant's own meaning (its principal, scope, fields and the references it lets a caller
 * set), never from operation or role names. Each case's expected outcome comes from the whole
 * contract (another grant may admit the same caller), so a test never asserts a refusal the
 * contract does not make.
 */

type C = BackendContractContent;
type Action = Policy['action'];

/** A case with the fixed caller and row its tests use (see oracle.ts). */
export interface PlannedCase extends SecurityCase {
  caller: Caller;
  row: RowKind;
  /** The column a field case reads or writes. */
  column?: string;
  /** For invalid-link: the reference column and the row kind of the target it points at. */
  link?: { column: string; target: string; row: RowKind };
}

/** The row kind outside what the caller may read of `target`, or null when every row is readable. */
export function hiddenTarget(c: C, target: string): RowKind | null {
  for (const row of ['hidden', 'outsider', 'peer'] as const)
    if (!admits(c, target, 'read', 'holder', row)) return row;
  return null;
}

/** The field cases of a rule: a column it does not give, refused for every caller. */
function fieldCases(c: C, e: ContractEntity, action: Action, cols: string[] | null) {
  const out: { kind: SecurityCaseKind; column: string }[] = [];
  const isOwner = (col: string) => col === ownerColumn(e) || col === 'id';
  // A read rule without fields still returns no hidden column (staff-only ones, say): probe one.
  if (action === 'read') {
    const hidden = [...hiddenColumns(c, e)].find((x) => !(cols ?? []).includes(x));
    if (hidden) out.push({ kind: 'field-read', column: hidden });
  }
  if (action === 'create' || action === 'update') {
    const writable = writeColumns(c, e, action);
    const outside = e.fields.find(
      (f) =>
        !f.derived &&
        !f.serverOnly &&
        !isOwner(f.column) &&
        !(cols ?? []).includes(f.column) &&
        !writable.includes(f.column),
    );
    if (cols && outside) out.push({ kind: 'field-write', column: outside.column });
    const server = e.fields.find(
      (f) => f.serverOnly && !f.derived && !isOwner(f.column) && !(cols ?? []).includes(f.column),
    );
    if (server) out.push({ kind: 'server-field', column: server.column });
  }
  return out;
}

/** Every case of one rule. */
export function ruleCases(c: C, r: Rule): PlannedCase[] {
  const e = c.entities.find((x) => x.name === r.entity);
  if (!e) return [];
  // Held operations get their own case (function-cases.ts), whatever held them.
  const ops = r.ops.filter((o) => !heldOperations(c).has(o.id));
  const holder: Caller = r.principal === 'anonymous' ? 'guest' : 'holder';
  // References a write may set that its scope does not check (each is an invalid-link case).
  const links =
    r.action === 'create' || r.action === 'update'
      ? uncheckedRefColumns(c, e, r.policy, r.cols ?? e.fields.map((f) => f.column))
      : [];
  const make = (kind: SecurityCaseKind, caller: Caller, row: RowKind, probe: string) =>
    ({
      id: `${r.id}/${kind}`,
      kind,
      grant: r.grant,
      meaning: r.meaning,
      operation: ops[0]?.id ?? null,
      entity: r.entity,
      action: r.action,
      scope: r.scope,
      fields: r.cols ?? 'all',
      expect: admits(c, r.entity, r.action, caller, row) ? 'allow' : 'deny',
      probe,
      caller,
      row,
    }) satisfies PlannedCase;
  const out: PlannedCase[] = [
    make('allowed', holder, 'base', 'a caller the rule names, on a row in its scope'),
  ];
  if (r.principal === 'role')
    out.push(make('no-role', 'norole', 'base', 'a signed-in user without the role'));
  if (r.principal !== 'anonymous')
    out.push(make('signed-out', 'guest', 'base', 'a signed-out visitor'));
  if (r.scope === 'own') {
    const other = make('other-owner', holder, 'peer', "another user's row");
    // Creating a row owned by someone else means writing the owner column: only if granted.
    const forged = r.action === 'create' && !writeColumns(c, e, 'create').includes(ownerColumn(e));
    out.push(
      forged
        ? { ...other, expect: 'deny', probe: 'a row created as owned by another user' }
        : other,
    );
  }
  if (r.scope === 'member') {
    out.push(make('other-tenant', holder, 'outsider', "another shop's row"));
    if (e.owner.via === 'self')
      out.push(
        make('same-tenant-other-owner', holder, 'peer', 'another user’s row in the same shop'),
      );
  }
  for (const f of fieldCases(c, e, r.action, r.cols))
    out.push({
      ...make(f.kind, holder, 'base', `the column ${f.column}`),
      expect: 'deny',
      column: f.column,
    });
  const hidden = links.flatMap((ref) => {
    const row = hiddenTarget(c, ref.ref!);
    return row ? [{ ref, row }] : [];
  });
  for (const { ref, row } of hidden)
    out.push({
      // One link keeps the plain id; several get the column so each case stays unique.
      ...make(
        'invalid-link',
        holder,
        'base',
        `${ref.column} pointing at a ${ref.ref} the caller may not read`,
      ),
      ...(hidden.length > 1 ? { id: `${r.id}/invalid-link/${ref.column}` } : {}),
      expect: 'deny',
      link: { column: ref.column, target: ref.ref!, row },
    });
  if (ops.some((o) => o.transport === 'rpc') && r.action !== 'read') {
    out.push({
      ...make(
        'direct-table',
        holder,
        'base',
        'the same change made on the table, not through the function',
      ),
      expect: 'deny',
    });
    const direct = make(
      'direct-rpc',
      'norole',
      'base',
      'the function called directly by a caller the rule does not name',
    );
    // A create makes the caller's own new row: the principal alone decides. An update or delete
    // acts on the holder's existing row, so the contract decides from the caller, the row's
    // owner and shop, and the rule's scope (oracle.ts), never from the function's own answer.
    out.push(
      r.action === 'create'
        ? { ...direct, expect: r.principal === 'signed-in' ? 'allow' : 'deny' }
        : direct,
    );
  }
  return out;
}
