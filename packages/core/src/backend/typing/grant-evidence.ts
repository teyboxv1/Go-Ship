import type { BackendContractContent, Grant, Operation } from '@go-ship/schemas';
import { SIGNED_IN } from '../access/roles';
import { effectiveStatus, grantId } from '../grants/semantics';

/*
 * C3-D2 (plan §2.3, §9.3): what links an authorization rule to confirmed C2 grants. A grant
 * counts only when all of these are true (a table name, a sentence or a policy that merely
 * exists never counts):
 *   - its meaning: confirmed by a person for exactly this meaning (the confirmation's hash equals
 *     the grant's semantics, so a grant whose meaning changed falls back to `proposed`), not
 *     denied, with nothing unresolved, and its id is the hash of that meaning;
 *   - enforced: activation compiled it on this stack (a policy names the grant);
 *   - its operation and role: every operation the rule governs (the operations that `action` the
 *     table) is decided by confirmed grants (`grant-enforced`), and each of its roles is covered by
 *     a linked grant's policy. A grant for another role or operation leaves the rule unresolved.
 * Revoking or changing a grant therefore puts the rule back to unresolved on the next validation.
 */

export type GrantEvidenceContract = Pick<
  BackendContractContent,
  'operations' | 'grants' | 'policies' | 'validation'
>;

/** Confirmed for exactly its current meaning, and its id is that meaning's hash. */
export const confirmedMeaning = (g: Grant) =>
  effectiveStatus(g) === 'confirmed' && g.confirmation?.choice !== 'denied' && g.id === grantId(g);

/**
 * The operations a rule on `table` + `action` governs: queries that read the table, and commands
 * whose own write (their target) is on it. A command that only links to the table (a booking that
 * names a tool) does not create or update it; a secondary write stays held elsewhere.
 */
export const governed = (c: GrantEvidenceContract, table: string, action: string): Operation[] =>
  c.operations.filter((o) =>
    action === 'read'
      ? o.kind === 'query' && o.entities.includes(table)
      : o.kind === 'command' &&
        o.target.entity === table &&
        (o.effect === action || (action === 'update' && o.effect === 'transition')),
  );

const decided = (c: GrantEvidenceContract, op: string) =>
  c.validation.some((f) => f.code === 'grant-enforced' && f.status === 'ok' && f.subject === op);

/** Why these grants do not enforce the rule on `table` + `action`, or null when they do. */
export function grantGap(
  c: GrantEvidenceContract,
  table: string,
  action: string,
  linked: Grant[],
): string | null {
  const ids = new Set(linked.map((g) => g.id));
  const policies = c.policies.filter(
    (p) => p.grant && ids.has(p.grant) && p.entity === table && p.action === action,
  );
  if (!policies.length) return `no linked permission on ${table} (${action}) is enforced yet`;
  const ops = governed(c, table, action);
  if (!ops.length) return `no operation ${action}s ${table} through a permission`;
  for (const o of ops) {
    if (!decided(c, o.id)) return `${o.id} is not decided by confirmed permissions`;
    const open = o.roles.filter((r) => !policies.some((p) => p.role === r || p.role === SIGNED_IN));
    if (open.length) return `${o.id} runs as ${open.join(', ')}, which no linked permission covers`;
  }
  return null;
}
