import {
  QuestionTemplateSchema,
  ReviewCopySchema,
  TechCopySchema,
  ToolProfileSchema,
  type QuestionTemplate,
  type ReviewCopy,
  type TechCopy,
  type ToolProfile,
} from '@go-ship/schemas';
import bank from './questions/bank.json' with { type: 'json' };
import copy from './review-copy.json' with { type: 'json' };
import techAr from './tech/tech-copy.ar.json' with { type: 'json' };
import techEn from './tech/tech-copy.en.json' with { type: 'json' };
import tools from './tool-profiles.json' with { type: 'json' };
import titles from './section-titles.json' with { type: 'json' };

/** Content is data; it is validated once at load so bad edits fail fast. */
export const questionBank: QuestionTemplate[] = QuestionTemplateSchema.array().parse(bank);
export const toolProfiles: ToolProfile[] = ToolProfileSchema.array().parse(tools);
export const sectionTitles: Record<string, string> = titles;
export const reviewCopy: ReviewCopy = ReviewCopySchema.parse(copy);
export const techCopy: TechCopy = TechCopySchema.parse({ en: techEn, ar: techAr });

export const findToolProfile = (id: string) => toolProfiles.find((t) => t.id === id);
export { designData } from './design';
