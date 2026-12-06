import type {
  BackendContractContent,
  GrantFinding,
  GrantReport,
  GrantStatus,
} from '@go-ship/schemas';
import { assessGrant } from './assess';
import { covers, type GrantAxes } from './coverage';
import { previewOperations } from './operation-preview';
import { operationRequirements } from './requirements';
import { duplicateFindings, overlapFindings, widenFindings } from './widen';

/*
 * The grant validation report (C2 checkpoint B): `op-grant`, `grant-path`, `grant-widen`,
 * `field-enforceable`, `grant-condition`, overlaps and duplicates, each grant's separate axes and
 * a preview of the operations grants would hold. Pure and computed on demand: it is not stored
 * and changes nothing Go Ship generates; C0/C1 policies and holds decide until C2-C.
 */

export function grantReport(c: BackendContractContent): GrantReport {
  const findings: GrantFinding[] = [];
  const assessments = c.grants.map((g) => {
    const r = assessGrant(c, c.grants, g);
    findings.push(...r.findings);
    return r.assessment;
  });
  const axes = new Map<string, GrantAxes>(assessments.map((a) => [a.id, a]));
  const status = new Map<string, GrantStatus>(assessments.map((a) => [a.id, a.status]));
  const critical = new Map(assessments.map((a) => [a.id, a.criticalBecause]));
  findings.push(...widenFindings(c.grants, status, critical));
  const needed = c.operations.flatMap((op) => operationRequirements(c, op));
  // A row a role adds is a row it reads back (the insert returns it): that read is used.
  const readBack = (g: (typeof c.grants)[number]) =>
    g.action === 'read' &&
    c.grants.some(
      (x) =>
        x.action === 'create' &&
        x.entity === g.entity &&
        JSON.stringify([x.principal, x.scope]) === JSON.stringify([g.principal, g.scope]),
    );
  for (const g of c.grants)
    if (g.scope.kind !== 'none' && !readBack(g) && !needed.some((r) => covers(c, g, r)))
      findings.push({
        check: 'grant-widen',
        status: 'judgment',
        message: `${g.id} gives access that no operation uses (${g.action} ${g.entity}); without an operation it only widens access.`,
        subject: g.id,
        grants: [g.id],
      });
  findings.push(...overlapFindings(c, c.grants, critical), ...duplicateFindings(c, c.grants));
  const preview = previewOperations(c, c.grants, axes);
  findings.push(...preview.findings);
  return { findings, grants: assessments, operations: preview.operations };
}
