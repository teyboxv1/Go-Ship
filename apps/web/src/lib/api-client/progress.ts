import type { GeneratedPrompt, ProjectProgress } from '@go-ship/schemas';
import { download, request } from './http';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

export const progressApi = {
  get: (id: string) => request<{ progress: ProjectProgress }>(`${base(id)}/progress`),
  markPhase: (id: string, phase: number, done: boolean) =>
    request<{ progress: ProjectProgress }>(`${base(id)}/phases`, {
      method: 'POST',
      body: JSON.stringify({ phase, done }),
    }),
  latestPrompt: (id: string) => request<{ prompt: GeneratedPrompt | null }>(`${base(id)}/prompt`),
  /** All prompts as a ZIP, or one phase (`phase`) as a .md file. */
  downloadPrompts: (id: string, phase?: number) =>
    download(`${base(id)}/prompt/download${phase ? `?phase=${phase}` : ''}`),
};
