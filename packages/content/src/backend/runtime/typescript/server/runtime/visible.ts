import type { Row } from './db';
import type { Operation, RuntimeContract, Viewer } from './types';

/*
 * What a response may show: staff-only columns (cost price, margin) never leave the server
 * through an app operation. A role's name never reveals them; field grants (Go Ship C2) will.
 */

const hide = (c: RuntimeContract, entity: string, row: Row): Row => {
  const e = c.entities[entity];
  if (!e) return row;
  const out: Row = { ...row };
  for (const col of e.columns) if (col.staffOnly) delete out[col.column];
  return out;
};

/**
 * Removes staff-only columns from an operation's answer, for every viewer: list items, a
 * created or changed row, and the lines written with it (`items`).
 */
export function visible(c: RuntimeContract, op: Operation, _viewer: Viewer, body: unknown): unknown {
  const one = (row: Row) => {
    const out = hide(c, op.entity, row);
    for (const n of op.nested)
      if (Array.isArray(out[n.key]))
        out[n.key] = (out[n.key] as Row[]).map((r) => hide(c, n.entity, r));
    return out;
  };
  if (body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items)) {
    const b = body as { items: Row[]; nextCursor: string | null };
    return { ...b, items: b.items.map(one) };
  }
  return body && typeof body === 'object' ? one(body as Row) : body;
}
