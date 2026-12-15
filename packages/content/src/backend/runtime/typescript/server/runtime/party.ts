import { sql } from 'drizzle-orm';
import { ident, rows, type Db, type Row } from './db';
import { HttpError } from './errors';
import { applies, scope } from './policy';
import type { RuntimeContract, Viewer } from './types';

/*
 * V1: rows with two people on them (a booking: the tool's owner and its borrower). When every
 * rule that lets the viewer add the row names another person than the owner (`party`), the viewer
 * is that person, and the owner is copied from the linked row Go Ship named (`ownerFrom`), read
 * under the viewer's own read rules. Otherwise the viewer is the owner, as before.
 */

/** The column the viewer fills as the row's second person, or null when they add it as owner. */
export function partyOf(c: RuntimeContract, entity: string, viewer: Viewer): string | null {
  const mine = c.policies.filter(
    (p) => p.entity === entity && p.action === 'create' && applies(c, p, viewer),
  );
  const party = mine[0]?.party;
  return party && mine.every((p) => p.party === party) ? party : null;
}

/** Fills the second person (the viewer) and the owner from the linked row. */
export async function fillParty(
  c: RuntimeContract,
  tx: Db,
  entity: string,
  viewer: Viewer,
  party: string,
  values: Row,
) {
  const e = c.entities[entity]!;
  values[party] = viewer.id;
  const from = e.ownerFrom;
  if (!from || !e.ownerColumn)
    throw new HttpError(403, 'not_allowed', 'Go Ship cannot tell who owns this new row.');
  const target = c.entities[from.entity];
  const readable = scope(c, from.entity, 'read', viewer);
  const found =
    target && readable && values[from.column] != null
      ? await rows(
          tx,
          sql`select ${ident(from.ownerColumn)} as v from ${ident(target.table)} where id = ${values[from.column]}::uuid and (${readable})`,
        )
      : [];
  if (!found[0]) throw new HttpError(404, 'not_found', `No ${from.entity} you may see.`);
  values[e.ownerColumn] = found[0].v;
}
