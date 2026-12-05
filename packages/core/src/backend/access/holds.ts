import type { ContractEntity, Invariant } from '@go-ship/schemas';
import type { Need } from './needs';
import { ANON } from './needs';
import type { Unresolved } from './scope';

/* Plain sentences for held operations, built from contract data only (C0 task 5). */

const VERB = { read: 'see', create: 'add', update: 'change', delete: 'remove' } as const;

const who = (n: Need) => (n.role === ANON ? 'Signed-out visitors' : `Every ${n.role}`);

function why(n: Need, e: ContractEntity | undefined, reason: Unresolved): string {
  const rows = `${e?.name ?? n.entity} rows`;
  switch (reason) {
    case 'others-rows':
      return `needs to ${VERB[n.action]} ${rows} that belong to other users. Go Ship cannot tell whether ${who(n).toLowerCase()} may ${VERB[n.action]} every user's ${rows}`;
    case 'guest-owned':
      return `shows ${rows} to signed-out visitors, but those rows belong to users. Go Ship cannot tell which of them a visitor may see`;
    case 'shared-write':
      return `needs to ${VERB[n.action]} ${rows} that every user sees. Go Ship cannot tell whether ${who(n).toLowerCase()} may ${VERB[n.action]} them`;
    case 'personal':
      return `needs to see ${rows}, which hold personal data and have no owner. Go Ship cannot tell whether ${who(n).toLowerCase()} may see all of them`;
    case 'shared-read':
      return `needs to see every ${e?.name ?? n.entity} row, but no public screen shows them. Go Ship cannot tell whether ${who(n).toLowerCase()} may see all of them and all their fields, because a field's name never proves it is public`;
    case 'path':
      return `needs to ${VERB[n.action]} ${rows}, which reach their tenant through more than one link. Go Ship cannot tell which link decides access`;
    case 'table-kind':
      return `needs to ${VERB[n.action]} ${rows}, which only the server writes and reads`;
    case 'no-table':
      return `names ${n.entity}, which is not a table of this app`;
  }
}

/** One sentence per held need: "*Barber › confirmAppointment* needs to change …, so this action is held." */
export function holdSentence(n: Need, e: ContractEntity | undefined, reason: Unresolved): string {
  const caller = n.role === ANON ? 'Signed-out visitor' : n.role;
  return `*${caller} › ${n.op.id}* ${why(n, e, reason)}, so this action is held. It will be offered as a permission question (Phase C2).`;
}

/** A query that would show every row of a table whose `rls` rule limits who sees them. */
export function visibilityHoldSentence(
  n: Need,
  e: ContractEntity | undefined,
  v: Invariant,
): string {
  const caller = n.role === ANON ? 'Signed-out visitor' : n.role;
  return `*${caller} › ${n.op.id}* would show every ${e?.name ?? n.entity} row, but ${v.id} (${v.source}) "${v.statement}" limits who sees them and no fixed filter of this query is tied to that rule, so this action is held. Name the rule's column (for example ${e?.name ?? n.entity}(status)) and filter the query on it, or confirm the rule later (Phase C2).`;
}
