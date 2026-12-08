import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { linkedRows } from '../compile/linked-rows';
import { rowGuard } from '../compile/rpc-guards';
import { finding } from './finding';
import { heldOperations } from './holds';

/*
 * C2-D linked-row authorization: an operation that sets a reference its write policies do not
 * check is enforced against the caller's read rules (the referenced row must be one they may
 * see). When no read rule reaches the referenced table for the operation's callers, that cannot
 * be enforced: the operation is held instead of letting it point at any row.
 */

type C = BackendContractContent;

const readable = (c: C, op: C['operations'][number], target: string) => {
  const t = c.entities.find((x) => x.name === target)!;
  const signedIn = rowGuard(c, t, op.roles, 'read');
  const guest =
    op.exposure === 'public' ? rowGuard(c, t, ['anon'], 'read', 'p', c.policies, false) : 'false';
  return signedIn !== 'false' || guest !== 'false';
};

/** One failed (operation-scoped) finding per operation that references rows its callers cannot read. */
export function linkHolds(c: C): ValidationFinding[] {
  const held = heldOperations(c);
  return c.operations.flatMap((op) => {
    if (held.has(op.id)) return [];
    const l = linkedRows(c, op).find((x) => !readable(c, op, x.target));
    if (!l) return [];
    return [
      finding(
        4,
        'linked-row-unreadable',
        'failed',
        `${op.id} sets ${l.entity}.${l.column} to a ${l.target} that its callers (${op.roles.join(', ')}) may not read, so nothing stops it pointing at another user's or tenant's ${l.target}, or one not published. It stays held until a read rule lets them see the ${l.target} rows they may use.`,
        op.id,
      ),
    ];
  });
}
