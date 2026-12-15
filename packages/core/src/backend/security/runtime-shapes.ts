import type { runtimeContract } from '../stacks/typescript/runtime-contract';

/*
 * C2 remediation: when the generated TypeScript / Laravel suites contain each of their C2
 * remediation tests. These mirror the conditions in the runtime test files exactly (tests/
 * backend.test.ts, tests/Feature/BackendContractTest.php), so the manifest never names a test the
 * suite does not have; CI fails a manifest test that did not run.
 */

type Rt = ReturnType<typeof runtimeContract>;
type RtOp = Rt['operations'][number];
type RtEntity = Rt['entities'][string];

/** The column naming a row's shop (its tenant column, or its id for a shop), or null. */
export function tenantKey(e: RtEntity): string | null {
  const sql = e.tenantSql ?? '';
  if (e.tenantColumn && sql.startsWith(`"${e.table}"."${e.tenantColumn}" in (select tenant_id`))
    return e.tenantColumn;
  return sql.startsWith(`"${e.table}".id in (select tenant_id`) ||
    sql.startsWith(`"${e.table}"."id" in (select tenant_id`)
    ? 'id'
    : null;
}

/** A read policy of the table open to `who` on every row (anon, or signed-in without a role). */
export const openRead = (rt: Rt, op: RtOp, who: 'anon' | 'signed-in') =>
  rt.policies.some(
    (p) =>
      p.entity === op.entity &&
      p.action === 'read' &&
      p.condition === 'all' &&
      (who === 'anon' ? p.role === 'anon' : p.role !== 'anon' && !p.checked),
  );

/** The input of a create naming a row whose shop the new row goes in, or null. */
export function shopLink(rt: Rt, op: RtOp) {
  const e = rt.entities[op.entity]!;
  if (!e.tenantSql) return null;
  return (
    op.inputs.find((i) => {
      const col = e.columns.find((c) => c.column === i.column);
      return !!col?.ref && !!rt.entities[col.ref]?.tenantSql;
    }) ?? null
  );
}

/** The owner column a create could forge (rows owned by a user, not a profile row). */
export function forgeableOwner(op: RtOp, e: RtEntity) {
  if (op.kind !== 'create' || e.owner !== 'self' || !e.ownerColumn || e.ownerColumn === 'id')
    return null;
  return e.columns.find((c) => c.column === e.ownerColumn) ?? null;
}

/** The server-only column an update or status move's forgery test writes, or null. */
export function forgedColumn(rt: Rt, op: RtOp) {
  if (op.kind !== 'update' && op.kind !== 'transition') return null;
  const e = rt.entities[op.entity]!;
  const col = e.columns.find(
    (c) => c.serverOnly && c.column !== 'id' && !op.inputs.some((i) => i.column === c.column),
  );
  if (!col || !['enum', 'uuid', 'text'].includes(col.type)) return null;
  if (col.type !== 'enum') return col;
  // The value the seeded row starts with (the move's start, else the column's first valid value).
  const move = op.transitions[0];
  const first = e.checks.find((k) => k.kind === 'in' && k.column === col.column)?.values?.[0];
  const current =
    move && move.field === col.column
      ? move.from
      : col.nullable
        ? undefined
        : (first ?? col.enumValues?.[0]);
  const forged = (col.enumValues ?? []).find((v) => v !== current && v !== move?.to);
  return forged === undefined ? null : col;
}

/** C2 P2: a policy of the entity that admits every user of the row's shop for the action. */
export const shopWide = (rt: Rt, entity: string, action: string) =>
  rt.policies.some((p) => p.entity === entity && p.action === action && p.condition === 'tenant');

/** C2 P2: the columns a move leaves alone (every caller-written column but its own field). */
export function frozenColumns(rt: Rt, op: RtOp) {
  const move = op.transitions[0];
  return rt.entities[op.entity]!.columns.filter(
    (c) =>
      c.column !== 'id' &&
      c.column !== move?.field &&
      !c.serverOnly &&
      !c.derived &&
      !c.snapshotOf &&
      !op.inputs.some((i) => i.column === c.column),
  );
}

/** C2 P2: when the move and same-shop tests exist (mirrors the generated test files). */
export function moveShapes(rt: Rt, op: RtOp) {
  const move = op.kind === 'transition' ? op.transitions[0] : undefined;
  const e = rt.entities[op.entity]!;
  return {
    move,
    frozen: (column?: string) => !!move && frozenColumns(rt, op).some((x) => x.column === column),
    sameShopCreate: op.kind === 'create' && !!shopLink(rt, op) && shopWide(rt, op.entity, 'create'),
    peerMove: !!move && !op.checkRoles && e.owner === 'self' && shopWide(rt, op.entity, 'update'),
  };
}

/**
 * A list of the person's own rows, as the generated suites tell it: the contract says so, or no
 * rule shows this list anyone else's.
 */
export const ownRowsOnly = (rt: Rt, op: RtOp) =>
  ('ownRows' in op && !!op.ownRows) ||
  !rt.policies.some(
    (p) =>
      p.entity === op.entity &&
      p.action === 'read' &&
      p.condition === 'all' &&
      (!('operations' in p) || !!p.operations?.includes(op.id)),
  );

/** Every role of a move changes only rows it is on (the suites then treat no one as staff). */
export const ownMove = (rt: Rt, op: RtOp) =>
  op.roles.length > 0 &&
  op.roles.every((r) =>
    rt.policies.some(
      (p) =>
        p.entity === op.entity && p.action === 'update' && p.role === r && p.condition === 'own',
    ),
  );
