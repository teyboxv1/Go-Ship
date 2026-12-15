import type { BackendContractContent } from '@go-ship/schemas';

/*
 * V1 (C5): an update that takes no input ("mark as read") changes values only its rule file can
 * set. The file names them (from the roles' update permissions), so the action is not a no-op.
 */

interface UpdateOp {
  id: string;
  kind: string;
  entity: string;
  roles: string[];
  inputs: { column: string }[];
}

/** TODO lines (no comment marker) for an update with no inputs; [] for every other operation. */
export function updateTodos(c: BackendContractContent, op: UpdateOp): string[] {
  if (op.kind !== 'update' || op.inputs.length) return [];
  const e = c.entities.find((x) => x.name === op.entity);
  const cols = new Set(
    c.policies
      .filter(
        (p) =>
          p.entity === op.entity &&
          p.action === 'update' &&
          (op.roles.includes(p.role) || p.role.startsWith('@')),
      )
      .flatMap((p) => p.fields ?? []),
  );
  const fields = (e?.fields ?? []).filter((f) => cols.has(f.column) || cols.has(f.name));
  if (!fields.length)
    return [`${op.id} takes no input: set on values the columns it changes, on the server.`];
  return fields.map(
    (f) => `${op.id} takes no input: set values.${f.column} (${f.name}) to what it changes to.`,
  );
}

/** The rule lines (`INV-n (source): statement`) of an operation's required rules. */
export const requiredLines = (op: { rules: string[]; requires?: string[] }) =>
  op.rules.filter((r) => (op.requires ?? []).some((id) => r.startsWith(`${id} (`)));
