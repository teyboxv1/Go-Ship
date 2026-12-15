import { z } from 'zod';
import { InvariantV2Schema } from './backend-contract-v2.schema';
import { BackendContractV3ContentSchema } from './backend-contract-v3.schema';
import { SignUpPolicySchema } from './backend-sign-up.schema';
import { SpecRequirementSchema } from './backend-requirement.schema';
import { RuleKindSchema, RuleSpecSchema, RuleTypingSchema } from './backend-rule-kind.schema';

/*
 * Backend Contract v4 (fix plan C3 checkpoint A): the current contract. v3 plus typed rules.
 * Stored v1–v3 rows are never rewritten: they are read with their own schema and upgraded in
 * memory, without AI (core/backend/versions). Typing is metadata in C3-A: it compiles nothing and
 * changes no hold; C3-B/C/D compile the kinds and release operations one rule at a time.
 */

export const InvariantSchema = InvariantV2Schema.extend({
  /** The rule's kind; absent = not typed yet (treated as unresolved). */
  kind: RuleKindSchema.optional(),
  /** The typed spec, every name resolved against this contract. Absent unless `typing` is typed or contract. */
  spec: RuleSpecSchema.optional(),
  /**
   * Critical (fix plan §1.4, plan §10.7): the OR of Go Ship's classification, the draft's flag and
   * every trusted stored revision. Never false once true.
   */
  critical: z.boolean().optional(),
  typing: RuleTypingSchema.optional(),
  /** The draft's typed rule, verbatim (re-typed deterministically on every validation). */
  drafted: z.object({ kind: RuleKindSchema, spec: z.string(), critical: z.boolean() }).optional(),
  /** Kept from a stored revision after a new draft dropped it (plan §10.7): unresolved until a person decides. */
  carried: z.boolean().optional(),
});
export type Invariant = z.infer<typeof InvariantSchema>;

export const BackendContractContentSchema = BackendContractV3ContentSchema.extend({
  version: z.literal(4),
  invariants: z.array(InvariantSchema),
  /** The confirmed spec's rules tied to operations. Absent on revisions compiled before c4.g. */
  requirements: z.array(SpecRequirementSchema).optional(),
  /** The owner's registration decision: the roles a new account gets. Absent: not decided, none. */
  signUp: SignUpPolicySchema.optional(),
  /** Set when this content was upgraded from an older stored version. */
  upgradedFrom: z
    .object({
      version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      compilerVersion: z.string(),
    })
    .optional(),
});
export type BackendContractContent = z.infer<typeof BackendContractContentSchema>;

export const BackendContractSchema = BackendContractContentSchema.extend({
  projectId: z.string(),
  revision: z.number().int().min(1),
  basis: z.string(),
  createdAt: z.string(),
});
export type BackendContract = z.infer<typeof BackendContractSchema>;
