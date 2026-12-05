import type { BackendContractContent, Operation, Policy } from '@go-ship/schemas';

/*
 * What each operation needs from the database, per caller (fix plan C0, task 5). Needs come from
 * operations only — never from a role's name or level: a role with no operation on a table gets
 * nothing on it. Public queries are also run by the signed-out caller (`ANON`).
 */

/** The signed-out caller of public queries (Postgres role `anon`). Not an app role. */
export const ANON = 'anon';

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'stateMachines'>;

export interface Need {
  op: Operation;
  role: string;
  entity: string;
  action: Policy['action'];
  /** A table the query's rows point at (a listing's category): granted if it resolves, never held. */
  optional: boolean;
}

/**
 * The row action of a command on its target, from its declared effect (C1): insert, update (a
 * status move is an update of the moved row) or delete. Never from the operation's name.
 */
export function writeAction(op: Operation): Exclude<Policy['action'], 'read'> {
  if (op.effect === 'create') return 'create';
  if (op.effect === 'delete') return 'delete';
  return 'update';
}

/** Tables a query's rows show besides its own: what they link to, and junction partners. */
export function shownBy(c: Pick<C, 'entities'>, name: string): string[] {
  const out = new Set<string>();
  const e = c.entities.find((x) => x.name === name);
  for (const f of e?.fields ?? []) if (f.type === 'ref' && f.ref) out.add(f.ref);
  for (const j of c.entities.filter((x) => x.kind === 'junction'))
    if (j.fields.some((f) => f.ref === name)) {
      out.add(j.name);
      for (const f of j.fields) if (f.ref) out.add(f.ref);
    }
  out.delete(name);
  return [...out];
}

/** Every (operation, caller, table, action) the operations ask for. Internal jobs need none. */
export function operationNeeds(c: C): Need[] {
  const out: Need[] = [];
  for (const op of c.operations) {
    if (op.exposure === 'internal') continue;
    const callers = [
      ...op.roles,
      ...(op.kind === 'query' && op.exposure === 'public' ? [ANON] : []),
    ];
    const add = (entity: string, action: Policy['action'], optional = false) => {
      for (const role of callers) out.push({ op, role, entity, action, optional });
    };
    if (op.kind === 'query') {
      for (const name of op.entities) add(name, 'read');
      const direct = new Set(op.entities);
      for (const name of op.entities)
        for (const shown of shownBy(c, name)) if (!direct.has(shown)) add(shown, 'read', true);
      continue;
    }
    add(op.target.entity, writeAction(op));
    for (const n of op.nested) add(n.entity, 'create');
    // A status move on another table (assignReviewer moves Manuscript.status): an update there.
    for (const m of c.stateMachines)
      if (m.entity !== op.target.entity && m.transitions.some((t) => t.operation === op.id))
        add(m.entity, 'update');
  }
  return out;
}

/** Tables a role adds rows to in some operation (its own rows: rule (a) of the containment). */
export function createdBy(needs: Need[], role: string): Set<string> {
  return new Set(
    needs
      .filter((n) => n.role === role && n.action === 'create' && !n.optional)
      .map((n) => n.entity),
  );
}
