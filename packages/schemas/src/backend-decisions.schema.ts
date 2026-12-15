import { z } from 'zod';
import { GrantActionSchema, PrincipalSchema } from './backend-grant.schema';
import { RoleSignUpSchema } from './backend-sign-up.schema';

/*
 * C2-E permission decisions: what a project editor sees and answers about each grant, what they
 * submit, and the log of every decision. The client never sends a status: it names a grant with
 * the meaning and context hashes it was shown and the revision it saw; the service checks all
 * three against the stored contract and decides everything else itself.
 */

const GRANT_ID = /^G-[0-9a-f]{8}$/;
const HASH = /^[0-9a-f]{16}$/;

/** confirm: allow exactly this; narrow: allow only `fields`; deny: nobody; revoke: undo a decision. */
export const PermissionChoiceSchema = z.enum(['confirm', 'narrow', 'deny', 'revoke']);
export type PermissionChoice = z.infer<typeof PermissionChoiceSchema>;

export const PermissionDecisionInputSchema = z.object({
  grant: z.string().regex(GRANT_ID),
  /** The meaning hash shown with the question. */
  semantics: z.string().regex(HASH),
  /** The context hash shown with the question (the tables the grant relies on). */
  context: z.string().regex(HASH),
  choice: PermissionChoiceSchema,
  /** narrow: the field names to keep (a strict subset of what the grant allows). */
  fields: z.array(z.string().min(1).max(100)).max(200).optional(),
  /** The person read the warning about broad access to private or sensitive data. */
  acknowledgeBroad: z.boolean().optional(),
  /**
   * The person read that confirming makes the role required: accounts without it (every new
   * sign-up) lose this access until the owner gives them the role.
   */
  acknowledgeRole: z.boolean().optional(),
});
export type PermissionDecisionInput = z.infer<typeof PermissionDecisionInputSchema>;

export const ConfirmDecisionsInputSchema = z.object({
  projectId: z.string().min(1),
  /** The contract revision the person decided on: anything newer makes the request stale. */
  revision: z.number().int().min(1),
  decisions: z.array(PermissionDecisionInputSchema).min(1).max(200),
});
export type ConfirmDecisionsInput = z.infer<typeof ConfirmDecisionsInputSchema>;

/** One decision as recorded with the revision it created (append-only, carried forward). */
export const DecisionRecordSchema = z.object({
  /** The revision this decision created, and the one the person saw. */
  revision: z.number().int().min(1),
  basedOn: z.number().int().min(1),
  grant: z.string(),
  semantics: z.string(),
  context: z.string(),
  choice: PermissionChoiceSchema,
  /** narrow: the narrowed grant's id. */
  result: z.string().optional(),
  by: z.string().min(1),
  at: z.string().min(1),
  /** web: a signed-in user of the web app; local: the MCP tool on the owner's own machine. */
  channel: z.enum(['web', 'local']),
});
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

export const PermissionStateSchema = z.enum([
  'needs-decision',
  'confirmed',
  'denied',
  'unsupported',
]);
export type PermissionState = z.infer<typeof PermissionStateSchema>;

/** Why broad access is risky, from structure only (shown as plain warnings, per language). */
export const PermissionRiskSchema = z.enum([
  'marked',
  'owned-rows',
  'tenant-rows',
  'personal-data',
  'staff-only',
  'money',
  'everyone-all-rows',
  'everyone-writes',
  'cross-owner',
]);
export type PermissionRisk = z.infer<typeof PermissionRiskSchema>;

/** granted: decided by confirmed permissions; default: Go Ship's default rules (C0/C1); held. */
export const OperationAccessStateSchema = z.enum(['granted', 'default', 'held']);

/**
 * C2 remediation: what holds an operation. permission: a permission is missing, denied or
 * cannot be enforced; rule: a business rule nothing Go Ship generates enforces yet (a permission
 * cannot lift it); other: a write or effect Go Ship does not generate yet.
 */
export const HeldForSchema = z.enum(['permission', 'rule', 'other']);
export type HeldFor = z.infer<typeof HeldForSchema>;

export const PermissionOperationSchema = z.object({
  operation: z.string(),
  state: OperationAccessStateSchema,
  /** Why it is held (plain sentences), empty otherwise. */
  reasons: z.array(z.string()),
  /** What holds it (empty unless held). */
  heldFor: z.array(HeldForSchema).default([]),
});
export type PermissionOperation = z.infer<typeof PermissionOperationSchema>;

/** C2 remediation: how one operation's access changes if a decision is made (computed, never stored). */
export const OperationChangeSchema = z.object({
  operation: z.string(),
  before: OperationAccessStateSchema,
  after: OperationAccessStateSchema,
  /** After the decision: what holds it (empty unless held). */
  heldFor: z.array(HeldForSchema),
  /** After the decision: why it is held (plain sentences). */
  reasons: z.array(z.string()),
});
export type OperationChange = z.infer<typeof OperationChangeSchema>;

/**
 * The operations each choice would change, worked out by applying it to the stored revision
 * without saving (the same code that saves it). null: that choice is not possible here.
 */
