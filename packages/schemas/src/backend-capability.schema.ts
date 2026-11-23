import { z } from 'zod';
import { BackendTargetSchema } from './tool.schema';

/* Phase 2: what the user's app needs from a backend, measured one dimension at a time. */

export const CapabilityLevelSchema = z.enum(['none', 'low', 'high']);
export type CapabilityLevel = z.infer<typeof CapabilityLevelSchema>;

export const CapabilityKeySchema = z.enum([
  'identity',
  'ownership',
  'money',
  'concurrency',
  'integrations',
  'files',
  'jobs',
  'realtime',
  'personalData',
  'scale',
  'ops',
]);
export type CapabilityKey = z.infer<typeof CapabilityKeySchema>;

export const CapabilitySchema = z.object({
  level: CapabilityLevelSchema,
  /** Why: Blueprint item texts, spec rule ids or tech answers that set this level. */
  evidence: z.array(z.string()),
});
export type Capability = z.infer<typeof CapabilitySchema>;

/** One entry per capability (all keys present). */
export const CapabilityProfileSchema = z.record(CapabilityKeySchema, CapabilitySchema);
export type CapabilityProfile = z.infer<typeof CapabilityProfileSchema>;

/** Where the backend lives; `none` = the app does not need one (e.g. a static site). */
export const ContractTargetSchema = z.union([BackendTargetSchema, z.literal('none')]);
export type ContractTarget = z.infer<typeof ContractTargetSchema>;

/** A required capability the chosen tool or target cannot host — a decision for the user, never dropped. */
export const BlockedCapabilitySchema = z.object({
  capability: CapabilityKeySchema,
  need: z.string(),
  why: z.string(),
});
export type BlockedCapability = z.infer<typeof BlockedCapabilitySchema>;

/** How a TypeScript backend sits next to the frontend: inside a Next.js app, or a Hono server. */
export const StackVariantSchema = z.enum(['next', 'hono']);
export type StackVariant = z.infer<typeof StackVariantSchema>;

export const TargetSelectionSchema = z.object({
  target: ContractTargetSchema,
  /** Only for `typescript`: where the server code lives. */
  variant: StackVariantSchema.optional(),
  reasons: z.array(z.string()),
  blocked: z.array(BlockedCapabilitySchema),
});
export type TargetSelection = z.infer<typeof TargetSelectionSchema>;
