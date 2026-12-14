import type { BackendContractContent } from '@go-ship/schemas';
import { invariantPlan } from './compile/invariants/plan';
import { dependedRules, filledOperations } from './rules/c3d3-evidence';
import { shippedOutput } from './rules/c3b-evidence';
import { withoutHeld } from './validate/holds';

/*
 * C3-D3 (plan §2.5): an operation that failed closed under an earlier compiler (a required column
 * nothing filled) runs once its derived trigger ships. That is a release, so the upgraded revision
 * names it in its security update, with each rule and the trigger that enforces it, and says that
 * a database with counted rows stops the migration until it is reconciled. Go Ship never applies
 * the revision.
 */

type C = BackendContractContent;

/** Compiler versions whose packs already ship such triggers (C3-D3 and later). */
const C3D3_OR_LATER = /^c(?:3\.(?:d[3-9]|[e-z])\w*|[4-9]\.\w+)$/;

/** Plain lines for the security update of a contract recompiled from `fromCompiler`. */
export function releaseNotes(fromCompiler: string, next: C): string[] {
  if (C3D3_OR_LATER.test(fromCompiler) || next.target === 'none' || next.target === 'builtin')
    return [];
  const shipped = withoutHeld(next);
  if (!invariantPlan(shipped).artifacts.some((a) => a.kind === 'derived')) return [];
  const out = shippedOutput(shipped);
  return filledOperations(shipped, out).map((op) => {
    const rules = dependedRules(shipped, op, out).map((v) => {
      const a = out.plan.artifacts.find((x) => x.ids.includes(v.id));
      return `${v.id} "${v.statement}" by the ${a?.kind} trigger ${a?.name}`;
    });
    const capacity = out.plan.artifacts.some(
      (a) => a.kind === 'capacity' && a.operations.includes(op.id),
    );
    return `${op.id} now runs (C3-D3 release): it was refused before, because a required column nothing filled. The database now enforces ${rules.join('; ')}.${capacity ? ' On a database that already has counted rows, the migration stops until one goship/reconcile script is run (goship/reconcile/README.md).' : ''}`;
  });
}
