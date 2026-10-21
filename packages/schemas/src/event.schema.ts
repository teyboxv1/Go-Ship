import { z } from 'zod';

export const EventLogEntrySchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  stage: z.string(),
  action: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  ok: z.boolean(),
  model: z.string().nullable(),
  durationMs: z.number(),
  createdAt: z.string(),
});
export type EventLogEntry = z.infer<typeof EventLogEntrySchema>;
