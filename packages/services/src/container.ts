import { createAiClientFromEnv, type AiClient } from '@go-ship/ai';
import { questionBank, sectionTitles, toolProfiles } from '@go-ship/content';
import { createRepos, openDatabase } from '@go-ship/db';
import { randomUUID } from 'node:crypto';
import type { ServiceContext } from './context';

export interface CreateContextOptions {
  dbPath?: string;
  ai?: AiClient;
  now?: () => string;
}

/** Composition root: the one place real dependencies are wired together. */
export function createServiceContext(opts: CreateContextOptions = {}): ServiceContext {
  const db = openDatabase(opts.dbPath ?? process.env.GO_SHIP_DB_PATH ?? './go-ship.db');
  return {
    repos: createRepos(db),
    ai: opts.ai ?? createAiClientFromEnv(),
    ids: { next: (prefix) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}` },
    now: opts.now ?? (() => new Date().toISOString()),
    content: { questionBank, toolProfiles, sectionTitles },
  };
}
