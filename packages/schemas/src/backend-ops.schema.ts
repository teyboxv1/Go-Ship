import { z } from 'zod';

/* Phase 2: the operational parts of the Backend Contract (integrations, files, jobs, data lifecycle). */

export const IntegrationSchema = z.object({
  name: z.string(),
  purpose: z.string(),
  failure: z.enum(['retry', 'queue', 'fail']),
  webhook: z.object({ signed: z.boolean(), replayWindowSeconds: z.number().int() }).optional(),
});

export const StorageSchema = z.object({
  bucket: z.string(),
  visibility: z.enum(['public', 'private']),
  maxBytes: z.number().int().positive(),
  mime: z.array(z.string()),
  ownerPolicy: z.enum(['own', 'all']),
});

export const JobSchema = z.object({
  name: z.string(),
  trigger: z.string(),
  idempotencyKey: z.string(),
  retries: z.number().int().min(0),
  deadLetter: z.boolean(),
});

export const RetentionSchema = z.object({
  entity: z.string(),
  keep: z.string(),
  deletion: z.enum(['hard', 'soft', 'anonymize']),
});

export const EnvironmentSchema = z.object({
  vars: z.array(z.object({ name: z.string(), scope: z.enum(['client', 'server']) })),
  backups: z.object({ rpo: z.string(), rto: z.string() }),
});

export const TraceLinkSchema = z.object({
  kind: z.enum(['invariant', 'operation', 'test']),
  id: z.string(),
  source: z.string(),
});

export type Integration = z.infer<typeof IntegrationSchema>;
export type Storage = z.infer<typeof StorageSchema>;
export type Job = z.infer<typeof JobSchema>;
export type Retention = z.infer<typeof RetentionSchema>;
export type Environment = z.infer<typeof EnvironmentSchema>;
export type TraceLink = z.infer<typeof TraceLinkSchema>;
