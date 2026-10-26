import type { GeneratedPrompt, ProjectProgress } from '@go-ship/schemas';
import { request } from './http';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

export const progressApi = {
  get: (id: string) => request<{ progress: ProjectProgress }>(`${base(id)}/progress`),
  markPhase: (id: string, phase: number, done: boolean) =>
    request<{ progress: ProjectProgress }>(`${base(id)}/phases`, {
      method: 'POST',
      body: JSON.stringify({ phase, done }),
    }),
  latestPrompt: (id: string) => request<{ prompt: GeneratedPrompt | null }>(`${base(id)}/prompt`),
};
