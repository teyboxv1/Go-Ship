import type {
  BackendContractContent,
  OperationVerification,
  SecurityManifest,
  SecurityStack,
} from '@go-ship/schemas';
import { grantReport } from '../grants/report';
import { securityManifest } from '../security/manifest';
import { operationStates } from './view';

/*
 * C2-E: what is known about each operation's security, as separate facts — permissions
 * confirmed, enforceable on this stack, security tests generated (and why some are not), the
 * last test run the user pasted into Build Check, and the deployed database, which Go Ship never
 * inspects. There is no single "verified" status: an operation with an untested or unsupported
 * case shows it.
 */

type C = BackendContractContent;
type Executed = OperationVerification['executed'];

const STACKS: SecurityStack[] = ['supabase', 'typescript', 'laravel'];

function testsOf(m: SecurityManifest | null, op: string): OperationVerification['tests'] {
  const t = { generated: 0, notApplicable: 0, untested: 0, unsupportedBehavior: 0 };
  for (const k of m?.cases.filter((x) => x.operation === op) ?? [])
    for (const e of k.evidence) {
      if (e.status !== 'unsupported') t.generated++;
      else if (e.category === 'not-applicable') t.notApplicable++;
      else if (e.category === 'unsupported-behavior') t.unsupportedBehavior++;
      else t.untested++;
    }
  return t;
}

export function operationVerification(c: C, executed: Executed): OperationVerification[] {
  const stack = STACKS.find((s) => s === c.target) ?? null;
  const manifest = stack ? securityManifest(c, stack, 0, 'view') : null;
  const report = grantReport(c);
  const states = operationStates(c);
  return c.operations.map((o) => {
    const access = states.get(o.id)!.state;
    const needs =
      report.operations
        .find((x) => x.operation === o.id)
        ?.requirements.filter((r) => !r.optional) ?? [];
    const confirmed = needs.length > 0 && needs.every((r) => r.coverage.startsWith('confirmed'));
    return {
      operation: o.id,
      access,
      confirmed,
      enforceable:
        access === 'held'
          ? false
          : access === 'granted'
            ? needs.every((r) => r.coverage === 'confirmed-enforceable')
            : true,
      tests: testsOf(manifest, o.id),
      executed,
      deployed: 'not-verified',
    };
  });
}
