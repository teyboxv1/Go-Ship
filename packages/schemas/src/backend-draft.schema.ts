import { z } from 'zod';
import { RuleKindSchema } from './backend-rule-kind.schema';

/**
 * What the AI drafts for the Backend Contract: only the parts that need judgment. Everything
 * else (tables, columns, roles, policies, environment) is derived by code from the build spec.
 *
 * Kept small and flat on purpose: Claude's structured outputs reject large schemas
 * ("compiled grammar is too large"). Compound facts are one string per line, parsed in core.
 */
/**
 * C2: one proposed permission (who may do what to which rows). Only a proposal: Go Ship resolves
 * it against the tables, roles and links and a person confirms it before it gives any access.
 */
export const DraftPermissionSchema = z.object({
  /** An exact role name, `signed-in` (any signed-in user) or `anyone` (signed-out visitors too). */
  role: z.string(),
  entity: z.string(),
  /** Comma list of `read`, `create`, `update`, `delete`. */
  actions: z.string(),
  scope: z.enum(['all', 'own', 'member', 'none']),
  /** own/member: the link path from the table, e.g. `listing.store` ('' = the table's own owner or tenant). */
  via: z.string(),
  /** Comma list of fields it reads or writes ('' = every field the action allows). */
  fields: z.string(),
  /** Fixed slice, `field=value` pairs joined by ` and ` (`status=published`); '' for none. */
  where: z.string(),
  /** Why the app needs it, in one plain sentence. */
  reason: z.string(),
  critical: z.boolean(),
});
export type DraftPermission = z.infer<typeof DraftPermissionSchema>;

export const ContractDraftAiOutputSchema = z.object({
  operations: z.array(
    z.object({
      /** camelCase verb + noun: `searchFlights`, `createBooking`. */
      name: z.string(),
      /** Spec rule id (R3), journey step or screen action it serves. */
      source: z.string(),
      kind: z.enum(['query', 'command']),
      exposure: z.enum(['public', 'authenticated', 'internal']),
      /** Comma list of entity names; the first is the main one. */
      entities: z.string(),
      /** Comma list of role names allowed to call it. */
      roles: z.string(),
      /** Comma list of fields the caller may send ('' for queries). */
      writes: z.string(),
      /** `none`, `lock:Entity`, `unique:Entity(field,field)` or `overlap:Entity(resource,start,end)`. */
      concurrency: z.string(),
      /**
       * C1: what it does to its main (first) entity. Required from the AI (the call schema below);
       * absent only in drafts stored before C1 checkpoint B, which Go Ship never re-labels as declared.
       */
      effect: z.enum(['read', 'create', 'update', 'delete', 'transition']).optional(),
    }),
  ),
  invariants: z.array(
    z.object({
      /** Spec rule id, e.g. R7. */
      rule: z.string(),
      statement: z.string(),
      enforcement: z.enum(['constraint', 'rls', 'transaction', 'service', 'job']),
      /** Operation name, or `Entity(field,…)` for a constraint. */
      location: z.string(),
      /** C3: the rule's kind. Absent in drafts stored before C3 (typed from structure). */
      kind: RuleKindSchema.optional(),
      /** C3: the kind's one-line spec (grammar in the prompt; parsed and resolved in core). */
      spec: z.string().optional(),
      /** C3: the AI marks a rule critical; it can never unmark one Go Ship or history marked. */
      critical: z.boolean().optional(),
    }),
  ),
  /** `Booking.status: pending>confirmed by Admin via confirmBooking; confirmed>cancelled by Traveler via cancelBooking` */
  stateMachines: z.array(z.string()),
  /** `Flight: filter origin,destination,departDate; sort price; by searchFlights` */
  queryPatterns: z.array(z.string()),
  /** `Booking: customer` (owner field) · `Payment: via Booking` · `Product: tenant Store` */
  ownership: z.array(z.string()),
  /** `OrderLine.quantity: 1..10` · `Product.price: 0.50..50.00` · `Review.text: max 500` · `Booking: startsAt < endsAt` */
  checks: z.array(z.string()),
  /** `Order.starsEarned = floor(total / 100)` · `Customer.starBalance = sum(StarTransaction.stars)` · `Post.likeCount = count(Like)` */
  derived: z.array(z.string()),
  /** C2: proposed permissions. Absent in drafts stored before C2 (they propose none). */
  permissions: z.array(DraftPermissionSchema).optional(),
});
export type ContractDraftAiOutput = z.infer<typeof ContractDraftAiOutputSchema>;

/** What the AI must return: every operation declares its effect (C1); permissions are proposed (C2); every rule is typed (C3). */
export const ContractDraftAiCallSchema = ContractDraftAiOutputSchema.extend({
  permissions: z.array(DraftPermissionSchema),
  invariants: z.array(
    ContractDraftAiOutputSchema.shape.invariants.element.extend({
      kind: RuleKindSchema,
      spec: z.string(),
      critical: z.boolean(),
    }),
  ),
  operations: z.array(
    ContractDraftAiOutputSchema.shape.operations.element.extend({
      effect: z.enum(['read', 'create', 'update', 'delete', 'transition']),
    }),
  ),
});
export type ContractDraftAiCall = z.infer<typeof ContractDraftAiCallSchema>;
