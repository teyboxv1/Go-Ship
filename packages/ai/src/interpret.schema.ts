import { z } from 'zod';
import { BlueprintSectionSchema, ExtractedItemSchema } from '@go-ship/schemas';

export const InterpretOutputSchema = z.object({
  add: z.array(z.object({ section: BlueprintSectionSchema, item: ExtractedItemSchema })),
});
