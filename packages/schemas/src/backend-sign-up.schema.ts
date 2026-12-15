import { z } from 'zod';

/*
 * Who new accounts are. A role says what its holders may do; this says which roles a person gets
 * by signing up. Only the project owner decides it, and only for roles Go Ship finds safe to give
 * to anyone who registers. Without a decision a new account has no role.
 */

/** The owner's registration decision, stored with the revision it made and carried forward. */
export const SignUpPolicySchema = z.object({
  /** Roles every new account gets. Empty: the owner decided that sign-up gives none. */
  roles: z.array(z.string()),
  /** The revision the decision created. */
  revision: z.number().int().min(1),
  by: z.string().min(1),
  at: z.string().min(1),
  channel: z.enum(['web', 'local']),
});
export type SignUpPolicy = z.infer<typeof SignUpPolicySchema>;

/** The owner's answer: the full list of roles sign-up gives (an empty list turns it off). */
export const SetSignUpRolesInputSchema = z.object({
  projectId: z.string().min(1),
  /** The contract revision the person saw: anything newer makes the request stale. */
  revision: z.number().int().min(1),
  roles: z.array(z.string().min(1).max(100)).max(20),
  /** The person read that everyone who registers gets these roles, with no approval step. */
  acknowledge: z.literal(true),
});
export type SetSignUpRolesInput = z.infer<typeof SetSignUpRolesInputSchema>;

/** What the review shows about one role and sign-up. */
export const RoleSignUpSchema = z.object({
  /** New accounts get it today (the owner's decision). */
  given: z.boolean(),
  /** May the owner choose it? */
  eligible: z.boolean(),
  /** Why not, or what to know before choosing it. */
  reason: z.string(),
  /** What everyone who registers could then do, one confirmed permission per line. */
  allows: z.array(z.string()),
});
export type RoleSignUp = z.infer<typeof RoleSignUpSchema>;
