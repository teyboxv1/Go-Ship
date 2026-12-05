import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { hasArtifact } from '../rules/artifact';
import { c0Critical, databaseRule, locationOps } from '../rules/critical';
import { finding } from './finding';

/**
 * Unenforced critical database rules (C0 task 10): a C0-critical `constraint` / `rls` rule with no
 * compiled artifact is `invariant-unenforced`. When the location names operations, those
 * operations are held; when it names only a table, the whole contract is blocked, because every
 * write to that table would be unprotected. Runs in pass 4, on the re-derived policies.
 */
export function unenforcedRules(
  c: BackendContractContent,
  ruleHeld: Set<string> = new Set(),
): ValidationFinding[] {
  return c.invariants
    .filter((v) => databaseRule(v) && c0Critical(c, v) && !hasArtifact(c, v, ruleHeld))
    .flatMap((v) => {
      const why = `${v.id} (${v.source}) "${v.statement}" must be enforced by the database (${v.enforcement} on ${v.location || 'no location'}), but nothing Go Ship generates enforces it`;
      const ops = locationOps(c, v);
      return ops.length
        ? ops.map((o) =>
            finding(4, 'invariant-unenforced', 'failed', `${why}, so ${o.id} is held.`, o.id),
          )
        : [finding(4, 'invariant-unenforced', 'failed', `${why}. Fix the rule before building.`, v.id)];
    });
}
