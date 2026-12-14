import type { BackendContractContent } from '@go-ship/schemas';
import { CONTRACT_COMPILER_VERSION } from './contract';
import { validateContract } from './validate';
import { compilerSecurityNotes } from './upgrade-notes';
import { releaseNotes } from './release-notes';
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
  /** C2-C: the project's stored revisions before `stored` (grant-activation history). */
  earlier: BackendContractContent[] = [],
): { content: BackendContractContent; securityUpdate: SecurityUpdate | null } {
  const next =
    recompiled ??
    validateContract(
      { ...stored, compilerVersion: CONTRACT_COMPILER_VERSION, validation: [] },
      stored,
      earlier,
    );
  const upgraded = finding(
    11,
    'upgraded',
    'ok',
    `Upgraded from revision ${revision} (compiler ${stored.compilerVersion}) to compiler ${CONTRACT_COMPILER_VERSION} without an AI call${recompiled ? ', from its stored draft' : ''}.`,
    `${revision}`,
  );
  const changes = [
    ...securityChanges(stored, next),
    ...compilerSecurityNotes(stored.compilerVersion, next),
    ...releaseNotes(stored.compilerVersion, next),
  ];
  // Narrowed policies are already pass-11 findings; newly held operations and the compiler's own
  // new protections (C2-D) are added so the stored revision alone carries its security update.
  const held = changes
    .filter((x) => !next.validation.some((f) => f.message === `Security change: ${x}`))
    .map((x) => finding(11, 'security-change', 'judgment', `Security change: ${x}`));
  const content = {
    ...next,
    validation: [...next.validation, ...held, upgraded],
  };
  return {
    content,
    securityUpdate: changes.length ? { fromRevision: revision, changes } : null,
  };
}

/** The security-update flag of an upgraded revision, from its own findings; null otherwise. */
export function securityUpdateOf(c: BackendContractContent): SecurityUpdate | null {
  const f = c.validation.find((x) => x.code === 'upgraded');
  const changes = c.validation
    .filter((x) => x.code === 'security-change')
    .map((x) => x.message.replace(/^Security change: /, ''));
  return f && changes.length ? { fromRevision: Number(f.subject), changes } : null;
}
