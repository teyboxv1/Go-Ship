import type { ValidationFinding } from '@go-ship/schemas';
import { catalog } from '../access/scope';
import { containAccess } from '../policies';
import { finding, okIfEmpty, type Contract, type Pass } from './finding';
import { visibilityRules } from '../rules/visibility';
import { unenforcedRules } from './invariants';

/**
 * Tables every caller may read (a public query shows them): each one is spelled out with its
 * columns, because Go Ship never decides from a column's name that its data is private.
 */
function publicReads(c: Contract): ValidationFinding[] {
  const tables = [
    ...new Set(
      c.policies.filter((p) => p.action === 'read' && p.condition === 'all').map((p) => p.entity),
    ),
  ];
  return tables.flatMap((name) => {
    const e = c.entities.find((x) => x.name === name);
    if (!e) return [];
    const where = c.policies.find((p) => p.entity === name && p.condition === 'all')?.where ?? [];
    const rows = where.length
      ? `${name} rows where ${where.map((w) => `${w.column} = ${w.value}`).join(' and ')}`
      : `every ${name} row`;
    const cols = e.fields.filter((f) => !f.staffOnly).map((f) => f.column);
    return [
      finding(
        4,
        'public-read',
        'judgment',
        `Anyone, signed in or not, can read ${rows} with these fields: ${cols.join(', ')}. A public screen shows this table. If any of these fields is private, make that screen signed-in only.`,
        name,
      ),
    ];
  });
}

/**
 * Pass 4 (containment, C0 task 5) — policies are derived again from the operations as they stand
 * after the fixing passes, so the stored policies always match the operations. Every operation
 * with a need Go Ship cannot scope is held (`unresolved-permission`, subject = the operation);
 * `unscoped-all` guards against any `all` scope on private rows (should never fire).
 */
export const containment: Pass = (c) => {
  const visibility = visibilityRules(c);
  const first = containAccess(c, { visibility });
  const out: ValidationFinding[] = [];
  for (const [op, lines] of first.holds)
    out.push(finding(4, 'unresolved-permission', 'failed', lines.join(' '), op));
  const found = unenforcedRules({ ...c, policies: first.policies }, first.ruleHeld);
  // C3-D2: rules a shipped C3-B artifact enforces are evidence (ok), never a failure or a hold.
  const rules = found.filter((f) => f.status === 'failed');
  const compiled = found.filter((f) => f.status !== 'failed');
  // Held operations add no policy: access is derived again without them (their sentences stay).
  const held = new Set([
    ...first.holds.keys(),
    ...rules.filter((f) => c.operations.some((o) => o.id === f.subject)).map((f) => f.subject),
  ]);
  const { policies } = held.size ? containAccess(c, { visibility, exclude: held }) : first;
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
  out.push(...rules, ...publicReads(contract));
  return {
    contract,
    findings: [
      ...okIfEmpty(
        4,
        'containment',
        'Every operation is scoped by its tables: own rows, tenant rows or the public catalog.',
        out,
      ),
      ...compiled,
    ],
  };
};
