import { z } from 'zod';
import {
  BlockedCapabilitySchema,
  CapabilityProfileSchema,
  ContractTargetSchema,
  StackVariantSchema,
} from './backend-capability.schema';
import {
  EnvironmentSchema,
  IntegrationSchema,
  JobSchema,
  RetentionSchema,
  StorageSchema,
  TraceLinkSchema,
} from './backend-ops.schema';
import {
  ColumnCheckSchema,
  DerivedSchema,
  ExclusionSchema,
  QueryWhereSchema,
} from './backend-integrity.schema';
import { ValidationFindingSchema } from './backend-validation.schema';

/*
 * Contract v1 (stored before C1) and the parts v2 shares. v1 rows are read with these schemas
 * and upgraded in memory (core/backend/versions); new contracts are v2 (backend-contract-v2.schema.ts).
 */

/* Phase 2: the canonical Backend Contract — the single source for SQL, policies, tests, API and prompts. */

export const ColumnTypeSchema = z.enum([
  'uuid',
  'text',
  'int',
  'numeric',
  /** Integer minor units (halalas, cents) + a currency elsewhere — never a float. */
  'money',
  'bool',
  'date',
  'timestamptz',
  'enum',
  'jsonb',
  'ref',
]);
export type ColumnType = z.infer<typeof ColumnTypeSchema>;

export const ContractFieldSchema = z.object({
  name: z.string().min(1),
  column: z.string().min(1),
  type: ColumnTypeSchema,
  /** Entity name for `ref` columns. */
  ref: z.string().optional(),
  enumValues: z.array(z.string()).optional(),
  onDelete: z.enum(['cascade', 'restrict', 'set null']).optional(),
  nullable: z.boolean(),
  unique: z.boolean().default(false),
  /** Personal data: never logged; covered by retention rules. */
  pii: z.boolean().default(false),
  /** Copied on purpose at write time (e.g. `unit_price` from Product.price) so history never changes. */
  snapshotOf: z.string().optional(),
  /** Set by the server only (price, status, owner) — never accepted as input. */
  serverOnly: z.boolean().default(false),
  /** Seen only by staff (cost price, margin, internal notes): never sent to shoppers or guests. */
  staffOnly: z.boolean().default(false),
  /** Calculated by the database (generated column or trigger) — never written. */
  derived: DerivedSchema.optional(),
  /** Unique ignoring case (emails): a unique index on lower(column). */
  caseInsensitive: z.boolean().optional(),
  notes: z.string().default(''),
});
export type ContractField = z.infer<typeof ContractFieldSchema>;

export const OwnerV1Schema = z.object({
  /** self = the row has the owner column; relation = owned through a parent; tenant = belongs to a tenant. */
  via: z.enum(['self', 'relation', 'tenant', 'none']),
  /** e.g. `bookings.customer_id`, `payments.booking_id → bookings.customer_id`. */
  path: z.string().default(''),
});

export const ContractEntityV1Schema = z.object({
  name: z.string().min(1),
  table: z.string().min(1),
  kind: z.enum(['core', 'junction', 'lookup', 'event', 'internal']),
  description: z.string().default(''),
  owner: OwnerV1Schema,
  fields: z.array(ContractFieldSchema).min(1),
  /** Column groups that must be unique together. */
  uniques: z.array(z.array(z.string())).default([]),
  /** Column rules enforced as CHECK constraints. */
  checks: z.array(ColumnCheckSchema).default([]),
  /** Time ranges that may not overlap for the same resource (bookings). */
  exclusions: z.array(ExclusionSchema).default([]),
  softDelete: z.boolean().default(false),
  audit: z.boolean().default(true),
});
export type ContractEntityV1 = z.infer<typeof ContractEntityV1Schema>;

export const QueryPatternSchema = z.object({
  id: z.string(),
  entity: z.string(),
  filter: z.array(z.string()),
  sort: z.array(z.string()),
  /** Fixed filters (`status = 'live'`) → partial index. */
  where: z.array(QueryWhereSchema).default([]),
  /**
   * The query is for the signed-in person (`ownerId=me`): the columns that must hold their id.
   * `[]` (`owner=me`) = the table's own ownership path (a line of their order, their shop's row).
   */
  mine: z.array(z.string()).optional(),
  /** Totals instead of rows (a dashboard): summed columns, a row count, grouped by columns. */
  aggregate: z
    .object({ sum: z.array(z.string()), count: z.boolean(), group: z.array(z.string()) })
    .optional(),
  /** Operation that runs this query. */
  by: z.string(),
});
export type QueryPattern = z.infer<typeof QueryPatternSchema>;

export const ContractRoleSchema = z.object({
  name: z.string(),
  /** The spec role this comes from. */
  from: z.string(),
  auth: z.enum(['anonymous', 'user', 'staff', 'admin']),
});
export type ContractRole = z.infer<typeof ContractRoleSchema>;

