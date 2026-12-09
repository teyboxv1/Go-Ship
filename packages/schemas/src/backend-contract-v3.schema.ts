import { z } from 'zod';
import { BackendContractV2ContentSchema } from './backend-contract-v2.schema';
import { DecisionRecordSchema } from './backend-decisions.schema';
import { GrantSchema } from './backend-grant.schema';

/*
 * Backend Contract v3 (fix plan C2), superseded by v4 (C3, typed rules). v2 plus `grants`. In C2 checkpoint A
 * grants are proposals only and `policies` (C0/C1 containment) still decide access. Stored v1 and
 * v2 rows are never rewritten: they are read with their own schema and upgraded in memory.
 */

export const BackendContractV3ContentSchema = BackendContractV2ContentSchema.extend({
  version: z.literal(3),
  grants: z.array(GrantSchema).default([]),
  /**
   * C2-C: operations confirmed grants have decided in this revision or an earlier one. Absent on
   * projects that never activated grants. Once listed, an operation is never decided by C0/C1
   * containment again: without confirmed grants it is held (revocation never widens access).
   */
  grantActivated: z.array(z.string()).optional(),
  /**
   * C2-E: every permission decision a project editor made, oldest first (append-only; each
   * revision carries the log of the one before). Absent on projects with no decision.
   */
  decisionLog: z.array(DecisionRecordSchema).optional(),
  /** Set when this content was upgraded from an older stored version. */
  upgradedFrom: z
    .object({ version: z.union([z.literal(1), z.literal(2)]), compilerVersion: z.string() })
    .optional(),
});
export type BackendContractV3Content = z.infer<typeof BackendContractV3ContentSchema>;

export const BackendContractV3Schema = BackendContractV3ContentSchema.extend({
  projectId: z.string(),
  revision: z.number().int().min(1),
  basis: z.string(),
  createdAt: z.string(),
});
export type BackendContractV3 = z.infer<typeof BackendContractV3Schema>;
