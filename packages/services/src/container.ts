import { createAiClientFromEnv, type AiClient } from '@go-ship/ai';
import {
  architectures,
  backendContent,
  designData,
  questionBank,
  responsiveGuide,
  reviewCopy,
  sectionTitles,
  techCopy,
  toolProfiles,
} from '@go-ship/content';
import { readStoredContract } from '@go-ship/core';
import { createRepos, openDatabase } from '@go-ship/db';
import { createFileStorage, fetchUrl, scanProject, type UrlFetchResult } from '@go-ship/ingest';
import { randomUUID } from 'node:crypto';
import type { ServiceContext } from './context';

export interface CreateContextOptions {
  dbPath?: string;
  uploadDir?: string;
  ai?: AiClient;
  now?: () => string;
  fetchUrl?: (url: string) => Promise<UrlFetchResult>;
}

/** Composition root: the one place real dependencies are wired together. */
export function createServiceContext(opts: CreateContextOptions = {}): ServiceContext {
  const db = openDatabase(opts.dbPath ?? process.env.GO_SHIP_DB_PATH ?? './go-ship.db');
  return {
    repos: createRepos(db, { readContract: readStoredContract }),
    ai: opts.ai ?? createAiClientFromEnv(),
    ids: { next: (prefix) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}` },
    now: opts.now ?? (() => new Date().toISOString()),
    storage: createFileStorage(opts.uploadDir ?? process.env.GO_SHIP_UPLOAD_DIR ?? './uploads'),
    fetchUrl: opts.fetchUrl ?? fetchUrl,
    scanProject: (root) => scanProject(root),
    actorId: null,
    content: {
      questionBank,
      toolProfiles,
      sectionTitles,
      reviewCopy,
      techCopy,
      design: designData,
      architectures,
      responsive: responsiveGuide,
      backend: backendContent,
    },
  };
}