export const PolicySchema = z.object({
  entity: z.string(),
  action: z.enum(['read', 'create', 'update', 'delete']),
  role: z.string(),
  /** `all`, `own` (owner path matches the user), `tenant` (same tenant) or `none`. */
  condition: z.enum(['all', 'own', 'tenant', 'none']),
  /** Fixed slice the role may see (`is_published = true` for shoppers and guests). */
  where: z.array(QueryWhereSchema).default([]),
  /**
   * C2-C: the confirmed grant this policy enforces. Absent on C0/C1 containment policies. A role
   * named by a grant must be granted in `user_roles` (never assumed from the policy's scope).
   */
  grant: z.string().optional(),
  /** C2-C: the columns the grant allows (read: returned; write: set). Absent = the default set. */
  fields: z.array(z.string()).optional(),
  /**
   * V1 (own-server stacks): for an `own` policy, the column on this table that must hold the
   * user's id when it is another person on the row than its owner (a booking's borrower).
   * Absent = the table's owner path, as before.
   */
  party: z.string().optional(),
  /**
   * C2 remediation: a C0/C1 containment policy kept beside confirmed grants whose role was open
   * to every signed-in user under containment (it acts on its own rows). Its role stays unchecked
   * exactly as before any grant was confirmed: a grant for one operation never changes who may
   * call another. Only on policies without `grant`.
   */
  signedIn: z.literal(true).optional(),
});
export type Policy = z.infer<typeof PolicySchema>;

/**
 * Rows a create operation writes together with its main row, in the same transaction:
 * `child` = lines that point at the new row (`order_items.order_id`), sent as a list;
 * `parent` = one row the new row points at (`orders.address_id`), written first, sent as an object.
 */
export const NestedInputSchema = z.object({
  key: z.string(),
  entity: z.string(),
  link: z.enum(['child', 'parent']),
  /** The linking column: on the child table for `child`, on the main table for `parent`. */
  column: z.string(),
  input: z.array(z.string()),
});
export type NestedInput = z.infer<typeof NestedInputSchema>;

export const OperationV1Schema = z.object({
  id: z.string(),
  /** Spec rule id, journey step or screen action this operation serves. */
  source: z.string(),
  kind: z.enum(['query', 'command']),
  exposure: z.enum(['public', 'authenticated', 'internal']),
  /** table = direct table access guarded by RLS; rpc = Postgres function; edge/http = server code. */
  transport: z.enum(['table', 'rpc', 'edge', 'http']),
  entities: z.array(z.string()).min(1),
  roles: z.array(z.string()),
  /** Fields the caller may set (transport schema, separate from columns). Everything else is ignored. */
  input: z.array(z.string()),
  /** Rows written with the main row (an order's lines, its delivery address). */
  nested: z.array(NestedInputSchema).default([]),
  idempotent: z.boolean(),
  rateClass: z.enum(['auth', 'write', 'search', 'default']),
  pagination: z.enum(['cursor', 'none']),
  transaction: z.object({ locks: z.array(z.string()), unique: z.array(z.string()) }).optional(),
  errors: z.array(z.string()),
});
export type OperationV1 = z.infer<typeof OperationV1Schema>;

export const StateMachineSchema = z.object({
  entity: z.string(),
  field: z.string(),
  states: z.array(z.string()).min(1),
  transitions: z.array(
    z.object({ from: z.string(), to: z.string(), by: z.string(), operation: z.string() }),
  ),
});
export type StateMachine = z.infer<typeof StateMachineSchema>;

export const InvariantV1Schema = z.object({
  id: z.string().regex(/^INV-\d+$/),
  /** Spec rule id (R7) or Blueprint item id. */
  source: z.string(),
  statement: z.string(),
  enforcement: z.enum(['constraint', 'rls', 'transaction', 'service', 'job']),
  location: z.string(),
  verification: z.enum(['pgtap', 'api-test', 'concurrency-test', 'unit', 'manual']),
  testId: z.string(),
  status: z.enum(['planned', 'implemented', 'verified', 'failed', 'not_verified']),
  /** Added by Go Ship because no drafted invariant covered the rule — the user should review it. */
  needsReview: z.boolean().default(false),
});
export type InvariantV1 = z.infer<typeof InvariantV1Schema>;

/** Content of a Backend Contract (what is compiled). */
export const BackendContractV1ContentSchema = z.object({
  version: z.literal(1),
  compilerVersion: z.string(),
  target: ContractTargetSchema,
  /** TypeScript only: inside a Next.js app, or a Hono server. */
  variant: StackVariantSchema.optional(),
  reasons: z.array(z.string()),
  blocked: z.array(BlockedCapabilitySchema),
  capabilities: CapabilityProfileSchema,
  entities: z.array(ContractEntityV1Schema),
  queryPatterns: z.array(QueryPatternSchema),
  roles: z.array(ContractRoleSchema),
  auth: z.object({
    provider: z.string(),
    session: z.enum(['cookie', 'token']),
    guestAllowed: z.boolean(),
  }),
  policies: z.array(PolicySchema),
  operations: z.array(OperationV1Schema),
  stateMachines: z.array(StateMachineSchema),
  invariants: z.array(InvariantV1Schema),
  integrations: z.array(IntegrationSchema),
  storage: z.array(StorageSchema),
  jobs: z.array(JobSchema),
  retention: z.array(RetentionSchema),
  environment: EnvironmentSchema,
  trace: z.array(TraceLinkSchema),
  /** Draft lines Go Ship could not use (unknown entity, bad format) — shown for review. */
  issues: z.array(z.string()),
  /** ISO currency of every money column (minor units), or null when the app has no money. */
  currency: z.string().nullable().default(null),
  /** Results of the 12 deterministic validation passes (empty until validated). */
  validation: z.array(ValidationFindingSchema).default([]),
});
export type BackendContractV1Content = z.infer<typeof BackendContractV1ContentSchema>;

/** Stored contract: one row per revision, so changes can be diffed (schema evolution). */
export const BackendContractV1Schema = BackendContractV1ContentSchema.extend({
  projectId: z.string(),
  revision: z.number().int().min(1),
  /** Hash of everything the contract is built from; a different basis = stale. */
  basis: z.string(),
  createdAt: z.string(),
});
export type BackendContractV1 = z.infer<typeof BackendContractV1Schema>;
