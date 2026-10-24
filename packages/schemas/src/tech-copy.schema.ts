import { z } from 'zod';

/** Question text per detail level; `default` is required (FR-04). */
const LevelText = z.object({ default: z.string() }).catchall(z.string());

export const TechQuestionCopySchema = z.object({
  title: z.string(),
  text: LevelText,
  whyAsking: z.string(),
  answerType: z.enum(['single', 'multi', 'text']).default('single'),
  /** value → label (order = display order). */
  options: z.array(z.object({ value: z.string(), label: z.string() })).default([]),
  allowOther: z.boolean().default(false),
});
export type TechQuestionCopy = z.infer<typeof TechQuestionCopySchema>;

export const TechCopyLangSchema = z.object({
  mandatory: z.record(z.string(), TechQuestionCopySchema),
  dynamic: z.record(z.string(), TechQuestionCopySchema),
  /** Explanation strings for recommendations, keyed by rule id; `{x}` placeholders are filled in core. */
  reasons: z.record(z.string(), z.string()),
  /** Recommendation labels (the choice shown per area), keyed by rule id. */
  choices: z.record(z.string(), z.string()),
  /** Prefill reasons, keyed by source. */
  prefill: z.record(z.string(), z.string()),
});
export type TechCopyLang = z.infer<typeof TechCopyLangSchema>;

export const TechCopySchema = z.object({ en: TechCopyLangSchema, ar: TechCopyLangSchema });
export type TechCopy = z.infer<typeof TechCopySchema>;
