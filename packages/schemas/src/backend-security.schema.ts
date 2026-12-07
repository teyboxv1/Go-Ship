import { z } from 'zod';

/*
 * C2-D generated security tests: the cases Go Ship derives from a contract's confirmed grants
 * (T-SEC-2) and its database functions (T-SEC-4), and the manifest that links each case to the
 * generated tests of every stack and to their evidence. A case is never "verified" by a count:
 * only its own tests, executed and passed, give it that status.
 */

export const SecurityStackSchema = z.enum(['supabase', 'typescript', 'laravel']);
export type SecurityStack = z.infer<typeof SecurityStackSchema>;

export const SecurityCaseKindSchema = z.enum([
  // T-SEC-2, per confirmed grant
  'allowed',
  'no-role',
  'signed-out',
  'other-owner',
  'other-tenant',
  'same-tenant-other-owner',
  'field-read',
  'field-write',
  'server-field',
  'invalid-link',
  'direct-table',
  'direct-rpc',
  'held',
  // T-SEC-4, per database function
  'fn-allowed',
  'fn-definer',
  'fn-anonymous',
  'fn-no-role',
  'fn-wrong-owner',
  'fn-wrong-tenant',
  'fn-forged-identity',
  'fn-unpermitted-field',
  'fn-precondition',
  'fn-invalid-link',
]);
export type SecurityCaseKind = z.infer<typeof SecurityCaseKindSchema>;

export const SecurityCaseSchema = z.object({
  /** Stable id: `<grant id or fn:name or op:id>/<kind>`. */
  id: z.string().min(1),
  kind: SecurityCaseKindSchema,
  grant: z.string().nullable(),
  /** The grant's confirmed meaning hash (`confirmation.semantics`), when confirmed. */
  meaning: z.string().nullable(),
  operation: z.string().nullable(),
  entity: z.string(),
  action: z.enum(['read', 'create', 'update', 'delete', 'execute']),
  /** `all`, `own`, `member` (grants) or the function's guard. */
  scope: z.string(),
  fields: z.union([z.literal('all'), z.array(z.string())]),
  /** What a correct backend does: allow the caller, or refuse. */
  expect: z.enum(['allow', 'deny']),
  /** The caller and row, in words (shown in reports). */
  probe: z.string(),
});
export type SecurityCase = z.infer<typeof SecurityCaseSchema>;

/** Generated: the test exists; then what CI saw. Unsupported: no test on that stack (reason). */
export const EvidenceStatusSchema = z.enum([
  'generated',
  'executed-passed',
  'executed-failed',
  'not-executed',
  'unsupported',
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const SecurityEvidenceSchema = z.object({
  stack: SecurityStackSchema,
  /** Test ids as the stack's runner reports them (pgTAP description tag, `describe > it`). */
  tests: z.array(z.string()),
  status: EvidenceStatusSchema,
  reason: z.string().optional(),
  /**
   * C2-E, unsupported only: not-applicable (the stack has no such path, e.g. direct table access
   * on an own server), untested (the behavior exists, no generated test decides it), or
   * unsupported-behavior (the behavior itself is not generated yet, e.g. a TODO business rule).
   */
  category: z.enum(['not-applicable', 'untested', 'unsupported-behavior']).optional(),
});
export type SecurityEvidence = z.infer<typeof SecurityEvidenceSchema>;

export const SecurityManifestSchema = z.object({
  kind: z.literal('goship-security-manifest'),
  version: z.literal(1),
  revision: z.number().int().min(1),
  compiler: z.string(),
  cases: z.array(SecurityCaseSchema.extend({ evidence: z.array(SecurityEvidenceSchema) })),
});
export type SecurityManifest = z.infer<typeof SecurityManifestSchema>;
