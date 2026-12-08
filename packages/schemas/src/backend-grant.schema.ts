import { z } from 'zod';
import { FieldRefSchema } from './backend-contract-v2.schema';

/*
 * Grants (fix plan §1.1, C2 checkpoint A): the only thing that will give access once C2 enforces
 * them. In checkpoint A they are data only — proposals with provenance, status and confirmation
 * metadata; C0/C1 containment (`policies`) stays authoritative. No grant holds SQL: conditions are
 * typed and checked against the entity's fields.
 */

/** A literal a condition compares with, typed (never SQL text). */
export const ConditionLiteralSchema = z.union([z.string(), z.number(), z.boolean()]);
export type ConditionLiteral = z.infer<typeof ConditionLiteralSchema>;

/**
 * A typed row condition. `unsupported` keeps text Go Ship could not type (verbatim, for the user):
 * it is never compiled, and a grant carrying one is unresolved.
 */
export const ConditionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('equals'), field: FieldRefSchema, value: ConditionLiteralSchema }),
  z.object({
    kind: z.literal('in'),
    field: FieldRefSchema,
    values: z.array(ConditionLiteralSchema).min(1),
  }),
  /** The row's state-machine field is in one of these states. */
  z.object({ kind: z.literal('state'), field: FieldRefSchema, in: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal('unsupported'), text: z.string() }),
]);
export type Condition = z.infer<typeof ConditionSchema>;

/**
 * Who a grant is for: an application role (membership in the app's roles table), any signed-in
 * user, or anyone including signed-out visitors. Never a database role: C2-C maps principals to
 * database roles when compiling. Never inferred from a role's name or level.
 */
export const PrincipalSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('role'), role: z.string().min(1) }),
  z.object({ kind: z.literal('signed-in') }),
  z.object({ kind: z.literal('anonymous') }),
]);
export type Principal = z.infer<typeof PrincipalSchema>;

export const GrantActionSchema = z.enum(['read', 'create', 'update', 'delete']);
export type GrantAction = z.infer<typeof GrantActionSchema>;

/** Which rows: every row, rows the user owns (path to a user id), rows of a tenant the user belongs to. */
export const GrantScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('own'), path: z.array(FieldRefSchema) }),
  z.object({
    kind: z.literal('member'),
    path: z.array(FieldRefSchema),
    tenant: z.string().min(1),
    memberRole: z.string().optional(),
  }),
  z.object({ kind: z.literal('none') }),
]);
export type GrantScope = z.infer<typeof GrantScopeSchema>;

/** Columns a grant reads (read) or writes (create, update). */
export const GrantFieldsSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all-allowed') }),
  z.object({ kind: z.literal('list'), fields: z.array(FieldRefSchema) }),
]);
export type GrantFields = z.infer<typeof GrantFieldsSchema>;

/**
 * Where a grant came from. draft = proposed by the AI draft (`ref` = `permissions[<index>]`);
 * policy = a C0/C1 containment policy of the same contract, with the compiler that derived it;
 * containment = access C0 held (it could not scope it): a suggestion that is always unresolved;
 * decision = an explicit authorization decision (`ref` = its id).
 */
export const GrantSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('draft'), ref: z.string() }),
  z.object({ kind: z.literal('policy'), ref: z.string(), compilerVersion: z.string() }),
  z.object({ kind: z.literal('containment'), ref: z.string(), compilerVersion: z.string() }),
  z.object({ kind: z.literal('decision'), ref: z.string() }),
]);
export type GrantSource = z.infer<typeof GrantSourceSchema>;

export const GrantStatusSchema = z.enum(['proposed', 'confirmed', 'unresolved']);
export type GrantStatus = z.infer<typeof GrantStatusSchema>;

/**
 * A person's confirmation, bound to what they saw: the contract revision and the hash of the
 * grant's canonical semantics. A grant whose semantics changed no longer matches it.
 */
export const GrantConfirmationSchema = z.object({
  revision: z.number().int().min(1),
  semantics: z.string().min(1),
  /**
   * Hash of the contract structure the grant relies on (its tables' fields, types and links, the
   * tenant table, the roles it names): a confirmation carries forward only while it is unchanged.
   */
  context: z.string().min(1),
  /** The project editor who decided (checked by the service, C2-E). */
  by: z.string().min(1),
  at: z.string().min(1),
  /**
   * yes / narrowed: the person allowed exactly this meaning. denied (C2-E): the person answered
   * "nobody"; never trusted as a confirmation, and every operation needing it is held.
   */
  choice: z.enum(['yes', 'narrowed', 'denied']),
});
export type GrantConfirmation = z.infer<typeof GrantConfirmationSchema>;

export const GrantSchema = z.object({
  /** `G-<8 hex>`: hash of the canonical semantics, so the same meaning keeps its id. */
  id: z.string().regex(/^G-[0-9a-f]{8}$/),
  principal: PrincipalSchema,
  entity: z.string().min(1),
  action: GrantActionSchema,
  scope: GrantScopeSchema,
  where: z.array(ConditionSchema).default([]),
  fields: GrantFieldsSchema,
  preconditions: z.array(ConditionSchema).default([]),
  /** The draft or the user marked it critical (C2-B adds the structural definition, §1.4). */
  markedCritical: z.boolean().default(false),
  source: GrantSourceSchema,
  status: GrantStatusSchema,
  /** Why it is unresolved (plain sentences); empty otherwise. */
  unresolvedReasons: z.array(z.string()).default([]),
  confirmation: GrantConfirmationSchema.nullable().default(null),
});
export type Grant = z.infer<typeof GrantSchema>;
