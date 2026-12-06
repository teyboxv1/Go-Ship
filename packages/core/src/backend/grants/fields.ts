import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  FieldRef,
  Grant,
  GrantAction,
} from '@go-ship/schemas';
import { camel } from '../names';
import { ownerColumn } from '../resolve';

/*
 * Which fields a grant reads or writes (C2 checkpoint B). `all-allowed` never means every
 * column: for reads it is every field but staff-only ones; for writes, every field a caller may
 * set. A status is written only through a declared state-machine move. Server-controlled columns
 * (id, owner, server-only, derived) are never a caller's to write.
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines'>;

export const fieldRef = (e: ContractEntity, f: ContractField): FieldRef => ({
  entity: e.name,
  field: f.name,
});
export const refKey = (r: FieldRef) => `${r.entity}.${r.field}`;

/** A caller's input name as a field of `e`: its name, its column in camelCase, or `<link>Id`. */
export const fieldOfInput = (e: ContractEntity, name: string) =>
  e.fields.find(
    (f) => f.name === name || camel(f.column) === name || camel(f.column) === `${name}Id`,
  );

/** The field of a state machine of `e` (`Order.status`). */
export const isStateField = (c: Pick<C, 'stateMachines'>, e: ContractEntity, f: ContractField) =>
  c.stateMachines.some((m) => m.entity === e.name && (m.field === f.name || m.field === f.column));

/** Set by the server, never by a caller: the id, the owner column, server-only and derived fields. */
export const serverControlled = (e: ContractEntity, f: ContractField) =>
  f.column === 'id' ||
  f.serverOnly ||
  !!f.derived ||
  (e.owner.via === 'self' && f.column === ownerColumn(e));

/** Fields a caller may set with `action` (a status only through its declared moves, on update). */
export function writableFields(c: C, e: ContractEntity, action: GrantAction): ContractField[] {
  if (action === 'delete' || action === 'read') return [];
  return e.fields.filter(
    (f) =>
      (!serverControlled(e, f) && !isStateField(c, e, f)) ||
      (action === 'update' && isStateField(c, e, f)),
  );
}

/** Fields a read returns unless a grant lists more: every field but staff-only ones. */
export const readableFields = (e: ContractEntity) => e.fields.filter((f) => !f.staffOnly);

/** The fields a grant allows, by name (`Entity.field`). */
export function allowedFields(c: C, g: Pick<Grant, 'entity' | 'action' | 'fields'>): Set<string> {
  const e = c.entities.find((x) => x.name === g.entity);
  if (!e) return new Set();
  if (g.fields.kind === 'list') return new Set(g.fields.fields.map(refKey));
  const fs = g.action === 'read' ? readableFields(e) : writableFields(c, e, g.action);
  return new Set(fs.map((f) => refKey(fieldRef(e, f))));
}

/**
 * Listed fields a caller may never write with this action: a server-controlled column, or a
 * status outside an update (a status changes only through its state machine's moves).
 */
export function forbiddenWrites(c: C, g: Grant): string[] {
  const e = c.entities.find((x) => x.name === g.entity);
  if (!e || g.action === 'read' || g.fields.kind !== 'list') return [];
  return g.fields.fields
    .map((r) => e.fields.find((f) => f.name === r.field && r.entity === e.name))
    .filter((f): f is ContractField => !!f)
    .filter((f) => (isStateField(c, e, f) ? g.action !== 'update' : serverControlled(e, f)))
    .map((f) => f.name);
}
