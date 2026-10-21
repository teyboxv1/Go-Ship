import { z } from 'zod';
import { BlueprintSectionSchema, ExtractedItemSchema } from '@go-ship/schemas';

export const InterpretOutputSchema = z.object({
  add: z.array(z.object({ section: BlueprintSectionSchema, item: ExtractedItemSchema })),
  conflicts: z.array(z.string()),
});

export const TailorOutputSchema = z.object({
  text: z.string().min(1),
  recommended: z.object({ value: z.string().min(1), reason: z.string() }),
});
