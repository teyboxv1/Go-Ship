import type { BackendContractContent, ContractEntity, Operation, Policy } from '@go-ship/schemas';
import { limitedRead } from '../grants/limited-reads';
import { ownExpr } from '../compile/own-expr';
import { tenantPathExpr } from '../compile/rls';
import { q } from '../compile/sql';
import { resolveEntity } from '../resolve';

/*
 * What a permission allows on a table is not what one list is for. "My tools" returns the signed-in
 * person's tools even when everyone may read every tool, and a calendar's "dates of other people's
 * bookings" never serves the booking lists. Both are worked out here from the contract
 * (`ownRows` on the operation, never its name), for the server runtimes to enforce. Reads only get
 * narrower: no permission is added or widened.
 */

type C = BackendContractContent;

const USER = '{{user}}';

/** SQL true for the rows of a personal list (`{{user}}` = the viewer), or null for other lists. */
export function mineSql(c: C, op: Operation, e: ContractEntity): string | null {
  if (!op.ownRows) return null;
  const cols = op.ownRows.columns;
  if (cols.length) return cols.map((col) => `${q(e.table)}.${q(col)} = ${USER}`).join(' or ');
  if (e.owner.via === 'self' || e.owner.via === 'relation')
    return ownExpr(c, e).replace(/auth\.uid\(\)/g, USER);
  const tenant = tenantPathExpr(
    c,
    e,
    q(e.table),
    (id) => `${id} in (select tenant_id from tenant_members where user_id = ${USER})`,
  );
  return tenant;
}

/**
 * The operations a field-limited "everyone's rows" read was made for (the rule "getToolAvailability
 * returns only startDate, endDate of Booking"), or null when it is a general permission.
 */
export function servedOperations(c: C, p: Policy): string[] | null {
  if (p.action !== 'read' || p.condition !== 'all' || !p.fields?.length) return null;
  const e = c.entities.find((x) => x.name === p.entity);
  if (!e) return null;
  const ops = c.invariants.flatMap((v) => {
    const r = v.drafted?.kind === 'service' ? limitedRead(v.drafted.spec) : null;
    if (!r || resolveEntity(c.entities, r.entity)?.name !== e.name) return [];
    const columns = new Set(e.fields.filter((f) => r.fields.includes(f.name)).map((f) => f.column));
    const slice = p.where.every((w) => !r.where || r.where.values.includes(w.value));
    const same = p.fields!.every((f) => columns.has(f)) && (!r.where || p.where.length > 0);
    return same && slice ? [r.operation] : [];
  });
  // Made for an operation that is gone (renamed, removed): it serves none, never all of them.
  return ops.length
    ? [...new Set(ops)].filter((id) => c.operations.some((o) => o.id === id))
    : null;
}
