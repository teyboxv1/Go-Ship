import { z } from 'zod';

/** Liveness only: the process is up. Dependency checks arrive with readiness in M4/M5. */
export const HealthResponseSchema = z.object({ status: z.literal('ok') });
export type HealthResponse = z.output<typeof HealthResponseSchema>;
