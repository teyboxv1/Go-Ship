import { z } from 'zod';
import { BlueprintPatchSchema } from './blueprint.schema';
import { IdSchema } from './common.schema';
import { StructureOpSchema } from './structure.schema';

/** Live Blueprint edits (FR-10): item changes and module/journey changes in one call. */
export const EditBlueprintInputSchema = z.object({
  projectId: IdSchema,
  /** Items: add / change text or status (confirm, reject, restore) / remove. */
  patch: BlueprintPatchSchema.default({ add: [], update: [], remove: [] }),
  /** Modules and journeys. */
  structure: z.array(StructureOpSchema).max(50).default([]),
});
export type EditBlueprintInput = z.input<typeof EditBlueprintInputSchema>;

/** "Continue to Tech Stack" (FR-12). */
export const ContinueInputSchema = z.object({
  projectId: IdSchema,
  /** Proceed although a critical gap remains — the user explicitly acknowledges it (BR-11). */
  acknowledge: z.boolean().default(false),
});

/** Host mode: the assistant's answer to an AI prompt Go Ship handed it. */
export const ProvideAiResultInputSchema = z.object({
  requestId: z.string().min(1),
  /** JSON object matching the schema that came with the request. */
  result: z.record(z.string(), z.unknown()),
});
