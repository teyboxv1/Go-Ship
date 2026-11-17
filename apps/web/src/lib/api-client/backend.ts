import type { BackendCheck, BackendContract, ValidationFinding } from '@go-ship/schemas';
import { download, request } from './http';

export interface BackendPackView {
  phases: { id: string; title: string; summary: string; markdown: string }[];
  files: { path: string; content: string }[];
  blocked: ValidationFinding[];
  apiProblems: string[];
}

export interface BackendView {
  contract: BackendContract | null;
  pack: BackendPackView | null;
}

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/backend`;

/** Phase 2 backend: plan (AI when stale), read the last plan, download the ZIP. */
export const backendApi = {
  latest: (id: string) => request<BackendView>(base(id)),
  plan: (id: string) => request<BackendView>(base(id), { method: 'POST' }),
  download: (id: string) => download(`${base(id)}/download`),
  checks: (id: string) =>
    request<{ checks: BackendCheck[]; lastPassedPhase: number }>(
      `/api/projects/${encodeURIComponent(id)}/backend-checks`,
    ),
};
