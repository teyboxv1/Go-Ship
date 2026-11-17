import type { AiClient } from '@go-ship/ai';
import type { IdGenerator } from '@go-ship/core';
import type { Repos } from '@go-ship/db';
import type { FileStorage, UrlFetchResult } from '@go-ship/ingest';
import type {
  Architecture,
  BackendContent,
  DesignData,
  ResponsiveGuide,
  QuestionTemplate,
  ReviewCopy,
  TechCopy,
  ToolProfile,
  ProjectSnapshot,
} from '@go-ship/schemas';

/** Everything a service needs, injected — so services are testable with fakes. */
export interface ServiceContext {
  repos: Repos;
  ai: AiClient;
  ids: IdGenerator;
  now: () => string;
  storage: FileStorage;
  fetchUrl: (url: string) => Promise<UrlFetchResult>;
  /** Reads the user's project folder for build checks (local MCP only). */
  scanProject: (root: string) => Promise<ProjectSnapshot>;
  /** Signed-in user. null = trusted local tool (MCP on the user's own machine) with access to all projects. */
  actorId: string | null;
  content: {
    questionBank: QuestionTemplate[];
    toolProfiles: ToolProfile[];
    sectionTitles: Record<string, string>;
    /** Wording of questions Go Ship generates itself (per language). */
    reviewCopy: ReviewCopy;
    /** Tech Grill wording (questions, explanations) per language. */
    techCopy: TechCopy;
    /** Design reference data (styles, palettes, fonts, UX rules) for Design Direction. */
    design: DesignData;
    /** Folder structure + code rules per stack family, for the generated app. */
    architectures: Architecture[];
    /** Mobile rules + the per-phase screen-size check, for the generated app. */
    responsive: ResponsiveGuide;
    /** Phase 2: security controls, backend phase templates and agent skills. */
    backend: BackendContent;
  };
}

/** Same context, acting as a specific user (every project access is then ownership-checked). */
export const forUser = (ctx: ServiceContext, userId: string): ServiceContext => ({
  ...ctx,
  actorId: userId,
});
