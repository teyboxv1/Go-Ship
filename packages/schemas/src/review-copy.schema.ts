import { z } from 'zod';

const QuestionCopySchema = z.object({
  title: z.string(),
  text: z.string(),
  whyAsking: z.string(),
});

/** Wording of the questions Go Ship generates itself (confirm suggestions, confirm structure), per language. */
export const ReviewCopyLangSchema = z.object({
  /** Keep-which question per Blueprint section; `{items}` is not used — options carry the items. */
  confirmSet: z.record(z.string(), QuestionCopySchema),
  confirmSetDefault: QuestionCopySchema,
  confirmSetReason: z.string(),
  structure: QuestionCopySchema.extend({
    accept: z.string(),
    acceptReason: z.string(),
  }),
});
export type ReviewCopyLang = z.infer<typeof ReviewCopyLangSchema>;

export const ReviewCopySchema = z.object({ en: ReviewCopyLangSchema, ar: ReviewCopyLangSchema });
export type ReviewCopy = z.infer<typeof ReviewCopySchema>;
