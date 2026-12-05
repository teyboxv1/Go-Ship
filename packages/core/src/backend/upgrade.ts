import type { BackendContractContent } from '@go-ship/schemas';
import { CONTRACT_COMPILER_VERSION } from './contract';
import { structureDelta } from './structure-delta';
import { validateContract } from './validate';
import { finding } from './validate/finding';
import { securityChanges } from './validate/security-changes';

/*
 * Upgrade without AI (C0 task 8): when only the compiler changed, the stored contract is
 * re-validated by the current compiler — containment re-derives its policies, the resolver checks
 * every name — and becomes a new revision. The AI draft is not asked again.
 */

export interface SecurityUpdate {
  fromRevision: number;
  changes: string[];
}

export function upgradeContract(
  stored: BackendContractContent,
  revision: number,
  /** C1: the contract recompiled from the stored AI draft (validated against `stored`). */
  recompiled?: BackendContractContent,
): { content: BackendContractContent; securityUpdate: SecurityUpdate | null } {
  const next =
    recompiled ??
    validateContract(
      { ...stored, compilerVersion: CONTRACT_COMPILER_VERSION, validation: [] },
      stored,
    );
  const upgraded = finding(
    11,
    'upgraded',
    'ok',
    `Upgraded from revision ${revision} (compiler ${stored.compilerVersion}) to compiler ${CONTRACT_COMPILER_VERSION} without an AI call${recompiled ? ', from its stored draft' : ''}.`,
    `${revision}`,
  );
  const changes = securityChanges(stored, next);
  // Narrowed policies are already pass-11 findings; newly held operations are added so the
  // stored revision alone carries its whole security update.
  const held = changes
    .filter((x) => !next.validation.some((f) => f.message === `Security change: ${x}`))
    .map((x) => finding(11, 'security-change', 'judgment', `Security change: ${x}`));
  const content = {
    ...next,
    validation: [...next.validation, ...held, ...structureHold(stored, next, revision), upgraded],
  };
  return {
    content,
    securityUpdate: changes.length ? { fromRevision: revision, changes } : null,
  };
}

/** Shown in a held upgrade (and its test): the structure changes a deployed database would need. */
export const UPGRADE_STRUCTURE_HOLD = 'upgrade-structure-held';

/**
 * C1 checkpoint B guard: a compiler upgrade must not change the database structure of a revision
 * the user may have deployed until checkpoint C generates the migration from it. If it would, the
 * whole upgrade is held (a failed finding blocks the pack) instead of shipping a full migration
 * that silently disagrees with the deployed database.
 */
function structureHold(
  stored: BackendContractContent,
  next: BackendContractContent,
  revision: number,
) {
  if (stored.compilerVersion === next.compilerVersion) return [];
  const delta = structureDelta(stored, next);
  if (!delta.length) return [];
  return [
    finding(
      11,
      UPGRADE_STRUCTURE_HOLD,
      'failed',
      `Held: upgrading revision ${revision} to compiler ${next.compilerVersion} would change the database structure (${delta.slice(0, 5).join('; ')}${delta.length > 5 ? `; +${delta.length - 5} more` : ''}). Go Ship does not yet generate the migration from a deployed revision, so this upgrade is not generated.`,
      `${revision}`,
    ),
  ];
}

/** The security-update flag of an upgraded revision, from its own findings; null otherwise. */
export function securityUpdateOf(c: BackendContractContent): SecurityUpdate | null {
  const f = c.validation.find((x) => x.code === 'upgraded');
  const changes = c.validation
    .filter((x) => x.code === 'security-change')
    .map((x) => x.message.replace(/^Security change: /, ''));
  return f && changes.length ? { fromRevision: Number(f.subject), changes } : null;
}
