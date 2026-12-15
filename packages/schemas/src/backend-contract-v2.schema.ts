import { z } from 'zod';
import {
  BackendContractV1ContentSchema,
  ContractEntityV1Schema,
  InvariantV1Schema,
  OperationV1Schema,
  OwnerV1Schema,
} from './backend-contract.schema';

/*
 * Backend Contract v2 (fix plan C1). Its entity, operation and invariant schemas are still the
 * current ones (v3 only adds grants, `backend-contract-v3.schema.ts`). Stored v1 and v2 rows are
 * never rewritten: they are read with their own schema and upgraded in memory (`core/backend/versions`).
 * Typed references replace the `table.column → table` strings; every operation declares its
 * effect and where that effect came from.
 */

/** A field of an entity, by name (`{ entity: 'Booking', field: 'customerId' }`). */
export const FieldRefSchema = z.object({ entity: z.string().min(1), field: z.string().min(1) });
export type FieldRef = z.infer<typeof FieldRefSchema>;

export const EntityRefSchema = z.object({ entity: z.string().min(1) });
export type EntityRef = z.infer<typeof EntityRefSchema>;

export const OperationEffectSchema = z.enum(['read', 'create', 'update', 'delete', 'transition']);
export type OperationEffect = z.infer<typeof OperationEffectSchema>;

/**
 * declared = the draft said so; structural = the contract's own structure shows it (a query, a
 * state-machine move, nested writes); legacy-inferred = the old name rule guessed it (needs review).
 */
export const EffectSourceSchema = z.enum(['declared', 'structural', 'legacy-inferred']);
export type EffectSource = z.infer<typeof EffectSourceSchema>;

/**
 * Owner path as references: the owner column of this entity, then (ownership through a parent)
 * the parent's id. `[]` when the entity has no owner.
 */
export const OwnerSchema = z.object({
  via: OwnerV1Schema.shape.via,
  path: z.array(FieldRefSchema).default([]),
});

export const ContractEntitySchema = ContractEntityV1Schema.extend({
  owner: OwnerSchema,
  uniques: z.array(z.array(FieldRefSchema)).default([]),
});
export type ContractEntity = z.infer<typeof ContractEntitySchema>;

export const OperationSchema = OperationV1Schema.extend({
  effect: OperationEffectSchema,
  effectSource: EffectSourceSchema,
  target: EntityRefSchema,
  /**
   * A query that returns only the signed-in person's own rows, whatever else they may read:
   * the columns that hold their id (any of them; `[]` = the table's ownership path), and where
   * that comes from. The servers read this, never the operation's name. Absent = the confirmed
   * permissions alone decide.
   */
  ownRows: z.object({ columns: z.array(z.string()), source: EffectSourceSchema }).optional(),
  /** Conditions checked before the effect (C3). Always empty in v2. */
  preconditions: z.array(z.never()).max(0).default([]),
});
export type Operation = z.infer<typeof OperationSchema>;

/** v2/v3 invariant. v4 types the rule (`backend-contract-v4.schema.ts`). */
export const InvariantV2Schema = InvariantV1Schema.extend({
  /** Rule kind (C3). Never written before v4; read and dropped by the v3 → v4 upgrader. */
  kind: z.string().optional(),
});
export type InvariantV2 = z.infer<typeof InvariantV2Schema>;

/** Something only a person can answer. Until answered it stays closed (no access, nothing guessed). */
export const UnresolvedDecisionSchema = z.object({
  id: z.string(),
  subject: z.string(),
  question: z.string(),
  default: z.literal('closed'),
});
export type UnresolvedDecision = z.infer<typeof UnresolvedDecisionSchema>;

/** The stored draft this contract was compiled from. */
export const DraftRefSchema = z.object({
  revision: z.number().int().min(1),
  kind: z.enum(['ai', 'reconstructed', 'empty']),
});

export const BackendContractV2ContentSchema = BackendContractV1ContentSchema.extend({
  version: z.literal(2),
  entities: z.array(ContractEntitySchema),
  operations: z.array(OperationSchema),
  invariants: z.array(InvariantV2Schema),
  unresolved: z.array(UnresolvedDecisionSchema).default([]),
  /** Set when this content was upgraded from an older stored version. */
  upgradedFrom: z.object({ version: z.literal(1), compilerVersion: z.string() }).optional(),
  draftRef: DraftRefSchema.nullable().default(null),
});
export type BackendContractV2Content = z.infer<typeof BackendContractV2ContentSchema>;

export const BackendContractV2Schema = BackendContractV2ContentSchema.extend({
  projectId: z.string(),
  revision: z.number().int().min(1),
  basis: z.string(),
  createdAt: z.string(),
});
export type BackendContractV2 = z.infer<typeof BackendContractV2Schema>;
