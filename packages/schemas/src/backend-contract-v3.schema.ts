import { z } from 'zod';
import { BackendContractV2ContentSchema } from './backend-contract-v2.schema';
import { GrantSchema } from './backend-grant.schema';

/*
 * Backend Contract v3 (fix plan C2): the current contract. v2 plus `grants`. In C2 checkpoint A
 * grants are proposals only and `policies` (C0/C1 containment) still decide access. Stored v1 and
 * v2 rows are never rewritten: they are read with their own schema and upgraded in memory.
 */

export const BackendContractContentSchema = BackendContractV2ContentSchema.extend({
  version: z.literal(3),
  grants: z.array(GrantSchema).default([]),
  /** Set when this content was upgraded from an older stored version. */
  upgradedFrom: z
    .object({ version: z.union([z.literal(1), z.literal(2)]), compilerVersion: z.string() })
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
