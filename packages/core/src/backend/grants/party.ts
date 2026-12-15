import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { ownerColumn } from '../resolve';

/*
 * V1: rows with two people on them (a booking: its tool's owner and its borrower). When the second
 * person adds the row, its owner is not the caller: the owner column is copied from the one linked
 * row that has the same kind of owner (the booking's tool → the tool's owner), read under the
 * caller's own read rules. No such single link: Go Ship cannot tell who owns the new row, so the
 * create permission stays a gap (held), never filled with the caller.
 */

type C = Pick<BackendContractContent, 'entities'>;

export interface OwnerFrom {
  /** The link column on the new row (`tool_id`). */
  column: string;
  /** The linked table (`Tool`) and its owner column (`owner_id`). */
  entity: string;
  ownerColumn: string;
}

/** Where a row added by another party than its owner takes its owner from, or null. */
export function ownerFrom(c: C, e: ContractEntity, party: string): OwnerFrom | null {
  const own = ownerColumn(e);
  const ownField = e.fields.find((f) => f.column === own);
  if (e.owner.via !== 'self' || ownField?.type !== 'ref' || !ownField.ref) return null;
  const found = e.fields.flatMap((f) => {
    if (f.type !== 'ref' || !f.ref || f.column === own || f.column === party) return [];
    const t = c.entities.find((x) => x.name === f.ref);
    const tOwn = t && t.owner.via === 'self' ? ownerColumn(t) : '';
    const tField = t?.fields.find((x) => x.column === tOwn);
    return t && tField?.type === 'ref' && tField.ref === ownField.ref
      ? [{ column: f.column, entity: t.name, ownerColumn: tOwn }]
      : [];
  });
  return found.length === 1 ? found[0]! : null;
}
