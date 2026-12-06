import { z } from 'zod';
import { FieldRefSchema } from './backend-contract-v2.schema';
import { GrantActionSchema, GrantStatusSchema, PrincipalSchema } from './backend-grant.schema';

/*
 * The grant validation report (fix plan C2, checkpoint B). It is computed from a contract and is
 * not stored. Until C2-C enforces grants it changes nothing Go Ship generates: the C0/C1 policies
 * and holds stay authoritative, and this report previews what grants would allow or hold.
 */

export const GrantCheckSchema = z.enum([
  'op-grant',
  'grant-path',
  'grant-widen',
  'field-enforceable',
  'grant-condition',
  'grant-overlap',
  'grant-carry',
]);
export type GrantCheck = z.infer<typeof GrantCheckSchema>;

/** ok = nothing to do · judgment = a person decides · failed = cannot be enforced or satisfied. */
export const GrantFindingSchema = z.object({
  check: GrantCheckSchema,
  status: z.enum(['ok', 'judgment', 'failed']),
  message: z.string(),
  /** The grant id (`G-…`) or the operation id the finding is about. */
  subject: z.string(),
  /** Every grant involved (an overlap names several). */
  grants: z.array(z.string()).default([]),
});
export type GrantFinding = z.infer<typeof GrantFindingSchema>;

/**
 * The separate axes of one grant. `status` is what people decided (proposed, confirmed,
 * unresolved). `enforceable` is whether C2-C can enforce it as written on this contract's stack.
 * A confirmed grant is not proof of enforcement, and an enforceable one is not confirmed.
 */
export const GrantAssessmentSchema = z.object({
  id: z.string(),
  status: GrantStatusSchema,
  enforceable: z.boolean(),
  /** Why it cannot be enforced yet (plain sentences). */
  gaps: z.array(z.string()),
  critical: z.boolean(),
  criticalBecause: z.array(z.string()),
});
export type GrantAssessment = z.infer<typeof GrantAssessmentSchema>;

/** One thing an operation needs: a caller doing an action on a table, with the fields it writes. */
export const RequirementSchema = z.object({
  caller: PrincipalSchema,
  entity: z.string(),
  action: GrantActionSchema,
  /** Fields the caller writes, including a status the operation moves. Empty for reads. */
  fields: z.array(FieldRefSchema),
  /**
   * primary = the operation's own table; nested = rows written with it; secondary = a status it
   * moves on another table; read = a table the query reads; shown = a linked table it displays.
   */
  kind: z.enum(['primary', 'nested', 'secondary', 'read', 'shown']),
  /** A shown table: left out of the result when not granted, never a reason to hold. */
  optional: z.boolean(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const CoverageSchema = z.enum([
  'confirmed-enforceable',
  'confirmed-unenforceable',
  'proposed',
  'unresolved',
  'missing',
]);
export type Coverage = z.infer<typeof CoverageSchema>;

export const RequirementCoverageSchema = RequirementSchema.extend({
  /** Grants that cover it on their own, best first. */
  covering: z.array(z.string()),
  coverage: CoverageSchema,
});
export type RequirementCoverage = z.infer<typeof RequirementCoverageSchema>;

export const OperationPreviewSchema = z.object({
  operation: z.string(),
  /** Held by the C0/C1 checks today (authoritative until C2-C). */
  heldToday: z.boolean(),
  /** What grants would decide: executable only when every required grant is confirmed and enforceable. */
  underGrants: z.enum(['executable', 'held']),
  reasons: z.array(z.string()),
  requirements: z.array(RequirementCoverageSchema),
});
export type OperationPreview = z.infer<typeof OperationPreviewSchema>;

export const GrantReportSchema = z.object({
  findings: z.array(GrantFindingSchema),
  grants: z.array(GrantAssessmentSchema),
  operations: z.array(OperationPreviewSchema),
});
export type GrantReport = z.infer<typeof GrantReportSchema>;