export const DecisionImpactSchema = z.object({
  confirm: z.array(OperationChangeSchema).nullable(),
  deny: z.array(OperationChangeSchema).nullable(),
  undo: z.array(OperationChangeSchema).nullable(),
});
export type DecisionImpact = z.infer<typeof DecisionImpactSchema>;

/** The preview of a submission (fewer fields, several answers): nothing is saved. */
export const DecisionPreviewSchema = z.object({
  projectId: z.string(),
  revision: z.number().int(),
  changes: z.array(OperationChangeSchema),
});
export type DecisionPreview = z.infer<typeof DecisionPreviewSchema>;

export const PermissionDecisionViewSchema = z.object({
  grant: z.string(),
  semantics: z.string(),
  context: z.string(),
  /** The table the question is about (questions are grouped by it). */
  entity: z.string(),
  who: PrincipalSchema,
  action: GrantActionSchema,
  rows: z.object({
    kind: z.enum(['all', 'own', 'member', 'none']),
    /** The links from the row to its owner or tenant, e.g. ["Offer.listing", "Listing.store"]. */
    path: z.array(z.string()),
    tenant: z.string().optional(),
  }),
  /** Field names the grant reads or writes; "all" = every field the table allows. */
  fields: z.union([z.literal('all'), z.array(z.string())]),
  /** Typed row conditions in plain words. */
  conditions: z.array(z.string()),
  /** The question in plain English (the web app builds its own per language from the fields above). */
  sentence: z.string(),
  ifDenied: z.string(),
  state: PermissionStateSchema,
  source: z.enum(['draft', 'policy', 'containment', 'decision']),
  critical: z.boolean(),
  risks: z.array(PermissionRiskSchema),
  /** Confirming needs `acknowledgeBroad`: broad access to private or sensitive rows. */
  needsAcknowledgement: z.boolean(),
  /** Why Go Ship cannot implement it as written (unsupported state); never a confirmation matter. */
  unsupportedReasons: z.array(z.string()),
  /** Why it waits for a person (e.g. the hold it would lift). */
  pendingReasons: z.array(z.string()),
  /** Fields that may be removed by narrowing (empty when narrowing is not possible). */
  narrowable: z.array(z.string()),
  confirmation: z
    .object({
      by: z.string(),
      at: z.string(),
      revision: z.number().int(),
      choice: z.enum(['yes', 'narrowed', 'denied']),
    })
    .nullable(),
  /** The app role it names, and how people get it (never by themselves). */
  role: z.string().nullable(),
  /**
   * Today Go Ship's default rules do not check this role (every signed-in user acts on their own
   * rows); once confirmed, only accounts with the role can: the owner gives it to a person, or
   * decides once that sign-up gives it (`set_sign_up_roles`).
   */
  roleNewlyRequired: z.boolean(),
  operations: z.array(PermissionOperationSchema),
  /** What Allow, Nobody and Undo would change (the review view computes it). */
  impact: DecisionImpactSchema.optional(),
});
export type PermissionDecisionView = z.infer<typeof PermissionDecisionViewSchema>;

/** How a role is given to accounts: only as the project owner decides, never by a request. */
export const RoleProvisioningSchema = z.object({
  role: z.string(),
  /** operator: assigned by the owner (database / admin command); unavailable: cannot be assigned safely. */
  mode: z.enum(['operator', 'unavailable']),
  reason: z.string(),
  /** Operations that need someone with this role. */
  operations: z.array(z.string()),
  /** Whether a new account gets it, and whether the owner may choose that. */
  signUp: RoleSignUpSchema,
});
export type RoleProvisioning = z.infer<typeof RoleProvisioningSchema>;

/** What is known about an operation's security, step by step (never one "verified" badge). */
export const OperationVerificationSchema = z.object({
  operation: z.string(),
  access: OperationAccessStateSchema,
  /** Every permission it needs is confirmed by a person. */
  confirmed: z.boolean(),
  /** Go Ship can enforce every permission it needs on this stack. */
  enforceable: z.boolean(),
  /** Generated security cases for it on this stack: with a test, and without (by why). */
  tests: z.object({
    generated: z.number().int(),
    notApplicable: z.number().int(),
    untested: z.number().int(),
    unsupportedBehavior: z.number().int(),
  }),
  /** Go Ship never sees the tests run itself: the last test output pasted into Build Check, if any. */
  executed: z.enum(['not-recorded', 'suite-passed', 'suite-failed']),
  /** A deployed database is never inspected by Go Ship. */
  deployed: z.literal('not-verified'),
});
export type OperationVerification = z.infer<typeof OperationVerificationSchema>;

export const BackendDecisionsViewSchema = z.object({
  projectId: z.string(),
  revision: z.number().int(),
  decisions: z.array(PermissionDecisionViewSchema),
  counts: z.record(PermissionStateSchema, z.number().int()),
  roles: z.array(RoleProvisioningSchema),
  operations: z.array(OperationVerificationSchema),
});
export type BackendDecisionsView = z.infer<typeof BackendDecisionsViewSchema>;
