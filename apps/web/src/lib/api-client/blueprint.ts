import { request } from './http';
import type { BlueprintState, ConfirmRequest, ExtractResult } from './types';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

export const blueprintApi = {
  get: (id: string) => request<BlueprintState>(`${base(id)}/blueprint`),
  extract: (id: string) => request<ExtractResult>(`${base(id)}/extract`, { method: 'POST' }),
  confirm: (id: string, body: ConfirmRequest) =>
    request<ExtractResult>(`${base(id)}/confirm`, { method: 'POST', body: JSON.stringify(body) }),
};
