import type {
  Expertise,
  GeneratedPrompt,
  TechAnswer,
  TechArea,
  TechPhase,
  TechQuestion,
  TechState,
} from '@go-ship/schemas';
import { request } from './http';

export interface TechView {
  phase: TechPhase;
  question: TechQuestion | null;
  progress: { answered: number; total: number };
  history: { answer: TechAnswer; question: TechQuestion | null }[];
  technicalBlueprint: TechState;
}

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;
const post = (body: unknown = {}) => ({ method: 'POST', body: JSON.stringify(body) });

export const techApi = {
  state: (id: string) => request<TechView>(`${base(id)}/tech`),
  answer: (
    id: string,
    body: { questionId: string; value?: string; detail?: string; skip?: boolean },
  ) => request<TechView>(`${base(id)}/tech/answer`, post(body)),
  continue: (id: string) => request<TechView>(`${base(id)}/tech/continue`, post()),
  reopen: (id: string) => request<TechView>(`${base(id)}/tech/reopen`, post()),
  detail: (id: string, detailLevel: Expertise) =>
    request<TechView>(`${base(id)}/tech/detail`, post({ detailLevel })),
  customize: (id: string, area: TechArea, choice: string) =>
    request<TechView>(`${base(id)}/tech/customize`, post({ area, choice })),
  accept: (id: string) => request<TechView>(`${base(id)}/tech/accept`, post()),
  prompt: (id: string) => request<{ prompt: GeneratedPrompt }>(`${base(id)}/prompt`, post()),
};
