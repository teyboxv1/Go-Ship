import {
  SecurityCaseSchema,
  type BackendContractContent,
  type SecurityEvidence,
  type SecurityManifest,
  type SecurityStack,
} from '@go-ship/schemas';
import { compileSecurityTap } from '../compile/pgtap-security';
import { categorized } from './categories';
import { securityPlan } from './plan';
import { runtimeTests } from './runtime-tests';

/*
 * C2-D: the security-test manifest shipped with every pack (goship/security-manifest.json). It
 * links each case (grant id and meaning hash, operation, entity, action, scope, fields) to the
 * generated tests of the pack's stack and what they must show. Its evidence starts at
 * `generated` or `unsupported`; only CI (scripts/security-evidence.ts) records what ran.
 */

export const SECURITY_MANIFEST_PATH = 'goship/security-manifest.json';

type C = BackendContractContent;

function evidenceOf(c: C, stack: SecurityStack): Map<string, SecurityEvidence> {
  const out = new Map<string, SecurityEvidence>();
  if (stack === 'supabase') {
    for (const k of compileSecurityTap(c).cases)
      out.set(
        k.id,
        k.status === 'generated'
          ? { stack, tests: [`[${k.id}]`], status: 'generated' }
          : { stack, tests: [], status: 'unsupported', reason: k.reason },
      );
    return out;
  }
  const prefix = stack === 'laravel' ? 'it ' : '';
  for (const k of securityPlan(c)) {
    const t = runtimeTests(c, k);
    out.set(
      k.id,
      typeof t === 'string'
        ? { stack, tests: [], status: 'unsupported', reason: t }
        : {
            stack,
            tests: t.map((name) => name.replace(/^(.* > )?/, (m) => `${m}${prefix}`)),
            status: 'generated',
          },
    );
  }
  return out;
}

export function securityManifest(
  c: C,
  stack: SecurityStack,
  revision: number,
  compiler: string,
): SecurityManifest {
  const evidence = evidenceOf(c, stack);
  return {
    kind: 'goship-security-manifest',
    version: 1,
    revision,
    compiler,
    // The planned case without its fixture details (caller, row kind, column, link).
    cases: securityPlan(c).map((k) => ({
      ...SecurityCaseSchema.parse(k),
      evidence: [categorized(evidence.get(k.id)!)],
    })),
  };
}

/** No count stands for a case: what a manifest's evidence proves, per status. */
export function evidenceCounts(m: SecurityManifest) {
  const counts: Record<SecurityEvidence['status'], number> = {
    generated: 0,
    'executed-passed': 0,
    'executed-failed': 0,
    'not-executed': 0,
    unsupported: 0,
  };
  for (const k of m.cases) for (const e of k.evidence) counts[e.status]++;
  return counts;
}
