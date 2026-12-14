import type { ContractEntity, ContractField, Operation } from '@go-ship/schemas';
import { camel } from '../../names';
import { ownerColumn } from '../../resolve';
import type { C, InvArtifact } from './types';

/*
 * C3-C1 containment (plan §9.5). A capacity or derived artifact is NOT shipped when it governs an
 * operation whose generated write fails closed: a required column nothing fills. Such artifacts
 * are still compiled and proven on a test-only compile (`planInvariants(c, { all: true })`).
 *
 * C3-D3 (plan §2.4, §9.7): a required column a compiled `derived` trigger fills on insert is filled
 * by the server (travel createBooking: `total` is copied from the flight's price). Such a trigger
 * fills only inside a trusted path (a Go Ship function or the own-server runtime), so a direct
 * insert by an API role still leaves the column empty and is refused. A fill counts only while its
 * own artifact ships (a fixpoint: an operation still failing closed for another column withholds
 * every artifact governing it). Whether the operation may then run is decided by the holds, as for
 * any operation: `critical-rule-unenforced` for an unshipped capacity rule, and the release
 * evidence (`rules/c3d3-evidence.ts`) re-checked on the shipped pack.
 */

/** Filled without the caller: an id, a default, a nullable or synced column, the owner, a snapshot. */
const filledByServer = (e: ContractEntity, f: ContractField) =>
  f.column === 'id' ||
  f.nullable ||
  f.type === 'bool' ||
  (f.type === 'enum' && !!f.enumValues?.length) ||
  (e.owner.via === 'self' && f.column === ownerColumn(e)) ||
  !!f.derived ||
  !!f.snapshotOf;

const named = (f: ContractField, key: string) =>
  f.name === key || camel(f.column) === key || camel(f.column) === `${key}Id`;

/** `Entity.column` keys a shipped derived trigger fills on insert (C3-D3). */
export type Fills = ReadonlySet<string>;
const NONE: Fills = new Set();

/** Required columns of `op`'s created rows that neither the input nor the server fills. */
export function unfilledColumns(
  c: C,
  op: Operation,
  fills: Fills = NONE,
): { entity: string; column: string }[] {
  if (op.effect !== 'create') return [];
  const main = c.entities.find((e) => e.name === op.entities[0]);
  if (!main) return [];
  const groups: { e: ContractEntity; input: string[]; set: string[] }[] = [
    {
      e: main,
      input: op.input,
      set: op.nested.filter((n) => n.link === 'parent').map((n) => n.column),
    },
  ];
  for (const n of op.nested) {
    const ne = c.entities.find((e) => e.name === n.entity);
    if (ne) groups.push({ e: ne, input: n.input, set: n.link === 'child' ? [n.column] : [] });
  }
  return groups.flatMap(({ e, input, set }) =>
    e.fields
      .filter(
        (f) =>
          !filledByServer(e, f) &&
          !fills.has(`${e.name}.${f.column}`) &&
          !set.includes(f.column) &&
          !input.some((key) => named(f, key)),
      )
      .map((f) => ({ entity: e.name, column: f.column })),
  );
}

/** The operations an artifact governs: its own, or those creating rows of its table. */
function governed(c: C, a: InvArtifact): Operation[] {
  if (a.kind === 'capacity') return c.operations.filter((o) => a.operations.includes(o.id));
  return c.operations.filter(
    (o) =>
      o.effect === 'create' &&
      (o.entities[0] === a.entity || o.nested.some((n) => n.entity === a.entity)),
  );
}

/** Why a server-kind artifact is withheld from the shipped pack, or null when it ships. */
export function withheldReason(c: C, a: InvArtifact, fills: Fills = NONE): string | null {
  if (a.kind !== 'capacity' && a.kind !== 'derived') return null;
  // V1 (C5): on the own-server stacks the operation's rule file fills those columns on the server,
  // inside the runtime's transaction (a trusted path); until it does, the insert is refused by the
  // database. The artifact ships, so the rule holds from the first row the finished code writes.
  if (c.target === 'typescript' || c.target === 'laravel') return null;
  const closed = governed(c, a).filter((o) => unfilledColumns(c, o, fills).length);
  if (!closed.length) return null;
  return `${closed.map((o) => o.id).join(', ')} fails closed (a required column nothing fills); this artifact never releases it`;
}

/** The column a derived snapshot trigger fills on insert, as an `Entity.column` key. */
export const fillOf = (a: InvArtifact) =>
  a.kind === 'derived' && a.source.as === 'snapshot' ? [`${a.entity}.${a.column}`] : [];

/**
 * C3-D3: the columns the shipped derived triggers fill. Starts from every compiled snapshot trigger
 * and drops those withheld under the current fills until nothing changes (fills only shrink).
 */
export function shippedFills(c: C, compiled: InvArtifact[]): Fills {
  let fills: Fills = new Set(compiled.flatMap(fillOf));
  for (;;) {
    const next = new Set(compiled.filter((a) => !withheldReason(c, a, fills)).flatMap(fillOf));
    if (next.size === fills.size) return fills;
    fills = next;
  }
}
