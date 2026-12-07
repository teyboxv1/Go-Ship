import type {
  BackendContractContent,
  Grant,
  GrantAssessment,
  GrantFinding,
} from '@go-ship/schemas';
import { compileGaps } from './compile-grant';
import { grantConditionCheck } from './condition-check';
import { statusIn } from './context';
import { criticalBecause } from './critical';
import { fieldEnforcement } from './enforce-fields';
import { membershipRoleGap, pathProblems } from './paths';

/*
 * Each grant on its own (C2 checkpoint B): `grant-path`, `grant-condition` and
 * `field-enforceable` findings, and the separate axes of its assessment. Enforceable means C2-C
 * can enforce it as written: every part resolves, every condition is typed and compiled, its
 * fields can be enforced on this stack. Status is what people decided. One never implies the other.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'roles' | 'stateMachines' | 'operations' | 'target'
>;

const finding = (
  check: GrantFinding['check'],
  g: Grant,
  status: GrantFinding['status'],
  lines: string[],
): GrantFinding => ({
  check,
  status,
  message: `${g.id}: ${lines.join(' ')}`,
  subject: g.id,
  grants: [g.id],
});

export function assessGrant(
  c: C,
  grants: Grant[],
  g: Grant,
): { assessment: GrantAssessment; findings: GrantFinding[] } {
  const paths = pathProblems(c, g);
  const membership = membershipRoleGap(g);
  const conditions = grantConditionCheck(c, g);
  // A confirmed grant compiles next to the other confirmed ones only: proposals give no access
  // (activation checks the compiled result again, with the C0 policies it keeps).
  const status = statusIn(c, g);
  const peers =
    status === 'confirmed' ? grants.filter((x) => statusIn(c, x) === 'confirmed') : grants;
  const fields = fieldEnforcement(c, peers, g);
  const findings: GrantFinding[] = [];
  if (paths.length || membership.length)
    findings.push(finding('grant-path', g, 'failed', [...paths, ...membership]));
  if (conditions.problems.length || conditions.gaps.length)
    findings.push(
      finding('grant-condition', g, 'failed', [...conditions.problems, ...conditions.gaps]),
    );
  if (fields.problems.length)
    findings.push(finding('field-enforceable', g, 'failed', fields.problems));
  const gaps = [
    ...g.unresolvedReasons,
    ...paths,
    ...membership,
    ...conditions.problems,
    ...conditions.gaps,
    ...fields.problems,
    ...fields.gaps,
    ...compileGaps(c, g),
  ];
  const critical = criticalBecause(c, g);
  return {
    assessment: {
      id: g.id,
      status,
      enforceable: g.scope.kind !== 'none' && !gaps.length,
      gaps: [...new Set(gaps)],
      critical: critical.length > 0,
      criticalBecause: critical,
    },
    findings,
  };
}
