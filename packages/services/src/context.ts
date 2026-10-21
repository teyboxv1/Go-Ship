import type { AiClient } from '@go-ship/ai';
import type { IdGenerator } from '@go-ship/core';
import type { Repos } from '@go-ship/db';
import type { QuestionTemplate, ToolProfile } from '@go-ship/schemas';

/** Everything a service needs, injected — so services are testable with fakes. */
export interface ServiceContext {
  repos: Repos;
  ai: AiClient;
  ids: IdGenerator;
  now: () => string;
  content: {
    questionBank: QuestionTemplate[];
    toolProfiles: ToolProfile[];
    sectionTitles: Record<string, string>;
  };
}
