/*
 * C3-D1: allowed probes of typed fixtures that fail on Supabase. These are defects of the shipped
 * Supabase policies, recorded here and not fixed in D1 (a fix changes shipped policies; it needs
 * its own review). Each one fails closed: the caller the rule names is refused, and nobody else
 * gains access. The ledger is exact both ways: any other failure still fails CI, and a gap that
 * starts passing must be taken out of this list. Audit: docs/audits/2026-12-c3d1-checkpoint.md §5;
 * remediation plan and retirements: docs/audits/2026-12-c3-policy-remediation-plan.md (R-C retired
 * workshop P-Task.update.Member.own/direct-rpc, a test-oracle defect, not a policy gap).
 */

export interface KnownGaps {
  reason: string;
  /** Security-suite case ids (`[P-…]`). */
  cases: string[];
  /** Assertions of the pack's own pgTAP suite (test.sql) that fail for the same reason. */
  tests?: string[];
  /**
   * R-D: former gaps Supabase can no longer run at all, because the direct write they probed is
   * no longer granted (no non-held operation writes that table directly). They are not verified
   * and not fixed: each must stay generated as `unsupported` with exactly this reason until a
   * real path (a released operation) makes it executable again.
   */
  notExecuted?: { id: string; reason: string }[];
}

export const KNOWN_SECURITY_GAPS: Record<string, KnownGaps> = {
  'facility-typed': {
    reason:
      'grantAccess and recordInspection write the table directly; site_accesses and inspections have an update policy but no select policy, and Postgres applies select policies to UPDATE … WHERE, so the update matches no row (TypeScript and Laravel allow it)',
    cases: [
      'P-SiteAccess.update.SiteManager.tenant/allowed',
      'P-Inspection.update.Technician.tenant/allowed',
    ],
  },
  'workshop-typed': {
    reason:
      'the owner-chain policies of tasks, reviews, invoices and invoice lines read public.projects, which has no policy for the caller (deny-all under row-level security), so the owner is never found',
    cases: [
      'P-Task.read.Member.own/allowed',
      'P-Task.create.Member.own/allowed',
      'P-Task.delete.Member.own/allowed',
      'P-Review.read.Member.own/allowed',
      'P-Invoice.read.Member.own/allowed',
      'P-InvoiceLine.read.Member.own/allowed',
    ],
    notExecuted: [
      {
        // submitReview, the only operation that creates a Review, is held (effect-unsupported).
        id: 'P-Review.create.Member.own/allowed',
        reason: 'a new row needs task_id, verdict, which this caller may not set',
      },
    ],
    tests: [
      'the owner sees their own tasks',
      'the owner sees their own reviews',
      'the owner sees their own invoices',
      'the owner sees their own invoice_lines',
    ],
  },
};

/** The failed case ids a run should not have failed, and the known gaps it did not fail. */
export function againstKnownGaps(sample: string, failed: string[]) {
  const known = KNOWN_SECURITY_GAPS[sample]?.cases ?? [];
  return {
    unexpected: failed.filter((id) => !known.includes(id)),
    missing: known.filter((id) => !failed.includes(id)),
  };
}
