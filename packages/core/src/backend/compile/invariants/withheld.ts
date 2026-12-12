import type { ContractEntity, ContractField, Operation } from '@go-ship/schemas';
import { camel } from '../../names';
import { ownerColumn } from '../../resolve';
import type { C, InvArtifact } from './types';

/*
 * C3-C1 containment (plan §9.5). A capacity or derived artifact is NOT shipped when it governs an
 * operation whose generated write fails closed today: a required column nothing fills (travel
 * createBooking leaves `total` null, so every booking is refused). Shipping the trigger could make
 * that operation start working, which is a release; C3-D releases it explicitly. Such artifacts
 * are still compiled and proven on a test-only compile (`planInvariants(c, { all: true })`).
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

/** Required columns of `op`'s created rows that neither the input nor the server fills. */
export function unfilledColumns(c: C, op: Operation): { entity: string; column: string }[] {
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
          !filledByServer(e, f) && !set.includes(f.column) && !input.some((key) => named(f, key)),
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
export function withheldReason(c: C, a: InvArtifact): string | null {
  if (a.kind !== 'capacity' && a.kind !== 'derived') return null;
  const closed = governed(c, a).filter((o) => unfilledColumns(c, o).length);
  if (!closed.length) return null;
  return `${closed.map((o) => o.id).join(', ')} fails closed today (a required column nothing fills); it is released in C3-D, never by this artifact`;
}
