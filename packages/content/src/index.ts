import {
  ArchitectureSchema,
  BackendContentSchema,
  QuestionTemplateSchema,
  ResponsiveGuideSchema,
  ReviewCopySchema,
  TechCopySchema,
  ToolProfileSchema,
  type Architecture,
  type BackendContent,
  type QuestionTemplate,
  type ResponsiveGuide,
  type ReviewCopy,
  type TechCopy,
  type ToolProfile,
} from '@go-ship/schemas';
import archs from './architectures.json' with { type: 'json' };
import backendControls from './backend/controls.json' with { type: 'json' };
import backendPhases from './backend/phases.json' with { type: 'json' };
import backendPhasesLaravel from './backend/phases.laravel.json' with { type: 'json' };
import backendPhasesTs from './backend/phases.typescript.json' with { type: 'json' };
import runtimeLaravel from './backend/runtime/laravel.json' with { type: 'json' };
import runtimeTs from './backend/runtime/typescript.json' with { type: 'json' };
import backendSkills from './backend/skills.json' with { type: 'json' };
import backendSkillsLaravel from './backend/skills.laravel.json' with { type: 'json' };
import backendSkillsTs from './backend/skills.typescript.json' with { type: 'json' };
import stackRules from './backend/stack-rules.json' with { type: 'json' };
import mobile from './responsive.json' with { type: 'json' };
import bank from './questions/bank.json' with { type: 'json' };
import copy from './review-copy.json' with { type: 'json' };
import techAr from './tech/tech-copy.ar.json' with { type: 'json' };
import techEn from './tech/tech-copy.en.json' with { type: 'json' };
import tools from './tool-profiles.json' with { type: 'json' };
import titles from './section-titles.json' with { type: 'json' };

/** Content is data; it is validated once at load so bad edits fail fast. */
export const questionBank: QuestionTemplate[] = QuestionTemplateSchema.array().parse(bank);
export const toolProfiles: ToolProfile[] = ToolProfileSchema.array().parse(tools);
/** Folder structure + code rules per stack family (Next.js, React + Vite). */
export const architectures: Architecture[] = ArchitectureSchema.array().parse(archs);
/** Mobile rules for generated web apps (Step 2). */
export const responsiveGuide: ResponsiveGuide = ResponsiveGuideSchema.parse(mobile);
export const sectionTitles: Record<string, string> = titles;
export const reviewCopy: ReviewCopy = ReviewCopySchema.parse(copy);
export const techCopy: TechCopy = TechCopySchema.parse({ en: techEn, ar: techAr });

/** Phase 2: security controls (ASVS 5.0 / API Top 10 ids), backend phase templates, agent skills. */
export const backendContent: BackendContent = BackendContentSchema.parse({
  controls: backendControls,
  phases: { supabase: backendPhases, typescript: backendPhasesTs, laravel: backendPhasesLaravel },
  skills: { supabase: backendSkills, typescript: backendSkillsTs, laravel: backendSkillsLaravel },
  runtime: { typescript: runtimeTs, laravel: runtimeLaravel },
  stackRules,
});

export const findToolProfile = (id: string) => toolProfiles.find((t) => t.id === id);
export { designData } from './design';
