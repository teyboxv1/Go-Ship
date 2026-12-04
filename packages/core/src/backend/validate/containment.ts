import type { ValidationFinding } from '@go-ship/schemas';
import { catalog } from '../access/scope';
import { containAccess } from '../policies';
import { finding, okIfEmpty, type Pass } from './finding';
import { unenforcedRules } from './invariants';

/**
 * Pass 4 (containment, C0 task 5) — policies are derived again from the operations as they stand
 * after the fixing passes, so the stored policies always match the operations. Every operation
 * with a need Go Ship cannot scope is held (`unresolved-permission`, subject = the operation);
 * `unscoped-all` guards against any `all` scope on private rows (should never fire).
 */
export const containment: Pass = (c) => {
  const { policies, holds } = containAccess(c);
  const out: ValidationFinding[] = [];
  for (const [op, lines] of holds)
    out.push(finding(4, 'unresolved-permission', 'failed', lines.join(' '), op));
  for (const p of policies.filter((x) => x.condition === 'all')) {
    const e = c.entities.find((x) => x.name === p.entity);
    if (p.action !== 'read' || !e || !catalog(e))
      out.push(
        finding(
          4,
          'unscoped-all',
          'failed',
          `${p.role} may ${p.action} every ${p.entity} row, which holds private or owned data.`,
          p.entity,
        ),
      );
  }
  const contract = { ...c, policies };
  out.push(...unenforcedRules(contract));
  return {
    contract,
    findings: okIfEmpty(
      4,
      'containment',
      'Every operation is scoped by its tables: own rows, tenant rows or the public catalog.',
      out,
    ),
  };
};
