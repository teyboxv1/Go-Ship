import type { AiClient } from '@go-ship/ai';
import type { IdGenerator } from '@go-ship/core';
import type { Repos } from '@go-ship/db';
import type { FileStorage, UrlFetchResult } from '@go-ship/ingest';
import type { QuestionTemplate, ReviewCopy, ToolProfile } from '@go-ship/schemas';

/** Everything a service needs, injected — so services are testable with fakes. */
export interface ServiceContext {
  repos: Repos;
  ai: AiClient;
  ids: IdGenerator;
  now: () => string;
  storage: FileStorage;
  fetchUrl: (url: string) => Promise<UrlFetchResult>;
  /** Signed-in user. null = trusted local tool (MCP on the user's own machine) with access to all projects. */
  actorId: string | null;
  content: {
    questionBank: QuestionTemplate[];
    toolProfiles: ToolProfile[];
    sectionTitles: Record<string, string>;
    /** Wording of questions Go Ship generates itself (per language). */
    reviewCopy: ReviewCopy;
  };
}

/** Same context, acting as a specific user (every project access is then ownership-checked). */
export const forUser = (ctx: ServiceContext, userId: string): ServiceContext => ({
  ...ctx,
  actorId: userId,
});
